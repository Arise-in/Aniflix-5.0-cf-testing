import { NextResponse } from "next/server";
import { serializeSkipWindows } from "@/utils/playerSkipUtils";

export const runtime = "edge";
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
    entry?.streamUrl || entry?.url || entry?.mp4 || entry?.download || entry?.link || null;
  if (!directUrl) return;
  if (/pahe\.win/i.test(directUrl) || /https?:\/\/kwik\.[^/]+\/f\//i.test(directUrl)) return;
  const isHls = entry?.isM3U8 === true || /\.m3u8($|\?)/i.test(String(directUrl)) || /[?&]type=hls\b/i.test(String(directUrl));

  const key = `${isDub ? "eng" : "jap"}:${resolution}`;
  const next = {
    res: resolution,
    resolution,
    isDub,
    language: isDub ? "eng" : "jap",
    fanSub: entry?.fanSub || entry?.fansub || "Vodes",
    mp4: directUrl,
    type: entry?.type || (isHls ? "application/x-mpegurl" : "video/mp4"),
    isM3U8: isHls,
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
  const skipWindows = serializeSkipWindows(payload?.skiptimes);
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
    .replace(/title:\s*"[^"]+"/, `title: ""`)
    .replace(/autostart:\s*true,/, `autostart: ${autoplay},`)
    .replace(/mute:\s*false,/, `mute: ${muted},`)
    .replace(/volume:\s*90,/, `volume: ${muted ? 0 : 90},`)
    .replace(/sharing:\s*false,/, `sharing: false,\n  displaytitle: false,\n  displaydescription: false,`)
    .replace(/let isDub = false;/, `let isDub = ${initialTrack === "dub"};`)
    .replace(/let currentResolution = "1080";/, `let currentResolution = ${JSON.stringify(initialResolution)};`)
    .replace(/title:\s*"Jujutsu Kaisen[^"]*"/, `title: ""`)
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
  .beru-skip-ranges {
    position: absolute;
    inset: -2px 0;
    z-index: 1;
    overflow: hidden;
    border-radius: 9999px;
    pointer-events: none;
  }
  .beru-skip-range {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 9999px;
  }
  .beru-skip-range.intro {
    border: 1px solid rgba(252, 211, 77, 0.55);
    background: rgba(251, 191, 36, 0.22);
  }
  .beru-skip-range.outro {
    border: 1px solid rgba(253, 164, 175, 0.55);
    background: rgba(251, 113, 133, 0.18);
  }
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
          window.parent.postMessage(
            {
              ...(payload || {}),
              playerSource: "beru-player",
              variant: "s1",
              type,
            },
            "*",
          );
        } catch {}
      };

      const dubToggle = document.getElementById("dubToggle");
      const ambientToggle = document.getElementById("togAmbient");
      const autoSkipToggle = document.getElementById("togAutoSkip");
      const ambientCanvas = document.getElementById("afAmbientCanvas");
      const ambientVideo = document.getElementById("afAmbientVideo");
      const skipWindows = ${JSON.stringify(skipWindows)};
      let ambientTimer = null;
      let ambientSource = "";
      let skipMarkerTimer = null;

      const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
      const getSkipSegments = (duration) => {
        if (!Number.isFinite(duration) || duration <= 0) return [];

        return skipWindows
          .map((skip) => {
            const startTime = clamp(Number(skip?.startTime) || 0, 0, duration);
            const endTime = clamp(Number(skip?.endTime) || 0, 0, duration);
            if (endTime <= startTime) return null;

            const label = /ending|outro/i.test(skip?.text || "")
              ? "Skip Outro"
              : /opening|intro/i.test(skip?.text || "")
                ? "Skip Intro"
                : "Skip";

            return {
              kind: /ending|outro/i.test(skip?.text || "") ? "outro" : "intro",
              left: (startTime / duration) * 100,
              width: ((endTime - startTime) / duration) * 100,
              label,
            };
          })
          .filter(Boolean);
      };
      const renderSkipMarkers = () => {
        const slider =
          document.querySelector(".jw-slider-time") ||
          document.querySelector(".jw-slider-container");

        if (!slider) return false;

        if (window.getComputedStyle(slider).position === "static") {
          slider.style.position = "relative";
        }

        let layer = slider.querySelector(".beru-skip-ranges");
        if (!layer) {
          layer = document.createElement("div");
          layer.className = "beru-skip-ranges";
          slider.appendChild(layer);
        }

        layer.replaceChildren();

        const duration =
          typeof playerInstance !== "undefined" && typeof playerInstance.getDuration === "function"
            ? Number(playerInstance.getDuration()) || 0
            : 0;
        const segments = getSkipSegments(duration);
        if (!segments.length) {
          layer.style.display = "none";
          return true;
        }

        layer.style.display = "block";
        segments.forEach((segment) => {
          const marker = document.createElement("span");
          marker.className = "beru-skip-range " + segment.kind;
          marker.style.left = segment.left + "%";
          marker.style.width = segment.width + "%";
          marker.title = segment.label;
          layer.appendChild(marker);
        });

        return true;
      };
      const queueSkipMarkerRender = (attempt = 0) => {
        window.clearTimeout(skipMarkerTimer);
        skipMarkerTimer = window.setTimeout(() => {
          if (renderSkipMarkers() || attempt >= 14) return;
          queueSkipMarkerRender(attempt + 1);
        }, attempt === 0 ? 0 : 140);
      };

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
          mediaSource: source,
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
          mediaSource: source,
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
            queueSkipMarkerRender();
          }, 0);
          return result;
        };
      }

      if (typeof playerInstance !== "undefined" && playerInstance) {
        playerInstance.on("ready", () => {
          notify("ready");
          pushAmbientState();
          pushPlaybackState();
          queueSkipMarkerRender();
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
          queueSkipMarkerRender();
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
        if (skipWindows.length > 0 && !document.querySelector(".beru-skip-range")) {
          queueSkipMarkerRender();
        }
      }, 250);
      window.setTimeout(() => {
        syncAmbientState();
        queueSkipMarkerRender();
      }, 0);
    })();
  `;

  html = injectBridge(html, bridgeScript);
  return html;
}

function transformS2Template(template, payload) {
  const mock = buildMockPayload(payload?.sources, payload?.downloads);
  const skipWindows = serializeSkipWindows(payload?.skiptimes);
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
      "</style>",
      `
  #title-bar { display: none !important; }
  #seekbar { overflow: visible; }
  #buf-fill, #prog-fill { z-index: 2; }
  .beru-skip-ranges {
    position: absolute;
    inset: -2px 0;
    z-index: 1;
    overflow: hidden;
    border-radius: 9999px;
    pointer-events: none;
  }
  .beru-skip-range {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 9999px;
  }
  .beru-skip-range.intro {
    border: 1px solid rgba(252, 211, 77, 0.55);
    background: rgba(251, 191, 36, 0.22);
  }
  .beru-skip-range.outro {
    border: 1px solid rgba(253, 164, 175, 0.55);
    background: rgba(251, 113, 133, 0.18);
  }
