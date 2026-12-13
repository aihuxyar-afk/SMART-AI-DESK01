import { useEffect, useRef, useState } from 'react';
import {
  Download,
  History,
  MessageSquarePlus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ConversationItem,
  MessageItem,
  SourceReference,
} from '../../types/smartDesk';
import { CitationBadge, InlineCitedText } from '../components/CitationBadge';
import { GlassCard } from '../components/GlassCard';

export interface ChatPageProps {
  conversations: ConversationItem[];
  selectedConvId: number | null;
  messages: MessageItem[];
  chatInput: string;
  busy: boolean;
  onSelectConversation: (id: number) => void;
  onCreateConversation: () => Promise<void>;
  onDeleteConversation: (id: number) => Promise<void>;
  onChangeInput: (val: string) => void;
  onSendMessage: () => Promise<void>;
  onExportMarkdown: () => void;
  onJumpToReference: (ref: SourceReference) => void;
}

function parseMessageSources(raw: string | null | undefined): SourceReference[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SourceReference[]) : [];
  } catch {
    return [];
  }
}

interface ConversationListProps {
  conversations: ConversationItem[];
  selectedConvId: number | null;
  onSelect: (id: number) => void;
  onCreate: () => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

function ConversationList({
  conversations,
  selectedConvId,
  onSelect,
  onCreate,
  onDelete,
}: ConversationListProps) {
  return (
    <div className="flex h-full flex-col gap-3">
      <button
        type="button"
        onClick={() => void onCreate()}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1565a8] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
      >
        <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
        <span>يېڭى سۆھبەت</span>
      </button>

      <div className="flex-1 space-y-1.5 overflow-y-auto">
        {conversations.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            سۆھبەت تارىخى يوق.
          </p>
        ) : (
          conversations.map((conv) => {
            const active = conv.id === selectedConvId;
            return (
              <div
                key={conv.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                  active
                    ? 'border-[#1565a8]/40 bg-sky-50/85 text-[#0c4a6e] dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-200'
                    : 'border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  className="min-h-[36px] min-w-0 flex-1 truncate text-right text-xs font-semibold"
                >
                  {conv.title || `سۆھبەت #${conv.id}`}
                </button>
                <button
                  type="button"
                  onClick={() => void onDelete(conv.id)}
                  aria-label="ئۆچۈرۈش"
                  className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/**
 * Clean RTL AI Chat Workspace with Desktop sidebar + Mobile Bottom Sheet Drawer
 * and clickable `[مەنبە X]` citation jumps directly to Document Split-View.
 */
export function ChatPage({
  conversations,
  selectedConvId,
  messages,
  chatInput,
  busy,
  onSelectConversation,
  onCreateConversation,
  onDeleteConversation,
  onChangeInput,
  onSendMessage,
  onExportMarkdown,
  onJumpToReference,
}: ChatPageProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const activeConv = conversations.find((c) => c.id === selectedConvId) ?? null;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Desktop Conversations Sidebar */}
      <GlassCard padding="sm" className="hidden h-[72vh] lg:col-span-3 lg:block">
        <ConversationList
          conversations={conversations}
          selectedConvId={selectedConvId}
          onSelect={onSelectConversation}
          onCreate={onCreateConversation}
          onDelete={onDeleteConversation}
        />
      </GlassCard>

      {/* Primary Chat Thread */}
      <GlassCard padding="none" className="flex h-[74vh] flex-col overflow-hidden lg:col-span-9">
        {/* Compact Thread Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800/80">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="سۆھبەتلەر"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 lg:hidden"
            >
              <History className="h-4 w-4" />
            </button>
            <h1 className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {activeConv?.title ?? 'ئەقلىي سۆھبەت'}
            </h1>
          </div>

          <button
            type="button"
            onClick={onExportMarkdown}
            disabled={messages.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">چۈشۈرۈش</span>
          </button>
        </div>

        {/* Message Stream */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                سۆھبەتنى باشلاڭ
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                ئۇيغۇرچە سوئال سوراڭ ياكى تەكشۈرۈپ-ئەلالاشتۇرۇش قاتلىمىدىن پايدىلىنىڭ.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const sources = isUser ? [] : parseMessageSources(msg.source_json);
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm sm:max-w-[82%] ${
                      isUser
                        ? 'bg-[#1565a8] text-white dark:bg-sky-600'
                        : 'border border-slate-200/80 bg-slate-50/90 text-slate-900 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-100'
                    }`}
                  >
                    {isUser ? (
                      <p className="uyghur-prose leading-[1.85] whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <div className="space-y-3">
                        <InlineCitedText
                          text={msg.content}
                          references={sources}
                          onJumpToReference={onJumpToReference}
                          className="leading-[1.85]"
                        />
                        {sources.length > 0 && (
                          <CitationBadge
                            verified={true}
                            warning={null}
                            references={sources}
                            onJumpToReference={onJumpToReference}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSendMessage();
          }}
          className="flex items-center gap-2 border-t border-slate-200/80 bg-white/80 p-3 dark:border-slate-800/80 dark:bg-slate-900/80"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => onChangeInput(e.target.value)}
            placeholder="ئۇچۇر يېزىڭ..."
            className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={busy || !chatInput.trim()}
            aria-label="ئەۋەتىش"
            className="inline-flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </GlassCard>

      {/* Mobile Bottom Sheet Drawer for Conversations */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="سۆھبەت تىزىملىكى"
          className="fixed inset-0 z-50 flex items-end bg-slate-950/55 backdrop-blur-xs lg:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex max-h-[75vh] w-full flex-col rounded-t-3xl border-t border-slate-200 bg-white p-4 pb-safe shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">سۆھبەتلەر</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="تاقاش"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ConversationList
              conversations={conversations}
              selectedConvId={selectedConvId}
              onSelect={(id) => {
                onSelectConversation(id);
                setDrawerOpen(false);
              }}
              onCreate={async () => {
                await onCreateConversation();
                setDrawerOpen(false);
              }}
              onDelete={onDeleteConversation}
            />
          </div>
        </div>
      )}
    </div>
  );
}
