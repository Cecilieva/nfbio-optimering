import { notFound, redirect } from "next/navigation";
import BottomBar from "@/components/features/checkout/BottomBar";
import Countdown from "@/components/features/checkout/Countdown";
import OrderSummary from "@/components/features/checkout/OrderSummary";
import PaymentForm from "@/components/features/payment/PaymentForm";
import ReservationExpired from "@/components/features/checkout/ReservationExpired";
import StepHeader from "@/components/features/checkout/StepHeader";
import Seat from "@/components/ui/Seat";
import { getBooking, hasOwner, isReservationActive } from "@/lib/data/bookings";
import { getSeatsByIds } from "@/lib/data/seats";
import { getShowtime } from "@/lib/data/showtimes";
import { formatSeats } from "@/lib/format";
import { getPaymentError } from "@/lib/payment-errors";
import styles from "./page.module.css";

export const metadata = {
  title: "Betaling",
};

// Trin 3 i købet: betaling. "Din ordre" til venstre, betalingsmetoderne til højre
export default async function PaymentPage({ params, searchParams }) {
  // bookingId er id'et i adressen, fx /bestil/abc123/betaling
  const { bookingId } = await params;
  // ?fejl=card: man kommer fra fejlsiden, og kortet fejlede
  const { fejl } = await searchParams;
  const booking = await getBooking(bookingId);

  // Findes reservationen ikke, viser vi 404-siden

  if (!booking) {
    notFound();
  }

  // Er der allerede betalt, går vi direkte til billetten
  if (booking.status === "paid") {
    redirect(`/bestil/${bookingId}/billet`);
  }

  // Har reservationen ingen ejer endnu, skal man først logge ind eller vælge gæst
  if (!hasOwner(booking)) {
    redirect(`/bestil/${bookingId}/login`);
  }

  // Hent forestillingen og sæderne på samme tid
  const [showtime, seats] = await Promise.all([
    getShowtime(booking.showtime_id),
    getSeatsByIds(booking.seat_ids),
  ]);

  // "Vælg pladser igen" på "Tiden er udløbet" fører til sædevalget på filmsiden med de samme billetter.
  // ?booking=… fortæller sædevalget, hvilken reservation man kommer fra
  const restartHref = `/bestil/saeder/${booking.showtime_id}?booking=${bookingId}`;

  // Sæderne holdes kun i en kort tid. Var tiden allerede gået, vises "Tiden er udløbet" i stedet for siden
  if (!isReservationActive(booking)) {
    return (
      <main id="indhold">
        <ReservationExpired href={restartHref} />
      </main>
    );
  }

  return (
    <main id="indhold" className={styles.page}>
      <StepHeader step={3} title="Betaling" backHref={restartHref} />

      <div className={styles.columns}>
        <OrderSummary
          showtime={showtime}
          seats={seats}
          tickets={booking.tickets}
          totalDkk={booking.total_dkk}
        />
        <PaymentForm
          bookingId={bookingId}
          seatsLabel={formatSeats(seats)}
          initialError={getPaymentError(fejl)}
        />
      </div>

      <BottomBar
        summary={
          <>
            <Seat state="selected" />
            {formatSeats(seats)}
          </>
        }
      >
        {/* Rammer uret 00:00, lægges "Tiden er udløbet" over siden */}
        <Countdown until={booking.reserved_until} expiredHref={restartHref} />
      </BottomBar>
    </main>
  );
}
