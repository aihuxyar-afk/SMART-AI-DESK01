import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Globe,
  HardDrive,
  HelpCircle,
  Loader2,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wifi,
} from 'lucide-react';
import type { SettingsViewTab } from '../../hooks/useSmartDeskApp';
import type {
  ConnectionTestResult,
  CustomFontInfo,
  GlossaryTermItem,
  NewGlossaryTermInput,
  SupportedLanguage,
  TelemetryMetricsSummary,
} from '../../types/smartDesk';
import { GlassCard } from '../components/GlassCard';
import { GlossaryManagerPanel } from '../components/GlossaryManagerPanel';
import { ThemeToggle } from '../components/ThemeToggle';

export interface SettingsPageProps {
  activeTab: SettingsViewTab;
  darkMode: boolean;
  defaultLang: SupportedLanguage;
  geminiModel: string;
  metrics: TelemetryMetricsSummary;
  glossaryTerms: GlossaryTermItem[];
  glossaryQuery: string;
  customFont: CustomFontInfo | null;
  fontError: string | null;
  connectionTest: ConnectionTestResult | null;
  testingConnection: boolean;
  onChangeTab: (tab: SettingsViewTab) => void;
  onToggleTheme: () => Promise<void>;
  onChangeDefaultLang: (lang: SupportedLanguage) => Promise<void>;
  onSaveGeminiModel: (model: string) => Promise<void>;
  onTestConnection: () => Promise<ConnectionTestResult>;
  onUploadCustomFont: (file: File) => Promise<boolean>;
  onResetCustomFont: () => Promise<void>;
  onReloadDemoPack: () => Promise<boolean>;
  onClearDemoPack: () => Promise<boolean>;
  onExportBackup: (includeSensitiveKeys?: boolean) => Promise<void>;
  onImportBackup: (file: File, allowSensitiveImport?: boolean) => Promise<boolean>;
  onWipeAll: () => Promise<void>;
  onSearchGlossary: (q: string) => Promise<void>;
  onSaveGlossaryTerm: (input: NewGlossaryTermInput) => Promise<boolean>;
  onDeleteGlossaryTerm: (termId: number) => Promise<void>;
  onExportGlossaryJson: () => Promise<void>;
  onImportGlossaryJson: (file: File) => Promise<{ imported: number; updated: number } | null>;
}

const LANGUAGES: SupportedLanguage[] = ['ئۇيغۇرچە', 'ئەرەبچە', 'ئىنگلىزچە'];
const MODELS = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3-flash-preview'];

/**
 * Clean Settings Workspace with:
 * - Appearance, Language, AI Model, Live Connection Tester & Collapsible 3-Step Uyghur API Key Guide
 * - Offline Local Uyghur Font Upload (`.woff2` / `.ttf` persisted in IndexedDB + FontFace API)
 * - Starter Uyghur Demo Pack Controls (Reload / Clear)
 * - Cross-Device `.smartdesk.json` Backup
 * - Uyghur Glossary Guard Manager tab & Progressive Disclosure diagnostics
 */
