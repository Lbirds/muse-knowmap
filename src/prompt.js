/* muse-knowmap · src/prompt.js
 * 提问 prompt 构造器。快照版没有可写后端，所有"发送/分支/建会话"
 * 都降级为"生成带上下文的 prompt 文本"，由调用方展示给用户复制回对话。
 * 与原项目差异见 docs/architecture.md「与 Muse 的边界」。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  function quote(text, n) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (text.length > n) text = text.slice(0, n) + '…';
    return text;
  }

  /**
   * kind: 'ask' | 'followup' | 'fork' | 'draft'
   * ctx: { threadTitle, turnSeq, role, ts, excerpt, question, prefill, note }
   */
  Synapse.buildPrompt = function (kind, ctx) {
    ctx = ctx || {};
    var head = '（从对话地图发起）\n\n';
    if (kind === 'ask') {
      var c = ctx.prefill ? ctx.prefill + '\n\n' : '';
      return head + c + '窗口：「' + (ctx.threadTitle || '') + '」\n' +
        '请基于以上对话上下文继续。';
    }
    if (kind === 'followup') {
      return head +
        '窗口：「' + (ctx.threadTitle || '') + '」\n' +
        '相关消息（第 ' + (ctx.turnSeq || '?') + ' 轮，' +
        (ctx.role === 'user' ? '我' : 'Muse') + '，' + (ctx.ts || '') + '）：\n' +
        '> ' + quote(ctx.excerpt, 300) + '\n\n' +
        (ctx.question ? ctx.question + '\n' : '就这条消息继续往前推进一步：\n');
    }
    if (kind === 'fork') {
      return head +
        '就窗口「' + (ctx.threadTitle || '') + '」第 ' + (ctx.turnSeq || '?') + ' 轮的这一点拉出来问细节：\n' +
        '> ' + quote(ctx.excerpt, 300) + '\n\n' +
        (ctx.note ? ctx.note + '\n' : '请只解释这个细节，不要展开主线：\n');
    }
    /* draft：原文透传 */
    return head + (ctx.prefill || '');
  };
})();
