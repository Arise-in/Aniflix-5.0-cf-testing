import React from 'react';

interface RelationItem {
  anilist_id: string | number;
  name: string;
  type: string;
  status?: string;
  year?: string;
  episodes?: number;
}

interface RelationsCardProps {
  relations: RelationItem[];
}

const typeLabel: Record<string, string> = {
  SEQUEL: 'Sequel',
  PREQUEL: 'Prequel',
  SIDE_STORY: 'Side Story',
  PARENT: 'Parent',
  ALTERNATIVE: 'Alternative',
  SPIN_OFF: 'Spin-off',
  SUMMARY: 'Summary',
  OTHER: 'Other',
};

const RelationsCard: React.FC<RelationsCardProps> = ({ relations }) => {
  if (!relations || relations.length === 0) return null;

  return (
    <div className="glass p-4 mt-3" style={{ borderRadius: '14px' }}>
      <h4 className="font-display font-bold text-foreground text-sm mb-3">Related Entries</h4>
      <div className="flex flex-col gap-2">
        {relations.map((rel, i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-2" style={{ borderBottom: i < relations.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none' }}>
            <div className="flex-1 min-w-0">
              <a
                href={`https://aniflix.uno/anime/info/${rel.anilist_id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-foreground font-body hover:text-primary transition-colors"
              >
                {rel.name}
              </a>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="glass-red text-primary text-[10px] px-2 py-0.5 rounded-full font-medium">
                  {typeLabel[rel.type] || rel.type}
                </span>
                {rel.year && <span className="text-[11px] text-muted-foreground">{rel.year}</span>}
                {rel.episodes != null && <span className="text-[11px] text-muted-foreground">{rel.episodes} eps</span>}
              </div>
            </div>
            {rel.status && (
              <span className="text-[10px] text-muted-foreground whitespace-nowrap">{rel.status}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default RelationsCard;
