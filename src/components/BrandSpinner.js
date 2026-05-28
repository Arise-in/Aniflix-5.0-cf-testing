import React from "react";
import { DotmSquare1 } from "@/components/ui/dotm-square-1";

export default function BrandSpinner({
  size = 24,
  className = "",
  accentColor = "#ef4444",
  // other props are ignored for simplicity
}) {
  // Render a simple dot matrix loader without extra background UI
  return <DotmSquare1 size={size} className={className} />;
}
