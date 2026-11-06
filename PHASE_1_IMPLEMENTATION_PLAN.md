# Project Alpha — Phase 1: Stabilization Implementation Blueprint

**Status: READ-ONLY PLAN — PENDING CEO APPROVAL FOR IMPLEMENTATION**
**Date: 2026-11-06**
**Project root (preserved, not moved):** `C:\Users\Aarav Arora\Desktop\AI_Experiments\AI_visual_planner`
**Product identity (as approved 2026-11-06):** Project Alpha — full `NEXUS/Nexus/nexus` → `ProjectAlpha` rename completed and verified (grep `nexus`=0, `py_compile`/`tsc --noEmit` exit 0). This plan preserves Project Alpha identity and the `AI_visual_planner` OS folder. No migration to `Company\Products`.

> **Execution restriction:** This blueprint authorizes **no code modifications yet**. READ ONLY until explicit CEO approval. No installs, migrations, DB changes, Git-history changes, commits, pushes, or app execution per this plan document.

Consolidated by Chief of Staff (Team Synthesis) from:
- **Engineering Director** — 9-workstream implementation plan (verified by read-only inspection, 23 tool calls)
- **QA Engineer** — independent risk/test/acceptance review (not approval — hard blocks stated)
- **Research Director** — official-docs verification (FastAPI/Alembic/SQLAlchemy/Pydantic/Pytest/Next.js)
- **Product Director** — 12-capability impact table + zero-config guardrails

---

## 1. Executive Summary

Phase 1 **stabilization is approved in principle**; this document is the implementation strategy **awaiting final CEO approval before any code change**.

**Verdict (unanimous, with conditions):** Proceed to implementation **only if** — in order — (1) repo+backup baseline (WP9), (2) test harness (WP5), and (3) DB backup/restore drill exist. QA and Engineering both mark these as **BLOCKERs**. No department authorizes schema/auth work before they are green.

**What Phase 1 fixes (Critical/High from Phase 0):**
- **C2** No auth + CORS `allow_origins=["*"]` with `allow_credentials=True` → any origin can call coding/OpenCode/delete endpoints. Localhost bind exists (`start.bat` `127.0.0.1:8000`) but CORS/auth do not.
- **C1** Zero automated tests — no regression net.
- **H1** Stored XSS via SVG inline serve + client-supplied mime trust.
- **H2** `.env` (and `.gitignore/.dockerfile/.makefile`) ingested into AI context via `TEXT_EXTENSIONS`.
- **H3** Irreversible project delete (cascade `delete-orphan`, no approval/backup).
- **H4** `is_active`/`is_read` typed `DateTime` (boolean-as-datetime bug) with fragile `is not None` serializers.
- **H5** N+1 queries + progress rounding split (2 vs 3 decimals).
- **H6** Naive `datetime.utcnow()` everywhere (reminder/AI time drift).
- **M1–M7** README drift, PDF metadata-only gap, silent `except: pass`, import `KeyError` fragility, orphan `_test.db` files, 812-line `page.tsx`, unvalidated `os.getenv` config.

**Local-first minimal path (Research-verified):** Loopback bind + explicit CORS allowlist + single Bearer token dependency + SQLite batch Alembic + `pydantic-settings BaseSettings` + `pytest`/`TestClient` isolated SQLite + FastAPI serving Next.js static export (`web\out`). Full OAuth2/JWT, user tables, Postgres, SQLAlchemy 2.1 upgrades, and server-rendered Next.js are **deferred to Phase 2** (see §4 Necessary vs Optional).

**Product P0 guardrails (Product Director — hard reject if broken):**
1. Double-click `start.bat` one-port (8000) **zero-config** flow stays invisible — no manual token/login UI in Phase 1.
2. Dev two-port (3000) preserved alongside prod one-port.
3. Every hardening change ships with a user-facing error/fallback, not silent failure. All 12 capabilities (§5) must survive.

---

## 2. Existing Repository and Backup Status

**Verified read-only 2026-11-06:**

