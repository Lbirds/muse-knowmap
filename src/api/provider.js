/* muse-knowmap · src/api/provider.js
 * DataProvider 接口注册表。这是整个项目的"单独设置接口"：
 * 画布只依赖下面这套契约，不依赖任何具体数据源。
 *
 * 注册 / 选用：
 *   Synapse.API.registerProvider('my-source', function (options) { return provider; });
 *   Synapse.API.setProvider('my-source', { ... });   // 实例化并设为当前
 *   Synapse.API.getProvider();                        // 取当前 provider
 *   Synapse.API.listProviders();                       // ['snapshot', ...]
 *
 * DataProvider 契约（所有方法除 subscribe 外返回 Promise）：
 *
 *   id: string                                     // provider 标识
 *   capabilities: { live, writeback, fulltext }     // live: 是否实时流
 *                                                     writeback: 'native' | 'copy' | 'none'
 *                                                     fulltext: getThread 是否返回全文
 *   listWorkspaces()
 *     -> [{ id, title, threadCount, lastActiveTs }]
 *   listThreads(workspaceId)
 *     -> [{ id, title, messageCount, lastActiveTs, parentThreadId | null }]
 *   getThread(threadId)
 *     -> [{ id, title, parentThreadId | null,
 *           messages: [{ mid, role: 'user'|'assistant', seq, ts, epoch,
 *                        text, len, parent | null, reply_to | null }] }]
 *        messages 按时间升序。text 为正文（快照版是导出时的完整内容）。
 *   subscribe(cb) -> unsubscribe                    // 实时更新；快照版为 no-op
 *
 *   写回操作（对标原项目经 client.js 桥接的 DSH 原生能力）。
 *   快照版没有可写后端，统一降级为"生成带上下文的 prompt 文本"，
 *   由调用方展示给用户复制：
 *   createThread(workspaceId, { title, prompt })
 *     -> { degraded: 'copy', text }
 *   forkThread(threadId, atSeq, note)
 *     -> { degraded: 'copy', text }
 *   sendMessage(threadId, text)
 *     -> { degraded: 'copy', text }
 *   openThread(threadId)
 *     -> { degraded: 'manual', hint }
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  var registry = {};
  var current = null;
  var currentName = null;
  var currentOptions = null;

  function registerProvider(name, factory) {
    if (typeof name !== 'string' || !name) {
      throw new Error('registerProvider: name 必须是非空字符串');
    }
    if (typeof factory !== 'function') {
      throw new Error('registerProvider: factory 必须是函数');
    }
    registry[name] = factory;
  }

  function setProvider(name, options) {
    var factory = registry[name];
    if (!factory) {
      throw new Error('未知的数据源: ' + name +
        '（已注册: ' + Object.keys(registry).join(', ') + '）');
    }
    current = factory(options || {});
    currentName = name;
    currentOptions = options || {};
    return current;
  }

  function getProvider() {
    if (!current) {
      throw new Error('尚未设置数据源：请先调用 Synapse.API.setProvider(name, options)');
    }
    return current;
  }

  Synapse.API = {
    registerProvider: registerProvider,
    setProvider: setProvider,
    getProvider: getProvider,
    listProviders: function () { return Object.keys(registry); },
    currentName: function () { return currentName; },
    currentOptions: function () { return currentOptions; }
  };
})();
