/**
 * SMART AI DESK — 100% Offline Document Parsing Service
 * Supports PDF (pdfjs-dist with locally bundled worker — zero CDN),
 * DOCX (mammoth), and TXT (UTF-8/UTF-16/CP1256) with SHA-256 deduplication.
 */

import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ParsedPage } from '../../types/smartDesk';
import { OrchestratorError, SUPPORTED_FILE_EXTENSIONS } from '../orchestrator/contracts';
import { extractFileExtension } from '../orchestrator/guards';

// Configure pdfjs-dist worker locally via Vite asset URL (100% offline for Web, .exe, .apk)
if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl.length > 0) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface ParsedDocumentResult {
  title: string;
  file_path: string;
  file_type: 'pdf' | 'docx' | 'txt';
  page_count: number;
  file_hash: string;
  file_size: number;
  pages: ParsedPage[];
}

export interface RawFileInput {
  filename: string;
  buffer: ArrayBuffer;
  filePath?: string;
}

export class DocumentService {
  public static readonly TXT_WORDS_PER_PAGE = 400;

  public async computeHash(buffer: ArrayBuffer): Promise<string> {
    const bytes = new Uint8Array(buffer);
    if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    // Deterministic non-crypto fallback only for stripped environments without Web Crypto
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < bytes.length; i += 1) {
      h1 ^= bytes[i];
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= bytes[i] ^ (i & 0xff);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${bytes.length}`;
  }

  public stripExtension(filename: string): string {
    const base = filename.split(/[/\\]/).pop() ?? filename;
    const dotIdx = base.lastIndexOf('.');
    return dotIdx > 0 ? base.slice(0, dotIdx) : base;
  }

  public async parseFile(file: File): Promise<ParsedDocumentResult> {
    const buffer = await file.arrayBuffer();
    return this.parseBuffer({
      filename: file.name,
      buffer,
      filePath: file.name,
    });
  }

  public async parseBuffer(input: RawFileInput): Promise<ParsedDocumentResult> {
    const filename = input.filename.trim();
    if (!filename) {
      throw new OrchestratorError('E-007', 'Missing filename');
    }

    const ext = extractFileExtension(filename);
    if (!SUPPORTED_FILE_EXTENSIONS.has(ext)) {
      throw new OrchestratorError('E-001', `Unsupported file format: ${ext}`);
    }

    if (input.buffer.byteLength === 0) {
      throw new OrchestratorError('E-002', `Empty file buffer: ${filename}`);
    }

    let pages: ParsedPage[];
    if (ext === '.pdf') {
      pages = await this.readPdf(input.buffer);
    } else if (ext === '.docx') {
      pages = await this.readDocx(input.buffer);
    } else if (ext === '.txt') {
      pages = this.readTxt(input.buffer);
    } else {
      throw new OrchestratorError('E-001', `Unsupported format: ${ext}`);
    }

    const nonEmptyPages = pages.filter((p) => p.text.trim().length > 0);
    if (nonEmptyPages.length === 0) {
      throw new OrchestratorError('E-002', `Empty or image-only document: ${filename}`);
    }

    const fileHash = await this.computeHash(input.buffer);
    return {
      title: this.stripExtension(filename) || 'ھۆججەت',
      file_path: input.filePath || filename,
      file_type: ext.slice(1) as 'pdf' | 'docx' | 'txt',
      page_count: pages.length,
      file_hash: fileHash,
      file_size: input.buffer.byteLength,
      pages,
    };
  }

  public async readPdf(buffer: ArrayBuffer): Promise<ParsedPage[]> {
    try {
      const data = new Uint8Array(buffer.slice(0));
      const loadingTask = pdfjsLib.getDocument({
        data,
        useSystemFonts: true,
        verbosity: 0,
      });
      const pdfDoc = await loadingTask.promise;
      const pages: ParsedPage[] = [];

      for (let i = 1; i <= pdfDoc.numPages; i += 1) {
        const page = await pdfDoc.getPage(i);
        const content = await page.getTextContent();
        const parts: string[] = [];
        for (const item of content.items) {
          if ('str' in item && typeof item.str === 'string') {
            parts.push(item.str);
          }
        }
        pages.push({
          page_number: i,
          text: parts.join(' ').replace(/\s+/g, ' ').trim(),
        });
      }

      await loadingTask.destroy();
      return pages;
    } catch (err) {
      throw new OrchestratorError(
        'E-002',
        `Failed reading PDF: ${err instanceof Error ? err.message : String(err)}`,
        'PDF ھۆججىتىنى ئوقۇغىلى بولمىدى (شىفىرلانغان، بۇزۇلغان ياكى پەقەت رەسىم بولۇشى مۇمكىن).',
      );
    }
  }

  public async readDocx(buffer: ArrayBuffer): Promise<ParsedPage[]> {
    try {
      const result = await mammoth.extractRawText({ arrayBuffer: buffer });
      const combined = (result.value || '').trim();
      if (!combined) {
        return [];
      }
      return this.paginateText(combined);
    } catch (err) {
      throw new OrchestratorError(
        'E-002',
        `Failed reading DOCX: ${err instanceof Error ? err.message : String(err)}`,
        'Word (.docx) ھۆججىتىنى ئوقۇغىلى بولمىدى ياكى مەزمۇنى بوش.',
      );
    }
  }

  public readTxt(buffer: ArrayBuffer): ParsedPage[] {
    const rawText = this.decodeTextBuffer(buffer);
    if (!rawText.trim()) {
      return [];
    }

    if (rawText.includes('\f')) {
      const sections = rawText.split('\f');
      const pages: ParsedPage[] = [];
      sections.forEach((sec, idx) => {
        const trimmed = sec.trim();
        if (trimmed) {
          pages.push({ page_number: idx + 1, text: trimmed });
        }
      });
      return pages;
    }

    return this.paginateText(rawText);
  }

  public paginateText(text: string): ParsedPage[] {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];

    const pages: ParsedPage[] = [];
    const step = DocumentService.TXT_WORDS_PER_PAGE;
    let pageNumber = 1;
    for (let start = 0; start < words.length; start += step) {
      pages.push({
        page_number: pageNumber,
        text: words.slice(start, start + step).join(' '),
      });
      pageNumber += 1;
    }
    return pages;
  }

  private decodeTextBuffer(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    // Check UTF-16 BOM
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }

    const encodings = ['utf-8', 'windows-1256'] as const;
    for (const enc of encodings) {
      try {
        const decoded = new TextDecoder(enc, { fatal: true }).decode(bytes);
        return decoded.replace(/^\uFEFF/, '');
      } catch {
        continue;
      }
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '');
  }

  /**
   * Built-in offline 3-page Uyghur sample document for instant testing without external files.
   */
  public createSampleDocumentInput(): RawFileInput {
    const page1 =
      '1-بەت: SMART AI DESK ۋە شەرقىي تۈركىستان رەقەملىك بىلىم ئامبىرى\n' +
      'SMART AI DESK — UyghurAI گۇرۇپپىسى تەرىپىدىن ئوقۇغۇچىلار، تەتقىقاتچىلار ۋە تەرجىمانلار ئۈچۈن ' +
      'لايىھەلەنگەن مەنبە دەلىللەنگەن ھۆججەت ياردەمچىسى. بۇ سىستېما ئوڭدىن سولغا (RTL) ئۇيغۇرچە يېزىق، ' +
      'UKIJ Tuz فونت زەنجىرى ۋە %100 تورسىز (Offline-First) يەرلىك IndexedDB ساندان قۇرۇلمىسىنى قوللايدۇ.';

    const page2 =
      '2-بەت: ئوركېستراتور قۇرۇلمىسى ۋە CitationVerifier\n' +
      'بارلىق ۋەزىپىلەر مەركىزىي TaskOrchestrator ئارقىلىق QUEUED، GUARDED، RUNNING، VERIFIED ۋە DONE ' +
      'باسقۇچلىرىدىن ئۆتىدۇ. CitationVerifier جاۋابتا تىلغا ئېلىنغان بەت نومۇرلىرىنى تاللانغان بۆلەكلەرنىڭ ' +
      '[page_start, page_end] دائىرىسى بىلەن سېلىشتۇرۇپ دەلىللەيدۇ. ھەر بىر AI تەلىپىدە 30 سېكۇنتلۇق ۋاقىت چېكى ' +
      'ۋە ئەڭ كۆپ بولغاندا 2 قېتىملىق قايتا سىناش سىياسىتى قوللىنىلىدۇ.';

    const page3 =
      '3-بەت: قۇتادغۇبىلىك ھېكمىتى ۋە مەخپىيەتلىك پىرىنسىپى\n' +
      '«بىلىم ئىنساننى يۈكسەلتىدۇ، ئەقىل يول كۆرسىتىدۇ.» يەرلىك ھۆججەتلەر سىرتقى تېلېمېتىرىيە مۇلازىمىتىرىغا ' +
      'يوللانمايدۇ. InjectionGuard ھۆججەت ئىچىدىكى گۇمانلىق بۇيرۇقلارنى سۈزۈپ، ئۇلارنى پەقەت سانلىق مەلۇمات ' +
      'سۈپىتىدە قاپلايدۇ. ئىشلەتكۈچى خالىغان ۋاقىتتا JSON ياكى Markdown شەكلىدە سانلىق مەلۇماتىنى زاپاسلىيالايدۇ.';

    const text = `${page1}\f${page2}\f${page3}`;
    const bytes = new TextEncoder().encode(text);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return {
      filename: 'SmartAIDesk_Sample_Uyghur.txt',
      buffer,
      filePath: 'sample://SmartAIDesk_Sample_Uyghur.txt',
    };
  }
}

export const documentService = new DocumentService();
