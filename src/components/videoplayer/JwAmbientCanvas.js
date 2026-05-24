"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

const JWPLAYER_SCRIPT = "https://ssl.p.jwpcdn.com/player/v/8.33.2/jwplayer.js";
const JWPLAYER_KEY = "cLGMn8T20tGvW+0eXPhq4NNmLB57TrscPjd1IyJF84o=";

let jwScriptPromise = null;

function shouldProxyAmbientUrl(url) {
  if (!url || typeof window === "undefined") return false;

  try {
    const parsed = new URL(url, window.location.href);
    if (!/^https?:$/i.test(parsed.protocol)) return false;
    if (parsed.origin === window.location.origin) return false;

    const pathname = parsed.pathname.toLowerCase();
    const fileParam = String(parsed.searchParams.get("file") || "").toLowerCase();
    const hostname = parsed.hostname.toLowerCase();

    const isAllowedCdn =
      /^vault-[\w-]+\.kwik\.cx$/i.test(hostname) ||
      /^vault-[\w-]+\.(uwucdn|owocdn)\.top$/i.test(hostname) ||
      hostname === "kwik.cx" ||
      /(^|\.)kwik\.cx$/i.test(hostname) ||
      /(^|\.)uwucdn\.top$/i.test(hostname) ||
      /(^|\.)owocdn\.top$/i.test(hostname) ||
      /vidmoly/i.test(hostname) ||
      /vmeas/i.test(hostname) ||
      /vmwesa/i.test(hostname) ||
      /sprintcdn/i.test(hostname) ||
      /r66nv9ed/i.test(hostname) ||
      /owphbf24/i.test(hostname) ||
      /(^|\.)bysedikamoum\.com$/i.test(hostname) ||
      /(^|\.)rpmvip\.com$/i.test(hostname) ||
      /(^|\.)rpmvid\.com$/i.test(hostname) ||
      /(^|\.)rpmplay\.me$/i.test(hostname) ||
      /megaplay/i.test(hostname) ||
      /mewstream/i.test(hostname) ||
      /\.buzz$/i.test(hostname) ||
      /streamzone/i.test(hostname) ||
      /lostproject\.club/i.test(hostname) ||
      /auroriontravel\.shop/i.test(hostname) ||
      /smartsolutions\.cyou/i.test(hostname) ||
      /(^|\.)web24code\.site$/i.test(hostname) ||
      /(^|\.)net22lab\.site$/i.test(hostname) ||
      /(^|\.)app28base\.site$/i.test(hostname) ||
      /(^|\.)tech20hub\.site$/i.test(hostname) ||
      /(^|\.)code29wave\.site$/i.test(hostname) ||
      /^[\w-]*\d[\w-]*\.site$/i.test(hostname) ||
      /^[\w-]+\.[\w-]*\d[\w-]*\.site$/i.test(hostname);

    // Some CDN links don't have extensions but are still media files (MP4/HLS).
    // If it's from an allowed CDN, we should proxy it to avoid CORS issues.
    if (isAllowedCdn) return true;

    const hasPlayableExtension =
      /\.(mp4|m4v|webm|m3u8)(?:$|\?)/i.test(pathname) ||
      /\.(mp4|m4v|webm|m3u8)(?:$|\?)/i.test(fileParam) ||
      pathname.includes("/mp4/") ||
      pathname.includes("/m3u8/");

    return hasPlayableExtension;
  } catch {
    return false;
  }
}

function buildAmbientSourceUrl(source) {
  if (!source || typeof window === "undefined") return source;
  if (!shouldProxyAmbientUrl(source)) return source;
  return `/api/hlsproxy?url=${encodeURIComponent(source)}`;
}

function ensureAmbientLayer(anchorNode) {
  if (typeof document === "undefined") return null;
  if (!anchorNode) return null;

  if (window.getComputedStyle(anchorNode).position === "static") {
    anchorNode.style.position = "relative";
  }

  let layer = anchorNode.querySelector(":scope > [data-player-ambient-layer='true']");
  if (!layer) {
    layer = document.createElement("div");
    layer.setAttribute("data-player-ambient-layer", "true");
    anchorNode.prepend(layer);
  }

  Object.assign(layer.style, {
    position: "absolute",
    inset: "0px",
    overflow: "visible",
    pointerEvents: "none",
    zIndex: "0",
  });

  return {
    target: layer,
  };
}

