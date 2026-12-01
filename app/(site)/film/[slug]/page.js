import { notFound, redirect } from "next/navigation";
import MovieDetails from "@/components/features/movie-page/MovieDetails";
import MovieHero from "@/components/features/movie-page/MovieHero";
import ShowtimeList from "@/components/features/showtimes/ShowtimeList";
import { getCurrentUser } from "@/lib/auth";
import { getBooking, isReservationActive } from "@/lib/data/bookings";
import { getSelectedCity } from "@/lib/data/cities";
import { getMovieBySlug } from "@/lib/data/movies";
import { getHallLayouts } from "@/lib/data/seats";
import { getShowtimes } from "@/lib/data/showtimes";
import styles from "./page.module.css";

// Teksten i browserens fane
export async function generateMetadata({ params }) {
  const { slug } = await params;
  const movie = await getMovieBySlug(slug);

  return {
    title: movie ? movie.title : "Filmen blev ikke fundet",
  };
}

// Filmsiden (Figma "Filmside"). Her vælger man også forestilling, billetter og sæder (under spilletiderne).
//
// ?forestilling=…&booking=… kommer man med fra købsflowet ("Tilbage" og "Vælg pladser igen").
// Så er forestillingen valgt, og sædevalget starter med ens reservation.
export default async function MoviePage({ params, searchParams }) {
  const { slug } = await params;
  const { forestilling, booking: bookingId } = await searchParams;
  const movie = await getMovieBySlug(slug);

  if (!movie) {
    notFound();
  }

  const city = await getSelectedCity();

  // ?next= sender brugeren tilbage til filmen bagefter
  if (!city) {
    redirect(`/by?next=/film/${slug}`);
  }

  const [showtimes, user, booking] = await Promise.all([
    getShowtimes(movie.id, city.id),
    getCurrentUser(),
    bookingId ? getBooking(bookingId) : null,
  ]);

  // Tiden er ikke løbet ud: man fortsætter med de samme sæder og det samme ur
  const resume = booking && isReservationActive(booking) ? booking : null;
  // Tiden er løbet ud ("Tiden er udløbet"): samme billetter, men nye pladser
  const restart = booking && !resume ? booking : null;

  // Salene til sædevalget under "Din forestilling"
  const halls = await getHallLayouts(showtimes.map((showtime) => showtime.hall_id));

  return (
    // data-theme: "thriller", "familie" eller ingenting (farverne står nederst i tokens.css)
    // data-hero-under-header: headeren ligger gennemsigtig oven på heroen
    <main id="indhold" className={styles.page} data-theme={movie.theme ?? undefined} data-hero-under-header>
      <MovieHero movie={movie} loggedIn={Boolean(user)} />

      <MovieDetails movie={movie} />

      <div className={styles.content}>
        <ShowtimeList
          movie={movie}
          showtimes={showtimes}
          halls={halls}
          loggedIn={Boolean(user)}
          startShowtimeId={Number(forestilling) || null}
          resume={resume}
          restart={restart}
        />
      </div>
    </main>
  );
}
