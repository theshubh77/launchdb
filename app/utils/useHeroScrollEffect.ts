"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Applies LaunchDB's scroll-driven blur/fade/translateY effect to the hero header
 * and tracks visibility of the back-to-top button.
 */
export function useHeroScrollEffect<T extends HTMLElement = HTMLElement>() {
  const heroRef = useRef<T>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    let active = true;
    let ticking = false;

    const updateOnScroll = () => {
      if (!active) return;

      const scrollY = window.scrollY;
      setShowBackToTop(scrollY > 300);

      if (heroRef.current) {
        const threshold = 50;

        if (scrollY < threshold) {
          heroRef.current.style.filter = "none";
          heroRef.current.style.opacity = "1";
          heroRef.current.style.transform = "none";
        } else if (scrollY < 400) {
          const activeScroll = scrollY - threshold;
          const blurValue = Math.min(activeScroll / 20, 12);
          const opacityValue = Math.max(1 - activeScroll / 250, 0);
          const translateY = activeScroll * 0.2;
          heroRef.current.style.filter =
            blurValue > 0 ? `blur(${blurValue.toFixed(1)}px)` : "none";
          heroRef.current.style.opacity = opacityValue.toString();
          heroRef.current.style.transform = `translateY(${translateY.toFixed(1)}px)`;
        } else {
          heroRef.current.style.filter = "blur(12px)";
          heroRef.current.style.opacity = "0";
        }
      }
      ticking = false;
    };

    const handleScroll = () => {
      if (!active || ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateOnScroll);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => {
      active = false;
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  return { heroRef, showBackToTop };
}
