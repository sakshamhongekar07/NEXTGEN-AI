# NEXTGEN AI

**Your Universe of Artificial Intelligence.**

NEXTGEN AI is a full-stack multi-provider AI model hub built with React, TypeScript, Tailwind CSS, Express, Google Gemini, OpenRouter, Firebase Authentication, and Cloud Firestore.

## Features

- **Unified Streaming AI Chat**: Multi-turn conversations with real-time Server-Sent Events (SSE) streaming, Stop generation, Regenerate, Copy, Edit & Resend, inline conversation renaming, and deletion.
- **Multi-Provider Architecture**:
  - **Google Gemini** (`gemini-4-hydrogen` default, `gemini-3.1-flash-lite`, plus optional paid-tier Gemini 4 models) via server-side `@google/genai`.
  - **OpenRouter** adapter with live catalog discovery (`/api/models`), verified pricing labels, and streaming completions.
- **8 Productivity AI Tools**: AI Writing Studio, AI Coding Workbench, AI Summarizer, AI Translator, AI Brainstorming, AI Research Brief, Document Analysis, and Image Understanding.
- **Document & Image Support**: Upload PDF, TXT, and Markdown files (up to 10 MB) with server-side text extraction, and PNG, JPG, JPEG, or WebP images (up to 8 MB) for multimodal inspection.
- **4 Complete Themes**: Midnight, Aurora, Pure Light, and Lavender Light.
- **Guest Mode & Optional Google Sign-In**: Chat immediately without an account (stored locally on your device), or sign in with Google to sync history and preferences to Cloud Firestore—with one-click guest-to-account migration.
- **Session-Only BYOK**: Connect an OpenRouter or personal Gemini key in Settings; keys are validated server-side and kept strictly in volatile server session memory (never persisted to Firestore, localStorage, or URLs).

## Environment Variables

See `.env.example`:

- `GEMINI_API_KEY`: Server-side Google Gemini API key (automatically injected in Google AI Studio).
- `OPENROUTER_API_KEY`: Optional server-side OpenRouter key.
- `APP_URL`: Deployed application URL.

## Local Development & Verification

```bash
npm install
npm run dev
```

Run tests, typecheck, and production build:

```bash
npx tsx --test tests/core.test.ts
npm run lint
npm run build
npm start
```
