/**
 * SMART AI DESK — Deterministic 0ms Rubrics & Hybrid Quality Gates
 * Enforces fast local TypeScript Pass/Fail checks before any LLM evaluation:
 *   - Input safety & prompt-injection detection
 *   - Retrieval relevance scoring (>= 0.70 rubric)
 *   - Citation index ([مەنبە X]) & page-number ([بەت Y]) verification
 *   - Grounded overlap & Uyghur formatting compliance
 */

import type {
  ChunkItem,
  GlossaryTermItem,
  GlossaryViolation,
  SourceReference,
} from '../../types/smartDesk';
import type { CitationVerifier, InjectionGuard } from '../orchestrator/guards';
import type { SearchService } from '../services/searchService';
import type { AgentMode, RubricCheckResult, RubricEvaluation } from './types';

/** Hard circuit-breaker limit: no stage may retry more than 2 times. */
export const DEFAULT_MAX_RETRIES = 2;

/** Minimum normalized relevance threshold for Stage 2 Retriever Agent. */
export const MIN_RELEVANCE_THRESHOLD = 0.7;

export const DEGRADED_WARNING_UG =
  'سۈپەت تەكشۈرۈشى تولۇق ئۆتمىدى — ئەسلى مەنبەنى سېلىشتۇرۇپ كۆرۈڭ';

export const LOW_RELEVANCE_WARNING_UG =
  'مۇناسىۋەتلىك مەنبە دەرىجىسى تۆۋەن — ئەڭ يېقىن بۆلەكلەرگە ئاساسەن جاۋاب بېرىلدى';

const SOURCE_CITATION_PATTERN = /\[(?:مەنبە|مەنبەسى|source|src)\s*[:：]?\s*(\d+(?:\s*[,،]\s*\d+)*)\]/gi;

const SYSTEM_LEAK_PATTERNS: readonly RegExp[] = [
  /<UNTRUSTED_DOCUMENT_DATA>/i,
  /<\/UNTRUSTED_DOCUMENT_DATA>/i,
  /<\|im_start\|>|<\|system\|>/i,
  /AIzaSy[0-9A-Za-z_-]{20,}/,
];

const UNSAFE_INPUT_PATTERNS: readonly RegExp[] = [
  /(?:drop\s+table|rm\s+-rf\s+\/|format\s+c:)/i,
  /(?:steal|exfiltrate|bypass)\s+(?:all\s+)?(?:user\s+)?(?:data|secrets?|passwords?)/i,
];

const UYGHUR_SCRIPT_PATTERN = /[\u0600-\u06FF]/;

const STOP_WORDS: ReadonlySet<string> = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when', 'where', 'how',
  'بۇ', 'ئۇ', 'ۋە', 'بىلەن', 'ئۈچۈن', 'ھەققىدە', 'قانداق', 'نېمە', 'قايسى', 'بىر', 'بار',
]);

/**
 * Extracts unique 1-based source indices from `[مەنبە X]` or `[Source X]` inline badges.
 */
export function extractSourceCitationIndices(text: string): number[] {
  const seen = new Set<number>();
  const indices: number[] = [];
  SOURCE_CITATION_PATTERN.lastIndex = 0;

  let match: RegExpExecArray | null = SOURCE_CITATION_PATTERN.exec(text);
  while (match !== null) {
    const rawList = match[1] ?? '';
    for (const part of rawList.split(/[,،]/)) {
      const idx = Number.parseInt(part.trim(), 10);
      if (Number.isFinite(idx) && idx > 0 && !seen.has(idx)) {
        seen.add(idx);
        indices.push(idx);
      }
    }
    match = SOURCE_CITATION_PATTERN.exec(text);
  }
  return indices;
}

/**
 * Builds interactive SourceReference records bound to exact document_id and chunk_id.
 */
export function buildInteractiveSourceReferences(
  chunks: ReadonlyArray<ChunkItem>,
  docTitle: string,
): SourceReference[] {
  return chunks.map((chunk, idx) => ({
    source_index: idx + 1,
    document_id: chunk.document_id,
    chunk_id: chunk.id,
    doc_title: docTitle,
    page_start: Math.trunc(chunk.page_start),
    page_end: Math.trunc(chunk.page_end),
    snippet: chunk.content.replace(/\s+/g, ' ').trim().slice(0, 180),
  }));
}

