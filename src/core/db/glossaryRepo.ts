/**
 * SMART AI DESK — Custom Uyghur Glossary Repository (Dexie.js)
 * Manages user-defined terminology mappings (e.g., `Cache -> غەملەك`, `Framework -> رامكا`)
 * for prompt injection in GeneratorAgent and deterministic verification in VerifierAgent.
 */

import type { GlossaryTermItem, NewGlossaryTermInput } from '../../types/smartDesk';
import {
  DatabaseOperationError,
  SmartDeskDatabase,
  db as defaultDb,
  utcNowIso,
} from './database';

export interface GlossaryImportSummary {
  imported: number;
  updated: number;
  skipped: number;
}

export class GlossaryRepository {
  private readonly db: SmartDeskDatabase;

  constructor(database: SmartDeskDatabase = defaultDb) {
    this.db = database;
  }

  private wrapError(op: string, err: unknown): never {
    const msg = err instanceof Error ? err.message : String(err);
    throw new DatabaseOperationError(`Glossary DB operation "${op}" failed: ${msg}`, err);
  }

  public async listTerms(onlyEnabled = false): Promise<GlossaryTermItem[]> {
    try {
      const all = await this.db.glossary.toArray();
      const filtered = onlyEnabled ? all.filter((item) => item.enabled) : all;
      return filtered.sort((a, b) => a.source_term.localeCompare(b.source_term));
    } catch (err) {
      this.wrapError('listTerms', err);
    }
  }

  public async searchTerms(query: string): Promise<GlossaryTermItem[]> {
    try {
      const q = query.trim().toLowerCase();
      const all = await this.listTerms(false);
      if (!q) return all;
      return all.filter(
        (item) =>
          item.source_term.toLowerCase().includes(q) ||
          item.target_term.toLowerCase().includes(q) ||
          (item.category ?? '').toLowerCase().includes(q) ||
          (item.notes ?? '').toLowerCase().includes(q),
      );
    } catch (err) {
      this.wrapError('searchTerms', err);
    }
  }

  public async getTerm(id: number): Promise<GlossaryTermItem | null> {
    try {
      const item = await this.db.glossary.get(id);
      return item ?? null;
    } catch (err) {
      this.wrapError('getTerm', err);
    }
  }

  public async findBySourceTerm(sourceTerm: string): Promise<GlossaryTermItem | null> {
    try {
      const normalized = sourceTerm.trim().toLowerCase();
      if (!normalized) return null;
      const all = await this.db.glossary.toArray();
      return all.find((item) => item.source_term.trim().toLowerCase() === normalized) ?? null;
    } catch (err) {
      this.wrapError('findBySourceTerm', err);
    }
  }

  /**
   * Inserts a new glossary pair or updates an existing pair matching `source_term`
   * (case-insensitive) atomically.
   */
  public async upsertTerm(input: NewGlossaryTermInput): Promise<number> {
    try {
      const sourceTerm = input.source_term.trim();
      const targetTerm = input.target_term.trim();
      if (!sourceTerm || !targetTerm) {
        throw new Error('Both source_term and target_term are required');
      }

      const now = utcNowIso();
      const existing = await this.findBySourceTerm(sourceTerm);
      if (existing) {
        await this.db.glossary.update(existing.id, {
          source_term: sourceTerm,
          target_term: targetTerm,
          category: input.category?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          enabled: input.enabled ?? existing.enabled,
          updated_at: now,
        });
        return existing.id;
      }

      const record: Omit<GlossaryTermItem, 'id'> = {
        source_term: sourceTerm,
        target_term: targetTerm,
        category: input.category?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        enabled: input.enabled ?? true,
        created_at: now,
        updated_at: now,
      };
      const id = await this.db.glossary.add(record as GlossaryTermItem);
      return Number(id);
    } catch (err) {
      this.wrapError('upsertTerm', err);
    }
  }

  public async updateTerm(
    id: number,
    patch: Partial<NewGlossaryTermInput>,
  ): Promise<boolean> {
    try {
      const existing = await this.db.glossary.get(id);
      if (!existing) return false;

      const nextSource =
        patch.source_term !== undefined ? patch.source_term.trim() : existing.source_term;
      const nextTarget =
        patch.target_term !== undefined ? patch.target_term.trim() : existing.target_term;
      if (!nextSource || !nextTarget) {
        throw new Error('source_term and target_term cannot be empty');
      }

      await this.db.glossary.update(id, {
        source_term: nextSource,
        target_term: nextTarget,
        category: patch.category !== undefined ? patch.category.trim() || undefined : existing.category,
        notes: patch.notes !== undefined ? patch.notes.trim() || undefined : existing.notes,
        enabled: patch.enabled !== undefined ? patch.enabled : existing.enabled,
        updated_at: utcNowIso(),
      });
      return true;
    } catch (err) {
      this.wrapError('updateTerm', err);
    }
  }

  public async deleteTerm(id: number): Promise<boolean> {
    try {
      const existing = await this.db.glossary.get(id);
      if (!existing) return false;
      await this.db.glossary.delete(id);
      return true;
    } catch (err) {
      this.wrapError('deleteTerm', err);
    }
  }

  public async exportTermsJson(): Promise<string> {
    const terms = await this.listTerms(false);
    const payload = {
      format: 'smartdesk-glossary-v1',
      app: 'SMART AI DESK',
      exported_at: utcNowIso(),
      terms: terms.map((t) => ({
        source_term: t.source_term,
        target_term: t.target_term,
        category: t.category ?? '',
        notes: t.notes ?? '',
        enabled: t.enabled,
      })),
    };
    return JSON.stringify(payload, null, 2);
  }

  public async importTermsJson(rawJson: string): Promise<GlossaryImportSummary> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson.trim());
    } catch {
      throw new DatabaseOperationError('Invalid JSON format for glossary import');
    }

    const list: unknown[] = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' &&
          parsed !== null &&
          Array.isArray((parsed as Record<string, unknown>).terms)
        ? ((parsed as Record<string, unknown>).terms as unknown[])
        : [];

    if (list.length === 0) {
      throw new DatabaseOperationError('No glossary terms found in JSON payload');
    }

    let imported = 0;
    let updated = 0;
    let skipped = 0;

    for (const entry of list) {
      if (typeof entry !== 'object' || entry === null) {
        skipped += 1;
        continue;
      }
      const rec = entry as Record<string, unknown>;
      const sourceTerm = String(rec.source_term ?? rec.source ?? '').trim();
      const targetTerm = String(rec.target_term ?? rec.target ?? '').trim();
      if (!sourceTerm || !targetTerm) {
        skipped += 1;
        continue;
      }
      const existing = await this.findBySourceTerm(sourceTerm);
      await this.upsertTerm({
        source_term: sourceTerm,
        target_term: targetTerm,
        category: typeof rec.category === 'string' ? rec.category : undefined,
        notes: typeof rec.notes === 'string' ? rec.notes : undefined,
        enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
      });
      if (existing) updated += 1;
      else imported += 1;
    }

    return { imported, updated, skipped };
  }

  public async clearAll(): Promise<void> {
    try {
      await this.db.glossary.clear();
    } catch (err) {
      this.wrapError('clearAll', err);
    }
  }
}

export const glossaryRepo = new GlossaryRepository();
