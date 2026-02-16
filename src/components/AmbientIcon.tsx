import React from 'react';

interface AmbientIconProps {
  className?: string;
  size?: number | string;
  variant?: 'default' | 'player';
}

export const AmbientIcon = ({ className = "w-6 h-6", size = 512, variant = 'default' }: AmbientIconProps) => {
    if (variant === 'player') {
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 512 512"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
        >
          {/* Outer ambient wave */}
          <rect
            x="84"
            y="140"
            width="344"
            height="232"
            rx="64"
            fill="none"
            stroke="white"
            strokeWidth="14"
            opacity="0.25"
          />

          {/* Inner ambient wave */}
          <rect
            x="112"
            y="164"
            width="288"
            height="184"
            rx="52"
            fill="none"
            stroke="white"
            strokeWidth="14"
            opacity="0.45"
          />

          {/* Main video frame (FILLED for contrast) */}
          <rect
            x="152"
            y="196"
            width="208"
            height="120"
            rx="26"
            fill="white"
          />

          {/* Cut-out play icon */}
          <polygon
            points="238,228 238,284 286,256"
            fill="#000"
          />
        </svg>
      );
    }

  return (
    <svg
      width={size}
      height={size}
      viewBox="50 110 412 292"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Ambient rectangular waves */}
      <rect
        x="56"
        y="116"
        width="400"
        height="280"
        rx="70"
        stroke="currentColor"
        strokeWidth="10"
        opacity="0.15"
      />
      <rect
        x="86"
        y="136"
        width="340"
        height="240"
        rx="60"
        stroke="currentColor"
        strokeWidth="10"
        opacity="0.25"
      />
      <rect
        x="116"
        y="156"
        width="280"
        height="200"
        rx="50"
        stroke="currentColor"
        strokeWidth="10"
        opacity="0.4"
      />

      {/* Main video frame */}
      <rect
        x="146"
        y="186"
        width="220"
        height="140"
        rx="28"
        stroke="currentColor"
        strokeWidth="12"
      />

      {/* Tiny play icon */}
      <polygon
        points="240,226 240,286 290,256"
        fill="currentColor"
      />
    </svg>
  );
};
