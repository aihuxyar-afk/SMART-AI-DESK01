/**
 * SMART AI DESK — Structured Local Logger (Zero External Telemetry)
 * Tracks latency, token usage, guard blocks, and local errors with automatic
 * secret redaction (ported from smart_ai_desk/config.py SecretRedactingFilter).
 */

import type {
  LogCategory,
  LogLevel,
  StructuredLogEntry,
  TelemetryMetricsSummary,
} from '../../types/smartDesk';
import { SmartDeskDatabase, db as defaultDb, utcNowIso } from '../db/database';

const SECRET_PATTERNS: readonly RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /(api[_-]?key|token|secret|password)\s*[:=]\s*['"]?[^\s'"]+/gi,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /enc:v[12]:[A-Za-z0-9\-_=+/]+/g,
];

const MAX_MEMORY_ENTRIES = 250;
const MAX_PERSISTED_LOGS = 500;

export function sanitizeLogText(text: string): string {
  let cleaned = text;
  for (const pattern of SECRET_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[REDACTED]');
  }
  return cleaned;
}

function sanitizeMeta(
  meta?: Record<string, string | number | boolean | null>,
): Record<string, string | number | boolean | null> | undefined {
  if (!meta) return undefined;
  const safe: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(meta)) {
    const lowerKey = k.toLowerCase();
    if (
      lowerKey.includes('key') ||
      lowerKey.includes('secret') ||
      lowerKey.includes('token') ||
      lowerKey.includes('password')
    ) {
      safe[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      safe[k] = sanitizeLogText(v);
    } else {
      safe[k] = v;
    }
  }
  return safe;
}

export interface LogInput {
  level: LogLevel;
  category: LogCategory;
  message: string;
  jobId?: string | null;
  taskType?: string | null;
  latencyMs?: number | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  guardName?: string | null;
  guardBlocked?: boolean;
  errorCode?: string | null;
  meta?: Record<string, string | number | boolean | null>;
}

export class LocalLogger {
  private readonly db: SmartDeskDatabase;
  private readonly persistToDb: boolean;
  private readonly ringBuffer: StructuredLogEntry[] = [];

  constructor(database: SmartDeskDatabase = defaultDb, persistToDb = true) {
    this.db = database;
    this.persistToDb = persistToDb;
  }

  public log(input: LogInput): StructuredLogEntry {
    const entry: StructuredLogEntry = {
      timestamp: utcNowIso(),
      level: input.level,
      category: input.category,
      message: sanitizeLogText(input.message),
      job_id: input.jobId ?? null,
      task_type: input.taskType ?? null,
      latency_ms: input.latencyMs ?? null,
      tokens_in: input.tokensIn ?? null,
      tokens_out: input.tokensOut ?? null,
      guard_name: input.guardName ?? null,
      guard_blocked: Boolean(input.guardBlocked),
      error_code: input.errorCode ?? null,
      meta: sanitizeMeta(input.meta),
    };

    this.ringBuffer.push(entry);
    if (this.ringBuffer.length > MAX_MEMORY_ENTRIES) {
      this.ringBuffer.shift();
    }

    if (this.persistToDb && typeof globalThis.indexedDB !== 'undefined') {
      void this.persistEntry(entry);
    }

    return entry;
  }

  private async persistEntry(entry: StructuredLogEntry): Promise<void> {
    try {
      await this.db.logs.add(entry);
      const count = await this.db.logs.count();
      if (count > MAX_PERSISTED_LOGS) {
        const excess = count - MAX_PERSISTED_LOGS;
        const oldestKeys = await this.db.logs.orderBy('id').limit(excess).primaryKeys();
        await this.db.logs.bulkDelete(oldestKeys);
      }
    } catch {
      // Never allow local logging persistence failure to crash app workflows
    }
  }

  public debug(
    category: LogCategory,
    message: string,
    extra?: Omit<LogInput, 'level' | 'category' | 'message'>,
  ): StructuredLogEntry {
    return this.log({ level: 'debug', category, message, ...extra });
  }

