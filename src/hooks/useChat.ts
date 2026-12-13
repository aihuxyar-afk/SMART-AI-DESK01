/**
 * SMART AI DESK — Multi-Conversation Chat Hook
 * Delegates all chat persistence and AI orchestration to TaskOrchestrator.
 */

import { useCallback, useEffect, useState } from 'react';
import { exportService } from '../core/services/exportService';
import type { ConversationItem, JobEvent, MessageItem } from '../types/smartDesk';

type RunJobFn = (
  taskType: string,
  payload?: Record<string, unknown>,
  loadingLabel?: string,
  langOverride?: string,
) => Promise<JobEvent>;

export function useChat(params: {
  runJob: RunJobFn;
  onDataChanged: () => Promise<void>;
}) {
  const { runJob, onDataChanged } = params;

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');

  const loadConversations = useCallback(async () => {
    const evt = await runJob('list_conversations');
    if (evt.state === 'DONE' && evt.data) {
      const convs = (evt.data.conversations as ConversationItem[]) ?? [];
      setConversations(convs);
      setSelectedConvId((prev) => {
        if (prev !== null && convs.some((c) => c.id === prev)) return prev;
        return convs.length > 0 ? convs[0].id : null;
      });
    }
  }, [runJob]);

  const loadMessages = useCallback(
    async (convId: number) => {
      const evt = await runJob('get_messages', { conversation_id: convId });
      if (evt.state === 'DONE' && evt.data) {
        setMessages((evt.data.messages as MessageItem[]) ?? []);
      }
    },
    [runJob],
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (selectedConvId !== null) {
      void loadMessages(selectedConvId);
    } else {
      setMessages([]);
    }
  }, [selectedConvId, loadMessages]);

  const createConversation = useCallback(
    async (title = 'يېڭى سۆھبەت') => {
      const evt = await runJob('create_conversation', { title });
      if (evt.state === 'DONE' && evt.data) {
        const newId = Number(evt.data.conversation_id);
        setSelectedConvId(newId);
        await loadConversations();
        await onDataChanged();
      }
    },
    [runJob, loadConversations, onDataChanged],
  );

  const deleteConversation = useCallback(
    async (convId: number) => {
      await runJob('delete_conversation', { conversation_id: convId });
      if (selectedConvId === convId) {
        setSelectedConvId(null);
      }
      await loadConversations();
      await onDataChanged();
    },
    [runJob, selectedConvId, loadConversations, onDataChanged],
  );

  const sendMessage = useCallback(
    async (overrideMsg?: string) => {
      const msg = (overrideMsg ?? chatInput).trim();
      if (!msg) return;
      setChatInput('');
      const evt = await runJob(
        'chat',
        { conversation_id: selectedConvId, message: msg },
        'سۈنئىي ئەقىل جاۋاب يازماقتا...',
      );
      if (evt.state === 'DONE' && evt.data) {
        const cid = Number(evt.data.conversation_id);
        setSelectedConvId(cid);
        await loadConversations();
        await loadMessages(cid);
        await onDataChanged();
      } else {
        setChatInput(msg);
      }
    },
    [chatInput, selectedConvId, runJob, loadConversations, loadMessages, onDataChanged],
  );

  const exportCurrentConversation = useCallback(() => {
    if (messages.length === 0) return;
    const activeConv = conversations.find((c) => c.id === selectedConvId);
    const md = exportService.formatConversationMarkdown(messages, activeConv?.title);
    exportService.downloadFile('chat_history.md', md, 'text/markdown;charset=utf-8');
  }, [messages, conversations, selectedConvId]);

  const resetLocalState = useCallback(() => {
    setConversations([]);
    setSelectedConvId(null);
    setMessages([]);
    setChatInput('');
  }, []);

  return {
    conversations,
    selectedConvId,
    messages,
    chatInput,
    setSelectedConvId,
    setChatInput,
    loadConversations,
    createConversation,
    deleteConversation,
    sendMessage,
    exportCurrentConversation,
    resetLocalState,
  };
}
