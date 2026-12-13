import { describe, expect, it } from 'vitest';
import { AIService } from '../src/core/services/aiService';
import { DocumentService } from '../src/core/services/documentService';
import { ExportService } from '../src/core/services/exportService';
import { LocalLogger, sanitizeLogText } from '../src/core/services/logger';

describe('DocumentService', () => {
  const svc = new DocumentService();

  it('parses the built-in 3-page Uyghur sample document with deterministic SHA-256 hash', async () => {
    const sampleInput = svc.createSampleDocumentInput();
    const parsed = await svc.parseBuffer(sampleInput);

    expect(parsed.file_type).toBe('txt');
    expect(parsed.page_count).toBe(3);
    expect(parsed.pages).toHaveLength(3);
    expect(parsed.pages[0].page_number).toBe(1);
    expect(parsed.pages[2].page_number).toBe(3);
    expect(parsed.file_hash.length).toBeGreaterThanOrEqual(16);

    const parsedAgain = await svc.parseBuffer(sampleInput);
    expect(parsedAgain.file_hash).toBe(parsed.file_hash);
  });

  it('rejects empty buffers (E-002) and unsupported extensions (E-001)', async () => {
    await expect(
      svc.parseBuffer({ filename: 'empty.txt', buffer: new ArrayBuffer(0) }),
    ).rejects.toMatchObject({ errorCode: 'E-002' });

    const bytes = new TextEncoder().encode('hello');
    await expect(
      svc.parseBuffer({
        filename: 'image.png',
        buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      }),
    ).rejects.toMatchObject({ errorCode: 'E-001' });
  });

  it('paginates long plain text into deterministic 400-word pages', () => {
    const words = Array.from({ length: 850 }, (_, i) => `سۆز${i}`).join(' ');
    const pages = svc.paginateText(words);
    expect(pages).toHaveLength(3);
    expect(pages[0].page_number).toBe(1);
    expect(pages[0].text.split(' ')).toHaveLength(400);
    expect(pages[2].text.split(' ')).toHaveLength(50);
  });
});

describe('AIService', () => {
  const logger = new LocalLogger(undefined, false);

  it('parses structured JSON quiz responses and falls back safely on non-JSON text', () => {
    const ai = new AIService({ logger });
    const jsonRaw =
      'Here are your questions:\n[{"question":"سوئال 1؟","options":["A) بىر","B) ئىككى"],"answer":"A","explanation":"توغرا"}]';
    const items = ai.parseQuizResponse(jsonRaw);
    expect(items).toHaveLength(1);
    expect(items[0].question).toBe('سوئال 1؟');
    expect(items[0].answer).toBe('A');

    const fallback = ai.parseQuizResponse('ئاددىي تېكىست سوئالى');
    expect(fallback).toHaveLength(1);
    expect(fallback[0].question).toBe('ئاددىي تېكىست سوئالى');
  });

  it('maps API key, network/timeout, and provider errors to E-003 / E-004 / E-005', async () => {
    const authFailAi = new AIService({
      logger,
      transport: async () => {
        throw new Error('401 API_KEY_INVALID');
      },
    });
    await expect(
      authFailAi.generate({ prompt: 'hi' }),
    ).rejects.toMatchObject({ errorCode: 'E-003' });

    const networkFailAi = new AIService({
      logger,
      transport: async () => {
        throw new Error('Request timeout while connecting');
      },
    });
    await expect(
      networkFailAi.generate({ prompt: 'hi' }),
    ).rejects.toMatchObject({ errorCode: 'E-004' });

    const quotaFailAi = new AIService({
      logger,
      transport: async () => {
        throw new Error('429 RESOURCE_EXHAUSTED');
      },
    });
    await expect(
      quotaFailAi.generate({ prompt: 'hi' }),
    ).rejects.toMatchObject({ errorCode: 'E-005' });
  });
});

describe('ExportService & LocalLogger secret redaction', () => {
  const exp = new ExportService();

  it('formats Markdown/TXT documents and validates JSON backup snapshots', () => {
    const md = exp.formatTextDocument('تەجرىبە', 'مەزمۇن', 'md');
    expect(md).toContain('# تەجرىبە');

    const valid = exp.parseSnapshot('{"documents":[],"conversations":[]}');
    expect(valid.documents).toEqual([]);

    expect(() => exp.parseSnapshot('not-json')).toThrow();
    expect(() => exp.parseSnapshot('{"hello":"world"}')).toThrow();
  });

  it('redacts Gemini API keys, Bearer tokens, and encrypted payloads in logs', () => {
    const leaked =
      'Error using AIzaSyTestKey1234567890123456 and Bearer secretTokenXYZ and api_key=abc123';
    const safe = sanitizeLogText(leaked);
    expect(safe).not.toContain('AIzaSyTestKey1234567890123456');
    expect(safe).not.toContain('secretTokenXYZ');
    expect(safe).not.toContain('abc123');
    expect(safe).toContain('[REDACTED]');
  });
});
