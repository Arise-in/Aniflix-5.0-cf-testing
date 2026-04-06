"use client"
import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAccentColor } from "@/lib/store";

const GoToTop = () => {
  const [isVisible, setIsVisible] = useState(false);
  const accentColor = useAccentColor((state) => state.accentColor);
  const pathname = usePathname();

  const goToBtn = () => {
    window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
  };

  const listenToScroll = () => {
    let heightToHidden = 20;
    const winScroll =
      document.body.scrollTop || document.documentElement.scrollTop;

    if (winScroll > heightToHidden) {
      setIsVisible(true);
    } else {
      setIsVisible(false);
    }
  };

  useEffect(() => {
    if (pathname?.startsWith("/ai")) {
      setIsVisible(false);
      return;
    }
    if (window.matchMedia && window.matchMedia("(max-width: 767px)").matches) {
      setIsVisible(false);
      return;
    }
    window.addEventListener("scroll", listenToScroll);
    return () => window.removeEventListener("scroll", listenToScroll);
  }, [pathname]);

  if (pathname?.startsWith("/ai")) {
    return null;
  }

  return (
    <section className="gototop hidden md:block">
      {isVisible && (
        <div 
          className="fixed bottom-5 right-4 w-[45px] h-[45px] rounded-full flex items-center justify-center cursor-pointer shadow-2xl transition-all duration-300 hover:scale-110 z-50"
          style={{ backgroundColor: accentColor }}
          onClick={goToBtn}
        >
          <svg stroke="currentColor" fill="currentColor" strokeWidth="0" viewBox="0 0 448 512" className="text-white text-xl" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg">
            <path d="M34.9 289.5l-22.2-22.2c-9.4-9.4-9.4-24.6 0-33.9L207 39c9.4-9.4 24.6-9.4 33.9 0l194.3 194.3c9.4 9.4 9.4 24.6 0 33.9L413 289.4c-9.5 9.5-25 9.3-34.3-.4L264 168.6V456c0 13.3-10.7 24-24 24h-32c-13.3 0-24-10.7-24-24V168.6L69.2 289.1c-9.3 9.8-24.8 10-34.3.4z"></path>
          </svg>
        </div>
      )}
    </section>
  );
};

export default GoToTop;
