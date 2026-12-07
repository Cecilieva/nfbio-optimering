"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Chip from "@/components/ui/Chip";
import FilterField from "@/components/ui/FilterField";
import { addDays, formatDayKey, formatDayMonthShort, formatPremiere, formatWeekday } from "@/lib/format";
import SaleClosed from "./SaleClosed";
import SelectedShowtime from "./SelectedShowtime";
import ShowtimeButton from "./ShowtimeButton";
import StatusDot from "./StatusDot";
import styles from "./ShowtimeList.module.css";

// Skemaet viser 30 dage i alt
const DAYS_AHEAD = 30;

// Man ser 7 dage ad gangen (én uge)
const DAYS_PER_WEEK = 7;

// Spilletiderne nederst på filmsiden (Figma "Spilletider").
// Den består af fire dele, ligesom i Figma:
//   1. Overskrift, format-knapper og biograf-vælger
//   2. Forklaring på de farvede prikker og pilene til næste/forrige uge
//   3. Skemaet med en kolonne for hver dag
//   4. "Din forestilling" - det tidspunkt, man har valgt
//
// Aktuelle film vises fra i dag. Kommende film vises fra premieren.
// Er billetsalget ikke åbnet endnu, står kortet "Billetsalg lukket" (SaleClosed) i stedet for skemaet.
// Den får filmen (movie), alle filmens spilletider (showtimes), salenes layout (halls)
// og om man er logget ind (loggedIn - til "Følg" og knappen i sædevalget) fra filmsiden.
// Kommer man tilbage fra købsflowet, får den også forestillingen (startShowtimeId) og reservationen
// (resume eller restart - se SeatSelection). Så er den forestilling valgt, og salen er foldet ud.
export default function ShowtimeList({ movie, showtimes, halls, loggedIn, startShowtimeId, resume, restart }) {
  // Forestillingen, man kommer tilbage til (hvis den stadig findes)
  const startShowtime = showtimes.find((showtime) => showtime.id === startShowtimeId);

  // Det, brugeren har valgt på siden
  const [cinemaId, setCinemaId] = useState(startShowtime?.hall.cinema.id ?? null); // valgt biograf
  const [format, setFormat] = useState("all"); // valgt format: "all", "2D", "3D", "4DX" eller "70MM"
  const [chosenWeek, setWeek] = useState(null); // hvilken uge: 0 = første uge, 1 = næste uge (null = ikke valgt endnu)
  const [selectedId, setSelectedId] = useState(startShowtime?.id ?? null); // det tidspunkt, man har klikket på
  const [cinemaOpen, setCinemaOpen] = useState(false); // er biograf-listen åben?

  // Hver 30. sekund henter vi de ledige pladser igen,
  // så prikkerne passer, hvis andre har købt billetter imens.
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 30000);
    return () => clearInterval(timer);
  }, [router]);

  // ---------- 1) Hvilke dage skal vises? ----------

  const isComing = movie.status === "coming_soon";
  const today = formatDayKey(new Date());

  // Første dag er i dag. Har en kommende film ikke haft premiere endnu, er det premieredagen.
  let firstDay = today;
  if (isComing && movie.premiere_date > today) {
    firstDay = movie.premiere_date;
  }

  // Sidste dag er 30 dage senere
  const lastDay = addDays(firstDay, DAYS_AHEAD - 1);

  // Har man ikke skiftet uge, viser vi den uge, forestillingen man kommer tilbage til, ligger i - ellers første uge
  const week = chosenWeek ?? (startShowtime ? weekOf(firstDay, startShowtime.day) : 0);

  // Vi bruger kun spilletider mellem første og sidste dag
  const inPeriod = showtimes.filter((showtime) => showtime.day >= firstDay && showtime.day <= lastDay);

  // Billetsalget er ikke åbnet: overskrift og biograf-vælger øverst, og kortet "Billetsalg lukket" i stedet for skemaet
  if (!movie.ticket_sale_open) {
    return <ClosedShowtimes movie={movie} showtimes={inPeriod} loggedIn={loggedIn} />;
  }

  // Er der ingen spilletider, viser vi en kort tekst i stedet for skemaet
  if (inPeriod.length === 0) {
    let message = "Der er ingen kommende spilletider i din by.";
    if (isComing && movie.premiere_date) {
      message = `Spilletiderne fra premieren ${formatPremiere(movie.premiere_date)} er ikke lagt ud endnu.`;
    }

    return (
      <section className={styles.showtimes}>
        <h2 id="spilletider" className={styles.heading}>
          Spilletider
        </h2>
        <p className={styles.empty}>{message}</p>
      </section>
    );
  }

  // ---------- 2) Biograf og format ----------

  const cinemas = listCinemas(inPeriod);

  // Find den valgte biograf. Har man ikke valgt en, tager vi den første.
  let cinema = cinemas.find((c) => c.id === cinemaId);
  if (!cinema) {
    cinema = cinemas[0];
  }

  // Kun spilletiderne i den valgte biograf
  const inCinema = inPeriod.filter((showtime) => showtime.hall.cinema.id === cinema.id);

  const formats = listFormats(inCinema);

  // Kun spilletiderne i det valgte format ("all" = alle formater)
  const visible = inCinema.filter((showtime) => format === "all" || showtime.format === format);

  // ---------- 3) Ugen, der vises ----------

  // Lav de 7 datoer i ugen. Uge 0 starter på første dag, uge 1 starter 7 dage senere osv.
  const weekDays = [];
  for (let i = 0; i < DAYS_PER_WEEK; i++) {
    weekDays.push(addDays(firstDay, week * DAYS_PER_WEEK + i));
  }
  const firstDayInWeek = weekDays[0];
  const lastDayInWeek = weekDays[weekDays.length - 1];

  // Pilen tilbage er grå i første uge.
  // Pilen frem er grå, hvis der ikke er flere spilletider efter denne uge.
  const isFirstWeek = week === 0;
  const isLastWeek = !visible.some((showtime) => showtime.day > lastDayInWeek);

  // Teksten over hver dag: "Premiere", "I dag" eller ugedagen, fx "Onsdag"
  function dayLabel(day) {
    if (isComing && day === movie.premiere_date) {
      return "Premiere";
    }
    if (day === today) {
      return "I dag";
    }
    return formatWeekday(day);
  }

  // Find spilletiderne på en bestemt dag
  function showtimesOnDay(day) {
    return visible.filter((showtime) => showtime.day === day);
  }

  // ---------- 4) Det valgte tidspunkt ----------

  // Find det tidspunkt, man har klikket på
  let selected = visible.find((showtime) => showtime.id === selectedId);

  // Har man ikke klikket på noget, vælger vi det første ledige tidspunkt i ugen
  if (!selected) {
    selected = visible.find(
      (showtime) =>
        showtime.day >= firstDayInWeek && showtime.day <= lastDayInWeek && showtime.seat_status !== "sold_out",
    );
  }

  // Når man vælger en ny biograf eller et nyt format, starter skemaet forfra i første uge
  function chooseCinema(value) {
    setCinemaId(Number(value));
    setFormat("all");
    setWeek(0);
  }

  function chooseFormat(value) {
    setFormat(value);
    setWeek(0);
  }

  // Biograferne som valgmuligheder i biograf-vælgeren (id'et skal være tekst)
  const cinemaOptions = cinemas.map((c) => ({
    value: String(c.id),
    label: c.name,
  }));

  return (
    <section className={styles.showtimes} aria-labelledby="spilletider">
      {/* 1. Overskrift, format-knapper og biograf-vælger */}
      <div className={styles.top}>
        <h2 id="spilletider" className={styles.heading}>
          Spilletider i {cinema.name}
        </h2>

        <div className={styles.filters}>
          {/* Format-knapperne: Alle, 2D, 4DX … */}
          <div className={styles.formats} role="group" aria-label="Format">
            <Chip selected={format === "all"} onClick={() => chooseFormat("all")}>
              Alle
            </Chip>
            {formats.map((f) => (
              <Chip key={f} selected={format === f} onClick={() => chooseFormat(f)}>
                {f}
              </Chip>
            ))}
          </div>

          {/* Biograf-vælgeren */}
          <FilterField
            variant="box"
            label="Biograf"
            options={cinemaOptions}
            value={String(cinema.id)}
            onChange={chooseCinema}
            open={cinemaOpen}
            onOpenChange={setCinemaOpen}
          />
        </div>
      </div>

      {/* 2. Forklaring på prikkerne til venstre og pilene til højre */}
      <div className={styles.week}>
        <ul className={styles.legend}>
          <li className={styles.legendItem}>
            <StatusDot status="available" />
            Ledige pladser
          </li>
          <li className={styles.legendItem}>
            <StatusDot status="few" />
            Få pladser
          </li>
          <li className={styles.legendItem}>
            <StatusDot status="sold_out" />
            Udsolgt
          </li>
        </ul>

        <div className={styles.arrows}>
          <button
            type="button"
            className={styles.arrow}
            aria-label="Forrige uge"
            disabled={isFirstWeek}
            onClick={() => setWeek(week - 1)}
          >
            ‹
          </button>
          <button
            type="button"
            className={styles.arrow}
            aria-label="Næste uge"
            disabled={isLastWeek}
            onClick={() => setWeek(week + 1)}
          >
            ›
          </button>
        </div>
      </div>

      {/* 3. Skemaet: én kolonne for hver dag */}
      <div className={styles.schedule}>
        {weekDays.map((day) => (
          // Har dagen ingen spilletider, bliver den tonet ned (se CSS-filen)
          <div key={day} className={styles.day} data-empty={showtimesOnDay(day).length === 0}>
            <h3 className={styles.dayHeading}>
              <span className={styles.dayLabel}>{dayLabel(day)}</span>
              <span className={styles.dayDate}>{formatDayMonthShort(day)}</span>
            </h3>

            {showtimesOnDay(day).map((showtime) => (
              <ShowtimeButton
                key={showtime.id}
                showtime={showtime}
                language={movie.language}
                selected={selected && showtime.id === selected.id}
                onSelect={() => setSelectedId(showtime.id)}
              />
            ))}
          </div>
        ))}
      </div>

      {/* 4. "Din forestilling" - vises kun, når der er valgt et tidspunkt.
          Salen er lukket, indtil man selv klikker på en spilletid.
          key: et nyt tidspunkt (eller et klik på det, der var valgt af sig selv) starter forfra */}
      {selected && (
        <div className={styles.selected}>
          <SelectedShowtime
            key={`${selected.id}-${selected.id === selectedId}`}
            movie={movie}
            showtime={selected}
            hallLayout={halls[selected.hall_id]}
            hallOpen={selected.id === selectedId}
            resume={resume?.showtime_id === selected.id ? resume : null}
            restart={restart?.showtime_id === selected.id ? restart : null}
            loggedIn={loggedIn}
          />
        </div>
      )}
    </section>
  );
}

