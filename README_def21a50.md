# NEXTGEN

A mobile-first AI assistant. Chat with one model of your choice — or ask several models the same question with **Get Best Response** and get one combined answer.

NEXTGEN is a complete, clickable app. **Normal Chat is live** through OpenRouter's free model router (`openrouter/free`): replies stream in, you can stop or retry, and conversations are saved in this browser. Get Best Response and attachment analysis are not connected yet, and the app says so instead of showing a fake answer. See [PLAN.md](./PLAN.md) for the roadmap.

## Tech

- [TanStack Start](https://tanstack.com/start) (React 19, file-based routing, server routes) on Vite 7
- Tailwind CSS 4 with design tokens in `src/styles.css`
- lucide-react icons
- Netlify for hosting (and, from Milestone 2, server-side AI routes via Netlify AI Gateway)

## Run locally

```bash
pnpm install
netlify dev        # loads the Netlify environment, including OPENROUTER_API_KEY
```

`pnpm dev` runs Vite alone. It serves the UI, but chat needs the `/api/chat` server route, so use `netlify dev` for end-to-end testing.

Run the unit tests with `pnpm test`. They need Node 22.18 or newer, which runs TypeScript files directly.

Open the printed URL on a phone-sized viewport (Chrome DevTools device mode works well).

## Data storage

Until accounts exist, NEXTGEN runs in **local mode**: settings, conversations and memories live in the browser's `localStorage` (`nextgen:v1`). They don't sync between devices. Settings → Data & privacy offers export and deletion.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | **Required for chat.** Read only on the server by `POST /api/chat`. Chat always uses OpenRouter's free router; paid models are never selected. |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` | Planned. Not wired yet. |
| `OLLAMA_BASE_URL` | Planned. Not wired yet. |

Set them in the Netlify UI (Project configuration → Environment variables), then redeploy. Never put keys in source files or `VITE_*` variables. The browser only learns whether a key is configured (`GET /api/status` returns a boolean, never the key). A ChatGPT/Claude/Gemini consumer subscription does not include API credits.

Free-only protections: the server sends only the `openrouter/free` model, refuses any model field from the browser, has no fallback list, and never retries automatically. Watch your OpenRouter account for usage and limits.

## Deploy

The project is connected to Netlify through its Git repository: every push to `main` builds (`vite build`) and publishes `dist/client`. Deploy previews are created for branches.

## Android

Netlify hosting does not produce an APK/AAB. The planned route is a Trusted Web Activity wrapper (see PLAN.md, Milestone 6). The app already uses safe-area insets, a web manifest, history-based back navigation and a keyboard-aware viewport.

## Roadmap

1. ✅ Product surface and design system
2. ✅ Normal Chat with streaming via a secure server route (OpenRouter free router); Netlify AI Gateway and own provider keys are still to come
3. Get Best Response fan-out and synthesis
4. Attachments, tools and memory in prompts
5. Optional accounts and cloud sync
6. Tests, security review, Android packaging and Play Store release
