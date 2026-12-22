/* muse-knowmap · src/canvas/viewport.js
 * 画布视口：空白拖拽平移（rAF 合并）、滚轮以光标为中心缩放。
 * 对标原项目：平移 rAF 合并、缩放 0.6x–4x。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  Synapse.createViewport = function (viewportEl, worldEl, opts) {
    opts = opts || {};
    var cfg = Synapse.config;
    var minZ = opts.minZoom || cfg.minZoom || 0.6;
    var maxZ = opts.maxZoom || cfg.maxZoom || 4;
    var state = { x: 60, y: 50, zoom: 1 };
    var raf = 0;

    function apply() {
      worldEl.style.transform =
        'translate(' + state.x + 'px,' + state.y + 'px) scale(' + state.zoom + ')';
    }
    function schedule() {
      if (!raf) {
        raf = requestAnimationFrame(function () { raf = 0; apply(); });
      }
    }

    viewportEl.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = viewportEl.getBoundingClientRect();
      var mx = e.clientX - rect.left, my = e.clientY - rect.top;
      var factor = Math.exp(-e.deltaY * 0.0015);
      var z2 = Math.min(maxZ, Math.max(minZ, state.zoom * factor));
      if (z2 === state.zoom) return;
      var k = z2 / state.zoom;
      state.x = mx - (mx - state.x) * k;
      state.y = my - (my - state.y) * k;
      state.zoom = z2;
      schedule();
    }, { passive: false });

    /* 空白处拖拽平移；卡片/控件上的按下由各自处理器接管 */
    var panning = null;
    viewportEl.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.card, .lane-label, button, a, input, textarea, select, .no-pan, .draft-card')) return;
      panning = { sx: e.clientX, sy: e.clientY, ox: state.x, oy: state.y, id: e.pointerId };
      try { viewportEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    viewportEl.addEventListener('pointermove', function (e) {
      if (!panning || e.pointerId !== panning.id) return;
      state.x = panning.ox + (e.clientX - panning.sx);
      state.y = panning.oy + (e.clientY - panning.sy);
      schedule();
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      viewportEl.addEventListener(ev, function (e) {
        if (panning && e.pointerId === panning.id) panning = null;
      });
    });

    apply();
    return {
      get: function () { return { x: state.x, y: state.y, zoom: state.zoom }; },
      set: function (x, y, z) {
        state.x = x; state.y = y;
        if (typeof z === 'number') state.zoom = Math.min(maxZ, Math.max(minZ, z));
        schedule();
      },
      reset: function () { state.x = 60; state.y = 50; state.zoom = 1; schedule(); },
      focusOn: function (wx, wy, w, h) {
        /* 把世界坐标 (wx,wy,w,h) 的矩形居中到视口 */
        var rect = viewportEl.getBoundingClientRect();
        var z = state.zoom;
        state.x = rect.width / 2 - (wx + w / 2) * z;
        state.y = Math.max(20, rect.height / 2 - (wy + h / 2) * z);
        schedule();
      },
      screenToWorld: function (cx, cy) {
        var rect = viewportEl.getBoundingClientRect();
        return {
          x: (cx - rect.left - state.x) / state.zoom,
          y: (cy - rect.top - state.y) / state.zoom
        };
      }
    };
  };
})();
