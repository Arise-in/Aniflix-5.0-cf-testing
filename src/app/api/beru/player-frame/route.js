import path from "node:path";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AMBIENT_ICON_DATA_URI = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
  `<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg"><rect x="84" y="140" width="344" height="232" rx="64" fill="none" stroke="white" stroke-width="14" opacity="0.25"/><rect x="112" y="164" width="288" height="184" rx="52" fill="none" stroke="white" stroke-width="14" opacity="0.45"/><rect x="152" y="196" width="208" height="120" rx="26" fill="white"/><polygon points="238,228 238,284 286,256" fill="black"/></svg>`,
)}`;

function normalizeResolution(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? String(parsed) : "720";
}

function scoreDirectUrl(url) {
  const value = String(url || "");
  if (!value) return -1;

  let score = 0;
  if (/kwik\.cx/i.test(value)) score += 300;
  if (/uwucdn\.top|owocdn\.top/i.test(value)) score += 180;
  if (/\.mp4($|\?)/i.test(value) || /[?&]file=.*\.mp4/i.test(value)) score += 140;

  return score;
}

function pushMockEntry(bucket, entry, isDub) {
  const resolution = normalizeResolution(entry?.resolution);
  const directUrl =
    entry?.mp4 || entry?.streamUrl || entry?.download || entry?.link || null;
  if (!directUrl) return;

  const key = `${isDub ? "eng" : "jap"}:${resolution}`;
  const next = {
    resolution,
    isDub,
    language: isDub ? "eng" : "jap",
    fanSub: entry?.fanSub || entry?.fansub || "Vodes",
    mp4: directUrl,
  };

  const existing = bucket.get(key);
  if (!existing || scoreDirectUrl(next.mp4) > scoreDirectUrl(existing.mp4)) {
    bucket.set(key, next);
  }
}

function buildMockPayload(sources = [], downloads = []) {
  const bucket = new Map();

  for (const source of sources || []) {
    pushMockEntry(bucket, source, source?.isDub === true);
  }

  for (const download of downloads || []) {
    pushMockEntry(bucket, download, download?.isDub === true);
  }

  const sortEntries = (entries) =>
    [...entries].sort(
      (left, right) =>
        (Number.parseInt(right?.resolution, 10) || 0) -
        (Number.parseInt(left?.resolution, 10) || 0),
    );

  return {
    eng: sortEntries(
      [...bucket.values()].filter((entry) => entry.isDub === true),
    ),
    jap: sortEntries(
      [...bucket.values()].filter((entry) => entry.isDub !== true),
    ),
  };
}

function replaceMockBlock(template, mock) {
  return template.replace(
    /const MOCK\s*=\s*\{[\s\S]*?\n\};/,
    `const MOCK = ${JSON.stringify(mock, null, 2)};`,
  );
}

function injectBridge(template, bridgeScript) {
  return template.replace("</body>", `<script>${bridgeScript}</script></body>`);
}

function transformS1Template(template, payload) {
  const mock = buildMockPayload(payload?.sources, payload?.downloads);
  const title = payload?.title || "Episode";
  const initialTrack = payload?.track === "dub" ? "dub" : "sub";
  const initialResolution =
    normalizeResolution(
      (initialTrack === "dub" ? mock.eng : mock.jap)[0]?.resolution ||
        mock.jap[0]?.resolution ||
        mock.eng[0]?.resolution ||
        "1080",
    );
  const autoplay = payload?.settings?.autoplay === true;
  const muted = payload?.settings?.audioMuted === true;
  const ambient = payload?.settings?.ambient !== false;
  const autoskip = payload?.settings?.autoskip === true;

  let html = replaceMockBlock(template, mock)
    .replace(/title:\s*"[^"]+"/, `title: ${JSON.stringify(title)}`)
    .replace(/autostart:\s*true,/, `autostart: ${autoplay},`)
    .replace(/mute:\s*false,/, `mute: ${muted},`)
    .replace(/volume:\s*90,/, `volume: ${muted ? 0 : 90},`)
    .replace(/let isDub = false;/, `let isDub = ${initialTrack === "dub"};`)
    .replace(/let currentResolution = "1080";/, `let currentResolution = ${JSON.stringify(initialResolution)};`)
    .replace(/title:\s*"Jujutsu Kaisen[^"]*"/, `title: ${JSON.stringify(title)}`)
    .replace(
      "</style>",
      `
  #player { position: relative; z-index: 1; }
  #afAmbientCanvas {
    position: fixed;
    inset: -60px;
    z-index: 0;
    pointer-events: none;
    opacity: 0;
    filter: blur(84px) saturate(2.2);
    transform: scale(1.08);
    transition: opacity 0.28s ease;
  }
  #afAmbientCanvas.on { opacity: 0.42; }
  #afAmbientVideo { display: none; }
