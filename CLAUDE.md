# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Muninn: a personal AI task manager. FastAPI + pydantic-ai backend (SQLite via SQLModel), React 19 + Vite + TanStack Query frontend. Single user, deployed to a Hetzner box behind Caddy with basic auth.

## Commands

Backend and frontend are developed together via Docker Compose — the frontend dev server proxies API calls to `http://backend:8000` (a Docker-network hostname hardcoded in `frontend/vite.config.ts`), so `npm run dev` standalone outside Compose cannot reach the API.

```sh
docker compose -f docker-compose.dev.yml up   # backend on :8001, frontend on :5174, both with live reload/volumes
```

Backend only, without Docker (talks to `app.db`/`$DATABASE_PATH` directly):
```sh
uv run uvicorn main:app --reload
```

Frontend (from `frontend/`):
```sh
npm run dev      # vite dev server
npm run build    # tsc -b && vite build — use this to verify TS changes compile
npm run lint     # eslint .
```

There is no test suite (no pytest, no vitest/jest) anywhere in the repo. Verification is: `npm run build`/`tsc -b` for frontend changes, manual exercise of the running app for behavior — there's nothing automated to run instead.

Production image build/push/deploy (GHCR + Caddy) is documented in `README.md`; `deploy/` mirrors the root compose files for pull-only use on the server and must be kept in sync manually if the root files change.

## Backend architecture

**`main.py` is the entire API surface, twice.** Every domain operation (create/update/list a task, quest, skill, resource, GM note, etc.) is defined once as a REST endpoint (`@app.get/post/patch`) for the frontend and once as an `@agent.tool_plain` function for the pydantic-ai chat `Agent`, both thin wrappers that call into the same `dataaccess/*_access.py` classes. When adding an operation, check whether it needs both surfaces. The agent's tool docstrings and `static_prompt()` (top of `main.py`) are the actual product spec for how the AI should size rewards, use GM notes, etc. — read it before changing gamification or review behavior.

**Data layer is generic-class-based, not per-model boilerplate:**
- `models/base_models.py` defines `ItemFields` (id/title/text/timestamps) and `ActionableFields` (+ status/deadline/size/start_time/review fields) — the shared field set for Task/Quest/QuestLine. `energy` and `threat_level` are *not* shared: `energy` is declared only on `TaskFields` (task-only), `threat_level` only on `QuestFields` (quest-only — quest lines have neither).
- Each domain has a `*Fields` (SQLModel, used for create/patch payloads) and a DB model subclassing it (e.g. `models/task.py`), plus a `dataaccess/*_access.py` class subclassing the generic `ItemAccess[M, F]` / `ActionableAccess[M, F]` in `dataaccess/base_access.py`. Subclasses set `db_model`/`fields_model` class attributes; CRUD, filtering-by-status, and review helpers are inherited, not reimplemented per type.
- `_patch()` in `main.py` builds a fields-model patch from kwargs, dropping `None`s, so PATCH endpoints only touch fields actually sent.

**Status model** (`StatusType` in `base_models.py`): `available / active / tracked / done / evaluated` — no `todo`/`in_progress`. `tracked` is task-only; Quest/QuestLine use the narrower `ContainerStatusType` (no `tracked`), enforced via a field-type override on `QuestLineFields.status`. `done` = user marked it complete; `evaluated` = the nightly job confirmed it. `ActionableAccess.update` (`dataaccess/base_access.py`) stamps `completed_at` once and, whenever status lands on done/evaluated, calls `RewardAccess.grant_for_target` post-commit — this is the single hook point for reward granting, idempotent via a `granted_at` stamp on `Reward`.

