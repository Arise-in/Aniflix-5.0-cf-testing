"use client";
import React, { useEffect } from "react";
import { NextUIProvider } from "@nextui-org/react";
import { useThemeStore } from "@/utils/themeStore";

export function NextUiProvider({ children }) {
  const { theme } = useThemeStore();

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  return (
    <NextUIProvider>
      <div className={`${theme === 'default' ? '' : theme}`}>
        {children}
      </div>
    </NextUIProvider>
  );
}
