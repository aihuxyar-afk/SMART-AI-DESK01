/**
 * SMART AI DESK — Standalone Interactive RTL HTML Export Engine (V2.5)
 * Generates a single 100% self-contained `.html` file (inline CSS + inline JS, ZERO external CDNs)
 * featuring strict `dir="rtl"`, authentic Uyghur font stack, 3 reading themes (Day, Paper, Night),
 * live keyword search with highlighting, font-size controls, and clean print styles.
 */

import type {
  ComparisonCategory,
  CrossDocComparisonResult,
  HtmlExportDocumentInput,
  MindMapNode,
  SourceReference,
} from '../../types/smartDesk';
import { ExportService, exportService as defaultExportService } from './exportService';

const UYGHUR_FONT_STACK =
  "'Alp Esliye Local', 'Alp Esliye', 'UKIJ Tuz', 'Alkatip Tor', 'ALKATIP Basma', 'Microsoft Uighur', system-ui, sans-serif";

const CATEGORY_LABELS_UG: Readonly<Record<ComparisonCategory, string>> = {
  consensus: 'ئورتاق قاراش',
  difference: 'پەرق',
  contradiction: 'زىددىيەت',
};

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderProseHtml(text: string): string {
  const safe = escapeHtml(text.trim());
  if (!safe) return '<p class="muted">مەزمۇن يوق.</p>';

  const paragraphs = safe.split(/\n{2,}/);
  return paragraphs
    .map((block) => {
      const formatted = block
        .replace(/\n/g, '<br />')
        .replace(
          /(\[(?:مەنبە|source)\s*[:：]?\s*\d+\])/gi,
          '<span class="cite-tag">$1</span>',
        );
      return `<p class="prose-block">${formatted}</p>`;
    })
    .join('\n');
}

