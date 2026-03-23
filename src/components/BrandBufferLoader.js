import React from 'react';

export default function BrandBufferLoader({ label = 'Loading' }) {
  return (
    <div
      className="flex w-full items-center justify-center bg-black px-6"
      style={{
        minHeight: 'calc(100vh - 70px)',
        backgroundImage:
          'radial-gradient(circle at 50% 38%, rgba(239, 17, 12, 0.14), transparent 28%), linear-gradient(180deg, rgba(10,10,12,0.98), rgba(0,0,0,1))',
      }}
    >
      <div className="flex w-full max-w-[240px] flex-col items-center gap-7">
        <div className="brand-buffer-logo-wrap">
          <img
            src="/aniflix.svg"
            alt="Aniflix"
            className="brand-buffer-logo"
            fetchPriority="high"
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
          width: min(50vw, 176px);
          height: auto;
          user-select: none;
          filter: drop-shadow(0 0 22px rgba(239, 17, 12, 0.14));
        }

        .brand-buffer-track {
          position: relative;
          width: min(58vw, 216px);
          height: 5px;
          overflow: hidden;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.14);
        }

        .brand-buffer-runner {
          position: absolute;
          top: 0;
          bottom: 0;
          left: 0;
          width: 40%;
          border-radius: inherit;
          background: linear-gradient(90deg, rgba(239, 17, 12, 0), rgba(239, 17, 12, 0.94), rgba(255, 255, 255, 0.95), rgba(239, 17, 12, 0.94), rgba(239, 17, 12, 0));
          box-shadow: 0 0 18px rgba(239, 17, 12, 0.3);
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
