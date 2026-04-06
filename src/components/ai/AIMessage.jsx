"use client";

import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { SenseIcon } from "@/lib/SvgIcons";
import MarkdownRenderer from "./MarkdownRenderer";
import ThinkingIndicator from "./ThinkingIndicator";
import ResultsRenderer from "./ResultsRenderer";
import styles from "./AIPage.module.css";

export default function AIMessage({ message }) {
  const [displayedText, setDisplayedText] = useState("");
  const [textDone, setTextDone] = useState(false);

  const hasStructuredResults =
    Boolean(message.results?.length) || Boolean(message.sceneResult) || Boolean(message.relations?.length) || Boolean(message.dubInfo);
  const responseState = message.sceneResult ? "Scene read" : hasStructuredResults ? "Recommendations" : "Reply";

  useEffect(() => {
    if (message.isThinking || !message.content) {
      setDisplayedText("");
      setTextDone(false);
      return;
    }

    const target = String(message.content || "");
    const step = hasStructuredResults ? 16 : 12;
    let index = 0;
    setDisplayedText("");
    setTextDone(false);

    const timer = window.setInterval(() => {
      index += 1;
      setDisplayedText(target.slice(0, index));

      if (index >= target.length) {
        window.clearInterval(timer);
        setTextDone(true);
      }
    }, message.isStreaming ? step : Math.max(step, 14));

    return () => window.clearInterval(timer);
  }, [hasStructuredResults, message.content, message.isStreaming, message.isThinking]);

  if (message.isThinking) {
    return (
      <div className="flex justify-start">
        <ThinkingIndicator phase={message.thinkingPhase} />
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[92%] space-y-2 md:max-w-[88%]">
        <div className={styles.responseMeta}>
          <div className={styles.responseIdentity}>
            <span className={styles.responseIdentityIcon}>
              <SenseIcon className="h-3.5 w-3.5" />
            </span>
            <span>Aniflix Sense</span>
          </div>
          <div className={styles.responseState}>
            <Sparkles size={12} />
            <span>{responseState}</span>
          </div>
        </div>
        {displayedText ? (
          <div className={`${styles.aiBubble} ${!textDone && !hasStructuredResults ? styles.typewriterCursor : ""}`}>
            <MarkdownRenderer content={displayedText} className={styles.bubbleCopy} />
          </div>
        ) : null}
        {message.flavor && textDone ? (
          <p className={`${styles.bubbleAccent} px-1 text-xs tracking-[0.04em]`}>{message.flavor}</p>
        ) : null}
        {textDone && hasStructuredResults ? (
          <ResultsRenderer
            results={message.results}
            sceneResult={message.sceneResult}
            relations={message.relations}
            dubInfo={message.dubInfo}
          />
        ) : null}
      </div>
    </div>
  );
}