function renderComparisonHtml(comparison: CrossDocComparisonResult): string {
  const docHeaders = comparison.documents
    .map((d) => `<th>${escapeHtml(d.title)}</th>`)
    .join('');

  const rowsHtml = comparison.rows
    .map((row) => {
      const catLabel = CATEGORY_LABELS_UG[row.category];
      const cellsHtml = row.cells
        .map((c) => {
          const cite = c.source_index ? ` <span class="cite-tag">[مەنبە ${c.source_index}]</span>` : '';
          return `<td>${escapeHtml(c.stance)}${cite}</td>`;
        })
        .join('');
      return (
        `<tr class="cat-${row.category}">` +
        `<td><strong>${escapeHtml(row.aspect)}</strong><div class="row-summary">${escapeHtml(row.summary)}</div></td>` +
        `<td><span class="cat-label cat-label-${row.category}">${catLabel}</span></td>` +
        `${cellsHtml}</tr>`
      );
    })
    .join('\n');

  return `
    <div class="table-wrap">
      <table class="matrix-table">
        <thead>
          <tr>
            <th>ئۆلچەم / نۇقتا</th>
            <th>تۈرى</th>
            ${docHeaders}
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

function renderMindMapOutlineHtml(node: MindMapNode, depth = 0): string {
  const summaryHtml = node.summary
    ? `<span class="mm-summary"> — ${escapeHtml(node.summary)}</span>`
    : '';
  const citeHtml = node.source_index
    ? ` <span class="cite-tag">[مەنبە ${node.source_index}]</span>`
    : '';
  const childrenHtml =
    node.children.length > 0
      ? `<ul class="mm-list depth-${depth + 1}">${node.children
          .map((child) => renderMindMapOutlineHtml(child, depth + 1))
          .join('')}</ul>`
      : '';
  return `<li><strong class="mm-label">${escapeHtml(node.label)}</strong>${summaryHtml}${citeHtml}${childrenHtml}</li>`;
}

function renderReferencesHtml(refs: ReadonlyArray<SourceReference>): string {
  if (refs.length === 0) return '';
  const items = refs
    .map((ref, idx) => {
      const num = ref.source_index ?? idx + 1;
      const snippet = ref.snippet ? `<p class="ref-snippet">${escapeHtml(ref.snippet)}</p>` : '';
      return (
        `<li class="ref-item">` +
        `<div class="ref-head"><strong>[مەنبە ${num}]</strong> ${escapeHtml(ref.doc_title)} · <span dir="ltr">بەت ${ref.page_start}–${ref.page_end}</span></div>` +
        `${snippet}</li>`
      );
    })
    .join('\n');

  return `
    <section class="refs-section">
      <h2>مەنبەلەر تىزىملىكى</h2>
      <ol class="refs-list">${items}</ol>
    </section>
  `;
}

export class HtmlExportService {
  private readonly exportService: ExportService;

  constructor(expService: ExportService = defaultExportService) {
    this.exportService = expService;
  }

  /**
   * Builds a complete, 100% offline, interactive RTL `.html` document with inline CSS + JS.
   */
  public buildStandaloneHtml(input: HtmlExportDocumentInput): string {
    const title = input.title.trim() || 'SMART AI DESK ھۆججىتى';
    const subtitle = input.subtitle?.trim() || 'SMART AI DESK — UyghurAI تورسىز نەشرى';
    const exportedAt = (input.exportedAt || new Date().toISOString()).slice(0, 16).replace('T', ' ');
    const refs =
      input.sourceReferences ??
      input.comparison?.source_references ??
      input.mindMap?.source_references ??
      [];

    let bodyHtml = '';
    if (input.comparison) {
      bodyHtml += renderComparisonHtml(input.comparison);
    }
    if (input.mindMap) {
      bodyHtml += `<section class="mm-section"><h2>تەپەككۇر خەرىتىسى قۇرۇلمىسى</h2><ul class="mm-list depth-0">${renderMindMapOutlineHtml(input.mindMap.root)}</ul></section>`;
    }
    if (input.contentText) {
      bodyHtml += `<section class="content-section">${renderProseHtml(input.contentText)}</section>`;
    }
    if (!bodyHtml) {
      bodyHtml = '<p class="muted">مەزمۇن يوق.</p>';
    }

    const referencesHtml = renderReferencesHtml(refs);

    return `<!DOCTYPE html>
<html lang="ug" dir="rtl" data-theme="day">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — SMART AI DESK</title>
  <style>
    :root {
      --bg: #f4f7fb;
      --surface: #ffffff;
      --border: #d8e2ee;
      --text: #0f172a;
      --muted: #52637a;
      --accent: #1565a8;
      --accent-soft: #e8f3fc;
      --mark-bg: #fde047;
      --mark-text: #1e293b;
      --fs: 17px;
    }
    html[data-theme="paper"] {
      --bg: #f3ecdc;
      --surface: #fbf7ed;
      --border: #dfd3ba;
      --text: #322618;
      --muted: #6c5a44;
      --accent: #8c4a1c;
      --accent-soft: #f2e4ce;
      --mark-bg: #f6c453;
      --mark-text: #2a1d0f;
    }
    html[data-theme="night"] {
      --bg: #09101d;
      --surface: #111c30;
      --border: #23324d;
      --text: #e8eef7;
      --muted: #93a6c2;
      --accent: #38bdf8;
      --accent-soft: #102a46;
      --mark-bg: #eab308;
      --mark-text: #09101d;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: ${UYGHUR_FONT_STACK};
      font-size: var(--fs);
      line-height: 1.9;
      transition: background 0.18s ease, color 0.18s ease;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 12px 16px;
    }
    .toolbar-inner {
      max-width: 960px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .controls-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .btn {
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      min-height: 36px;
      padding: 6px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      cursor: pointer;
    }
    .btn:hover, .btn.active {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent);
    }
    .search-input {
      font-family: inherit;
      font-size: 13px;
      min-height: 36px;
      min-width: 190px;
      padding: 6px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
    }
    .search-count {
      font-size: 12px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    main {
      max-width: 960px;
      margin: 24px auto 48px;
      padding: 0 16px;
    }
    .doc-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 28px;
    }
    .doc-header {
      border-bottom: 1px solid var(--border);
      padding-bottom: 16px;
      margin-bottom: 22px;
    }
    h1 {
      margin: 0;
      font-size: 1.55em;
      line-height: 1.45;
    }
    .meta {
      margin-top: 6px;
      font-size: 13px;
      color: var(--muted);
    }
    h2 {
      font-size: 1.15em;
      margin: 24px 0 12px;
      color: var(--accent);
    }
    .prose-block {
      margin: 0 0 14px;
    }
    .cite-tag {
      display: inline-block;
      padding: 0 6px;
      margin: 0 2px;
      border-radius: 6px;
      font-size: 0.82em;
      font-weight: 700;
      background: var(--accent-soft);
      color: var(--accent);
    }
    .table-wrap { overflow-x: auto; }
    .matrix-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.9em;
    }
    .matrix-table th, .matrix-table td {
      border: 1px solid var(--border);
      padding: 10px 12px;
      text-align: right;
      vertical-align: top;
    }
    .matrix-table th {
      background: var(--accent-soft);
      font-weight: 700;
    }
    .row-summary {
      margin-top: 4px;
      font-size: 0.9em;
      color: var(--muted);
    }
    .cat-label {
      font-size: 0.85em;
      font-weight: 700;
      white-space: nowrap;
    }
    .cat-label-consensus { color: #059669; }
    .cat-label-difference { color: var(--accent); }
    .cat-label-contradiction { color: #dc2626; }
    .mm-list { padding-right: 22px; margin: 8px 0; }
    .mm-summary { color: var(--muted); font-size: 0.92em; }
    .refs-section {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
    }
    .refs-list { padding-right: 20px; margin: 0; }
    .ref-item { margin-bottom: 10px; font-size: 0.9em; }
    .ref-snippet { margin: 2px 0 0; color: var(--muted); font-size: 0.92em; }
    mark.hl {
      background: var(--mark-bg);
      color: var(--mark-text);
      padding: 0 2px;
      border-radius: 3px;
    }
    .muted { color: var(--muted); }
    @media print {
      .toolbar { display: none !important; }
      body { background: #ffffff !important; color: #000000 !important; font-size: 12pt !important; }
      .doc-card { border: none !important; padding: 0 !important; }
      tr, li, .prose-block { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <header class="toolbar" role="region" aria-label="ئوقۇش قورال بالدىقى">
    <div class="toolbar-inner">
      <div class="controls-group">
        <button type="button" class="btn active" data-set-theme="day">كۈندۈز</button>
        <button type="button" class="btn" data-set-theme="paper">قەغەز</button>
        <button type="button" class="btn" data-set-theme="night">كېچە</button>
      </div>
      <div class="controls-group">
        <input id="live-search" type="search" class="search-input" placeholder="ئاچقۇچلۇق سۆز ئىزدەش..." />
        <span id="search-count" class="search-count"></span>
      </div>
      <div class="controls-group">
        <button type="button" class="btn" id="font-dec" aria-label="خەتنى كىچىكلىتىش">A-</button>
        <button type="button" class="btn" id="font-reset" aria-label="ئەسلى چوڭلۇق">A</button>
        <button type="button" class="btn" id="font-inc" aria-label="خەتنى چوڭايتىش">A+</button>
        <button type="button" class="btn" id="print-btn">بېسىش</button>
      </div>
    </div>
  </header>

  <main>
    <article class="doc-card" id="searchable-content">
      <div class="doc-header">
        <h1>${escapeHtml(title)}</h1>
        <div class="meta">${escapeHtml(subtitle)} · <span dir="ltr">${escapeHtml(exportedAt)}</span></div>
      </div>
      ${bodyHtml}
      ${referencesHtml}
    </article>
  </main>

  <script>
    (function () {
      var root = document.documentElement;
      var themeButtons = document.querySelectorAll('[data-set-theme]');
      function applyTheme(name) {
        root.setAttribute('data-theme', name);
        themeButtons.forEach(function (btn) {
          btn.classList.toggle('active', btn.getAttribute('data-set-theme') === name);
        });
        try { localStorage.setItem('smartdesk_html_theme', name); } catch (e) {}
      }
      themeButtons.forEach(function (btn) {
        btn.addEventListener('click', function () { applyTheme(btn.getAttribute('data-set-theme')); });
      });
      try {
        var saved = localStorage.getItem('smartdesk_html_theme');
        if (saved === 'day' || saved === 'paper' || saved === 'night') applyTheme(saved);
      } catch (e) {}

      var fontSize = 17;
      function updateFont(size) {
        fontSize = Math.max(13, Math.min(26, size));
        root.style.setProperty('--fs', fontSize + 'px');
      }
      document.getElementById('font-dec').addEventListener('click', function () { updateFont(fontSize - 2); });
      document.getElementById('font-reset').addEventListener('click', function () { updateFont(17); });
      document.getElementById('font-inc').addEventListener('click', function () { updateFont(fontSize + 2); });
      document.getElementById('print-btn').addEventListener('click', function () { window.print(); });

      var container = document.getElementById('searchable-content');
      var searchInput = document.getElementById('live-search');
      var countEl = document.getElementById('search-count');
      var originalHtml = container.innerHTML;

      function escapeRegExp(s) { return s.replace(/[.*+?^$()|[\\]\\\\]/g, '\\\\$&'); }

      searchInput.addEventListener('input', function () {
        var q = searchInput.value.trim();
        container.innerHTML = originalHtml;
        if (!q) { countEl.textContent = ''; return; }
        var regex = new RegExp(escapeRegExp(q), 'gi');
        var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
        var textNodes = [];
        var node;
        while ((node = walker.nextNode())) {
          if (node.nodeValue && regex.test(node.nodeValue)) textNodes.push(node);
          regex.lastIndex = 0;
        }
        var total = 0;
        textNodes.forEach(function (tNode) {
          var frag = document.createDocumentFragment();
          var text = tNode.nodeValue;
          var lastIdx = 0;
          text.replace(regex, function (match, offset) {
            if (offset > lastIdx) frag.appendChild(document.createTextNode(text.slice(lastIdx, offset)));
            var mark = document.createElement('mark');
            mark.className = 'hl';
            mark.textContent = match;
            frag.appendChild(mark);
            lastIdx = offset + match.length;
            total += 1;
            return match;
          });
          if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
          if (tNode.parentNode) tNode.parentNode.replaceChild(frag, tNode);
        });
        countEl.textContent = 'نەتىجە: ' + total;
        var first = container.querySelector('mark.hl');
        if (first && first.scrollIntoView) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    })();
  </script>
</body>
</html>`;
  }

  public downloadStandaloneHtml(input: HtmlExportDocumentInput, customFilename?: string): void {
    const html = this.buildStandaloneHtml(input);
    const safeSlug = (input.title || 'smart_ai_desk')
      .replace(/[^\w\u0600-\u06FF-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48);
    const filename = customFilename || `${safeSlug || 'smart_ai_desk'}.html`;
    this.exportService.downloadFile(filename, html, 'text/html;charset=utf-8');
  }
}

export const htmlExportService = new HtmlExportService();
