/**
 * SMART AI DESK — Offline Local Uyghur Font Manager
 * Stores user-uploaded `.woff2` or `.ttf` Uyghur font files in IndexedDB (Dexie settings)
 * and registers them live via the browser `FontFace` API under `'UKIJ Tuz Local'`,
 * requiring strictly zero external CDNs.
 */

import type { CustomFontInfo } from '../../types/smartDesk';
import { ChatRepository, chatRepo as defaultChatRepo } from '../db/chatRepo';

export const CUSTOM_FONT_FAMILY = 'SmartDesk User Font';
export const DEFAULT_UYGHUR_FONT_STACK =
  "'Alp Esliye Local', 'UKIJ Tuz', 'Alkatip Tor', 'ALKATIP Basma', 'Microsoft Uighur', sans-serif";
export const CUSTOM_FONT_DATA_KEY = 'custom_uyghur_font_data';
export const CUSTOM_FONT_NAME_KEY = 'custom_uyghur_font_name';
export const CUSTOM_FONT_FORMAT_KEY = 'custom_uyghur_font_format';
export const CUSTOM_FONT_SIZE_KEY = 'custom_uyghur_font_size';

const MAX_FONT_BYTES = 8 * 1024 * 1024; // 8 MB safety ceiling

function detectFontFormat(filename: string): 'woff2' | 'truetype' | null {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith('.woff2')) return 'woff2';
  if (lower.endsWith('.ttf')) return 'truetype';
  return null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export class FontService {
  private readonly chatRepo: ChatRepository;
  private activeFontFace: FontFace | null = null;

  constructor(chatRepository: ChatRepository = defaultChatRepo) {
    this.chatRepo = chatRepository;
  }

  private async applyBufferToDocumentFonts(buffer: ArrayBuffer): Promise<void> {
    if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
      return;
    }

    if (this.activeFontFace) {
      document.fonts.delete(this.activeFontFace);
      this.activeFontFace = null;
    }

    const face = new FontFace(CUSTOM_FONT_FAMILY, buffer, {
      style: 'normal',
      weight: '100 900',
      display: 'swap',
    });
    const loaded = await face.load();
    document.fonts.add(loaded);
    this.activeFontFace = loaded;
    document.documentElement.style.setProperty(
      '--font-uyghur',
      `'${CUSTOM_FONT_FAMILY}', ${DEFAULT_UYGHUR_FONT_STACK}`,
    );
  }

  public async getSavedFontInfo(): Promise<CustomFontInfo | null> {
    const [name, format, sizeRaw, data] = await Promise.all([
      this.chatRepo.getSetting(CUSTOM_FONT_NAME_KEY),
      this.chatRepo.getSetting(CUSTOM_FONT_FORMAT_KEY),
      this.chatRepo.getSetting(CUSTOM_FONT_SIZE_KEY),
      this.chatRepo.getSetting(CUSTOM_FONT_DATA_KEY),
    ]);

    if (!name || !data || (format !== 'woff2' && format !== 'truetype')) {
      return null;
    }

    return {
      name,
      format,
      sizeBytes: Number(sizeRaw ?? 0) || 0,
    };
  }

  public async installCustomFont(file: File): Promise<CustomFontInfo> {
    const format = detectFontFormat(file.name);
    if (!format) {
      throw new Error('پەقەت .woff2 ياكى .ttf فورماتىدىكى خەت نۇسخىسى ھۆججىتىنى يۈكلىگىلى بولىدۇ.');
    }
    if (file.size <= 0 || file.size > MAX_FONT_BYTES) {
      throw new Error('خەت نۇسخىسى ھۆججىتىنىڭ چوڭلۇقى 8MB دىن ئېشىپ كەتمەسلىكى كېرەك.');
    }

    const buffer = await file.arrayBuffer();
    await this.applyBufferToDocumentFonts(buffer);

    const encoded = arrayBufferToBase64(buffer);
    await Promise.all([
      this.chatRepo.setSetting(CUSTOM_FONT_DATA_KEY, encoded),
      this.chatRepo.setSetting(CUSTOM_FONT_NAME_KEY, file.name),
      this.chatRepo.setSetting(CUSTOM_FONT_FORMAT_KEY, format),
      this.chatRepo.setSetting(CUSTOM_FONT_SIZE_KEY, String(file.size)),
    ]);

    return {
      name: file.name,
      format,
      sizeBytes: file.size,
    };
  }

  public async restoreSavedFont(): Promise<CustomFontInfo | null> {
    const [data, name, format, sizeRaw] = await Promise.all([
      this.chatRepo.getSetting(CUSTOM_FONT_DATA_KEY),
      this.chatRepo.getSetting(CUSTOM_FONT_NAME_KEY),
      this.chatRepo.getSetting(CUSTOM_FONT_FORMAT_KEY),
      this.chatRepo.getSetting(CUSTOM_FONT_SIZE_KEY),
    ]);

    if (!data || !name || (format !== 'woff2' && format !== 'truetype')) {
      return null;
    }

    try {
      const buffer = base64ToArrayBuffer(data);
      await this.applyBufferToDocumentFonts(buffer);
      return {
        name,
        format,
        sizeBytes: Number(sizeRaw ?? 0) || 0,
      };
    } catch {
      return null;
    }
  }

  public async clearCustomFont(): Promise<void> {
    if (typeof document !== 'undefined') {
      if (this.activeFontFace && document.fonts) {
        document.fonts.delete(this.activeFontFace);
        this.activeFontFace = null;
      }
      document.documentElement.style.removeProperty('--font-uyghur');
    }

    await Promise.all([
      this.chatRepo.deleteSetting(CUSTOM_FONT_DATA_KEY),
      this.chatRepo.deleteSetting(CUSTOM_FONT_NAME_KEY),
      this.chatRepo.deleteSetting(CUSTOM_FONT_FORMAT_KEY),
      this.chatRepo.deleteSetting(CUSTOM_FONT_SIZE_KEY),
    ]);
  }
}

export const fontService = new FontService();
