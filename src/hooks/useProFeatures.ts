/**
 * SMART AI DESK (V2.5) — Pro Features Hook
 * Coordinates:
 *   1. Custom Uyghur Glossary Guard CRUD + JSON import/export
 *   2. Local Spaced Repetition (SRS SM-2) Daily Review & Missed Quiz enrollment
 *   3. Cross-Document Comparison & Contradiction Matrix
 *   4. Structured Mind Map Tree generation
 *   5. Standalone Offline Interactive RTL HTML export
 *
 * Strictly delegates all core logic to TaskOrchestrator and Core Services so
 * `src/ui/` maintains zero imports from `src/core/`.
 */

import { useCallback, useEffect, useState } from 'react';
import { exportService } from '../core/services/exportService';
import { htmlExportService } from '../core/services/htmlExportService';
import { srsService } from '../core/services/srsService';
import type {
  CrossDocComparisonResult,
  FlashcardItem,
  GlossaryTermItem,
  GroundedAnswer,
  JobEvent,
  KeyTakeawayItem,
  MindMapTreeResult,
  NewGlossaryTermInput,
  QuizItem,
  SourceReference,
  SrsCardItem,
  SrsRating,
  SrsStatsSummary,
  SupportedLanguage,
} from '../types/smartDesk';

type RunJobFn = (
  taskType: string,
  payload?: Record<string, unknown>,
  loadingLabel?: string,
  langOverride?: string,
) => Promise<JobEvent>;

const EMPTY_SRS_STATS: SrsStatsSummary = {
  total: 0,
  due_today: 0,
  mastered: 0,
  learning: 0,
};

