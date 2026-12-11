"use client";

import { useEffect, useRef } from "react";
import { startTitlePulse } from "./title-pulse";

/**
 * KAMPAGNE: KATTEN MED HATTEN. Får bogstaverne til at hoppe i samme rytme som Clayface (title-pulse.js).
 * Ligger inde i <h1> og sætter data-hop på den, mens bogstaverne hopper.
 */
export default function HopPulse() {
  const ref = useRef(null);

  useEffect(() => {
    const title = ref.current?.parentElement;
    if (!title) return;

    const stop = startTitlePulse(title, async () => {
      title.dataset.hop = "";
      // når alle bogstaver er landet, fjernes data-hop, så næste hop kan starte forfra
      await Promise.allSettled(title.getAnimations({ subtree: true }).map((hop) => hop.finished));
      delete title.dataset.hop;
    });

    return () => {
      stop();
      delete title.dataset.hop;
    };
  }, []);

  return <span ref={ref} hidden />;
}
