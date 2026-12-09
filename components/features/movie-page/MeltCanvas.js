"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { prefersReducedMotion, subscribeReducedMotion } from "@/lib/motion";
import styles from "./MovieTitle.module.css";

// Kan browseren WebGL? Ellers vises den almindelige HTML-titel
function supportsWebGL() {
  try {
    const test = document.createElement("canvas");
    const gl = test.getContext("webgl2") || test.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

// På serveren: ingen animation
function getServerReducedMotion() {
  return true;
}

/**
 * KAMPAGNE: CLAYFACE. Canvasset med den smeltende titel – ligger inde i <h1>.
 * HTML-teksten bliver stående til skærmlæsere og SEO, og skjules kun visuelt,
 * når shaderen har tegnet (data-ready). OGL + shaderen hentes først her.
 */
export default function MeltCanvas() {
  const canvasRef = useRef(null);
  const reduceMotion = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, getServerReducedMotion);

  useEffect(() => {
    const canvas = canvasRef.current;
    // høj kontrast (Windows): browseren viser selv HTML-teksten, så ingen shader
    if (!canvas || !supportsWebGL() || matchMedia("(forced-colors: active)").matches) return;

    let destroy = null;
    let cancelled = false;
    import("./melt-renderer")
      .then(({ createMelt }) => {
        if (!cancelled) destroy = createMelt(canvas, canvas.parentElement);
      })
      .catch(() => {}); // fejler den, står HTML-titlen der stadig

    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [reduceMotion]);

  if (reduceMotion) return null;
  return <canvas ref={canvasRef} className={styles.meltCanvas} aria-hidden="true" />;
}