| Item | State |
|---|---|
| Root repo | **No root `.git`** — `Test-Path .git=False`, `git status` fatal. **No confirmed root repository.** |
| Nested repo | **`web\.git` exists** — branch `master`, 6 modified files (`app/page.tsx`, `next.config.ts`, `package-lock.json`, …), last commit `a1e78ef Initial commit from Create Next App` |
| Root `.gitignore` | Exists; ignores `.venv`, `project-alpha.db`, `uploads`, `node_modules`, `.next`, `out`, `.env` (good). **Does NOT ignore** orphan test DBs: `server\_approval_test.db` (135 KB), `_approval_test2.db`, `_code_test.db`, `_code_test2.db` |
| DB | `server\project-alpha.db` — **241,664 bytes**. No Alembic; `database.py:15-16` only `Base.metadata.create_all` |
| Prod build | `web\out\index.html` exists (frontend prod build present). No Alembic, no tests (`server\tests\` absent). |
| Governance gap | `C:\Users\Aarav Arora\Desktop\AI_Experiments\Maus\Company\QA_STANDARDS.md` **not found** — QA review used `ENGINEERING_STANDARDS.md` §§7,12 + Phase 0 criteria. Flagged for CEO: missing QA standards file is itself a governance gap. |

**Safe version-control baseline (Engineering WP9 — BLOCKER, do first):**
1. `git init` at project root; local `git config` only (no global changes).
2. **Add:** `.gitignore`, `README.md`, `start.bat`, `start.ps1`, `build.bat`, `package-lock.json`, `server\requirements.txt`, `server\.env.example`, all `server\app\**\*.py`, `web\package.json`, `web\next.config.ts`, `web\app`, `web\components`, `web\lib`.
3. **Never add:** `.venv/`, `node_modules/`, `.next/`, `out/`, `*.db`, `.env`, `uploads/`, `server\_*.db`.
4. Fix `.gitignore`: add `server/_*.db`, `server/*.db-journal`, `server/*.db-wal`.
5. Nested `web\.git`: **keep as-is for Phase 1**, document in this plan; commit `web/` files at root and let nested `.git` remain as documented nested repo (Phase 2 decides merge/submodule). Do NOT delete `web\.git` without verifying `web\` files captured — safer to keep+document.
6. **DB backup before any migration (Engineering + QA both require):** `Copy-Item server\project-alpha.db backup-YYYYMMDD-HHMM\project-alpha.db` + `sqlite3 .dump` fallback; record size 241,664 bytes + `SELECT count()` per table (projects/nodes/edges/memories). Restore drill: copy backup to temp, open, row counts match.

**Baseline acceptance (QA WP9):** `git status` clean after baseline commit; `git check-ignore` confirms DB/`.env`/`out` ignored; restore drill report with sizes+counts. **Reject any implementation before baseline commit.**

---

## 3. Work Packages

### WP9 — Repo + Backup Baseline [BLOCKER]
See §2 above. Files: create root `.git\`, edit `.gitignore`, document nested-repo decision (this file). Deps: none. Risks: committing `web\out` bloat; committing secrets if `.env` missed. Rollback: `git reset --soft HEAD~1`; DB restore = overwrite sqlite file.

### WP5 — Automated Testing Infrastructure [BLOCKER, before schema/auth]
- **Files (new):** `server\tests\conftest.py`, `server\tests\test_auth.py`, `test_uploads.py`, `test_projects.py`, `test_approvals.py`, `test_reminders.py`, `test_import_export.py`, `test_study.py`; `server\pytest.ini`; add `pytest`+`httpx` to `requirements.txt`.
- **Approach:** `conftest.py` fresh engine per module, `Base.metadata.create_all`, minimal Project/Node fixtures, override `get_db`, `TestClient(app)`. Isolated temp SQLite per test (`tmp_path`/`:memory:`), **never touch `project-alpha.db`**. One happy + one failure path per Product 12-capability table (Brain Dump rollback, import rollback mandatory).
- **Deps:** WP9 baseline commit.
- **QA gate:** `pytest -q` **exit 0 AND explicit pass count** (≥20 tests: auth, uploads, approvals, import, delete, reminders, study SM-2). Zero tests on main = automatic reject. No mock-only pass — real DB + real router tests.
- **Rollback:** Delete `server\tests\` — no prod impact.

### WP1 — Security / CORS Hardening [Must]
- **Files:** `server\app\main.py` (CORS + deps), **new** `server\app\security.py` (Bearer dep), `web\lib\api.ts` (inject `Authorization` header).
- **Approach (Research-verified):** Replace `allow_origins=["*"]` with explicit `["http://127.0.0.1:3000","http://localhost:3000","http://127.0.0.1:8000","http://localhost:8000"]`, explicit methods `["GET","POST","PATCH","DELETE","OPTIONS"]`, headers `["Content-Type","Authorization"]`, keep `allow_credentials=True`. Add `Depends(APIKeyHeader/HTTPBearer)` on all 15 routers except `/api/health` (health → minimal `{"status":"ok"}`, strip `get_provider_info()/coding_provider_info()` leak at `main.py:50-52`). Token from settings `API_TOKEN` (auto-generated first run, launcher-injected; **no login UI**, preserve zero-config). Keep `127.0.0.1` bind in `start.bat`/`start.ps1`/`build.bat`. One-port prod needs no CORS; keep CORS only for dev two-port.
- **Deps:** WP7 (settings token), WP5 (auth tests).
- **QA missing cases — must cover:** Disallowed-origin preflight with credentials **must fail**; `*`+credentials combo explicitly tested; unauthenticated request to **every** router → 401/403 not 200; health minimal shape; WebSocket/static-serve (`main.py:57-63`) must not bypass auth; CSRF/token handling if cookie vs header chosen.
- **Product regression risk:** Breaking 3000/8000 two-port vs 8000 one-port; `api.ts` header omission breaks all calls.
- **Tests:** Allowed origin succeeds, disallowed rejected, no-token 401 on every router, token 200, health minimal.
- **Acceptance:** Zero `allow_origins=["*"]` with credentials (grep); all destructive/coding endpoints require auth; health test green; both dev+prod loads verified.
- **Rollback:** Revert `main.py` CORS block + remove `security.py` dep.

### WP2 — Upload Security + Secret-Ingestion Prevention [Must]
- **Files:** `server\app\routers\attachments.py`, `server\app\services\attachments.py`, `web\components\AttachmentManager*` (verify download UX).
- **Approach:** Remove `.env,.gitignore,.dockerfile,.makefile` from `TEXT_EXTENSIONS` (`services\attachments.py:17-24`); add `DENY_EXTS={.env,.pem,.key}` + `Path(filename).name` check in `upload_attachment` and `get_attachment_contents`. Drop `image/svg+xml` from `IMAGE_TYPES` (`routers\attachments.py:19`) — SVG is download-only, never inline. Sniff content via magic bytes instead of trusting `file.content_type` (`attachments.py:66`). Enforce `MAX_FILE_SIZE` before full-buffer `file.read()` (stream). `download_attachment` → `FileResponse(..., media_type="application/octet-stream", headers={"Content-Disposition":"attachment; …","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"})` for SVG/HTML. Core txt/md/csv/json flow unchanged (Research: `UploadFile` itself never validates type/size — custom checks required).
- **Deps:** WP5 (upload tests).
- **QA missing cases:** SVG `<script>` → attachment + CSP; spoofed mime (`.png` with HTML/JS) → content-sniff test; path traversal in filename; oversize >50MB rejected; `.env/.gitignore/*.pem/*.key/credentials.json` explicitly denied from AI context (not just `.env`); non-existent node → 404; `stored_name` remains uuid.
- **Tests:** SVG upload → attachment header; `.env` upload → rejected + `format_attachments_for_context` lacks secret substring; legit `.txt` round-trip OK.
- **Acceptance:** No bare inline `FileResponse`; `.env` absent from allowlist; tests green.
- **Rollback:** Revert two files; existing uploads unaffected.

### WP3 — Alembic Migration Infrastructure [Must]
- **Files (new):** `server\alembic.ini`, `server\alembic\env.py` (`target_metadata`, `render_as_batch=True`), `server\alembic\versions\0001_baseline.py`; edit `server\app\database.py:15-16` (gate `create_all` for fresh dev/test only); add `alembic` + `pydantic-settings` to `requirements.txt`.
- **Approach (Research):** `alembic init`, `env.py` with `target_metadata`, **`render_as_batch=True`** (or `op.batch_alter_table`) for any SQLite alter beyond `add_column` — SQLite has almost no `ALTER`; batch does copy-move-recreate + `INSERT…SELECT`. First migration **stamped/baselined against live `project-alpha.db`** (autogenerate on a **copy**, review by hand), not fresh `create_all`. Data-migration step needed for existing `is_active/is_read` values. Autogenerate optional; offline `--sql` optional.
- **Deps:** WP9 backup, WP5 migration test.
- **QA risks:** `create_all` masks drift; SQLite alter limits; must be reversible or snapshot-restored.
- **Tests:** `alembic upgrade head` on DB **copy** → row counts identical; `downgrade`/restore round-trip → counts match; `alembic check` clean.
- **Acceptance:** Migration committed; upgrade+restore on cloned DB proven with numbers; no `create_all` dependency for existing DBs.
- **Rollback:** DB file restore from WP9 backup; `alembic downgrade -1`.

### WP4 — Boolean + Timezone Schema Corrections [Must]
- **Files:** `server\app\models.py` (cols + `now()`), `server\app\routers\reminders.py`, `server\app\services\notifications.py`, `server\app\routers\notifications.py`, `server\alembic\versions\0002_bool_tz.py`.
- **Approach (Research):** `Reminder.is_active: Column(Boolean, default=True, nullable=False)`, `Notification.is_read: Column(Boolean, default=False)`, `read_at` replaces `is_read`-DateTime semantics; all `DateTime → DateTime(timezone=True)`, `now()=datetime.now(UTC)`; serializers `bool(...)` (replaces `is not None` at `models.py:302,320`). **Data migration (batch):** existing `is_active IS NOT NULL→True, NULL→False`; `is_read IS NOT NULL→True, NULL→False`; naive datetimes assumed UTC → attach tzinfo. Fix `reminders.py:51` filter to `is_active==True`, `notifications.py:134` to `is_read==False`. **Unify progress rounding** to single constant `round(...,3)` in `services\graph.py:compute_progress` (eliminates 2-vs-3 split at `graph.py:46` vs `projects.py:28,58,80`/`dashboard.py:68`). Do NOT rewrite whole ORM or upgrade SQLAlchemy 2.0→2.1 in Phase 1 (stay `>=2.0,<2.1`).
- **Deps:** WP3 baseline.
- **QA missing cases:** Data-mapping table required for datetime-vs-NULL-vs-bool rows; tz-aware `remind_at` with mixed naive/aware inputs; frontend `is_active` boolean contract must not flip. Regression: reminders double-fire/never-fire; notifications misread; `isoformat()` client break.
- **Tests:** Seed NULL/datetime/True variants → migrate → assert values + serializer JSON field-by-field; tz-boundary remind query; progress single-value check.
- **Acceptance:** Columns are `Boolean` (grep), `now()` tz-aware UTC, mapping documented, before/after JSON compared.
- **Rollback:** Alembic downgrade (document lossy edge: mapping back `IS NULL iff False`).

### WP6 — Query / Performance (N+1) [Must, low risk]
- **Files:** `server\app\routers\projects.py`, `server\app\services\graph.py`, `server\app\routers\dashboard.py` (+ indexes in migration if `EXPLAIN` needs).
- **Approach:** `list_projects` (`projects.py:12-30` per-project `query(Node)`) → `joinedload`/`selectinload` or `COUNT GROUP BY`; `graph.py:9-26,29-38` per-node `db.get()` loops → eager-load `edges_in.source`/`edges_out.target` or bulk `Edge` query per project; dashboard one `Node+Edge` fetch per project, compute blocked in Python.
- **Deps:** WP4 (so `is_active` filter correct).
- **Tests:** Query-count assertion via `event.listen(engine,"before_cursor_execute")` — 3 projects ≤ small bound (not 3+N); dashboard blocked set matches canvas.
- **Acceptance:** Query-count test green; 0-node/1-node/many-node progress equal across endpoints.
- **Rollback:** Revert query changes.

### WP7 — Configuration Validation [Must]
- **Files:** `server\app\config.py` (rewrite to `pydantic-settings BaseSettings`), `server\.env.example`, `server\start.py` if exists.
- **Approach (Research — official FastAPI Pattern):** `class Settings(BaseSettings): LLM_PROVIDER, GEMINI_API_KEY, GEMINI_KEYS: str, GEMINI_MODEL, GEMINI_EMBEDDING_MODEL, OLLAMA_*, CODING_PROVIDER, OPENCODE_*, DATABASE_URL, API_TOKEN, CORS_ORIGINS, MAX_UPLOAD_MB` with `SettingsConfigDict(env_file=".env")`; `@lru_cache get_settings()` + `Depends()` so tests override. Fail-fast on invalid types; **blank Gemini key → mock fallback (preserve)**; `OPENCODE_TIMEOUT` `Field(gt=0)`. Replaces 12 raw `os.getenv` keys (`config.py:7-33`). Needs `python-dotenv` (already present).
- **Deps:** WP5 (override).
- **QA cases:** Invalid `DATABASE_URL`, blank Gemini + `auto` → mock, oversized upload cap.
- **Acceptance:** Invalid config fails fast (test), valid boots, no raw `os.getenv` for critical keys (grep), `.env.example` == settings fields.
- **Rollback:** Revert `config.py` (defaults identical).

### WP8 — Logging / Error Handling [Must]
- **Files:** `server\app\main.py` (basicConfig, request-id middleware, global handlers), `server\app\llm\factory.py`, `server\app\llm\gemini.py`, `server\app\services\ai_service.py`, `server\app\services\memory.py`, `server\app\routers\dashboard.py`.
- **Approach:** Central `logging.dictConfig` (`%(asctime)s %(levelname)s %(name)s %(message)s`), `logger.warning/exception` on all silent excepts (list in Engineering report: `factory.py:24`, `gemini.py:44,100`, `ai_service.py:239,771,785,955,1036,1504`, `memory.py:68,105,124,167,180,211`, `dashboard.py:63-64`; keep `notifications.py:113` as template). Structured 500 JSON (no stack).
- **Deps:** WP7.
- **Tests:** Force failure path → log record asserted + no secret in logs; grep `except.*pass` = 0 in changed areas.
- **Rollback:** Remove middleware.

### WP9b — Delete + Import Hardening [Must]
- **Files:** `server\app\routers\projects.py`, `server\app\services\approvals.py`.
- **Approach:** `DELETE /projects/{id}` (`projects.py:84-91`) → stage `delete_project` approval (like `cleanup:94-106`), require `?confirmed=true` + auto backup export; `import_project` — guard `body.nodes` missing `id` (`projects.py:159` `spec["id"]`), validate `NODE_TYPES/STATUSES/RELATIONS`, transaction with rollback on partial failure (proves transactional claim, not assumed).

---

## 4. Task Dependencies

```
WP9 (baseline+backup) ──┐
                        ├─→ WP5 (harness) ──┬─→ WP1 (auth/CORS) ──┐
                        │                    └─→ WP2 (uploads) ────┤
                        └─→ WP7 (config) ────→ WP1 token final ────┤
                                                   WP3 (Alembic) ──→ WP4 (bool/tz) ──→ WP6 (N+1) ──→ WP8 (logging)
```

No WP may be implemented ahead of WP9+WP5+backup drill. WP3/WP4 require cloned-DB proof. WP1 requires WP7.

**Must vs Nice / Deferred (Research + Engineering):**
- **Must (block sign-off):** WP9 baseline, WP5 harness green, CORS `*` eliminated, auth on coding/delete/approval routers, SVG attachment-only, `.env` out of AI context, Alembic+bool/tz migrated on clone with count parity, progress single rounding, config validation boots, logging of except paths.
- **Nice / Phase 2:** Postgres+pgvector, PDF extraction (stays metadata-only), full OAuth2/JWT + user table, full `mapped_column` ORM rewrite, SQLAlchemy 2.1 upgrade (stay `>=2.0,<2.1`), coverage thresholds, kanban/voice/collab, `next start` prod (incompatible with static export — no Server Actions, no rewrites/headers, no default `next/image` loader).

---

## 5. File-Level Impact Assessment

| WP | Files to change (absolute from project root) |
|---|---|
| WP9 | Create root `.git\`; edit `.gitignore`; this plan |
| WP5 | **New** `server\tests\conftest.py`, `test_auth.py`, `test_uploads.py`, `test_projects.py`, `test_approvals.py`, `test_reminders.py`, `test_import_export.py`, `test_study.py`, `server\pytest.ini`; `server\requirements.txt` (+`pytest`,`httpx`) |
| WP1 | `server\app\main.py`; **new** `server\app\security.py`; `web\lib\api.ts` |
| WP2 | `server\app\routers\attachments.py`; `server\app\services\attachments.py`; `web\components\AttachmentManager*` |
| WP3 | **New** `server\alembic.ini`, `server\alembic\env.py`, `server\alembic\versions\0001_baseline.py`; `server\app\database.py`; `server\requirements.txt` (+`alembic`,`pydantic-settings`) |
| WP4 | `server\app\models.py`; `server\app\routers\reminders.py`; `server\app\services\notifications.py`; `server\app\routers\notifications.py`; **new** `server\alembic\versions\0002_bool_tz.py` |
| WP6 | `server\app\routers\projects.py`; `server\app\services\graph.py`; `server\app\routers\dashboard.py` |
| WP7 | `server\app\config.py`; `server\.env.example` |
| WP8 | `server\app\main.py`; `server\app\llm\factory.py`, `gemini.py`; `server\app\services\ai_service.py`, `memory.py`; `server\app\routers\dashboard.py` |
| WP9b | `server\app\routers\projects.py`; `server\app\services\approvals.py` |

**Product capability impact (Product Director — all 12 must survive):**

| # | Capability | Visible change | Post-fix acceptance |
|---|---|---|---|
| 1 | Brain Dump | None (filter must not strip dump text) | Paste → cards/links/estimates; failed AI → no orphans, clean error |
| 2 | Visual canvas | None (`ProjectAlpha*` internal only) | Drag/pan/zoom/edge/reload persist |
| 3 | Node dependencies | Progress ≤0.5% shift allowed (rounding unified) | A→B blocked until A done; dashboard % == sidebar % |
| 4 | AI chat | `.env`/SVG content absent → "file not available" | Legit `.txt` used in answer; `.env` absent, no error |
| 5 | Agent execution | None (token auto-injected) | Mock zero-key run → reply+saved; auto→OpenCode→LLM→mock fallback works |
| 6 | Approval workflows | None (auth protects queue, never replaces review) | Pending → Approve executes+result; Reject runs nothing |
| 7 | Memory | None (mock fallback kept) | Mock-mode save searchable; Gemini-key save same flow |
| 8 | Dashboard | Progress consistent | Blockers == canvas blocked; % == sidebar |
| 9 | Reminders | Same instant, new tz render | Fixed-time reminder same wall-clock after migration; dismiss/read persist |
| 10 | Study Mode | SVG download-only (shared allowlist) | Plan generates; legit material usable |
| 11 | Attachments | SVG/HTML download-only; `.env` rejected with message | `.txt` works; SVG downloads-not-inline; `.env` never in AI context |
| 12 | Import/Export | None (compat shim required) | Export→Import round-trip; pre-Phase-1 backup imports |

**Out of scope (do not creep):** PDF extraction (metadata-only), kanban/timeline/gantt/tree, reminder email/push/calendar, Postgres+pgvector, voice, collaboration, extra search. Judged only on the 12 above.

---

## 6. Security Threat Model

| Threat | Vector | Mitigated by |
|---|---|---|
| **T1 LAN/RCE** | CORS `*`+credentials, no auth → any origin calls `coding`, `approvals`, `projects` delete | WP1 explicit origins + Bearer dep on 15 routers + bind `127.0.0.1`; health minimal |
| **T2 Stored XSS** | SVG allowed, client mime trusted, inline `FileResponse` | WP2 magic-byte sniff, SVG download-only, `nosniff`+CSP sandbox, `application/octet-stream` |
| **T3 Secret exfil** | `.env` in `TEXT_EXTENSIONS` → `format_attachments_for_context` → AI prompts | WP2 denylist `.env/.pem/.key`, allowlist txt/md/csv/json only; WP7 typed settings |
| **T4 Oversize/DoS** | Full-buffer `file.read()` before size check | WP2 stream + `MAX_FILE_SIZE` before read; WP7 `MAX_UPLOAD_MB` validated |
| **T5 Irreversible delete** | Cascade delete, no approval/backup | WP9b approval-gated delete + auto export; WP9 DB backup |
| **T6 Config drift** | Raw `os.getenv`, unvalidated | WP7 `BaseSettings` fail-fast; `.env.example` == schema |
| **T7 Silent failure / info leak** | `except: pass`, health leaks provider/model/rotation state | WP8 logging + structured errors; WP1 minimal health |

---

## 7. Database Migration Strategy

- **Tool:** Alembic with `render_as_batch=True` (Research: SQLite batch mode = copy-move-recreate + `INSERT…SELECT`; required for anything beyond `add_column`).
- **Baseline:** Autogenerate on a **copy** of live `project-alpha.db`, hand-review, stamp as `0001_baseline.py`. `create_all` (`database.py:15-16`) kept only for fresh dev/test behind a guard — **never relied on for existing DBs**.
- **Bool/tz data migration (batch):** `is_active/is_read`: `IS NOT NULL→True, NULL→False`; naive datetimes assumed UTC → attach tzinfo (`DateTime(timezone=True)`, `datetime.now(UTC)`). Mapping table documented in migration header; lossy edge (`IS NULL iff False` on downgrade) documented.
- **Clone proof (QA hard block):** `upgrade head` on cloned DB → row counts identical (report numbers: projects/nodes/edges/memories); downgrade/restore → counts match; `alembic check` clean.
- **Backup prerequisite:** WP9 backup (file + dump + counts) before any migration; restore = overwrite sqlite file or `alembic downgrade -1`.
- **Stay on SQLAlchemy 2.0.x** (`>=2.0,<2.1`); no 2.1 upgrade, no full ORM rewrite in Phase 1.

---

## 8. Test Strategy

- **Harness (WP5, before WP1/WP3/WP4):** `pytest` + `TestClient`, isolated temp SQLite per test, fixtures for project/node/approval, `get_db` override. Research source: [FastAPI Testing](https://fastapi.tiangolo.com/tutorial/testing/) (requires `httpx`).
- **Coverage rule:** Each of Product's 12 capabilities needs ≥1 happy-path API test + ≥1 failure-path test (invalid input / not-found / rollback). Brain Dump + import rollback tests are **mandatory** (transactional claim must be proven).
- **Per-WP tests:**
  - **WP1:** Allowed/disallowed origin preflight, no-token 401 × every router, token 200, minimal health.
  - **WP2:** SVG attachment header, `.env` rejection + context-secret absence, legit `.txt` round-trip, oversize/traversal/404.
  - **WP3/WP4:** Clone upgrade/restore count parity; NULL/datetime/True seed-matrix → migrated values + serializer JSON field-by-field; tz-boundary remind query.
  - **WP6:** Query-count bound (no N+1), single rounding constant.
  - **WP7:** Invalid config fails fast; valid boots; mock fallback on blank Gemini key.
  - **WP8:** Failure path → log asserted, no secret in output; `except: pass` grep = 0.
- **Gates (QA, per WP):** (1) `pytest` **exit 0 + pass count** reported; (2) `py_compile`/`tsc --noEmit` exit 0; (3) grep acceptance (CORS, `.env`, `is_active` type, `except: pass`); (4) DB backup→change→restore drill on clone with count comparison. Any red = WP **Blocked**, not "complete with notes".

---

## 9. Regression Prevention Strategy

- Product P0: Zero-config `start.bat` flow, both ports, mock mode zero-key end-to-end (demo path), old `project-alpha.db` data opens identically — all verified after each WP (Research: keep `output:"export"` → `out/` → FastAPI `StaticFiles`; **no `next start`, no SSR/ISR/middleware** — [Next.js Static Exports](https://nextjs.org/docs/app/guides/static-exports)). Security headers live in FastAPI, not Next.
- QA: No WP passes on green unit tests alone — cross-cutting 12-capability suite + rollback test per WP. `web\out` freshness and runtime (uvicorn never run during planning) must be stated as unverified, not assumed.
- Research version freeze: FastAPI `>=0.115`, SQLAlchemy 2.0.x, Next 16.2.12, React 19.2.4 — **no major upgrades in Phase 1**. Embedding model names pinned in settings; vectors DB flagged migration-sensitive. (Gemini/Ollama `-2` continuity **not verified** — web search failed HTTP 402/429; providers stay optional with mock fallback.)

---

## 10. Rollback Procedures

| Change | Rollback |
|---|---|
| WP9 baseline commit | `git reset --soft HEAD~1`; DB = overwrite from backup file |
| WP5 tests | Delete `server\tests\` (no prod impact) |
| WP1 auth/CORS | Revert `main.py` CORS block; remove `security.py` dep |
| WP2 uploads | Revert `attachments.py` (router+service); existing uploads unaffected |
| WP3/WP4 migrations | Restore `project-alpha.db` from WP9 backup file; or `alembic downgrade -1` (documented lossy edge) |
| WP6 queries | Revert query changes |
| WP7 config | Revert `config.py` (defaults identical) |
| WP8 logging | Remove middleware |
| WP9b delete/import | Revert `projects.py`/`approvals.py` |

---

## 11. Acceptance Criteria (Phase 1 sign-off)

**All must be true; any false = Phase 1 not complete:**

1. Root repo baseline commit exists; `git status` clean; DB/`.env`/`out` ignored; nested `web\.git` decision documented. ✓ WP9
2. `pytest` exit 0 with reported pass count (≥20, real DB+routers, zero tests = reject). ✓ WP5
3. Grep: zero `allow_origins=["*"]` with credentials; all coding/delete/approval routers require auth; health minimal; both dev+prod load. ✓ WP1
4. SVG downloads (not inline) with CSP/`nosniff`; `.env` absent from allowlist + rejected; legit `.txt/.md/.csv` context flow works. ✓ WP2
5. Alembic baseline + bool/tz migration proven on cloned DB with **row-count parity reported as numbers**; columns are `Boolean`; `now()` tz-aware UTC; progress single rounding. ✓ WP3+WP4
6. Query-count test green; progress equal across endpoints (0/1/many nodes). ✓ WP6
7. Invalid config fails fast (test); valid boots; no raw `os.getenv` for critical keys; `.env.example` == settings. ✓ WP7
8. Every previously-silent except logs; structured errors; no secret in logs. ✓ WP8
9. Delete approval-gated with auto backup; import validates + rolls back on partial failure. ✓ WP9b
10. All 12 Product capabilities pass happy+failure tests; zero-config launcher + mock mode + old data verified. ✓ §5

**QA hard blocks (any one stops implementation classification as complete):**
- Implementation before WP9+WP5+backup drill.
- Migration without cloned-DB upgrade/restore proof + count parity.
- "Localhost-only" auth claim without bind-address + unauthenticated-endpoint tests.
- Upload fix removing only `.env` string but leaving SVG-inline/mime-trust.
- Bool/tz fix without data-mapping table.
- `web\out` freshness / runtime silently assumed (uvicorn never run in planning — must be verified post-approval).

**Governance flag:** `QA_STANDARDS.md` missing from `Company\` — CEO to approve creating/adopting it, or formally accept `ENGINEERING_STANDARDS.md` §§7,12 as interim QA lens. Do not block Phase 1 planning on this, but record the decision.

---

## 12. Recommended Execution Sequence

1. **WP9** Repo baseline + DB backup/restore drill (BLOCKER)
2. **WP5** Test harness green (BLOCKER)
3. **WP1 + WP2** Auth/CORS + Upload hardening (parallel after harness; WP1 needs WP7 token)
4. **WP7** Config validation (before WP1 token final)
5. **WP3** Alembic baseline on clone
6. **WP4** Bool/tz migration on clone
7. **WP6** N+1 / rounding unification
8. **WP8 + WP9b** Logging + delete/import hardening
9. **Product-gap read-back:** 12-capability acceptance + zero-config + mock + old-data checks; explicit runtime verification (uvicorn + browser smoke in both ports).

Awaiting explicit CEO approval to proceed to step 1. No implementation has started.

---

### Research references (checked 2026-11-06, direct fetch)
- FastAPI CORS: https://fastapi.tiangolo.com/tutorial/cors/
- FastAPI Security / First Steps / Dependencies: https://fastapi.tiangolo.com/tutorial/security/ · /first-steps/ · https://fastapi.tiangolo.com/tutorial/dependencies/
- Alembic: https://alembic.sqlalchemy.org/en/latest/ · Batch: /batch.html · Autogenerate: /autogenerate.html
- SQLAlchemy 2.0 Declarative/Types: https://docs.sqlalchemy.org/en/20/orm/declarative_styles.html · /core/type_basics.html
- FastAPI Settings: https://fastapi.tiangolo.com/advanced/settings/ · Pydantic Settings: https://docs.pydantic.dev/latest/concepts/pydantic_settings/
- FastAPI Testing: https://fastapi.tiangolo.com/tutorial/testing/
- Next.js Static Exports: https://nextjs.org/docs/app/guides/static-exports
- Web search unavailable (HTTP 402/429) — citations are live docs, not snippets. Gemini/Ollama embedding continuity (`gemini-embedding-001` vs `-2`) **not verified** — pinned as-is, mock fallback retained.

### Unverified (READ ONLY — no files modified, no packages installed, no code executed)
Runtime (uvicorn), live LLM/OpenCode, `.env`/DB contents, `web\out` freshness beyond existence, `start.bat` runtime. All acceptance checks above are specifications for post-approval QA, not results.