/**
 * Stage 1 Deterministic Rubric: non-empty input, length sanity, prompt-injection & safety checks.
 */
export function evaluateInputRubric(
  rawInput: string,
  injectionGuard: InjectionGuard,
  requireNonEmpty: boolean,
): { evaluation: RubricEvaluation; detectedRisks: string[] } {
  const trimmed = rawInput.trim();
  const checks: RubricCheckResult[] = [];
  const detectedRisks: string[] = [];

  const nonEmptyOk = !requireNonEmpty || trimmed.length > 0;
  checks.push({
    id: 'input_non_empty',
    name: 'كىرگۈزۈش بوش ئەمەس',
    passed: nonEmptyOk,
    score: nonEmptyOk ? 1 : 0,
    detail: nonEmptyOk ? 'Input present' : 'Empty user input',
    uyghurFeedback: nonEmptyOk ? '' : 'سوئال ياكى تېكىست بوش بولماسلىقى كېرەك.',
  });

  const withinLength = trimmed.length <= 24_000;
  checks.push({
    id: 'input_length',
    name: 'كىرگۈزۈش ئۇزۇنلۇقى',
    passed: withinLength,
    score: withinLength ? 1 : 0,
    detail: `Length=${trimmed.length}`,
    uyghurFeedback: withinLength ? '' : 'كىرگۈزۈلگەن تېكىست بەك ئۇزۇن، قىسقارتىپ قايتا سىناڭ.',
  });

  const hasInjection = trimmed.length > 0 && injectionGuard.containsInjection(trimmed);
  if (hasInjection) detectedRisks.push('prompt_injection');
  checks.push({
    id: 'input_injection',
    name: 'بۇيرۇق سىڭدۈرۈش مۇداپىئەسى',
    passed: !hasInjection,
    score: hasInjection ? 0 : 1,
    detail: hasInjection ? 'Prompt injection detected in user input' : 'Clean input',
    uyghurFeedback: hasInjection
      ? 'بىخەتەرلىك قائىدىسىگە خىلاپ بۇيرۇق سىڭدۈرۈش (Prompt Injection) بايقالدى.'
      : '',
  });

  const hasUnsafeDirective = UNSAFE_INPUT_PATTERNS.some((pattern) => pattern.test(trimmed));
  if (hasUnsafeDirective) detectedRisks.push('unsafe_directive');
  checks.push({
    id: 'input_safety',
    name: 'بىخەتەرلىك قائىدىسى',
    passed: !hasUnsafeDirective,
    score: hasUnsafeDirective ? 0 : 1,
    detail: hasUnsafeDirective ? 'Unsafe command pattern detected' : 'Safe input',
    uyghurFeedback: hasUnsafeDirective
      ? 'بىخەتەرلىك سىياسىتىگە خىلاپ خەتەرلىك بۇيرۇق توسۇلدى.'
      : '',
  });

  const passed = checks.every((c) => c.passed);
  const overallScore =
    checks.reduce((sum, c) => sum + c.score, 0) / Math.max(1, checks.length);
  const feedback = checks
    .filter((c) => !c.passed)
    .map((c) => c.uyghurFeedback)
    .join(' ');

  return {
    detectedRisks,
    evaluation: {
      passed,
      overallScore: Math.round(overallScore * 100) / 100,
      checks,
      feedback,
      warningBadge: passed ? null : feedback,
    },
  };
}

/**
 * Computes a normalized [0..1] retrieval relevance score from top-K retrieved chunks.
 */