// Hvilken uge en dag ligger i, regnet fra første dag: 0 = første uge, 1 = næste uge …
function weekOf(firstDay, day) {
  const days = Math.round((new Date(day) - new Date(firstDay)) / (24 * 60 * 60 * 1000));
  return Math.max(0, Math.floor(days / DAYS_PER_WEEK));
}

// Biograferne, der viser filmen (hver biograf kun én gang)
function listCinemas(showtimes) {
  const cinemas = [];
  for (const showtime of showtimes) {
    const cinema = showtime.hall.cinema;
    if (!cinemas.some((c) => c.id === cinema.id)) {
      cinemas.push(cinema);
    }
  }
  return cinemas;
}

// Formaterne, fx ["2D", "4DX"] (hvert format kun én gang, i rækkefølge)
function listFormats(showtimes) {
  const formats = [];
  for (const showtime of showtimes) {
    if (!formats.includes(showtime.format)) {
      formats.push(showtime.format);
    }
  }
  return formats.sort();
}

// Spilletiderne, når billetsalget ikke er åbnet endnu (Figma "Billetsalg lukket"):
// overskriften og biograf-vælgeren som normalt, og under dem kortet med "Følg".
// Er der ingen spilletider i byen endnu, står der bare "Spilletider" uden biograf-vælger.
function ClosedShowtimes({ movie, showtimes, loggedIn }) {
  const [cinemaId, setCinemaId] = useState(null);
  const [cinemaOpen, setCinemaOpen] = useState(false);

  const cinemas = listCinemas(showtimes);

  // Den valgte biograf - eller den første
  const cinema = cinemas.find((c) => c.id === cinemaId) ?? cinemas[0];

  // Formaterne i den valgte biograf
  const formats = listFormats(showtimes.filter((showtime) => showtime.hall.cinema.id === cinema?.id));

  return (
    <section className={`${styles.showtimes} ${styles.closed}`} aria-labelledby="spilletider">
      <div className={styles.top}>
        <h2 id="spilletider" className={styles.heading}>
          {cinema ? `Spilletider i ${cinema.name}` : "Spilletider"}
        </h2>

        {cinema && (
          <FilterField
            variant="box"
            label="Biograf"
            options={cinemas.map((c) => ({ value: String(c.id), label: c.name }))}
            value={String(cinema.id)}
            onChange={(value) => setCinemaId(Number(value))}
            open={cinemaOpen}
            onOpenChange={setCinemaOpen}
          />
        )}
      </div>

      <SaleClosed movie={movie} formats={formats} loggedIn={loggedIn} />
    </section>
  );
}
