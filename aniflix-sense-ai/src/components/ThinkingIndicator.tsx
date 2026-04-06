import React from 'react';

export type ThinkingPhase = 'thinking' | 'searching' | 'fetching' | 'building';

interface ThinkingIndicatorProps {
  phase: ThinkingPhase;
}

const DoodleDots: React.FC = () => (
  <svg width="32" height="16" viewBox="0 0 32 16" fill="none">
    <circle cx="6" cy="8" r="3.5" fill="rgba(255,255,255,0.5)" className="doodle-dot doodle-dot-d1" />
    <circle cx="16" cy="8" r="3.5" fill="rgba(255,255,255,0.5)" className="doodle-dot doodle-dot-d2" />
    <circle cx="26" cy="8" r="3.5" fill="rgba(255,255,255,0.5)" className="doodle-dot doodle-dot-d3" />
  </svg>
);

const DoodleScanLine: React.FC = () => (
  <svg width="32" height="16" viewBox="0 0 32 16" fill="none">
    <line x1="0" y1="8" x2="32" y2="8" stroke="rgba(255,255,255,0.4)" strokeWidth="2" strokeLinecap="round" className="doodle-scan-line" />
  </svg>
);

const DoodleSparks: React.FC = () => (
  <div className="flex gap-2 items-center">
    <svg className="doodle-spark doodle-spark-d1" width="14" height="14" viewBox="0 0 14 14" fill="none">
      <line x1="7" y1="1" x2="7" y2="13" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="1" y1="7" x2="13" y2="7" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="3" y1="3" x2="11" y2="11" stroke="rgba(255,255,255,0.4)" strokeWidth="1" strokeLinecap="round" />
    </svg>
    <svg className="doodle-spark doodle-spark-d2" width="12" height="12" viewBox="0 0 14 14" fill="none">
      <line x1="7" y1="1" x2="7" y2="13" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="1" y1="7" x2="13" y2="7" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
    <svg className="doodle-spark doodle-spark-d3" width="10" height="10" viewBox="0 0 14 14" fill="none">
      <line x1="7" y1="2" x2="7" y2="12" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="2" y1="7" x2="12" y2="7" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  </div>
);

const DoodleWritingPen: React.FC = () => (
  <svg width="80" height="12" viewBox="0 0 80 12" fill="none">
    <path d="M2 10 Q20 2 40 6 Q60 10 78 4" stroke="rgba(255,255,255,0.4)" strokeWidth="2" strokeLinecap="round" fill="none" className="doodle-line-draw" />
  </svg>
);

const phaseConfig: Record<ThinkingPhase, { label: string; icon: React.ReactNode }> = {
  thinking: { label: 'Reading your question...', icon: <DoodleDots /> },
  searching: { label: 'Searching the catalog...', icon: <DoodleScanLine /> },
  fetching: { label: 'Fetching details...', icon: <DoodleSparks /> },
  building: { label: 'Building your answer...', icon: <DoodleWritingPen /> },
};

const ThinkingIndicator: React.FC<ThinkingIndicatorProps> = ({ phase }) => {
  const config = phaseConfig[phase];

  return (
    <div className="ai-bubble thinking-shimmer px-5 py-4 max-w-[280px] min-h-[68px] flex items-center">
      <div className="flex items-center gap-3 phase-enter relative z-10" key={phase}>
        {config.icon}
        <span className="text-[13px] text-muted-foreground font-body">{config.label}</span>
      </div>
    </div>
  );
};

export default ThinkingIndicator;