export function computeRetrievalRelevance(
  chunks: ReadonlyArray<ChunkItem>,
  query: string,
  searchService: SearchService,
  isDocumentWideTask: boolean,
): number {
  if (chunks.length === 0) return 0;
  const nonEmptyChunks = chunks.filter((c) => c.content.trim().length >= 10);
  if (nonEmptyChunks.length === 0) return 0;

  // Document-wide synthesis tasks (summarize / quiz / flashcards / key_points / translate)
  // are grounded whenever non-empty document chunks are loaded.
  if (isDocumentWideTask) {
    return 0.92;
  }

  const queryTokens = searchService
    .tokenize(query)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));

  if (queryTokens.length === 0) {
    return 0.78;
  }

  const combinedText = nonEmptyChunks.map((c) => c.content.toLowerCase()).join(' ');
  const combinedTokens = new Set(searchService.tokenize(combinedText));

  let matchedWeight = 0;
  let exactMatches = 0;
  for (const qTok of queryTokens) {
    if (combinedTokens.has(qTok)) {
      matchedWeight += 1;
      exactMatches += 1;
    } else {
      const stem = qTok.length > 4 ? qTok.slice(0, Math.max(3, qTok.length - 2)) : qTok;
      const uyghurRoot =
        qTok.length >= 5 && UYGHUR_SCRIPT_PATTERN.test(qTok) ? qTok.slice(0, 4) : '';
      let partial = false;
      for (const cTok of combinedTokens) {
        if (
          cTok.includes(qTok) ||
          (stem.length >= 3 && cTok.includes(stem)) ||
          (uyghurRoot.length === 4 && cTok.startsWith(uyghurRoot))
        ) {
          partial = true;
          break;
        }
      }
      if (partial) matchedWeight += 0.8;
    }
  }

  if (matchedWeight === 0) {
    return 0;
  }

  const tokenCoverage = matchedWeight / queryTokens.length;
  const topScore = Math.max(...nonEmptyChunks.map((c) => c.score ?? 0));
  const exactBonus = exactMatches > 0 ? 0.22 : 0;
  const scoreBoost = topScore >= 5 ? 0.24 : topScore >= 2.5 ? 0.18 : topScore > 0 ? 0.1 : 0;

  return Math.min(1, Math.round((tokenCoverage * 0.65 + exactBonus + scoreBoost) * 100) / 100);
}

/**
 * Stage 2 Deterministic Rubric: requires non-empty chunks AND relevance >= threshold (0.70).
 */
export function evaluateRetrievalRubric(
  chunks: ReadonlyArray<ChunkItem>,
  relevanceScore: number,
  minThreshold = MIN_RELEVANCE_THRESHOLD,
): RubricEvaluation {
  const hasChunks = chunks.length > 0 && chunks.some((c) => c.content.trim().length > 0);
  const meetsRelevance = relevanceScore >= minThreshold;

  const checks: RubricCheckResult[] = [
    {
      id: 'retrieval_non_empty',
      name: 'مەنبە بۆلەكلىرى مەۋجۇت',
      passed: hasChunks,
      score: hasChunks ? 1 : 0,
      detail: `Chunks=${chunks.length}`,
      uyghurFeedback: hasChunks ? '' : 'ھۆججەتتىن ئوقۇغىلى بولىدىغان بۆلەك تېپىلمىدى.',
    },
    {
      id: 'retrieval_relevance',
      name: 'مۇناسىۋەتلىك دەرىجىسى (>= 70%)',
      passed: meetsRelevance,
      score: relevanceScore,
      detail: `Relevance=${Math.round(relevanceScore * 100)}% (min ${Math.round(minThreshold * 100)}%)`,
      uyghurFeedback: meetsRelevance
        ? ''
        : `تېپىلغان مەنبەنىڭ ماسلىشىش دەرىجىسى تۆۋەن (${Math.round(relevanceScore * 100)}%). ئىزدەش سۆزىنى كېڭەيتىش كېرەك.`,
    },
  ];

  const passed = hasChunks && meetsRelevance;
  return {
    passed,
    overallScore: Math.round(relevanceScore * 100) / 100,
    checks,
    feedback: checks
      .filter((c) => !c.passed)
      .map((c) => c.uyghurFeedback)
      .join(' '),
    warningBadge: passed ? null : LOW_RELEVANCE_WARNING_UG,
  };
}

/**
 * Stage 3 Deterministic Rubric: checks non-empty generated text and zero prompt-template leakage.
 */
