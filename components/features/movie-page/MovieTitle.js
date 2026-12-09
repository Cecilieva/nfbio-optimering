import { Fragment } from "react";
import { splitSeries } from "@/lib/format";
import MeltCanvas from "./MeltCanvas";
import HopPulse from "./HopPulse";
import styles from "./MovieTitle.module.css";

/**
 * Titlen øverst på filmsiden
 *
 *   standard – alle film. Figma "Titel – standard"
 *   katten   – KAMPAGNE, kun Katten med Hatten. Figma "Titel – hopper" – hopper ved hover og 4 gange i samme rytme som Clayface (HopPulse + title-pulse.js)
 *   clayface – KAMPAGNE, kun Clayface. Figma "Titel – smelter" – smelter ved hover (WebGL, MeltCanvas)
 *
 * kolon i titlen → delen før bliver en lille overtitel
 *
 * @param {object} props
 * @param {string} props.title
 * @param {string} [props.id] id på h1 (til aria-labelledby)
 * @param {"standard" | "katten" | "clayface"} [props.variant="standard"]
 */
export default function MovieTitle({ title, id, variant = "standard" }) {
  const [series, name] = splitSeries(title);
  const words = name.split(" ");
  let letterCount = 0;

  return (
    <div className={styles.titleBlock}>
      {series && <p className={styles.series}>{series}</p>}
      {/* aria-label: skærmlæsere læser titlen samlet, selv om bogstaverne er delt op */}
      <h1 id={id} className={styles.title} data-variant={variant} aria-label={variant === "katten" ? name : undefined}>
        {words.map((word, index) => (
          <Fragment key={index}>
            {index > 0 && " "}
            <span className={styles.word} style={{ "--index": index }}>
              {variant === "katten"
                ? word.split("").map((letter) => {
                    const number = letterCount;
                    letterCount = letterCount + 1;
                    return <HopLetter key={number} letter={letter} number={number} />;
                  })
                : word}
            </span>
          </Fragment>
        ))}
        {variant === "clayface" && <MeltCanvas />}
        {variant === "katten" && <HopPulse />}
      </h1>
    </div>
  );
}

// ---------- KAMPAGNE: KATTEN MED HATTEN ----------

// hvor højt hvert bogstav hopper og hvor meget det drejer (fra Figma). starter forfra efter 6
const HOPS = [
  { up: "-0.29em", turn: "-6deg" },
  { up: "-0.05em", turn: "5deg" },
  { up: "-0.22em", turn: "-4deg" },
  { up: "0.03em", turn: "7deg" },
  { up: "-0.23em", turn: "-3deg" },
  { up: "-0.08em", turn: "4deg" },
];

const HOP_COLORS = [
  "var(--color-title-hop-red)",
  "var(--color-title-hop-blue)",
  "var(--color-title-hop-yellow)",
  "var(--color-text)",
];

function HopLetter({ letter, number }) {
  // % → listen starter forfra, når den er brugt op
  const hop = HOPS[number % HOPS.length];
  const color = HOP_COLORS[number % HOP_COLORS.length];

  return (
    <span
      className={styles.letter}
      aria-hidden="true"
      style={{ "--number": number, "--up": hop.up, "--turn": hop.turn, "--color": color }}
    >
      {letter}
    </span>
  );
}
