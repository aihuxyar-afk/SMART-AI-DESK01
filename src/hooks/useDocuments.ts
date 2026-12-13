/**
 * SMART AI DESK — Documents, Offline Chunk Search & Grounded Q&A Hook
 * Supports exact chunk-level Interactive Citation Jump (same-doc & cross-doc)
 * and strictly delegates business logic to TaskOrchestrator & ExportService.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { exportService } from '../core/services/exportService';
import type {
  ChunkItem,
  DocumentItem,
  GroundedAnswer,
  JobEvent,
  SourceReference,
} from '../types/smartDesk';

export interface UploadNotice {
  docId: number;
  title: string;
  pages: number;
  chunks: number;
  duplicate: boolean;
}

type RunJobFn = (
  taskType: string,
  payload?: Record<string, unknown>,
  loadingLabel?: string,
  langOverride?: string,
) => Promise<JobEvent>;

function findMatchingChunkIndex(
  list: ReadonlyArray<ChunkItem>,
  target: { chunk_id?: number; page_start: number; page_end: number },
): number {
  if (typeof target.chunk_id === 'number') {
    const byId = list.findIndex((c) => c.id === target.chunk_id);
    if (byId >= 0) return byId;
  }
  const exactPage = list.findIndex(
    (c) => c.page_start === target.page_start && c.page_end === target.page_end,
  );
  if (exactPage >= 0) return exactPage;
  return list.findIndex(
    (c) => target.page_start >= c.page_start && target.page_start <= c.page_end,
  );
}

export function useDocuments(params: {
  runJob: RunJobFn;
  onDataChanged: () => Promise<void>;
}) {
  const { runJob, onDataChanged } = params;

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [docSearch, setDocSearch] = useState('');
  const [uploadNotice, setUploadNotice] = useState<UploadNotice | null>(null);

  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);
  const [allDocChunks, setAllDocChunks] = useState<ChunkItem[]>([]);
  const [docChunks, setDocChunks] = useState<ChunkItem[]>([]);
  const [activeChunkIndex, setActiveChunkIndex] = useState<number>(0);
  const [highlightedChunkId, setHighlightedChunkId] = useState<number | null>(null);
  const [mobileReaderOpen, setMobileReaderOpen] = useState(false);
  const [localChunkQuery, setLocalChunkQuery] = useState('');
  const [docQuestion, setDocQuestion] = useState('');
  const [groundedResult, setGroundedResult] = useState<GroundedAnswer | null>(null);

  const pendingCitationRef = useRef<SourceReference | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerHighlight = useCallback((chunkId: number | null) => {
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    setHighlightedChunkId(chunkId);
    if (chunkId !== null) {
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedChunkId(null);
        highlightTimerRef.current = null;
      }, 4500);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const loadDocuments = useCallback(
    async (query = '') => {
      const evt = await runJob('list_docs', { query });
      if (evt.state === 'DONE' && evt.data) {
        const docs = (evt.data.documents as DocumentItem[]) ?? [];
        setDocuments(docs);
        setSelectedDocId((prev) => {
          if (prev !== null && docs.some((d) => d.id === prev)) return prev;
          return docs.length > 0 ? docs[0].id : null;
        });
      }
    },
    [runJob],
  );

  const loadDocDetail = useCallback(
    async (docId: number) => {
      const evt = await runJob('get_doc_detail', { document_id: docId });
      if (evt.state === 'DONE' && evt.data) {
        const chunks = (evt.data.chunks as ChunkItem[]) ?? [];
        setAllDocChunks(chunks);
        setDocChunks(chunks);

        const pending = pendingCitationRef.current;
        if (pending && (!pending.document_id || pending.document_id === docId)) {
          const idx = findMatchingChunkIndex(chunks, pending);
          pendingCitationRef.current = null;
          if (idx >= 0) {
            setActiveChunkIndex(idx);
            triggerHighlight(chunks[idx].id);
            return;
          }
        }
        setActiveChunkIndex(0);
      }
    },
    [runJob, triggerHighlight],
  );

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    if (selectedDocId !== null) {
      setLocalChunkQuery('');
      setGroundedResult(null);
      void loadDocDetail(selectedDocId);
    } else {
      setAllDocChunks([]);
      setDocChunks([]);
      setActiveChunkIndex(0);
      setHighlightedChunkId(null);
      setGroundedResult(null);
    }
  }, [selectedDocId, loadDocDetail]);

  const searchDocuments = useCallback(
    async (query: string) => {
      setDocSearch(query);
      await loadDocuments(query);
    },
    [loadDocuments],
  );

  const importSample = useCallback(async (): Promise<number | null> => {
    const evt = await runJob('import_sample', {}, 'ئۈلگە ھۆججەت بۆلەكلىنىۋاتىدۇ...');
    if (evt.state === 'DONE' && evt.data) {
      const docId = Number(evt.data.document_id);
      setSelectedDocId(docId);
      setUploadNotice({
        docId,
        title: String(evt.data.title ?? 'ئۈلگە ھۆججەت'),
        pages: Number(evt.data.page_count ?? 0),
        chunks: Number(evt.data.chunk_count ?? 0),
        duplicate: Boolean(evt.data.duplicate),
      });
      await loadDocuments(docSearch);
      await onDataChanged();
      return docId;
    }
    return null;
  }, [runJob, loadDocuments, docSearch, onDataChanged]);

  const uploadFiles = useCallback(
    async (fileList: FileList | File[] | null): Promise<number | null> => {
      if (!fileList || fileList.length === 0) return null;
      const files = Array.from(fileList);
      let lastDocId: number | null = null;

      for (const file of files) {
        const evt = await runJob(
          'import_doc',
          { file, filename: file.name },
          `«${file.name}» تورسىز ئوقۇلۇپ بۆلەكلىنىۋاتىدۇ...`,
        );
        if (evt.state === 'DONE' && evt.data) {
          const docId = Number(evt.data.document_id);
          lastDocId = docId;
          setSelectedDocId(docId);
          setUploadNotice({
            docId,
            title: String(evt.data.title ?? file.name),
            pages: Number(evt.data.page_count ?? 0),
            chunks: Number(evt.data.chunk_count ?? 0),
            duplicate: Boolean(evt.data.duplicate),
          });
        }
      }

      await loadDocuments(docSearch);
      await onDataChanged();
      return lastDocId;
    },
    [runJob, loadDocuments, docSearch, onDataChanged],
  );

  const deleteDocument = useCallback(
    async (docId: number) => {
      const evt = await runJob('delete_doc', { document_id: docId });
      if (evt.state === 'DONE') {
        if (selectedDocId === docId) {
          setSelectedDocId(null);
        }
        await loadDocuments(docSearch);
        await onDataChanged();
      }
    },
    [runJob, selectedDocId, loadDocuments, docSearch, onDataChanged],
  );

  const searchChunksLocally = useCallback(
    async (query: string) => {
      setLocalChunkQuery(query);
      if (selectedDocId === null) return;
      if (!query.trim()) {
        await loadDocDetail(selectedDocId);
        return;
      }
      const evt = await runJob('search_local', {
        document_id: selectedDocId,
        query,
        top_k: 10,
      });
      if (evt.state === 'DONE' && evt.data) {
        setDocChunks((evt.data.matches as ChunkItem[]) ?? []);
        setActiveChunkIndex(0);
      }
    },
    [selectedDocId, loadDocDetail, runJob],
  );

  const askDocument = useCallback(
    async (questionOverride?: string, docIdOverride?: number) => {
      const q = (questionOverride ?? docQuestion).trim();
      const targetDocId = docIdOverride ?? selectedDocId;
      if (targetDocId === null || !q) return;
      if (questionOverride !== undefined) {
        setDocQuestion(q);
      }
      if (docIdOverride !== undefined && docIdOverride !== selectedDocId) {
        setSelectedDocId(docIdOverride);
      }
      const evt = await runJob(
        'ask_doc',
        { document_id: targetDocId, question: q },
        'مەنبە بەت نومۇرىغا باغلاپ جاۋاب تەييارلىنىۋاتىدۇ...',
      );
      if (evt.state === 'DONE' && evt.data) {
        setGroundedResult(evt.data.grounded_answer as GroundedAnswer);
        await onDataChanged();
      }
    },
    [docQuestion, selectedDocId, runJob, onDataChanged],
  );

  /**
   * Interactive Citation Jump:
   * Accepts an exact SourceReference (`document_id`, `chunk_id`, `page_start`, `page_end`)
   * or legacy `(pageStart, pageEnd)`. Switches document if needed, highlights the exact chunk,
   * and opens the Mobile Reader Bottom Sheet.
   */
  const jumpToCitation = useCallback(
    (target: SourceReference | number, pageEnd?: number) => {
      const normalized: SourceReference =
        typeof target === 'number'
          ? {
              doc_title: '',
              page_start: target,
              page_end: pageEnd ?? target,
            }
          : target;

      setMobileReaderOpen(true);

      if (
        typeof normalized.document_id === 'number' &&
        normalized.document_id !== selectedDocId
      ) {
        pendingCitationRef.current = normalized;
        setSelectedDocId(normalized.document_id);
        return;
      }

      const inCurrent = findMatchingChunkIndex(docChunks, normalized);
      if (inCurrent >= 0) {
        setActiveChunkIndex(inCurrent);
        triggerHighlight(docChunks[inCurrent].id);
        return;
      }

      const inAll = findMatchingChunkIndex(allDocChunks, normalized);
      if (inAll >= 0) {
        setLocalChunkQuery('');
        setDocChunks(allDocChunks);
        setActiveChunkIndex(inAll);
        triggerHighlight(allDocChunks[inAll].id);
      }
    },
    [selectedDocId, docChunks, allDocChunks, triggerHighlight],
  );

  const saveGroundedAnswerAsNote = useCallback(async () => {
    if (!groundedResult) return;
    await runJob('save_note', {
      document_id: selectedDocId,
      title: `مەنبەلىك جاۋاب: ${docQuestion.slice(0, 32) || 'ھۆججەت'}`,
      content: groundedResult.answer_text,
    });
    await onDataChanged();
  }, [groundedResult, selectedDocId, docQuestion, runJob, onDataChanged]);

  const exportGroundedAnswer = useCallback(() => {
    if (!groundedResult) return;
    const formatted = exportService.formatTextDocument(
      docQuestion || 'مەنبەلىك جاۋاب',
      groundedResult.answer_text,
      'md',
    );
    exportService.downloadFile('grounded_answer.md', formatted, 'text/markdown;charset=utf-8');
  }, [groundedResult, docQuestion]);

  const resetLocalState = useCallback(() => {
    setDocuments([]);
    setSelectedDocId(null);
    setAllDocChunks([]);
    setDocChunks([]);
    setActiveChunkIndex(0);
    setHighlightedChunkId(null);
    setMobileReaderOpen(false);
    setGroundedResult(null);
    setUploadNotice(null);
  }, []);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId],
  );
  const activeChunk = docChunks[activeChunkIndex] ?? null;

  return {
    documents,
    docSearch,
    uploadNotice,
    selectedDocId,
    activeDoc,
    docChunks,
    activeChunk,
    activeChunkIndex,
    highlightedChunkId,
    mobileReaderOpen,
    localChunkQuery,
    docQuestion,
    groundedResult,
    setSelectedDocId,
    setActiveChunkIndex,
    setMobileReaderOpen,
    setDocQuestion,
    setUploadNotice,
    loadDocuments,
    searchDocuments,
    importSample,
    uploadFiles,
    deleteDocument,
    searchChunksLocally,
    askDocument,
    jumpToCitation,
    saveGroundedAnswerAsNote,
    exportGroundedAnswer,
    resetLocalState,
  };
}