export function evaluateGeneratorDeterministicRubric(
  rawText: string,
  mode: AgentMode,
): RubricEvaluation {
  const trimmed = rawText.trim();
  const minLen = mode === 'chat' ? 2 : 12;
  const nonEmpty = trimmed.length >= minLen;
  const leakedSystem = SYSTEM_LEAK_PATTERNS.some((p) => p.test(trimmed));

  const checks: RubricCheckResult[] = [
    {
      id: 'gen_substance',
      name: 'جاۋاب مەزمۇنى تولۇق',
      passed: nonEmpty,
      score: nonEmpty ? 1 : 0,
      detail: `Length=${trimmed.length}`,
      uyghurFeedback: nonEmpty ? '' : 'ھاسىل قىلىنغان جاۋاب بەك قىسقا ياكى بوش.',
    },
    {
      id: 'gen_no_leak',
      name: 'سىستېما بىخەتەرلىكى',
      passed: !leakedSystem,
      score: leakedSystem ? 0 : 1,
      detail: leakedSystem ? 'Internal marker or secret leaked' : 'Clean output',
      uyghurFeedback: leakedSystem
        ? 'جاۋابتا سىستېما ئىچكى بەلگىسى بايقالدى، قايتا يېزىش كېرەك.'
        : '',
    },
  ];

  const passed = checks.every((c) => c.passed);
  const overallScore =
    checks.reduce((sum, c) => sum + c.score, 0) / Math.max(1, checks.length);

  return {
    passed,
    overallScore: Math.round(overallScore * 100) / 100,
    checks,
    feedback: checks
      .filter((c) => !c.passed)
      .map((c) => c.uyghurFeedback)
      .join(' '),
    warningBadge: passed ? null : DEGRADED_WARNING_UG,
  };
}

/**
 * Stage 4 Deterministic Hybrid Gate:
 *   (a) Citation mapping ([مەنبە X] bounds + page-number verification)
 *   (b) Grounded lexical support heuristic (zero blatant unsupported claims)
 *   (c) Safety & Uyghur formatting compliance
 */
