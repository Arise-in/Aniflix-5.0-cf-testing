"use client";

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

/**
 * A YouTube-style scrolling number ticker.
 * Animates only the digits that change.
 */
export default function NumberTicker({ value, className = "" }) {
  const [digits, setDigits] = useState([]);

  useEffect(() => {
    // Convert number to string and split into array of digits
    const str = String(value || 0);
    setDigits(str.split(""));
  }, [value]);

  return (
    <div className={`inline-flex items-center overflow-hidden ${className}`}>
      {digits.map((digit, index) => (
        <Digit key={`${digits.length - index}`} char={digit} />
      ))}
    </div>
  );
}

function Digit({ char }) {
  const isNumber = !isNaN(parseInt(char));

  if (!isNumber) {
    return <span className="inline-block">{char}</span>;
  }

  return (
    <div className="relative inline-block h-[1em] overflow-hidden leading-none">
      <AnimatePresence mode="popLayout">
        <motion.span
          key={char}
          initial={{ y: "100%" }}
          animate={{ y: "0%" }}
          exit={{ y: "-100%" }}
          transition={{
            type: "spring",
            stiffness: 300,
            damping: 30,
            duration: 0.4
          }}
          className="inline-block"
        >
          {char}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