function loadJwPlayer() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.jwplayer) return Promise.resolve(true);
  if (jwScriptPromise) return jwScriptPromise;

  jwScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = JWPLAYER_SCRIPT;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = reject;
    document.head.appendChild(script);
  });

  return jwScriptPromise;
}

function guessMediaType(url) {
  if (!url) return "video/mp4";
  const resolved = (() => {
    try {
      const parsed = new URL(
        url,
        typeof window !== "undefined" ? window.location.href : "http://localhost",
      );
      return parsed.searchParams.get("url") || url;
    } catch {
      return url;
    }
  })();

  return /\.m3u8($|\?)/i.test(resolved) ? "application/x-mpegurl" : "video/mp4";
}

function isDomElement(value) {
  return Boolean(value && typeof value.getBoundingClientRect === "function");
}

function resolveAnchorElement(anchorRef) {
  const candidate = anchorRef?.current;
  if (!candidate) return null;
  if (isDomElement(candidate)) return candidate;
  if (isDomElement(candidate?.el)) return candidate.el;
  if (isDomElement(candidate?.current)) return candidate.current;
  if (isDomElement(candidate?.el?.current)) return candidate.el.current;
  return null;
}

function resolveAmbientMediaElement(shellRef) {
  const candidate = shellRef.current?.querySelector?.(".jw-video");
  return isDomElement(candidate) ? candidate : null;
}

/**
 * @typedef {Object} JwAmbientCanvasProps
 * @property {boolean} [enabled=false]
 * @property {string | null} [source=null]
 * @property {number} [currentTime=0]
 * @property {boolean} [paused=true]
 * @property {React.RefObject<any>} [anchorRef]
 * @property {string} [className=""]
 * @property {string} [readyClassName=""]
 * @property {string} [inactiveClassName=""]
 * @property {((ready: boolean) => void) | null} [onReadyChange=null]
 */

