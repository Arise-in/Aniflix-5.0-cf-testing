import React from 'react';

const DoodleFace: React.FC = () => {
  return (
    <div className="flex justify-start fade-in">
      <div className="ai-bubble px-5 py-4 max-w-[280px] min-h-[68px] flex items-center">
        <svg width="48" height="36" viewBox="0 0 48 36" fill="none" xmlns="http://www.w3.org/2000/svg">
          <g className="doodle-blink" style={{ transformOrigin: '16px 14px' }}>
            <circle cx="16" cy="14" r="5" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5" fill="none" />
            <circle cx="16" cy="13" r="1.5" fill="rgba(255,255,255,0.6)" />
          </g>
          <g className="doodle-blink" style={{ transformOrigin: '32px 14px' }}>
            <circle cx="32" cy="14" r="5" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5" fill="none" />
            <circle cx="32" cy="13" r="1.5" fill="rgba(255,255,255,0.6)" />
          </g>
          <path d="M19 26 Q24 30 29 26" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
};

export default DoodleFace;
