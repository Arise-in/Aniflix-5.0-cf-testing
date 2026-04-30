/**
 * GET /api/aniflix/prefetch?titles[]=...&ep=<episodeNumber>
 *
 * Probes ALL Aniflix servers in PARALLEL for a given episode.
 * Returns which servers have the episode available + their embed URLs.
 * Used by PlayerComponent to pre-buffer all servers so switching is instant.
 *
 * Response shape:
 * {
 *   match: { aid, name, servers, ... } | null,
 *   results: {
 *     Filemoon:  { available: true,  embedUrl: "...", serverName: "Filemoon" } | { available: false },
 *     RpmShare:  { available: false },
 *     Cloudio:   { available: true,  embedUrl: "...", serverName: "Cloudio" },
 *   },
 *   availableServers: ["Filemoon", "Cloudio"],   // ordered by priority
 *   firstAvailable: "Filemoon" | null,
 * }
 */

import { NextResponse } from 'next/server';
import { findAniflixMatchByTitles, findAniflixMatchByAnilistId, getAniflixDataById } from '@/utils/aniflixFetcher';
import { getAniflixEpisodeEntry } from '@/utils/aniflixEpisodeFetcher';
import { blockedInspectionResponse, isAuthorizedRequest } from '@/lib/apiSecurity';
import { protectAniflixEmbedUrl } from '@/lib/protectedPlayback';

export const runtime = 'edge';

const PRIORITY_ORDER = ['Cloudio', 'Filemoon', 'RpmShare'];

function normalizeTitleText(title) {
  return String(title || '')
    .replace(/^["']+|["']+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildTitleVariants(titles) {
  const out = new Set();
  for (const raw of titles || []) {
    const base = normalizeTitleText(raw);
    if (!base) continue;
    out.add(base);

    // Common long-title separators where the left segment is the ADATA name.
    const colonSplit = base.split(':')[0]?.trim();
    const dashSplit = base.split(' - ')[0]?.trim();
    const quoteSplit = base.split('"')[0]?.trim();

    if (colonSplit && colonSplit.length >= 4) out.add(colonSplit);
    if (dashSplit && dashSplit.length >= 4) out.add(dashSplit);
    if (quoteSplit && quoteSplit.length >= 4) out.add(quoteSplit);
  }
  return [...out];
}

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const titlesParam = searchParams.getAll('titles[]');
  const aidParam = searchParams.get('aid');
  const anilistIdParam = searchParams.get('anilistId');
  const epNum = parseInt(searchParams.get('ep') || '1', 10);

  if (!titlesParam.length && !aidParam && !anilistIdParam) {
    return NextResponse.json({ error: 'Missing titles[] or aid or anilistId' }, { status: 400 });
  }

  const titleVariants = buildTitleVariants(titlesParam);
  console.log(`[/api/aniflix/prefetch] titles=${titleVariants.join(',')} aid=${aidParam} anilistId=${anilistIdParam} ep=${epNum}`);

  // Step 1: Find the aniflix match — by aid (direct), then anilistId (exact), then titles (fuzzy)
  let match = null;
  try {
    if (aidParam && !isNaN(aidParam)) {
      match = await getAniflixDataById(parseInt(aidParam, 10));
    } else if (anilistIdParam && !isNaN(anilistIdParam)) {
      match = await findAniflixMatchByAnilistId(String(parseInt(anilistIdParam, 10)));
    } else {
      match = await findAniflixMatchByTitles(titleVariants);
    }

    // Safety fallback if exact lookup misses due to ADATA drift
    if (!match && titleVariants.length > 0) {
      match = await findAniflixMatchByTitles(titleVariants);
    }
  } catch (e) {
    console.error('[prefetch] match failed:', e.message);
  }

  if (!match) {
    console.log(`[/api/aniflix/prefetch] No aniflix match found for anilistId=${anilistIdParam} titles: ${titleVariants.join(', ')}`);
    return NextResponse.json({
      match: null,
      results: {},
      availableServers: [],
      firstAvailable: null,
    }, {
      status: 200,
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
    });
  }

  console.log(`[/api/aniflix/prefetch] Match found: aid=${match.aid} name="${match.name}" servers=${JSON.stringify(match.servers)}`);

  // Step 2: Probe all servers in PARALLEL
  const serverEntries = Object.entries(match.servers || {});

  // Map cname aliases to canonical names
  const CNAME_ALIAS_MAP = {
    igris: 'Filemoon',
    filemoon: 'Filemoon',
    tusk: 'RpmShare',
    rpmshare: 'RpmShare',
    rpmdshare: 'RpmShare',
    tank: 'Cloudio',
    aniflix: 'Cloudio',
    cloudio: 'Cloudio',
  };

  const probePromises = serverEntries
    .filter(([cname, folderId]) => folderId && CNAME_ALIAS_MAP[cname.toLowerCase()])
    .map(async ([cname, folderId]) => {
      const canonicalName = CNAME_ALIAS_MAP[cname.toLowerCase()];
      const start = Date.now();
      try {
        const entry = await getAniflixEpisodeEntry(cname, folderId, epNum);
        const elapsed = Date.now() - start;
        const isDirectServer = canonicalName === 'RpmShare';
        const available = isDirectServer ? Boolean(entry?.file_code) : Boolean(entry?.embedUrl);
        if (available) {
          const embedUrl = entry?.embedUrl || null;
          console.log(`[prefetch] ✓ ${canonicalName} (${cname}) ep${epNum} → ${entry?.file_code || embedUrl || 'available'} [${elapsed}ms]`);
          return {
            canonicalName,
            cname,
            available: true,
            embedUrl: embedUrl ? await protectAniflixEmbedUrl(embedUrl) : null,
            serverName: canonicalName,
            fileCode: entry?.file_code || null,
            elapsed,
          };
        } else {
          console.log(`[prefetch] ✗ ${canonicalName} (${cname}) ep${epNum} not found [${elapsed}ms]`);
          return { canonicalName, cname, available: false, elapsed };
        }
      } catch (e) {
        const elapsed = Date.now() - start;
        console.error(`[prefetch] ✗ ${canonicalName} error: ${e.message} [${elapsed}ms]`);
        return { canonicalName, cname, available: false, elapsed, error: e.message };
      }
    });

  const probeResults = await Promise.all(probePromises);

  // Step 3: Build response
  const results = {};
  for (const r of probeResults) {
    // Keep best result per canonical name (Cloudio might appear as "Aniflix" + "Cloudio")
    if (!results[r.canonicalName] || (r.available && !results[r.canonicalName].available)) {
      results[r.canonicalName] = r.available
        ? {
            available: true,
            embedUrl: r.embedUrl,
            fileCode: r.fileCode || null,
            serverName: r.canonicalName,
            elapsed: r.elapsed,
          }
        : { available: false, elapsed: r.elapsed };
    }
  }

  // Also mark servers not in match.servers as unavailable
  for (const sName of PRIORITY_ORDER) {
    if (!results[sName]) {
      results[sName] = { available: false, elapsed: 0 };
    }
  }

  const availableServers = PRIORITY_ORDER.filter(s => results[s]?.available);
  const firstAvailable = availableServers[0] || null;

  console.log(`[/api/aniflix/prefetch] Done. Available: [${availableServers.join(', ')}] firstAvailable=${firstAvailable}`);

  return NextResponse.json({
    match: {
      aid: match.aid,
      name: match.name,
      servers: match.servers,
    },
    results,
    availableServers,
    firstAvailable,
  }, {
    status: 200,
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
  });
}
