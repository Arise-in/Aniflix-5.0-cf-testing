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
import { findAniflixMatchByTitles, getAniflixDataById } from '@/utils/aniflixFetcher';
import { getAniflixEpisodeEmbed } from '@/utils/aniflixFetcher';
import { ANIFLIX_SERVER_CONFIGS } from '@/utils/serverConfig';

export const runtime = 'edge';

const PRIORITY_ORDER = ['Cloudio', 'Filemoon', 'RpmShare'];

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const titlesParam = searchParams.getAll('titles[]');
  const aidParam = searchParams.get('aid');
  const epNum = parseInt(searchParams.get('ep') || '1', 10);

  if (!titlesParam.length && !aidParam) {
    return NextResponse.json({ error: 'Missing titles[] or aid' }, { status: 400 });
  }

  console.log(`[/api/aniflix/prefetch] titles=${titlesParam.join(',')} aid=${aidParam} ep=${epNum}`);

  // Step 1: Find the aniflix match — by aid (direct) or by titles (fuzzy)
  let match = null;
  try {
    if (aidParam && !isNaN(aidParam)) {
      match = await getAniflixDataById(parseInt(aidParam, 10));
    } else {
      match = await findAniflixMatchByTitles(titlesParam);
    }
  } catch (e) {
    console.error('[prefetch] match failed:', e.message);
  }

  if (!match) {
    console.log(`[/api/aniflix/prefetch] No aniflix match found for titles: ${titlesParam.join(', ')}`);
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
    filemoon: 'Filemoon',
    rpmshare: 'RpmShare',
    rpmdshare: 'RpmShare',
    aniflix: 'Cloudio',
    cloudio: 'Cloudio',
  };

  const probePromises = serverEntries
    .filter(([cname, folderId]) => folderId && CNAME_ALIAS_MAP[cname.toLowerCase()])
    .map(async ([cname, folderId]) => {
      const canonicalName = CNAME_ALIAS_MAP[cname.toLowerCase()];
      const start = Date.now();
      try {
        const embedUrl = await getAniflixEpisodeEmbed(cname, folderId, epNum);
        const elapsed = Date.now() - start;
        if (embedUrl) {
          console.log(`[prefetch] ✓ ${canonicalName} (${cname}) ep${epNum} → ${embedUrl} [${elapsed}ms]`);
          return { canonicalName, cname, available: true, embedUrl, serverName: canonicalName, elapsed };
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
        ? { available: true, embedUrl: r.embedUrl, serverName: r.canonicalName, elapsed: r.elapsed }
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
