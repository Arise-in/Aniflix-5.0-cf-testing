"use client";
import React, { useState } from 'react';
import { Share2 } from 'lucide-react';
import ShareMenu from './ShareMenu';

const ShareButton = ({ animeData, episodeData = null, className = "", showLabel = false }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <>
      <button 
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsMenuOpen(true);
        }}
        className={className || "p-2 hover:bg-white/10 rounded-full transition-colors text-white/70 hover:text-white"}
        title="Share"
      >
        {showLabel ? (
            <span className="flex items-center gap-1.5"><Share2 size={15} /><span>Share</span></span>
          ) : (
            <Share2 size={20} />
          )}
      </button>

      <ShareMenu 
        isOpen={isMenuOpen} 
        onClose={() => setIsMenuOpen(false)} 
        animeData={animeData}
        episodeData={episodeData}
      />
    </>
  );
};

export default ShareButton;
