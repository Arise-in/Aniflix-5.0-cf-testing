import React, { useRef, useEffect } from 'react';
import AIMessage from './AIMessage';
import UserMessage from './UserMessage';
import { ThinkingPhase } from './ThinkingIndicator';
import { AnimeItem } from '@/context/AniflixContext';
import { AniListMedia } from '@/skills/anilistQuery';

interface ResultItem {
  anime: AnimeItem;
  anilistData?: AniListMedia | null;
  reason?: string;
  flavorText?: string;
}

interface SceneOtherMatch {
  anime?: AnimeItem;
  anilistData?: AniListMedia | null;
  episode?: number | null;
  similarity?: number;
}

interface SceneResult {
  anime?: AnimeItem;
  anilistData?: AniListMedia | null;
  episode?: number | null;
  timestamp?: string;
  similarity?: number;
  flavorText?: string;
  videoUrl?: string;
  otherMatches?: SceneOtherMatch[];
}

interface RelationItem {
  anilist_id: string | number;
  name: string;
  type: string;
  status?: string;
  year?: string;
  episodes?: number;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isThinking?: boolean;
  isPending?: boolean;
  thinkingPhase?: ThinkingPhase;
  results?: ResultItem[];
  sceneResult?: SceneResult;
  relations?: RelationItem[];
  dubInfo?: { name: string; dubbed: boolean; sources: string[] };
  isStreaming?: boolean;
  flavor?: string;
}

interface MessageThreadProps {
  messages: Message[];
}

const MessageThread: React.FC<MessageThreadProps> = ({ messages }) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 space-y-5 pb-32">
      {messages.map((msg) => (
        <div key={msg.id}>
          {msg.role === 'user' ? (
            <UserMessage content={msg.content} />
          ) : (
            <AIMessage
              content={msg.content}
              isThinking={msg.isThinking}
              isPending={msg.isPending}
              thinkingPhase={msg.thinkingPhase}
              results={msg.results}
              sceneResult={msg.sceneResult}
              relations={msg.relations}
              dubInfo={msg.dubInfo}
              isStreaming={msg.isStreaming}
              flavor={msg.flavor}
            />
          )}
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
};

export default MessageThread;
