/**
 * SMART AI DESK — Open-Format Export & Backup Validation Service
 * Ported from smart_ai_desk/services/export_service.py for 100% offline Web/Desktop/Mobile.
 */

import type { BackupSnapshot, MessageItem } from '../../types/smartDesk';
import { OrchestratorError } from '../orchestrator/contracts';

export class ExportService {
  public formatTextDocument(title: string, content: string, fmt: 'md' | 'txt' = 'md'): string {
    const safeTitle = title.trim() || 'SMART AI DESK';
    if (fmt === 'md') {
      return `# ${safeTitle}\n\n${content}\n`;
    }
    const underline = '='.repeat(Math.min(Math.max(safeTitle.length, 8), 80));
    return `${safeTitle}\n${underline}\n\n${content}\n`;
  }

  public formatConversationMarkdown(messages: ReadonlyArray<MessageItem>, title?: string): string {
    const header = title ? `# ${title}\n\n` : '';
    const body = messages
      .map(
        (m) =>
          `### ${m.role === 'user' ? 'ئىشلەتكۈچى' : 'SMART AI DESK'}\n${m.content}`,
      )
      .join('\n\n');
    return `${header}${body}\n`;
  }

  public serializeSnapshot(snapshot: BackupSnapshot): string {
    return JSON.stringify(snapshot, null, 2);
  }

  public parseSnapshot(rawJson: string): Partial<BackupSnapshot> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch (err) {
      throw new OrchestratorError(
        'E-001',
        `Invalid JSON backup: ${err instanceof Error ? err.message : String(err)}`,
        'بۇ ھۆججەت ئىناۋەتلىك JSON زاپاس ھۆججىتى ئەمەس.',
      );
    }

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !Array.isArray((parsed as Record<string, unknown>).documents)
    ) {
      throw new OrchestratorError(
        'E-001',
        'Invalid backup structure: missing documents array',
        'بۇ ھۆججەت SMART AI DESK نىڭ توغرا زاپاس ھۆججىتى ئەمەس.',
      );
    }

    return parsed as Partial<BackupSnapshot>;
  }

  /**
   * Triggers a local file download in Browser / Tauri / Electron / Capacitor WebView.
   */
  public downloadFile(
    filename: string,
    content: string,
    mimeType = 'text/plain;charset=utf-8',
  ): void {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      return;
    }
    const blob = new Blob([content], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(objectUrl);
  }
}

export const exportService = new ExportService();
