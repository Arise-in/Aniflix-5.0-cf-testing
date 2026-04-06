import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import ThinkingIndicator, { ThinkingPhase } from './ThinkingIndicator';
import DoodleFace from './DoodleFace';
import ResultsRenderer from './ResultsRenderer';
import { AnimeItem } from '@/context/AniflixContext';
import { AniListMedia } from '@/skills/anilistQuery';

interface ResultItem {
  anime: AnimeItem;
  anilistData?: AniListMedia | null;
  reason?: string;
  flavorText?: string;
}

interface SceneResult {
  anime?: AnimeItem;
  anilistData?: AniListMedia | null;
  episode?: number | null;
  timestamp?: string;
  similarity?: number;
  flavorText?: string;
  videoUrl?: string;
  otherMatches?: {
    anime?: AnimeItem;
    anilistData?: AniListMedia | null;
    episode?: number | null;
    similarity?: number;
  }[];
}

interface RelationItem {
  anilist_id: string | number;
  name: string;
  type: string;
  status?: string;
  year?: string;
  episodes?: number;
}

interface AIMessageProps {
  content: string;
  isThinking?: boolean;
  thinkingPhase?: ThinkingPhase;
  isPending?: boolean;
  results?: ResultItem[];
  sceneResult?: SceneResult;
  relations?: RelationItem[];
  dubInfo?: { name: string; dubbed: boolean; sources: string[] };
  isStreaming?: boolean;
  flavor?: string;
}

const AIMessage: React.FC<AIMessageProps> = ({
  content,
  isThinking,
  thinkingPhase = 'thinking',
  isPending,
  results,
  sceneResult,
  relations,
  dubInfo,
  isStreaming,
  flavor,
}) => {
  const [displayedText, setDisplayedText] = useState('');
  const [textDone, setTextDone] = useState(false);

  useEffect(() => {
    if (isThinking || isPending || !content) {
      setDisplayedText('');
      setTextDone(false);
      return;
    }

    const isCasual = !results?.length && !sceneResult && !relations?.length && !dubInfo;

    if (isCasual && isStreaming) {
      setDisplayedText('');
      setTextDone(false);
      let i = 0;
      const interval = setInterval(() => {
        i++;
        setDisplayedText(content.slice(0, i));
        if (i >= content.length) {
          clearInterval(interval);
          setTextDone(true);
        }
      }, 13);
      return () => clearInterval(interval);
    }

    if (!isCasual) {
      setDisplayedText('');
      setTextDone(false);
      let i = 0;
      const interval = setInterval(() => {
        i++;
        setDisplayedText(content.slice(0, i));
        if (i >= content.length) {
          clearInterval(interval);
          setTimeout(() => setTextDone(true), 200);
        }
      }, 16);
      return () => clearInterval(interval);
    }

    setDisplayedText(content);
    setTextDone(true);
  }, [content, isThinking, isPending, results, sceneResult, relations, dubInfo, isStreaming]);

  if (isPending) {
    return <DoodleFace />;
  }

  if (isThinking) {
    return (
      <div className="flex justify-start">
        <ThinkingIndicator phase={thinkingPhase} />
      </div>
    );
  }

  const hasResults = (results && results.length > 0) || sceneResult || (relations && relations.length > 0) || dubInfo;
  const showCursor = !textDone && !hasResults;

  return (
    <div className="flex justify-start fade-in">
      <div className="max-w-[90%] w-full">
        {displayedText && (
          <div className={`ai-bubble px-5 py-4 mb-2 ${showCursor ? 'typewriter-cursor' : ''}`}>
            <div className="text-sm text-foreground/90 prose prose-invert prose-sm max-w-none">
              <ReactMarkdown>{displayedText}</ReactMarkdown>
            </div>
          </div>
        )}
        {flavor && textDone && (
          <p className="text-xs text-primary italic font-body mb-2 px-2">{flavor}</p>
        )}
        {textDone && hasResults && (
          <ResultsRenderer results={results} sceneResult={sceneResult} relations={relations} dubInfo={dubInfo} />
        )}
      </div>
    </div>
  );
};

export default AIMessage;
