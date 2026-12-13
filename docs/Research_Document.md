# SMART AI DESK — ئوركېستراتور قۇرۇلمىسى (Orchestrator Architecture)

- **نەشرى:** 2.2 (Production Orchestrator Edition)
- **تارىخ:** 2026-12-12

---

## 1. يۇقىرى دەرىجىلىك سىخېما

```text
+-------------------------------------------------------------------+
|               Google AI Studio (پروتوتىپ) -> GitHub               |
+---------------------------------+---------------------------------+
                                  | يەرلىك ئىجرا / PyInstaller .exe
                                  v
+-------------------------------------------------------------------+
|                        Presentation (RTL UI)                      |
|  Home | Chat | Library | Document Analysis | Study | Settings     |
+---------------------------------+---------------------------------+
                                  | JobRequest (job_id, task_type, payload)
                                  v
+-------------------------------------------------------------------+
|                     TaskOrchestrator (مەركىزىي)                  |
|  QUEUED -> GUARDED -> RUNNING -> VERIFIED -> DONE / FAILED        |
|  - Timeout (30s) & Retry (max 2)   - Cancellation   - job_runs    |
+---+-------------------+-------------------+-------------------+---+
    |                   |                   |                   |
    v                   v                   v                   v
[ValidationGuard]  [Document/Chunk]    [AIService]       [SQLiteRepo]
[InjectionGuard]   [SearchService]     (Gemini API)      (WAL/FK/CRUD)
    |                   |                   |                   |
    +-------------------+-------------------+-------------------+
                                  |
                                  v
                    [CitationVerifier & Formatter]
                                  |
                                  v
                 JobEvent(job_id, state, data) -> UI
```

---

## 2. ۋەزىپە ھالەت ماشىنىسى (State Machine)

```text
[QUEUED] ──> [GUARDED] ──> [RUNNING] ──> [VERIFIED] ──> [DONE]
                │              │              │
                └──────────────┴──────────────┴──> [FAILED (E-001..E-007)]
```

- **QUEUED:** UI دىن `JobRequest` قوبۇل قىلىندى ۋە `job_runs` جەدۋىلىگە يېزىلدى.
- **GUARDED:** `ValidationGuard` (ھۆججەت، API ئاچقۇچى، كىرگۈزۈش) ۋە `InjectionGuard` تەكشۈرۈشىدىن ئۆتتى.
- **RUNNING:** مۇناسىۋەتلىك سېرۋىس (`DocumentService`، `SearchService`، `AIService`) ئىجرا بولۇۋاتىدۇ (`30s` timeout، ئەڭ كۆپ `2` قايتا سىناش).
- **VERIFIED:** `CitationVerifier` جاۋابتىكى بەت نومۇرىنىڭ تاللانغان `chunks` دائىرىسىدە بار-يوقلۇقىنى دەلىللىدى.
- **DONE:** نەتىجە ساندانغا ساقلاندى، `duration_ms` ھېسابلاندى ۋە UI غا يوللاندى.
- **FAILED:** خاتالىق كودى (`E-001`–`E-007`) خاتىرىلەندى ۋە ئىشلەتكۈچىگە چۈشىنىشلىك ئۇچۇر قايتۇرۇلدى.

---

## 3. ھۆججەتتىن سوئال سوراش (RAG) ئوركېستراتسىيە ئېقىمى

```text
1. UI: ask_document(doc_id, question) -> JobRequest(task_type="ask_doc")
2. Orchestrator: create job_id & insert into job_runs(status="QUEUED")
3. ValidationGuard: check doc_id exists, api_key present, question non-empty -> GUARDED
4. Repository: load chunks(doc_id)
5. SearchService: select top-k chunks (k=4) with (page_start, page_end)
6. PromptService + InjectionGuard: wrap context as untrusted data + strict citation rule
7. AIService: call Gemini (RUNNING; retry max 2 on transient error -> E-004/E-005)
8. CitationVerifier: verify [page] tags fall within selected chunks' [page_start, page_end] -> VERIFIED
9. Repository: save message + source_json & update job_runs(status="DONE", duration_ms)
10. UI: render GroundedAnswer + clickable source chips
```

---

## 4. قوللايدىغان ۋەزىپە تۈرلىرى (`task_type`)

| `task_type` | چاقىرىلىدىغان سېرۋىسلار | چىقىرىش نەتىجىسى |
| :--- | :--- | :--- |
| `import_doc` | `DocumentService` → `ChunkService` → `SQLiteRepo` | `document_id`, `page_count`, `chunk_count` |
| `chat` | `PromptService` → `AIService` → `SQLiteRepo` | `answer_text` |
| `ask_doc` | `SearchService` → `InjectionGuard` → `AIService` → `CitationVerifier` | `GroundedAnswer` |
| `summarize` | `SearchService` → `AIService` → `SQLiteRepo` | `summary_text` |
| `translate` | `AIService` | `translated_text` |
| `quiz` | `SearchService` → `AIService` → `SQLiteRepo` | `quiz_items` |