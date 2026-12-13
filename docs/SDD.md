# SMART AI DESK — يۇمشاق دېتال لايىھىلەش ھۆججىتى (SDD v2.2)

- **تۈر نامى:** SMART AI DESK
- **نەشرى:** 2.2 (Production Orchestrator Edition)
- **نىشان سۇپىسى:** Windows 10/11
- **تېخنىكا ئاساسى:** Python، PySide6، SQLite، Gemini API (`google-genai`)
- **تارىخ:** 2026-12-12

---

## 1. قەۋەتلىك ۋە ئوركېستراتورلىق لايىھە

- **Presentation Layer (UI):** `MainWindow`, `Sidebar`, `HomePage`, `ChatPage`, `LibraryPage`, `DocumentPage`, `StudyPage`, `SettingsPage`.
- **Orchestrator Layer:** `TaskOrchestrator` (ھەر بىر ئىش ئېقىمىنىڭ بىرلا كىرىش نۇقتىسى)، `JobRequest`, `JobEvent`, `RetryPolicy`.
- **Guard & Policy Layer:** `ValidationGuard`, `InjectionGuard`, `CitationVerifier`.
- **Domain Services:** `DocumentService`, `ChunkService`, `SearchService`, `PromptService`, `AIService`, `ExportService`.
- **Data Layer:** `SQLiteRepository` (`documents`, `chunks`, `conversations`, `messages`, `notes`, `settings`, `job_runs`).

---

## 2. مۇھىم لايىھە قائىدىلىرى

1. UI ھەرگىز `AIService` ياكى `SQLiteRepository` نى بىۋاسىتە چاقىرمايدۇ؛ پەقەت `TaskOrchestrator` غا `JobRequest` يوللايدۇ.
2. `job_runs` جەدۋىلى ھەر بىر ۋەزىپىنىڭ `job_id`, `task_type`, `status`, `error_code`, `duration_ms` قىممەتلىرىنى خاتىرىلەيدۇ.
3. ئارقا سەپ ئىجراسى `QThread` / Worker ئارقىلىق بولۇپ، `JobEvent` سىگناللىرى بىلەن UI غا قايتىدۇ.
4. `.exe` ئورالمىسى يەرلىك Windows 10/11 دا `PyInstaller` ئارقىلىق چىقىرىلىدۇ ۋە يەرلىك ساندان يولى ئىشلەتكۈچى مۇندەرىجىسىگە توغرىلىنىدۇ.

---

## 3. SQLite ساندان قۇرۇلمىسى (تولۇق DDL)

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_type TEXT NOT NULL,
    page_count INTEGER DEFAULT 0,
    file_hash TEXT UNIQUE,
    added_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER NOT NULL,
    chunk_index INTEGER NOT NULL,
    page_start INTEGER NOT NULL,
    page_end INTEGER NOT NULL,
    content TEXT NOT NULL,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    source_json TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_runs (
    job_id TEXT PRIMARY KEY,
    task_type TEXT NOT NULL,
    document_id INTEGER,
    status TEXT NOT NULL CHECK (status IN ('QUEUED', 'GUARDED', 'RUNNING', 'VERIFIED', 'DONE', 'FAILED')),
    error_code TEXT,
    duration_ms INTEGER DEFAULT 0,
    input_summary TEXT,
    output_summary TEXT,
    created_at TEXT NOT NULL,
    finished_at TEXT,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_chunks_doc_id ON chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_job_runs_task_status ON job_runs(task_type, status);
CREATE INDEX IF NOT EXISTS idx_job_runs_created_at ON job_runs(created_at DESC);
```

---

## 4. ھۆججەت مۇندەرىجە قۇرۇلمىسى

```text
smart_ai_desk/
├── main.py
├── config.py
├── requirements.txt
├── README.md
├── orchestrator/
│   ├── __init__.py
│   ├── contracts.py        # JobRequest, JobEvent, GroundedAnswer
│   ├── task_orchestrator.py
│   └── guards.py           # ValidationGuard, InjectionGuard, CitationVerifier
├── ui/
│   ├── __init__.py
│   ├── main_window.py
│   ├── sidebar.py
│   ├── home_page.py
│   ├── chat_page.py
│   ├── library_page.py
│   ├── document_page.py
│   ├── study_page.py
│   └── settings_page.py
├── services/
│   ├── __init__.py
│   ├── document_service.py
│   ├── chunk_service.py
│   ├── search_service.py
│   ├── prompt_service.py
│   ├── ai_service.py
│   └── export_service.py
├── database/
│   ├── __init__.py
│   └── repository.py
├── workers/
│   ├── __init__.py
│   └── orchestrator_worker.py
├── assets/
│   └── fonts/
├── docs/
│   ├── Research_Document.md
│   ├── PRD.md
│   ├── SPEC.md
│   ├── SDD.md
│   └── ORCHESTRATOR_ARCHITECTURE.md
└── tests/
    ├── test_document_service.py
    ├── test_chunk_service.py
    ├── test_repository.py
    └── test_citation_verifier.py
```

---

## 5. سىناق ئۆلچىمى (`tests/`)

1. **`test_document_service.py`:** PDF/DOCX/TXT ئوقۇش، بوش ھۆججەتتە `E-002`، قوللىمايدىغان فورماتتا `E-001`.
2. **`test_chunk_service.py`:** بۆلەكلەش ۋە `page_start`–`page_end` باغلىنىشىنى ساقلاش.
3. **`test_repository.py`:** SQLite CRUD، `ON DELETE CASCADE` ۋە `job_runs` ھالەت يېڭىلاش.
4. **`test_citation_verifier.py`:** دائىرە ئىچىدىكى بەت نومۇرىدا `verified=True`، دائىرىدىن سىرتقى بەت نومۇرىدا `verified=False` ۋە ئاگاھلاندۇرۇش قايتۇرۇش.