**Two independent review tracks** — don't conflate them:
- *User review*: boolean `user_review_flag` + `user_review_text` + `last_user_review` on `ActionableFields`. Queue logic in `review.py` (`get_all_review_items`/`get_next_review_item_formatted`), driven from the frontend's Review page.
- *AI review*: GM notes (`models/gm_note.py`, `target_id` + `trigger_type` of `time`/`mark_done`/`review`) processed nightly by `jobs.py:run_nightly_review`. It also runs resource decay/replenishment first (isolated in a try/except so a regen bug can't block the review), flips done→evaluated, and ensures every unfinished task has a `regularcheckin` note. Triggered manually via `POST /jobs/ai-review` — the APScheduler cron wiring in `main.py` (`lifespan`) is commented out, not currently scheduled.
- `gmreview/scheduledreview.py` is dead code superseded by `jobs.py` — nothing imports it.

**Gamification** (`gamification.py` for pure math, `models/gamification.py` + `dataaccess/gamification_access.py` for persistence): Skills are grow-only XP tracks grouped into skill trees, which are grouped into character classes (`CharacterClass` — `class` is a keyword, so the model/table are `CharacterClass`/`characterclass` and the FK on `SkillTreeFields` is `character_class_id`). Each tier levels off the summed XP of the tier below it; levels are always *computed* from XP via a triangular curve (`level_for_xp`/`level_progress`), never stored, so the curve constants (`SKILL_LEVEL_BASE`/`TREE_LEVEL_BASE`/`CLASS_LEVEL_BASE`, each 10x the last) are freely tunable. A class with `unlocked_at = None` is known but not yet earned, and renders locked. Trees and skills can sit without a parent; `build_gamification_data()` (`main.py`) nests `classes > skill_trees > skills` and buckets the rest into `orphan_skill_trees`/`orphan_skills`.

**Level-ups are derived, not evented.** Each of the three tiers carries an `acknowledged_level` watermark; a level-up is pending whenever the computed level exceeds it, which `build_gamification_data()` collects into `pending_level_ups` (sorted smallest tier first). Because it's derived rather than fired at grant time, *every* path that raises XP is covered automatically — reward grants, trigger events, the nightly job, anything added later — and a level earned overnight still celebrates the next time the app opens. `LevelUpAccess.acknowledge` is the only thing that moves a watermark, monotonically; `POST /gamification/level-ups/ack` drives it and writes an Activity Log entry. The migration adds the column *nullable* purely so `database.py:_stamp_existing_level_watermarks` can spot rows that predate it and stamp them at their current level, rather than dumping a backlog of already-lived-through level-ups on the user. Resources are the only spendable currency and can optionally decay/replenish nightly toward a `default_amount` (`regen_amount`, fixed or proportional mode). Rewards attach to a task or quest via `target_id` and are granted through the status hook above, never by editing XP/amount directly — resources are deliberately *not* meant to be scarce (they reward everyday upkeep and sweeten unpleasant tasks; scale with unpleasantness, not size — see `static_prompt()`).

**`cache.py`**: `response_cache` is a hand-rolled in-memory cache keyed by chat "mode", invalidated wholesale by `response_cache.invalidate()`. Every mutating endpoint/tool calls this — if you add a new mutation, call it too or reads will serve stale cached agent responses.

**`database.py`**: no migration framework. Schema changes are hand-added to `_MIGRATIONS` (adds columns via `ALTER TABLE`) / `_DROPPED_COLUMNS`, applied idempotently on every startup against SQLite (`create_tables()`).

## Frontend architecture

TanStack Query for all server state; no other client state manager. Key pattern in `frontend/src/queries/actionables.ts`: API responses (snake_case, `*FromAPI` types) are converted to camelCase app types (`Task`/`Quest`/`QuestLine`) at the query boundary — everything past that translation works only with the camelCase shapes, never the `*FromAPI` ones. `frontend/src/mutations/actionables.ts` wraps raw `fetch` calls (no generated client) and invalidates both `actionablesKey` and `gamificationsKey` on any mutation that can move status to done, since that can silently grant rewards server-side.

The Character page (`frontend/src/components/character-page.tsx`, registered in `MODES` in `App.tsx`) is the read-only view of classes/trees/skills; `progress-page.tsx` is the *config* tab under Settings (hierarchy wiring + resource admin) and deliberately shows no levels. Shared level furniture (`LevelChip`/`XpBar`/`XpCount`) lives in `level-ui.tsx`. `level-up-overlay.tsx` is mounted once in `App.tsx` and reads `pendingLevelUps` straight off the gamification query — no separate fetch, so every existing `gamificationsKey` invalidation already delivers it — showing one celebration at a time, escalating by tier (skill: self-dismissing card; tree: modal; class: full-screen), and acknowledging on dismiss.

Completion rewards are surfaced via `frontend/src/components/reward-toast.tsx` (`RewardToastProvider`/`useRewardToast`, mounted once in `App.tsx`) — call `notify(title, item.rewards)` in a mutation's per-call `onSuccess` at each "Finish"/"Complete" button; it no-ops if there are no rewards. Reward line formatting (`+50 XP to Bravery`, etc.) is shared between the toast and the static badges in `reward-badges.tsx` via the `useRewardLines` hook — extend that hook rather than duplicating the skill/resource lookup.

Tailwind v4 is CSS-first (no `tailwind.config.js`) — custom keyframes/utilities go directly in `frontend/src/index.css`.

**Adding a new top-level API path means adding it to the proxy allowlist in `frontend/vite.config.ts`.** Unlisted paths are served the SPA's `index.html` by the dev server instead of reaching the backend, so `fetch` resolves 200 and the query dies on JSON parsing — looking like a backend error while the backend never sees the request at all. Production is a blanket `reverse_proxy` (see `Caddyfile`), so a missing entry is invisible outside dev.
