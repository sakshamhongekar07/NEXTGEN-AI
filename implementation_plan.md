# NEXTGEN AI 3.5: High-Impact Feature Expansion & Workflow Upgrade

A cohesive expansion of NEXTGEN AI that elevates multi-model evaluation, live interactive creation, personalized AI workflows, and offline study capabilities while preserving the existing 8-theme glassmorphic interface, provider architecture, and owner-scoped cloud persistence.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> **Recommended Release Scope (Balanced Expansion)**
> Since no custom overrides were selected in the clarification step, this plan targets the **Balanced High-Impact Expansion (Recommended)** built around four tightly integrated capabilities plus one bonus offline study module. Review the items below and click **Proceed** to build as designed, or reply with any features you want added, removed, or re-prioritized:

- **1. Core AI Feature Suite (Recommended Bundle)**:
  - **Side-by-Side Model Arena**: Run two models simultaneously on one prompt with live synchronized streaming, tabular latency/character metrics, blind or revealed labels, and one-click winner promotion into the active thread.
  - **Live Interactive HTML / CSS / SVG Artifact Sandbox**: Preview front-end code blocks and SVG graphics generated in AI Chat or Canvas inside a hardened, sandboxed live viewport (`Desktop` / `Mobile` width toggle + one-click standalone HTML export).
  - **Offline Flashcards & Study Quiz Maker**: Generate active-recall study decks from any conversation or uploaded document while online, then study, flip cards, and track spaced-repetition mastery completely offline.
- **2. Workflow & Power-User Upgrades (Recommended Bundle)**:
  - **Custom AI Personas & Reusable `/` Slash Prompt Library**: Build reusable AI personas (role instructions, preferred model, tone accent) and trigger saved personal prompt snippets directly in the composer via `/` autocomplete.
  - **Split Chat + Canvas Co-Editing, Message Pinning & Thread Forking**: Dock Canvas beside active Chat on desktop viewports, pin key answers inside long conversations with a quick-jump index, and branch any message into a forked conversation.
- **3. Optional Companion Polish (Included Where Seamless)**:
  - **Hands-Free Continuous Voice Mode**: Optional auto-resume listening toggle inside Voice Studio / Live Voice after spoken replies finish.
  - **Shareable Conversation Snapshot Cards**: Clean visual export card for individual Q&A exchanges alongside existing Markdown/JSON export.

---

## 1. Overview & Core Concept

- **What It Does**: Transforms NEXTGEN AI from a single-stream chat and studio hub into a multi-model evaluation bench, interactive prototyping sandbox, and personalized workspace where prompts, personas, side-by-side documents, and study decks carry seamlessly across sessions.
- **Target Audience / Persona**: Developers, researchers, students, and builders who compare outputs across Gemini and OpenRouter models, preview generated UI snippets immediately, iterate on long-form specs beside chat, and review study notes on the go—even offline.
- **Key Value**: Eliminates copy-pasting between models, eliminates switching away from chat to test generated HTML/SVG layouts, turns buried answers in long threads into pinned/forkable building blocks, and gives offline PWA mode genuine everyday utility beyond minigames.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Side-by-Side Model Arena**:
   - Accessible from the main sidebar navigation and via a quick *"Compare in Arena"* action inside the chat header.
   - User picks Model A and Model B (across Gemini and OpenRouter, respecting existing paid-tier consent and key connection gates), optionally toggles **Blind Mode** (hides model names until a vote is cast), and submits a single shared prompt.
   - Two balanced columns stream responses concurrently using the glowing energy orb indicator per active pane, displaying live tabular elapsed seconds and character/token estimates.
   - Selecting **Prefer Left**, **Prefer Right**, or **Tie** records the preference locally/in telemetry and unlocks **Promote Winner to Chat**, which opens a real conversation pre-seeded with the winning prompt and response.

