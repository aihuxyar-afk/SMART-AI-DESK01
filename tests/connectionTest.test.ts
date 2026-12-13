import { describe, expect, it } from 'vitest';
import { OrchestratorError } from '../src/core/orchestrator/contracts';
import { AIService } from '../src/core/services/aiService';

describe('AIService.testConnection (Live Gemini Ping & Uyghur Diagnosis)', () => {
  it('returns ok=true with latencyMs and resolved model on successful ping', async () => {
    const ai = new AIService({
      transport: async (params) => ({
        text: 'OK',
        model: params.model ?? 'gemini-2.5-flash',
        latencyMs: 84,
        tokensIn: 4,
        tokensOut: 1,
      }),
    });

    const result = await ai.testConnection('AIzaSyValidMockKey123456', 'gemini-2.5-flash');
    expect(result.ok).toBe(true);
    expect(result.model).toBe('gemini-2.5-flash');
    expect(result.latencyMs).toBe(84);
    expect(result.errorUyghur).toBeUndefined();
  });

  it('rejects empty or malformed explicit API key with Uyghur diagnosis without network call', async () => {
    let called = false;
    const ai = new AIService({
      transport: async () => {
        called = true;
        return { text: 'OK', model: 'gemini-2.5-flash', latencyMs: 10, tokensIn: 1, tokensOut: 1 };
      },
    });

    const emptyRes = await ai.testConnection('   ');
    expect(emptyRes.ok).toBe(false);
    expect(emptyRes.errorUyghur).toContain('API ئاچقۇچى');
    expect(called).toBe(false);

    const shortRes = await ai.testConnection('abc');
    expect(shortRes.ok).toBe(false);
    expect(shortRes.errorUyghur).toContain('API ئاچقۇچى');
    expect(called).toBe(false);
  });

  it('diagnoses invalid/unauthorized API key (401/403/E-003) in clear Uyghur', async () => {
    const ai = new AIService({
      transport: async () => {
        throw new Error('401 API_KEY_INVALID: provided key is not valid');
      },
    });

    const result = await ai.testConnection(undefined, 'gemini-2.5-flash');
    expect(result.ok).toBe(false);
    expect(result.errorUyghur).toContain('ئىناۋەتسىز');
  });

  it('diagnoses quota exceeded / rate limit (429 / RESOURCE_EXHAUSTED) in clear Uyghur', async () => {
    const ai = new AIService({
      transport: async () => {
        throw new Error('429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric');
      },
    });

    const result = await ai.testConnection(undefined, 'gemini-2.5-flash');
    expect(result.ok).toBe(false);
    expect(result.errorUyghur).toContain('Quota');
  });

  it('diagnoses offline/network/timeout failures (E-004) in clear Uyghur', async () => {
    const ai = new AIService({
      transport: async () => {
        throw new OrchestratorError('E-004', 'Failed to fetch: network offline');
      },
    });

    const result = await ai.testConnection(undefined, 'gemini-2.5-flash');
    expect(result.ok).toBe(false);
    expect(result.errorUyghur).toContain('تور ئۇلىنىشى');
  });
});
