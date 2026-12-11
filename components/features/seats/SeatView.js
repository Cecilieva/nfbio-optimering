import Seat from "@/components/ui/Seat";
import { formatPrice, formatSeatParts } from "@/lib/format";
import styles from "./SeatView.module.css";

// Hvor i salen sidder man? Regnes ud fra gennemsnittet af de valgte sæder.
//   depth - 0 = forreste række, 1 = bagerste
//   side  - 0 = midt for lærredet, -0.5 = helt ude til venstre, 0.5 = helt ude til højre
// Uden valgte sæder: midt i salen
function seatPosition(seats, rows) {
  if (seats.length === 0) {
    return { depth: 0.5, side: 0 };
  }

  const first = rows[0].number;
  const last = rows[rows.length - 1].number;
  const averageRow = seats.reduce((sum, seat) => sum + seat.row_number, 0) / seats.length;
  const depth = (averageRow - first) / (last - first || 1);

  const columns = Math.max(...rows.flatMap((row) => row.seats.map((seat) => seat.col)));
  const averageColumn = seats.reduce((sum, seat) => sum + seat.col, 0) / seats.length;
  const side = (averageColumn - (columns + 1) / 2) / columns;

  return { depth, side };
}

// Stolene under lærredet: de valgte sæder i den form, de sidder i salen (forreste række øverst).
// Giver hvor mange kolonner der skal være plads til, og hver stols kolonne og række (fra 1).
// Sæder, man ikke har valgt, og gange bliver til tomme felter
function chairLayout(seats) {
  if (seats.length === 0) {
    return { columns: 1, chairs: [] };
  }
  const firstColumn = Math.min(...seats.map((seat) => seat.col));
  const firstRow = Math.min(...seats.map((seat) => seat.row_number));
  return {
    columns: Math.max(...seats.map((seat) => seat.col)) - firstColumn + 1,
    chairs: seats.map((seat) => ({ id: seat.id, column: seat.col - firstColumn + 1, row: seat.row_number - firstRow + 1 })),
  };
}

// Panelet "Dine billetter" ved siden af salen: hvordan lærredet ser ud fra de valgte sæder,
// billettyperne, række og sæder, en evt. advarsel, antal billetter, prisen og knappen videre.
// Hver gang man vælger sæder, glider lærredet på plads og drejer sig til den vinkel,
// man ser det fra: skråt, hvis man sidder i siden, og større, jo tættere man sidder på.
//
//   seats    - de valgte sæder (fra getSeatMap)
//   rows     - hele salen (fra getSeatMap) - bruges til at regne ud, hvor i salen man sidder
//   quantity - hvor mange billetter man har valgt
//   totalDkk - den samlede pris
//   tickets  - billettyperne (TicketCounter) under udsigten
//   message  - en advarsel over prisen, fx "Vælg 1 plads mere i salen."
//   children - knappen nederst, fx "Fortsæt"
export default function SeatView({ seats, rows, quantity, totalDkk, tickets, message, children }) {
  const parts = formatSeatParts(seats);

  const layout = chairLayout(seats);

  // Skifter, når man vælger et andet sæde - så starter animationen forfra (se key nedenfor)
  const selectionKey = seats.map((seat) => seat.id).join("-");

  // Vinklen på lærredet. CSS'en bruger de to tal (se .screenBox):
  //   --view-turn  - -1 … 1. Sidder man til venstre, drejer lærredet, så man ser det fra venstre
  //   --view-depth -  0 … 1. Forrest er lærredet stort, bagerst er det lille
  const position = seatPosition(seats, rows);
  const viewStyle = {
    "--view-turn": Math.max(-1, Math.min(1, -position.side * 2)),
    "--view-depth": position.depth,
  };

  return (
    <aside className={styles.panel} aria-label="Dine billetter">
      <div className={styles.view} aria-hidden="true">
        <p className={styles.label}>LÆRRED</p>
        <div key={selectionKey} className={styles.screen}>
          <div className={styles.screenBox} style={viewStyle}>
            <img src="/icons/seats/screen-straight.svg" alt="" className={styles.screenImage} />
          </div>
        </div>
        {/* --chair-columns: hvor mange kolonner stolene fylder (se .chairs) */}
        <div className={styles.chairs} style={{ "--chair-columns": layout.columns }}>
          {layout.chairs.map((chair) => (
            <Seat
              key={chair.id}
              state="selected"
              className={styles.chair}
              style={{ gridColumn: chair.column, gridRow: chair.row }}
            />
          ))}
        </div>
      </div>

      {tickets}

      {/* Række og sæder. aria-live: skærmlæseren siger det, når man vælger et sæde */}
      <dl className={styles.boxes} aria-live="polite">
        <div className={styles.box}>
          <dt>Række</dt>
          <dd className={styles.value}>{parts.rows || "–"}</dd>
        </div>
        <div className={styles.box}>
          <dt>Sæder</dt>
          <dd className={styles.value}>{parts.seats || "–"}</dd>
        </div>
      </dl>

      {message}

      <div className={styles.summary}>
        <div className={styles.amount}>
          <span className={styles.tickets}>
            {quantity} {quantity === 1 ? "billet" : "billetter"}
          </span>
          <span className={styles.price}>{formatPrice(totalDkk)}</span>
        </div>
        {children}
      </div>
    </aside>
  );
}
