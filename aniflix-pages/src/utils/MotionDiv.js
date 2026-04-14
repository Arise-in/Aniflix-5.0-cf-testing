"use client";

import React from "react";
import { motion } from "framer-motion";
import { usePerf } from "@/lib/store";

const MOTION_PROP_KEYS = new Set([
  "initial",
  "animate",
  "exit",
  "whileInView",
  "whileHover",
  "whileTap",
  "transition",
  "variants",
  "viewport",
  "layout",
  "layoutId",
  "layoutScroll",
  "layoutRoot",
  "layoutDependency",
  "drag",
  "dragConstraints",
  "dragElastic",
  "dragMomentum",
  "dragListener",
  "dragPropagation",
  "onAnimationStart",
  "onAnimationComplete",
  "onUpdate",
  "onDrag",
  "onDragStart",
  "onDragEnd",
  "onDragTransitionEnd",
  "onHoverStart",
  "onHoverEnd",
  "onTap",
  "onTapStart",
  "onTapCancel",
]);

const stripMotionProps = (props) => {
  const next = { ...props };
  for (const key of MOTION_PROP_KEYS) {
    if (key in next) delete next[key];
  }
  return next;
};

const scaleTransition = (transition, factor) => {
  if (!transition || factor === 1) return transition;
  if (Array.isArray(transition)) {
    return transition.map((entry) => scaleTransition(entry, factor));
  }
  if (typeof transition === "number") {
    return Math.max(0.01, transition * factor);
  }
  if (typeof transition === "object") {
    const next = { ...transition };
    if (typeof next.duration === "number") {
      next.duration = Math.max(0.01, next.duration * factor);
    }
    if (typeof next.delay === "number") {
      next.delay = Math.max(0, next.delay * factor);
    }
    if (typeof next.staggerChildren === "number") {
      next.staggerChildren = Math.max(0, next.staggerChildren * factor);
    }
    return next;
  }
  return transition;
};

export const MotionDiv = React.forwardRef(function MotionDiv(props, ref) {
  const { motionEnabled, motionDurationFactor } = usePerf((state) => ({
    motionEnabled: state.motionEnabled,
    motionDurationFactor: state.motionDurationFactor,
  }));

  if (!motionEnabled) {
    return <div ref={ref} {...stripMotionProps(props)} />;
  }

  const nextProps = { ...props };
  if (nextProps.transition) {
    nextProps.transition = scaleTransition(nextProps.transition, motionDurationFactor || 1);
  }

  return <motion.div ref={ref} {...nextProps} />;
});