2. **Live Interactive Artifact Sandbox**:
   - Whenever an assistant message or Canvas document contains renderable web markup (`html`, `svg`, or standalone styled markup), an inline segmented toggle (`Code` | `Live Preview`) appears directly in the artifact header.
   - Clicking `Live Preview` renders the output inside a strictly sandboxed frame (`allow-scripts` only, isolated origin, theme-aware backdrop) with `Desktop` (`100%`) and `Mobile` (`390px`) viewport toggles, Console error capture strip, Open in Canvas, and Download `.html`.
   - Switching tabs preserves scroll and avoids re-executing scripts unless content changes.

3. **Custom AI Personas & `/` Slash Prompt Library**:
   - Located in an intuitive **Personas & Prompts** management drawer/tab inside Settings and reachable inline from the chat toolbar.
   - Users create Personas (name, short tagline, accent color from safe semantic tokens, default provider/model, optional system instructions) and reusable Prompt Snippets (short `/slug`, title, template body with optional `{{selection}}` placeholder).
   - Typing `/` at the start of the chat composer opens a keyboard-navigable floating command menu (`ArrowUp`/`ArrowDown`/`Enter`/`Esc`) to insert saved prompts or switch Persona mid-workflow; active Persona appears cleanly in the top breadcrumb bar (`Workspace / Persona / Conversation`).

4. **Split Chat + Canvas, Thread Pinning & Forking**:
   - On desktop viewports (`>= 1280px`), clicking a Canvas toggle in the chat top bar slides open a resizable or balanced 55/45 **Split Chat + Canvas** workspace so users discuss edits on the left and refine the live Canvas document on the right simultaneously. Inside assistant message actions, *"Send to Canvas"* opens straight into split view without losing thread scroll.
   - Clicking **Pin** on any message toggles a lightweight right-edge / top-bar **Pinned Jump Index** showing message excerpts (`1-click smooth scroll` to exact message). Clicking **Fork from Here** clones messages up to that point into a new titled conversation branch linked visually in the header breadcrumb (`Forked from ...`).

5. **Offline Flashcards & Study Quiz Maker**:
   - Available from AI Tools / Sidebar Study Deck tab and directly from any chat thread or uploaded document via *"Create Study Deck"*.
   - Online: sends conversation/document context through structured JSON generation (`gemini-4-hydrogen` schema output) to produce clean question-and-answer flashcards with topic tags and difficulty. Users can also create/edit cards manually offline.
   - Offline & Online Study Mode: tactile 3D-feel flip card or multiple-choice quiz flow with `Again` / `Good` / `Easy` confidence buttons, progress counter, and spaced-repetition interval scheduling persisted locally and synced for signed-in accounts.

### Visual Identity & Theme Integration

- **Aesthetic Direction**: Refined dark-first glassmorphism across all 8 existing gradient themes (`Midnight Aurora`, `Cyberpunk`, `Obsidian`, `Emerald Galaxy` + 4 light themes `Crystal`, `Sunset`, `Arctic`, `Lavender Dream`), maintaining strict contrast and minimal visual noise.
- **Color Palette & Surface Hierarchy**:
  - Uses existing semantic design tokens (`--ng-surface`, `--ng-surface-2`, `--ng-border`, `--ng-text`, `--ng-text-muted`, `--ng-cyan`, `--ng-accent`, `--ng-success`, `--ng-warning`, `--ng-danger`) so every new feature automatically adapts when the user previews or switches themes.
  - Single-elevation surfaces (`1px` crisp borders, subtle backdrop blur, zero nested card-in-card shadows).
- **Typography & Metric Discipline**:
  - Clean display/UI sans pairings with balanced headings (`text-wrap: balance`) and scannable body copy (`12px–14px` dense grids, `14px–15px` chat prose).
  - Strict `tabular-nums` / monospace figures for Arena latency timers (`2.4s`), token counters, Study Deck mastery ratios (`14 / 20`), and Arena vote tallies so live streaming updates never jitter horizontally.
  - Single-line `whitespace-nowrap shrink-0` buttons, tabs, and action chips; metadata inline separators (`·`) instead of cluttered rounded pill badges.
