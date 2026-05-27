import React from 'react';
import Image from 'next/image';

export const NeonLogo = ({ className = '', width = 420 }) => {
  return (
    <div className={`${className}`} style={{ width: width }}>
      <Image
        src="/aniflix-logo.svg"
        alt="ANIFLIX"
        width={width}
        height={Math.round(width * 0.286)}
        className="w-full h-auto"
        priority
      />
    </div>
  );
};
