export interface TraceMoeResult {
  anilistId: number;
  episode: number | null;
  from: number;
  to: number;
  similarity: number;
  image: string;
  video: string;
  filename: string;
}

export async function searchBySceneFile(file: File): Promise<TraceMoeResult[]> {
  try {
    const formData = new FormData();
    formData.append('image', file);
    const res = await fetch('https://api.trace.moe/search', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    return parseResults(data);
  } catch (e) {
    console.error('trace.moe file search failed:', e);
    return [];
  }
}

export async function searchBySceneUrl(imageUrl: string): Promise<TraceMoeResult[]> {
  try {
    const res = await fetch(`https://api.trace.moe/search?url=${encodeURIComponent(imageUrl)}`);
    const data = await res.json();
    return parseResults(data);
  } catch (e) {
    console.error('trace.moe URL search failed:', e);
    return [];
  }
}

function parseResults(data: any): TraceMoeResult[] {
  if (!data.result || data.result.length === 0) return [];
  
  // Get top 3, sorted by similarity descending, deduplicated by anilist_id
  const seen = new Set<number>();
  const results: TraceMoeResult[] = [];
  
  const sorted = [...data.result].sort((a: any, b: any) => b.similarity - a.similarity);
  
  for (const r of sorted) {
    if (seen.has(r.anilist)) continue;
    seen.add(r.anilist);
    results.push({
      anilistId: r.anilist,
      episode: r.episode,
      from: r.from,
      to: r.to,
      similarity: r.similarity,
      image: r.image,
      video: r.video,
      filename: r.filename,
    });
    if (results.length >= 3) break;
  }
  
  return results;
}

export function formatTimestamp(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
