/* muse-knowmap · src/providers/snapshot.js
 * SnapshotProvider：默认数据源。读取构建时导出的快照 JSON
 *（window.__SYNAPSE_DATA__，或 config.dataSourceOptions.dataUrl 指向的外部文件）。
 *
 * capabilities: { live: false, writeback: 'copy', fulltext: true }
 * 写回操作全部降级为"生成带上下文的 prompt 文本"（见 src/prompt.js），
 * 由调用方展示给用户复制。实时订阅 subscribe() 为 no-op。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  Synapse.API.registerProvider('snapshot', function (options) {
    options = options || {};
    var dataPromise = null;
    var turnCache = Object.create(null);

    function ensure() {
      if (dataPromise) return dataPromise;
      dataPromise = (function () {
        if (options.dataUrl) {
          return fetch(options.dataUrl).then(function (r) {
            if (!r.ok) throw new Error('快照加载失败：HTTP ' + r.status);
            return r.json();
          });
        }
        var d = window.__SYNAPSE_DATA__;
        if (!d) return Promise.reject(
          new Error('快照数据缺失：既无 dataUrl，也无内嵌 __SYNAPSE_DATA__（请用 build.py 重新打包）'));
        return Promise.resolve(d);
      })().then(function (d) {
        if (!d || !Array.isArray(d.workspaces)) {
          throw new Error('快照格式错误：缺少 workspaces 数组');
        }
        return d;
      });
      return dataPromise;
    }

    function findThread(data, threadId) {
      for (var i = 0; i < data.workspaces.length; i++) {
        var ws = data.workspaces[i];
        for (var j = 0; j < ws.threads.length; j++) {
          if (ws.threads[j].id === threadId) return { ws: ws, th: ws.threads[j] };
        }
      }
      return null;
    }

    function turnsOf(th) {
      if (!turnCache[th.id]) {
        turnCache[th.id] = Synapse.projectThread(th.messages || [], { threadId: th.id });
      }
      return turnCache[th.id];
    }

    function summarize(ws) {
      var last = 0, msgs = 0;
      (ws.threads || []).forEach(function (t) {
        msgs += (t.messages || []).length;
        if (t.updated_ts > last) last = t.updated_ts;
      });
      return { id: ws.id, title: ws.title, threadCount: (ws.threads || []).length,
               messageCount: msgs, lastActiveTs: last };
    }

    return {
      id: 'snapshot',
      capabilities: { live: false, writeback: 'copy', fulltext: true },

      listWorkspaces: function () {
        return ensure().then(function (d) {
          return d.workspaces.map(summarize);
        });
      },

      listThreads: function (workspaceId) {
        return ensure().then(function (d) {
          var ws = null;
          for (var i = 0; i < d.workspaces.length; i++) {
            if (d.workspaces[i].id === workspaceId) ws = d.workspaces[i];
          }
          if (!ws) throw new Error('未找到工作区：' + workspaceId);
          return (ws.threads || []).map(function (t) {
            var last = t.updated_ts || 0;
            return {
              id: t.id,
              title: t.title || '(未命名)',
              messageCount: (t.messages || []).length,
              turnCount: turnsOf(t).length,
              lastActiveTs: last,
              parentThreadId: t.parentThreadId || null
            };
          }).sort(function (a, b) { return b.lastActiveTs - a.lastActiveTs; });
        });
      },

      getThread: function (threadId) {
        return ensure().then(function (d) {
          var hit = findThread(d, threadId);
          if (!hit) throw new Error('未找到会话：' + threadId);
          return {
            id: hit.th.id,
            title: hit.th.title || '(未命名)',
            workspaceId: hit.ws.id,
            parentThreadId: hit.th.parentThreadId || null,
            messages: hit.th.messages || []
          };
        });
      },

      /* 快照无实时流：返回空的取消函数 */
      subscribe: function (/* cb */) {
        return function () {};
      },

      /* ---- 写回（降级为复制） ---- */
      createThread: function (workspaceId, opts) {
        opts = opts || {};
        return Promise.resolve({
          degraded: 'copy',
          text: Synapse.buildPrompt('draft', { prefill: opts.prompt || '' })
        });
      },

      forkThread: function (threadId, atSeq, note) {
        var self = this;
        return self.getThread(threadId).then(function (th) {
          var turns = turnsOf({ id: th.id, messages: th.messages });
          var t = turns[(atSeq || 1) - 1] || turns[turns.length - 1];
          var anchorMsg = (t && (t.question || t.answer)) || null;
          return {
            degraded: 'copy',
            text: Synapse.buildPrompt('fork', {
              threadTitle: th.title,
              turnSeq: t ? t.seq : null,
              excerpt: anchorMsg ? anchorMsg.text : '',
              note: note || ''
            })
          };
        });
      },

      sendMessage: function (threadId, text) {
        return Promise.resolve({
          degraded: 'copy',
          text: Synapse.buildPrompt('draft', { prefill: text || '' })
        });
      },

      openThread: function (threadId) {
        return Promise.resolve({
          degraded: 'manual',
          hint: '快照版无法直接跳转：在 Muse 对话列表中找到同名窗口即可。'
        });
      }
    };
  });
})();
