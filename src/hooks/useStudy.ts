/**
 * SMART AI DESK — One-Click Study Studio & Notes Hook
 * Supports Summary, Interactive Quiz, Flip Flashcards, Key Takeaways Table,
 * Translation, and One-Click Full Study Pack through the Multi-Agent Quality Gate.
 */

import { useCallback, useEffect, useState } from 'react';
import { exportService } from '../core/services/exportService';
import type {
  AgentQualityReport,
  FlashcardItem,
  JobEvent,
  KeyTakeawayItem,
  NoteItem,
  QuizItem,
  SourceReference,
  StudySessionItem,
  SupportedLanguage,
} from '../types/smartDesk';

export type StudyTaskKind = 'summarize' | 'translate' | 'quiz' | 'flashcards' | 'key_points';

type RunJobFn = (
  taskType: string,
  payload?: Record<string, unknown>,
  loadingLabel?: string,
  langOverride?: string,
) => Promise<JobEvent>;

export function useStudy(params: {
  runJob: RunJobFn;
  defaultLang: SupportedLanguage;
  onDataChanged: () => Promise<void>;
}) {
  const { runJob, defaultLang, onDataChanged } = params;

  const [studyDocId, setStudyDocId] = useState<number | null>(null);
  const [studyCustomText, setStudyCustomText] = useState('');
  const [studyTargetLang, setStudyTargetLang] = useState<SupportedLanguage>(defaultLang);
  const [studyOutput, setStudyOutput] = useState('');
  const [quizItems, setQuizItems] = useState<QuizItem[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [flashcards, setFlashcards] = useState<FlashcardItem[]>([]);
  const [keyPoints, setKeyPoints] = useState<KeyTakeawayItem[]>([]);
  const [studySources, setStudySources] = useState<SourceReference[]>([]);
  const [studyQualityReport, setStudyQualityReport] = useState<AgentQualityReport | null>(null);

  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [studySessions, setStudySessions] = useState<StudySessionItem[]>([]);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  useEffect(() => {
    setStudyTargetLang(defaultLang);
  }, [defaultLang]);

  const loadNotes = useCallback(async () => {
    const evt = await runJob('list_notes');
    if (evt.state === 'DONE' && evt.data) {
      setNotes((evt.data.notes as NoteItem[]) ?? []);
    }
  }, [runJob]);

  const loadStudySessions = useCallback(async () => {
    const evt = await runJob('list_study_sessions');
    if (evt.state === 'DONE' && evt.data) {
      setStudySessions((evt.data.study_sessions as StudySessionItem[]) ?? []);
    }
  }, [runJob]);

  useEffect(() => {
    void loadNotes();
    void loadStudySessions();
  }, [loadNotes, loadStudySessions]);

  const runStudyTask = useCallback(
    async (taskType: StudyTaskKind, docIdOverride?: number | null) => {
      const targetDocId = docIdOverride !== undefined ? docIdOverride : studyDocId;
      if (docIdOverride !== undefined) {
        setStudyDocId(docIdOverride);
      }
      const payload: Record<string, unknown> = {
        text: studyCustomText.trim(),
        target_lang: studyTargetLang,
        count: taskType === 'flashcards' ? 6 : 5,
      };
      if (targetDocId !== null && !studyCustomText.trim()) {
        payload.document_id = targetDocId;
      }

      const labels: Record<StudyTaskKind, string> = {
        summarize: 'ئىخچام يىغىنچاق تەييارلىنىۋاتىدۇ...',
        translate: 'تەرجىمە قىلىنىۋاتىدۇ...',
        quiz: 'ئۆزئارا تەسىرلىك سىناق تۈزۈلۈۋاتىدۇ...',
        flashcards: 'ئەستە تۇتۇش كارتىلىرى ھاسىل قىلىنىۋاتىدۇ...',
        key_points: 'مۇھىم نۇقتىلار جەدۋىلى تۈزۈلۈۋاتىدۇ...',
      };

      const evt = await runJob(taskType, payload, labels[taskType], studyTargetLang);
      if (evt.state === 'DONE' && evt.data) {
        const refs = (evt.data.source_references as SourceReference[]) ?? [];
        const report = (evt.data.quality_report as AgentQualityReport | null) ?? null;
        setStudySources(refs);
        setStudyQualityReport(report);

        if (taskType === 'summarize') {
          setStudyOutput(String(evt.data.summary_text ?? ''));
        } else if (taskType === 'translate') {
          setStudyOutput(String(evt.data.translated_text ?? ''));
        } else if (taskType === 'quiz') {
          setQuizItems((evt.data.quiz_items as QuizItem[]) ?? []);
          setQuizAnswers({});
          setStudyOutput(String(evt.data.raw_text ?? ''));
        } else if (taskType === 'flashcards') {
          setFlashcards((evt.data.flashcards as FlashcardItem[]) ?? []);
          setStudyOutput(String(evt.data.raw_text ?? ''));
        } else if (taskType === 'key_points') {
          setKeyPoints((evt.data.key_points as KeyTakeawayItem[]) ?? []);
          setStudyOutput(String(evt.data.raw_text ?? ''));
        }
        await Promise.all([loadNotes(), loadStudySessions(), onDataChanged()]);
      }
    },
    [studyCustomText, studyTargetLang, studyDocId, runJob, loadNotes, loadStudySessions, onDataChanged],
  );

  /**
   * One-Click Study Studio: generates Summary + Quiz + Flip Flashcards + Key Takeaways Table.
   */
  const runOneClickStudyPack = useCallback(
    async (docIdOverride?: number | null) => {
      const targetDocId = docIdOverride !== undefined ? docIdOverride : studyDocId;
      if (docIdOverride !== undefined) {
        setStudyDocId(docIdOverride);
      }
      const payload: Record<string, unknown> = {
        text: studyCustomText.trim(),
        target_lang: studyTargetLang,
        count: 5,
      };
      if (targetDocId !== null && !studyCustomText.trim()) {
        payload.document_id = targetDocId;
      }

      const evt = await runJob(
        'generate_study_pack',
        payload,
        'تولۇق ئۆگىنىش بولىقى (يىغىنچاق، سىناق، كارتا، جەدۋەل) ھاسىل قىلىنىۋاتىدۇ...',
        studyTargetLang,
      );
      if (evt.state === 'DONE' && evt.data) {
        setStudyOutput(String(evt.data.summary_text ?? ''));
        setQuizItems((evt.data.quiz_items as QuizItem[]) ?? []);
        setQuizAnswers({});
        setFlashcards((evt.data.flashcards as FlashcardItem[]) ?? []);
        setKeyPoints((evt.data.key_points as KeyTakeawayItem[]) ?? []);
        setStudySources((evt.data.source_references as SourceReference[]) ?? []);
        setStudyQualityReport((evt.data.quality_report as AgentQualityReport | null) ?? null);
        await Promise.all([loadNotes(), loadStudySessions(), onDataChanged()]);
      }
    },
    [studyCustomText, studyTargetLang, studyDocId, runJob, loadNotes, loadStudySessions, onDataChanged],
  );

  const selectQuizAnswer = useCallback((questionIndex: number, letter: string) => {
    setQuizAnswers((prev) => ({ ...prev, [questionIndex]: letter }));
  }, []);

  const resetQuizAnswers = useCallback(() => {
    setQuizAnswers({});
  }, []);

  const saveNote = useCallback(async () => {
    if (!noteContent.trim()) return;
    const evt = await runJob('save_note', {
      title: noteTitle.trim() || 'خاتىرە',
      content: noteContent.trim(),
      document_id: studyDocId,
    });
    if (evt.state === 'DONE') {
      setNoteTitle('');
      setNoteContent('');
      await Promise.all([loadNotes(), onDataChanged()]);
    }
  }, [noteContent, noteTitle, studyDocId, runJob, loadNotes, onDataChanged]);

  const deleteNote = useCallback(
    async (noteId: number) => {
      await runJob('delete_note', { note_id: noteId });
      await Promise.all([loadNotes(), onDataChanged()]);
    },
    [runJob, loadNotes, onDataChanged],
  );

  const deleteStudySession = useCallback(
    async (sessionId: number) => {
      await runJob('delete_study_session', { session_id: sessionId });
      await Promise.all([loadStudySessions(), onDataChanged()]);
    },
    [runJob, loadStudySessions, onDataChanged],
  );

  const openNoteInViewer = useCallback((note: NoteItem) => {
    setQuizItems([]);
    setFlashcards([]);
    setKeyPoints([]);
    setStudyOutput(note.content);
  }, []);

  const openSessionInViewer = useCallback((session: StudySessionItem) => {
    setStudySources(session.source_references ?? []);
    setStudyQualityReport(session.quality_report ?? null);
    setStudyOutput(session.output_text);
    setQuizItems(session.quiz_items ?? []);
    setQuizAnswers({});
    setFlashcards(session.flashcards ?? []);
    setKeyPoints(session.key_points ?? []);
  }, []);

  const exportStudyOutput = useCallback(() => {
    if (!studyOutput.trim()) return;
    const formatted = exportService.formatTextDocument('ئۆگىنىش نەتىجىسى', studyOutput, 'md');
    exportService.downloadFile('study_output.md', formatted, 'text/markdown;charset=utf-8');
  }, [studyOutput]);

  const resetLocalState = useCallback(() => {
    setStudyDocId(null);
    setStudyCustomText('');
    setStudyOutput('');
    setQuizItems([]);
    setQuizAnswers({});
    setFlashcards([]);
    setKeyPoints([]);
    setStudySources([]);
    setStudyQualityReport(null);
    setNotes([]);
    setStudySessions([]);
  }, []);

  return {
    studyDocId,
    studyCustomText,
    studyTargetLang,
    studyOutput,
    quizItems,
    quizAnswers,
    flashcards,
    keyPoints,
    studySources,
    studyQualityReport,
    notes,
    studySessions,
    noteTitle,
    noteContent,
    setStudyDocId,
    setStudyCustomText,
    setStudyTargetLang,
    setNoteTitle,
    setNoteContent,
    loadNotes,
    loadStudySessions,
    runStudyTask,
    runOneClickStudyPack,
    selectQuizAnswer,
    resetQuizAnswers,
    saveNote,
    deleteNote,
    deleteStudySession,
    openNoteInViewer,
    openSessionInViewer,
    exportStudyOutput,
    resetLocalState,
  };
}
