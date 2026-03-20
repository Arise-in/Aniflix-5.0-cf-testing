"use client";
import React, { useEffect, useRef, useState } from "react";
import { useSettings, useNowPlaying } from "@/lib/store";
import { useStore } from "zustand";
import Hls from "hls.js";

function isHlsSource(url?: string | null) {
  if (!url) return false;
  return /\.m3u8($|\?)/i.test(url);
}

// Exclusive Visual Processing Engine
// Unauthorized copying or reproduction of this technology is strictly prohibited.
export function VisualEngine({ pR, vU }: { pR?: React.RefObject<any>; vU?: string }) {
  const _cr = useRef<HTMLCanvasElement>(null);
  const _vr = useRef<HTMLVideoElement>(null);
  const _hr = useRef<Hls | null>(null);
  const _s = useStore(useSettings, (state) => state.settings);
  const _np = useStore(useNowPlaying, (state) => state.nowPlaying);
  const [_vP, _sVP] = useState(false);
  const [_iD, _sID] = useState(false);

  const _eVU = vU || _np?.src;

  // Anti-Inspection / DevTools Detection
    useEffect(() => {
      const _check = () => {
        const _t0 = performance.now();
        // debugger;
        const _t1 = performance.now();
        if (_t1 - _t0 > 100) {
          _sID(true);
        }
      };
      
      const _i = setInterval(_check, 2000);
      return () => clearInterval(_i);
    }, []);

  useEffect(() => {
    if (!_s?.ambilight || !_eVU || _iD) return;

    const _v = _vr.current;
    if (!_v) return;

    let _h: Hls | null = null;

    if (isHlsSource(_eVU) && Hls.isSupported()) {
      if (_hr.current) {
        _hr.current.destroy();
      }

      _h = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
      });

      _hr.current = _h;
      _h.loadSource(_eVU);
      _h.attachMedia(_v);
    } else if (isHlsSource(_eVU) && _v.canPlayType("application/vnd.apple.mpegurl")) {
      _v.src = _eVU;
    } else {
      _v.src = _eVU;
    }

    return () => {
      if (_hr.current) {
        _hr.current.destroy();
        _hr.current = null;
      }
    };
  }, [_s?.ambilight, _eVU, _iD]);

  useEffect(() => {
    if (!_s?.ambilight || _iD) return;

    const _c = _cr.current;
    const _v = _vr.current;
    if (!_c || !_v) return;

    const _ctx = _c.getContext("2d", { alpha: false });
    if (!_ctx) return;

    let _rId: number | null = null;
    let _mV: HTMLVideoElement | null = null;

    const _fMV = () => {
      if (_mV) return _mV;
      const _sel = ["video", ".vds-video", "[data-media-provider] video"];
      for (const _s of _sel) {
        if (pR?.current?.el) {
          _mV = pR.current.el.querySelector(_s);
        }
        if (!_mV) {
          _mV = document.querySelector(`.player ${_s}`);
        }
        if (_mV) break;
      }
      if (!_mV && pR?.current?.querySelector) {
        _mV = pR.current.querySelector("video");
      }
      return _mV;
    };

    const _sV = () => {
      const _m = _fMV();
      if (!_m || !_v) return;

      const _tD = Math.abs(_m.currentTime - _v.currentTime);
      if (_tD > 0.4) {
        _v.currentTime = _m.currentTime;
      }

      if (!_m.paused && _v.paused) {
        _v.play().catch(() => {});
        _sVP(true);
      } else if (_m.paused && !_v.paused) {
        _v.pause();
        _sVP(false);
      }
    };

    const _hP = () => _sV();
    const _hPa = () => _sV();
    const _hS = () => {
      const _m = _fMV();
      if (_m && _v) _v.currentTime = _m.currentTime;
    };

    let _cL: (() => void) | null = null;

    const _cI = setInterval(() => {
      if (!_cL) {
        const _m = _fMV();
        if (_m) {
          _m.addEventListener("play", _hP);
          _m.addEventListener("pause", _hPa);
          _m.addEventListener("seeked", _hS);
          _m.addEventListener("seeking", _hS);

          if (!_m.paused) _sV();

          _cL = () => {
            _m.removeEventListener("play", _hP);
            _m.removeEventListener("pause", _hPa);
            _m.removeEventListener("seeked", _hS);
            _m.removeEventListener("seeking", _hS);
          };
        }
      }
    }, 400);

    let _pID: ImageData | null = null;
    const _bF = 0.72;

    const _draw = () => {
      if (_v.readyState >= 2) {
        const _w = 160;
        const _h = 90;

        if (_c.width !== _w || _c.height !== _h) {
          _c.width = _w;
          _c.height = _h;
        }

        _ctx.drawImage(_v, 0, 0, _w, _h);

        if (_pID) {
          const _curr = _ctx.getImageData(0, 0, _w, _h);
          const _p = _pID.data;
          const _cDat = _curr.data;

          for (let i = 0; i < _cDat.length; i += 4) {
            _cDat[i] = _cDat[i] * _bF + _p[i] * (1 - _bF);
            _cDat[i + 1] = _cDat[i + 1] * _bF + _p[i + 1] * (1 - _bF);
            _cDat[i + 2] = _cDat[i + 2] * _bF + _p[i + 2] * (1 - _bF);
          }

          _ctx.putImageData(_curr, 0, 0);
          _pID = _curr;
        } else {
          _pID = _ctx.getImageData(0, 0, _w, _h);
        }
      }

      _rId = requestAnimationFrame(_draw);
    };

    _rId = requestAnimationFrame(_draw);

    return () => {
      clearInterval(_cI);
      if (_cL) _cL();
      if (_rId) cancelAnimationFrame(_rId);
      _pID = null;
    };
  }, [_s?.ambilight, pR, _eVU, _iD]);

  if (!_s?.ambilight || _iD) return null;

  return (
    <>
      <div
        style={{
          position: "absolute",
          width: "1px",
          height: "1px",
          overflow: "hidden",
          opacity: 0,
          pointerEvents: "none",
          zIndex: -1,
        }}
      >
        <video
          ref={_vr}
          muted
          playsInline
          crossOrigin="anonymous"
          style={{ width: "100%", height: "100%" }}
        />
      </div>

          <div
            className="v-e-container absolute inset-0 pointer-events-none"
            style={{
              zIndex: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "visible",
            }}
          >
            <canvas
              ref={_cr}
              className="ambient-canvas"
            />
      </div>
    </>
  );
}
