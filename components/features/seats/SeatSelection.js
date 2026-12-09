"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import FormLoader from "@/components/features/loading/FormLoader";
import SeatMap from "./SeatMap";
import SeatView from "./SeatView";
import TicketCounter from "./TicketCounter";
import Button from "@/components/ui/Button";
import Overlay from "@/components/ui/Overlay";
import { reserveSeats } from "@/lib/actions/booking";
import { formatSeats } from "@/lib/format";
import { findBestSeats, findLoneSeats, findSeatsAround } from "@/lib/seat-rules";
import { countTickets, TICKET_TYPES } from "@/lib/ticket-types";
import { useSubmitOnce } from "@/lib/use-submit-once";
import styles from "./SeatSelection.module.css";

// Vi starter med 2 voksne
const START_COUNTS = { adult: 2, child: 0, senior: 0 };

// Id'erne på de bedste ledige pladser midt i salen (se findBestSeats i lib/seat-rules.js)
// keepIds: de sæder, man allerede har valgt - dem beholder vi, hvis det kan lade sig gøre
function bestSeatIds(rows, quantity, keepIds) {
  return findBestSeats(rows, quantity, keepIds).map((seat) => seat.id);
}

// Advarslen i panelet: et sæde står alene, eller der mangler pladser. Ellers null
function warningText(loneSeats, missing) {
  if (loneSeats.length > 0) {
    // Fx "Række 4, sæde 5 står alene. Ryk jeres pladser, så den ikke står tom."
    const them = loneSeats.length === 1 ? "den ikke står tom" : "de ikke står tomme";
    return `${formatSeats(loneSeats)} står alene. Ryk jeres pladser, så ${them}.`;
  }
  if (missing > 0) {
    return `Vælg ${missing} ${missing === 1 ? "plads" : "pladser"} mere i salen.`;
  }
  return null;
}

