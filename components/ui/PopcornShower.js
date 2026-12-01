"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { prefersReducedMotion, subscribeReducedMotion } from "@/lib/motion";
import styles from "./PopcornShower.module.css";

// Hvor popkornene ender. Tallene er i en ramme på 1440 × 1024 (som i Figma):
//   form  - hvilken af de tre popkorn-former (public/popcorn/pop-1.svg … pop-3.svg)
//   x, y  - hvor popkornet lander
//   start - hvornår det skydes op: 0 = med det samme, 1 = efter LAUNCH_SPREAD
const FRAME_WIDTH = 1440;
const FRAME_HEIGHT = 1024;

const FIGMA_POPCORN = [
  { form: 2, x: 337.89, y: 334.26, start: 0.217 },
  { form: 3, x: 97.32, y: 560.77, start: 0.5515 },
  { form: 2, x: 333.81, y: 459.36, start: 0.3202 },
  { form: 1, x: 68.47, y: 603.65, start: 0.6013 },
  { form: 3, x: 167.64, y: 348.78, start: 0.523 },
  { form: 3, x: 256.63, y: 322.6, start: 0.4269 },
  { form: 1, x: 1399.58, y: 341.56, start: 0.6903 },
  { form: 1, x: 1092.72, y: 286.42, start: 0.2775 },
  { form: 2, x: 113.09, y: 589.04, start: 0.4661 },
  { form: 3, x: 1255.46, y: 354.44, start: 0.1494 },
  { form: 2, x: 1348.95, y: 271.36, start: 0.4732 },
  { form: 3, x: 336.11, y: 496.77, start: 0.16 },
  { form: 2, x: 1364.31, y: 597.33, start: 0.5124 },
  { form: 3, x: 29.21, y: 271.68, start: 0.2632 },
  { form: 3, x: 289.51, y: 317.19, start: 0.2205 },
  { form: 2, x: -4.1, y: 293.27, start: 0.7864 },
  { form: 2, x: 1272.68, y: 254.98, start: 0.6013 },
  { form: 3, x: 203.48, y: 479.63, start: 0.1707 },
  { form: 3, x: 1179.38, y: 205, start: 0.1992 },
  { form: 2, x: 105.14, y: 117.19, start: 0.1351 },
  { form: 1, x: 1179.64, y: 547.93, start: 0.5017 },
  { form: 1, x: 313.49, y: 272.47, start: 0.4234 },
  { form: 1, x: 194.04, y: 204.71, start: 0.644 },
  { form: 2, x: 147.97, y: 350.07, start: 0.6583 },
];

// Flere popkorn end i Figma, så de fylder mere. De ligger i de samme bånd i siderne som Figmas
// (midten med billetten og knappen holdes fri) og spredes fra toppen til næsten bunden.
const EXTRA_COUNT = 10;
const LEFT_BAND = [-10, 380]; // x i Figma-rammen
const RIGHT_BAND = [1060, 1420];
const HEIGHT_BAND = [90, 960]; // y i Figma-rammen

// En lille tal-generator med fast frø: giver de samme "tilfældige" tal hver gang,
// så serveren og browseren tegner popkornene på præcis de samme pladser
function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function makeExtraPopcorn() {
  const random = seededRandom(2026);
  const between = ([min, max]) => min + random() * (max - min);
  return Array.from({ length: EXTRA_COUNT }, (_, index) => ({
    form: 1 + Math.floor(random() * 3),
    x: between(index % 2 === 0 ? LEFT_BAND : RIGHT_BAND),
    y: between(HEIGHT_BAND),
    start: random(),
  }));
}

const POPCORN = [...FIGMA_POPCORN, ...makeExtraPopcorn()];