- **Interactive Feedback & State Completeness**:
  - Every new view includes explicit **Empty**, **Loading / Streaming**, **Error + Recovery**, and **Success** states:
    - *Arena*: Loading state reuses the isolated glowing energy orb per streaming pane; disabled send state explains missing provider keys with a direct link to connect.
    - *Artifact Sandbox*: Captures iframe runtime errors into a dismissible inline alert bar rather than failing silently.
    - *Personas & Flashcards*: Clear empty-state templates (starter packs users can clone with one click) and subtle toast confirmations on save/fork/pin.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Strict Sandboxed Rendering (`<iframe>` with Restricted `sandbox`) vs Direct DOM Injection**
  - *Chosen Approach*: Render generated HTML/CSS/SVG inside an isolated `<iframe>` using `sandbox="allow-scripts"` (explicitly omitting `allow-same-origin`, `allow-top-navigation`, and `allow-popups`) with a strict Content Security Policy header meta tag inside `srcDoc`.
  - *Why*: Prevents AI-generated scripts or styles from accessing application auth tokens, Firebase sessions, local storage, or leaking CSS into the NEXTGEN shell.
  - *Alternatives Considered*: Direct DOM/Shadow DOM injection, which risks XSS execution against user credentials in the main origin.

- **Decision 2: Structured JSON Schema Generation (`gemini-4-hydrogen`) for Flashcard Decks**
  - *Chosen Approach*: Use server-side `@google/genai` structured `responseSchema` with `gemini-4-hydrogen` (default free verified Gemini tier) when generating study decks from chats or documents, with deterministic client validation before saving.
  - *Why*: Guarantees valid arrays of `{ front, back, hint, choices }` without brittle regex parsing, while allowing instant manual editing and 100% offline study afterward.
  - *Alternatives Considered*: Free-form Markdown parsing, which breaks when models vary formatting.

- **Decision 3: Dual Persistence Strategy (Guest Local Storage + Hardened Owner-Only Firestore Sync)**
  - *Chosen Approach*: Persist Custom Personas, Prompt Snippets, Pinned Message IDs, Conversation `forkedFromId`, and Study Decks in local storage for instant/offline guest access, and extend the owner-scoped Firestore schema and hardened security rules (following the strict key-allowlist, size-limit, and server-timestamp validation pattern) for signed-in cloud sync.
  - *Why*: Ensures offline study and prompt snippets work even without internet connectivity while keeping signed-in workspaces synchronized across devices securely.
  - *Alternatives Considered*: Local-only storage (loses cross-device sync for signed-in users) or cloud-only storage (breaks offline study and guest mode).

- **Decision 4: Sequential / Bounded Parallel Streaming in Model Arena**
  - *Chosen Approach*: Execute the two Arena model requests in parallel via independent `AbortController` streams against the existing chat streaming endpoint, updating telemetry independently and surfacing per-pane retry or fallback if one provider rate-limits.
  - *Why*: Preserves existing provider routing, session key headers, paid-model consent checks, and server rate-limiting without inventing a separate AI backend.
  - *Alternatives Considered*: Adding a brand-new multi-model batch endpoint, which would duplicate key resolution and error mapping logic.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Hierarchy

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          NEXTGEN AI Application Shell                   │
│  ┌─────────────────────┐  ┌──────────────────────────────────────────┐  │
│  │  Sidebar & Palette  │  │          Active Workspace Viewport       │  │
│  │  - Nav (Chat, Arena │  │                                          │  │
│  │    Studio, Study,   │  │  ┌────────────────────────────────────┐  │  │
│  │    Canvas, Settings)│  │  │ Top Bar: Breadcrumb + Persona Chip │  │  │
│  │  - Search & Filter  │  │  │ + Split Canvas / Pin Rail Actions  │  │  │
│  │  - Pinned / Forked  │  │  └────────────────────────────────────┘  │  │
│  │    Conversations    │  │                                          │  │
│  └─────────────────────┘  │  ┌──────────────────┬─────────────────┐  │  │
│                           │  │ Main Pane        │ Secondary Pane  │  │  │
│                           │  │ - Chat Stream    │ (Optional Split)│  │  │
│                           │  │   + Artifact Tab │ - Live Canvas   │  │  │
│                           │  │   + / Prompts    │ - Pinned Index  │  │  │
│                           │  │ - OR Model Arena │                 │  │  │
│                           │  │ - OR Study Deck  │                 │  │  │
│                           │  └──────────────────┴─────────────────┘  │  │
│                           └──────────────────────────────────────────┘  │
└───────────────────────────────┬──────────────────────┬──────────────────┘
                                │                      │
          ┌─────────────────────▼──────┐    ┌──────────▼─────────────────┐
          │   Unified State & Sync     │    │  Express API & AI Proxy    │
          │  - Guest Local Store       │    │  - Multi-Provider Chat SSE │
          │  - Offline Study Cache     │    │  - Structured Deck Route   │
          │  - Firestore Owner Sync    │    │  - Canvas AI Assist        │
          │    (Hardened Rules Gate)   │    │  - Key & Paid-Tier Guard   │
          └────────────────────────────┘    └────────────────────────────┘
