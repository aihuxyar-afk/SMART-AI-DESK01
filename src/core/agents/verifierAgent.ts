/**
 * SMART AI DESK — Stage 4: Verifier Agent (Hybrid Gate)
 * Tier 1 (0ms Deterministic TS):
 *   - Citation index ([مەنبە X]) & page-number ([بەت Y]) verification
 *   - Safety & prompt-leakage check
 *   - Uyghur formatting compliance
 * Tier 2 (Optional LLM Semantic Audit):
 *   - Audits groundedness & unsupported claims when Tier 1 passes and LLM verification is active.
 */

import type { GroundedAnswer } from '../../types/smartDesk';
import { CitationVerifier, type InjectionGuard } from '../orchestrator/guards';
import type { AIService } from '../services/aiService';
import type { LocalLogger } from '../services/logger';
import {
  DEGRADED_WARNING_UG,
  evaluateGlossaryCompliance,
  evaluateVerifierDeterministicRubric,
} from './rubrics';
import type { RubricCheckResult, RubricEvaluation, VerifierInput, VerifierOutput } from './types';

interface LlmSemanticAuditVerdict {
  passed: boolean;
  score: number;
  hallucinationRisk: 'low' | 'medium' | 'high';
  feedback: string;
}

export class VerifierAgent {
  private readonly aiService: AIService;
  private readonly citationVerifier: CitationVerifier;
  private readonly injectionGuard: InjectionGuard;
  private readonly logger: LocalLogger;

  constructor(deps: {
    aiService: AIService;
    citationVerifier: CitationVerifier;
    injectionGuard: InjectionGuard;
    logger: LocalLogger;
  }) {
    this.aiService = deps.aiService;
    this.citationVerifier = deps.citationVerifier;
    this.injectionGuard = deps.injectionGuard;
    this.logger = deps.logger;
  }

  public async execute(input: VerifierInput): Promise<VerifierOutput> {
    // Tier 1: Fast 0ms deterministic local verification
    const deterministic = evaluateVerifierDeterministicRubric({
      candidateText: input.candidateText,
      chunks: input.chunks,
      docTitle: input.documentTitle,
      mode: input.mode,
      lang: input.lang,
      citationVerifier: this.citationVerifier,
      injectionGuard: this.injectionGuard,
      jobId: input.jobId,
    });

    const checks: RubricCheckResult[] = [...deterministic.evaluation.checks];
    let passed = deterministic.evaluation.passed;
    let feedback = deterministic.evaluation.feedback;
    let llmAudited = false;
    let glossaryViolations: VerifierOutput['glossaryViolations'] = [];

    // Tier 1b: 0ms Deterministic Custom Uyghur Glossary Guard
    const effectiveOutputLang = input.mode === 'translate' ? input.targetLang || input.lang : input.lang;
    if (
      effectiveOutputLang === 'ئۇيغۇرچە' &&
      input.glossaryTerms &&
      input.glossaryTerms.length > 0
    ) {
      const sourceContext = `${input.userInput}\n${input.chunks.map((c) => c.content).join('\n')}`;
      const glossaryResult = evaluateGlossaryCompliance({
        candidateText: input.candidateText,
        sourceContext,
        glossaryTerms: input.glossaryTerms,
      });
      checks.push(glossaryResult.check);
      glossaryViolations = glossaryResult.violations;
      if (!glossaryResult.passed) {
        passed = false;
        feedback = [feedback, glossaryResult.uyghurFeedback].filter(Boolean).join(' ');
      }
    }

    // Tier 2: Semantic hallucination audit via LLM ONLY if Tier 1 passed and enabled
    const shouldRunLlmAudit =
      passed &&
      input.enableLlmVerification &&
      input.chunks.length > 0 &&
      input.mode === 'ask_doc';

    if (shouldRunLlmAudit) {
      const verdict = await this.runSemanticAudit(input);
      if (verdict !== null) {
        llmAudited = true;
        const semanticPassed = verdict.passed && verdict.hallucinationRisk !== 'high';
        checks.push({
          id: 'verifier_semantic_groundedness',
          name: 'ئىشەنچلىكلىك ۋە يالغان ئۇچۇر تەكشۈرۈشى',
          passed: semanticPassed,
          score: verdict.score,
          detail: `Semantic audit: risk=${verdict.hallucinationRisk}, score=${verdict.score}`,
          uyghurFeedback: semanticPassed
            ? ''
            : verdict.feedback || 'جاۋابتا مەنبەدە يوق ئۇچۇرلار بايقالدى؛ پەقەت ھۆججەتكە تايىنىپ قايتا يېزىڭ.',
        });
        if (!semanticPassed) {
          passed = false;
          feedback =
            verdict.feedback ||
            'جاۋابتا مەنبە بىلەن ماس كەلمەيدىغان قىسىملار بار، پەقەت مەنبەگە ئاساسلىنىپ تۈزىتىڭ.';
        }
      }
    }

    const overallScore =
      Math.round(
        (checks.reduce((sum, c) => sum + c.score, 0) / Math.max(1, checks.length)) * 100,
      ) / 100;

    const evaluation: RubricEvaluation = {
      passed,
      overallScore,
      checks,
      feedback,
      warningBadge: passed ? null : DEGRADED_WARNING_UG,
    };

    const verified = passed && deterministic.citationsValid;
    const groundedAnswer: GroundedAnswer = {
      answer_text: input.candidateText.trim(),
      source_references: [...input.sourceReferences],
      verified,
      warning: verified ? null : CitationVerifier.UNVERIFIED_WARNING,
      degraded: !verified,
    };

    if (!passed) {
      this.logger.logGuardBlock({
        jobId: input.jobId,
        taskType: input.mode,
        guardName: 'VerifierAgent',
        reason: checks
          .filter((c) => !c.passed)
          .map((c) => c.detail)
          .join('; '),
      });
    }

    return {
      finalText: groundedAnswer.answer_text,
      groundedAnswer,
      verified,
      evaluation,
      llmAudited,
      glossaryViolations,
    };
  }

