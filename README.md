<div align="center">
  <h1>CM Waste to World</h1>
  <p><strong>A 3D eco-restoration hex-island web game that turns real-world waste sorting into an interactive island-building adventure.</strong></p>

  <p>
    <a href="#overview">Overview</a> •
    <a href="#screenshots">Screenshots</a> •
    <a href="#features">Features</a> •
    <a href="#tech-stack">Tech Stack</a> •
    <a href="#getting-started">Getting Started</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Three.js-0.182-000000?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js" />
    <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Node.js-24+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 24+" />
    <img src="https://img.shields.io/badge/Supabase-Cloud-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/Playwright-E2E-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Playwright" />
  </p>
</div>

## Overview

**CM Waste to World** gamifies proper waste sorting around Chiang Mai University (CMU) by rewarding players with Eco Points (EP) and Coins to spin for collectible 3D building cards and restore a barren hex-grid island into a thriving ecosystem. Players can start immediately as a guest in Local Demo mode (backed by Node.js SQLite) or connect to the Cloud Sandbox mode with Supabase username/password authentication, persistent cloud progression, and optional AI video verification via Google Gemini or OpenRouter.

## Screenshots

<div align="center">
  <img src="docs/screenshots/world-island.png" alt="3D Hex Island World with placed buildings" width="800" />
  <p><em>3D Hex Island World — restore tiles by placing, rotating, and customizing 3D buildings.</em></p>
</div>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/eco-spin.png" alt="Eco Spin Wheel" width="420" /><br />
      <em>Eco Spin Wheel with server-authoritative prize odds</em>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/card-collection.png" alt="Card Collection and 3D Previews" width="420" /><br />
      <em>16 Collectible Cards with interactive 3D model previews</em>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/screenshots/campus-waste-map.png" alt="CMU Campus Waste Bin Map" width="600" /><br />
      <em>Chiang Mai University Campus Waste Bin Finder (ILC &amp; CMU Food Center)</em>
    </td>
  </tr>
</table>

## Features

- **3D Hex-Grid Island Builder:** Interactive Three.js / React Three Fiber world featuring 16 custom-modeled 3D structures (from Pine Trees and Small Cabins to Chiang Mai landmarks like Lanna House, Tha Phae Gate, and Doi Suthep), 6 color palettes, 60° tile rotation, island expansion, and 3D scene PNG snapshots.
- **Eco Spin Wheel & Card Economy:** Server-authoritative probability wheel (30 EP per spin) awarding Coins, EP, Special Items (Lucky Tickets & Upgrade Hammers), and rarity-tiered building cards, paired with a card shop and upgrade system.
- **AI Waste Verification & Campus Bin Finder:** In-browser camera clip recording with FFmpeg audio/metadata stripping and optional AI verification (Google Gemini or OpenRouter), a bilingual (TH/EN) 4-bin waste sorting guide, and an interactive CMU bin map for the Innovation Learning Center (ILC) and Food Center with Google Maps directions.
- **Cloud Sandbox & Username/Password Auth:** Dedicated Supabase PostgreSQL schema (`supabase/migrations/`) supporting username/password cloud accounts, guest-to-account migration, row-level security, and cloud demo progression & economy.
- **Quests, Chiang Mai Passport & Social:** Daily, world, and travel quests with 7-day check-in rewards, Chiang Mai Passport landmarks, friend discovery, island visiting, shareable PNG island cards, and full Thai/English localization.
- **Server-Authoritative & Tested:** Transactional state mutations with idempotent receipts, SQLite local persistence (`node:sqlite`), embedded PostgreSQL tests via PGlite, and desktop/mobile Playwright E2E coverage.

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Frontend | React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4, Zustand, Lucide React |
| 3D Engine | Three.js, React Three Fiber (`@react-three/fiber`), `@react-three/drei` |
| Backend | Node.js 24 HTTP server (`server/index.mjs`), built-in `node:sqlite`, FFmpeg media normalization |
| Database / Auth | SQLite (Local Demo), Supabase PostgreSQL & Auth (Cloud Sandbox) |
| AI Verification | Google Gemini API & OpenRouter SDK (`@openrouter/sdk`) |
| Testing & Deploy | `node:test`, PGlite (`@electric-sql/pglite`), Playwright, Docker, Render Blueprint |

