/* muse-knowmap · src/canvas/workspace.js
* 独立工作区画布：与"历史归档"拆分。用户在地图内创建对话节点，
* 每个节点独立；递进是主线往前走一步，分支是把没看懂的细节拉出来单独问。
* 创建、分支、递进、编辑、整理、折叠、删除、导入导出——全部在地图内完成。
* 唯一需要"出去"的是拿回答：复制提问→在对话里问→把答案粘贴回节点。
*/
(function () {
'use strict';
window.Synapse = window.Synapse || {};

var LS_KEY = 'muse-synapse.workspace.v1';
var CARD_W = 340, CARD_H = 360;

function loadData() {
try {
var raw = localStorage.getItem(LS_KEY);
if (raw) {
var d = JSON.parse(raw);
if (d && typeof d.nodes === 'object') {
d.seq = d.seq || 0;
return d;
}
}
} catch (e) {}
return { version: 1, nodes: {}, seq: 0};
}

function saveData(d) {
try { localStorage.setItem(LS_KEY, JSON.stringify(d));} catch (e) {}
}

/* 通用复制：Clipboard API -> execCommand -> 手动 */
Synapse.copyText = function (text, onOk, onFail) {
function fallback() {
try {
var ta = document.createElement('textarea');
ta.value = text;
ta.style.position = 'fixed'; ta.style.opacity = '0';
document.body.appendChild(ta);
ta.select();
var ok = false;
try { ok = document.execCommand('copy');} catch (e) {}
document.body.removeChild(ta);
(ok? onOk: onFail)();
} catch (e) { onFail();}
}
if (navigator.clipboard && navigator.clipboard.writeText) {
navigator.clipboard.writeText(text).then(onOk, fallback);
} else {
fallback();
}
};

var WS = {
data: loadData(),

save: function () { saveData(this.data);},

all: function () {
var out = [];
var self = this;
Object.keys(this.data.nodes).forEach(function (id) { out.push(self.data.nodes[id]);});
out.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0);});
return out;
},

get: function (id) { return this.data.nodes[id] || null;},

create: function (opts) {
opts = opts || {};
this.data.seq += 1;
var id = 'n' + this.data.seq.toString(36) +
Date.now().toString(36).slice(-4);
var node = {
id: id,
title: opts.title || '新对话',
question: opts.question || '',
answer: opts.answer || '',
x: Math.round(opts.x!= null? opts.x: 120),
y: Math.round(opts.y!= null? opts.y: 80),
parentId: opts.parentId || null,
kind: opts.kind || 'root', /* root | branch | followup */
createdAt: Date.now()
};
this.data.nodes[id] = node;
this.save();
return node;
},

update: function (id, patch) {
var n = this.get(id);
if (!n) return;
Object.keys(patch || {}).forEach(function (k) {
if (k!== 'id') n[k] = patch[k];
});
this.save();
},

/* 删除节点：子节点上移给被删节点的父（不断结构、不丢数据） */
remove: function (id) {
var n = this.get(id);
if (!n) return;
var self = this;
this.all().forEach(function (c) {
if (c.parentId === id) {
c.parentId = n.parentId;
if (c.kind!== 'root' &&!n.parentId) c.kind = 'root';
}
});
delete this.data.nodes[id];
this.save();
},

childrenOf: function (id) {
return this.all().filter(function (n) { return n.parentId === id;});
},

descendantsOf: function (id) {
var out = [], self = this;
(function walk(pid) {
self.childrenOf(pid).forEach(function (c) { out.push(c.id); walk(c.id);});
})(id);
return out;
},

exportJSON: function () {
return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(),
nodes: this.data.nodes, seq: this.data.seq}, null, 2);
},

importJSON: function (text) {
var d = JSON.parse(text);
if (!d || typeof d.nodes!== 'object') throw new Error('文件格式不对：缺少 nodes');
var count = 0;
Object.keys(d.nodes).forEach(function (id) {
var n = d.nodes[id];
if (n && typeof n.title === 'string') count++;
});
if (!count) throw new Error('文件中没有可用节点');
this.data = { version: 1, nodes: d.nodes, seq: d.seq || count};
this.save();
return count;
}
};
Synapse.WS = WS;

