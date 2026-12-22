/* muse-knowmap · src/canvas/markdown.js
 * 轻量 Markdown 渲染（含表格、代码块），带渲染缓存。
 * 对标原项目"卡片内部 Markdown 表格渲染 + 渲染缓存"。
 * 说明：只做展示用子集，不求完整 CommonMark。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  var cache = new Map();
  var MAX_CACHE = 400;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inline(s) {
    s = esc(s);
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener">$1</a>');
    return s;
  }

  function isTableSep(line) {
    return line.indexOf('|') >= 0 && /-/.test(line) &&
      /^\s*\|?[\s:|\-]+\|?\s*$/.test(line);
  }

  function splitRow(line) {
    var cells = line.trim().split('|').map(function (c) { return c.trim(); });
    if (cells.length && cells[0] === '') cells.shift();
    if (cells.length && cells[cells.length - 1] === '') cells.pop();
    return cells;
  }

  function renderTable(headLine, bodyLines) {
    var heads = splitRow(headLine);
    var html = '<table><thead><tr>' +
      heads.map(function (h) { return '<th>' + inline(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>';
    bodyLines.forEach(function (ln) {
      var cells = splitRow(ln);
      html += '<tr>' + cells.map(function (c) {
        return '<td>' + inline(c) + '</td>';
      }).join('') + '</tr>';
    });
    return html + '</tbody></table>';
  }

  function render(md) {
    md = String(md == null ? '' : md);
    if (cache.has(md)) return cache.get(md);

    var lines = md.split('\n');
    var html = [];
    var i = 0, inCode = false, codeBuf = [], listBuf = null, quoteBuf = null;

    function flushList() {
      if (listBuf && listBuf.length) {
        html.push('<ul>' + listBuf.map(function (x) {
          return '<li>' + inline(x) + '</li>';
        }).join('') + '</ul>');
      }
      listBuf = null;
    }
    function flushQuote() {
      if (quoteBuf && quoteBuf.length) {
        html.push('<blockquote>' + quoteBuf.map(inline).join('<br>') + '</blockquote>');
      }
      quoteBuf = null;
    }

    while (i < lines.length) {
      var line = lines[i];

      if (/^\s*```/.test(line)) {
        flushList(); flushQuote();
        if (!inCode) { inCode = true; codeBuf = []; }
        else {
          inCode = false;
          html.push('<pre><code>' + esc(codeBuf.join('\n')) + '</code></pre>');
        }
        i++; continue;
      }
      if (inCode) { codeBuf.push(line); i++; continue; }

      /* 表格：表头行 + 分隔行 + 若干数据行 */
      if (line.indexOf('|') >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        flushList(); flushQuote();
        var body = [];
        var j = i + 2;
        while (j < lines.length && lines[j].indexOf('|') >= 0 && lines[j].trim() !== '') {
          body.push(lines[j]); j++;
        }
        html.push(renderTable(line, body));
        i = j; continue;
      }

      var hm = line.match(/^(#{1,4})\s+(.*)$/);
      if (hm) {
        flushList(); flushQuote();
        var lvl = Math.min(hm[1].length + 1, 4);
        html.push('<h' + lvl + '>' + inline(hm[2]) + '</h' + lvl + '>');
        i++; continue;
      }

      var lm = line.match(/^\s*[-*•]\s+(.*)$/);
      if (lm) {
        flushQuote();
        if (!listBuf) listBuf = [];
        listBuf.push(lm[1]);
        i++; continue;
      }
      var nm = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (nm) {
        flushQuote();
        if (!listBuf) listBuf = [];
        listBuf.push(nm[1]);
        i++; continue;
      }

      var qm = line.match(/^\s*>\s?(.*)$/);
      if (qm) {
        flushList();
        if (!quoteBuf) quoteBuf = [];
        quoteBuf.push(qm[1]);
        i++; continue;
      }

      if (/^\s*---+\s*$/.test(line)) {
        flushList(); flushQuote();
        html.push('<hr>'); i++; continue;
      }

      if (/^\s*$/.test(line)) {
        flushList(); flushQuote();
        i++; continue;
      }

      flushList(); flushQuote();
      html.push('<p>' + inline(line) + '</p>');
      i++;
    }
    flushList(); flushQuote();
    if (inCode) html.push('<pre><code>' + esc(codeBuf.join('\n')) + '</code></pre>');

    var out = html.join('\n');
    if (cache.size >= MAX_CACHE) cache.clear();
    cache.set(md, out);
    return out;
  }

  Synapse.markdown = {
    render: render,
    clearCache: function () { cache.clear(); }
  };
})();
