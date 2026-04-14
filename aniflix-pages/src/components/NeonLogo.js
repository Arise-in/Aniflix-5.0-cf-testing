import React from 'react';
import Image from 'next/image';

export const NeonLogo = ({ className = '', width = 420 }) => {
  return (
    <div className={`neon-wrapper ${className}`} style={{ width: width }}>
      <Image
        src="/arise.png"
        alt="ARISE"
        width={width}
        height={Math.round(width * 0.3)}
        className="neon-logo w-full h-auto"
        priority
      />
    </div>
  );
};
