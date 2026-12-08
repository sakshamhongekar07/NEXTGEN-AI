# NEXTGEN roadmap

NEXTGEN is a mobile-first AI assistant: Normal Chat with one model (or Auto routing), and **Get Best Response**, which sends one prompt to several models and synthesizes a combined answer. The product is delivered in milestones so each one ends with something usable and honest — no screen ever shows an AI answer that didn't come from a real provider.

## Milestone 1 — Product surface ✅ (done)

Branded app shell with the original logo, design tokens, splash, welcome/onboarding (guest mode), Home, Normal Chat, Get Best Response, model catalog and selection, Tools, History, Memory and Profile & Settings. Settings, model choices and memories persist locally. Every provider reports **Not connected** and send buttons stay disabled with an explanation.

Stub boundary: `src/lib/connection.ts` (`BACKEND_READY`, `CONNECTION_STATUS`) is the only place that decides availability.

## Milestone 2 — Real Normal Chat with one provider

**Status: Normal Chat works through OpenRouter's free router.** Done: `POST /api/chat` streams replies, `GET /api/status` reports configuration (boolean only), stop and retry, saved conversations with follow-ups, and free-only enforcement on the server. Still to do: the provider adapter interface and Netlify AI Gateway, which are listed below.

- Server route `POST /api/chat` with a provider-agnostic adapter interface (`src/server/providers/*`), driven by `src/config/models.ts`. *(OpenRouter adapter is in `src/server/openrouter.ts`; the interface split is still to do.)*
- First provider via **Netlify AI Gateway** (OpenAI / Anthropic / Gemini work with no user-managed keys); optional own keys via `OPENAI_API_KEY` etc. *(Not started.)*
- `GET /api/status` returns which providers are configured (booleans only) → replaces the stub in `connection.ts`. *(Done for OpenRouter.)*
- Streaming (SSE), stop, retry after error, markdown + highlighted code. *(Done. Regenerate and edit-and-resend are still to do.)*
- Auto routing implemented server-side using the rules in `AUTO_RULES`. *(Auto currently means the free router, the only available model.)*
- Request validation (zod), body-size limits, timeouts, error mapping (missing key, invalid credentials, rate limit, insufficient credit, outage) without leaking internals.
- Conversations saved locally with titles and timestamps; temporary chats skip saving. *(Done.)*

## Milestone 3 — Get Best Response

- `POST /api/compare` fans the prompt out to selected models in parallel with per-model timeouts; each answer streams into its own card.
- Per-model retry, partial-result and timeout states; failed models are labelled, never filled in.
- `POST /api/synthesize` uses the chosen synthesis model to list agreement/disagreement and write one answer.
- Cost estimate panel before running (from a pricing table in config, labelled as an estimate).
- Copy, save to history, and share (Web Share API) for the final answer.
- Single-provider fallback that offers Normal Chat.

## Milestone 4 — Attachments, tools, memory in prompts

- Images sent to vision-capable models only; server re-validates type/size.
- Document analysis: text extraction for TXT/MD/PDF on the server; files kept in memory per request, not stored.
- Tool presets wired into the system prompt; memory + response preferences included when enabled.
- Optional server-side rate limiting per client (Netlify Blobs counter or edge function).

## Milestone 5 — Accounts & sync (optional)

- Netlify Identity sign-in; conversations and memories in Netlify Database with per-user authorization checks on every query.
- Migration of local data into the account; delete-account and delete-data controls.

## Milestone 6 — Hardening, deployment, Android

- Tests (vitest) for model routing, request validation, error mapping and the local store.
- Phone-viewport QA on all screens, security pass (no secrets in client bundle, headers/CSP).
- Self-host fonts, add a service worker for offline shell.
- Android packaging via **Trusted Web Activity** (Bubblewrap) pointing at the Netlify site — the app relies on server routes, so a TWA keeps one codebase and secure server-side AI calls. Capacitor is the alternative if native plugins become necessary.
- Assets needed: 512×512 icon and adaptive-icon foreground from a high-resolution original logo, feature graphic, screenshots.
- Digital Asset Links file, signing key, AAB build, Play Console internal testing, privacy policy and Data safety form.
