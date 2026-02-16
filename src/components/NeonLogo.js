import React from 'react';

export const NeonLogo = ({ className = '', width = 420 }) => {
  return (
    <div className={`neon-wrapper ${className}`} style={{ width: width }}>
      <img 
        src="/arise.png" 
        alt="ARISE" 
        className="neon-logo w-full h-auto"
      />
    </div>
  );
};
