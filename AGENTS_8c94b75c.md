# AGENTS.md

Guide for AI agents and developers working on NEXTGEN. **Continue from [PLAN.md](./PLAN.md)** — Milestone 1 is complete; Milestone 2 has Normal Chat live through OpenRouter's free router.

## Product rules (non-negotiable)

- Never show an AI answer that didn't come from a real provider. Providers are "Checking…", "Connected", "Not configured" or "Connection error" from the server status; send buttons are disabled with a reason.
- Never put API keys in client code, `VITE_*` vars, or browser storage. All provider calls happen in server routes.
- Use the original logo at `public/brand/nextgen-logo.png` unchanged (sha256 `3103891d…64a5`). Don't filter, crop, recolor, round, or pass it through the image CDN. Glows go on a separate layer (`src/components/Logo.tsx`).
- Auto is a routing rule, not a model. Don't label it as connected.
- Don't claim web browsing, image generation, or unsupported file formats.

## Architecture

| Path | Purpose |
| --- | --- |
| `src/routes/__root.tsx` | HTML shell, meta/viewport (safe areas, keyboard resize), fonts, manifest, `ThemeSync`, `Splash` |
| `src/routes/index.tsx` | Home (redirects to `/welcome` until onboarding is done) |
| `src/routes/welcome.tsx` | Onboarding: guest mode, sign-in explanation |
| `src/routes/chat.tsx` | Normal Chat (`?q`, `?tool`, `?id`, `?temp`) |
| `src/routes/compare.tsx` | Get Best Response (`?q`) |
| `src/routes/models.tsx` | Model picker (`?for=chat|best|synth`) |
| `src/routes/{tools,history,memory,settings}.tsx` | Remaining screens |
| `src/components/AppShell.tsx` | Header, bottom nav (mobile), side rail (≥lg), sticky footer slot |
| `src/components/ui.tsx` | Button, IconButton, Card, StatusPill, Notice, EmptyState, Toggle, Segmented, Row |
| `src/components/Composer.tsx` | Multiline composer + attachment validation/previews |
| `src/config/models.ts` | Provider & model catalog (configuration, not availability) |
| `src/config/tools.ts` | Tool presets and their requirements |
| `src/lib/connection.ts` | Provider availability, read from `GET /api/status` (boolean per provider, never the key) |
| `src/lib/chat-shared.ts` | Limits, error codes and user-safe messages, SSE format. Shared by browser and server, no framework imports |
| `src/lib/chat-client.ts` | Browser streaming client for `POST /api/chat` (maps every failure to a ChatError code) |
| `src/lib/conversation-merge.ts` | Pure conversation upsert: one record per id, title from the first question |
| `src/server/openrouter.ts` | OpenRouter adapter: the only place that knows the wire format. Holds the free-model constant |
| `src/server/chat-request.ts`, `src/server/chat-handler.ts` | Request validation; streaming handler with timeouts and cancellation |
| `src/server/env.ts` | Reads `OPENROUTER_API_KEY` on the server only |
| `src/routes/api/chat.ts`, `src/routes/api/status.ts` | Server routes. Server modules load inside the handler so they stay out of the browser bundle |
| `tests/` | `pnpm test` (Node test runner, runs the server handler against a fake OpenRouter) |
| `src/lib/store.ts` | localStorage-backed app state via `useSyncExternalStore` |

## Conventions

- Styling: Tailwind utilities backed by tokens in `src/styles.css` (`@theme static`). Use `ng-*` colors, `rounded-control/card/chip`, `shadow-card/glow-*`. Don't introduce raw hex colors in components (provider accents in the catalog are the exception).
- Touch targets ≥ 44px (`size-11`, `min-h-11/12`). Text ≥ 0.68rem only for metadata.
- Don't nest `<button>` inside `<Link>`; style the Link (see `iconButtonClass`).
- Search params are validated per route with `validateSearch`.
- Back buttons use `router.history.back()` so they match the Android back gesture.
- State reads use `useAppState()`; writes use the action helpers in `store.ts`. Server render uses defaults; guard client-only UI with `useHydrated()`.

## Rules for model access

- Every chat request uses `FREE_ROUTER_API_MODEL` (`openrouter/free`), defined once in `src/config/models.ts`. Don't add paid models, fallback lists or automatic retries.
- The server rejects a `model` field from the browser. Don't relax that.
- A model counts as available only when its provider is connected (`isModelAvailable` in `connection.ts`).

## Next steps

Netlify AI Gateway for OpenAI, Anthropic and Gemini (add a second adapter next to `openrouter.ts`). Get Best Response fan-out. Attachment analysis. Server-side rate limiting.