## Project Structure

```text
waste-to-world/
├── docs/screenshots/      # Portfolio screenshots
├── public/                # Static visual assets & game audio effects
├── server/                # Node.js API server, SQLite migrations, AI & auth modules, unit tests
│   └── migrations/        # Local Demo SQLite schema migrations
├── shared/                # Shared wheel odds, waste items, appearance & feature definitions
├── src/                   # React + TypeScript frontend
│   ├── engine/            # Three.js / R3F 3D Hex World, procedural card geometry & 3D preview
│   └── ...                # Views (World, Cards, Spin, Scan, Social, Campus Map, Auth)
├── supabase/              # Supabase config & ordered PostgreSQL cloud migrations
├── tests/                 # Playwright E2E test suites (desktop & mobile viewports)
├── Dockerfile             # Production container image (Node 24 + FFmpeg)
├── render.yaml            # Render Blueprint for cloud-sandbox deployment
├── DEPLOYMENT.md          # Production build & cloud deployment guide
└── P0-SANDBOX.md          # Cloud sandbox & staged AI verification guide
```

## Getting Started

### Prerequisites

- **Node.js** `>= 24.0.0` (uses built-in `node:sqlite`)
- **npm**
- A WebGL-capable browser
- *(Optional)* **FFmpeg** in `PATH` (only required for AI video clip verification)

### Installation

```bash
git clone https://github.com/thatthep123/waste-to-world.git
cd waste-to-world
npm ci
```

### Environment Variables

Local Demo mode works out of the box with zero configuration. For **Cloud Sandbox** or **AI Verification**, copy `.env.example` to `.env.sandbox` (gitignored) and populate only the values you need:

| Variable | Description | Example |
| :--- | :--- | :--- |
| `W2W_MODE` | Runtime mode (`local-demo` by default, or `cloud-sandbox`) | `cloud-sandbox` |
| `W2W_PORT` | Backend HTTP server port (`4173` in local demo, `4180` in sandbox) | `4180` |
| `W2W_SUPABASE_URL` | Supabase project URL (Cloud Sandbox) | `https://your-project.supabase.co` |
| `W2W_SUPABASE_PUBLISHABLE_KEY` | Supabase anon/publishable key (Cloud Sandbox) | `sb_publishable_...` |
| `W2W_SUPABASE_SERVER_KEY` | Supabase service role key (server-side verification only) | `sb_secret_...` |
| `W2W_ENABLE_REAL_VERIFICATION` | Enable real AI clip verification (`0` or `1`) | `0` |
| `W2W_VERIFICATION_PROVIDER` | AI verification provider (`gemini` or `openrouter`) | `gemini` |
| `GEMINI_API_KEY` | Google Gemini API key (server-side only, never exposed to client) | `your-gemini-key` |
| `OPENROUTER_API_KEY` | OpenRouter API key (optional staged probe) | `your-openrouter-key` |
| `W2W_OPENROUTER_MODEL` | OpenRouter model slug | `google/gemini-3.7-flash` |
| `W2W_FFMPEG_PATH` | Path to `ffmpeg` binary for video normalization | `ffmpeg` |

> **Security Note:** Never place API keys or Supabase server keys in frontend variables or commit `.env.sandbox`.

### Running Locally

**Development mode (Vite HMR + Node API):**

```bash
npm run dev
```

Open `http://127.0.0.1:5173` (Vite serves the frontend and proxies `/api` requests to the Node server on port `4173`).

**Production build (single-origin Local Demo):**

```bash
npm run build
npm start
```

Open `http://127.0.0.1:4173` (override port with `W2W_PORT`).

**Staged Gemini Verification Demo (port 4181):**

```bash
npm run build
npm run demo:gemini
```

### Running Tests

```bash
# Backend, SQLite, and embedded PostgreSQL (PGlite) unit & migration tests
npm test

# Playwright end-to-end tests (Desktop & Mobile viewports)
npm run test:e2e

# Optional OpenRouter API connectivity probe
npm run openrouter:check
```

For Docker and Render deployment instructions, see [DEPLOYMENT.md](DEPLOYMENT.md) and [P0-SANDBOX.md](P0-SANDBOX.md).

## Author & License

Built by **[Thatthep](https://github.com/thatthep123)**.  
Licensed under the MIT License.
