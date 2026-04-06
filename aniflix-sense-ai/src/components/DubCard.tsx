import React from 'react';

interface DubCardProps {
  name: string;
  dubbed: boolean;
  sources: string[];
}

const DubCard: React.FC<DubCardProps> = ({ name, dubbed, sources }) => {
  return (
    <div className="glass p-4 mt-3" style={{ borderRadius: '14px' }}>
      <h4 className="font-display font-bold text-foreground text-sm mb-2">{name} — Dub Availability</h4>
      {dubbed ? (
        <div>
          <p className="text-sm text-foreground/80 font-body mb-2">
            ✓ Dubbed versions available
          </p>
          <div className="flex flex-wrap gap-1.5">
            {sources.map((src, i) => (
              <span key={i} className="glass-red text-primary text-[11px] px-2.5 py-0.5 rounded-full font-medium">
                {src}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground font-body">
          No confirmed dubbed versions found on major streaming platforms.
        </p>
      )}
    </div>
  );
};

export default DubCard;