```

### Data Model & State Entities

- **CustomPersona**: `{ id, ownerId, name, tagline, instructions, preferredProvider, preferredModelId, accentColor, createdAt, updatedAt }` — selectable per conversation or globally; overrides default system tone cleanly.
- **PromptSnippet**: `{ id, ownerId, slug, title, category, content, usageCount, createdAt, updatedAt }` — indexed for instant `/` slash filtering inside the chat composer.
- **StudyDeck & Flashcard**: `{ id, ownerId, title, sourceConversationId?, cards: [{ id, front, back, hint?, choices?, ease, intervalDays, nextReviewAt, lastRating }], createdAt, updatedAt }` — evaluated locally by pure TypeScript SM-2-lite scheduling logic (unit-tested) and synced when online.
- **Conversation & Message Extensions**:
  - Conversations gain optional `personaId` and `forkedFromId` / `forkedFromTitle` fields for lineage breadcrumbs.
  - Messages gain optional `pinned` boolean for instant jump-rail indexing, while Arena comparison votes are recorded in local telemetry/Arena session history.

### Interactive Component & State Mapping

- **Artifact Detector & Sandbox Previewer**: Parses fenced code blocks (`html`, `svg`, `htm`) per assistant message into safe `srcDoc` bundles, exposes isolated `postMessage` height/error reporting, and allows `Open in Split Canvas` or `Download HTML`.
- **Slash Command Autocomplete Overlay**: Listens for leading `/` in the composer, filters `PromptSnippet` entries case-insensitively on `slug` and `title`, handles keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`), and inserts template text at cursor.
- **Arena Dual-Stream Controller**: Dispatches two parallel SSE streams with independent cancellation tokens, enforces paid-model consent before firing either side, computes per-stream elapsed time and output length via `telemetryService`, and handles single-side failure gracefully without aborting the sibling stream.
- **Split Canvas & Pin Rail Coordinator**: Synchronizes desktop split layout (`Chat` + `Canvas` side-by-side) with automatic responsive fallback (full-screen drawer/tab switch on mobile/tablet), plus smooth-scroll refs keyed by `messageId` for pinned jump navigation.
- **Firestore Rules & Blueprint Update Sequence**: Updates the schema blueprint and hardened security rules (explicit key allowlists, field sizes, owner checks, and ESLint security audit) before deploying updated rules cleanly to Firestore.

### Key Sequences

1. **Prompt -> Slash/Persona -> Stream -> Sandbox**:
   - User types `/explain` -> selects snippet -> picks Persona -> sends prompt -> active instructions + custom prompt merge cleanly -> assistant streams response -> code block detected -> `Live Preview` tab appears inline -> user previews rendered widget safely or clicks `Open in Split Canvas`.
2. **Chat / Doc -> Study Deck -> Offline Review**:
   - Online user clicks `Create Study Deck` -> backend requests structured JSON flashcards from `gemini-4-hydrogen` -> deck validates and saves locally + syncs to Firestore -> later offline, user opens Study Decks, flips cards, logs confidence ratings, and updates spaced-repetition schedules with zero network dependency.
