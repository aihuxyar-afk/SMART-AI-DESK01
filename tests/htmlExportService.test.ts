import { describe, expect, it } from 'vitest';
import { HtmlExportService, escapeHtml } from '../src/core/services/htmlExportService';
import type { CrossDocComparisonResult, MindMapTreeResult } from '../src/types/smartDesk';

describe('Standalone Offline Interactive RTL HTML Export (HtmlExportService)', () => {
  const exporter = new HtmlExportService();

  it('escapes HTML special characters safely against XSS injection', () => {
    const raw = `<script>alert("xss")</script> & 'quote'`;
    const safe = escapeHtml(raw);
    expect(safe).not.toContain('<script>');
    expect(safe).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;quote&#39;');
  });

  it('produces a 100% offline self-contained RTL HTML file with zero external CDNs, 3 themes, search, font controls, and print CSS', () => {
    const html = exporter.buildStandaloneHtml({
      kind: 'qa',
      title: 'مەخپىيەتلىك خۇلاسىسى',
      subtitle: 'ئۈلگە ھۆججەت',
      contentText: 'بارلىق سانلىق مەلۇماتلار يەرلىكتە ساقلىنىدۇ [مەنبە 1].\n\nتور سىرتىدا پۈتۈنلەي ئىشلەيدۇ.',
      sourceReferences: [
        {
          source_index: 1,
          document_id: 1,
          chunk_id: 10,
          doc_title: 'قوللانما.pdf',
          page_start: 1,
          page_end: 2,
          snippet: 'IndexedDB يەرلىك ساندان.',
        },
      ],
      exportedAt: '2026-06-15T10:30:00.000Z',
    });

    // Strict RTL + Uyghur language + Uyghur font stack
    expect(html).toContain('<html lang="ug" dir="rtl" data-theme="day">');
    expect(html).toContain("'UKIJ Tuz', 'Alkatip Tor', 'ALKATIP Basma', 'Microsoft Uighur'");

    // Strictly ZERO external URLs / CDNs
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+href=/i);

    // 3 interactive reading themes + live search + font controls + print styles
    expect(html).toContain('data-set-theme="day"');
    expect(html).toContain('data-set-theme="paper"');
    expect(html).toContain('data-set-theme="night"');
    expect(html).toContain('id="live-search"');
    expect(html).toContain('id="font-dec"');
    expect(html).toContain('id="font-inc"');
    expect(html).toContain('@media print');

    // Escaped citation & reference list
    expect(html).toContain('<span class="cite-tag">[مەنبە 1]</span>');
    expect(html).toContain('قوللانما.pdf');
  });

  it('renders Cross-Document Comparison Matrix and Mind Map outline cleanly inside standalone HTML', () => {
    const comparison: CrossDocComparisonResult = {
      title: 'ئىككى دوكلات سېلىشتۇرمىسى',
      focus_question: 'بىخەتەرلىك',
      documents: [
        { id: 1, title: 'دوكلات A' },
        { id: 2, title: 'دوكلات B' },
      ],
      rows: [
        {
          id: 'cmp-row-1',
          aspect: 'سانلىق مەلۇمات ساقلاش',
          category: 'contradiction',
          summary: 'ئىككى ھۆججەت قارشى پىكىردە',
          cells: [
            { document_id: 1, document_title: 'دوكلات A', stance: 'پەقەت يەرلىك', source_index: 1 },
            { document_id: 2, document_title: 'دوكلات B', stance: 'بۇلۇتتا ساقلاش', source_index: 2 },
          ],
          source_indices: [1, 2],
        },
      ],
      source_references: [],
      created_at: '2026-06-15T10:30:00.000Z',
    };

    const mindMap: MindMapTreeResult = {
      title: 'ئەقلىي بىلىم دەرەخى',
      root: {
        id: 'mm-1',
        label: 'مەركىزىي تېما',
        children: [
          { id: 'mm-2', label: 'تارماق 1', summary: 'ئىزاھات 1', source_index: 1, children: [] },
        ],
      },
      node_count: 2,
      max_depth: 2,
      source_references: [],
      created_at: '2026-06-15T10:30:00.000Z',
    };

    const cmpHtml = exporter.buildStandaloneHtml({
      kind: 'comparison',
      title: comparison.title,
      comparison,
    });
    expect(cmpHtml).toContain('matrix-table');
    expect(cmpHtml).toContain('زىددىيەت');
    expect(cmpHtml).toContain('دوكلات A');
    expect(cmpHtml).toContain('دوكلات B');

    const mmHtml = exporter.buildStandaloneHtml({
      kind: 'mindmap',
      title: mindMap.title,
      mindMap,
    });
    expect(mmHtml).toContain('mm-list');
    expect(mmHtml).toContain('مەركىزىي تېما');
    expect(mmHtml).toContain('تارماق 1');
  });
});
