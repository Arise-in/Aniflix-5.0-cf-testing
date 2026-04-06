now read this docs in the root of my app anikai api just look for it againa nd again see it is a aprecide api to give all the m3u8 links like zoro server name the alias for thsi server as bellion not the zoro is bellion from now keep it blank for now i will assign logo and name later 

list add thsi new anikai aniflixkai server align it properly in my app 

# AniflixKai ⛩️⚡

A blazing-fast, strongly-typed NodeJS wrapper and extension for fetching, parsing, and resolving Anime streams securely. Built exclusively for Cloudflare Edge and local setups, featuring a **100% Zero-Dependency EdgeNative Cache** ensuring it is strictly supported by *any* Cloudflare Next-on-Pages apps natively without breaking configurations!

It also exposes a dual routing capability: Standard string direct-search & internal extraction, and mapping directly via Anilist, Mal, Shikimori, and Kitsu IDs natively.

## Installation

```bash
npm install aniflixkai
```
*Note: This package requires Node.js v18 or newer to utilize native `fetch` API safely.*

---

## 🚀 Quick Start

Initialize the wrapper natively and ping the domains to lock onto the fastest and most secure active mirror automatically.

```javascript
import { AnimeKai } from 'aniflixkai';

const kai = new AnimeKai();

(async () => {
    // 1. Initialize logic and establish connection
    const activeUrl = await kai.checkDomains();
    console.log("Connected to:", activeUrl);

    // 2. Fetch data (Under 1ms if cached natively)
    const results = await kai.searchAnime("naruto");
    console.log(results);
})();
```

---

## 🛠️ API Reference & Dual Mapping System

The extension maps resources differently depending on your needs. One is via **Direct Search Mapping**, and the second is via **Direct Provider ID Mapping**.

### 1. Direct ID Mapping: `getInfoByProviderId(provider, id)` 🌟
Seamlessly use Anilist IDs, MyAnimeList (MAL) IDs, Kitsu IDs, and Shikimori IDs to immediately extract AnimeKai episodes natively!

```typescript
// Map from Direct Anilist ID / Kitsu ID / MAL ID:
const payload = await kai.getInfoByProviderId("anilist", "21");
console.log(payload);
```
**Response Sample:**
```json
{
  "mapped_slug": "naruto",
  "matched_title": "Naruto",
  "original_title": "Naruto",
  "original_provider": "anilist",
  "info": {
    "ani_id": "8r9a",
    "title": "Naruto",
    "japanese_title": "ナルト",
    "description": "Moments prior to Naruto Uzumaki's birth...",
    "sub_episodes": "220"
  },
  "episodes": [
    {
      "number": "1",
      "slug": "1",
      "title": "Enter: Naruto Uzumaki!",
      "token": "ctTypOzzu0...",
      "has_sub": true,
      "has_dub": true
    }
  ]
}
```

---

### 2. Direct Search Mapping 🔍

### `getHome()`
Fetches the AnimeKai homepage sliders and trending algorithms.

```typescript
const home = await kai.getHome();
```
**Response Sample:**
```json
{
  "banner": [
    {
      "title": "Solo Leveling",
      "japanese_title": "俺だけレベルアップな件",
      "description": "It's been over a decade since the sudden appearance of the 'gates'...",
      "poster": "https://static.animekai.fi/poster.jpg",
      "url": "https://animekai.fi/watch/solo-leveling"
    }
  ],
  "top_trending": {
    "NOW": [
      {
        "rank": "1",
        "title": "Jujutsu Kaisen",
        "url": "https://animekai.fi/watch/jujutsu-kaisen"
      }
    ]
  }
}
```

### `searchAnime(keyword)`
Searches AnimeKai directly using a raw string keyword for dynamic results.

```typescript
const results = await kai.searchAnime("Jujutsu Kaisen");
```
**Response Sample:**
```json
[
  {
    "title": "Jujutsu Kaisen Season 1",
    "japanese_title": "呪術廻戦",
    "slug": "jujutsu-kaisen-tv-k7qw",
    "url": "https://animekai.fi/watch/jujutsu-kaisen-tv-k7qw",
    "poster": "https://static.animekai.fi/jujutsu.jpg",
    "sub_episodes": "24",
    "dub_episodes": "24",
    "year": "2020",
    "type": "TV"
  }
]
```

### `getAnimeInfo(slug)`
Fetches deep metadata using the anime `slug` obtained from the search.

```typescript
const info = await kai.getAnimeInfo("jujutsu-kaisen-tv-k7qw");
```
**Response Sample:**
```json
{
  "ani_id": "doWz9Q",
  "title": "Jujutsu Kaisen",
  "japanese_title": "呪術廻戦",
  "description": "Idly indulging in baseless paranormal activities...",
  "banner": "https://static.animekai.fi/banner.jpg",
  "sub_episodes": "24",
  "seasons": [
    {
      "title": "Jujutsu Kaisen Season 2",
      "episodes": "23",
      "active": false
    }
  ]
}
```

### `fetchEpisodes(ani_id)`
Fetches the entire catalog of sub/dub episodes attached to an `ani_id`.

```typescript
const episodes = await kai.fetchEpisodes("doWz9Q");
```
**Response Sample:**
```json
[
  {
    "number": "1",
    "slug": "1",
    "title": "Ryomen Sukuna",
    "japanese_title": "両面宿儺",
    "token": "ctTypOzzu0e8hmgQj...",
    "has_sub": true,
    "has_dub": true
  }
]
```

### `fetchServers(ep_token)`
Pulls the available sub & dub hosting servers utilizing the Episode Token.

```typescript
const serversInfo = await kai.fetchServers("ctTypOzzu0e8hmgQj...");
```
**Response Sample:**
```json
{
  "watching": "You are watching Episode 1",
  "servers": {
    "sub": [
       { "name": "MegaCloud", "server_id": "4", "link_id": "5521" },
       { "name": "Vidstreaming", "server_id": "5", "link_id": "5522" }
    ],
    "dub": [
       { "name": "MegaCloud", "server_id": "4", "link_id": "5523" }
    ]
  }
}
```

### `resolveSource(link_id)`
The final extractor payload. Resolves the server `link_id` directly into an embedded stream URL alongside `.m3u8` playlist metadata and subtitle tracks!

```typescript
const source = await kai.resolveSource("5521");
```
**Response Sample:**
```json
{
  "embed_url": "https://megacloud.tv/embed-1/e-1/xYzVv123...",
  "skip": {
    "intro": { "start": 120, "end": 210 },
    "outro": { "start": 1400, "end": 1500 }
  },
  "sources": [
    { "file": "https://s3.megacloud.tv/stream.m3u8", "type": "hls" }
  ],
  "tracks": [
    { "file": "https://subs.megacloud.tv/eng.vtt", "label": "English" }
  ]
}
```

---

## 🧠 Internal EdgeCache Strategy (Zero-Dependencies)

All major queries route through a native `Map`-based `EdgeCache` constructed solely out of vanilla JS logic, dropping external generic NPM Node modules preventing Cloudflare Next-on-Pages 429 timeouts and natively boosting fetch speed effectively anywhere.

- `getHome()`: Caches for 5 Minutes.
- `searchAnime() / fetchEpisodes() / getAnimeInfo()`: Extensive Caches for 1–24 Hours.
- `resolveSource()`: Stream sources cache reliably for up to 12 Hours.

*For manual overrides or clearing memory, the class provides isolated internal state tracking. Simply re-instantiate `new AnimeKai()`.*

---

*AnimeKai Extension - Open Source & 100% Zero-Dependency Edge Optimized.*