// Al bevægelse er regnet i "frames ved 60 fps", så det kører lige hurtigt på alle skærme.
// Hvor lang tid (ms) der går fra det første til det sidste popkorn bliver skudt op
const LAUNCH_SPREAD = 2000;
// Tyngdekraften (px pr. frame²)
const GRAVITY = 0.7;
// Popkornet flyver så meget højere end sin plads (px - et sted imellem), før det popper og falder
const OVERSHOOT = [120, 260];
// Hvor langt til siden (px) popkornet højst starter fra sin plads - så banerne bliver skæve buer
const SIDE_SPREAD = 160;
// Hvor hurtigt popkornet højst snurrer på vej op (grader pr. frame)
const LAUNCH_SPIN = 40;
// Luftmodstand, hvor meget fart det beholder, når det rammer gulv eller væg,
// bremsen hen ad gulvet, og hvor meget det drejer pr. px, når det triller
const AIR = 0.995;
const FLOOR_BOUNCE = 0.45;
const WALL_BOUNCE = 0.6;
const FLOOR_FRICTION = 0.88;
const ROLL = 3;
// Stablingen: popkornet regnes som en cirkel med denne radius i forhold til sin størrelse
// (lidt under halvdelen, så de ligger tæt), hvor meget de hopper fra hinanden,
// hvor hurtigt de holder op med at snurre, når de ligger på hinanden, og hvor mange gange pr. frame stakken rettes
const STACK_RADIUS = 0.42;
const STACK_BOUNCE = 0.2;
const STACK_SPIN = 0.85;
const STACK_ROUNDS = 3;
// Musen hen over et popkorn: det popper op igen. Hvor tæt (px) musen skal være, farten opad (et sted imellem),
// skubbet væk fra musen, og hvor længe (ms) der går, før samme popkorn kan poppe igen
const REACH = 50;
const HOVER_POP = [13, 20];
const HOVER_SIDE = 4;
const HOVER_COOLDOWN = 400;
// Klik/tryk: popkorn inden for BLAST (px) bliver blæst væk - hårdest tættest på
const BLAST = 200;
const BLAST_POWER = 30;
// Højeste fart (px pr. frame), så popkornene ikke forsvinder ud af skærmen
const MAX_SPEED = 50;

const between = ([min, max]) => min + Math.random() * (max - min);

/**
 * Popkornene, der fejrer billetten. Når billetten er printet (active), skydes de op nedefra
 * ét ad gangen med fuld kraft i skæve buer og snurrer. Øverst popper de og falder til jorden
 * (bunden af skærmen), hvor de hopper lidt, triller til ro og lægger sig oven på hinanden i en bunke.
 * Man kan lege med dem: kommer musen hen over et popkorn, popper det op igen, og et klik eller tryk
 * blæser popkornene væk fra det sted. De preller af skærmens kanter og falder ned igen.
 *
 * Kun pynt: aria-hidden og pointer-events: none, så de ikke tager klik fra billetten og knappen -
 * musen lyttes derfor på hele vinduet (som BouncingBall). Med "Reducer bevægelse" ligger de stille på gulvet.
 * Hvert popkorn starter på sin plads med top/left i procent, og JavaScript flytter det kun med transform
 * (direkte på elementet, ikke med state, så React ikke tegner siden 60 gange i sekundet).
 */
