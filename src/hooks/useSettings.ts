/**
 * SMART AI DESK — Settings, Theme, Live Agent Pipeline Telemetry & .smartdesk.json Backup Hook
 * Connects UI strictly to TaskOrchestrator, BackupService, and LocalLogger.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CancellationToken,
  DEFAULT_GEMINI_MODEL,
  SUPPORTED_LANGUAGES,
} from '../core/orchestrator/contracts';
import { taskOrchestrator } from '../core/orchestrator/taskOrchestrator';
import { aiService } from '../core/services/aiService';
import { BACKUP_FILE_EXTENSION } from '../core/services/backupService';
import { exportService } from '../core/services/exportService';
import { fontService } from '../core/services/fontService';
import { logger } from '../core/services/logger';
import type {
  AgentStageEvent,
  AgentStageId,
  ConnectionTestResult,
  CustomFontInfo,
  DashboardStats,
  JobEvent,
  JobRunItem,
  SupportedLanguage,
  TelemetryMetricsSummary,
  ThemeMode,
} from '../types/smartDesk';

export type PageKey = 'home' | 'chat' | 'library' | 'document' | 'study' | 'settings';

const EMPTY_STATS: DashboardStats = {
  documents: 0,
  chunks: 0,
  conversations: 0,
  notes: 0,
  study_sessions: 0,
  job_runs: 0,
};

const EMPTY_METRICS: TelemetryMetricsSummary = {
  total_logs: 0,
  ai_calls: 0,
  avg_ai_latency_ms: 0,
  total_tokens_in: 0,
  total_tokens_out: 0,
  guard_blocks: 0,
  error_count: 0,
};

export type LiveAgentStageMap = Partial<Record<AgentStageId, AgentStageEvent>>;

export function useSettings() {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [defaultLang, setDefaultLang] = useState<SupportedLanguage>('ئۇيغۇرچە');
  const [geminiModel, setGeminiModel] = useState<string>(DEFAULT_GEMINI_MODEL);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [jobRuns, setJobRuns] = useState<JobRunItem[]>([]);
  const [metrics, setMetrics] = useState<TelemetryMetricsSummary>(EMPTY_METRICS);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [lastEvent, setLastEvent] = useState<JobEvent | null>(null);
  const [agentStages, setAgentStages] = useState<LiveAgentStageMap>({});
  const [customFont, setCustomFont] = useState<CustomFontInfo | null>(null);
  const [fontError, setFontError] = useState<string | null>(null);
  const [connectionTest, setConnectionTest] = useState<ConnectionTestResult | null>(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const activeTokenRef = useRef<CancellationToken | null>(null);

  // Sync Tailwind v4 class-based dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.dir = 'rtl';
    root.lang = 'ug';
  }, [theme]);

  const cancelActiveJob = useCallback(() => {
    activeTokenRef.current?.cancel();
  }, []);

  const clearAgentStages = useCallback(() => {
    setAgentStages({});
  }, []);

  const runJob = useCallback(
    async (
      taskType: string,
      payload: Record<string, unknown> = {},
      loadingLabel?: string,
      langOverride?: string,
    ): Promise<JobEvent> => {
      let token: CancellationToken | undefined;
      if (loadingLabel) {
        token = new CancellationToken();
        activeTokenRef.current = token;
        setBusyMsg(loadingLabel);
        setAgentStages({});
      }
      try {
        const res = await taskOrchestrator.dispatch(
          {
            task_type: taskType,
            payload,
            lang: langOverride ?? defaultLang,
          },
          (evt) => {
            if (evt.agent_stage) {
              const stageEvt = evt.agent_stage;
              setAgentStages((prev) => ({
                ...prev,
                [stageEvt.stage]: stageEvt,
              }));
              if (loadingLabel) {
                setBusyMsg(stageEvt.message);
              }
            }
          },
          token,
        );
        setLastEvent(res.event);
        return res.event;
      } finally {
        if (loadingLabel) {
          if (activeTokenRef.current === token) {
            activeTokenRef.current = null;
          }
          setBusyMsg(null);
        }
      }
    },
    [defaultLang],
  );

  const loadDashboard = useCallback(async () => {
    const [evt, summary] = await Promise.all([
      runJob('get_dashboard_stats'),
      logger.getMetricsSummary(),
    ]);
    if (evt.state === 'DONE' && evt.data) {
      setStats((evt.data.stats as DashboardStats) ?? EMPTY_STATS);
      setJobRuns((evt.data.recent_jobs as JobRunItem[]) ?? []);
    }
    setMetrics(summary);
  }, [runJob]);

  const loadSettings = useCallback(async () => {
    const evt = await runJob('get_settings', { mask_secrets: true });
    if (evt.state === 'DONE' && evt.data) {
      const s = (evt.data.settings as Record<string, string>) ?? {};
      setTheme(s.theme === 'dark' ? 'dark' : 'light');
      if (
        s.default_language &&
        (SUPPORTED_LANGUAGES as readonly string[]).includes(s.default_language)
      ) {
        setDefaultLang(s.default_language as SupportedLanguage);
      }
      if (s.gemini_model) {
        setGeminiModel(s.gemini_model);
      }
    }
  }, [runJob]);

  useEffect(() => {
    void loadSettings();
    void loadDashboard();
    void fontService.restoreSavedFont().then((info) => {
      if (info) setCustomFont(info);
    });
  }, [loadSettings, loadDashboard]);

  const toggleTheme = useCallback(async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await runJob('save_settings', { settings: { theme: next } });
  }, [theme, runJob]);

  const updateDefaultLang = useCallback(
    async (lang: SupportedLanguage) => {
      setDefaultLang(lang);
      await runJob('save_settings', { settings: { default_language: lang } });
    },
    [runJob],
  );

  const saveGeminiModel = useCallback(
    async (model: string) => {
      const clean = model.trim() || DEFAULT_GEMINI_MODEL;
      setGeminiModel(clean);
      await runJob('save_settings', { settings: { gemini_model: clean } });
    },
    [runJob],
  );

  const exportBackup = useCallback(
    async (includeSensitiveKeys = false) => {
      const evt = await runJob(
        'export_backup_json',
        { include_sensitive_keys: includeSensitiveKeys },
        'زاپاس (.smartdesk.json) تەييارلىنىۋاتىدۇ...',
      );
      if (evt.state === 'DONE' && evt.data) {
        const json =
          typeof evt.data.json === 'string'
            ? evt.data.json
            : JSON.stringify(evt.data.snapshot, null, 2);
        const filename =
          typeof evt.data.filename === 'string'
            ? evt.data.filename
            : `smart_ai_desk_${new Date().toISOString().slice(0, 10)}${BACKUP_FILE_EXTENSION}`;
        exportService.downloadFile(filename, json, 'application/json;charset=utf-8');
      }
    },
    [runJob],
  );

  const importBackup = useCallback(
    async (file: File, allowSensitiveImport = false): Promise<boolean> => {
      try {
        const text = await file.text();
        const evt = await runJob(
          'import_backup_json',
          { snapshot: text, allow_sensitive_import: allowSensitiveImport },
          'زاپاس سانلىق مەلۇمات (.smartdesk.json) ئەسلىگە كەلتۈرۈلۈۋاتىدۇ...',
        );
        if (evt.state === 'DONE') {
          await loadDashboard();
          await loadSettings();
          return true;
        }
        return false;
      } catch {
        setLastEvent({
          job_id: 'backup-import',
          state: 'FAILED',
          progress_msg: 'بۇ ھۆججەت ئىناۋەتلىك .smartdesk.json زاپاس ھۆججىتى ئەمەس.',
          error_code: 'E-001',
        });
        return false;
      }
    },
    [runJob, loadDashboard, loadSettings],
  );

  const uploadCustomFont = useCallback(async (file: File): Promise<boolean> => {
    setFontError(null);
    try {
      const info = await fontService.installCustomFont(file);
      setCustomFont(info);
      return true;
    } catch (err) {
      setFontError(
        err instanceof Error
          ? err.message
          : 'خەت نۇسخىسى ھۆججىتىنى يۈكلەشتە خاتالىق كۆرۈلدى.',
      );
      return false;
    }
  }, []);

  const resetCustomFont = useCallback(async () => {
    setFontError(null);
    await fontService.clearCustomFont();
    setCustomFont(null);
  }, []);

  const testApiConnection = useCallback(async (): Promise<ConnectionTestResult> => {
    setTestingConnection(true);
    try {
      const result = await aiService.testConnection(undefined, geminiModel);
      setConnectionTest(result);
      return result;
    } finally {
      setTestingConnection(false);
    }
  }, [geminiModel]);

  const wipeAllData = useCallback(async (): Promise<boolean> => {
    const evt = await runJob('wipe_data', {}, 'بارلىق يەرلىك سانلىق مەلۇمات تازىلىنىۋاتىدۇ...');
    if (evt.state === 'DONE') {
      await fontService.clearCustomFont();
      setTheme('light');
      setDefaultLang('ئۇيغۇرچە');
      setGeminiModel(DEFAULT_GEMINI_MODEL);
      setStats(EMPTY_STATS);
      setJobRuns([]);
      setMetrics(EMPTY_METRICS);
      setAgentStages({});
      setCustomFont(null);
      setFontError(null);
      setConnectionTest(null);
      return true;
    }
    return false;
  }, [runJob]);

  const clearLastEvent = useCallback(() => setLastEvent(null), []);

  return {
    theme,
    darkMode: theme === 'dark',
    defaultLang,
    geminiModel,
    stats,
    jobRuns,
    metrics,
    busyMsg,
    lastEvent,
    agentStages,
    customFont,
    fontError,
    connectionTest,
    testingConnection,
    runJob,
    loadDashboard,
    loadSettings,
    toggleTheme,
    updateDefaultLang,
    saveGeminiModel,
    uploadCustomFont,
    resetCustomFont,
    testApiConnection,
    exportBackup,
    importBackup,
    wipeAllData,
    clearLastEvent,
    clearAgentStages,
    cancelActiveJob,
  };
}
