/**
 * SMART AI DESK (V2.5) — Application Coordinator Hook
 * Composes domain hooks (settings, documents, chat, study, pro features) and synchronizes
 * cross-domain workflows (upload-and-open, citation jump, quick ask, backup restore,
 * command palette navigation, SRS daily review, glossary, mind map, cross-doc compare, full wipe).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { demoPackService } from '../core/services/demoPackService';
import { logger } from '../core/services/logger';
import type { SourceReference } from '../types/smartDesk';
import { useChat } from './useChat';
import { useDocuments } from './useDocuments';
import { useProFeatures } from './useProFeatures';
import { useSettings, type PageKey } from './useSettings';
import { useStudy, type StudyTaskKind } from './useStudy';

export type StudyStudioTab = 'summary' | 'quiz' | 'flashcards' | 'key_points' | 'mindmap' | 'srs';
export type LibraryViewMode = 'documents' | 'compare';
export type SettingsViewTab = 'general' | 'glossary';

export function reportUiError(error: Error, componentStack: string): void {
  logger.error('ui', `Unhandled UI render error: ${error.message}`, {
    meta: { componentStack },
  });
}

export function useSmartDeskApp() {
  const [activePage, setActivePage] = useState<PageKey>('home');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [studyTab, setStudyTab] = useState<StudyStudioTab>('summary');
  const [libraryMode, setLibraryMode] = useState<LibraryViewMode>('documents');
  const [settingsTab, setSettingsTab] = useState<SettingsViewTab>('general');

  const settings = useSettings();

  const onDataChanged = useCallback(async () => {
    await settings.loadDashboard();
  }, [settings.loadDashboard]);

  const docs = useDocuments({
    runJob: settings.runJob,
    onDataChanged,
  });

  const chat = useChat({
    runJob: settings.runJob,
    onDataChanged,
  });

  const pro = useProFeatures({
    runJob: settings.runJob,
    defaultLang: settings.defaultLang,
    onDataChanged,
  });

  const onStudyDataChanged = useCallback(async () => {
    await Promise.all([settings.loadDashboard(), pro.loadSrs()]);
  }, [settings.loadDashboard, pro.loadSrs]);

  const study = useStudy({
    runJob: settings.runJob,
    defaultLang: settings.defaultLang,
    onDataChanged: onStudyDataChanged,
  });

  // First-launch 100% offline Uyghur Demo Pack seeder & Mind Map hydration
  const demoBootstrappedRef = useRef(false);
  useEffect(() => {
    if (demoBootstrappedRef.current) return;
    demoBootstrappedRef.current = true;

    void demoPackService
      .seedIfFirstLaunch()
      .then(async (res) => {
        if (res.mindMap) {
          pro.setMindMapResult(res.mindMap);
        }
        if (res.seeded) {
          await Promise.all([
            docs.loadDocuments(''),
            pro.loadGlossary(''),
            pro.loadSrs(),
            settings.loadDashboard(),
          ]);
        }
      })
      .catch(() => {
        // Non-fatal: workspace still functions normally even if demo seed fails
      });
  }, [docs.loadDocuments, pro.loadGlossary, pro.loadSrs, pro.setMindMapResult, settings.loadDashboard]);

  // Keep study target document synced when documents load and none is selected yet
  useEffect(() => {
    if (study.studyDocId === null && docs.documents.length > 0) {
      study.setStudyDocId(docs.documents[0].id);
    } else if (
      study.studyDocId !== null &&
      docs.documents.length > 0 &&
      !docs.documents.some((d) => d.id === study.studyDocId)
    ) {
      study.setStudyDocId(docs.documents[0].id);
    } else if (docs.documents.length === 0 && study.studyDocId !== null) {
      study.setStudyDocId(null);
    }
  }, [docs.documents, study.studyDocId, study.setStudyDocId]);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUploadAndOpen = useCallback(
    async (files: FileList | null) => {
      const docId = await docs.uploadFiles(files);
      if (docId !== null) {
        study.setStudyDocId(docId);
        setActivePage('document');
      }
    },
    [docs.uploadFiles, study.setStudyDocId],
  );

  const handleImportSampleAndOpen = useCallback(async () => {
    const docId = await docs.importSample();
    if (docId !== null) {
      study.setStudyDocId(docId);
      setActivePage('document');
    }
  }, [docs.importSample, study.setStudyDocId]);

  const handleOpenAnalyzer = useCallback(
    (docId: number) => {
      docs.setSelectedDocId(docId);
      study.setStudyDocId(docId);
      setActivePage('document');
    },
    [docs.setSelectedDocId, study.setStudyDocId],
  );

  const handleOpenStudyForDoc = useCallback(
    (docId?: number | null, autoTask?: StudyTaskKind | 'pack' | 'mindmap' | 'srs') => {
      const targetId = docId ?? docs.selectedDocId ?? docs.documents[0]?.id ?? null;
      if (targetId !== null) {
        study.setStudyDocId(targetId);
      }
      setActivePage('study');
      if (autoTask === 'srs') {
        setStudyTab('srs');
        void pro.loadSrs();
      } else if (autoTask === 'mindmap') {
        setStudyTab('mindmap');
        if (targetId !== null) {
          void pro.runGenerateMindMap({ docId: targetId });
        }
      } else if (autoTask === 'pack') {
        setStudyTab('summary');
        void study.runOneClickStudyPack(targetId);
      } else if (autoTask) {
        if (autoTask === 'quiz') setStudyTab('quiz');
        else if (autoTask === 'flashcards') setStudyTab('flashcards');
        else if (autoTask === 'key_points') setStudyTab('key_points');
        else setStudyTab('summary');
        void study.runStudyTask(autoTask, targetId);
      }
    },
    [
      docs.selectedDocId,
      docs.documents,
      study.setStudyDocId,
      study.runOneClickStudyPack,
      study.runStudyTask,
      pro.loadSrs,
      pro.runGenerateMindMap,
    ],
  );

  const handleOpenDailyReview = useCallback(() => {
    setStudyTab('srs');
    setActivePage('study');
    void pro.loadSrs();
  }, [pro.loadSrs]);

  const handleOpenGlossary = useCallback(() => {
    setSettingsTab('glossary');
    setActivePage('settings');
    void pro.loadGlossary('');
  }, [pro.loadGlossary]);

  const handleOpenCompareDocs = useCallback(() => {
    setLibraryMode('compare');
    setActivePage('library');
  }, []);

  const handleStartNewChat = useCallback(async () => {
    setActivePage('chat');
    await chat.createConversation();
  }, [chat.createConversation]);

  /**
   * Automatically enroll missed quiz questions into Local Spaced Repetition (SRS).
   */
  const handleSelectQuizAnswer = useCallback(
    (qIdx: number, letter: string) => {
      const alreadyAnswered = Boolean(study.quizAnswers[qIdx]);
      study.selectQuizAnswer(qIdx, letter);
      if (alreadyAnswered) return;

      const item = study.quizItems[qIdx];
      if (!item) return;
      const isCorrect = item.answer.trim().toUpperCase().startsWith(letter.trim().toUpperCase());
      if (!isCorrect) {
        const correctOptionText =
          item.options.find((opt) =>
            opt.trim().toUpperCase().startsWith(item.answer.trim().toUpperCase()),
          ) ?? item.answer;
        void pro.recordQuizMiss({
          question: item.question,
          answer: correctOptionText,
          explanation: item.explanation,
          documentId: study.studyDocId,
        });
      }
    },
    [study.quizAnswers, study.selectQuizAnswer, study.quizItems, study.studyDocId, pro.recordQuizMiss],
  );

  /**
   * Cross-page Interactive Citation Jump:
   * Clicking any `[مەنبە X]` badge from Chat, Study Studio, Mind Map, Cross-Doc Matrix,
   * or Document Q&A navigates directly to Document Split-View and highlights the exact chunk.
   */
  const handleJumpToSource = useCallback(
    (ref: SourceReference) => {
      setActivePage('document');
      docs.jumpToCitation(ref);
    },
    [docs.jumpToCitation],
  );

  /**
   * Quick Ask from HomePage hero bar:
   * If the user has documents loaded, asks the active/latest document with citations;
   * otherwise opens AI Chat and sends immediately.
   */
  const handleQuickAsk = useCallback(
    async (question: string) => {
      const clean = question.trim();
      if (!clean) return;
      const targetDocId = docs.selectedDocId ?? docs.documents[0]?.id ?? null;
      if (targetDocId !== null) {
        setActivePage('document');
        await docs.askDocument(clean, targetDocId);
      } else {
        setActivePage('chat');
        await chat.sendMessage(clean);
      }
    },
    [docs.selectedDocId, docs.documents, docs.askDocument, chat.sendMessage],
  );

  const handleSaveGroundedAnswerNote = useCallback(async () => {
    await docs.saveGroundedAnswerAsNote();
    await study.loadNotes();
  }, [docs.saveGroundedAnswerAsNote, study.loadNotes]);

  const handleImportBackup = useCallback(
    async (file: File, allowSensitiveImport = false): Promise<boolean> => {
      const ok = await settings.importBackup(file, allowSensitiveImport);
      if (ok) {
        await Promise.all([
          docs.loadDocuments(''),
          chat.loadConversations(),
          study.loadNotes(),
          study.loadStudySessions(),
          pro.loadGlossary(''),
          pro.loadSrs(),
          settings.loadDashboard(),
        ]);
      }
      return ok;
    },
    [
      settings.importBackup,
      settings.loadDashboard,
      docs.loadDocuments,
      chat.loadConversations,
      study.loadNotes,
      study.loadStudySessions,
      pro.loadGlossary,
      pro.loadSrs,
    ],
  );

  const handleReloadDemoPack = useCallback(async (): Promise<boolean> => {
    const res = await demoPackService.reloadDemoPack();
    if (res.mindMap) {
      pro.setMindMapResult(res.mindMap);
    }
    await Promise.all([
      docs.loadDocuments(''),
      pro.loadGlossary(''),
      pro.loadSrs(),
      settings.loadDashboard(),
    ]);
    return res.seeded;
  }, [docs.loadDocuments, pro.loadGlossary, pro.loadSrs, pro.setMindMapResult, settings.loadDashboard]);

  const handleClearDemoPack = useCallback(async (): Promise<boolean> => {
    const res = await demoPackService.clearDemoPack();
    pro.setMindMapResult(null);
    await Promise.all([
      docs.loadDocuments(''),
      pro.loadGlossary(''),
      pro.loadSrs(),
      settings.loadDashboard(),
    ]);
    return res.removedDocument || res.removedCards > 0 || res.removedGlossary > 0;
  }, [docs.loadDocuments, pro.loadGlossary, pro.loadSrs, pro.setMindMapResult, settings.loadDashboard]);

  const handleWipeAll = useCallback(async () => {
    const ok = await settings.wipeAllData();
    if (ok) {
      docs.resetLocalState();
      chat.resetLocalState();
      study.resetLocalState();
      pro.resetLocalState();
    }
  }, [
    settings.wipeAllData,
    docs.resetLocalState,
    chat.resetLocalState,
    study.resetLocalState,
    pro.resetLocalState,
  ]);

  return {
    activePage,
    setActivePage,
    commandPaletteOpen,
    setCommandPaletteOpen,
    studyTab,
    setStudyTab,
    libraryMode,
    setLibraryMode,
    settingsTab,
    setSettingsTab,
    settings,
    docs,
    chat,
    study,
    pro,
    handleUploadAndOpen,
    handleImportSampleAndOpen,
    handleOpenAnalyzer,
    handleOpenStudyForDoc,
    handleOpenDailyReview,
    handleOpenGlossary,
    handleOpenCompareDocs,
    handleStartNewChat,
    handleSelectQuizAnswer,
    handleJumpToSource,
    handleQuickAsk,
    handleSaveGroundedAnswerNote,
    handleImportBackup,
    handleReloadDemoPack,
    handleClearDemoPack,
    handleWipeAll,
  };
}

export type SmartDeskAppState = ReturnType<typeof useSmartDeskApp>;
