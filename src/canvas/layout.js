/* muse-knowmap · src/canvas/layout.js
 * 布局算法。对标原项目：
 *   layoutConversationGraph() —— 分支 lane 化、子分支偏移；
 *   placeConversationCards()  —— 防重叠下沉 + localStorage 拖拽位置；
 *   firstAvailableCardPosition —— 已占用则下沉。
 *
 * 约定：
 *   总览卡片 key: 't:<threadId>'；会话内 turn 卡片 key: 'turn:<threadId>:<seq>'。
 *   拖拽位置一律经 Synapse.store 持久化。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x &&
           a.y < b.y + b.h && a.y + a.h > b.y;
  }

  /* 已有卡片占据时向下推，直到无重叠（firstAvailableCardPosition 简化版） */
  function pushDown(card, placed, stepY) {
    var guard = 0;
    var hit = true;
    while (hit && guard++ < 200) {
      hit = false;
      for (var i = 0; i < placed.length; i++) {
        if (overlaps(card, placed[i])) {
          card.y = placed[i].y + placed[i].h + stepY;
          hit = true;
          break;
        }
      }
    }
    return card;
  }

  /**
   * 总览布局。
   * workspaces: [{id, title}]
   * threadLists: { wsId: [{id, title, messageCount, turnCount, lastActiveTs, parentThreadId}] }
   * 返回 { lanes: [{id,title,x,y}], cards: [{id,x,y,w,h,wsId,branch}], links: [{fromId,toId}] }
   */
  Synapse.layoutOverview = function (workspaces, threadLists, opts) {
    opts = opts || {};
    var CARD_W = 300, CARD_H = 132, GAP_X = 28, GAP_Y = 24;
    var X0 = 60, LANE_PAD = 66, LANE_GAP = 70, COLS = 4;
    var branchDX = Synapse.config.branchOffsetX || 365;

    var lanes = [], cards = [], links = [];
    var byId = Object.create(null);
    var y = 40;

    workspaces.forEach(function (ws) {
      var list = ((threadLists || {})[ws.id] || []).slice();
      lanes.push({ id: ws.id, title: ws.title, x: X0, y: y });

      var normals = [], forked = [];
      list.forEach(function (t) {
        /* parentThreadId 指向本快照内另一会话才算分支 */
        var p = t.parentThreadId;
        var parentKnown = false;
        if (p) {
          for (var k = 0; k < list.length; k++) {
            if (list[k].id === p) { parentKnown = true; break; }
          }
        }
        if (p && parentKnown) forked.push(t); else normals.push(t);
      });

      var placed = [];
      function place(t, x, yy) {
        var card = { id: t.id, x: x, y: yy, w: CARD_W, h: CARD_H,
                     wsId: ws.id, branch: !!t.parentThreadId, parentId: t.parentThreadId || null };
        var saved = Synapse.store.getPosition('t:' + t.id);
        if (saved) { card.x = saved.x; card.y = saved.y; }
        pushDown(card, placed, GAP_Y);
        placed.push(card); cards.push(card); byId[t.id] = card;
        return card;
      }

      normals.forEach(function (t, i) {
        var col = i % COLS, row = Math.floor(i / COLS);
        place(t, X0 + col * (CARD_W + GAP_X), y + LANE_PAD + row * (CARD_H + GAP_Y));
      });
      forked.forEach(function (t) {
        var pc = byId[t.parentThreadId];
        if (pc) {
          var c = place(t, pc.x + branchDX, pc.y);
          links.push({ fromId: t.parentThreadId, toId: t.id });
        } else {
          place(t, X0, y + LANE_PAD);
        }
      });

      var bottom = y + LANE_PAD;
      placed.forEach(function (c) { bottom = Math.max(bottom, c.y + c.h); });
      if (!placed.length) bottom = y + LANE_PAD + 40;
      y = bottom + LANE_GAP;
    });

    return { lanes: lanes, cards: cards, links: links, byId: byId };
  };

  /**
   * 会话内 turn 布局（纵向时间线 + 分支 lane）。
   * turns: projectThread() 输出。
   * 返回 { cards: [{seq,x,y,w,h,branch}], links: [{fromSeq,toSeq,branch}],
   *         hiddenCount: {rootSeq: n}, visibleSeqs: [...] }
   */
  Synapse.layoutThread = function (threadId, turns) {
    var CARD_W = 340, CARD_H = 300, GAP_Y = 44;
    var X0 = 120, Y0 = 30, LANE_X = 150;

    /* lane：分支 turn 在锚点 lane+1；其后 turn 延续所在 lane（线性对话语义） */
    var laneOf = {};
    turns.forEach(function (t) {
      if (t.branchFrom) {
        laneOf[t.seq] = (laneOf[t.branchFrom.turnSeq] || 0) + 1;
      } else {
        laneOf[t.seq] = t.seq > 1 ? (laneOf[t.seq - 1] || 0) : 0;
      }
    });

    /* 分支根：沿 branchFrom 回溯到锚定在主线（lane 0）上的那个 turn */
    function branchRoot(seq) {
      var t = turns[seq - 1];
      if (!t) return null;
      if (t.branchFrom) {
        var p = t.branchFrom.turnSeq;
        var pt = turns[p - 1];
        if (!pt || (laneOf[p] || 0) === 0) return seq;
        return branchRoot(p);
      }
      return seq > 1 ? branchRoot(seq - 1) : null;
    }

    var collapsedRoots = {};
    turns.forEach(function (t) {
      if (t.branchFrom && Synapse.store.isCollapsed('c:' + threadId + ':' + t.seq)) {
        collapsedRoots[t.seq] = true;
      }
    });

    var hidden = {}, hiddenCount = {};
    turns.forEach(function (t) {
      var r = branchRoot(t.seq);
      if (r && r !== t.seq && collapsedRoots[r]) {
        hidden[t.seq] = true;
        hiddenCount[r] = (hiddenCount[r] || 0) + 1;
      }
    });

    var cards = [], links = [], visibleSeqs = [];
    var y = Y0;
    turns.forEach(function (t) {
      if (hidden[t.seq]) return;
      var x = X0 + (laneOf[t.seq] || 0) * LANE_X;
      var saved = Synapse.store.getPosition('turn:' + threadId + ':' + t.seq);
      var pos = saved || { x: x, y: y };
      cards.push({ seq: t.seq, x: pos.x, y: pos.y, w: CARD_W, h: CARD_H,
                   branch: !!t.branchFrom, lane: laneOf[t.seq] || 0,
                   collapsed: !!collapsedRoots[t.seq],
                   collapsedCount: hiddenCount[t.seq] || 0 });
      visibleSeqs.push(t.seq);
      y = Math.max(y, pos.y + CARD_H + GAP_Y);
      if (t.branchFrom && !hidden[t.branchFrom.turnSeq]) {
        links.push({ fromSeq: t.branchFrom.turnSeq, toSeq: t.seq, branch: true });
      }
    });
    /* 主线流向连线：按可见顺序 */
    for (var i = 1; i < visibleSeqs.length; i++) {
      links.push({ fromSeq: visibleSeqs[i - 1], toSeq: visibleSeqs[i], branch: false });
    }

    var byId = Object.create(null);
    cards.forEach(function (c) { byId['turn:' + c.seq] = c; });
    return { cards: cards, links: links, byId: byId, hiddenCount: hiddenCount,
             visibleSeqs: visibleSeqs };
  };
})();
