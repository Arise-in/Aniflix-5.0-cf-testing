"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { aiPersonas, defaultPersonaId } from "@/lib/ai/personas";
import styles from "./AIPage.module.css";

export default function SettingsPanel({
  isOpen,
  onClose,
  onClearConversation,
  ttsSupported = true,
  onPersonaChange,
  signInWithGoogle,
}) {
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [selectedPersona, setSelectedPersona] = useState(defaultPersonaId);

  useEffect(() => {
    if (typeof window === "undefined" || !isOpen) return;
    setTtsEnabled(
      localStorage.getItem("aniflix_tts") === "true" ||
        localStorage.getItem("aniflix_tts_enabled") === "true",
    );
    setSelectedPersona(
      localStorage.getItem("aniflix_ai_persona") || defaultPersonaId,
    );
  }, [isOpen]);

  const handleSave = () => {
    localStorage.setItem("aniflix_tts", String(ttsEnabled));
    localStorage.setItem("aniflix_tts_enabled", String(ttsEnabled));
    localStorage.setItem("aniflix_ai_persona", selectedPersona);
    if (typeof onPersonaChange === "function") {
      onPersonaChange(selectedPersona);
    }
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen ? (
        <>
          <motion.button
            type="button"
            className={styles.drawerBackdrop}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            aria-label="Close Sense settings"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className={styles.drawerPanel}
          >
            <div className="flex h-full flex-col gap-6">
              <div className={styles.drawerHeader}>
                <div className="space-y-1">
                  <h2 className="font-[var(--font-rajdhani)] text-[1.35rem] font-semibold tracking-[0.04em]">
                    Sense Settings
                  </h2>
                  <p className={`${styles.drawerHint} text-sm`}>
                    Memory stays local, the shell stays untouched, and only the
                    AI layer reads your key.
                  </p>
                </div>
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={onClose}
                  aria-label="Close settings"
                >
                  <X size={18} />
                </button>
              </div>

              <div className={`${styles.scrollableContent} space-y-5 py-1`}>
                <div className={`${styles.shellSurface} rounded-[1.15rem] p-4`}>
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <p className="text-sm font-medium">Google access only</p>
                      <p className={`${styles.drawerHint} text-xs`}>
                        Sense now runs through the app server for signed-in Google
                        users. Email sessions do not unlock this room.
                      </p>
                    </div>
                    {typeof signInWithGoogle === "function" ? (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await signInWithGoogle();
                            toast.success("Google access token successfully refreshed!");
                          } catch (err) {
                            toast.error("Failed to refresh: " + err.message);
                          }
                        }}
                        className="w-full rounded-xl bg-[#e8002d]/10 border border-[#e8002d]/20 hover:bg-[#e8002d]/20 p-2.5 text-xs text-white/90 font-semibold outline-none transition-colors"
                      >
                        Refresh Google Access Token
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className={`${styles.shellSurface} rounded-[1.15rem] p-4`}>
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <p className="text-sm font-medium">AI Persona</p>
                      <p className={`${styles.drawerHint} text-xs`}>
                        Choose who you want to talk to.
                      </p>
                    </div>
                    <select
                      className="w-full rounded-xl bg-black/40 border border-primary/20 p-2.5 text-sm text-white/90 outline-none focus:border-primary/50 transition-colors"
                      value={selectedPersona}
                      onChange={(e) => setSelectedPersona(e.target.value)}
                    >
                      {aiPersonas.map((persona) => (
                        <option
                          key={persona.id}
                          value={persona.id}
                          className="bg-[#0f0f13] text-white"
                        >
                          {persona.avatar} {persona.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className={`${styles.shellSurface} rounded-[1.15rem] p-4`}>
                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium">Auto-speak replies</p>
                      <p className={`${styles.drawerHint} text-xs`}>
                        {ttsSupported
                          ? "Read the assistant out loud after each answer."
                          : "Speech synthesis is not available in this browser."}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={`${styles.toggleTrack} ${ttsEnabled ? styles.toggleTrackActive : ""}`}
                      onClick={() =>
                        ttsSupported && setTtsEnabled((current) => !current)
                      }
                      aria-label="Toggle auto-speak"
                    >
                      <span
                        className={`${styles.toggleKnob} ${ttsEnabled ? styles.toggleKnobActive : ""}`}
                      />
                    </button>
                  </div>
                </div>

                <div className={`${styles.shellSurface} rounded-[1.15rem] p-4`}>
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Conversation memory</p>
                    <p className={`${styles.drawerHint} text-xs`}>
                      The last 40 exchanges live in local storage. The most
                      recent 6 are injected as live context.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-auto space-y-3">
                {onClearConversation ? (
                  <button
                    type="button"
                    className={`${styles.actionLink} w-full justify-center`}
                    onClick={() => {
                      onClearConversation();
                      onClose();
                    }}
                  >
                    <Trash2 size={15} />
                    Clear current thread
                  </button>
                ) : null}
                <div className={styles.drawerFooter}>
                  <button
                    type="button"
                    className={`${styles.sendButton} ${styles.fullWidthButton}`}
                    onClick={handleSave}
                  >
                    Save Preferences
                  </button>
                </div>
              </div>
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}
