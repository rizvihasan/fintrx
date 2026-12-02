<div align="center">
  <img src="resources/icon.png" width="96" height="96" alt="FinTRX icon" />

  # FinTRX

  **Your money, on your device. Nowhere else.**

  A local-first personal finance tracker for Android and the web - no accounts, no cloud copy of your finances, and an AI you can ask about your own spending.

  [![Android build](https://github.com/rizvihasan/fintrx/actions/workflows/android.yml/badge.svg)](https://github.com/rizvihasan/fintrx/actions/workflows/android.yml)
  [![Release](https://img.shields.io/github/v/release/rizvihasan/fintrx?include_prereleases)](https://github.com/rizvihasan/fintrx/releases)
  [![Platform](https://img.shields.io/badge/platform-Android%20%C2%B7%20Web-14b8a6)](https://fintrx.vercel.app)
  [![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

  **[Download the Android app](https://github.com/rizvihasan/fintrx/releases/latest)** · **[Open the web app](https://fintrx.vercel.app)** · **[Privacy](https://fintrx.vercel.app/privacy)**
</div>

---

## The Android app

FinTRX is built phone-first. First open gives you a three-screen onboarding, then drops you straight into the app - no landing page, no sign-up, no website pretending to be an app. Every open after that goes directly to your money.

<p align="center">
  <img src="docs/screenshots/app-onboarding.png" width="200" alt="First-open onboarding" />
  <img src="docs/screenshots/app-home.png" width="200" alt="Home - greeting, balance, recent activity" />
  <img src="docs/screenshots/app-swipe.png" width="200" alt="Swipe a transaction to edit or delete" />
  <img src="docs/screenshots/app-add.png" width="200" alt="Add transaction sheet" />
</p>

**Install:** grab the APK from the [latest release](https://github.com/rizvihasan/fintrx/releases/latest), open it on your phone, and allow the install when Android asks. First launch walks you through three quick screens and you're in.

| | |
|---|---|
| **Bottom tab navigation** | Home, Activity, Ask AI, and Budgets, always a thumb-reach away |
| **Gesture-driven rows** | Swipe a transaction left to edit or delete - it tracks your finger, flicks open on a fast swipe, springs to rest |
| **Spring physics everywhere** | Tab transitions, staggered lists, count-up balances, a FAB that reacts to your touch |
| **Bottom-sheet forms** | Add or edit in a sheet that swipes away |
| **Haptics** | Taps, adds, and deletes you can feel |
| **No website chrome** | Hidden scrollbars, momentum scrolling, safe-area aware, themed status bar |

Signed release builds (a sideloadable APK and a Play-ready AAB) are produced by GitHub Actions on every push to `master`.

## The web app

The same tracker runs at **[fintrx.vercel.app](https://fintrx.vercel.app)** - the tracker itself lives at `/app`.

<p align="center">
  <img src="docs/screenshots/web-dashboard.png" width="640" alt="FinTRX web dashboard" />
</p>

On desktop you get a full dashboard - charts, budgets, transactions, and Ask AI side by side. On a phone-sized screen the web app adapts into the same mobile shell as the native app. Data is stored per device, so your phone and laptop each keep their own books.

## Features

**Track**
- Income and expenses in INR with Indian spending categories
- Custom categories, or let the AI suggest one from your description
- Recurring monthly transactions for rent, salary, and subscriptions
- Monthly expense chart with income / expense / balance summaries

**Budget**
- Per-category monthly budgets
- Progress bars that turn red the moment you cross a limit

**Ask AI (on-device RAG, no API key)**
- Plain-language questions about your own money - "How much did I spend on groceries this month?"
- Retrieval-augmented: each transaction is embedded with a local sentence model (all-MiniLM-L6-v2, 384 dims, runs in the browser/app via ONNX/WASM), stored as vectors in IndexedDB, and searched with an in-memory cosine vector index. Only new or edited transactions are re-embedded.
- Answers are composed on-device from the retrieved transactions. No key, no server, no cost. The first question downloads the ~23 MB model once.
- Optional, opt-in: store your own OpenAI key in `localStorage` (`fintrx_openai_key`) to use OpenAI `text-embedding-3-small` embeddings and `gpt-4o-mini` answers, or set `fintrx_ollama_model` to answer with a local Ollama model. Not required, and not enabled by default.
- Monthly insights and category suggestion still use FinTRX's stateless Groq proxy (needs `GROQ_API_KEY` on the deployment).

Retrieval speed, measured (`npm test`, Node + ONNX runtime, 600 transactions): vector search p95 about 0.3 ms, query embedding p50 about 1 ms, end-to-end retrieval p95 about 2 ms, well inside a 50 ms budget. Browser WASM timings are slower; the test asserts the 50 ms budget on the Node run only.

**Own your data**
- Everything lives in your device's local storage (IndexedDB via Dexie)
- One-tap CSV export, any time
- No account system, no FinTRX server holding your data

## Privacy

Transactions, budgets, and categories never leave your device. FinTRX stores nothing server-side. Ask AI runs entirely on-device by default (local embeddings, local vector search). Only the optional insights and category-suggestion features, and Ask AI if you opt in to OpenAI, send a stateless request to an AI provider; that provider's privacy policy governs it and FinTRX retains nothing. Full text: [fintrx.vercel.app/privacy](https://fintrx.vercel.app/privacy).

## Tech stack

| Layer | Choice |
|---|---|
| App shell | Capacitor (Android), signed CI builds |
| UI | React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui |
| Motion | framer-motion (spring physics, gestures) |
| Data | Dexie (IndexedDB) - fully local-first |
| AI | On-device RAG: transformers.js embeddings (all-MiniLM-L6-v2), IndexedDB vectors, flat cosine index; optional OpenAI/Ollama; stateless Groq proxy for insights |
| CI/CD | GitHub Actions (signed AAB + APK), Vercel (web) |

## Project structure

```
src/
  components/
    native/        # the mobile app shell: tabs, sheets, swipe rows, screens
    ui/            # shadcn/ui primitives
  hooks/           # Dexie-backed data hooks
  lib/             # db (Dexie), ai client, platform (haptics, status bar)
  lib/rag/         # embedder, vector index, retrieval engine, answer composer, tests
  pages/           # web routes: landing, app, privacy
android/           # Capacitor Android project
api/               # stateless AI proxy (Vercel serverless)
.github/workflows/ # signed Android release builds
docs/screenshots/  # screenshots used in this README
```

## Develop

```bash
npm install
npm run dev            # web app at localhost:5173
npm test               # RAG retrieval tests + latency benchmark (downloads the model once)

npx cap sync android   # then open android/ in Android Studio
```

Ask AI works with no key. The Groq proxy (insights, category suggestion) needs `GROQ_API_KEY` in your Vercel (or `.env`) environment; without it those two features are unavailable.

## Release

Every push to `master` runs `.github/workflows/android.yml`: it builds the web bundle, syncs Capacitor, and assembles a signed release AAB and APK using the keystore stored in GitHub secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`). Publishing a GitHub release attaches those artifacts.

## Roadmap

- Home-screen widget (balance at a glance)
- Encrypted backup / restore between devices
- Google Play listing (signed AAB already builds)
- iOS via the same Capacitor shell

## Contributing

Issues and PRs are welcome. Keep the privacy model intact: finance data stays on-device, and any network feature must be stateless.

## License

[MIT](LICENSE) - use it, fork it, ship your own.