/** @type {React.FC<JwAmbientCanvasProps>} */
export default function JwAmbientCanvas({
  enabled = false,
  source = null,
  currentTime = 0,
  paused = true,
  anchorRef,
  className = "",
  readyClassName = "",
  inactiveClassName = "",
  onReadyChange = null,
}) {
  const hostId = useId().replace(/:/g, "");
  const shellRef = useRef(null);
  const portalCanvasRef = useRef(null);
  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const frameReadyRef = useRef(false);
  const desiredPlaybackRef = useRef({
    currentTime: 0,
    paused: true,
  });
  const [portalTarget, setPortalTarget] = useState(null);
  const [portalStyle, setPortalStyle] = useState(null);
  const [scriptReady, setScriptReady] = useState(
    Boolean(typeof window !== "undefined" && window.jwplayer),
  );
  const [frameReady, setFrameReady] = useState(false);
  const ambientSource = useMemo(() => buildAmbientSourceUrl(source), [source]);

  const syncPlayerState = React.useCallback((player, options = {}) => {
    if (!player || !readyRef.current) return;

    const {
      forceSeek = false,
      currentTime: desiredTimeInput = desiredPlaybackRef.current.currentTime,
      paused: desiredPaused = desiredPlaybackRef.current.paused,
    } = options;

    const desiredTime = Number(desiredTimeInput) || 0;
    const playerTime =
      typeof player.getPosition === "function" ? Number(player.getPosition()) || 0 : 0;
    const drift = Math.abs(playerTime - desiredTime);
    const seekTolerance = desiredPaused ? 0.015 : 0.035;
    const media = resolveAmbientMediaElement(shellRef);

    if (media) {
      if (forceSeek || drift > seekTolerance) {
        try {
          media.currentTime = desiredTime;
        } catch {
          if (typeof player.seek === "function") {
            player.seek(desiredTime);
          }
        }
      }

      if (desiredPaused) {
        if (!media.paused) {
          media.pause();
        }
      } else if (media.paused) {
        media.play().catch(() => {});
      }

      if (typeof player.pause === "function" && desiredPaused) {
        player.pause(true);
      } else if (typeof player.play === "function" && !desiredPaused) {
        player.play();
      }
    } else if ((forceSeek || drift > seekTolerance) && typeof player.seek === "function") {
      player.seek(desiredTime);
    }

    if (typeof player.setMute === "function") player.setMute(true);
    if (typeof player.setVolume === "function") player.setVolume(0);
  }, []);

  useEffect(() => {
    frameReadyRef.current = frameReady;
  }, [frameReady]);

  useEffect(() => {
    desiredPlaybackRef.current = {
      currentTime: Number(currentTime) || 0,
      paused: paused !== false,
    };
  }, [currentTime, paused]);

  useEffect(() => {
    onReadyChange?.(frameReady);
  }, [frameReady, onReadyChange]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const updateBounds = () => {
      const anchorNode =
        resolveAnchorElement(anchorRef) || document.getElementById("player-container");
      if (!anchorNode) {
        setPortalStyle(null);
        return;
      }

      const portalHost = document.getElementById("player-container") || anchorNode;
      const ambientLayer = ensureAmbientLayer(portalHost);
      if (!ambientLayer?.target) {
        setPortalStyle(null);
        return;
      }

      setPortalTarget((current) => (current === ambientLayer.target ? current : ambientLayer.target));

      const anchorRect = anchorNode.getBoundingClientRect();
      const hostRect = portalHost.getBoundingClientRect();
      const isMobile = window.innerWidth < 768;
      const width = isMobile
        ? Math.max(anchorRect.width * 1.12, window.innerWidth * 0.96)
        : Math.max(anchorRect.width * 1.22, window.innerWidth * 0.82);
      const height = isMobile
        ? Math.max(anchorRect.height * 1.36, window.innerHeight * 0.42)
        : Math.max(anchorRect.height * 1.24, window.innerHeight * 0.48);

      setPortalStyle({
        position: "absolute",
        left: (anchorRect.left - hostRect.left) + anchorRect.width / 2,
        top: (anchorRect.top - hostRect.top) + anchorRect.height / 2,
        width,
        height,
        transform: "translate(-50%, -50%)",
        zIndex: 0,
      });
    };

    updateBounds();

    const anchorNode =
      resolveAnchorElement(anchorRef) || document.getElementById("player-container");
    const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(updateBounds) : null;
    if (resizeObserver && anchorNode) {
      resizeObserver.observe(anchorNode);
    }
    window.addEventListener("resize", updateBounds);
    window.addEventListener("scroll", updateBounds, true);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateBounds);
      window.removeEventListener("scroll", updateBounds, true);
    };
  }, [anchorRef, enabled, source]);

  useEffect(() => {
    if (!enabled || !ambientSource) {
      setFrameReady(false);
      return undefined;
    }

    let cancelled = false;

    loadJwPlayer()
      .then(() => {
        if (cancelled) return;
        window.jwplayer.key = JWPLAYER_KEY;
        setScriptReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setScriptReady(false);
          setFrameReady(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [ambientSource, enabled]);

  useEffect(() => {
    if (!enabled || !scriptReady || !ambientSource || typeof window === "undefined") return undefined;

    const mount = window.jwplayer(hostId);
    playerRef.current = mount;
    readyRef.current = false;
    setFrameReady(false);

    mount.setup({
      sources: [
        {
          file: ambientSource,
          type: guessMediaType(ambientSource),
        },
      ],
      width: "100%",
      height: "100%",
      autostart: true,
      controls: false,
      mute: true,
      volume: 0,
      displaytitle: false,
      displaydescription: false,
      stretching: "fill",
      repeat: false,
      stretching: "fill",
    });

    const handleReady = () => {
      readyRef.current = true;
      if (typeof mount.setMute === "function") mount.setMute(true);
      if (typeof mount.setVolume === "function") mount.setVolume(0);
      const video = resolveAmbientMediaElement(shellRef);
      if (video) {
        video.muted = true;
        video.defaultMuted = true;
        video.playsInline = true;
        video.autoplay = true;
        video.preload = "auto";
        video.crossOrigin = "anonymous";
      }
      syncPlayerState(mount, { forceSeek: true });
    };

    mount.on("ready", handleReady);
    mount.on("beforePlay", () => {
      const video = document.querySelector(`#${hostId} video`) || resolveAmbientMediaElement(shellRef);
      if (video && !video.crossOrigin) {
        video.crossOrigin = "anonymous";
      }
    });
    mount.on("firstFrame", () => {
      frameReadyRef.current = true;
      setFrameReady(true);
    });
    mount.on("error", () => {
      frameReadyRef.current = false;
      setFrameReady(false);
    });
    mount.on("setupError", () => {
      frameReadyRef.current = false;
      setFrameReady(false);
    });

    return () => {
      readyRef.current = false;
      frameReadyRef.current = false;
      setFrameReady(false);
      try {
        mount.remove();
      } catch {
        // Ignore stale JW cleanup failures.
      }
    };
  }, [ambientSource, enabled, hostId, scriptReady, syncPlayerState]);

  useEffect(() => {
    const player = playerRef.current;
    if (!enabled || !player || !readyRef.current) return;

    syncPlayerState(player, {
      currentTime,
      paused,
      forceSeek: true,
    });
  }, [currentTime, enabled, paused, syncPlayerState]);

  useEffect(() => {
    if (!enabled || !readyRef.current) return undefined;

    const sync = () => {
      const player = playerRef.current;
      if (player && readyRef.current) {
        syncPlayerState(player);
      }
    };

    sync();
    const intervalId = window.setInterval(sync, paused ? 160 : 96);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [enabled, paused, syncPlayerState]);

  useEffect(() => {
    if (!enabled) {
      onReadyChange?.(false);
      return undefined;
    }

    let rafId = null;
    let lastDrawAt = 0;

    const drawIntoCanvas = (canvas, video) => {
      if (!canvas) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;

      const width = canvas.clientWidth || 640;
      const height = canvas.clientHeight || 360;

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      if (!video || video.readyState < 2) return false;

      try {
        ctx.drawImage(video, 0, 0, width, height);
        const pixels = ctx.getImageData(0, 0, width, height);
        return true;
      } catch (e) {
        // Canvas is tainted — gracefully degrade, don't crash
        console.warn("[Ambient] Canvas tainted, skipping frame:", e.message);
        return false;
      }
    };

    const draw = (timestamp) => {
      const targetFrameMs = desiredPlaybackRef.current.paused ? 120 : 40;
      if (timestamp - lastDrawAt < targetFrameMs) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }

      lastDrawAt = timestamp;
      
      const anchorNode = resolveAnchorElement(anchorRef);
      let video = null;

      if (anchorNode) {
        if (anchorNode instanceof HTMLIFrameElement) {
          try {
            video = anchorNode.contentDocument?.querySelector("video:not([data-jw-ambient-video='true'])") ||
                    anchorNode.contentDocument?.querySelector(".jw-video") ||
                    null;
          } catch (e) {
            // Ignore potential cross-origin iframe security errors
          }
        } else {
          video = anchorNode.querySelector?.("video:not([data-jw-ambient-video='true'])") ||
                  anchorNode.querySelector?.(".vds-video") ||
                  null;
        }
      }

      if (!video) {
        video = shellRef.current?.querySelector?.(".jw-video");
      }

      const didDraw = drawIntoCanvas(portalCanvasRef.current, video);

      if (didDraw && !frameReadyRef.current) {
        frameReadyRef.current = true;
        setFrameReady(true);
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [ambientSource, enabled, onReadyChange, anchorRef]);

  if (!enabled || !ambientSource) return null;

  return (
    <>
      <div
        ref={shellRef}
        data-jw-ambient="true"
        aria-hidden="true"
        className="pointer-events-none fixed left-[-10000px] top-[-10000px] overflow-hidden opacity-[0.01]"
        style={{ width: 320, height: 180 }}
      >
        <div id={hostId} className="h-full w-full" />
      </div>
      {portalTarget && portalStyle
        ? createPortal(
            <canvas
              ref={portalCanvasRef}
              aria-hidden="true"
              style={portalStyle}
              className={`${className} ${frameReady ? readyClassName : inactiveClassName}`.trim()}
            />,
            portalTarget,
          )
        : null}
    </>
  );
}