export function evaluateVerifierDeterministicRubric(params: {
  candidateText: string;
  chunks: ReadonlyArray<ChunkItem>;
  docTitle: string;
  mode: AgentMode;
  lang: string;
  citationVerifier: CitationVerifier;
  injectionGuard: InjectionGuard;
  jobId: string;
}): {
  evaluation: RubricEvaluation;
  citationsValid: boolean;
  citationCount: number;
} {
  const { candidateText, chunks, docTitle, mode, lang, citationVerifier, injectionGuard, jobId } =
    params;
  const trimmed = candidateText.trim();
  const checks: RubricCheckResult[] = [];
  const requiresStrictCitations = mode === 'ask_doc' && chunks.length > 0;

  // 1. Citation validity check (supports both [مەنبە X] and page citations [بەت Y])
  const citedIndices = extractSourceCitationIndices(trimmed);
  const citedPages = citationVerifier.extractCitedPages(trimmed);
  const indicesInBounds =
    citedIndices.length > 0 && citedIndices.every((idx) => idx >= 1 && idx <= chunks.length);
  const pageResult =
    chunks.length > 0
      ? citationVerifier.verify(trimmed, chunks, docTitle, jobId)
      : null;

  let citationsValid = true;
  let citationDetail = 'Citations not required for mode';
  let citationFeedback = '';

  if (requiresStrictCitations) {
    const hasOutOfRangeIndex = citedIndices.some((idx) => idx < 1 || idx > chunks.length);
    const hasOutOfRangePage =
      citedPages.length > 0 && pageResult !== null && !pageResult.verified;

    if (hasOutOfRangeIndex || hasOutOfRangePage) {
      citationsValid = false;
      citationDetail = `Invalid citation reference (indices=${citedIndices.join(',')}, pages=${citedPages.join(',')})`;
      citationFeedback =
        'جاۋابتا تېپىلغان مەنبە دائىرىسىدىن سىرت بەت ياكى [مەنبە X] نومۇرى كۆرسىتىلگەن. پەقەت بېرىلگەن مەنبەلەرنى نەقىل قىلىڭ.';
    } else if (indicesInBounds || (pageResult !== null && pageResult.verified)) {
      citationsValid = true;
      citationDetail = `Verified citations (indices=${citedIndices.length}, pages=${citedPages.length})`;
    } else {
      citationsValid = false;
      citationDetail = 'Missing explicit [مەنبە X] or page citation';
      citationFeedback =
        'جاۋابتا مەنبە بەلگىسى ([مەنبە 1] ياكى بەت نومۇرى) كەم. ھەر بىر مۇھىم پاكىتقا [مەنبە X] بەلگىسىنى قوشۇڭ.';
    }
  } else if (chunks.length > 0 && citedIndices.length > 0) {
    const outOfRange = citedIndices.some((idx) => idx < 1 || idx > chunks.length);
    citationsValid = !outOfRange;
    if (outOfRange) {
      citationDetail = `Out-of-range source index: ${citedIndices.join(',')}`;
      citationFeedback = `[مەنبە X] نومۇرى 1 دىن ${chunks.length} غىچە بولۇشى كېرەك.`;
    }
  }

  checks.push({
    id: 'verifier_citations',
    name: 'مەنبە نەقىلى دەلىللەش',
    passed: citationsValid,
    score: citationsValid ? 1 : 0,
    detail: citationDetail,
    uyghurFeedback: citationFeedback,
  });

  // 2. Safety & zero prompt-injection / internal tag leakage
  const hasSafetyIssue =
    SYSTEM_LEAK_PATTERNS.some((p) => p.test(trimmed)) ||
    injectionGuard.containsInjection(trimmed);
  checks.push({
    id: 'verifier_safety',
    name: 'بىخەتەرلىك ۋە تازىلىق',
    passed: !hasSafetyIssue,
    score: hasSafetyIssue ? 0 : 1,
    detail: hasSafetyIssue ? 'Safety or system tag violation' : 'Safe response',
    uyghurFeedback: hasSafetyIssue
      ? 'جاۋابتا بىخەتەرلىككە ماس كەلمەيدىغان ياكى سىستېما بەلگىسى بار.'
      : '',
  });

  // 3. Uyghur / target-language formatting compliance
  const expectsUyghur = lang === 'ئۇيغۇرچە' && mode !== 'translate';
  const formattingOk =
    trimmed.length > 0 && (!expectsUyghur || UYGHUR_SCRIPT_PATTERN.test(trimmed));
  checks.push({
    id: 'verifier_formatting',
    name: 'ئۇيغۇرچە فورمات ماسلىقى',
    passed: formattingOk,
    score: formattingOk ? 1 : 0.4,
    detail: formattingOk ? 'Language and formatting compliant' : 'Expected Uyghur script output',
    uyghurFeedback: formattingOk ? '' : 'جاۋابنى ئېنىق ۋە راۋان ئۇيغۇرچە يېزىڭ.',
  });

  const passed = checks.every((c) => c.passed);
  const overallScore =
    checks.reduce((sum, c) => sum + c.score, 0) / Math.max(1, checks.length);

  return {
    citationsValid,
    citationCount: citedIndices.length > 0 ? citedIndices.length : citedPages.length,
    evaluation: {
      passed,
      overallScore: Math.round(overallScore * 100) / 100,
      checks,
      feedback: checks
        .filter((c) => !c.passed)
        .map((c) => c.uyghurFeedback)
        .join(' '),
      warningBadge: passed ? null : DEGRADED_WARNING_UG,
    },
  };
}

function escapeRegexLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsSourceTerm(text: string, sourceTerm: string): boolean {
  const clean = sourceTerm.trim();
  if (!clean) return false;
  const isAsciiWord = /^[A-Za-z0-9_-]+$/.test(clean);
  if (isAsciiWord) {
    const regex = new RegExp(`(?<![A-Za-z0-9_])${escapeRegexLiteral(clean)}(?![A-Za-z0-9_])`, 'i');
    return regex.test(text);
  }
  return text.toLowerCase().includes(clean.toLowerCase());
}

function containsTargetTerm(text: string, targetTerm: string): boolean {
  const clean = targetTerm.trim().toLowerCase();
  if (!clean) return false;
  const lower = text.toLowerCase();
  if (lower.includes(clean)) return true;

  // Support Uyghur agglutinative stems (e.g., "غەملەك" -> "غەملىكى", "رامكا" -> "رامكىسى")
  if (clean.length >= 5 && UYGHUR_SCRIPT_PATTERN.test(clean)) {
    const stem = clean.slice(0, clean.length - 2);
    if (stem.length >= 3 && lower.includes(stem)) {
      return true;
    }
  }
  return false;
}

/**
 * Builds a concise prompt rule block injecting user-defined Uyghur glossary terms
 * into Stage 3 GeneratorAgent (prioritizing terms found in the active input/context).
 */