export default function PopcornShower({ active = true }) {
  const showerRef = useRef(null);
  const reduced = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);

  useEffect(() => {
    const shower = showerRef.current;
    if (!shower || !active || reduced) {
      return;
    }

    const elements = Array.from(shower.children);
    const size = elements[0]?.offsetWidth ?? 0;
    const launchedAt = performance.now();

    // Hvert popkorn: afstanden (dx, dy) fra sin plads, fart, drejning og størrelse.
    // mode: "waiting" (ikke skudt op endnu), "flying" (på vej op) eller "loose" (falder, hopper og triller)
    const pops = POPCORN.map((pop, index) => ({
      element: elements[index],
      delay: pop.start * LAUNCH_SPREAD,
      mode: "waiting",
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      spin: 0,
      poppedAt: 0, // hvornår musen sidst fik det til at poppe
    }));

    // Popkornets plads på skærmen i px (fra top/left i procent)
    function home(index) {
      return {
        x: (POPCORN[index].x / FRAME_WIDTH) * window.innerWidth,
        y: (POPCORN[index].y / FRAME_HEIGHT) * window.innerHeight,
      };
    }

    // Skyd popkornet op fra lige under skærmen - med lige netop den fart, der får det et stykke over sin plads
    function launch(pop, index) {
      const { y } = home(index);
      const below = window.innerHeight - y + 40;
      const rise = below + between(OVERSHOOT);
      pop.mode = "flying";
      pop.dx = (Math.random() - 0.5) * 2 * SIDE_SPREAD;
      pop.dy = below;
      pop.vy = -Math.sqrt(2 * GRAVITY * rise);
      // Sidefarten passer, så popkornet er over sin plads, når det vender
      pop.vx = -pop.dx / (-pop.vy / GRAVITY);
      pop.spin = (Math.random() - 0.5) * 2 * LAUNCH_SPIN;
      pop.element.style.opacity = "1";
    }

    // Popkornet popper: det snurrer (og holder samme størrelse hele vejen)
    function pop(item) {
      item.mode = "loose";
      item.spin = (Math.random() - 0.5) * 2 * LAUNCH_SPIN;
    }

    // Hold farten under MAX_SPEED
    function limit(item) {
      const speed = Math.hypot(item.vx, item.vy);
      if (speed > MAX_SPEED) {
        item.vx = (item.vx / speed) * MAX_SPEED;
        item.vy = (item.vy / speed) * MAX_SPEED;
      }
    }

    // Afstanden fra et punkt til popkornets midte
    function offset(item, index, x, y) {
      const place = home(index);
      const dx = place.x + item.dx + size / 2 - x;
      const dy = place.y + item.dy + size / 2 - y;
      return { dx, dy, distance: Math.hypot(dx, dy) || 1 };
    }

    // Musen hen over et popkorn: det popper op igen, lidt væk fra musen
    function onPointerMove(event) {
      const now = performance.now();
      pops.forEach((item, index) => {
        if (item.mode === "waiting" || now - item.poppedAt < HOVER_COOLDOWN) {
          return;
        }
        const { dx, distance } = offset(item, index, event.clientX, event.clientY);
        if (distance > REACH) {
          return;
        }
        item.poppedAt = now;
        item.vx += (dx / distance) * HOVER_SIDE + (Math.random() - 0.5) * 4;
        item.vy = -between(HOVER_POP);
        limit(item);
        pop(item);
      });
    }

    // Klik eller tryk: popkornene rundt om stedet bliver blæst væk og popper
    function onPointerDown(event) {
      pops.forEach((item, index) => {
        if (item.mode === "waiting") {
          return;
        }
        const { dx, dy, distance } = offset(item, index, event.clientX, event.clientY);
        if (distance > BLAST) {
          return;
        }
        const strength = BLAST_POWER * (1 - distance / BLAST);
        // Ekstra opad, så de hopper i stedet for bare at glide hen ad gulvet
        item.vx += (dx / distance) * strength;
        item.vy += (dy / distance) * strength - strength * 0.6;
        limit(item);
        pop(item);
      });
    }

    // Tyngdekraft og luftmodstand
    function fall(item, index, steps) {
      item.vy += GRAVITY * steps;
      const air = AIR ** steps;
      item.vx *= air;
      item.vy *= air;
      item.dx += item.vx * steps;
      item.dy += item.vy * steps;
      bounds(item, index, steps);
    }

    // Popkornene lægger sig oven på hinanden i stedet for at ligge foran eller bagved.
    // De regnes som cirkler: overlapper to, skubbes de hver halvvejs fra hinanden,
    // og farten ind mod hinanden bremses (med et lille hop). Det gentages et par gange pr. frame,
    // så en stak når at falde til ro. Popkorn på vej op (flying) flyver igennem de andre
    function collide(steps) {
      const loose = [];
      pops.forEach((item, index) => {
        if (item.mode === "loose") {
          loose.push({ item, index });
        }
      });

      for (let round = 0; round < STACK_ROUNDS; round += 1) {
        for (let a = 0; a < loose.length; a += 1) {
          for (let b = a + 1; b < loose.length; b += 1) {
            const first = loose[a];
            const second = loose[b];
            const placeA = home(first.index);
            const placeB = home(second.index);
            const dx = placeB.x + second.item.dx - (placeA.x + first.item.dx);
            const dy = placeB.y + second.item.dy - (placeA.y + first.item.dy);
            const distance = Math.hypot(dx, dy);
            const touching = size * STACK_RADIUS * 2;
            if (distance >= touching || distance === 0) {
              continue;
            }

            // Retningen fra det første popkorn mod det andet, og hvor meget de overlapper
            const nx = dx / distance;
            const ny = dy / distance;
            const overlap = touching - distance;
            first.item.dx -= (nx * overlap) / 2;
            first.item.dy -= (ny * overlap) / 2;
            second.item.dx += (nx * overlap) / 2;
            second.item.dy += (ny * overlap) / 2;

            // Kun én gang pr. frame: tag farten ind mod hinanden, og del den mellem dem
            if (round === 0) {
              const closing = (second.item.vx - first.item.vx) * nx + (second.item.vy - first.item.vy) * ny;
              if (closing < 0) {
                const impulse = (-(1 + STACK_BOUNCE) * closing) / 2;
                first.item.vx -= nx * impulse;
                first.item.vy -= ny * impulse;
                second.item.vx += nx * impulse;
                second.item.vy += ny * impulse;
              }
              // Popkorn, der ligger på hinanden, holder op med at snurre
              first.item.spin *= STACK_SPIN ** steps;
              second.item.spin *= STACK_SPIN ** steps;
            }
          }
        }
        // Skubbet må ikke sende popkornene gennem gulv eller vægge
        loose.forEach(({ item, index }) => bounds(item, index, 0));
      }
    }

    // Gulv og vægge: popkornet hopper tilbage og triller på gulvet.
    // steps = 0: flyt det kun ind igen (bruges efter skubbene i collide)
    function bounds(item, index, steps) {
      const place = home(index);
      const floor = window.innerHeight - size - place.y;
      const left = -place.x;
      const right = window.innerWidth - size - place.x;

      if (steps === 0) {
        item.dy = Math.min(item.dy, floor);
        item.dx = Math.min(Math.max(item.dx, left), right);
        return;
      }

      if (item.dy >= floor) {
        item.dy = floor;
        // Hop lidt op igen - og lig stille, når hoppet bliver for lille
        item.vy = Math.abs(item.vy) < 2 ? 0 : -Math.abs(item.vy) * FLOOR_BOUNCE;
        item.vx *= FLOOR_FRICTION ** steps;
        // På gulvet triller popkornet: det drejer i den retning, det kører
        item.spin = item.vx * ROLL;
      } else {
        item.spin *= 0.99 ** steps;
      }
      if (item.dx < left) {
        item.dx = left;
        item.vx = Math.abs(item.vx) * WALL_BOUNCE;
      } else if (item.dx > right) {
        item.dx = right;
        item.vx = -Math.abs(item.vx) * WALL_BOUNCE;
      }
    }

    let last = launchedAt;
    let animationId;
    function tick(now) {
      const steps = Math.min((now - last) / (1000 / 60), 3);
      last = now;

      pops.forEach((item, index) => {
        if (item.mode === "waiting") {
          if (now - launchedAt < item.delay) {
            return;
          }
          launch(item, index);
        }

        if (item.mode === "flying") {
          item.vy += GRAVITY * steps;
          item.dx += item.vx * steps;
          item.dy += item.vy * steps;
          // Toppen af buen: popkornet popper og får et lille puf til siden, før det falder
          if (item.vy >= 0) {
            item.vx = (Math.random() - 0.5) * 6;
            item.vy = 0;
            pop(item);
          }
        } else {
          fall(item, index, steps);
        }
      });

      collide(steps);

      // Tegn alle popkornene, når de har fundet deres plads i stakken
      pops.forEach((item) => {
        if (item.mode === "waiting") {
          return;
        }
        item.angle += item.spin * steps;
        item.element.style.transform = `translate3d(${item.dx}px, ${item.dy}px, 0) rotate(${item.angle}deg)`;
      });

      animationId = requestAnimationFrame(tick);
    }
    animationId = requestAnimationFrame(tick);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [active, reduced]);

  return (
    <div ref={showerRef} className={styles.shower} aria-hidden="true">
      {POPCORN.map((pop, index) => (
        <img
          key={index}
          src={`/popcorn/pop-${pop.form}.svg`}
          alt=""
          className={styles.popcorn}
          style={{
            "--x": `${(pop.x / FRAME_WIDTH) * 100}%`,
            "--y": `${(pop.y / FRAME_HEIGHT) * 100}%`,
          }}
        />
      ))}
    </div>
  );
}
