"use client";

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ExternalLink, Instagram, Send, Sparkles, X } from 'lucide-react';

const STORAGE_KEY = 'social_prompt_dismissed_at';
const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;

function DiscordIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037 19.736 19.736 0 0 0-4.885 1.515.069.069 0 0 0-.032.027C.533 9.048-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z" />
    </svg>
  );
}

export default function SocialPrompt() {
  const [isVisible, setIsVisible] = useState(false);

  const socialLinks = useMemo(() => ([
    {
      name: 'Telegram',
      handle: '@Arise_Officials',
      url: 'https://t.me/Arise_Officials',
      icon: <Send className="h-[18px] w-[18px]" strokeWidth={2} />,
      accent: 'from-sky-400/30 via-sky-400/10 to-transparent',
      border: 'border-sky-400/20',
      label: 'Fast updates',
    },
    {
      name: 'Discord',
      handle: 'Join server',
      url: 'https://discord.gg/5FmDUSMw67',
      icon: <DiscordIcon />,
      accent: 'from-indigo-400/30 via-indigo-400/10 to-transparent',
      border: 'border-indigo-400/20',
      label: 'Community chat',
    },
    {
      name: 'Instagram',
      handle: '@aniflix.in_',
      url: 'https://www.instagram.com/aniflix.in_/',
      icon: <Instagram className="h-[18px] w-[18px]" strokeWidth={2} />,
      accent: 'from-rose-400/30 via-orange-400/10 to-transparent',
      border: 'border-rose-400/20',
      label: 'Drops and clips',
    },
  ]), []);

  useEffect(() => {
    const dismissedAt = localStorage.getItem(STORAGE_KEY);
    const now = Date.now();

    if (!dismissedAt || now - Number(dismissedAt) >= TWENTY_FOUR_HOURS) {
      const timer = window.setTimeout(() => {
        setIsVisible(true);
      }, 3000);

      return () => window.clearTimeout(timer);
    }

    return undefined;
  }, []);

  const handleClose = (event) => {
    event?.stopPropagation?.();
    localStorage.setItem(STORAGE_KEY, String(Date.now()));
    setIsVisible(false);
  };

  return (
    <AnimatePresence>
      {isVisible ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-end justify-center p-3 sm:items-center sm:p-4"
          onClick={handleClose}
        >
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md" />

          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            onClick={(event) => event.stopPropagation()}
            className="relative flex w-full max-w-[440px] max-h-[calc(100vh-1.5rem)] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[#0a0a0f]/95 shadow-[0_30px_110px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:max-h-[min(720px,calc(100vh-2rem))] sm:rounded-[30px]"
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(239,68,68,0.16),transparent_35%),radial-gradient(circle_at_bottom_right,rgba(255,255,255,0.08),transparent_35%)]" />

            <button
              type="button"
              onClick={handleClose}
              className="absolute right-4 top-4 z-10 rounded-full p-2 text-white/35 transition hover:bg-white/5 hover:text-white/70"
              aria-label="Dismiss social prompt"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="relative overflow-y-auto px-4 pb-4 pt-5 sm:px-7 sm:pb-6 sm:pt-7">
              <div className="flex items-center justify-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-primary/80">
                <Sparkles className="h-3.5 w-3.5" />
                Community
              </div>

              <h2 className="mx-auto mt-3 max-w-[260px] text-center text-[26px] font-semibold leading-[1.05] tracking-[-0.04em] text-white sm:text-[30px]">
                Stay in the Aniflix loop
              </h2>
              <p className="mx-auto mt-3 max-w-[290px] text-center text-sm leading-6 text-white/55">
                Follow the channels we actually update for release notes, stream fixes, and community drops.
              </p>

              <div className="mt-6 space-y-3 sm:mt-7">
                {socialLinks.map((social, index) => (
                  <motion.a
                    key={social.name}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.08 + index * 0.05 }}
                    className={`group relative flex items-center gap-3 overflow-hidden rounded-[22px] border ${social.border} bg-white/[0.03] px-3.5 py-3.5 transition hover:bg-white/[0.06] sm:gap-4 sm:rounded-[24px] sm:px-4 sm:py-4`}
                  >
                    <div className={`absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100 bg-gradient-to-r ${social.accent}`} />

                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] border border-white/10 bg-white/5 text-white sm:h-12 sm:w-12 sm:rounded-[18px]">
                      {social.icon}
                    </div>

                    <div className="relative min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white">
                        {social.name}
                      </p>
                      <p className="mt-1 text-xs text-white/45">
                        {social.label}
                      </p>
                    </div>

                    <div className="relative flex items-center gap-2 text-right">
                      <div className="hidden text-[11px] text-white/35 sm:block">
                        {social.handle}
                      </div>
                      <ExternalLink className="h-4 w-4 text-white/35 transition group-hover:text-white/70" />
                    </div>
                  </motion.a>
                ))}
              </div>

              <div className="mt-5 flex items-start gap-2 rounded-[22px] border border-white/8 bg-white/[0.03] px-4 py-3 text-xs leading-5 text-white/45 sm:mt-6 sm:items-center">
                <span className="inline-flex h-2 w-2 rounded-full bg-primary" />
                Social links only. Friend alerts now show separately as live in-app and system notifications.
              </div>
            </div>

            <div className="relative flex flex-col border-t border-white/6 bg-white/[0.02] sm:flex-row">
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex flex-1 items-center justify-center px-5 py-4 text-sm font-medium text-white/50 transition hover:bg-white/[0.04] hover:text-white/75"
              >
                Maybe later
              </button>
              <div className="h-px bg-white/6 sm:h-auto sm:w-px" />
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex flex-1 items-center justify-center gap-2 px-5 py-4 text-sm font-semibold text-white transition hover:bg-primary/10"
              >
                All set
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
