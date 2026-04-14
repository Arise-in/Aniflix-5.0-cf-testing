# Aniflix — Pages (UI)

Next.js 14 app deployed on Cloudflare Pages. Contains only UI routes — no API logic.

All data fetching goes to `https://api.aniflix.in` (or `http://localhost:8787` in local dev).

## Architecture

- **Framework**: Next.js 14 (App Router)
- **Deploy Target**: Cloudflare Pages
- **Domain**: `arise.aniflix.in`
- **No API routes**: All `/api/*` calls have been migrated to `aniflix-workers/`

## Local Development

### Prerequisites

- Node.js 18+
- Cloudflare Wrangler CLI (`npm install -g wrangler`)

### Setup

1. Copy environment file:
   ```bash
   cp .env.example .env.local
   ```

2. Update `.env.local` with your values:
   ```
   NEXT_PUBLIC_API_BASE_URL=http://localhost:8787
   NEXT_PUBLIC_PROXY_URI=http://localhost:8787/hls?url=
   NEXT_PUBLIC_IMAGE_PROXY_URL=http://localhost:8787/img?url=
   # ... rest of env vars
   ```

3. Install dependencies:
   ```bash
   npm install
   ```

4. Start the development server (with worker running in another terminal):
   ```bash
   npm run dev
   # Opens at http://localhost:3000
   ```

5. The worker must be running for API calls to work:
   ```bash
   cd ../aniflix-workers && npm run dev
   # Runs at http://localhost:8787
   ```

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Local dev at port 3000 |
| `npm run build` | Build Next.js SSG |
| `npm run build:cf` | Build for Cloudflare Pages (`next build && next-on-pages`) |
| `npm run deploy` | Deploy to Cloudflare Pages |

## Deploy to Cloudflare Pages

### One-time setup

```bash
wrangler login
```

### Deploy

```bash
npm run deploy
```

This builds Next.js and publishes to Cloudflare Pages at `arise.aniflix.in`.

## Environment Variables

All `NEXT_PUBLIC_*` variables must be set in:
- Cloudflare Pages Dashboard → Settings → Environment Variables (for production)
- `.env.local` file (for local development)

See `.env.example` for the complete list.

## Important Notes

- ✅ No `/api` routes — Pages is UI-only
- ✅ All fetches use `NEXT_PUBLIC_API_BASE_URL` environment variable
- ✅ Canvas ambient color effect replaced with pure CSS blur
- ✅ AnimePahe integration runs in Pages (Edge runtime compatible)
- ⚠️ Never commit `.env.local` or any real secrets

## Support

For issues with the API backend, see `../aniflix-workers/README.md`.
