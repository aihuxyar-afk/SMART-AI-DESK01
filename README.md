# SMART AI DESK (UyghurAI)

**SMART AI DESK (V2)** is a **Local-First, Privacy-First, RTL Uyghur AI Workspace** engineered with TypeScript, React, and Vite. Users can import PDF, DOCX, and TXT documents, run instant offline full-text search, organize study notes, generate grounded document Q&A with verified page citations, and produce study summaries, translations, and interactive quizzes — all with local IndexedDB persistence and zero external CDNs or telemetry.

---

## 4-Layer Architecture

```text
+-------------------------------------------------------------------------+
|                        1. UI Layer  (src/ui/)                           |
|  RTL Uyghur Pages (Home, Documents, Chat, Study, Notes, Settings)       |
|  Pure Presentational Components (Sidebar, Topbar, StatusBanner, Cards)  |
+------------------------------------+------------------------------------+
                                     |  Typed state & actions only
                                     v
+-------------------------------------------------------------------------+
|                       2. Hooks Layer  (src/hooks/)                      |
|  useWorkspace · useDocuments · useChat · useStudy · useSettings         |
+------------------------------------+------------------------------------+
                                     |  JobRequestPayload -> dispatch()
                                     v
+-------------------------------------------------------------------------+
|                      3. Core Engine  (src/core/)                        |
|                                                                         |
|  +----------------------- Orchestrator Layer ------------------------+  |
|  |  TaskOrchestrator (Facade & State Machine)                        |  |
|  |    |-- guards.ts        (ValidationGuard, InjectionGuard,         |  |
|  |    |                     CitationVerifier)                        |  |
|  |    |-- taskRouter.ts    (Intent Classification & Route Dispatch)  |  |
|  |    +-- taskPipelines.ts (Ingestion, RAG, Study, Search, CRUD)     |  |
|  +----------------------------------+--------------------------------+  |
|                                     |                                   |
|  +------------------------- Domain Services -------------------------+  |
|  |  documentService (PDF/DOCX/TXT) · chunkService (800w / 90w)       |  |
|  |  searchService (MiniSearch + Uyghur fallback) · exportService     |  |
|  |  aiService (Gemini client) · logger (Ring-buffer + redaction)     |  |
|  +-----------------+--------------------------------+----------------+  |
+--------------------|--------------------------------|-------------------+
                     |                                |
                     v                                v
+------------------------------------+  +---------------------------------+
|   4A. Local Storage (IndexedDB)    |  |   4B. Gemini API Proxy          |
|   Dexie.js (src/core/db/)          |  |   Express Server (server.ts)    |
|   - documents · chunks · notes     |  |   - POST /api/gemini/generate   |
|   - conversations · messages       |  |   - GET  /api/gemini/status     |
|   - study_sessions · job_runs      |  |   - @google/genai (server key)  |
|   - settings (AES-GCM encrypted)   |  |   - 30s timeout & model guard   |
+------------------------------------+  +---------------------------------+
```

### Key Architectural Guarantees
- **Strict Layering:** `src/ui/` never imports from `src/core/` or queries IndexedDB directly. All operations flow through `src/hooks/` into `TaskOrchestrator`.
- **Deterministic State Machine:** Every job transitions through `QUEUED -> GUARDED -> RUNNING -> VERIFIED (RAG) -> DONE / FAILED` with an auditable `job_runs` log in IndexedDB.
- **Defense-in-Depth Guards:** `ValidationGuard` validates file types and task inputs (`E-001`–`E-007` Uyghur error catalog), `InjectionGuard` isolates untrusted document text, and `CitationVerifier` validates cited page numbers against retrieved chunks.
- **Offline-Ready Processing:** `pdfjs-dist` workers, `mammoth`, `MiniSearch`, and UI assets are bundled locally (`base: './'`) with zero third-party CDNs.

---

## Core Features & Tech Stack

### Core Features
- **Local Document Intelligence:** Client-side parsing for `.pdf` (`pdfjs-dist`), `.docx` (`mammoth`), and `.txt` with SHA-256 deduplication and word-window chunking (`800` words, `90`-word overlap).
- **Grounded Document Q&A (RAG):** Retrieves top-K relevant passages offline, wraps untrusted content against prompt injection, and verifies every page citation before saving to chat history.
- **Multi-Language Study Studio:** One-click summarization, Uyghur/Arabic/English translation, and structured interactive quiz generation persisted to local study sessions and notes.
- **Offline Search & Backup:** Sub-second Uyghur/Unicode local chunk search, Markdown/HTML/JSON export, full workspace snapshot backup & restore, and clean local data wipe.
- **RTL-First Uyghur UX:** Native `dir="rtl"` layout, Uyghur typography, keyboard shortcuts, and clear Uyghur status/error guidance.

### Tech Stack
| Layer | Technologies |
| :--- | :--- |
| **Frontend & Build** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React |
| **Local Persistence** | Dexie.js (IndexedDB with versioned schema migrations), Web Crypto AES-256-GCM |
| **Offline Document & Search** | `pdfjs-dist` (bundled local worker), `mammoth`, `MiniSearch` |
| **AI Integration** | `@google/genai` via Express (`server.ts`) `/api/gemini/generate` proxy |
| **Testing & Quality** | Vitest, `fake-indexeddb`, strict TypeScript (`tsc --noEmit`) |
| **Cross-Platform Packaging** | Capacitor (`capacitor.config.ts`) for Android, Tauri v2 / Electron for Windows |

---

## Quick Start

### 1. Environment Configuration
Copy `.env.example` to `.env` and set your server-side Gemini API key:

```bash
cp .env.example .env
# Edit .env and set GEMINI_API_KEY="your-key"
```

### 2. Install & Run

```bash
# Install dependencies
npm install

# Start development server (Express + Vite middleware on http://localhost:3000)
npm run dev

# Run unit & integration test suites (guards, chunkAndSearch, repositories, services)
npm test

# Type-check with TypeScript (zero errors required)
npm run lint

# Build production bundle into dist/
npm run build
```

---

## Cross-Platform Packaging (Windows `.exe` & Android `.apk`)

Because `vite.config.ts` compiles a self-contained static bundle (`base: './'`) into `dist/`, the same codebase targets Web, Windows Desktop, and Android Mobile:

- **Windows Desktop (`.exe` / `.msi`):** Wrap `dist/` with **Tauri v2** (`npx tauri build`) or **Electron** pointing directly to `dist/index.html`.
- **Android Mobile (`.apk`):** `capacitor.config.ts` is pre-configured (`appId: "org.uyghurai.smartaidesk"`, `webDir: "dist"`, `androidScheme: "https"`). Run `npm run build && npx cap sync android` and build via Android Studio or Gradle.

See **[`docs/PACKAGING.md`](docs/PACKAGING.md)** for complete step-by-step instructions, and explore `docs/PRD.md`, `docs/SPEC.md`, and `docs/SDD.md` for full product and engineering specifications.
