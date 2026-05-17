"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown } from "lucide-react";
import UserMessage from "./UserMessage";
import AIMessage from "./AIMessage";
import styles from "./AIPage.module.css";

export default function MessageThread({ messages }) {
  const threadRef = useRef(null);
  const innerRef = useRef(null);
  const bottomRef = useRef(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [showScrollButton, setShowScrollButton] = useState(false);

  const scrollToBottom = useCallback((behavior = "smooth") => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ block: "end", behavior });
    }
    setAutoScroll(true);
    setShowScrollButton(false);
  }, []);

  useEffect(() => {
    if (!autoScroll) return;
    scrollToBottom(messages.length > 1 ? "smooth" : "auto");
  }, [autoScroll, messages, scrollToBottom]);

  useEffect(() => {
    const inner = innerRef.current;
    if (!inner || typeof ResizeObserver === "undefined") return undefined;

    const observer = new ResizeObserver(() => {
      if (autoScroll) {
        scrollToBottom("auto");
      }
    });

    observer.observe(inner);
    return () => observer.disconnect();
  }, [autoScroll, scrollToBottom]);

  const handleScroll = () => {
    const element = threadRef.current;
    if (!element) return;

    const distanceFromBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    const nearBottom = distanceFromBottom <= 56;

    setShowScrollButton(!nearBottom);

    if (nearBottom) {
      setAutoScroll(true);
    } else if (distanceFromBottom > 120) {
      setAutoScroll(false);
    }
  };

  return (
    <div className={styles.threadViewport}>
      <div
        ref={threadRef}
        className={styles.threadShell}
        data-lenis-prevent
        data-lenis-prevent-wheel
        data-lenis-prevent-touch
        onScroll={handleScroll}
      >
        <div ref={innerRef} className={styles.threadInner}>
          <AnimatePresence initial={false}>
            {messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                className={styles.messageFade}
              >
                {message.role === "user" ? (
                  <UserMessage
                    content={message.content}
                    imageUrl={message.imageUrl}
                  />
                ) : (
                  <AIMessage message={message} />
                )}
              </motion.div>
            ))}
          </AnimatePresence>
          <div ref={bottomRef} />
        </div>
      </div>

      <div
        className={`${styles.scrollControl} ${showScrollButton ? styles.scrollControlVisible : ""}`}
      >
        <button
          type="button"
          className={styles.scrollButton}
          onClick={() => scrollToBottom("smooth")}
        >
          <span className={styles.scrollButtonLabel}>Latest</span>
          <ArrowDown size={15} />
        </button>
      </div>
    </div>
  );
}