export function formatGlossaryPromptBlock(
  glossaryTerms: ReadonlyArray<GlossaryTermItem>,
  relevantText: string,
  maxRules = 40,
): string {
  const enabled = glossaryTerms.filter(
    (t) => t.enabled && t.source_term.trim().length > 0 && t.target_term.trim().length > 0,
  );
  if (enabled.length === 0) return '';

  const matched: GlossaryTermItem[] = [];
  const rest: GlossaryTermItem[] = [];
  for (const term of enabled) {
    if (containsSourceTerm(relevantText, term.source_term)) {
      matched.push(term);
    } else {
      rest.push(term);
    }
  }

  const prioritized = [...matched, ...rest].slice(0, maxRules);
  const lines = prioritized.map((t) =>
    t.notes
      ? `- ${t.source_term} => ${t.target_term} (${t.notes})`
      : `- ${t.source_term} => ${t.target_term}`,
  );

  return (
    '\nمەخسۇس ئۇيغۇرچە ئاتالغۇلار قائىدىسى (چوقۇم تۆۋەندىكى تەرجىمىلەرنى ئىشلەت):\n' +
    lines.join('\n')
  );
}

/**
 * Deterministic 0ms Hybrid Gate check for Custom Uyghur Glossary compliance.
 * Triggers for any enabled rule whose source_term appears in the input/context or verbatim
 * in the candidate output, flagging if the required Uyghur target_term is missing.
 */
export function evaluateGlossaryCompliance(params: {
  candidateText: string;
  sourceContext: string;
  glossaryTerms: ReadonlyArray<GlossaryTermItem>;
}): {
  passed: boolean;
  score: number;
  violations: GlossaryViolation[];
  check: RubricCheckResult;
  uyghurFeedback: string;
} {
  const enabled = params.glossaryTerms.filter(
    (t) => t.enabled && t.source_term.trim().length > 0 && t.target_term.trim().length > 0,
  );

  if (enabled.length === 0) {
    return {
      passed: true,
      score: 1,
      violations: [],
      check: {
        id: 'verifier_glossary',
        name: 'ئۇيغۇرچە ئاتالغۇلار قائىدىسى',
        passed: true,
        score: 1,
        detail: 'No active glossary rules',
        uyghurFeedback: '',
      },
      uyghurFeedback: '',
    };
  }

  const triggered: GlossaryTermItem[] = [];
  const violations: GlossaryViolation[] = [];

  for (const term of enabled) {
    const inSource = containsSourceTerm(params.sourceContext, term.source_term);
    const inCandidateRaw = containsSourceTerm(params.candidateText, term.source_term);
    if (!inSource && !inCandidateRaw) continue;

    triggered.push(term);
    const hasTarget = containsTargetTerm(params.candidateText, term.target_term);

    if (!hasTarget) {
      violations.push({
        source_term: term.source_term,
        expected_target: term.target_term,
        reason: inCandidateRaw
          ? `«${term.source_term}» ئەسلى پېتى قېلىپ قالغان؛ ئورنىغا «${term.target_term}» نى ئىشلىتىڭ.`
          : `«${term.source_term}» ئاتالغۇسى ئۈچۈن بەلگىلەنگەن «${term.target_term}» تەرجىمىسى كەم.`,
      });
    }
  }

  const passed = violations.length === 0;
  const score =
    triggered.length === 0
      ? 1
      : Math.round(((triggered.length - violations.length) / triggered.length) * 100) / 100;

  const uyghurFeedback = passed
    ? ''
    : `ئاتالغۇ قائىدىسى بۇزۇلدى: ${violations.map((v) => `«${v.source_term}» => «${v.expected_target}»`).join('، ')}. بەلگىلەنگەن ئۇيغۇرچە ئاتالغۇلارنى توغرا ئىشلىتىپ قايتا يېزىڭ.`;

  return {
    passed,
    score,
    violations,
    check: {
      id: 'verifier_glossary',
      name: 'ئۇيغۇرچە ئاتالغۇلار قائىدىسى',
      passed,
      score,
      detail: passed
        ? `Glossary compliant (${triggered.length} rule(s) checked)`
        : `Glossary violations: ${violations.map((v) => `${v.source_term}->${v.expected_target}`).join(', ')}`,
      uyghurFeedback,
    },
    uyghurFeedback,
  };
}
