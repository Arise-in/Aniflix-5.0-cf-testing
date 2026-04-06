export type Intent = 'GENRE_SEARCH' | 'MOOD_SEARCH' | 'TITLE_LOOKUP' | 'SCENE_SEARCH' | 'RECOMMENDATION' | 'SEASON_QUERY' | 'DUB_QUERY' | 'CASUAL_CHAT';

const GENRE_KEYWORDS = ['action', 'romance', 'comedy', 'horror', 'thriller', 'drama', 'fantasy', 'sci-fi', 'mystery', 'adventure', 'slice of life', 'mecha', 'sports', 'shounen', 'shoujo', 'isekai', 'supernatural', 'magic', 'school', 'military', 'seinen', 'josei'];
const MOOD_KEYWORDS = ['sad', 'happy', 'dark', 'uplifting', 'cozy', 'exciting', 'scary', 'emotional', 'chill', 'intense', 'feel good', 'heartwarming', 'depressing', 'mind-bending', 'nostalgic', 'hype', 'bored', 'cry', 'laugh', 'relaxing', 'adrenaline', 'serious', 'mature', 'fun'];
const RECOMMEND_KEYWORDS = ['recommend', 'suggest', 'what should', 'give me', 'similar to', 'like', 'best anime', 'top anime', 'good anime', 'show me'];
const SEASON_KEYWORDS = ['season', 'sequel', 'prequel', 'continuation', 'next season', 'part 2', 'watch order', 'what order', 'how many seasons'];
const DUB_KEYWORDS = ['dub', 'dubbed', 'english dub', 'hindi dub', 'sub or dub', 'available in english', 'dub available'];

export function preParseIntent(message: string): { intent: Intent; confidence: number; genres?: string[] } {
  const lower = message.toLowerCase();

  if (lower.includes('scene') || lower.includes('screenshot') || lower.includes('identify') || lower.includes('what anime is this')) {
    return { intent: 'SCENE_SEARCH', confidence: 0.8 };
  }

  for (const d of DUB_KEYWORDS) {
    if (lower.includes(d)) return { intent: 'DUB_QUERY', confidence: 0.8 };
  }

  for (const s of SEASON_KEYWORDS) {
    if (lower.includes(s)) return { intent: 'SEASON_QUERY', confidence: 0.8 };
  }

  const matchedGenres: string[] = [];
  for (const g of GENRE_KEYWORDS) {
    if (lower.includes(g)) matchedGenres.push(g);
  }
  if (matchedGenres.length > 0) {
    return { intent: 'GENRE_SEARCH', confidence: 0.7, genres: matchedGenres };
  }

  for (const m of MOOD_KEYWORDS) {
    if (lower.includes(m)) return { intent: 'MOOD_SEARCH', confidence: 0.7 };
  }

  for (const r of RECOMMEND_KEYWORDS) {
    if (lower.includes(r)) return { intent: 'RECOMMENDATION', confidence: 0.7 };
  }

  if (lower.startsWith('what is') || lower.startsWith('tell me about') || lower.startsWith('info on')) {
    return { intent: 'TITLE_LOOKUP', confidence: 0.6 };
  }

  return { intent: 'CASUAL_CHAT', confidence: 0.5 };
}
