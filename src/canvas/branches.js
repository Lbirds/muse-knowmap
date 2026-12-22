/* muse-knowmap · src/canvas/branches.js
 * 分支连线（SVG 贝塞尔）与分支锚点重选。
 * 对标原项目：分支连线、分支锚点记忆（手动调整优先于自动推导）。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};
  var NS = 'http://www.w3.org/2000/svg';

  /**
   * 绘制连线（不清空，调用方负责清空；便于一次画多种连线）。
   * svg: <svg> 元素；cardsById: key -> {x,y,w,h}；
   * links: [{ fromKey, toKey, branch }]；
   * direction: 'v'（会话内：下→上）| 'h'（总览：右→左）。
   */
  Synapse.drawConnectors = function (svg, cardsById, links, direction) {
    (links || []).forEach(function (lk) {
      var a = cardsById[lk.fromKey], b = cardsById[lk.toKey];
      if (!a || !b) return;
      var x1, y1, x2, y2, d;
      if (direction === 'h') {
        x1 = a.x + a.w; y1 = a.y + a.h / 2;
        x2 = b.x;       y2 = b.y + b.h / 2;
        var mx = (x1 + x2) / 2;
        d = 'M' + x1 + ',' + y1 + ' C' + mx + ',' + y1 + ' ' + mx + ',' + y2 + ' ' + x2 + ',' + y2;
      } else {
        x1 = a.x + a.w / 2; y1 = a.y + a.h;
        x2 = b.x + b.w / 2; y2 = b.y;
        var my = (y1 + y2) / 2;
        d = 'M' + x1 + ',' + y1 + ' C' + x1 + ',' + my + ' ' + x2 + ',' + my + ' ' + x2 + ',' + y2;
      }
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', lk.branch ? 'wire branch-wire' : 'wire flow-wire');
      svg.appendChild(p);
    });
  };

  /** 清空后绘制（会话/归档视图用）。 */
  Synapse.renderConnectors = function (svg, cardsById, links, direction) {
    svg.innerHTML = '';
    Synapse.drawConnectors(svg, cardsById, links, direction);
  };

  function describeTurn(t) {
    var q = t.question ? String(t.question.text || '') : '';
    q = q.replace(/\s+/g, ' ').trim().slice(0, 24);
    return '#' + t.seq + (q ? ' · ' + q : '（无提问）');
  }

  /**
   * 分支锚点重选浮层：列出本 turn 之前的所有 turn 供选择，
   * 另有"恢复自动推导"。选择后写 store.branchAnchors，回调 onDone() 重渲染。
   */
  Synapse.showAnchorPicker = function (anchorEl, threadId, turn, turns, onDone) {
    closeAnchorPicker();
    var box = document.createElement('div');
    box.className = 'anchor-picker no-pan';
    box.id = 'anchorPicker';

    var title = document.createElement('div');
    title.className = 'anchor-picker-title';
    title.textContent = '第 ' + turn.seq + ' 轮分支自…';
    box.appendChild(title);

    var list = document.createElement('div');
    list.className = 'anchor-picker-list';
    turns.forEach(function (t) {
      if (t.seq >= turn.seq) return;
      var item = document.createElement('button');
      item.className = 'anchor-item' +
        (turn.branchFrom && turn.branchFrom.turnSeq === t.seq ? ' current' : '');
      item.textContent = describeTurn(t);
      item.addEventListener('click', function (e) {
        e.stopPropagation();
        Synapse.store.setBranchAnchor('branch:' + threadId + ':' + turn.seq, t.seq);
        closeAnchorPicker();
        if (onDone) onDone();
      });
      list.appendChild(item);
    });
    box.appendChild(list);

    var autoBtn = document.createElement('button');
    autoBtn.className = 'anchor-item auto';
    autoBtn.textContent = '↺ 恢复自动推导';
    autoBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      Synapse.store.clearBranchAnchor('branch:' + threadId + ':' + turn.seq);
      closeAnchorPicker();
      if (onDone) onDone();
    });
    box.appendChild(autoBtn);

    document.body.appendChild(box);
    var r = anchorEl.getBoundingClientRect();
    box.style.left = Math.min(r.left, window.innerWidth - 260) + 'px';
    box.style.top = (r.bottom + 6) + 'px';

    setTimeout(function () {
      document.addEventListener('click', closeAnchorPicker, { once: true });
    }, 0);
  };

  function closeAnchorPicker() {
    var old = document.getElementById('anchorPicker');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }
  Synapse.closeAnchorPicker = closeAnchorPicker;
})();
