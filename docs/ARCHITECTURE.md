# 🖋️ Scribe Architecture Documentation

## 🚀 1. Project Overview & Architecture

**Aniflix** is a high-performance, Next.js anime streaming platform designed to seamlessly aggregate and deliver video content. By combining advanced Edge runtime features with a robust client-side architecture, Aniflix guarantees a frictionless user experience with minimal loading states.

**Tech Stack**:

- **Next.js 14**: Server-side rendering (SSR), App Router, Edge API handlers.
- **Tailwind CSS**: Utility-first CSS framework enabling rapid UI development.
- **Firebase**: High-performance NoSQL database (Firestore) for metadata and Authentication.
- **Cloudflare Pages**: Edge computing ensuring sub-millisecond global cache response times and minimal server-side latency.

---

## 🛡️ 2. The Streaming Engine (Core Logic)

The heart of Aniflix lies in its high-resilience video streaming capabilities.

### 🌐 The Fetcher: `AnimePaheFetcher`

Aniflix uses an intelligent fetcher architecture. `AnimePaheFetcher` operates with robust concurrency limits using `Promise.all` batches. By intelligently resolving season offsets and caching known mappings (using `getAnimePaheEpisodeOffset`), the fetcher mitigates API rate limiting while keeping data resolution incredibly fast.

### 🔐 The Proxy & Security

A major pillar of the streaming proxy is its secure HMAC token masking. Aniflix leverages the native `crypto.subtle.sign` API to securely sign data payloads, masking backend iframe URLs before they are delivered to the client.

```javascript
// Example of HMAC Signing Logic
async function sign(payload, secret) {
  const encoder = new TextEncoder();
  const data = encoder.encode(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, data);
  const signatureArray = Array.from(new Uint8Array(signature));
  const signatureHex = signatureArray
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return signatureHex;
}
```

### 🔀 The Auto-Fallback Chain

The Player Component is engineered to never show "Stream Unavailable." It utilizes a smart, silent auto-fallback mechanism rotating through a specific priority list of servers.
**Fallback sequence:** `AnimePahe -> DesiDub -> AniKoto -> AniKai`

```mermaid
graph TD;
    Start([Playback Request]) --> Pahe{AnimePahe};
    Pahe -- Fail --> Desi{DesiDub};
    Desi -- Fail --> Koto{AniKoto};
    Koto -- Fail --> Kai{AniKai};
    Pahe -- Success --> Play([Play Video]);
    Desi -- Success --> Play;
    Koto -- Success --> Play;
    Kai -- Success --> Play;
    Kai -- Fail --> Error([Show Stream Unavailable]);
```

---

## 💾 3. State Management & Caching

The application has deliberately transitioned away from `localStorage` bottlenecks to eliminate blocking UI thread reads.

Instead, the architecture leans heavily into sophisticated memory state utilizing React hooks and the **SWR (Stale-While-Revalidate)** pattern.

- **SWR Caching**: We utilize an `SWRCacheManager` that caches episode lists in memory. It immediately returns stale data (`getSWR`) while silently fetching fresh data in the background (`revalidateInBackground`).
- **React State / Zustand**: Prevents vicious re-render loops and keeps player UI perfectly in sync across route changes.

---

## 🎨 4. UI & Performance Optimizations

Aniflix is heavily optimized for Safari and iOS environments to ensure 60fps scrolling and silky-smooth animations.

A prominent example is the **Aniflix Exclusive Carousel**, which leverages CSS hardware acceleration:

```css
/* Using transform-gpu and will-change to push the layer to the GPU */
.transform-gpu {
  transform: translateZ(0);
}
.will-change-transform {
  will-change: transform;
}
```

IntersectionObserver setups are combined with `will-change` properties to pre-calculate transitions and avoid jank during heavy DOM manipulation.

---

## 🛠️ 5. Local Development Setup

To boot the proxy servers and run the application locally, ensure you are using **Yarn** (`v1.22.22`), as npm and pnpm are restricted in this environment.

```bash
# 1. Clone the repository
git clone https://github.com/Aniflix/arise.git
cd arise

# 2. Install Dependencies (strictly using yarn)
yarn install

# 3. Setup Environment Variables
# Copy the example file:
cp .env.example .env.local
# (Ensure to populate Cloudflare bindings and API tokens)

# 4. Start the Application
yarn dev
```