export function SettingsPage({
  activeTab,
  darkMode,
  defaultLang,
  geminiModel,
  metrics,
  glossaryTerms,
  glossaryQuery,
  customFont,
  fontError,
  connectionTest,
  testingConnection,
  onChangeTab,
  onToggleTheme,
  onChangeDefaultLang,
  onSaveGeminiModel,
  onTestConnection,
  onUploadCustomFont,
  onResetCustomFont,
  onReloadDemoPack,
  onClearDemoPack,
  onExportBackup,
  onImportBackup,
  onWipeAll,
  onSearchGlossary,
  onSaveGlossaryTerm,
  onDeleteGlossaryTerm,
  onExportGlossaryJson,
  onImportGlossaryJson,
}: SettingsPageProps) {
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const [modelDraft, setModelDraft] = useState(geminiModel);
  const [modelSaved, setModelSaved] = useState(false);
  const [includeSensitiveKeys, setIncludeSensitiveKeys] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [fontNotice, setFontNotice] = useState<string | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);

  useEffect(() => {
    setModelDraft(geminiModel);
  }, [geminiModel]);

  const handleSaveModel = async (): Promise<void> => {
    await onSaveGeminiModel(modelDraft);
    setModelSaved(true);
    setTimeout(() => setModelSaved(false), 2000);
  };

  const handleUploadFont = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setFontNotice(null);
    const ok = await onUploadCustomFont(file);
    if (ok) {
      setFontNotice(`«${file.name}» خەت نۇسخىسى ساقلىنىپ دەرھال قوللىنىلدى.`);
    }
  };

  const handleResetFont = async (): Promise<void> => {
    await onResetCustomFont();
    setFontNotice('سۈكۈتتىكى يەرلىك ئۇيغۇرچە خەت نۇسخىسى ئەسلىگە قايتۇرۇلدى.');
  };

  const handleReloadDemo = async (): Promise<void> => {
    setDemoBusy(true);
    setDemoNotice(null);
    try {
      const ok = await onReloadDemoPack();
      if (ok) {
        setDemoNotice('ئۈلگە ماقالە، ئەقلىي خەرىتە، 3 تەكرارلاش كارتىسى ۋە 3 لوغەت قايتا قاچىلاندى.');
      }
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async (): Promise<void> => {
    setDemoBusy(true);
    setDemoNotice(null);
    try {
      const removed = await onClearDemoPack();
      setDemoNotice(
        removed
          ? 'ئۈلگە ماتېرىياللار مۇۋەپپەقىيەتلىك ئۆچۈرۈلدى.'
          : 'ئۆچۈرىدىغان ئۈلگە ماتېرىيال تېپىلمىدى.',
      );
    } finally {
      setDemoBusy(false);
    }
  };

  const handleExport = async (): Promise<void> => {
    await onExportBackup(includeSensitiveKeys);
    setBackupNotice('زاپاس ھۆججىتى (.smartdesk.json) مۇۋەپپەقىيەتلىك چۈشۈرۈلدى.');
  };

  const handleImportFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const ok = await onImportBackup(file, includeSensitiveKeys);
    if (ok) {
      setBackupNotice('بارلىق ھۆججەت، سۆھبەت ۋە ئۆگىنىش ماتېرىياللىرى ئەسلىگە كەلتۈرۈلدى.');
    }
  };

  const formattedFontSizeKb =
    customFont && customFont.sizeBytes > 0 ? Math.max(1, Math.round(customFont.sizeBytes / 1024)) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">تەڭشەكلەر</h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            كۆرۈنۈش، تىل، ئەقلىي ئۇلىنىش، يەرلىك ئۇيغۇرچە خەت نۇسخىسى، لوغەت ۋە زاپاسلاشنى باشقۇرۇڭ.
          </p>
        </div>

        <div role="tablist" aria-label="تەڭشەك بۆلۈملىرى" className="grid grid-cols-2 gap-2 sm:inline-grid">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            onClick={() => onChangeTab('general')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'general'
                ? 'border-[#1565a8] bg-[#1565a8] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>ئاساسىي تەڭشەك</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'glossary'}
            onClick={() => onChangeTab('glossary')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'glossary'
                ? 'border-[#1565a8] bg-[#1565a8] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <BookMarked className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>ئۇيغۇرچە لوغەت ({glossaryTerms.length})</span>
          </button>
        </div>
      </div>

      {activeTab === 'glossary' ? (
        <GlossaryManagerPanel
          terms={glossaryTerms}
          query={glossaryQuery}
          onSearch={onSearchGlossary}
          onSaveTerm={onSaveGlossaryTerm}
          onDeleteTerm={onDeleteGlossaryTerm}
          onExportJson={onExportGlossaryJson}
          onImportJson={onImportGlossaryJson}
        />
      ) : (
        <>
          {/* 1. Appearance, Language, AI Model & Live Connection Tester */}
          <GlassCard padding="md" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">كۆرۈنۈش ئۇسلۇبى</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  يورۇق ياكى قاراڭغۇ كۆرۈنۈش ئارىسىدا ئالماشتۇرۇڭ.
                </p>
              </div>
              <ThemeToggle darkMode={darkMode} onToggle={() => void onToggleTheme()} />
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-slate-200/70 pt-4 dark:border-slate-800/70 md:grid-cols-2">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Globe className="h-3.5 w-3.5 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
                  <span>ئاساسىي جاۋاب تىلى</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {LANGUAGES.map((lang) => {
                    const active = defaultLang === lang;
                    return (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => void onChangeDefaultLang(lang)}
                        className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#1565a8] bg-sky-50 text-[#0c4a6e] dark:border-sky-500 dark:bg-sky-950/60 dark:text-sky-200'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {lang}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="gemini-model-select"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  ئەقلىي تەھلىل مودېلى
                </label>
                <div className="flex gap-2">
                  <select
                    id="gemini-model-select"
                    value={modelDraft}
                    onChange={(e) => setModelDraft(e.target.value)}
                    dir="ltr"
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
                  >
                    {MODELS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleSaveModel()}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                  >
                    {modelSaved ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                    <span>{modelSaved ? 'ساقلاندى' : 'ساقلاش'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Live Gemini Connection Test + Collapsible 3-Step Uyghur API Key Guide */}
            <div className="space-y-3 border-t border-slate-200/70 pt-4 dark:border-slate-800/70">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    سۈنئىي ئەقىل مۇلازىمىتى ئۇلىنىشى (Gemini API)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    ئاچقۇچ مۇلازىمېتىردا بىخەتەر ساقلىنىدۇ؛ تۆۋەندىكى كۇنۇپكا ئارقىلىق ئۇلىنىشنى نەق مەيداندا سىناڭ.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={testingConnection}
                  onClick={() => void onTestConnection()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] disabled:opacity-60 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  {testingConnection ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Wifi className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{testingConnection ? 'سىنىلىۋاتىدۇ...' : 'ئۇلىنىشنى سىناش'}</span>
                </button>
              </div>

              {connectionTest && (
                <div
                  role="status"
                  className={`flex flex-wrap items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    connectionTest.ok
                      ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-rose-200 bg-rose-50/80 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {connectionTest.ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    )}
                    <div className="space-y-0.5">
                      <p className="font-semibold">
                        {connectionTest.ok
                          ? 'ئۇلىنىش مۇۋەپپەقىيەتلىك!'
                          : connectionTest.errorUyghur || 'ئۇلىنىش مەغلۇپ بولدى.'}
                      </p>
                      <p className="text-[11px] opacity-80" dir="ltr">
                        {connectionTest.model}
                      </p>
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    className="rounded-lg bg-white/80 px-2 py-0.5 text-[11px] font-bold tabular-nums dark:bg-slate-900/70"
                  >
                    {connectionTest.latencyMs} ms
                  </span>
                </div>
              )}

              <details className="group rounded-xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <HelpCircle
                      className="h-3.5 w-3.5 text-[#1565a8] dark:text-sky-400"
                      aria-hidden="true"
                    />
                    <span>API ئاچقۇچىنى قەيەردىن ئالىمەن؟ (3 قەدەملىك يېتەكچى)</span>
                  </span>
                  <ChevronDown
                    className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>

                <ol className="mt-3 space-y-2 border-t border-slate-200/70 pt-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <li className="flex gap-2">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#1565a8]/10 text-[11px] font-bold text-[#1565a8] tabular-nums dark:bg-sky-500/20 dark:text-sky-300">
                      1
                    </span>
                    <span>
                      توركۆرگۈدە <span dir="ltr" className="font-mono font-semibold">aistudio.google.com</span> بېتىنى ئېچىپ Google ھېساباتىڭىز بىلەن كىرىڭ.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#1565a8]/10 text-[11px] font-bold text-[#1565a8] tabular-nums dark:bg-sky-500/20 dark:text-sky-300">
                      2
                    </span>
                    <span>
                      سول تىزىملىكتىن <span dir="ltr" className="font-semibold">Get API key → Create API key</span> نى بېسىپ ھەقسىز Gemini ئاچقۇچى ھاسىل قىلىپ كۆچۈرۈۋېلىڭ.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#1565a8]/10 text-[11px] font-bold text-[#1565a8] tabular-nums dark:bg-sky-500/20 dark:text-sky-300">
                      3
                    </span>
                    <span>
                      بۇ ئاچقۇچنى مۇھىت تەڭشىكى (<span dir="ltr" className="font-mono font-semibold">Settings → Secrets</span> ياكى يەرلىك <span dir="ltr" className="font-mono font-semibold">.env</span>) دا <span dir="ltr" className="font-mono font-semibold">GEMINI_API_KEY</span> قىلىپ ساقلاپ، يۇقىرىدىكى «ئۇلىنىشنى سىناش» كۇنۇپكىسىنى بېسىڭ.
                    </span>
                  </li>
                </ol>
              </details>
            </div>
          </GlassCard>

          {/* 2. Offline Local Uyghur Font Architecture (Zero CDNs) */}
          <GlassCard padding="md" className="space-y-4">
            <div className="flex items-start gap-3">
              <span
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#1565a8] dark:bg-slate-800 dark:text-sky-400"
                aria-hidden="true"
              >
                <Type className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  يەرلىك ئۇيغۇرچە خەت نۇسخىسى (100% تور سىرتىدا)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Android (.apk) ۋە Windows (.exe) ئۈسكۈنىلىرىدە خاس <span dir="ltr" className="font-mono">.woff2</span> ياكى <span dir="ltr" className="font-mono">.ttf</span> ئۇيغۇرچە خەت نۇسخىسى يۈكلەپ دەرھال ئىشلىتىڭ.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/40">
              <div className="space-y-0.5">
                {customFont ? (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">خاس يۈكلەنگەن فونت: </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {customFont.name}
                    </span>
                    {formattedFontSizeKb > 0 && (
                      <span
                        dir="ltr"
                        className="mr-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400"
                      >
                        ({formattedFontSizeKb} KB)
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>ئىچكى تورسىز فونت: Alp Esliye (نورمال + قېلىن) — ئاكتىپ</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fontInputRef}
                  type="file"
                  accept=".woff2,.ttf,font/woff2,font/ttf"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadFont(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fontInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>خەت نۇسخىسى يۈكلەش (.woff2 / .ttf)</span>
                </button>

                {customFont && (
                  <button
                    type="button"
                    onClick={() => void handleResetFont()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Alp Esliye غا قايتۇرۇش</span>
                  </button>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              تور سىرتىدىكى ئىچكى قوش ئېغىرلىق:{' '}
              <span dir="ltr" className="font-mono font-medium">
                public/fonts/AlpEsliye-Regular.ttf
              </span>{' '}
              (400) ·{' '}
              <span dir="ltr" className="font-mono font-medium">
                AlpEsliye-Bold.ttf
              </span>{' '}
              (600 / 700)
            </p>

            {fontNotice && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {fontNotice}
              </p>
            )}
            {fontError && (
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-400">{fontError}</p>
            )}
          </GlassCard>

          {/* 3. Cross-Device Local Backup (.smartdesk.json) & Demo Pack Controls */}
          <GlassCard padding="md" className="space-y-4">
            <div className="flex items-start gap-3">
              <span
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#1565a8] dark:bg-slate-800 dark:text-sky-400"
                aria-hidden="true"
              >
                <HardDrive className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  ئۈسكۈنىلەر ئارا يەرلىك زاپاس (.smartdesk.json)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  بارلىق ھۆججەت، بۆلەك، سۆھبەت ۋە ئۆگىنىش بولاقلىرىنى بىر ھۆججەتكە چىقىرىپ كومپيۇتېر (.exe)
                  ۋە تېلېفون (.apk) ئارىسىدا يۆتكەڭ.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>زاپاس چىقىرىش (.smartdesk.json)</span>
              </button>

              <input
                ref={backupInputRef}
                type="file"
                accept=".smartdesk.json,.json,application/json"
                className="hidden"
                onChange={(e) => {
                  void handleImportFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>زاپاس ئەسلىگە كەلتۈرۈش</span>
              </button>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={includeSensitiveKeys}
                onChange={(e) => setIncludeSensitiveKeys(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1565a8] focus:ring-[#1565a8]"
              />
              <span>
                سەزگۈر ئاچقۇچلارنىمۇ قوشۇپ چىقىرىش / ئەسلىگە كەلتۈرۈش (سۈكۈت بويىچە بىخەتەرلىك ئۈچۈن
                ئېتىك تۇرىدۇ)
              </span>
            </label>

            {backupNotice && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {backupNotice}
              </p>
            )}

            {/* Starter Uyghur Demo Pack Controls */}
            <div className="space-y-3 border-t border-slate-200/70 pt-4 dark:border-slate-800/70">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Sparkles
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#1565a8] dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      باشلاش ئۈلگە ماتېرىيال بولىقى (تور سىرتىدا)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      ئۇيغۇرچە ماقالە، تەييار ئەقلىي خەرىتە، 3 تەكرارلاش كارتىسى ۋە 3 لوغەتنى خالىغان ۋاقىتتا قايتا قاچىلاڭ ياكى ئۆچۈرۈڭ.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={demoBusy}
                    onClick={() => void handleReloadDemo()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ئۈلگە ماتېرىيالنى قايتا قاچىلاش</span>
                  </button>
                  <button
                    type="button"
                    disabled={demoBusy}
                    onClick={() => void handleClearDemo()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-60 dark:border-rose-900/70 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ئۈلگە ماتېرىيالنى ئۆچۈرۈش</span>
                  </button>
                </div>
              </div>

              {demoNotice && (
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {demoNotice}
                </p>
              )}
            </div>
          </GlassCard>

          {/* Progressive Disclosure: Diagnostics & Data Reset */}
          <details className="group rounded-2xl border border-slate-200/80 bg-white/75 p-4 text-slate-900 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/65 dark:text-slate-100">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>ئىلغار تەڭشەكلەر: يەرلىك ستاتىستىكا ۋە سانلىق مەلۇماتنى تازىلاش</span>
              <ChevronDown
                className="h-4 w-4 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="mt-4 space-y-5 border-t border-slate-200/70 pt-4 dark:border-slate-800/70">
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">ئەقلىي چاقىرىشلار</span>
                  <span className="mt-0.5 block text-base font-bold tabular-nums">
                    {metrics.ai_calls}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">ئوتتۇرىچە سۈرئەت</span>
                  <span dir="ltr" className="mt-0.5 block text-base font-bold tabular-nums">
                    {metrics.avg_ai_latency_ms} ms
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">قوغداش توسۇشلىرى</span>
                  <span className="mt-0.5 block text-base font-bold tabular-nums">
                    {metrics.guard_blocks}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">خاتالىقلار</span>
                  <span className="mt-0.5 block text-base font-bold tabular-nums">
                    {metrics.error_count}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200/80 bg-rose-50/70 p-3.5 dark:border-rose-900/60 dark:bg-rose-950/30">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <div className="text-xs">
                    <p className="font-bold text-rose-900 dark:text-rose-200">
                      بارلىق يەرلىك سانلىق مەلۇماتنى تازىلاش
                    </p>
                    <p className="mt-0.5 text-rose-700/80 dark:text-rose-300/80">
                      بۇ مەشغۇلاتنى قايتۇرغىلى بولمايدۇ؛ ئالدى بىلەن زاپاس چىقىرىۋېلىڭ.
                    </p>
                  </div>
                </div>

                {!confirmWipe ? (
                  <button
                    type="button"
                    onClick={() => setConfirmWipe(true)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>تازىلاش</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmWipe(false);
                        void onWipeAll();
                      }}
                      className="inline-flex min-h-[44px] items-center rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      جەزملەشتۈرىمەن
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(false)}
                      className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      بىكار قىلىش
                    </button>
                  </div>
                )}
              </div>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