// Sædevalget under "Din forestilling" på filmsiden: salen til venstre og panelet "Dine billetter" til højre.
// Man vælger antal billetter pr. type og sæderne samme sted. "Fortsæt" reserverer sæderne
// og går til "Dine oplysninger". Uret ("Dine pladser holdes i") starter først der.
// Er et sæde lige blevet taget af en anden, vises "Dine popkorn blev brændt".
//
//   showtime   - fra getShowtimes() (med taken_seat_ids og hall.name)
//   hallLayout - salens sæder fra getHallLayouts()
//   resume     - ens reservation, når man kommer tilbage fra "Dine oplysninger" eller "Betaling".
//                Så starter vi med de samme sæder og billetter
//   restart    - ens udløbne reservation, når man kommer fra "Tiden er udløbet".
//                Så starter vi med de samme billetter, men nye pladser
//   loggedIn   - om man er logget ind. Så springes "Dine oplysninger" over, og knappen hedder "Til betaling"
export default function SeatSelection({ showtime, hallLayout, resume, restart, loggedIn }) {
  const router = useRouter();

  // Ens egne reserverede sæder skal ikke vises som optaget - de er jo ens egne
  const ownSeatIds = resume?.seat_ids ?? [];
  const rows = hallLayout.rows.map((row) => ({
    ...row,
    seats: row.seats.map((seat) => ({
      ...seat,
      taken: showtime.taken_seat_ids.includes(seat.id) && !ownSeatIds.includes(seat.id),
    })),
  }));

  // Den reservation, vi tager billetterne fra (den aktive eller den udløbne)
  const previous = resume ?? restart;
  // Kommer man tilbage, men vi ved ikke hvilke billettyper man valgte, tæller vi dem alle som voksen
  const startCounts =
    previous?.tickets ?? (previous ? { ...START_COUNTS, adult: previous.seat_ids.length } : START_COUNTS);

  const [counts, setCounts] = useState(startCounts);
  // Aktiv reservation: de samme sæder. Ellers: de bedste ledige pladser midt i salen (kan ændres bagefter)
  const [selectedIds, setSelectedIds] = useState(() =>
    resume ? resume.seat_ids : bestSeatIds(rows, countTickets(startCounts, showtime.price_dkk).quantity),
  );
  const [state, formAction, pending] = useActionState(reserveSeats, null);
  // Stopper dobbeltklik
  const submitOnce = useSubmitOnce(pending);
  // Den fejl, man har lukket - så bliver overlayet lukket indtil næste fejl
  const [dismissed, setDismissed] = useState(null);

  const seatTaken = state?.error?.code === "SEAT_TAKEN" && dismissed !== state;
  const otherError = state?.error && state.error.code !== "SEAT_TAKEN" ? state.error : null;
  const selectedSeats = rows.flatMap((row) => row.seats).filter((seat) => selectedIds.includes(seat.id));

  const { quantity, totalDkk } = countTickets(counts, showtime.price_dkk);

  // Antal ledige pladser i salen – man kan ikke vælge flere billetter end det
  const freeSeats = rows.flatMap((row) => row.seats).filter((seat) => !seat.taken).length;

  // Sæder, som valget efterlader helt alene. Så kan man ikke gå videre (se lib/seat-rules.js)
  const loneSeats = findLoneSeats(rows, selectedIds, quantity);
  const warning = warningText(loneSeats, quantity - selectedIds.length);

  // Nyt antal: har man valgt for mange sæder, beholder vi kun de første.
  // Har man valgt for få, får man selv de nye sæder - helst ved siden af dem, man har
  function changeCounts(newCounts) {
    const newQuantity = countTickets(newCounts, showtime.price_dkk).quantity;
    setCounts(newCounts);
    setSelectedIds((ids) => {
      if (newQuantity <= ids.length) {
        return ids.slice(0, newQuantity);
      }
      const best = bestSeatIds(rows, newQuantity, ids);
      // Kan vi ikke finde nok, beholder vi bare dem, man har
      return best.length === newQuantity ? best : ids;
    });
  }

  // Klik på et valgt sæde fravælger det. Klik på et ledigt sæde:
  //   - mangler man pladser (fx fordi man lige har fravalgt én), kommer sædet bare med.
  //     Sådan kan man sidde hver for sig, hvis man vil
  //   - har man allerede alle pladserne, flytter hele gruppen derhen og sidder samlet.
  //     Kan gruppen ikke sidde samlet der, bytter sædet med det sæde, man valgte først
  // Står alle billetter på 0, får man automatisk 1 voksen-billet til sædet (kan ændres bagefter)
  function toggleSeat(seatId) {
    if (quantity === 0) {
      setCounts({ ...counts, adult: 1 });
      setSelectedIds([seatId]);
      return;
    }
    setSelectedIds((ids) => {
      if (ids.includes(seatId)) {
        return ids.filter((id) => id !== seatId);
      }
      if (ids.length < quantity) {
        return [...ids, seatId];
      }
      const together = findSeatsAround(rows, seatId, quantity).map((seat) => seat.id);
      return together.length === quantity ? together : [...ids.slice(1), seatId];
    });
  }

  function chooseOtherSeats() {
    setDismissed(state);
    setSelectedIds([]);
    // Hent salen igen, så sædet, der blev taget, vises som optaget
    router.refresh();
  }

  return (
    <form action={formAction} onSubmit={submitOnce} className={styles.box}>
      <input type="hidden" name="showtime_id" value={showtime.id} />
      {/* Kommer man tilbage, går uret videre i stedet for at starte forfra */}
      {resume && <input type="hidden" name="hold_until" value={resume.reserved_until} />}
      {/* Den reservation, man kom tilbage fra - så kan reserveSeats genbruge eller frigive den */}
      {resume && <input type="hidden" name="booking_id" value={resume.id} />}
      {selectedIds.map((id) => (
        <input key={id} type="hidden" name="seat_id" value={id} />
      ))}
      {/* Antal pr. billettype, fx ticket_adult = 2 - så "Din ordre" kan vise "2 × Voksen" */}
      {TICKET_TYPES.map((type) => (
        <input key={type.id} type="hidden" name={`ticket_${type.id}`} value={counts[type.id]} />
      ))}

      {/* Salen til venstre og "Dine billetter" til højre */}
      <SeatMap
        name={showtime.hall.name}
        freeSeats={freeSeats}
        rows={rows}
        selectedIds={selectedIds}
        loneIds={loneSeats.map((seat) => seat.id)}
        onToggle={toggleSeat}
      />
      <div className={styles.divider} aria-hidden="true" />
      <div className={styles.panel}>
        <SeatView
          seats={selectedSeats}
          rows={rows}
          quantity={quantity}
          totalDkk={totalDkk}
          tickets={
            <TicketCounter
              basePriceDkk={showtime.price_dkk}
              freeSeats={freeSeats}
              counts={counts}
              onChange={changeCounts}
            />
          }
          message={
            <>
              {/* role="status": skærmlæseren siger advarslen, når den ændrer sig */}
              <p className={styles.warning} role="status">
                {warning}
              </p>
              {otherError && (
                <p role="alert" className={styles.error}>
                  {otherError.message}
                </p>
              )}
            </>
          }
        >
          {/* Først når alle billetter har et sæde, og intet sæde står alene */}
          <Button type="submit" disabled={quantity === 0 || Boolean(warning) || pending}>
            {loggedIn ? "Til betaling" : "Fortsæt"}
          </Button>
        </SeatView>
      </div>

      <Overlay open={seatTaken} role="alert" title="Dine popkorn blev brændt">
        <p>{state?.error?.message}</p>
        <p>Du valgte: {formatSeats(selectedSeats)}</p>
        <Button onClick={chooseOtherSeats}>Vælg andre sæder</Button>
      </Overlay>
      {/* Viser "Indlæser", mens formularen sendes */}
      <FormLoader />
    </form>
  );
}