</style>`,
    )
    .replace(
      `<div id="player"></div>`,
      `<canvas id="afAmbientCanvas"></canvas><video id="afAmbientVideo" playsinline muted preload="auto" crossorigin="anonymous"></video><div id="player"></div>`,
    )
    .replace(
      /https:\/\/cdn\.jsdelivr\.net\/npm\/lucide-static@0\.469\.0\/icons\/sparkles\.svg/g,
      AMBIENT_ICON_DATA_URI,
    )
    .replace(
      `<span class="af-row-label">Ambient mode</span>`,
      `<div style="display:flex;flex-direction:column;align-items:flex-start;line-height:1.15"><span class="af-row-label">Ambient mode</span><span style="font-size:10px;color:rgba(255,255,255,0.45);margin-top:2px">Consumes more internet</span></div>`,
    );

  const bridgeScript = `
    (function () {
      const notify = (type, payload) => {
        try {
          window.parent.postMessage({ source: "beru-player", variant: "s1", type, ...(payload || {}) }, "*");
        } catch {}
      };

      const dubToggle = document.getElementById("dubToggle");
      const ambientToggle = document.getElementById("togAmbient");
      const autoSkipToggle = document.getElementById("togAutoSkip");
      const ambientCanvas = document.getElementById("afAmbientCanvas");
      const ambientVideo = document.getElementById("afAmbientVideo");
      let ambientTimer = null;
      let ambientSource = "";

      const getAmbientContext = () => ambientCanvas?.getContext?.("2d") || null;
      const getCurrentSource = () => {
        try {
          return typeof currentMp4 === "function" ? currentMp4() : "";
        } catch {
          return "";
        }
      };
      const clearAmbient = () => {
        window.clearInterval(ambientTimer);
        ambientTimer = null;
        ambientCanvas?.classList.remove("on");
        const ctx = getAmbientContext();
        if (ctx && ambientCanvas) {
          ctx.clearRect(0, 0, ambientCanvas.width || 0, ambientCanvas.height || 0);
        }
        if (ambientVideo) {
          ambientVideo.pause();
        }
      };
      const syncAmbientSource = () => {
        if (!ambientVideo) return;
        const nextSource = getCurrentSource();
        if (!nextSource || nextSource === ambientSource) return;

        ambientSource = nextSource;
        ambientVideo.pause();
        ambientVideo.src = nextSource;
        ambientVideo.load();
        if (ambientToggle?.checked) {
          ambientVideo.play().catch(() => {});
        }
      };
      const renderAmbient = () => {
        if (!ambientCanvas || !ambientVideo) return;

        const ctx = getAmbientContext();
        if (!ctx) return;

        const width = ambientCanvas.clientWidth || window.innerWidth || 640;
        const height = ambientCanvas.clientHeight || window.innerHeight || 360;
        if (ambientCanvas.width !== width || ambientCanvas.height !== height) {
          ambientCanvas.width = width;
          ambientCanvas.height = height;
        }

        const position =
          typeof playerInstance !== "undefined" && typeof playerInstance.getPosition === "function"
            ? Number(playerInstance.getPosition()) || 0
            : ambientVideo.currentTime || 0;
        if (ambientVideo.readyState >= 2 && Number.isFinite(position)) {
          const drift = Math.abs((ambientVideo.currentTime || 0) - position);
          if (drift > 1.2) {
            try {
              ambientVideo.currentTime = position;
            } catch {}
          }
          try {
            ctx.drawImage(ambientVideo, 0, 0, width, height);
          } catch {}
        }
      };
      const startAmbient = () => {
        if (!ambientCanvas || !ambientVideo) return;

        syncAmbientSource();
        ambientCanvas.classList.add("on");
        window.clearInterval(ambientTimer);
        ambientVideo.play().catch(() => {});
        ambientTimer = window.setInterval(renderAmbient, 140);
      };
      const pushAmbientState = () => {
        const source = getCurrentSource();
        const currentTime =
          typeof playerInstance !== "undefined" && typeof playerInstance.getPosition === "function"
            ? Number(playerInstance.getPosition()) || 0
            : 0;
        const paused =
          typeof playerInstance !== "undefined" && typeof playerInstance.getState === "function"
            ? playerInstance.getState() !== "playing"
            : true;

        notify("ambient-state", {
          enabled: ambientToggle?.checked === true,
          source,
          currentTime,
          paused,
        });
      };
      const pushPlaybackState = (ended = false) => {
        const source = getCurrentSource();
        const currentTime =
          typeof playerInstance !== "undefined" && typeof playerInstance.getPosition === "function"
            ? Number(playerInstance.getPosition()) || 0
            : 0;
        const duration =
          typeof playerInstance !== "undefined" && typeof playerInstance.getDuration === "function"
            ? Number(playerInstance.getDuration()) || 0
            : 0;
        const paused =
          typeof playerInstance !== "undefined" && typeof playerInstance.getState === "function"
            ? playerInstance.getState() !== "playing"
            : true;

        notify("playback-state", {
          source,
          currentTime,
          duration,
          paused,
          ended,
        });
      };
      const syncAmbientState = () => {
        if (ambientToggle?.checked) {
          startAmbient();
        } else {
          clearAmbient();
        }
        pushAmbientState();
        pushPlaybackState();
      };

      if (ambientToggle) {
        ambientToggle.checked = ${ambient};
        ambientToggle.addEventListener("change", syncAmbientState);
      }
      if (autoSkipToggle) {
        autoSkipToggle.checked = ${autoskip};
        autoSkipToggle.addEventListener("change", () => {
          notify("autoskip-state", { enabled: autoSkipToggle.checked === true });
        });
      }

      if (dubToggle) {
        dubToggle.checked = ${initialTrack === "dub"};
        dubToggle.addEventListener("change", () => {
          notify("track-change", { track: dubToggle.checked ? "dub" : "sub" });
          window.setTimeout(() => {
            syncAmbientSource();
            pushAmbientState();
          }, 0);
        });
      }

      if (typeof loadSource === "function") {
        const originalLoadSource = loadSource;
        window.loadSource = function (...args) {
          const result = originalLoadSource.apply(this, args);
          window.setTimeout(() => {
            syncAmbientSource();
            pushAmbientState();
          }, 0);
          return result;
        };
      }

      if (typeof playerInstance !== "undefined" && playerInstance) {
        playerInstance.on("ready", () => {
          notify("ready");
          pushAmbientState();
          pushPlaybackState();
        });
        playerInstance.on("error", () => notify("error"));
        playerInstance.on("setupError", () => notify("error"));
        playerInstance.on("play", () => {
          if (ambientToggle?.checked) {
            ambientVideo?.play?.().catch(() => {});
          }
          pushAmbientState();
          pushPlaybackState();
        });
        playerInstance.on("pause", () => {
          ambientVideo?.pause?.();
          pushAmbientState();
          pushPlaybackState();
        });
        playerInstance.on("time", () => {
          pushAmbientState();
          pushPlaybackState();
        });
        playerInstance.on("seek", () => {
          const position =
            typeof playerInstance.getPosition === "function" ? Number(playerInstance.getPosition()) || 0 : 0;
          if (ambientVideo && Number.isFinite(position)) {
            try {
              ambientVideo.currentTime = position;
            } catch {}
          }
          pushAmbientState();
          pushPlaybackState();
        });
        playerInstance.on("complete", () => {
          pushAmbientState();
          pushPlaybackState(true);
        });
      }

      window.addEventListener("message", (event) => {
        const data = event.data;
        if (!data || data.source !== "beru-host") return;

        if (data.type === "set-track" && dubToggle) {
          const wantsDub = data.track === "dub";
          if (dubToggle.checked !== wantsDub) {
            dubToggle.checked = wantsDub;
            dubToggle.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }

        if (data.type === "seek-to" && typeof playerInstance?.seek === "function") {
          const nextTime = Number(data.time);
          if (Number.isFinite(nextTime)) {
            playerInstance.seek(nextTime);
            window.setTimeout(() => {
              pushAmbientState();
              pushPlaybackState();
            }, 0);
          }
        }
      });

      window.setInterval(() => {
        pushAmbientState();
        pushPlaybackState();
      }, 250);
      window.setTimeout(syncAmbientState, 0);
    })();
  `;

  html = injectBridge(html, bridgeScript);
  return html;
}

function transformS2Template(template, payload) {
  const mock = buildMockPayload(payload?.sources, payload?.downloads);
  const title = payload?.title || "Episode";
  const initialTrack = payload?.track === "dub" ? "dub" : "sub";
  const initialResolution =
    normalizeResolution(
      (initialTrack === "dub" ? mock.eng : mock.jap)[0]?.resolution ||
        mock.jap[0]?.resolution ||
        mock.eng[0]?.resolution ||
        "1080",
    );
  const ambient = payload?.settings?.ambient !== false;
  const autoskip = payload?.settings?.autoskip === true;

  let html = replaceMockBlock(template, mock)
    .replace(
      /<span id="ep-title">[^<]+<\/span>/,
      `<span id="ep-title">${title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</span>`,
    )
    .replace(
      /let isDub=false,curRes="1080",curSpd=1,ccOn=false;/,
      `let isDub=${initialTrack === "dub"},curRes=${JSON.stringify(initialResolution)},curSpd=1,ccOn=false;`,
    );

  const bridgeScript = `
    (function () {
      const notify = (type, payload) => {
        try {
          window.parent.postMessage({ source: "beru-player", variant: "s2", type, ...(payload || {}) }, "*");
        } catch {}
      };

      const dubToggle = document.getElementById("tog-dub");
      const ambientToggle = document.getElementById("tog-amb");
      const autoSkipToggle = document.getElementById("tog-as");
      const video = document.getElementById("vid");
      const pushAmbientState = () => {
        notify("ambient-state", {
          enabled: ambientToggle?.checked === true,
          source: video?.currentSrc || video?.src || "",
          currentTime: Number(video?.currentTime) || 0,
          paused: video ? video.paused : true,
        });
      };
      const pushPlaybackState = (ended = false) => {
        notify("playback-state", {
          source: video?.currentSrc || video?.src || "",
          currentTime: Number(video?.currentTime) || 0,
          duration: Number(video?.duration) || 0,
          paused: video ? video.paused : true,
          ended,
        });
      };

      if (ambientToggle) {
        ambientToggle.checked = ${ambient};
        ambientToggle.addEventListener("change", pushAmbientState);
      }
      if (autoSkipToggle) {
        autoSkipToggle.checked = ${autoskip};
        autoSkipToggle.addEventListener("change", () => {
          notify("autoskip-state", { enabled: autoSkipToggle.checked === true });
        });
      }

      if (dubToggle) {
        dubToggle.checked = ${initialTrack === "dub"};
        dubToggle.addEventListener("change", () => {
          notify("track-change", { track: dubToggle.checked ? "dub" : "sub" });
          window.setTimeout(() => {
            pushAmbientState();
            pushPlaybackState();
          }, 0);
        });
      }

      if (video) {
        video.addEventListener("canplay", () => {
          notify("ready");
          pushAmbientState();
          pushPlaybackState();
        });
        video.addEventListener("error", () => notify("error"));
        ["play", "pause", "seeked", "loadedmetadata", "timeupdate"].forEach((eventName) => {
          video.addEventListener(eventName, () => {
            pushAmbientState();
            pushPlaybackState();
          });
        });
        video.addEventListener("ended", () => {
          pushAmbientState();
          pushPlaybackState(true);
        });
      }

      if (typeof loadVideo === "function") {
        const originalLoadVideo = loadVideo;
        window.loadVideo = function (...args) {
          const result = originalLoadVideo.apply(this, args);
          window.setTimeout(pushAmbientState, 0);
          return result;
        };
      }

      window.addEventListener("message", (event) => {
        const data = event.data;
        if (!data || data.source !== "beru-host") return;

        if (data.type === "set-track" && dubToggle) {
          const wantsDub = data.track === "dub";
          if (dubToggle.checked !== wantsDub) {
            dubToggle.checked = wantsDub;
            dubToggle.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }

        if (data.type === "seek-to" && video) {
          const nextTime = Number(data.time);
          if (Number.isFinite(nextTime)) {
            video.currentTime = nextTime;
            window.setTimeout(() => {
              pushAmbientState();
              pushPlaybackState();
            }, 0);
          }
        }
      });

      window.setInterval(() => {
        pushAmbientState();
        pushPlaybackState();
      }, 250);
      window.setTimeout(() => {
        if (ambientToggle) {
          ambientToggle.dispatchEvent(new Event("change", { bubbles: true }));
        }
        pushAmbientState();
        pushPlaybackState();
      }, 0);
    })();
  `;

  html = injectBridge(html, bridgeScript);
  return html;
}

export async function POST(req) {
  let payload = null;

  try {
    payload = await req.json();
  } catch {
    return new NextResponse("Invalid payload", { status: 400 });
  }

  const variant = payload?.variant === "s2" ? "s2" : "s1";
  const fileName = variant === "s2" ? "s2.html" : "s1.html";
  const templatePath = path.join(process.cwd(), fileName);

  let template = "";
  try {
    template = await readFile(templatePath, "utf8");
  } catch {
    return new NextResponse("Template not found", { status: 404 });
  }

  const html =
    variant === "s2"
      ? transformS2Template(template, payload)
      : transformS1Template(template, payload);

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