  public info(
    category: LogCategory,
    message: string,
    extra?: Omit<LogInput, 'level' | 'category' | 'message'>,
  ): StructuredLogEntry {
    return this.log({ level: 'info', category, message, ...extra });
  }

  public warn(
    category: LogCategory,
    message: string,
    extra?: Omit<LogInput, 'level' | 'category' | 'message'>,
  ): StructuredLogEntry {
    return this.log({ level: 'warn', category, message, ...extra });
  }

  public error(
    category: LogCategory,
    message: string,
    extra?: Omit<LogInput, 'level' | 'category' | 'message'>,
  ): StructuredLogEntry {
    return this.log({ level: 'error', category, message, ...extra });
  }

  public logAiCall(params: {
    jobId: string;
    taskType: string;
    model: string;
    latencyMs: number;
    tokensIn?: number | null;
    tokensOut?: number | null;
    success: boolean;
    errorCode?: string | null;
  }): StructuredLogEntry {
    return this.log({
      level: params.success ? 'info' : 'warn',
      category: 'ai',
      message: params.success
        ? `AI call completed (${params.model}) in ${Math.round(params.latencyMs)}ms`
        : `AI call failed (${params.model}): ${params.errorCode ?? 'UNKNOWN'}`,
      jobId: params.jobId,
      taskType: params.taskType,
      latencyMs: Math.round(params.latencyMs),
      tokensIn: params.tokensIn ?? null,
      tokensOut: params.tokensOut ?? null,
      errorCode: params.errorCode ?? null,
      meta: { model: params.model, success: params.success },
    });
  }

  public logGuardBlock(params: {
    jobId?: string | null;
    taskType?: string | null;
    guardName: string;
    reason: string;
    errorCode?: string | null;
  }): StructuredLogEntry {
    return this.log({
      level: 'warn',
      category: 'guard',
      message: `[${params.guardName}] ${params.reason}`,
      jobId: params.jobId ?? null,
      taskType: params.taskType ?? null,
      guardName: params.guardName,
      guardBlocked: true,
      errorCode: params.errorCode ?? null,
    });
  }

  public getMemoryLogs(limit = 100): StructuredLogEntry[] {
    return this.ringBuffer.slice(-Math.max(1, limit)).reverse();
  }

  public async getRecentLogs(limit = 100): Promise<StructuredLogEntry[]> {
    if (this.persistToDb && typeof globalThis.indexedDB !== 'undefined') {
      try {
        const persisted = await this.db.logs.orderBy('id').reverse().limit(limit).toArray();
        if (persisted.length > 0) {
          return persisted;
        }
      } catch {
        // Fallback to in-memory ring buffer
      }
    }
    return this.getMemoryLogs(limit);
  }

  public async getMetricsSummary(): Promise<TelemetryMetricsSummary> {
    const entries = await this.getRecentLogs(MAX_PERSISTED_LOGS);
    let aiCalls = 0;
    let totalAiLatency = 0;
    let totalTokensIn = 0;
    let totalTokensOut = 0;
    let guardBlocks = 0;
    let errorCount = 0;

    for (const entry of entries) {
      if (entry.category === 'ai') {
        aiCalls += 1;
        totalAiLatency += entry.latency_ms ?? 0;
        totalTokensIn += entry.tokens_in ?? 0;
        totalTokensOut += entry.tokens_out ?? 0;
      }
      if (entry.guard_blocked) {
        guardBlocks += 1;
      }
      if (entry.level === 'error') {
        errorCount += 1;
      }
    }

    return {
      total_logs: entries.length,
      ai_calls: aiCalls,
      avg_ai_latency_ms: aiCalls > 0 ? Math.round(totalAiLatency / aiCalls) : 0,
      total_tokens_in: totalTokensIn,
      total_tokens_out: totalTokensOut,
      guard_blocks: guardBlocks,
      error_count: errorCount,
    };
  }

  public async clearLogs(): Promise<void> {
    this.ringBuffer.length = 0;
    if (this.persistToDb && typeof globalThis.indexedDB !== 'undefined') {
      try {
        await this.db.logs.clear();
      } catch {
        // Ignore clear errors in restricted environments
      }
    }
  }
}

export const logger = new LocalLogger(defaultDb, true);