/* ---------- 布局小工具 ---------- */
function overlaps(a, b) {
return a.x < b.x + b.w && a.x + a.w > b.x &&
a.y < b.y + b.h && a.y + a.h > b.y;
}
function freeSpot(x, y, placed) {
var p = { x: x, y: y, w: CARD_W, h: CARD_H};
var guard = 0, hit = true;
while (hit && guard++ < 300) {
hit = false;
for (var i = 0; i < placed.length; i++) {
if (overlaps(p, placed[i])) { p.y = placed[i].y + placed[i].h + 28; hit = true; break;}
}
}
return p;
}

var KIND_LABEL = { root: '对话', branch: '⑂分支', followup: '⬇递进'};
var KIND_CLS = { root: 'k-root', branch: 'k-branch', followup: 'k-followup'};

/* ---------- 视图 ---------- */
var view = {
deps: null,
saveTimers: {},

mount: function (deps) {
this.deps = deps;
this.render();
},

queueSave: function (id, patch) {
var self = this;
clearTimeout(this.saveTimers[id]);
this.saveTimers[id] = setTimeout(function () {
WS.update(id, patch);
}, 400);
},

render: function () {
var deps = this.deps;
var cardsEl = deps.cardsEl, wiresEl = deps.wiresEl;
Synapse.cards.clearEl(cardsEl);
Synapse.cards.clearEl(wiresEl);

var self = this;
var q = (deps.search || '').toLowerCase();
var nodes = WS.all().filter(function (n) {
return !q || (n.title + ' ' + n.question + ' ' + n.answer).toLowerCase().indexOf(q) >= 0;
});

/* 折叠：隐藏被折叠根的子孙 */
var hidden = {};
nodes.forEach(function (n) {
if (WS.childrenOf(n.id).length &&
Synapse.store.isCollapsed('c:ws:' + n.id)) {
WS.descendantsOf(n.id).forEach(function (d) { hidden[d] = true;});
}
});

var placed = [];
var byId = {};
nodes.forEach(function (n) {
if (hidden[n.id]) return;
var el = self.renderNode(n);
cardsEl.appendChild(el);
placed.push({ x: n.x, y: n.y, w: CARD_W, h: CARD_H});
byId[n.id] = { x: n.x, y: n.y, w: CARD_W, h: CARD_H};
});

/* 空画布：新建卡 + 提示 */
if (!nodes.length) {
var hint = Synapse.cards.el('div', 'ws-hint no-pan',
'<b>🗺️ 工作区</b>——独立画布，与历史归档拆分。<br>' +
'在这里创建对话：⬇递进是主线往前走一步，⑂分支是把没看懂的细节拉出来单独问、问完折叠收起。<br>' +
'创建、分支、递进、编辑、整理全部在地图内完成；拿回答时复制提问去问 Muse，答案粘贴回来即可。');
hint.style.left = '120px'; hint.style.top = '60px';
cardsEl.appendChild(hint);
}
var nc = Synapse.cards.el('div', 'card draft-new-card no-pan', '＋ 新建对话');
var spot = freeSpot(120, nodes.length? 560: 260, placed);
nc.style.left = spot.x + 'px'; nc.style.top = spot.y + 'px';
nc.addEventListener('click', function () { self.createRoot();});
cardsEl.appendChild(nc);

/* 连线：分支走横向紫色虚线，递进走纵向实线（单遍绘制，无离体节点） */
var branchLinks = [], followLinks = [];
nodes.forEach(function (n) {
if (!n.parentId || hidden[n.id] || hidden[n.parentId]) return;
if (!byId[n.parentId] ||!byId[n.id]) return;
var lk = { fromKey: n.parentId, toKey: n.id, branch: n.kind === 'branch'};
(n.kind === 'branch'? branchLinks: followLinks).push(lk);
});
function drawWsLinks(svg, boxes) {
Synapse.cards.clearEl(svg);
Synapse.drawConnectors(svg, boxes, branchLinks, 'h');
Synapse.drawConnectors(svg, boxes, followLinks, 'v');
}
drawWsLinks(wiresEl, byId);

this.refreshLinks = function () {
var b2 = {};
nodes.forEach(function (n) {
if (hidden[n.id]) return;
var elc = cardsEl.querySelector('[data-nid="' + n.id + '"]');
if (elc) b2[n.id] = {
x: parseFloat(elc.style.left) || n.x,
y: parseFloat(elc.style.top) || n.y, w: CARD_W, h: CARD_H};
});
drawWsLinks(wiresEl, b2);
};
},

renderNode: function (n) {
var self = this, deps = this.deps;
var card = Synapse.cards.el('div',
'card node-card ' + (KIND_CLS[n.kind] || 'k-root'));
card.dataset.nid = n.id;
card.style.left = n.x + 'px';
card.style.top = n.y + 'px';

var head = Synapse.cards.el('div', 'node-head');
var badge = Synapse.cards.el('span', 'badge kind-badge', KIND_LABEL[n.kind] || '对话');
head.appendChild(badge);
var title = document.createElement('input');
title.className = 'node-title';
title.value = n.title || '';
title.placeholder = '对话标题…';
title.spellcheck = false;
title.addEventListener('input', function () { self.queueSave(n.id, { title: title.value});});
head.appendChild(title);

var kids = WS.childrenOf(n.id);
if (kids.length) {
var col = Synapse.cards.el('button', 'collapse-btn',
Synapse.store.isCollapsed('c:ws:' + n.id)? '▶': '▼');
col.title = '折叠/展开后续节点';
col.addEventListener('click', function (e) {
e.stopPropagation();
Synapse.store.toggleCollapsed('c:ws:' + n.id);
self.render();
});
head.appendChild(col);
}
var del = Synapse.cards.el('button', 'node-del', '🗑');
del.title = '删除节点';
del.addEventListener('click', function (e) {
e.stopPropagation();
if (del.dataset.armed) {
WS.remove(n.id);
deps.toast('已删除（子节点已上移）');
self.render();
} else {
del.dataset.armed = '1';
del.textContent = '确认？';
setTimeout(function () {
del.dataset.armed = '';
del.textContent = '🗑';
}, 2500);
}
});
head.appendChild(del);
card.appendChild(head);

var qta = document.createElement('textarea');
qta.className = 'node-q no-drag';
qta.placeholder = '在地图里写下要问的话…';
qta.value = n.question || '';
qta.addEventListener('input', function () { self.queueSave(n.id, { question: qta.value});});
card.appendChild(qta);

var ata = document.createElement('textarea');
ata.className = 'node-a no-drag';
ata.placeholder = '粘贴 Muse 的回答…（可选）';
ata.value = n.answer || '';
ata.addEventListener('input', function () { self.queueSave(n.id, { answer: ata.value});});
card.appendChild(ata);

var foot = Synapse.cards.el('div', 'node-foot no-drag');
var copyB = Synapse.cards.el('button', 'mini-btn', '📋 复制提问');
copyB.title = '复制后去对话里问 Muse';
copyB.addEventListener('click', function (e) {
e.stopPropagation();
var text = '（从对话地图·工作区发起）\n\n' +
(n.title? '\n': '') + (qta.value || '(空提问)');
Synapse.copyText(text,
function () { deps.toast('已复制，去对话里粘贴提问即可');},
function () { deps.toast('复制失败：请手动复制');});
});
var askB = Synapse.cards.el('button', 'mini-btn', '🤖 回答');
askB.title = '用配置的 LLM API 在地图内直接回答（不是 Muse 本人）';
askB.addEventListener('click', function (e) { e.stopPropagation(); self.askNode(n, qta, ata, askB);});
var brB = Synapse.cards.el('button', 'mini-btn', '⑂ 分支');
brB.title = '把没看懂的细节拉出来单独问（地图内完成）';
brB.addEventListener('click', function (e) { e.stopPropagation(); self.createChild(n, 'branch');});
var foB = Synapse.cards.el('button', 'mini-btn', '⬇ 递进');
foB.title = '主线往前走一步（地图内完成）';
foB.addEventListener('click', function (e) { e.stopPropagation(); self.createChild(n, 'followup');});
foot.appendChild(copyB); foot.appendChild(askB); foot.appendChild(brB); foot.appendChild(foB);
card.appendChild(foot);

Synapse.cards.makeDraggable(card, 'ws:' + n.id, {
getZoom: deps.getZoom,
persist: false,
onMove: function (x, y) {
WS.update(n.id, { x: Math.round(x), y: Math.round(y)});
if (self.refreshLinks) self.refreshLinks();
}
});
return card;
},

placedBoxes: function () {
return WS.all().map(function (n) { return { x: n.x, y: n.y, w: CARD_W, h: CARD_H};});
},

createRoot: function () {
var spot = freeSpot(120, 80, this.placedBoxes());
var n = WS.create({ x: spot.x, y: spot.y, kind: 'root'});
this.render();
this.focusNode(n.id);
return n;
},

createChild: function (parent, kind) {
var dx = kind === 'branch'? (Synapse.config.branchOffsetX || 365): 0;
var dy = kind === 'branch'? 0: CARD_H + 60;
var spot = freeSpot(parent.x + dx, parent.y + dy, this.placedBoxes());
var n = WS.create({
x: spot.x, y: spot.y,
parentId: parent.id, kind: kind,
title: (kind === 'branch'? '分支：': '递进：') + (parent.title || '新对话')
});
/* 新分支默认展开父折叠 */
if (Synapse.store.isCollapsed('c:ws:' + parent.id)) {
Synapse.store.toggleCollapsed('c:ws:' + parent.id);
}
this.render();
this.focusNode(n.id);
this.deps.toast(kind === 'branch'? '已创建分支（地图内）': '已创建递进（地图内）');
return n;
},

focusNode: function (id) {
var n = WS.get(id);
if (n && this.deps.viewport) this.deps.viewport.focusOn(n.x, n.y, CARD_W, CARD_H);
},

focusLatest: function () {
var nodes = WS.all();
if (nodes.length) this.focusNode(nodes[nodes.length - 1].id);
},

/* 组装发给 LLM 的消息：系统指令 + 祖先链上下文 + 本节点提问 */
buildMessages: function (n) {
var msgs = [{ role: 'system',
content: '你是对话地图里的学习助手。用中文回答，简洁、结构化，只讲概念本身，不要寒暄。' }];
var chain = [], p = n.parentId? WS.get(n.parentId): null, guard = 0;
while (p && guard++ < 2) { chain.unshift(p); p = p.parentId? WS.get(p.parentId): null; }
chain.forEach(function (a) {
if (a.question) msgs.push({ role: 'user',
content: '【前序：' + (a.title || '') + '】\n' + String(a.question).slice(0, 500) });
if (a.answer) msgs.push({ role: 'assistant', content: String(a.answer).slice(0, 800) });
});
msgs.push({ role: 'user', content: '【' + (n.title || '对话') + '】\n' + (n.question || '') });
return msgs;
},

/* 🤖 回答：地图内直接调配置的 LLM API */
askNode: function (n, qta, ata, btn) {
var deps = this.deps, self = this;
var question = (qta.value || '').trim();
if (!question) { deps.toast('先在提问框里写下问题'); return; }
var llm = Synapse.LLM.getProvider() || Synapse.LLM.initFromSaved();
if (!llm) {
deps.toast('先点顶栏 ⚙️ 配置 API Key');
if (deps.openSettings) deps.openSettings();
return;
}
btn.disabled = true;
var orig = btn.textContent;
btn.textContent = '思考中…';
ata.placeholder = '正在请求模型…';
llm.chat(this.buildMessages(n)).then(function (text) {
ata.value = text;
WS.update(n.id, { answer: text });
deps.toast('已获得回答（来自你配置的模型）');
}).catch(function (err) {
deps.toast('回答失败：' + (err && err.message || err));
}).then(function () {
btn.disabled = false;
btn.textContent = orig;
ata.placeholder = '粘贴 Muse 的回答…（可选）';
});
}
};

Synapse.workspaceView = view;
})();
