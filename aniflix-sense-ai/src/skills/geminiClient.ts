import { SYSTEM_PROMPT } from './systemPrompt';
import { supabase } from '@/integrations/supabase/client';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AnimeResultItem {
  anilist_id: string | number;
  name: string;
  reason: string;
  flavor_text?: string;
}

export interface RelationItem {
  anilist_id: string | number;
  name: string;
  type: string;
  status?: string;
  year?: string;
  episodes?: number;
}

export interface SceneTopMatch {
  anilist_id: string | number;
  name: string;
  episode?: number;
  timestamp?: string;
  similarity?: number;
  flavor_text?: string;
}

export interface SceneOtherMatch {
  anilist_id: string | number;
  name: string;
  similarity?: number;
  episode?: number;
}

export interface AIResponse {
  type: 'anime_results' | 'title_detail' | 'scene_match' | 'casual_chat' | 'relations_result' | 'dub_result';
  message?: string;
  flavor?: string;
  results?: AnimeResultItem[];
  anilist_id?: string | number;
  name?: string;
  flavor_text?: string;
  highlight?: string;
  episode?: number;
  timestamp?: string;
  similarity?: number;
  similarity_percent?: number;
  relations?: RelationItem[];
  dubbed?: boolean;
  sources?: string[];
  rawText?: string;
  top_match?: SceneTopMatch;
  other_matches?: SceneOtherMatch[];
}

export async function sendToAI(
  messages: ChatMessage[],
  catalogContext?: string
): Promise<AIResponse> {
  const systemContent = catalogContext
    ? `${SYSTEM_PROMPT}\n\n## CATALOG_CONTEXT:\n${catalogContext}`
    : SYSTEM_PROMPT;

  const { data, error } = await supabase.functions.invoke('chat', {
    body: {
      messages: messages.slice(-14),
      catalogContext: catalogContext || undefined,
      systemPrompt: systemContent,
    },
  });

  if (error) throw error;

  const content = data?.content || '';
  return parseAIResponse(content);
}

function parseAIResponse(raw: string): AIResponse {
  // Aggressively extract JSON — strip any text before first { or after last }
  const jsonStart = raw.indexOf('{');
  const jsonEnd = raw.lastIndexOf('}');
  
  if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
    const jsonCandidate = raw.substring(jsonStart, jsonEnd + 1);
    try {
      const parsed = JSON.parse(jsonCandidate);
      if (parsed.type) {
        return parsed as AIResponse;
      }
    } catch {
      // Try cleaning markdown fences
      const cleaned = raw
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
      try {
        const parsed2 = JSON.parse(cleaned);
        if (parsed2.type) return parsed2 as AIResponse;
      } catch {
        // Not JSON
      }
    }
  }

  return {
    type: 'casual_chat',
    rawText: raw,
  };
}
