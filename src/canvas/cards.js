/* muse-knowmap · src/canvas/cards.js
 * 卡片渲染：总览会话卡、会话内 turn 卡；卡片拖拽（头部为手柄，位置持久化）。
 * 对标原项目：310×276 卡片、拖拽自动保存位置、拖拽时连线增量重算。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* epoch 秒 -> 北京时间 MM-DD HH:MM */
  function fmtTime(epoch) {
    if (!epoch) return '';
    try {
      var d = new Date(epoch * 1000);
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      /* toLocaleString 在 file:// 下可用；手动 +8 避免时区坑 */
      var bj = new Date(d.getTime() + 8 * 3600 * 1000);
      return p(bj.getUTCMonth() + 1) + '-' + p(bj.getUTCDate()) + ' ' +
             p(bj.getUTCHours()) + ':' + p(bj.getUTCMinutes());
    } catch (e) { return ''; }
  }
  Synapse.fmtTime = fmtTime;

  function truncate(text, limit) {
    text = String(text == null ? '' : text);
    if (text.length <= limit) return { text: text, truncated: false };
    /* 对标原项目截断标记 */
    return { text: text.slice(0, limit) + '——…（详情查看全文）', truncated: true };
  }

  function el(tag, cls, html) {
    var d = document.createElement(tag || 'div');
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }

  /**
   * 清空元素子节点。不用 firstChild 循环：某些 DOM 实现下
   * firstChild 可能瞬时不一致，innerHTML = '' 更稳。
   */
  function clearEl(elm) {
    if (elm) elm.innerHTML = '';
  }

  /**
   * 卡片拖拽。opts: { getZoom(), onMove(x, y), onClick() }
   * 5px 内视为点击；拖拽结束写 store；拖拽中回调 onMove 供连线重算。
   */
  function makeDraggable(cardEl, key, opts) {
    opts = opts || {};
    var start = null;
    cardEl.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button, a, input, textarea, select, .no-drag')) return;
      if (e.button !== 0) return;
      start = { sx: e.clientX, sy: e.clientY,
                ox: parseFloat(cardEl.style.left) || 0,
                oy: parseFloat(cardEl.style.top) || 0,
                id: e.pointerId, moved: false };
      try { cardEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    cardEl.addEventListener('pointermove', function (e) {
      if (!start || e.pointerId !== start.id) return;
      var dx = e.clientX - start.sx, dy = e.clientY - start.sy;
      if (!start.moved && Math.hypot(dx, dy) < 5) return;
      if (!start.moved) { start.moved = true; cardEl.classList.add('dragging'); }
      var z = opts.getZoom ? opts.getZoom() : 1;
      var nx = start.ox + dx / z, ny = start.oy + dy / z;
      cardEl.style.left = nx + 'px';
      cardEl.style.top = ny + 'px';
      if (opts.onMove) opts.onMove(nx, ny);
    });
    function end(e) {
      if (!start || (e && e.pointerId !== start.id)) return;
      var wasDrag = start.moved;
      start = null;
      cardEl.classList.remove('dragging');
      if (wasDrag) {
        var x = parseFloat(cardEl.style.left) || 0;
        var y = parseFloat(cardEl.style.top) || 0;
        if (opts.persist !== false) Synapse.store.setPosition(key, x, y);
      } else if (opts.onClick) {
        opts.onClick();
      }
    }
    cardEl.addEventListener('pointerup', end);
    cardEl.addEventListener('pointercancel', end);
  }

  /**
   * 总览会话卡。summary: {id,title,messageCount,turnCount,lastActiveTs,parentThreadId}
   * opts: { onOpen(id), onArchive(id), archived }
   */
  function renderThreadCard(summary, opts) {
    opts = opts || {};
    var card = el('div', 'card thread-card' + (opts.archived ? ' archived' : ''));
    card.dataset.tid = summary.id;
    var badges = '';
    if (summary.parentThreadId) badges += '<span class="badge branch-badge" title="从另一会话分支而来">⑂ 分支</span>';
    if (opts.archived) badges += '<span class="badge">📦 已归档</span>';
    card.innerHTML =
      '<div class="card-title">' + esc(summary.title) + '</div>' +
      '<div class="card-meta">' + summary.turnCount + ' 轮 · ' + summary.messageCount + ' 条消息' +
      (summary.lastActiveTs ? ' · ' + esc(fmtTime(summary.lastActiveTs)) : '') + '</div>' +
      (badges ? '<div class="card-badges">' + badges + '</div>' : '');
    var menu = el('button', 'card-corner', opts.archived ? '↩' : '📦');
    menu.title = opts.archived ? '恢复' : '归档';
    menu.addEventListener('click', function (e) {
      e.stopPropagation();
      if (opts.onArchive) opts.onArchive(summary.id);
    });
    card.appendChild(menu);
    makeDraggable(card, 't:' + summary.id, {
      getZoom: opts.getZoom,
      onMove: opts.onMove,
      onClick: function () { if (opts.onOpen) opts.onOpen(summary.id); }
    });
    return card;
  }

  /**
   * 会话内 turn 卡。turn: projectThread() 输出项。
   * opts: { threadId, onDetail(turn), onFollowup(turn), onFork(turn),
   *         onAnchor(turn, anchorEl), onToggleCollapse(turn),
   *         getZoom, onMove }
   */
  function renderTurnCard(turn, opts) {
    opts = opts || {};
    var limit = Synapse.config.cardCharLimit || 8000;
    var card = el('div', 'card turn-card' + (turn.branchFrom ? ' is-branch' : ''));
    card.dataset.seq = turn.seq;

    var head = el('div', 'turn-head');
    head.innerHTML = '<span class="turn-seq">#' + turn.seq + '</span>' +
      '<span class="turn-time">' +
      esc(fmtTime((turn.question || turn.answer || {}).epoch)) + '</span>';
    var isCollapsed = !!opts.collapsed;
    var collapsedCount = opts.collapsedCount || 0;
    if (turn.branchFrom) {
      var anchorBtn = el('button', 'badge branch-badge clickable',
        '⑂ 分支←#' + turn.branchFrom.turnSeq + (turn.branchFrom.manual ? ' ⚓' : ''));
      anchorBtn.title = '点击重新选择分支锚点（当前 #' + turn.branchFrom.turnSeq +
        (turn.branchFrom.manual ? '，手动' : '，自动推导') + '）';
      anchorBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (opts.onAnchor) opts.onAnchor(turn, anchorBtn);
      });
      head.appendChild(anchorBtn);

      var colBtn = el('button', 'collapse-btn', isCollapsed ? '▶' : '▼');
      colBtn.title = isCollapsed
        ? '展开后续 ' + collapsedCount + ' 轮'
        : '折叠后续对话子树';
      colBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (opts.onToggleCollapse) opts.onToggleCollapse(turn);
      });
      head.appendChild(colBtn);
      if (isCollapsed && collapsedCount) {
        var cb = el('span', 'badge collapsed-badge', '已折叠 ' + collapsedCount + ' 轮');
        head.appendChild(cb);
      }
    }
    card.appendChild(head);

    if (turn.question) {
      var q = truncate(turn.question.text, limit);
      var qd = el('div', 'turn-q no-drag', esc(q.text));
      card.appendChild(qd);
    } else {
      card.appendChild(el('div', 'turn-q no-drag turn-q-empty', '（开场白）'));
    }

    if (turn.answer) {
      var a = truncate(turn.answer.text, limit);
      var ad = el('div', 'turn-a no-drag', Synapse.markdown.render(a.text));
      card.appendChild(ad);
    }

    if (turn.foldedCount > 0) {
      card.appendChild(el('div', 'turn-folded no-drag',
        '+' + turn.foldedCount + ' 条回复已折叠（详情查看）'));
    }

    var foot = el('div', 'turn-foot no-drag');
    [['detail', '详情'], ['followup', '追问'], ['fork', '分支']].forEach(function (pair) {
      var b = el('button', 'mini-btn', pair[1]);
      b.dataset.act = pair[0];
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (pair[0] === 'detail' && opts.onDetail) opts.onDetail(turn);
        if (pair[0] === 'followup' && opts.onFollowup) opts.onFollowup(turn);
        if (pair[0] === 'fork' && opts.onFork) opts.onFork(turn);
      });
      foot.appendChild(b);
    });
    card.appendChild(foot);

    makeDraggable(card, 'turn:' + opts.threadId + ':' + turn.seq, {
      getZoom: opts.getZoom,
      onMove: opts.onMove
      /* turn 卡点击无默认动作，不传 onClick */
    });
    return card;
  }

  Synapse.cards = {
    esc: esc,
    el: el,
    clearEl: clearEl,
    truncate: truncate,
    makeDraggable: makeDraggable,
    renderThreadCard: renderThreadCard,
    renderTurnCard: renderTurnCard
  };
})();
