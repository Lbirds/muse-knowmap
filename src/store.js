/* muse-knowmap · src/store.js
 * 浏览器本地状态：卡片位置、折叠状态、快捷短语、归档、分支锚点。
 * 对标原项目 localStorage 三键（positions v3 / collapsed v1 / quick-phrases v1），
 * 另加 archived / branchAnchors。
 * 约定：localStorage 失效（无痕模式/配额）只影响视觉偏好持久化，
 * 绝不阻断地图本身加载（对标原项目"浏览器本地状态"一节）。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  var PREFIX = 'muse-synapse.';

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function write(key, val) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(val));
    } catch (e) { /* 忽略：只影响偏好持久化 */ }
  }

  Synapse.store = {
    /* 卡片位置：key 为 't:<threadId>'（总览）或 'turn:<threadId>:<seq>'（会话内） */
    getPosition: function (key) {
      var m = read('positions.v1', {}) || {};
      return m[key] || null;
    },
    setPosition: function (key, x, y) {
      var m = read('positions.v1', {}) || {};
      m[key] = { x: Math.round(x), y: Math.round(y) };
      write('positions.v1', m);
    },

    /* 折叠状态：key 为 'c:<threadId>:<seq>'（分支根） */
    isCollapsed: function (key) {
      var m = read('collapsed.v1', {}) || {};
      return !!m[key];
    },
    toggleCollapsed: function (key) {
      var m = read('collapsed.v1', {}) || {};
      m[key] = !m[key];
      if (!m[key]) delete m[key];
      write('collapsed.v1', m);
      return !!m[key];
    },

    /* 快捷追问短语 */
    getQuickPhrases: function () {
      var v = read('phrases.v1', null);
      return Array.isArray(v) ? v : null;
    },
    setQuickPhrases: function (arr) { write('phrases.v1', arr); },

    /* 归档（软删除，对标原项目 hiddenSessionIds） */
    isArchived: function (threadId) {
      var m = read('archived.v1', {}) || {};
      return !!m[threadId];
    },
    setArchived: function (threadId, on) {
      var m = read('archived.v1', {}) || {};
      if (on) m[threadId] = 1; else delete m[threadId];
      write('archived.v1', m);
    },
    getArchivedIds: function () {
      return Object.keys(read('archived.v1', {}) || {});
    },

    /* 分支锚点：用户手动调整过的连接点优先于自动推导（对标原项目 feature #29）。
       key 为 'branch:<threadId>:<seq>'，值为目标 turn 的 seq。 */
    getBranchAnchor: function (key) {
      var m = read('branchAnchors.v1', {}) || {};
      var v = m[key];
      return (typeof v === 'number') ? v : null;
    },
    setBranchAnchor: function (key, turnSeq) {
      var m = read('branchAnchors.v1', {}) || {};
      m[key] = turnSeq;
      write('branchAnchors.v1', m);
    },
    clearBranchAnchor: function (key) {
      var m = read('branchAnchors.v1', {}) || {};
      delete m[key];
      write('branchAnchors.v1', m);
    }
  };
})();
