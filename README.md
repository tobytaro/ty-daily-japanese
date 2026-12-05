# T.Y.’s Daily Japanese

A personal Progressive Web App (PWA) for T.Y.’s daily Japanese reading, designed for comfortable reading and listening on iPhone, iPad, Mac, and foldable dual-screen devices. Content, images, and audio are stored in a Google Drive folder and served through server-side Vercel API routes.

## Features

- **Today view (`/`)**: Displays the latest daily Japanese edition with `<ruby>`/`<rt>` furigana, Chinese translations (edition title, article titles, and per-paragraph translations), article images, vocabulary with readings, grammar notes, sources, and a collapsible sticky bottom audio player.
- **Google Drive–backed Vercel API routes**:
  - `GET /api/index` → loads `index.json` from the root Drive folder (`Cache-Control: public, max-age=60, stale-while-revalidate=300`).
  - `GET /api/day/[date]` → loads `YYYY-MM-DD/day.json` from Drive (`Cache-Control: public, max-age=60, stale-while-revalidate=300`).
  - `GET` / `HEAD /api/audio/[date]/[filename]` → streams audio from `YYYY-MM-DD/<filename>` in Drive with `Accept-Ranges: bytes` and HTTP `206 Partial Content` Range support.
  - `GET` / `HEAD /api/image/[date]/[filename]` → streams article images from `YYYY-MM-DD/<filename>` in Drive with appropriate `Content-Type` and cache headers.
  - All folder and file lookups resolve dynamically by name under `DRIVE_FOLDER_ID`; the browser never contacts Google Drive directly.
- **Furigana & Chinese translations**: Renders `<ruby>`/`<rt>` annotations from sentence `ruby` tokens when token text concatenates cleanly to `sentence.text`, with generous line-height and paragraph-by-paragraph Chinese translations.
- **Sentence-synced audio**: Highlights the active sentence text and scrolls it into view as audio plays when real timestamps exist. Tapping any timed sentence seeks to it and starts playback.
- **Playback speed control**: `0.75×`, `0.9×`, `1.0×`, `1.1×`, and `1.25×` via HTML `<audio>` `playbackRate`, persisted in `localStorage` (`ty-daily-japanese:playback-rate`). Player defaults to collapsed.
- **Graceful audio states**:
  - Missing audio: text renders normally and the player shows `"Audio not yet available."` with playback controls disabled.
  - Audio without timestamps: plays normally and skips sentence highlighting rather than inventing timings.
- **Archive (`/archive`)**: Lists all published editions newest first, opening each in the same reader (`/day/YYYY-MM-DD`).
- **PWA & dual-screen layout**: Uses `<audio playsInline>`, Media Session API metadata/controls, safe-area inset handling, `black-translucent` Apple status bar, two-pane crease-clear layout on wide displays (`>= 820px`), compact short-viewport breakpoints (`640px` / `460px`), and Workbox caching for app shell + JSON API routes (no audio precaching).

## Environment Variables (Vercel)

Configure these environment variables in Vercel (see [`.env.example`](./.env.example); never commit secrets):

- `DRIVE_FOLDER_ID` *(required)*: Root Google Drive folder ID (no hardcoded default).
- Either:
  - `GOOGLE_SERVICE_ACCOUNT_JSON` (raw or base64-encoded service account key JSON), **or**
  - `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY` (with `\n` newlines).

Share the root Google Drive folder (`TY Daily Japanese`) with the service account’s `client_email` as **Viewer**.

## Run Locally

```bash
npm install
npm run dev
```

## Typecheck & Build

```bash
npm run typecheck
npm run build
```

## Google Drive Folder Layout

```text
TY Daily Japanese/ (<DRIVE_FOLDER_ID>)
├── index.json                  # { "days": [{ "date", "title", "translation?", "topics?" }] }, newest first
└── YYYY-MM-DD/
    ├── day.json
    ├── <article-id>.mp3        # optional audio
    └── <article-id>.jpg        # optional image
```
