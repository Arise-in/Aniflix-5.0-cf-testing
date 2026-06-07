export const runtime = "edge";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { NextResponse } from 'next/server';
import InstantPlayerClient from './InstantPlayerClient';
import { fetchMiruroEpisodes, flattenMiruroEpisodes, fetchMiruroSources } from "@/lib/miruro";

// A server component to handle fast initial evaluation of playback source
export default async function InstantWatchPage({ searchParams }) {
  const anilistId = searchParams?.id;
  const episodeNum = searchParams?.ep;

  if (!anilistId || !episodeNum) {
    return <div>Missing parameters</div>;
  }

  // Fetch only minimal metadata required to start playing the video
  let initialSource = null;
  let initialProvider = null;
  let serverName = null;

  try {
    const data = await fetchMiruroEpisodes(anilistId);
    const episodes = flattenMiruroEpisodes(data);

    // Find matching episode
    const matchingEpisodes = episodes.filter(ep => ep.number === parseInt(episodeNum, 10));

    if (matchingEpisodes.length > 0) {
      // Evaluate providers (simulate latency selection by prioritizing popular ones or racing them)
      // For simplicity, we grab the first valid provider's source
      const ep = matchingEpisodes.find(e => e.category === 'sub') || matchingEpisodes[0];

      const sourcePayload = await fetchMiruroSources({
        episodeId: ep.episodeId,
        provider: ep.provider,
        anilistId,
        category: ep.category
      });

      if (sourcePayload && Array.isArray(sourcePayload) && sourcePayload.length > 0) {
        initialSource = sourcePayload[0].url || sourcePayload[0].file;
        initialProvider = 'miruro';
        serverName = ep.provider.charAt(0).toUpperCase() + ep.provider.slice(1);
      }
    }
  } catch (err) {
    console.error('[InstantWatch] Error fetching sources:', err);
  }

  return (
    <InstantPlayerClient
      anilistId={anilistId}
      episodeNum={episodeNum}
      initialSource={initialSource}
      initialProvider={initialProvider}
      serverName={serverName}
    />
  );
}
