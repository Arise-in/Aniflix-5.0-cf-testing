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
  googleAccessToken,
}) {
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [selectedPersona, setSelectedPersona] = useState(defaultPersonaId);
  const [planState, setPlanState] = useState({
    loading: false,
    error: null,
    plan: "Checking...",
    modelsCount: 0,
    rateLimit: "Unknown",
    hasPro: false,
  });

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

  useEffect(() => {
    if (!isOpen) return;
    
    if (!googleAccessToken) {
      setPlanState({
        loading: false,
        error: "No Google token found. Refreshed login is required.",
        plan: "None / Unauthorized",
        modelsCount: 0,
        rateLimit: "0 RPM / 0 TPM",
        hasPro: false,
      });
      return;
    }

    setPlanState(prev => ({ ...prev, loading: true, error: null }));

    fetch("https://generativelanguage.googleapis.com/v1beta/models", {
      headers: {
        "Authorization": `Bearer ${googleAccessToken}`,
      }
    })
      .then(async (res) => {
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          let msg = `Status ${res.status}`;
          if (text.includes("invalid") || res.status === 401) {
            msg = "Token Expired or Unauthorized (Status 401)";
          }
          throw new Error(msg);
        }
        return res.json();
      })
      .then((data) => {
        const models = Array.isArray(data.models) ? data.models.map(m => m.name) : [];
        const hasPro = models.some(m => m.includes("gemini-3.1-pro") || m.includes("gemini-2.5-pro"));
        
        setPlanState({
          loading: false,
          error: null,
          plan: hasPro ? "Developer / Pro Tier" : "Standard Free Tier",
          modelsCount: models.length,
          rateLimit: hasPro ? "360 RPM / 120,000 TPM" : "15 RPM / 32,000 TPM",
          hasPro,
        });
      })
      .catch((err) => {
        setPlanState({
          loading: false,
          error: err.message,
          plan: "Access Blocked / Expired",
          modelsCount: 0,
          rateLimit: "0 RPM",
          hasPro: false,
        });
      });
  }, [isOpen, googleAccessToken]);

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

                <div className={`${styles.shellSurface} rounded-[1.15rem] p-4 border border-white/5`}>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold tracking-wide text-white/95">Gemini Plan & Quotas</p>
                      {planState.loading ? (
                        <span className="text-[10px] uppercase font-bold tracking-wider text-primary animate-pulse">Checking...</span>
                      ) : planState.error ? (
                        <span className="text-[10px] uppercase font-bold tracking-wider text-[#e8002d]">Blocked</span>
                      ) : (
                        <span className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded ${planState.hasPro ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-blue-500/10 text-blue-400 border border-blue-500/20"}`}>
                          {planState.plan}
                        </span>
                      )}
                    </div>
                    
                    <div className="space-y-2.5 text-xs text-white/70">
                      {planState.error ? (
                        <div className="bg-[#e8002d]/5 border border-[#e8002d]/15 rounded-xl p-3 text-[#e8002d] space-y-1.5">
                          <p className="font-semibold text-white/95">⚠️ Access Unauthorized</p>
                          <p className="leading-relaxed opacity-90 text-[11px]">{planState.error}</p>
                          <p className="opacity-75 pt-1 text-[10px] leading-normal">
                            Your Google account token is expired or lacks the active Generative Language scope. Please click "Refresh Google Access Token" above to re-authorize.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2 bg-black/20 p-2.5 rounded-xl border border-white/5">
                          <div className="space-y-0.5">
                            <span className="text-[10px] text-white/40 uppercase font-semibold">Active Plan</span>
                            <p className="font-semibold text-white/90">{planState.plan}</p>
                          </div>
                          <div className="space-y-0.5">
                            <span className="text-[10px] text-white/40 uppercase font-semibold">Rate Limit</span>
                            <p className="font-semibold text-white/90">{planState.rateLimit}</p>
                          </div>
                          <div className="space-y-0.5 col-span-2 pt-1.5 border-t border-white/5 mt-1">
                            <span className="text-[10px] text-white/40 uppercase font-semibold">API Quota / Tokens Status</span>
                            <p className="font-medium text-white/80 leading-relaxed text-[11px] mt-0.5">
                              {planState.hasPro 
                                ? "Developer tier unlocked. Access to high-capacity gemini-3.1-pro/gemini-2.5-pro models is active."
                                : "Free tier limits apply (15 RPM). Engine will fall back to Flash models automatically if overloaded."}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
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
