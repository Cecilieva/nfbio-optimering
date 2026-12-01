import { notFound, redirect } from "next/navigation";
import { getShowtime } from "@/lib/data/showtimes";

// Sædevalget ligger nu på filmsiden under "Din forestilling".
// Adressen findes stadig, fordi "Tilbage" og "Vælg pladser igen" i købsflowet fører hertil (?booking=…).
// Vi sender videre til filmsiden med forestillingen og reservationen, og #spilletider scroller ned til sædevalget.
export default async function SeatsPage({ params, searchParams }) {
  const { showtimeId } = await params;
  const { booking: bookingId } = await searchParams;
  const showtime = await getShowtime(Number(showtimeId));

  if (!showtime) {
    notFound();
  }

  const query = new URLSearchParams({ forestilling: String(showtime.id) });
  if (bookingId) {
    query.set("booking", bookingId);
  }

  redirect(`/film/${showtime.movie.slug}?${query}#spilletider`);
}
