/**
 * SMART AI DESK — Stage 1: Input Guard Agent
 * Validates non-empty input, detects multilingual prompt-injection patterns,
 * and enforces deterministic safety rules in 0ms before any retrieval or LLM call.
 */

import { OrchestratorError } from '../orchestrator/contracts';
import type { InjectionGuard } from '../orchestrator/guards';
import type { LocalLogger } from '../services/logger';
import { evaluateInputRubric } from './rubrics';
import type { InputGuardInput, InputGuardOutput } from './types';

const DOCUMENT_OPTIONAL_TEXT_MODES = new Set([
  'summarize',
  'translate',
  'quiz',
  'flashcards',
  'key_points',
]);

export class InputGuardAgent {
  private readonly injectionGuard: InjectionGuard;
  private readonly logger: LocalLogger;

  constructor(injectionGuard: InjectionGuard, logger: LocalLogger) {
    this.injectionGuard = injectionGuard;
    this.logger = logger;
  }

  public execute(input: InputGuardInput): InputGuardOutput {
    const requireNonEmpty =
      !DOCUMENT_OPTIONAL_TEXT_MODES.has(input.mode) || input.documentId == null;

    const { evaluation, detectedRisks } = evaluateInputRubric(
      input.userInput,
      this.injectionGuard,
      requireNonEmpty,
    );

    if (!evaluation.passed) {
      const hasSecurityBlock = detectedRisks.length > 0;
      const errorCode = hasSecurityBlock ? 'E-001' : 'E-002';
      this.logger.logGuardBlock({
        jobId: input.jobId,
        taskType: input.mode,
        guardName: 'InputGuardAgent',
        reason: evaluation.checks
          .filter((c) => !c.passed)
          .map((c) => c.detail)
          .join('; '),
        errorCode,
      });

      throw new OrchestratorError(
        errorCode,
        evaluation.checks
          .filter((c) => !c.passed)
          .map((c) => c.detail)
          .join('; '),
        evaluation.feedback || 'كىرگۈزۈلگەن مەزمۇن بىخەتەرلىك تەكشۈرۈشىدىن ئۆتمىدى.',
      );
    }

    const normalizedQuery = input.userInput.replace(/\s+/g, ' ').trim();
    const sanitizedInput = this.injectionGuard.sanitizeChunkText(normalizedQuery, input.jobId);

    return {
      sanitizedInput,
      normalizedQuery,
      detectedRisks,
      evaluation,
    };
  }
}
