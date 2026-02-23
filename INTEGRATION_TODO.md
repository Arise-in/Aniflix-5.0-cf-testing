# Aniflix API Integration Into Arise — Master Plan

## Architecture Overview

### Source of Truth
- **Aniflix API**: `https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt`
  - Returns JSON array of anime with: `aid, name, jname, poster, banner, cname, cid, let, trailer, genre, type, status, airing, studio, producers, total_episodes, pg_rating, sanime, imdb_rating, imdb_votes, synopsis, ranime`
  - `cname` = comma-separated server names (Filemoon, RpmShare, Aniflix/Cloudio)
  - `cid`   = comma-separated folder/collection IDs matching each cname

### Server Model (Post-Integration)
| UI Name    | Backend                          | Language | Type         |
|------------|----------------------------------|----------|--------------|
| Filemoon   | Aniflix API → Filemoon embed     | Hindi    | Iframe embed |
| RPMShare   | Aniflix API → RpmShare embed     | Hindi    | Iframe embed |
| Cloudio    | Aniflix API → Aniflix/Cloudio    | Hindi    | Iframe embed |
| Zoro       | 1 of 5 Zoro API keys (random)    | English  | Vidstack HLS |

### Zoro Key Selection
- 5 env vars: `ZORO_KEY_1_URL` … `ZORO_KEY_5_URL`
- **Random selection** per request (not round-robin, not load-balanced)
- Internally still fallback on failure: try another random key
- UI shows only **one** server button labeled **"Zoro"**

---

## Language / Button Logic

### Sub button
- Always available
- Uses Zoro (default quality: HD-2 → HD-3 → HD-1)

### Dub button — when clicked shows two sub-options:
1. **English** — uses Zoro HD-2 → HD-3 → HD-1 (only if English dub exists; else fallback to Sub)
2. **Hindi** — uses Aniflix servers (priority: Filemoon > Cloudio > RPMShare)

### Server selection interaction rules:
| Selected Language | Selected Server | Behaviour |
|-------------------|-----------------|-----------|
| Dub → English     | Zoro            | Show English only; disable Hindi click |
| Dub → Hindi       | Filemoon/Cloudio/RPMShare | Show Hindi; disable Sub/Zoro |
| Sub               | Zoro            | Default HD-2 quality |

### Dub + Zoro: default quality priority = HD-2 > HD-3 > HD-1
### Dub + Aniflix server: use embed directly (no quality selection)

---

## Global Fallback Chain (every playback)
1. Filemoon (Hindi dub)
2. Cloudio (Hindi dub)
3. RPMShare (Hindi dub)
4. Zoro HD-2 (English dub / fallback sub)
5. Zoro HD-3
6. Zoro HD-1
7. Zoro other APIs (additional Zoro keys)
8. Zoro HD-2 Sub

---

## Aniflix Embed Servers

### Filemoon
- API: `https://api.byse.sx/file/list?key={API_KEY}&fld_id={FOLDER_ID}&page={PAGE}`
- Embed: `https://bysedikamoum.com/e/{file_code}`

### RpmShare
- API: `https://aniflix-rpm-share.vercel.app/api/list?fld_id={FOLDER_ID}&page={PAGE}`
- Embed: `https://aniflix.rpmvip.com/#{file_code}`

### Cloudio / Aniflix
- API: `https://aniflix-cloudio.vercel.app/api/list?fld_id={FOLDER_ID}&page={PAGE}` (or similar)
- Embed: `https://cloudio.vip/e/{file_code}` (or similar, configurable via env)

---

## Data Structure (Aniflix Parsed Entry)
```json
{
  "aid": 9,
  "name": "Solo Leveling",
  "jname": "俺だけレベルアップな件",
  "poster": ["url1", "url2"],
  "banner": ["url1", "url2"],
  "cname": ["Filemoon", "RpmShare", "Aniflix"],
  "cid": ["134625", "128", "6"],
  "let": "S",
  "trailer": ["url1", "url2"],
  "genre": ["Action", "Adventure", "Fantasy"],
  "type": "TV",
  "status": "Finished",
  "airing": false,
  "studio": "A-1 Pictures",
  "producers": ["Aniplex", "Crunchyroll"],
  "total_episodes": 12,
  "pg_rating": "R - 17+",
  "sanime": [...],
  "imdb_rating": 8.3,
  "imdb_votes": 40309,
  "synopsis": "...",
  "ranime": [...]
}
```

---

## Ambient / Player Behaviour
- **Zoro (Vidstack)**: Ambient effect enabled per user setting
- **Aniflix servers (Iframe embed)**: Ambient **disabled by default** (iframes cannot be read for pixel data)

---

## Session Buffer / Cache
- Aniflix API data is fetched once per app boot, cached in:
  - Server-side: `redis` key `aniflix:data` with TTL 6 hours
  - Client-side: `sessionStorage` key `aniflix_data_cache`
- Episode file list cached: `redis` key `aniflix:eps:{cname}:{cid}` TTL 5 min

---

## Files Changed in Arise

| File | Change |
|------|--------|
| `src/utils/serverConfig.js` | Remove load-balancing; add `getRandomZoroKey()`, `getAniflixServers()` |
| `src/utils/aniflixFetcher.js` | Full rewrite: parse all fields, redis cache, match by AniList ID first then name |
| `src/actions/source.js` | Rewrite: Aniflix embed resolver + Zoro random key + global fallback chain |
| `src/actions/episode.js` | Keep Zoro episode list; add `fetchAniflixEpisodes()` for Aniflix servers |
| `src/components/videoplayer/PlayerEpisodeList.js` | New server/language UI (screenshots spec) |
| `src/components/videoplayer/PlayerComponent.js` | Dual-mode: Vidstack (Zoro) vs Iframe (Aniflix) + Ambient disable for Aniflix |
| `src/app/api/aniflix/episodes/route.js` | NEW: Edge route to fetch Aniflix server episode list |
| `.env` | Add `ZORO_KEY_1_URL`…`ZORO_KEY_5_URL`, Cloudio server vars |

---

## TODO Checklist

- [x] 1. Write this plan
- [ ] 2. `serverConfig.js` — random Zoro key, expose Aniflix server configs from env
- [ ] 3. `aniflixFetcher.js` — full data parse, redis+session cache, match by anilist_id
- [ ] 4. `/api/aniflix/episodes` route — fetch episode list from any Aniflix server
- [ ] 5. `source.js` — AniflixEmbedSource + Zoro random key + fallback chain
- [ ] 6. `PlayerEpisodeList.js` — new UI: Dub/Sub/English/Hindi + 4 server buttons
- [ ] 7. `PlayerComponent.js` — iframe mode for Aniflix, disable Ambient for Aniflix
- [ ] 8. `.env` — new vars for 5 Zoro keys + Cloudio server
- [ ] 9. Test compile & runtime
