# Independent Codex Feishu Bot Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for inline execution. No delegation is authorized for this task. Steps use checkbox syntax for tracking.

**Goal:** Build an isolated, testable Codex bot revision from the approved review without changing the existing Claude bot.

**Architecture:** Start from upstream source 0.7.1 and locked dependencies. Add focused modules for model routing, media lifetime and durable pending state, integrated at the existing run-flow and channel boundaries. Run this checkout only through its own private runtime and supervisor.

**Tech Stack:** TypeScript, Node.js, Vitest, pnpm 10.33.0, PowerShell launch helpers.

**Spec:** <absolute-path>

## Global Constraints

- Keep the old bot, global package, credentials and processes untouched.
- Base: 0.7.1 / 589868119ce9a0a860aaf4936b5f9bac14e72681; locked @larksuite/channel 0.6.0.
- Default model gpt-6.1-sol; explicit per-chat deepseek-v4.1-flash; never silently change invalid model IDs to default.
- No live bot connection, autostart registration or billable model calls in this implementation turn.
- No Git commit/push. Test doubles for files, messages and agent processes must not contact Feishu.

## Task 1 — Baseline and patch preservation
**Files:** package.json, src/core/logger.ts, src/bot/channel.ts, patches/, tests/unit/core/, tests/unit/bot/.
- [x] Install locked dependencies without lifecycle scripts; run baseline tests/typecheck/build.
- [x] Add failing logger cycle/depth and final-reply fallback regressions.
- [x] Port bounded logger redaction, queued receipts and long streaming final-answer recovery. Inspect SDK business-code checks; patch through a version-controlled pnpm patch only if needed.
- [x] Verify exact regressions and syntax/build.

## Task 2 — Media correctness
**Files:** src/media/cache.ts, src/media/attachment.ts, src/agent/prompt.ts, tests/unit/media/cache.test.ts.
**Interfaces:** MediaCache.resolve(items, options) returns an array of results carrying a releasable active-file lease; release after the entire run. cacheTtlMs becomes an effective retention option.
- [x] Failing tests: 11 identical images survive, active A survives B eviction, TTL excludes leased files, download failure retains a rejection record, temporary failures leave no owned garbage.
- [x] Implement unique-content budgets, activity leases, serialized cache mutation, last-access tracking and safe expiration.
- [x] Retain original filenames/status in prompt; release leases in channel run finally; test multi-run interactions.

## Task 3 — Model routing and session boundaries
**Files:** src/agent/models.ts, src/agent/model-routing.ts, src/config/schema.ts, src/config/profile-schema.ts, src/policy/fingerprint.ts, src/policy/run-policy.ts, src/bot/run-flow.ts, src/bot/channel.ts, tests/unit/agent/model-routing.test.ts.
**Interfaces:** resolveModelRoute(profile, chatId?) produces explicit selection, model argument and route origin; preferences.chatModels is keyed by platform chat ID.
- [x] Failing tests: GPT default, DeepSeek chat override, absent chat follows default, malformed model rejected, custom valid ID does not fall back.
- [x] Resolve once from trusted chat metadata and pass it into run/session policy; include route/model in session compatibility and logs.
- [x] Verify argument forwarding using a fake CLI, without network/model inference.

## Task 4 — Durable pending queue
**Files:** src/bot/pending-queue.ts, src/bot/channel.ts, src/bot/scope.ts, tests/unit/bot/pending-queue.test.ts.
**Interfaces:** Optional journal retains queued vs running entries; only queued entries are restored automatically; running entries become visible interrupted notices. Reconnect transfers ownership in-process so it does not double-replay.
- [x] Failing tests: persistence before receipt, restart recovery, no replay of running changes, message ID deduplication, close preserves pending, reconnect ownership and bounded queues.
- [x] Implement atomic private journal plus a process-local shared queue registry; activate flush ownership after connection is ready; acknowledge batch completion in finally.
- [x] Verify with local temporary journals and deterministic callbacks.

## Task 5 — Independent setup and process lifecycle
**Files:** scripts/configure-codex-bot.ps1, scripts/start-codex-bot.ps1, scripts/stop-codex-bot.ps1, scripts/run-codex-bot.mjs, tests/unit/independent/, .gitignore, docs/LOCAL-CODEX.md.
- [x] Failing tests: launcher uses only this checkout/private home, signal/stop affects only owned child, crash backoff, configuration has fixed GPT plus chat route map, secrets stay out of Git.
- [x] Provide secure interactive credential setup and hidden launch/stop, separate logs/PID metadata; no autostart registration by default.
- [x] Verify lifecycle with a disposable fake child, not the old bot.

## Task 6 — Integration and delivery
- [x] Run new unit tests, full suite, typecheck, web/build, git diff --check, entry --version/--help.
- [x] Compare old runtime source/config digests and process identity against baseline.
- [x] Record shipped vs deferred review items, precise test counts and live prerequisites in docs/LOCAL-CODEX.md.

## Execution notes

Offline implementation tasks completed. Upstream Codex already has a dedicated final-message path, so final-reply regressions were verified without duplicating Claude-only fallback logic. Baseline platform failures are recorded separately; Windows applicable suite passed 706/706. Live credentials, event permissions and model inference intentionally await the user's new app. Hard download limits, tool wall-clock limits, advanced lark-cli identity and cross-bot workspace locking remain explicitly deferred in LOCAL-CODEX.md.
