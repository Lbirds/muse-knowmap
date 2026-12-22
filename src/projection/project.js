/* muse-knowmap · src/projection/project.js
 * 投影引擎：messages（provider 原始事件） -> turns（卡片）。
 * 对标 dsh-synapse index.js 的 projectEventInto / conversationCards：
 *   - 每个 user 提问开始一张 turn 卡；
 *   - 其后的 assistant 回复折叠进该 turn，最后一条为"回答"展示；
 *   - 无 assistant 的 turn（刚提问）同样保留可见；
 *   - 首条 user 之前的 assistant 消息归入"开场" turn（question=null）；
 *   - turn 级分支：某 turn 的锚点消息（提问；无提问则首条回答）的
 *     parent/reply_to 指向非直接前驱 turn 时，记 branchFrom；
 *     用户手动锚点（store.branchAnchors）优先于自动推导。
 *
 * 输入 messages 已按时间升序；输出 turns 数组，每项：
 *   { seq, question | null, answers[], answer | null, folded[], foldedCount,
 *     branchFrom: { mid, turnSeq } | null }
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  Synapse.projectThread = function (messages, opts) {
    opts = opts || {};
    var threadId = opts.threadId || '';
    var turns = [];
    var midToSeq = Object.create(null);
    var cur = null;

    (messages || []).forEach(function (m) {
      if (!m || !m.mid) return;
      if (m.role === 'user') {
        cur = { seq: turns.length + 1, question: m, answers: [] };
        turns.push(cur);
      } else {
        if (!cur) {
          cur = { seq: turns.length + 1, question: null, answers: [] };
          turns.push(cur);
        }
        cur.answers.push(m);
      }
      midToSeq[m.mid] = cur.seq;
    });

    turns.forEach(function (t) {
      t.answer = t.answers.length ? t.answers[t.answers.length - 1] : null;
      t.folded = t.answers.length > 1 ? t.answers.slice(0, -1) : [];
      t.foldedCount = t.folded.length;
      t.branchFrom = null;

      var anchor = t.question || t.answers[0];
      if (!anchor) return;
      var ref = anchor.reply_to || anchor.parent;
      if (!ref) return;
      var refSeq = midToSeq[ref];
      if (!refSeq || refSeq >= t.seq) return;

      /* 手动锚点优先（feature #29） */
      var manual = Synapse.store.getBranchAnchor('branch:' + threadId + ':' + t.seq);
      if (typeof manual === 'number' && manual >= 1 && manual < t.seq) {
        t.branchFrom = { mid: ref, turnSeq: manual, manual: true };
        return;
      }
      /* 非直接前驱才算分支；相邻 turn 视为正常延续 */
      if (refSeq < t.seq - 1) {
        t.branchFrom = { mid: ref, turnSeq: refSeq, manual: false };
      }
    });

    return turns;
  };
})();
