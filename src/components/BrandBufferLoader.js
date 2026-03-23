import React from 'react';
import Image from 'next/image';

export default function BrandBufferLoader({ label = 'Loading', mode = 'page' }) {
  const isOverlay = mode === 'overlay';

  return (
    <div
      className={`${isOverlay ? 'pointer-events-none fixed inset-0 z-[99998] flex items-center justify-center px-6' : 'flex w-full items-center justify-center bg-black px-6'}`}
      style={{
        minHeight: isOverlay ? undefined : 'calc(100vh - 70px)',
        backgroundImage: isOverlay
          ? 'none'
          : 'linear-gradient(180deg, rgba(10,10,12,0.98), rgba(0,0,0,1))',
      }}
    >
      <div className={`flex w-full flex-col items-center gap-7 ${isOverlay ? 'max-w-[184px] rounded-[28px] bg-black/55 px-7 py-6 backdrop-blur-2xl shadow-[0_22px_60px_rgba(0,0,0,0.42)]' : 'max-w-[240px]'}`}>
        <div className="brand-buffer-logo-wrap">
          <Image
            src="/windows11/LargeTile.scale-100.png"
            alt="Aniflix"
            className="brand-buffer-logo"
            fetchPriority="high"
            width={132}
            height={132}
            draggable="false"
          />
        </div>

        <div
          className="brand-buffer-track"
          role="progressbar"
          aria-label={label}
          aria-valuetext={label}
        >
          <span className="brand-buffer-runner" />
        </div>
      </div>

      <style>{`
        .brand-buffer-logo-wrap {
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 76px;
          animation: brand-buffer-breathe 1.6s ease-in-out infinite;
        }

        .brand-buffer-logo {
          width: min(44vw, 132px);
          height: auto;
          user-select: none;
          filter: drop-shadow(0 14px 28px rgba(0, 0, 0, 0.32));
        }

        .brand-buffer-track {
          position: relative;
          width: min(58vw, 216px);
          height: 5px;
          overflow: hidden;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.12);
        }

        .brand-buffer-runner {
          position: absolute;
          top: 0;
          bottom: 0;
          left: 0;
          width: 40%;
          border-radius: inherit;
          background: linear-gradient(90deg, rgba(255, 255, 255, 0), rgba(255, 255, 255, 0.45), rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0.45), rgba(255, 255, 255, 0));
          box-shadow: none;
          transform-origin: left center;
          animation: brand-buffer-sweep 1.1s ease-in-out infinite;
          will-change: transform;
        }

        @keyframes brand-buffer-sweep {
          0% {
            transform: translateX(-120%) scaleX(0.75);
          }
          50% {
            transform: translateX(78%) scaleX(1);
          }
          100% {
            transform: translateX(260%) scaleX(0.78);
          }
        }

        @keyframes brand-buffer-breathe {
          0%, 100% {
            opacity: 0.86;
            transform: scale(0.985);
          }
          50% {
            opacity: 1;
            transform: scale(1);
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .brand-buffer-logo-wrap,
          .brand-buffer-runner {
            animation: none;
          }

          .brand-buffer-runner {
            width: 32%;
            transform: translateX(108%);
          }
        }
      `}</style>
    </div>
  );
}
