"use client"
import React, { useMemo } from 'react';
import { motion } from 'framer-motion';

/**
 * Premium DotMatrixVisualizer Component
 * 
 * Replicates the modern @dotmatrix packages with pure SVG and high-performance Framer Motion.
 * Supports dynamic shapes (Square, Circle, Triangle, Hex) and patterns (cross, aurora, bloom, pulse).
 */
export function DotMatrixVisualizer({
  shape = 'square',       // 'square' | 'circle' | 'triangle' | 'hex'
  pattern = 'bloom',       // 'cross' | 'aurora' | 'bloom' | 'grid' | 'pulse'
  color = '#ef4444',       // Theme color
  size = 400,              // Width/Height
  dotSize = 3,             // Dot radius
  speed = 1.0,             // Animation speed multiplier
  bloom = true,            // Enable bloom glow SVG filter
  muted = false,
  animated = true,
}) {
  // Generate dot coordinates based on the shape
  const dots = useMemo(() => {
    const list = [];
    const spacing = 22; // Distance between dots
    const center = size / 2;

    if (shape === 'circle') {
      // Concentric circles
      const rings = 6;
      for (let r = 1; r <= rings; r++) {
        const radius = r * spacing;
        const count = r * 8; // Dots per ring
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2;
          const x = center + Math.cos(angle) * radius;
          const y = center + Math.sin(angle) * radius;
          list.push({ x, y, id: `c-${r}-${i}`, ring: r, index: i });
        }
      }
      // Center dot
      list.push({ x: center, y: center, id: 'c-center', ring: 0, index: 0 });
    } else if (shape === 'triangle') {
      // Centered triangle grid
      const rows = 12;
      for (let r = 0; r < rows; r++) {
        const dotCount = r + 1;
        const rowWidth = (dotCount - 1) * spacing;
        const startX = center - rowWidth / 2;
        const y = center - (rows * spacing) / 3 + r * spacing;

        for (let i = 0; i < dotCount; i++) {
          const x = startX + i * spacing;
          list.push({ x, y, id: `t-${r}-${i}`, row: r, col: i });
        }
      }
    } else if (shape === 'hex') {
      // Hexagonal honeycomb layout
      const cols = 14;
      const rows = 14;
      const hexSpacingX = spacing;
      const hexSpacingY = spacing * Math.sqrt(3) / 2;

      for (let r = 0; r < rows; r++) {
        const startY = center - (rows * hexSpacingY) / 2;
        const y = startY + r * hexSpacingY;
        const isOddRow = r % 2 !== 0;
        const startX = center - (cols * hexSpacingX) / 2 + (isOddRow ? hexSpacingX / 2 : 0);

        for (let c = 0; c < cols; c++) {
          const x = startX + c * hexSpacingX;
          list.push({ x, y, id: `h-${r}-${c}`, row: r, col: c });
        }
      }
    } else {
      // Default: Square grid (12x12)
      const cols = 14;
      const rows = 14;
      const startX = center - (cols - 1) * spacing / 2;
      const startY = center - (rows - 1) * spacing / 2;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = startX + c * spacing;
          const y = startY + r * spacing;
          list.push({ x, y, id: `s-${r}-${c}`, row: r, col: c });
        }
      }
    }

    return list;
  }, [shape, size]);

  // Calculate distance from center for wave/radial animations
  const enrichedDots = useMemo(() => {
    const center = size / 2;
    return dots.map(dot => {
      const dx = dot.x - center;
      const dy = dot.y - center;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      // Determine if dot is part of a crosshair pattern
      const isCross = Math.abs(dx) < 5 || Math.abs(dy) < 5;

      return {
        ...dot,
        distance,
        isCross,
      };
    });
  }, [dots, size]);

  // Define dynamic color and gradient
  const glowFilterId = useMemo(() => `bloom-glow-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().split('-')[0] : Date.now().toString(36)}`, []);
  const gradientId = useMemo(() => `aurora-grad-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().split('-')[0] : Date.now().toString(36)}`, []);

  // Compute animations and delay configurations
  const getDotProps = (dot) => {
    if (!animated) return { opacity: 0.15, scale: 1 };

    const baseDelay = (dot.distance / 150) * (0.25 / speed);

    if (pattern === 'pulse') {
      return {
        animate: {
          opacity: [0.12, 0.7, 0.12],
          scale: [1, 1.4, 1],
        },
        transition: {
          duration: 2.2 / speed,
          repeat: Infinity,
          ease: 'easeInOut',
          delay: baseDelay,
        }
      };
    }

    if (pattern === 'cross') {
      return {
        animate: {
          opacity: dot.isCross ? [0.15, 0.85, 0.15] : [0.1, 0.25, 0.1],
          scale: dot.isCross ? [1, 1.3, 1] : [1, 1.05, 1],
        },
        transition: {
          duration: 1.8 / speed,
          repeat: Infinity,
          ease: 'easeInOut',
          delay: dot.isCross ? baseDelay * 0.4 : baseDelay,
        }
      };
    }

    if (pattern === 'aurora') {
      return {
        animate: {
          opacity: [0.15, 0.6, 0.15],
          scale: [1, 1.25, 1],
          y: [0, -3, 0],
        },
        transition: {
          duration: 2.8 / speed,
          repeat: Infinity,
          ease: 'easeInOut',
          delay: baseDelay,
        }
      };
    }

    // Default: 'bloom' or 'bloom glow'
    return {
      animate: {
        opacity: [0.15, 0.75, 0.15],
        scale: [1, 1.35, 1],
      },
      transition: {
        duration: 2.0 / speed,
        repeat: Infinity,
        ease: 'easeInOut',
        delay: baseDelay,
      }
    };
  };

  return (
    <div 
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-10 w-full h-full"
      style={{ mixBlendMode: 'screen' }}
    >
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${size} ${size}`}
        className="max-w-full max-h-full opacity-60"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Advanced Neon Bloom Glow Filter */}
          {bloom && (
            <filter id={glowFilterId} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur1" />
              <feGaussianBlur in="SourceGraphic" stdDeviation="12" result="blur2" />
              <feMerge>
                <feMergeNode in="blur2" />
                <feMergeNode in="blur1" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          )}

          {/* Dynamic Aurora Gradient */}
          <radialGradient id={gradientId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={color} stopOpacity="0.85" />
            <stop offset="60%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ambient Aurora Gradient Backdrop */}
        {pattern === 'aurora' && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={size / 2.5}
            fill={`url(#${gradientId})`}
            animate={{
              scale: [0.85, 1.1, 0.85],
              opacity: [0.4, 0.75, 0.4],
            }}
            transition={{
              duration: 4.5 / speed,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            filter={bloom ? `url(#${glowFilterId})` : undefined}
          />
        )}

        {/* Render the grid of dots */}
        <g filter={bloom ? `url(#${glowFilterId})` : undefined}>
          {enrichedDots.map((dot) => {
            const motionProps = getDotProps(dot);

            return (
              <motion.circle
                key={dot.id}
                cx={dot.x}
                cy={dot.y}
                r={dotSize}
                fill={color}
                initial={{ opacity: 0.15, scale: 1 }}
                {...motionProps}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}

export default DotMatrixVisualizer;
