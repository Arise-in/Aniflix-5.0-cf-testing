# AnimePahe Proxy

This is a tiny serverless function designed to act as a proxy for AnimePahe requests. Because Cloudflare Pages IPs are blocked by AnimePahe's DDoS guard, you can deploy this proxy to **Vercel** or **Cloudflare Workers** to bypass the block.

## How to use in Arise
Once you have deployed the proxy (instructions below), copy the proxy URL (e.g. `https://animepahe-proxy.vercel.app`).
Add it to your Arise `.env` file like this:
```
PAHE_PROXY_URL=https://animepahe-proxy.vercel.app
```

Then redeploy Arise.

---

## Deployment Option 1: Vercel (Recommended)
Vercel's IPs are generally not blocked by AnimePahe, making this the most robust option.
1. Install the Vercel CLI: `npm i -g vercel`
2. Navigate to this folder in your terminal: `cd animepahe-proxy`
3. Run `vercel` and follow the prompts to deploy.
4. Run `vercel --prod` to deploy to production.
5. Copy the generated `.vercel.app` URL and add it to your Arise `.env` as `PAHE_PROXY_URL`.

## Deployment Option 2: Cloudflare Workers
You can also deploy this as a separate Cloudflare Worker on your `workers.dev` subdomain. Sometimes this uses a different routing pool that bypasses the strict Pages block.
1. Install Wrangler: `npm i -g wrangler`
2. Run `wrangler login`
3. Create a new worker: `wrangler init animepahe-proxy` (Select "No" for starter template, just create the worker)
4. Replace the generated `src/index.js` with the contents of `worker.js` from this folder.
5. Run `wrangler deploy`
6. Copy the generated `.workers.dev` URL and add it to your Arise `.env` as `PAHE_PROXY_URL`.
