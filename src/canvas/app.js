/* muse-knowmap · src/canvas/app.js
 * 应用状态机与组装：总览 / 会话两视图、详情 inspector、起草卡、
 * 快捷追问短语、选中追问、归档、定位、搜索、帮助。
 * 对标原项目 app.js 的 SPA 职责；写回一律经 provider 降级为复制。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  var els = {};
  var viewport = null;
  var provider = null;

  var state = {
    view: 'overview',
    threadId: null,
    threadTitle: '',
    turns: [],
    threadLayout: null,
    showArchived: false,
    search: '',
    workspaces: [],
    summaries: {},       /* threadId -> summary */
    draftOv: null,
    selBtn: null
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return Synapse.cards.esc(s); }
  function div(cls, html) { return Synapse.cards.el('div', cls, html); }
  function btn(cls, text) {
    var b = Synapse.cards.el('button', cls, null);
    b.textContent = text;
    return b;
  }

  /* ---------- 诊断行（黑匣子） ---------- */
  function setStatus(html) { if (els.status) els.status.innerHTML = html; }
  function fail(msg) { setStatus('加载出错：' + esc(msg || '未知错误')); }
  function toast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { els.toast.classList.remove('show'); }, 2200);
  }

  function clearCanvas() {
    els.cards.innerHTML = '';
    els.wires.innerHTML = '';
    hideSelBtn();
  }

  function getZoom() { return viewport ? viewport.get().zoom : 1; }

  function updateCrumb() {
    if (state.view === 'thread') {
      els.crumb.innerHTML = '<a href="#" id="crumbHome">← 历史归档</a> · ' + esc(state.threadTitle);
      var h = $('crumbHome');
      if (h) h.addEventListener('click', function (e) { e.preventDefault(); setView('archive'); });
    } else if (state.view === 'archive') {
      els.crumb.textContent = '📚 历史归档';
    } else {
      els.crumb.textContent = '🗺️ 工作区';
    }
  }

  function setView(v) {
    if (v === 'workspace') {
      state.view = 'workspace';
      renderWorkspace();
    } else {
      state.view = 'archive';
      state.search = '';
      if (els.search) els.search.value = '';
      renderArchive().catch(function (e) { fail(e.message); });
    }
    updateViewButtons();
  }

  function updateViewButtons() {
    var bw = $('btnWs'), ba = $('btnArchive');
    if (bw) bw.classList.toggle('active', state.view === 'workspace');
    if (ba) ba.classList.toggle('active', state.view === 'archive');
  }

  /* ================= 工作区（独立画布） ================= */
  function renderWorkspaceBar() {
    var wb = $('workspacebar');
    wb.innerHTML = '';
    wb.appendChild(Synapse.cards.el('span', 'wsbar-hint',
      '独立画布 · 创建/分支/递进/编辑/整理全部在地图内完成'));
    function mk(label, title, fn) {
      var b = Synapse.cards.el('button', 'mini-btn', label);
      b.title = title;
      b.addEventListener('click', fn);
      wb.appendChild(b);
      return b;
    }
    mk('＋ 新建对话', '在地图内创建独立对话', function () {
      Synapse.workspaceView.createRoot();
    });
    mk('导出 JSON', '导出工作区备份，可发给 Muse 协助整理', function () {
      if (typeof URL.createObjectURL !== 'function') {
        toast('当前环境不支持导出');
        return;
      }
      var blob = new Blob([Synapse.WS.exportJSON()], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'muse-workspace-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 2000);
    });
    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.style.display = 'none';
    fileInput.addEventListener('change', function () {
      var f = fileInput.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var count = Synapse.WS.importJSON(r.result);
          toast('已导入 ' + count + ' 个节点');
          renderWorkspace();
        } catch (e) { toast('导入失败：' + e.message); }
      };
      r.readAsText(f);
      fileInput.value = '';
    });
    wb.appendChild(fileInput);
    mk('导入 JSON', '从备份恢复工作区', function () { fileInput.click(); });
  }

  function renderWorkspace() {
    state.view = 'workspace';
    state.threadId = null;
    state.turns = [];
    els.inspector.hidden = true;
    $('threadbar').style.display = 'none';
    var wb = $('workspacebar');
    wb.style.display = '';
    renderWorkspaceBar();
    updateCrumb();
    updateViewButtons();
    clearCanvas();
    Synapse.workspaceView.mount({
      cardsEl: els.cards,
      wiresEl: els.wires,
      viewport: viewport,
      getZoom: getZoom,
      toast: toast,
      search: state.search,
      openSettings: openLlmSettings
    });
    var n = Synapse.WS.all().length;
    var llmOn = !!(Synapse.LLM.getProvider() || Synapse.LLM.initFromSaved());
    setStatus('🗺️ 工作区 · ' + n + ' 个对话 · 创建/分支/递进/编辑/整理全部在地图内完成' +
      ' · 🤖 回答' + (llmOn ? '可用' : '（先点 ⚙️ 配 API Key）') +
      ' · 滚轮缩放 · 拖空白平移 · 拖卡片头部调位置');
  }

  /* ================= 总览 ================= */
  function findSummary(id) { return state.summaries[id] || null; }

  function refreshOverviewLinks(layout) {
    var byId = {};
    layout.cards.forEach(function (c) { byId[c.id] = currentCardPos(c.id) || c; });
    Synapse.renderConnectors(els.wires, byId,
      layout.links.map(function (l) { return { fromKey: l.fromId, toKey: l.toId, branch: true }; }),
      'h');
  }

  function currentCardPos(id) {
    var n = els.cards.querySelector('[data-tid="' + id + '"]');
    if (!n) return null;
    return { x: parseFloat(n.style.left) || 0, y: parseFloat(n.style.top) || 0,
             w: 300, h: 132 };
  }

  async function renderArchive() {
    state.view = 'archive';
    state.threadId = null;
    state.turns = [];
    els.inspector.hidden = true;
    $('threadbar').style.display = 'none';
    $('workspacebar').style.display = 'none';
    updateCrumb();
    updateViewButtons();
    clearCanvas();

    var workspaces = await provider.listWorkspaces();
    state.workspaces = workspaces;
    var threadLists = {};
    var totalMsgs = 0, totalCards = 0;
    var summaries = {};
    for (var i = 0; i < workspaces.length; i++) {
      var ws = workspaces[i];
      var list = await provider.listThreads(ws.id);
      list.forEach(function (t) { summaries[t.id] = t; });
      list = list.filter(function (t) {
        return state.showArchived ? true : !Synapse.store.isArchived(t.id);
      });
      if (state.search) {
        var q = state.search.toLowerCase();
        list = list.filter(function (t) { return (t.title || '').toLowerCase().indexOf(q) >= 0; });
      }
      threadLists[ws.id] = list;
      totalCards += list.length;
      list.forEach(function (t) { totalMsgs += t.messageCount; });
    }
    state.summaries = summaries;

    var layout = Synapse.layoutOverview(workspaces, threadLists);

    layout.lanes.forEach(function (l) {
      var list = threadLists[l.id] || [];
      var lab = div('lane-label no-pan',
        esc(l.title) + '（' + list.length + '）' +
        (list.length ? '' : '<span class="lane-empty"> · 空</span>'));
      lab.style.left = l.x + 'px';
      lab.style.top = l.y + 'px';
      els.cards.appendChild(lab);
    });

    layout.cards.forEach(function (c) {
      var s = findSummary(c.id);
      if (!s) return;
      var cardEl = Synapse.cards.renderThreadCard(s, {
        archived: Synapse.store.isArchived(s.id),
        getZoom: getZoom,
        onMove: function () { refreshOverviewLinks(layout); },
        onOpen: function (id) { openThread(id); },
        onArchive: function (id) { toggleArchive(id); }
      });
      cardEl.style.left = c.x + 'px';
      cardEl.style.top = c.y + 'px';
      els.cards.appendChild(cardEl);
    });

    /* 空画布起草（对标原项目 draft 卡） */
    var maxY = 120;
    layout.cards.forEach(function (c) { maxY = Math.max(maxY, c.y + c.h); });
    var nc = div('card draft-new-card no-pan', '＋ 起草新对话');
    nc.style.left = '60px';
    nc.style.top = (maxY + 40) + 'px';
    nc.addEventListener('click', function () { draftNew(); });
    els.cards.appendChild(nc);

    refreshOverviewLinks(layout);

    var archN = Synapse.store.getArchivedIds().length;
    setStatus('📚 历史归档 · 已加载 ' + totalCards + ' 个窗口 · ' + totalMsgs + ' 条消息' +
      (archN && !state.showArchived ? ' · 📦 ' + archN + ' 个已归档（点工具栏 📦 查看）' : '') +
      ' · 滚轮缩放 · 拖空白平移 · 拖卡片调位置 · 点卡片进入 · 右下角可提问');
  }

  function toggleArchive(id) {
    var on = !Synapse.store.isArchived(id);
    Synapse.store.setArchived(id, on);
    toast(on ? '已归档' : '已恢复');
    if (state.view === 'archive') renderArchive().catch(function (e) { fail(e.message); });
  }

  /* ================= 会话 ================= */
  async function openThread(threadId) {
    var th = await provider.getThread(threadId);
    state.view = 'thread';
    state.threadId = threadId;
    state.threadTitle = th.title;
    state.turns = Synapse.projectThread(th.messages || [], { threadId: threadId });
    renderThread();
    if (viewport) viewport.reset();
    updateCrumb();
  }

  function cardPosFromDom(seq) {
    var n = els.cards.querySelector('[data-seq="' + seq + '"]');
    if (!n) return null;
    return { x: parseFloat(n.style.left) || 0, y: parseFloat(n.style.top) || 0, w: 340, h: 300 };
  }

  function redrawThreadLinks() {
    var layout = state.threadLayout;
    if (!layout) return;
    var byId = {};
    layout.cards.forEach(function (c) {
      byId['turn:' + c.seq] = cardPosFromDom(c.seq) || c;
    });
    Synapse.renderConnectors(els.wires, byId,
      layout.links.map(function (l) {
        return { fromKey: 'turn:' + l.fromSeq, toKey: 'turn:' + l.toSeq, branch: l.branch };
      }), 'v');
  }

  function renderThread() {
    clearCanvas();
    els.inspector.hidden = true;
    renderPhraseBar();

    var layout = Synapse.layoutThread(state.threadId, state.turns);
    state.threadLayout = layout;

    layout.cards.forEach(function (c) {
      var turn = state.turns[c.seq - 1];
      if (!turn) return;
      var cardEl = Synapse.cards.renderTurnCard(turn, {
        threadId: state.threadId,
        collapsed: c.collapsed,
        collapsedCount: c.collapsedCount,
        getZoom: getZoom,
        onMove: redrawThreadLinks,
        onDetail: showInspector,
        onFollowup: draftFollowup,
        onFork: draftFork,
        onAnchor: function (t, anchorEl) {
          Synapse.showAnchorPicker(anchorEl, state.threadId, t, state.turns, function () {
            renderThread();
          });
        },
        onToggleCollapse: function (t) {
          Synapse.store.toggleCollapsed('c:' + state.threadId + ':' + t.seq);
          renderThread();
        }
      });
      cardEl.style.left = c.x + 'px';
      cardEl.style.top = c.y + 'px';
      els.cards.appendChild(cardEl);
    });

    redrawThreadLinks();

    var vis = layout.cards.length;
    var total = state.turns.length;
    setStatus('窗口「' + esc(state.threadTitle) + '」· ' + total + ' 轮' +
      (vis < total ? '（' + (total - vis) + ' 轮已折叠）' : '') +
      ' · 紫色虚线=分支引用 · ⑂=重选锚点 · ▼/▶=折叠子树 · 点详情看全文');

    /* 定位到最新一轮 */
    if (layout.cards.length) {
      var last = layout.cards[layout.cards.length - 1];
      if (viewport) viewport.focusOn(last.x, last.y, last.w, last.h);
    }
  }

  function showInspector(turn) {
    function block(label, m, cls) {
      return '<div class="insp-msg ' + cls + '">' +
        '<div class="insp-meta">' + esc(label) + ' · ' + esc(Synapse.fmtTime(m.epoch)) +
        ' · 全文 ' + (m.len || 0) + ' 字</div>' +
        '<div class="insp-text">' + Synapse.markdown.render(m.text) + '</div></div>';
    }
    var html = '<div class="insp-head"><span>第 ' + turn.seq + ' 轮 · 详情</span>' +
      '<button id="inspClose" title="关闭">✕</button></div><div class="insp-body">';
    if (turn.question) html += block('你的提问', turn.question, 'q');
    else html += '<div class="insp-msg q"><div class="insp-meta">开场白（首条提问前的回复）</div></div>';
    turn.answers.forEach(function (a, i) {
      html += block(i === turn.answers.length - 1 ? 'Muse 的回答（终答）' : 'Muse 的回复 ' + (i + 1), a, 'a');
    });
    html += '</div>';
    els.inspector.innerHTML = html;
    els.inspector.hidden = false;
    var c = $('inspClose');
    if (c) c.addEventListener('click', hideInspector);
  }
  function hideInspector() { if (els.inspector) els.inspector.hidden = true; }

  /* ================= 起草 / 提问 ================= */
  function openDraft(prefill, contextLine) {
    closeDraft();
    var ov = div('draft-overlay no-pan');
    var card = div('draft-card');
    if (contextLine) card.appendChild(div('draft-ctx', esc(contextLine)));
    var ta = Synapse.cards.el('textarea', 'draft-text', null);
    ta.value = prefill || '';
    ta.placeholder = '在这里写下要问 Muse 的话，复制后粘贴到新对话…';
    card.appendChild(ta);
    var row = div('draft-row');
    var copyB = btn('primary-btn', '复制提问');
    copyB.addEventListener('click', function () { copyDraftText(ta.value); });
    var cancelB = btn('', '取消');
    cancelB.addEventListener('click', closeDraft);
    row.appendChild(copyB); row.appendChild(cancelB);
    card.appendChild(row);
    card.appendChild(div('draft-hint',
      '快照版说明：地图无法直接写入 Muse 会话。复制后，在 Muse 新对话中粘贴发送即可。'));
    ov.appendChild(card);
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) closeDraft(); });
    document.body.appendChild(ov);
    state.draftOv = ov;
    setTimeout(function () { ta.focus(); }, 30);
  }

  function closeDraft() {
    if (state.draftOv && state.draftOv.parentNode) {
      state.draftOv.parentNode.removeChild(state.draftOv);
    }
    state.draftOv = null;
  }

  function copyDraftText(text) {
    Synapse.copyText(text,
      function () { toast('已复制，去新对话粘贴即可'); closeDraft(); },
      function () { toast('自动复制失败：请在框内手动全选复制'); });
  }

  function draftFollowup(turn) {
    var anchor = turn.question || turn.answer;
    if (!anchor) return;
    openDraft(Synapse.buildPrompt('followup', {
      threadTitle: state.threadTitle,
      turnSeq: turn.seq,
      role: anchor.role,
      ts: Synapse.fmtTime(anchor.epoch),
      excerpt: anchor.text
    }), '追问 · 第 ' + turn.seq + ' 轮');
  }

  function draftFork(turn) {
    provider.forkThread(state.threadId, turn.seq).then(function (res) {
      openDraft(res.text, '从第 ' + turn.seq + ' 轮创建分支');
    }).catch(function (e) { fail(e.message); });
  }

  function draftNew() {
    provider.createThread(null, {}).then(function (res) {
      openDraft(res.text, '起草新对话');
    }).catch(function (e) { fail(e.message); });
  }

  function fabAction() {
    if (state.view === 'workspace') {
      Synapse.workspaceView.createRoot();
    } else if (state.view === 'thread') {
      openDraft(Synapse.buildPrompt('ask', { threadTitle: state.threadTitle }), '向当前窗口提问');
    } else {
      draftNew();
    }
  }

  /* ================= 快捷追问短语 ================= */
  function getPhrases() {
    return Synapse.store.getQuickPhrases() || Synapse.config.quickPhrases.slice();
  }

  function renderPhraseBar() {
    var bar = $('threadbar');
    bar.innerHTML = '';
    if (state.view !== 'thread') { bar.style.display = 'none'; return; }
    bar.style.display = '';
    getPhrases().forEach(function (p) {
      var b = btn('phrase-chip', p);
      b.title = '点击以此快捷追问';
      b.addEventListener('click', function () { openDraft(p, '快捷追问'); });
      bar.appendChild(b);
    });
    var editB = btn('phrase-chip phrase-edit', '⚙️');
    editB.title = '编辑快捷短语';
    editB.addEventListener('click', openPhraseEditor);
    bar.appendChild(editB);
  }

  function openPhraseEditor() {
    closeDraft();
    var ov = div('draft-overlay no-pan');
    var card = div('draft-card');
    card.appendChild(div('draft-ctx', '编辑快捷追问短语（最多 ' +
      Synapse.config.quickPhraseMax + ' 条，每条 ≤' + Synapse.config.quickPhraseLen + ' 字）'));
    var list = div('phrase-list');
    function refresh() {
      list.innerHTML = '';
      getPhrases().forEach(function (p, i) {
        var row = div('phrase-row');
        var s = Synapse.cards.el('span', '', null);
        s.textContent = p;
        var x = btn('mini-btn', '✕');
        x.addEventListener('click', function () {
          var arr = getPhrases();
          arr.splice(i, 1);
          Synapse.store.setQuickPhrases(arr);
          refresh(); renderPhraseBar();
        });
        row.appendChild(s); row.appendChild(x);
        list.appendChild(row);
      });
    }
    refresh();
    card.appendChild(list);
    var addRow = div('phrase-add-row');
    var inp = Synapse.cards.el('input', '', null);
    inp.placeholder = '新短语…';
    inp.maxLength = Synapse.config.quickPhraseLen;
    var addB = btn('mini-btn', '添加');
    addB.addEventListener('click', function () {
      var v = inp.value.trim();
      if (!v) return;
      var arr = getPhrases();
      if (arr.length >= Synapse.config.quickPhraseMax) { toast('已达上限'); return; }
      if (arr.indexOf(v) >= 0) { toast('已存在'); return; }
      arr.push(v);
      Synapse.store.setQuickPhrases(arr);
      inp.value = '';
      refresh(); renderPhraseBar();
    });
    addRow.appendChild(inp); addRow.appendChild(addB);
    card.appendChild(addRow);
    var closeB = btn('', '完成');
    closeB.addEventListener('click', closeDraft);
    var row = div('draft-row');
    row.appendChild(closeB);
    card.appendChild(row);
    ov.appendChild(card);
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) closeDraft(); });
    document.body.appendChild(ov);
    state.draftOv = ov;
  }

  /* ================= 选中文字追问 ================= */
  function bindSelectionFollowup() {
    document.addEventListener('mouseup', function (e) {
      if (state.view !== 'thread') { hideSelBtn(); return; }
      var sel = window.getSelection();
      var text = sel ? sel.toString().trim() : '';
      var t = e.target;
      var inCard = t && t.closest ? t.closest('.turn-card') : null;
      var inText = t && t.closest ? t.closest('.turn-q, .turn-a') : null;
      if (!inCard || !inText || !text) { hideSelBtn(); return; }
      var seq = parseInt(inCard.dataset.seq, 10);
      showSelBtn(e.clientX, e.clientY, function () {
        openDraft(Synapse.buildPrompt('followup', {
          threadTitle: state.threadTitle,
          turnSeq: seq,
          role: 'assistant',
          ts: '',
          excerpt: text
        }), '选中文字追问 · 第 ' + seq + ' 轮');
        if (sel) sel.removeAllRanges();
      });
    });
    document.addEventListener('mousedown', function (e) {
      if (state.selBtn && e.target !== state.selBtn) hideSelBtn();
    });
  }

  function showSelBtn(x, y, fn) {
    hideSelBtn();
    var b = btn('sel-followup no-pan', '💬 追问');
    b.style.left = x + 'px';
    b.style.top = (y - 40) + 'px';
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      hideSelBtn();
      fn();
    });
    document.body.appendChild(b);
    state.selBtn = b;
  }

  function hideSelBtn() {
    if (state.selBtn && state.selBtn.parentNode) {
      state.selBtn.parentNode.removeChild(state.selBtn);
    }
    state.selBtn = null;
  }

  /* ================= 工具栏 / 搜索 / 帮助 ================= */
  function focusLatest() {
    if (state.view === 'workspace') {
      Synapse.workspaceView.focusLatest();
      return;
    }
    if (state.view === 'thread') {
      var last = els.cards.querySelector('.turn-card:last-of-type');
      if (last && viewport) {
        viewport.focusOn(parseFloat(last.style.left) || 0,
          parseFloat(last.style.top) || 0, 340, 300);
      }
      return;
    }
    /* 历史归档：定位到最近活跃的窗口卡 */
    var best = null, bestTs = -1;
    Object.keys(state.summaries).forEach(function (id) {
      var s = state.summaries[id];
      if (!Synapse.store.isArchived(id) && s.lastActiveTs > bestTs) {
        bestTs = s.lastActiveTs; best = id;
      }
    });
    var n = best ? els.cards.querySelector('[data-tid="' + best + '"]') : null;
    if (n && viewport) {
      viewport.focusOn(parseFloat(n.style.left) || 0, parseFloat(n.style.top) || 0, 300, 132);
      n.classList.add('flash');
      setTimeout(function () { n.classList.remove('flash'); }, 1200);
    }
  }

  var searchTimer = 0;
  function bindToolbar() {
    $('btnWs').addEventListener('click', function () { setView('workspace'); });
    $('btnArchive').addEventListener('click', function () { setView('archive'); });
    $('btnFocus').addEventListener('click', focusLatest);
    $('btnArchiveView').addEventListener('click', function () {
      state.showArchived = !state.showArchived;
      this.classList.toggle('active', state.showArchived);
      if (state.view === 'archive') renderArchive().catch(function (e) { fail(e.message); });
      else toast(state.showArchived ? '已在历史归档显示归档' : '已隐藏归档');
    });
    $('btnDraft').addEventListener('click', function () {
      if (state.view === 'workspace') Synapse.workspaceView.createRoot();
      else draftNew();
    });
    $('btnLlm').addEventListener('click', openLlmSettings);
    $('btnHelp').addEventListener('click', showHelp);
    els.fab.addEventListener('click', fabAction);
    els.search.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.search = els.search.value.trim();
        if (state.view === 'archive') {
          renderArchive().catch(function (e) { fail(e.message); });
        } else if (state.view === 'workspace') {
          renderWorkspace();
        } else {
          searchInThread(state.search);
        }
      }, 250);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        hideInspector(); closeDraft(); hideSelBtn(); hideHelp();
        Synapse.closeAnchorPicker();
      }
    });
  }

  function searchInThread(q) {
    if (!q) return;
    q = q.toLowerCase();
    for (var i = 0; i < state.turns.length; i++) {
      var t = state.turns[i];
      var hay = ((t.question ? t.question.text : '') + ' ' +
                 t.answers.map(function (a) { return a.text; }).join(' ')).toLowerCase();
      if (hay.indexOf(q) >= 0) {
        var n = els.cards.querySelector('[data-seq="' + t.seq + '"]');
        if (n && viewport) {
          viewport.focusOn(parseFloat(n.style.left) || 0,
            parseFloat(n.style.top) || 0, 340, 300);
          n.classList.add('flash');
          setTimeout(function () { n.classList.remove('flash'); }, 1200);
        }
        return;
      }
    }
    toast('本窗口内未找到');
  }

  function showHelp() {
    hideHelp();
    var ov = div('draft-overlay no-pan');
    ov.id = 'helpOverlay';
    var card = div('draft-card help-card');
    card.innerHTML =
      '<div class="draft-ctx">使用说明</div>' +
      '<div class="help-body">' +
      '<p><b>🗺️ 工作区</b>（默认）：独立画布，与历史归档拆分。在地图内<b>新建对话</b>；' +
      '<b>⬇递进</b>是主线往前走一步；<b>⑂分支</b>是把没看懂的细节拉出来单独问（紫色虚线连回父节点），问完折叠收起、回到主线。' +
      '创建、分支、递进、编辑、整理、折叠、删除、导入导出——全部在地图内完成，不用回去。</p>' +
      '<p><b>拿回答</b>（两条路）：① 节点内点"🤖 回答"，用顶栏 ⚙️ 配置的 LLM API 在地图内直接回答' +
      '（回答来自配置的模型，不是 Muse 本人）；② 点"📋 复制提问"，粘贴到对话里问 Muse，再把答案粘贴回节点的回答框。</p>' +
      '<p><b>📚 历史归档</b>：会话的只读快照。一个 turn（一问+折叠的回复）一张卡；' +
      '卡片「追问」/「分支」、选中文字 💬、快捷短语、右下角 ✏️ 生成带上下文的提问草稿，复制后发送。</p>' +
      '<p><b>画布</b>：滚轮缩放（0.6–4×），拖空白平移，拖卡片头部调整位置（自动保存）。</p>' +
      '<p><b>换数据源</b>：见 docs/api.md —— 注册新的 DataProvider 即可，画布代码不用改。</p>' +
      '</div>';
    var row = div('draft-row');
    var b = btn('primary-btn', '知道了');
    b.addEventListener('click', hideHelp);
    row.appendChild(b);
    card.appendChild(row);
    ov.appendChild(card);
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) hideHelp(); });
    document.body.appendChild(ov);
  }
  function hideHelp() {
    var old = $('helpOverlay');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  /* ================= LLM 设置（地图内回答） ================= */
  function openLlmSettings() {
    hideLlmSettings();
    var cfg = Synapse.LLM.getConfig() || {};
    var ov = div('draft-overlay no-pan');
    ov.id = 'llmSettings';
    var card = div('draft-card');
    card.innerHTML =
      '<div class="draft-ctx">⚙️ 地图内回答设置</div>' +
      '<div class="help-body">' +
      '<p style="color:#8b949e;font-size:12px;line-height:1.7">' +
      '工作区节点的"🤖 回答"走这里配置的 LLM API（OpenAI 兼容接口，默认 DeepSeek，支持浏览器直接调用）。<br>' +
      'API Key 只存在你的浏览器本地，不会上传。<br>' +
      '<b>注意：回答来自你配置的模型，不是 Muse 本人。</b>要 Muse 的回答，用"📋 复制提问"粘贴到对话里问。' +
      '</p></div>';
    function field(label, id, val, type, ph) {
      var wrap = div('');
      wrap.style.margin = '8px 0';
      var lb = document.createElement('label');
      lb.style.cssText = 'display:block;font-size:12px;color:#8b949e;margin-bottom:4px';
      lb.textContent = label;
      var inp = document.createElement('input');
      inp.id = id;
      inp.type = type || 'text';
      inp.value = val || '';
      inp.placeholder = ph || '';
      inp.style.cssText = 'width:100%;box-sizing:border-box;background:#0d1117;color:#c9d1d9;' +
        'border:1px solid #30363d;border-radius:6px;padding:8px;font-size:13px';
      wrap.appendChild(lb);
      wrap.appendChild(inp);
      card.appendChild(wrap);
      return inp;
    }
    var baseInp = field('API 地址', 'llmBase', cfg.baseUrl || 'https://api.deepseek.com',
      'text', 'https://api.deepseek.com');
    var keyInp = field('API Key', 'llmKey', cfg.apiKey || '', 'password', 'sk-…');
    var modelInp = field('模型', 'llmModel', cfg.model || 'deepseek-chat',
      'text', 'deepseek-chat');
    var row = div('draft-row');
    var testB = btn('', '测试连接');
    var saveB = btn('primary-btn', '保存');
    var closeB = btn('', '关闭');
    var msg = div('');
    msg.style.cssText = 'font-size:12px;color:#8b949e;min-height:18px;margin-top:6px';
    testB.addEventListener('click', function () {
      msg.textContent = '正在测试…';
      msg.style.color = '#8b949e';
      var tmp = Synapse.LLM.setProvider('openai-compatible', {
        baseUrl: baseInp.value.trim(),
        apiKey: keyInp.value.trim(),
        model: modelInp.value.trim()
      });
      tmp.ping().then(function () {
        msg.style.color = '#3fb950';
        msg.textContent = '连接成功 ✓';
      }).catch(function (e) {
        msg.style.color = '#f85149';
        msg.textContent = '失败：' + (e.message || e);
      });
    });
    saveB.addEventListener('click', function () {
      Synapse.LLM.saveConfig({
        provider: 'openai-compatible',
        baseUrl: baseInp.value.trim() || 'https://api.deepseek.com',
        apiKey: keyInp.value.trim(),
        model: modelInp.value.trim() || 'deepseek-chat'
      });
      Synapse.LLM.initFromSaved();
      toast(keyInp.value.trim() ? '已保存，节点可点 🤖 回答' : '已保存（未填 Key，🤖 回答不可用）');
      hideLlmSettings();
    });
    closeB.addEventListener('click', hideLlmSettings);
    row.appendChild(testB);
    row.appendChild(saveB);
    row.appendChild(closeB);
    card.appendChild(row);
    card.appendChild(msg);
    ov.appendChild(card);
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) hideLlmSettings(); });
    document.body.appendChild(ov);
  }
  function hideLlmSettings() {
    var old = $('llmSettings');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  /* ================= 启动 ================= */
  async function init() {
    els = {
      view: $('viewport'), world: $('world'), wires: $('wires'), cards: $('cards'),
      status: $('statusbar'), search: $('search'), crumb: $('crumb'),
      inspector: $('inspector'), toast: $('toast'), fab: $('askFab')
    };
    window.addEventListener('error', function (e) {
      fail((e && e.message) || '未知错误');
    });
    try {
      provider = Synapse.API.setProvider(
        Synapse.config.dataSource, Synapse.config.dataSourceOptions);
      viewport = Synapse.createViewport(els.view, els.world);
      bindToolbar();
      bindSelectionFollowup();
      renderWorkspace();
    } catch (err) {
      fail(err && err.message);
    }
  }

  Synapse.App = {
    init: init,
    state: state,
    renderWorkspace: renderWorkspace,
    renderArchive: renderArchive,
    openThread: openThread
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { init(); });
  } else {
    init();
  }
})();
