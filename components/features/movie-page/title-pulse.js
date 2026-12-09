// Fælles rytme for kampagne-titlerne (Clayface smelter, Katten med Hatten hopper).
// Titlen viser, at der er liv i den: første gang, når den er gledet på plads,
// og så hvert 8. sekund (12. på små skærme) - 4 gange. Derefter står den stille (hover virker stadig).

const PULSE_COUNT = 4;

// "8s, 1.3s" → [8, 1.3]
function toSeconds(list) {
  return list.split(",").map((v) => parseFloat(v) * (v.trim().endsWith("ms") ? 0.001 : 1));
}

/**
 * Kalder onPulse i titlens rytme. Springer over, når musen er over titlen,
 * eller når under halvdelen af den kan ses.
 * Rytmen står i tokens og læses fra titlens transition-duration (se "Kampagne-titlernes rytme" i MovieTitle.module.css).
 * Returnerer stop().
 */
export function startTitlePulse(title, onPulse) {
  let pulses = 0;
  let visible = true;
  let loopTimer = 0;

  // læses hver gang, så den følger skærmen (sjældnere på små skærme)
  const rhythm = () => toSeconds(getComputedStyle(title).transitionDuration);

  function loop() {
    if (visible && !title.matches(":hover")) {
      pulses += 1;
      onPulse();
    }
    if (pulses >= PULSE_COUNT) return;
    loopTimer = setTimeout(loop, rhythm()[0] * 1000);
  }
  const firstTimer = setTimeout(loop, rhythm()[1] * 1000);

  const inView = new IntersectionObserver(
    ([entry]) => {
      visible = entry.intersectionRatio >= 0.5;
    },
    { threshold: [0, 0.5] }
  );
  inView.observe(title);

  return function stop() {
    clearTimeout(firstTimer);
    clearTimeout(loopTimer);
    inView.disconnect();
  };
}
