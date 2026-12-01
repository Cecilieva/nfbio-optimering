"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import PosterPlaceholder from "./PosterPlaceholder";

// Filmens plakat. Mangler billedet, eller kan det ikke hentes, vises PosterPlaceholder i stedet
//
//   src         - billedets adresse (poster_url)
//   title       - filmens titel
//   className   - ekstra CSS-klasse
//   placeholder - false = vis ingenting i stedet (standard: true)
//   sizes       - hvor bred plakaten vises, så browseren henter den rigtige størrelse.
//                 Standard: halv skærm på mobil (to pr. række), ellers højst 320px (kortene på /film er 220-320px)
//   priority    - true = hent billedet med det samme (kun til plakater, man ser uden at scrolle)
//
// <Image> fra Next.js komprimerer billedet, laver det i flere størrelser og venter med at hente det,
// til det er tæt på skærmen. TMDB-plakaterne er 500 × 750 (w500).
export default function Poster({
  src,
  title,
  className,
  placeholder = true,
  sizes = "(max-width: 48rem) 50vw, 320px",
  priority = false,
}) {
  const [failed, setFailed] = useState(false);
  const ref = useRef(null);

  // Billedet kan fejle, før React lytter efter onError. Så tjekker vi her
  useEffect(() => {
    const image = ref.current;
    if (image?.complete && image.naturalWidth === 0) {
      setFailed(true);
    }
  }, []);

  if (!src || failed) {
    return placeholder ? <PosterPlaceholder title={title} /> : null;
  }

  // alt="", fordi titlen står ved siden af
  // preload er Next.js 16's nye navn for "priority"
  return (
    <Image
      ref={ref}
      src={src}
      alt=""
      width={500}
      height={750}
      sizes={sizes}
      preload={priority}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