export function useProFeatures(params: {
  runJob: RunJobFn;
  defaultLang: SupportedLanguage;
  onDataChanged: () => Promise<void>;
}) {
  const { runJob, defaultLang, onDataChanged } = params;

  // Glossary state
  const [glossaryTerms, setGlossaryTerms] = useState<GlossaryTermItem[]>([]);
  const [glossaryQuery, setGlossaryQuery] = useState('');

  // SRS state
  const [dueCards, setDueCards] = useState<SrsCardItem[]>([]);
  const [srsStats, setSrsStats] = useState<SrsStatsSummary>(EMPTY_SRS_STATS);

  // Cross-Document Comparison state
  const [compareDocIds, setCompareDocIds] = useState<number[]>([]);
  const [compareFocusQuestion, setCompareFocusQuestion] = useState('');
  const [comparisonResult, setComparisonResult] = useState<CrossDocComparisonResult | null>(null);

  // Mind Map state
  const [mindMapResult, setMindMapResult] = useState<MindMapTreeResult | null>(null);
  const [mindMapTopic, setMindMapTopic] = useState('');

  const loadGlossary = useCallback(
    async (query = '') => {
      const evt = await runJob('list_glossary', { query });
      if (evt.state === 'DONE' && evt.data) {
        setGlossaryTerms((evt.data.terms as GlossaryTermItem[]) ?? []);
      }
    },
    [runJob],
  );

  const loadSrs = useCallback(async () => {
    const [dueEvt, statsEvt] = await Promise.all([
      runJob('list_srs_due', { limit: 100 }),
      runJob('get_srs_stats'),
    ]);
    if (dueEvt.state === 'DONE' && dueEvt.data) {
      const cards =
        (dueEvt.data.cards as SrsCardItem[] | undefined) ??
        (dueEvt.data.due_cards as SrsCardItem[] | undefined) ??
        [];
      setDueCards(cards);
      if (dueEvt.data.stats) {
        setSrsStats(dueEvt.data.stats as SrsStatsSummary);
      }
    }
    if (statsEvt.state === 'DONE' && statsEvt.data?.stats) {
      setSrsStats(statsEvt.data.stats as SrsStatsSummary);
    }
  }, [runJob]);

  useEffect(() => {
    void loadGlossary('');
    void loadSrs();
  }, [loadGlossary, loadSrs]);

  // ----- Glossary Actions -----

  const searchGlossary = useCallback(
    async (query: string) => {
      setGlossaryQuery(query);
      await loadGlossary(query);
    },
    [loadGlossary],
  );

  const saveGlossaryTerm = useCallback(
    async (input: NewGlossaryTermInput): Promise<boolean> => {
      const evt = await runJob('save_glossary_term', {
        source_term: input.source_term,
        target_term: input.target_term,
        category: input.category ?? '',
        notes: input.notes ?? '',
        enabled: input.enabled ?? true,
      });
      if (evt.state === 'DONE') {
        await loadGlossary(glossaryQuery);
        return true;
      }
      return false;
    },
    [runJob, loadGlossary, glossaryQuery],
  );

  const deleteGlossaryTerm = useCallback(
    async (termId: number) => {
      const evt = await runJob('delete_glossary_term', { id: termId });
      if (evt.state === 'DONE') {
        await loadGlossary(glossaryQuery);
      }
    },
    [runJob, loadGlossary, glossaryQuery],
  );

  const exportGlossaryJson = useCallback(async () => {
    const evt = await runJob('export_glossary_json');
    if (evt.state === 'DONE' && evt.data && typeof evt.data.json === 'string') {
      const filename = `uyghur_glossary_${new Date().toISOString().slice(0, 10)}.json`;
      exportService.downloadFile(filename, evt.data.json, 'application/json;charset=utf-8');
    }
  }, [runJob]);

  const importGlossaryJson = useCallback(
    async (file: File): Promise<{ imported: number; updated: number } | null> => {
      try {
        const json = await file.text();
        const evt = await runJob('import_glossary_json', { json });
        if (evt.state === 'DONE' && evt.data) {
          await loadGlossary(glossaryQuery);
          const summary = (evt.data.summary as { imported?: number; updated?: number } | undefined) ?? {};
          return {
            imported: Number(summary.imported ?? evt.data.imported ?? 0),
            updated: Number(summary.updated ?? evt.data.updated ?? 0),
          };
        }
        return null;
      } catch {
        return null;
      }
    },
    [runJob, loadGlossary, glossaryQuery],
  );

  // ----- SRS Actions -----

  const reviewSrsCard = useCallback(
    async (cardId: number, rating: SrsRating) => {
      const evt = await runJob('review_srs_card', { card_id: cardId, rating });
      if (evt.state === 'DONE') {
        await loadSrs();
      }
    },
    [runJob, loadSrs],
  );

  const recordQuizMiss = useCallback(
    async (params: {
      question: string;
      answer: string;
      explanation?: string;
      documentId?: number | null;
    }) => {
      const evt = await runJob('record_quiz_miss', {
        quiz_item: {
          question: params.question,
          options: [],
          answer: params.answer,
          explanation: params.explanation ?? '',
        },
        document_id: params.documentId ?? null,
      });
      if (evt.state === 'DONE') {
        await loadSrs();
      }
    },
    [runJob, loadSrs],
  );

  const deleteSrsCard = useCallback(
    async (cardId: number) => {
      const evt = await runJob('delete_srs_card', { card_id: cardId });
      if (evt.state === 'DONE') {
        await loadSrs();
      }
    },
    [runJob, loadSrs],
  );

  const previewNextInterval = useCallback((card: SrsCardItem, rating: SrsRating): string => {
    return srsService.previewIntervalLabelUg(card, rating);
  }, []);

  // ----- Cross-Document Comparison Actions -----

  const toggleCompareDocId = useCallback((docId: number) => {
    setCompareDocIds((prev) => {
      if (prev.includes(docId)) {
        return prev.filter((id) => id !== docId);
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), docId];
      }
      return [...prev, docId];
    });
  }, []);

  const runCompareDocs = useCallback(
    async (docIdsOverride?: number[], focusOverride?: string) => {
      const ids = docIdsOverride ?? compareDocIds;
      const focus = (focusOverride ?? compareFocusQuestion).trim();
      if (ids.length < 2) return;
      const evt = await runJob(
        'compare_docs',
        {
          document_ids: ids,
          focus_question: focus,
          target_lang: defaultLang,
        },
        'كۆپ ھۆججەت سېلىشتۇرۇش ۋە زىددىيەت ماترىتساسى قۇرۇلۇۋاتىدۇ...',
        defaultLang,
      );
      if (evt.state === 'DONE' && evt.data?.comparison) {
        setComparisonResult(evt.data.comparison as CrossDocComparisonResult);
        await onDataChanged();
      }
    },
    [compareDocIds, compareFocusQuestion, defaultLang, runJob, onDataChanged],
  );

  // ----- Mind Map Actions -----

  const runGenerateMindMap = useCallback(
    async (options: { docId?: number | null; topic?: string } = {}) => {
      const cleanTopic = (options.topic ?? mindMapTopic).trim();
      const targetDocId = options.docId ?? null;
      if (targetDocId === null && !cleanTopic) return;

      const payload: Record<string, unknown> = {
        target_lang: defaultLang,
      };
      if (targetDocId !== null) {
        payload.document_id = targetDocId;
      }
      if (cleanTopic) {
        payload.topic = cleanTopic;
      }

      const evt = await runJob(
        'generate_mindmap',
        payload,
        'قۇرۇلمىلىق ئەقلىي خەرىتە (Mind Map) ھاسىل قىلىنىۋاتىدۇ...',
        defaultLang,
      );
      if (evt.state === 'DONE' && evt.data?.mindmap) {
        setMindMapResult(evt.data.mindmap as MindMapTreeResult);
        await onDataChanged();
      }
    },
    [mindMapTopic, defaultLang, runJob, onDataChanged],
  );

  // ----- Standalone Interactive Offline RTL HTML Exports -----

  const exportQaHtml = useCallback((question: string, grounded: GroundedAnswer, docTitle?: string) => {
    htmlExportService.downloadStandaloneHtml({
      kind: 'qa',
      title: question.trim() || 'مەنبەلىك سوئال-جاۋاب',
      subtitle: docTitle ? `ھۆججەت: ${docTitle}` : undefined,
      contentText: grounded.answer_text,
      sourceReferences: grounded.source_references,
    });
  }, []);

  const exportStudyHtml = useCallback(
    (input: {
      title: string;
      summary: string;
      quizItems?: QuizItem[];
      flashcards?: FlashcardItem[];
      keyPoints?: KeyTakeawayItem[];
      sources?: SourceReference[];
    }) => {
      const blocks: string[] = [];
      if (input.summary.trim()) {
        blocks.push(`## قىسقىچە مەزمۇن\n\n${input.summary.trim()}`);
      }
      if (input.keyPoints && input.keyPoints.length > 0) {
        const lines = input.keyPoints.map(
          (kp) => `- **${kp.topic}**: ${kp.key_point}${kp.evidence ? ` (${kp.evidence})` : ''}`,
        );
        blocks.push(`## مۇھىم نۇقتىلار\n\n${lines.join('\n')}`);
      }
      if (input.flashcards && input.flashcards.length > 0) {
        const lines = input.flashcards.map((fc, idx) => `${idx + 1}. **${fc.front}** — ${fc.back}`);
        blocks.push(`## ئەستە تۇتۇش كارتىلىرى\n\n${lines.join('\n')}`);
      }
      if (input.quizItems && input.quizItems.length > 0) {
        const lines = input.quizItems.map(
          (q, idx) =>
            `${idx + 1}. ${q.question}\n   - توغرا جاۋاب: ${q.answer}${q.explanation ? ` (${q.explanation})` : ''}`,
        );
        blocks.push(`## ئۆزئارا تەسىرلىك سىناق\n\n${lines.join('\n')}`);
      }

      htmlExportService.downloadStandaloneHtml({
        kind: 'study',
        title: input.title || 'ئۆگىنىش يېتەكچىسى',
        contentText: blocks.join('\n\n'),
        sourceReferences: input.sources,
      });
    },
    [],
  );

  const exportComparisonHtml = useCallback(() => {
    if (!comparisonResult) return;
    htmlExportService.downloadStandaloneHtml({
      kind: 'comparison',
      title: comparisonResult.title || 'كۆپ ھۆججەت سېلىشتۇرۇش ماترىتساسى',
      subtitle: comparisonResult.documents.map((d) => d.title).join(' · '),
      comparison: comparisonResult,
      sourceReferences: comparisonResult.source_references,
    });
  }, [comparisonResult]);

  const exportMindMapHtml = useCallback(() => {
    if (!mindMapResult) return;
    htmlExportService.downloadStandaloneHtml({
      kind: 'mindmap',
      title: mindMapResult.title || 'ئەقلىي خەرىتە',
      mindMap: mindMapResult,
      sourceReferences: mindMapResult.source_references,
    });
  }, [mindMapResult]);

  const resetLocalState = useCallback(() => {
    setGlossaryTerms([]);
    setGlossaryQuery('');
    setDueCards([]);
    setSrsStats(EMPTY_SRS_STATS);
    setCompareDocIds([]);
    setCompareFocusQuestion('');
    setComparisonResult(null);
    setMindMapResult(null);
    setMindMapTopic('');
  }, []);

  return {
    // Glossary
    glossaryTerms,
    glossaryQuery,
    loadGlossary,
    searchGlossary,
    saveGlossaryTerm,
    deleteGlossaryTerm,
    exportGlossaryJson,
    importGlossaryJson,

    // SRS
    dueCards,
    srsStats,
    loadSrs,
    reviewSrsCard,
    recordQuizMiss,
    deleteSrsCard,
    previewNextInterval,

    // Cross-Doc Comparison
    compareDocIds,
    compareFocusQuestion,
    comparisonResult,
    setCompareDocIds,
    setCompareFocusQuestion,
    toggleCompareDocId,
    runCompareDocs,

    // Mind Map
    mindMapResult,
    mindMapTopic,
    setMindMapResult,
    setMindMapTopic,
    runGenerateMindMap,

    // HTML Exports
    exportQaHtml,
    exportStudyHtml,
    exportComparisonHtml,
    exportMindMapHtml,

    resetLocalState,
  };
}

export type ProFeaturesState = ReturnType<typeof useProFeatures>;
