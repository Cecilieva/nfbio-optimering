"use client";

import { MAX_TICKETS, TICKET_TYPES, countTickets, ticketPrice } from "@/lib/ticket-types";
import { formatPrice } from "@/lib/format";
import styles from "./TicketCounter.module.css";

// Billettyperne i panelet "Dine billetter": Voksen, Barn og Pensionist med plus og minus.
//
//   basePriceDkk - prisen for en voksenbillet (showtime.price_dkk)
//   counts       - antal pr. type, fx { adult: 2, child: 0, senior: 0 }. Forælderen gemmer dem.
//   onChange     - kaldes med de nye antal, når man trykker plus eller minus
//   freeSeats    - antal ledige pladser i salen. Man kan ikke vælge flere billetter end det (og højst MAX_TICKETS)
export default function TicketCounter({ basePriceDkk, counts, onChange, freeSeats = MAX_TICKETS }) {
  const { quantity: total } = countTickets(counts, basePriceDkk);

  // Det højeste antal billetter: MAX_TICKETS – eller færre, hvis der ikke er flere ledige pladser
  const maxTickets = Math.min(MAX_TICKETS, freeSeats);

  // Er der færre ledige pladser end MAX_TICKETS, siger vi det under typerne,
  // så man forstår, hvorfor plus-knappen stopper
  let hint = null;
  if (freeSeats === 0) {
    hint = "Forestillingen er udsolgt";
  } else if (freeSeats < MAX_TICKETS) {
    hint = freeSeats === 1 ? "Der er kun 1 ledig plads" : `Der er kun ${freeSeats} ledige pladser`;
  }

  // Lægger "amount" (1 eller -1) til antallet af én type
  function change(typeId, amount) {
    onChange({ ...counts, [typeId]: counts[typeId] + amount });
  }

  return (
    <div>
      <ul className={styles.types}>
        {TICKET_TYPES.map((type) => {
          const count = counts[type.id];

          return (
            <li key={type.id} className={styles.type}>
              <div className={styles.typeText}>
                <span>{type.label}</span>
                <span className={styles.small}>{formatPrice(ticketPrice(type, basePriceDkk))}</span>
              </div>

              {/* Minus, antal og plus */}
              <div className={styles.stepper}>
                <button
                  type="button"
                  className={styles.stepperButton}
                  onClick={() => change(type.id, -1)}
                  disabled={count === 0}
                  aria-label={`Færre ${type.label.toLowerCase()}billetter`}
                >
                  −
                </button>
                {/* aria-live: skærmlæseren siger det nye tal, når det ændrer sig */}
                <span className={styles.count} aria-live="polite">
                  {count}
                </span>
                <button
                  type="button"
                  className={styles.stepperButton}
                  onClick={() => change(type.id, 1)}
                  disabled={total >= maxTickets}
                  aria-label={`Flere ${type.label.toLowerCase()}billetter`}
                >
                  +
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {/* role="status": skærmlæsere hører det, hvis der kun er få pladser */}
      {hint && (
        <p className={styles.small} role="status">
          {hint}
        </p>
      )}
    </div>
  );
}
