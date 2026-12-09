# Ethiopian Roads Administration ERP Dashboard

A comprehensive, responsive road construction project management dashboard aligning with PMBOK 8th edition, Earned Value Management (EVM), and FIDIC standards for the Ethiopian Roads Administration.

## Development

Install dependencies and start the development server (Express + Vite + WebSocket on port `3000`):

```bash
npm install
npm run dev
```

### Environment Variables

Copy `.env.example` to `.env` and configure optional server-side variables:

- `GEMINI_API_KEY` — Enables live Gemini engineering and FIDIC advisory responses via `/api/gemini` (falls back to built-in dynamic advisory when unset).

## Scripts

- `npm run dev` — Starts the full-stack development server (`server.ts`) on port `3000`.
- `npm run build` — Runs `vite build` into `dist/` and prepares synchronized GitHub Pages static assets in both `dist/` and `docs/`.
- `npm run start` — Runs the production server (`server.ts`).
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).
- `npm run clean` — Removes generated `dist/` and `docs/` directories.

## Static & GitHub Pages Deployment

The repository supports GitHub Pages deployment via either:

1. **GitHub Actions** (`.github/workflows/deploy.yml`): Builds with `npm run build` and deploys `./dist`.
2. **Branch `/docs` folder**: Uses the pre-built `./docs` bundle (`index.html`, `404.html`, `.nojekyll`, and `assets/`), automatically synchronized during `npm run build`.