</style>`,
    )
    .replace(
      /let isDub=false,curRes="1080",curSpd=1,ccOn=false;/,
      `window.serverLabel = ${JSON.stringify(payload?.serverLabel || "")}; let isDub=${initialTrack === "dub"},curRes=${JSON.stringify(initialResolution)},curSpd=1,ccOn=false;`,
    );

  const bridgeScript = `
    (function () {
      const notify = (type, payload) => {
        try {
          window.parent.postMessage(
            {
              ...(payload || {}),
              playerSource: "beru-player",
              variant: "s2",
              type,
            },
            "*",
          );
        } catch {}
      };

      const dubToggle = document.getElementById("tog-dub");
      const ambientToggle = document.getElementById("tog-amb");
      const autoSkipToggle = document.getElementById("tog-as");
      const video = document.getElementById("vid");
      const seekbar = document.getElementById("seekbar");
      const skipWindows = ${JSON.stringify(skipWindows)};
      const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
      const getSkipSegments = (duration) => {
        if (!Number.isFinite(duration) || duration <= 0) return [];

        return skipWindows
          .map((skip) => {
            const startTime = clamp(Number(skip?.startTime) || 0, 0, duration);
            const endTime = clamp(Number(skip?.endTime) || 0, 0, duration);
            if (endTime <= startTime) return null;

            const label = /ending|outro/i.test(skip?.text || "")
              ? "Skip Outro"
              : /opening|intro/i.test(skip?.text || "")
                ? "Skip Intro"
                : "Skip";

            return {
              kind: /ending|outro/i.test(skip?.text || "") ? "outro" : "intro",
              left: (startTime / duration) * 100,
              width: ((endTime - startTime) / duration) * 100,
              label,
            };
          })
          .filter(Boolean);
      };
      const renderSkipMarkers = () => {
        if (!seekbar) return;

        let layer = seekbar.querySelector(".beru-skip-ranges");
        if (!layer) {
          layer = document.createElement("div");
          layer.className = "beru-skip-ranges";
          const tip = document.getElementById("s-tip");
          if (tip) {
            seekbar.insertBefore(layer, tip);
          } else {
            seekbar.appendChild(layer);
          }
        }

        layer.replaceChildren();

        const segments = getSkipSegments(Number(video?.duration) || 0);
        if (!segments.length) {
          layer.style.display = "none";
          return;
        }

        layer.style.display = "block";
        segments.forEach((segment) => {
          const marker = document.createElement("span");
          marker.className = "beru-skip-range " + segment.kind;
          marker.style.left = segment.left + "%";
          marker.style.width = segment.width + "%";
          marker.title = segment.label;
          layer.appendChild(marker);
        });
      };
      const pushAmbientState = () => {
        notify("ambient-state", {
          enabled: ambientToggle?.checked === true,
          mediaSource: video?.currentSrc || video?.src || "",
          currentTime: Number(video?.currentTime) || 0,
          paused: video ? video.paused : true,
        });
      };
      const pushPlaybackState = (ended = false) => {
        notify("playback-state", {
          mediaSource: video?.currentSrc || video?.src || "",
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
          renderSkipMarkers();
        });
        video.addEventListener("error", () => notify("error"));
        ["play", "pause", "seeked", "loadedmetadata", "durationchange", "timeupdate"].forEach((eventName) => {
          video.addEventListener(eventName, () => {
            pushAmbientState();
            pushPlaybackState();
            if (eventName === "loadedmetadata" || eventName === "durationchange") {
              renderSkipMarkers();
            }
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
          window.setTimeout(() => {
            pushAmbientState();
            renderSkipMarkers();
          }, 0);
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
              renderSkipMarkers();
            }, 0);
          }
        }
      });

      window.setInterval(() => {
        pushAmbientState();
        pushPlaybackState();
        if (skipWindows.length > 0 && !seekbar?.querySelector(".beru-skip-range")) {
          renderSkipMarkers();
        }
      }, 250);
      window.setTimeout(() => {
        if (ambientToggle) {
          ambientToggle.dispatchEvent(new Event("change", { bubbles: true }));
        }
        pushAmbientState();
        pushPlaybackState();
        renderSkipMarkers();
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
  const templateUrl = new URL(`/beru-templates/${fileName}`, req.url);

  let template = "";
  try {
    const response = await fetch(templateUrl, {
      cache: "no-store",
      headers: {
        accept: "text/html",
      },
    });
    if (!response.ok) {
      throw new Error(`Template request failed with ${response.status}`);
    }
    template = await response.text();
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