  private async runSemanticAudit(input: VerifierInput): Promise<LlmSemanticAuditVerdict | null> {
    const contextSummary = input.chunks
      .map((c, idx) => `[مەنبە ${idx + 1} | بەت ${c.page_start}-${c.page_end}]: ${c.content.slice(0, 600)}`)
      .join('\n\n');

    const systemInstruction =
      'You are a strict RAG Quality Verifier. Audit the candidate answer strictly against the provided document sources. ' +
      'Return ONLY compact JSON with keys: {"passed": boolean, "score": number (0 to 1), "hallucinationRisk": "low"|"medium"|"high", "feedback": string in Uyghur if failed else ""}. ' +
      'Fail if the candidate invents facts unsupported by sources or misattributes citations.';

    const prompt =
      `Question: ${input.userInput}\n\n` +
      `Sources:\n${contextSummary}\n\n` +
      `Candidate Answer:\n${input.candidateText}`;

    try {
      const res = await this.aiService.generate({
        model: input.model,
        systemInstruction,
        prompt,
        timeoutMs: Math.min(input.timeoutMs, 15_000),
        signal: input.cancelToken?.signal,
        jobId: input.jobId,
        taskType: 'verifier_audit',
      });
      return this.parseSemanticVerdict(res.text);
    } catch {
      // Never crash the user's answer because an optional secondary semantic check timed out
      return null;
    }
  }

  private parseSemanticVerdict(rawText: string): LlmSemanticAuditVerdict | null {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed: unknown = JSON.parse(match[0]);
      if (typeof parsed !== 'object' || parsed === null) return null;
      const rec = parsed as Record<string, unknown>;
      if (typeof rec.passed !== 'boolean') return null;
      const rawScore = typeof rec.score === 'number' && Number.isFinite(rec.score)
        ? Math.max(0, Math.min(1, rec.score))
        : rec.passed
          ? 0.9
          : 0.4;
      const risk =
        rec.hallucinationRisk === 'low' ||
        rec.hallucinationRisk === 'medium' ||
        rec.hallucinationRisk === 'high'
          ? rec.hallucinationRisk
          : rec.passed
            ? 'low'
            : 'high';
      return {
        passed: rec.passed,
        score: rawScore,
        hallucinationRisk: risk,
        feedback: typeof rec.feedback === 'string' ? rec.feedback.trim() : '',
      };
    } catch {
      return null;
    }
  }
}
