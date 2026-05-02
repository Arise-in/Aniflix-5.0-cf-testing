import { TrendingAnilist, Top100Anilist, SeasonalAnilist } from '@/lib/Anilistfunctions';
import { getAppBaseUrl } from '@/lib/appIdentity';

export const runtime = 'edge';

export default async function sitemap() {
  const baseUrl = getAppBaseUrl();
  
  try {
    const [data, data2, data3] = await Promise.all([
      TrendingAnilist({ timeoutMs: 3000 }).catch(() => []),
      Top100Anilist({ timeoutMs: 3000 }).catch(() => []),
      SeasonalAnilist({ timeoutMs: 3000 }).catch(() => []),
    ]);

    const trending = (data || []).map((anime) => ({
      url: `${baseUrl}/anime/info/${anime.id}`,
      lastModified: new Date(),
    }));

    const top100 = (data2 || []).map((anime) => ({
      url: `${baseUrl}/anime/info/${anime.id}`,
      lastModified: new Date(),
    }));

    const seasonal = (data3 || []).map((anime) => ({
      url: `${baseUrl}/anime/info/${anime.id}`,
      lastModified: new Date(),
    }));

    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: 'yearly',
        priority: 1,
      },
      ...trending,
      ...top100,
      ...seasonal
    ];
  } catch (error) {
    console.error("Sitemap generation error:", error);
    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: 'yearly',
        priority: 1,
      },
    ];
  }
}
