<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Nordisk Film Biograf - projektregler

Next.js (App Router) + Supabase. Al tekst i UI'et er på dansk. Kodekommentarer er også på dansk, skrevet i et simpelt sprog. De forklarer kort, hvad koden gør, og går kun i dybden, hvor koden er svær at forstå.

## Regler

1. **Kør aldrig SQL mod databasen** - heller ikke migrationer eller "små rettelser". Skemaet står i `supabase/supabase_schema.sql` og er den eneste kilde til tabeller, views, RPC'er og RLS. Mangler der noget i databasen, så beskriv ændringen og lad brugeren køre den.
2. **Data hentes via `lib/data/`.** Sider (`app/**/page.js`) kalder funktionerne derfra. Komponenter kalder aldrig Supabase direkte - de får data som props.
3. **Ændringer går gennem server actions i `lib/actions/`.** De returnerer `{ error: { code, message } }` til `useActionState` eller redirecter til næste trin.
4. **Styling bruger kun tokens fra `app/tokens.css`.** Ingen hårdkodede farver, størrelser, skygger eller fonte i andre CSS-filer. Brug først et token, der svarer til en Figma-variabel (fx `--color-text`, `--font-size-small`, `--space-4`, `--radius-small`) - der er kun ét token pr. Figma-variabel, og navnet står i kommentaren. Mangler der en værdi, så tilføj et token. Nye farver lægges i farvepaletten øverst i tokens.css (`--palette-…`), og tokens henter dem derfra.
5. **Figma-skærme bygges ved at genbruge eksisterende komponenter.** Style og udvid komponenterne i `components/ui` og `components/features` frem for at lave nye. Lav kun en ny komponent, når ingen eksisterende passer, og læg den i den rigtige mappe.
6. **Rør ikke auth-opsætningen** (`lib/supabase/`, `proxy.js`, `lib/auth.js`), medmindre opgaven kræver det.

## Mappestruktur

```
app/
  tokens.css              Design tokens: farvepalet (--palette-…), Figma-variablerne (ét token pr. variabel), sitets egne tokens og Figma-tilstande (thriller, familie)
  globals.css             Base-styles, kun med tokens
  layout.js               Kun <html>/<body> og fonte
  fonts.js                Sitets fonte (bruges af layout.js og global-error.js)
  not-found.js            404 (viser selv Header + Footer)
  global-error.js         Fejlsiden, hvis selve layoutet fejler (uden header og footer). Hver route-gruppe har sin egen error.js
  (start)/               Route-gruppe: Vælg by. layout.js giver logo-header og ingen footer
  (start)/page.js         / - Vælg by, starten på flowet (vises altid først)
  (start)/by/page.js      /by - samme skærm, bruges til at skifte by (?next=)
  (site)/                 Route-gruppe: alle andre sider. layout.js giver fuld Header + Footer
  (site)/film/page.js     /film - Forside (filmoversigt for den valgte by)
  (site)/film/[slug]/     Filmside
  (site)/biografer/page.js       /biografer - Find din biograf (alle biografer pr. landsdel)
  (site)/biografer/[slug]/       Biografsiden (fx /biografer/aarhus-bio)
  (bestil)/               Route-gruppe: købsflowet. layout.js giver logo-header og ingen footer
  (bestil)/bestil/
    saeder/[showtimeId]/  Sender videre til sædevalget på filmsiden (bruges af "Tilbage" og "Vælg pladser igen")
    [bookingId]/login/    Log ind / gæst / opret profil
    [bookingId]/betaling/ Betaling (+ fejl/ til fejlsiden)
    [bookingId]/billet/   Billet
  (auth)/login/ signup/   Log ind og Opret profil (2 trin). layout.js giver fuld Header og ingen footer (som i Figma)
  (auth)/profile/         Profil: Mine oplysninger og Mine billetter
components/
  ui/                     Generiske byggeklodser: Button, Chip, TextField, Checkbox, Radio, Modal, Overlay, PopcornLoader, PopcornShower, LoadingDots, ParallaxFrame, Seat, DataDump
  features/               Domænekomponenter, delt op efter hvor på sitet de bruges:
    layout/               Rammen om siderne: Header, ScrollHeader, HeaderSearch, MainMenu, CityMenu, SidePanel, Footer, NewsletterForm, SmoothScroll
    loading/              Loaderen: LoadingState, FormLoader, LinkLoader
    messages/             404 og fejlsiden: MessagePage, ErrorState
    city-picker/          Vælg by: Spotlight
    movies/               Film, der bruges flere steder: MovieCard, Poster, PosterPlaceholder, MovieFilter, ComingSoonSection, ComingSoonCard, TrailerButton, Curtain, FollowButton, ShareButton
    homepage-animations/  Animationerne på /film: HeroScroll (GSAP ScrollTrigger), Starfield, IntroCountdown, FeaturedMovies, Finale
    movie-page/           Filmsiden: MovieHero, MovieTitle, MeltCanvas (+ melt-renderer.js), MovieInfoBar, MovieDetails, Flashlight, CaseLabel, BearRating, BouncingBall
    showtimes/            Spilletiderne på filmsiden: ShowtimeList, ShowtimeButton, StatusDot, SelectedShowtime, SaleClosed
    checkout/             Fælles for købsflowet + Dine oplysninger: StepHeader, BottomBar, Countdown, ReservationExpired, OrderSummary, CheckoutLogin, CheckoutSignupForm, AttachOwnerForm
    seats/                Sædevalget på filmsiden: SeatSelection, SeatMap, SeatView, TicketCounter
    payment/              Betaling: PaymentForm, PaymentFailed, PaymentLoader
    ticket/               Billetten: Ticket, TicketPrint
    auth/                 Log ind, Opret profil og Profil: AuthScreen, AuthStatus, SignUpForm, ProfileCard, ProfileTickets
    cinemas/              Biografsiderne: CinemaFinder, CinemaCard, CinemaHero, CinemaTabs, BeforeYouCome
lib/
  data/                   Læsning: cities, cinemas, movies, featured, intro-posters, showtimes, seats, bookings, tickets, profile
  actions/                Server actions: auth, city, booking, newsletter
  supabase/server.js      Supabase-klienten til serveren
  auth.js                 getCurrentUser()
  booking-cookie.js       Kopi af bookingen til gæster (se nedenfor)
  booking-owner.js        claimBooking: gør den, der er logget ind, til ejer af en reservation (bruges af actions)
  format.js               Dato, tid, pris, varighed og sæder (formatSeats) - dansk og i Europe/Copenhagen
  payment-errors.js       De simulerede betalingsfejl (fx KORT-402)
  ticket-types.js         Billettyperne (Voksen, Barn, Pensionist) og deres priser
  showtime-tags.js        Særforestillingerne (fx Babybio) og deres forklaringer, og teksten på tids-knapperne (fra showtimes.tags)
  safe-path.js            Validerer ?next=
  seat-rules.js           Sædevalget: et ledigt sæde må ikke efterlades alene (findLoneSeats) de bedste pladser midt i salen (findBestSeats) og at flytte gruppen hen til et klikket sæde (findSeatsAround)
  use-submit-once.js      useSubmitOnce: stopper dobbeltklik, så en formular i købsflowet ikke sendes to gange
  motion.js               Animationer til eller fra (data-motion på <html>, ud fra styresystemet) - se "Tilgængelighed" nedenfor
supabase/supabase_schema.sql
```

## Købsflowet

`/` (Vælg by) -> `/film` -> `/film/[slug]` (spilletid, billetter og sæder) -> `reserve_seats` (uden ejer) -> `/bestil/[bookingId]/login` -> `attach_booking_owner` -> `/bestil/[bookingId]/betaling` -> `complete_payment` -> `/bestil/[bookingId]/billet`

- Byen gemmes i cookien `nf_city` (`lib/actions/city.js`). `/` viser altid Vælg by - også når en by er valgt - og sender videre til `/film`.
- Er brugeren logget ind ved reservationen, sætter `reserve_seats` ejeren med det samme, og login-skærmen springes over. Logger man ind eller opretter en profil på login-skærmen (eller går tilbage og vælger de samme sæder efter at have logget ind), bliver man ejer med det samme (`claimBooking` i `lib/booking-owner.js`) og går direkte til betaling - der er intet "Du er logget ind"-mellemtrin.
- RLS lader kun indloggede ejere læse `bookings`. Derfor gemmer actions en kopi af bookingrækken + sæde-id'er i den httpOnly-cookie `nf_booking`, og `getBooking()` falder tilbage til den. Kopien er kun til visning - RPC'erne tjekker alt i databasen.
- Købet har 3 trin i trin-indikatoren (StepHeader): sædevalget på filmsiden er trin 1, "Dine oplysninger" er 2 af 3 og "Betaling" 3 af 3.
- Sædevalget ligger under "Din forestilling" på filmsiden (SeatSelection). Salen er lukket, indtil man klikker på en spilletid i skemaet (eller "Se salen"). "Fortsæt" reserverer sæderne (`reserveSeats`). Er man logget ind, hedder knappen "Til betaling", fordi "Dine oplysninger" springes over.
- Uret ("Dine pladser holdes i") er det samme på alle siderne. Det starter, når man trykker "Fortsæt" (databasens `reserved_until`). Kommer man tilbage og vælger igen, sendes tidspunktet med som `hold_until` i booking-cookien, så uret går videre. `getBooking()` bruger det i stedet for databasens `reserved_until`, når det er tidligere. Løber tiden ud, vises "Tiden er udløbet" (ReservationExpired), og "Vælg pladser igen" fører til sædevalget på filmsiden med de samme billetter (`/bestil/saeder/[showtimeId]?booking=…` sender videre til `/film/[slug]?forestilling=…&booking=…`).
- Indlæsning: brug altid den almindelige loader (LoadingState - popkorn + "Indlæser"). Der er ingen `loading.js` - den gamle side bliver stående, indtil den nye er klar, så man ikke ser en tom side. En formular, der sender en videre til en ny side, får `<FormLoader />` inde i `<form>` (ved betaling med `title`/`text`: "Reserverer pladser"). Undtagelse: by-knapperne på Vælg by har ingen loader, fordi nedtællingen på `/film` skal være det første, man ser. Alle links, der henter en ny side (fx Button med `href`, BackLink, MovieCard, menuen, headeren og footeren), har `<LinkLoader />` inde i linket, så loaderen også vises med det samme på et langsomt net. Loaderen kommer først frem efter 1 sekund (på et hurtigt net ser man den ikke), og når den er synlig, står den mindst 3 sekunder (LoadingHost i hver gruppes layout). Kun to steder vises den altid (`always`): på vej ind på en filmside (filmkortene i MovieCard og søgningen i headeren) og "Reserverer pladser" ved betaling. Små formularer, der bliver på siden (fx nyhedsbrevet), får ingen loader.
- Betalingen er simuleret (`completePayment`): MobilePay går altid igennem. Betalingskort (KORT-402) og gavekort (GAVEKORT-404) fejler altid og sender til fejlsiden (`betaling/fejl?metode=…`). Derfra prøver man igen eller går tilbage til betalingen, hvor fejlen vises i formularen (`?fejl=…`). Fejlkoderne står i `lib/payment-errors.js`.
- `/bestil/saeder/…` er kun en videresendelse til filmsiden. Den hedder sådan, fordi Next.js ikke tillader to forskellige dynamiske navne (`[showtimeId]` og `[bookingId]`) på samme niveau.

## Tilgængelighed

- **Animationer:** `<html>` har altid `data-motion="reduce"` (fra) eller `"full"` (til). Det sættes ud fra styresystemets "Reducer bevægelse" af et lille script i `<head>` (`lib/motion.js`), før siden tegnes. Brug aldrig `prefers-reduced-motion` direkte:
  - CSS: `:global(html[data-motion="reduce"]) .x { animation: none; }` (og `:global(html:not([data-motion="reduce"])) .x` for noget, der kun må ske med bevægelse). Små overgange (`transition`) slås fra for hele sitet i `globals.css`.
  - JavaScript: `prefersReducedMotion()` (og `subscribeReducedMotion` til `useSyncExternalStore`) fra `lib/motion.js`.
  - Alt, der bevæger sig, skal kunne slås fra og stå pænt stille. Intet må blinke mere end 3 gange i sekundet.
- **Tastatur:** Alt, man kan klikke på, skal kunne nås med Tab og have en synlig fokus-ring (`globals.css` giver en, hvis komponenten ikke selv har en). Hver side giver sin `<main>` `id="indhold"`, så "Spring til indhold" (`app/layout.js`) virker.
- **Skærmlæsere:** Fejl bruger `role="alert"`, beskeder `role="status"`. Billeder har `alt` (`alt=""`, hvis de kun er pynt). Ikon-knapper har `aria-label`.

## Sæder

Sæder har `row_number` og `seat_number` (begge tal), og `col` (kolonnen i salen - huller er gange). Der er ingen daybeds - alle sæder er almindelige sæder eller handicappladser. Vis altid valgte sæder med `formatSeats(seats)` fra `lib/format.js`, fx "Række 4, sæde 6–7" eller "Række 4, sæde 6, 9" - skriv aldrig teksten selv.

Man må ikke efterlade et ledigt sæde alene (optaget sæde, gang eller væg på begge sider), medmindre det er den eneste mulighed - fx 3 personer, der vil sidde samlet, og der er kun 4 ledige sæder ved siden af hinanden, eller når salen er næsten udsolgt. Reglen står i `lib/seat-rules.js` og tjekkes både i SeatSelection og i `reserveSeats`. På siden får sædet, der står alene, en gul kant (`--color-status-warning`, samme farve som "Få pladser"), og panelet viser en advarsel som tekst, fx "Række 4, sæde 5 står alene. Ryk jeres pladser, så den ikke står tom." eller "Vælg 1 plads mere i salen.". "Fortsæt" er slået fra, indtil antal sæder = antal billetter, og intet sæde står alene.

Når sædevalget åbner, eller man ændrer antal billetter, får man automatisk tildelt pladser så tæt på midten af salen som muligt (`findBestSeats` i samme fil). Er der ikke plads i én række, deles gruppen op i flere blokke - helst lige bag hinanden og uden et sæde alene. Man kan frit ændre pladserne: et klik på et ledigt sæde flytter hele gruppen derhen (`findSeatsAround`). Fravælger man først et sæde, kommer det næste klik kun med det ene sæde, så man kan sidde hver for sig. Står alle billetter på 0, giver et klik på et sæde 1 voksen-billet. Man kan højst købe 9 billetter (`MAX_TICKETS`). Under lærredet i panelet står de valgte sæder i den form, de sidder i salen.

## Pladsholdere

Hver side viser sine data enkelt og har en `DataDump` nederst. Når en skærm bygges fra Figma: style de eksisterende komponenter, og fjern `DataDump` fra siden.

## Figma-skærme -> routes -> komponenter

Udfyld node-id, når skærmen hentes med Figma MCP (`get_design_context`).

| Figma-skærm | Figma node-id | Route | Komponenter |
|---|---|---|---|
| Header | 258:5371 | alle sider | Header (`variant="full"` og `variant="logo"`), ScrollHeader (gemmer headeren ved scroll ned, viser den ved scroll op), MainMenu, CityMenu, HeaderSearch (Figma "Søgning" 3709:15325 - søge-ikonet folder et felt ud til venstre for sig selv og lukker det igen; søger i film fra `getSearchMovies` i `lib/data/movies.js` - film, der kører nu i den valgte by, og kommende - og i alle biografer fra `getSearchCinemas` i `lib/data/cinemas.js` (navn og by). Under hver titel står en lille kategori: "Film" eller fx "Biograf · Aarhus" (Figma "Søgeresultat" med "Vis kategori"). Højst 8 resultater, og biograferne får op til 3 af dem. Piletaster flytter markeringen, Enter åbner resultatet) |
| Menu | 1056:25687 | alle sider med fuld header | MainMenu (burgermenuen - "Biografer" fører til `/biografer`, ligesom i footeren), SidePanel (panelet fra siden med "Luk" øverst - intet logo; deles med Byskift), Button |
| Byskift | 2588:40783 | alle sider med fuld header | CityMenu (lokations-ikonet i headeren - panelet kommer fra højre, vælger by med `selectCity` og sender til `/film`), SidePanel |
| Footer | 1084:25941 | alle sider med footer | Footer (12-kolonne griddet: indholdet i kolonne 2-11 med `--layout-page-margin`; logo, Biograf og Hjælp 2 kolonner hver, nyhedsbrevet 4; Egmont-logoet fra nfbio.dk står lodret i midten og linker til egmont.com), NewsletterForm |
| Vælg by | 2141:155168 (By-knap: 3686:15251) | `/` og `/by` | Header (`variant="logo"`), Spotlight, Button (`variant="tile"` - Figma "By-knap" med Default og Hover, hvor kanten bliver accent/Primær). Ingen by er markeret på forhånd |
| Forside - intro (motion) | 1869:14851 (nedtælling: 1869:15878) | `/film` | HeroScroll (scroll-styret med GSAP - 8 tilfældige plakater fra `lib/data/intro-posters.js`, valgt i FeaturedMovies), Starfield, IntroCountdown - alle i `features/homepage-animations/`. Den sidste plakat folder sig ud til kort 1 i FeaturedMovies. Nedtællingen kører én gang pr. indlæsning af siden – ikke når man kommer tilbage via et link |
| Forside - "Kommer snart"-kort | 11:34 | `/film` | FeaturedMovies (i `features/homepage-animations/` - kortene under hinanden, scroll-effekter og prikker), ComingSoonCard, ParallaxFrame, SmoothScroll (Lenis, i `(site)/layout.js`), FollowButton, TrailerButton, Button (`variant="outline"`). Filmene (de 3 med nærmeste premiere fra i morgen, med `hero_url`) vælges i `lib/data/featured.js` |
| Forside - "Kommende film" (udfold) | 2521:34621 (i "Forside - samlet" 1856:79051) | `/film` | ComingSoonSection (under filmene, der kører nu - 10 plakater og "Se alle kommende film"), MovieCard (`variant="coming-soon"`), Chip (Option button), Button (`variant="secondary"`). Billetsalget åbner 7 dage før premieren (`lib/data/ticket-sale.js`) |
| Forside - "Filtrering" | Komponent "Filtering" 4159:39300 (varianter "Aktivt felt=Ingen/Biograf/Dato/Genre/Ekstra/Film"), "Filterfelt" 2087:9999, "Dropdown valg" 535:2814, "Dropdown – Film" 4168:17861 (med "Søgeresultat" 3759:15581). Prototypen styres af variablerne i samlingen "Filtrering" | `/film` | MovieFilter, FilterField (feltet "Film" har `searchable` - søgefelt øverst i dropdownen og plakat + titel som i "Dropdown – Film"; det filtrerer listen og navigerer ikke. Listen viser kun film, der passer til de andre filtre. "Ekstra filtrering": sprog fra `movies.language` og forestillingens kendetegn fra `showtimes.tags`, fx Babybio - kun punkter med forestillinger i byen vises), Chip (`variant="subtle"` - Figma "Formater"), MovieCard |
| Forside - "Program" (filmene under filtreringen) | 2867:21344 (kortet "card i feed" 214:3673) | `/film` | MovieFilter, MovieCard (`variant="feed"`), Button (`variant="secondary"`) - "Se flere film" |
| Forside - Finale (motion) | 1883:12291 | `/film` | Finale (i `features/homepage-animations/` - scroll-styret med GSAP: sektionen pinnes, og sloganet lyses op bogstav for bogstav), Starfield |
| Forside | | `/film` | Header, MovieCard, Poster (plakaten - viser PosterPlaceholder, hvis billedet mangler eller ikke kan hentes), PosterPlaceholder, Footer |
| Filmside | Projektor - standard: 3063:14519, Titel - standard: 3063:14531, Titel - smelter: 1797:9068 / 1797:9099, Nedtælling: 594:3212, REC: 570:3180, Lommelygte: 570:3160 (topbar: 1842:64049) | `/film/[slug]` | MovieHero, Flashlight (væk med "Reducer bevægelse" - så vises hele billedet), MovieTitle (`variant="clayface"` og `variant="katten"` - unikke kampagne-animationer, kun til de to film; valgt i `getTitleVariant` i `lib/data/movies.js`. Clayface smelter med en WebGL-shader – helt ved hover og som en puls 4 gange (hvert 8. sek., hvert 12. på små skærme, kun når titlen kan ses) – derefter står den stille: MeltCanvas lægger et canvas over titlen og henter først `melt-renderer.js` (OGL + shaderen) med `import()`, så det kun indlæses på Clayface. HTML-titlen bliver stående til skærmlæsere; uden WebGL, med "Reducer bevægelse" eller høj kontrast vises den almindelige titel), Countdown (`variant="premiere"`), CaseLabel, MovieInfoBar (TrailerButton, FollowButton, Button), Modal, BouncingBall (Figma "Lup Katten" 1816:10337 – kun Katten med Hatten: en badebold i rød og gul (titlens gule) i billedlaget, man skubber væk med musen, og som ruller; den hopper tilbage fra heroens kanter og er helt væk med "Reducer bevægelse") |
| Filmside - "Filmdetaljer" (plakat, handling, fakta) | 2250:15224 (Anmeldelse: 2249:15255) | `/film/[slug]` | MovieDetails, TrailerButton, ShareButton, BearRating, PosterPlaceholder |
| Filmside - "Spilletider" | 627:3145 (Din forestilling: 2010:26575, Biograf-vælger: 1813:9324) | `/film/[slug]` | ShowtimeList, ShowtimeButton, StatusDot, SelectedShowtime (alle i `features/showtimes/`), Chip (format), FilterField (`variant="box"` - biograf), Button (`variant="more"` - "Se salen"/"Skjul salen"). Banneret "Din forestilling" står i sin egen boks, 24px under skemaet. Ledige pladser regnes ud i `getShowtimes`. Kommende film: første dag hedder "Premiere". Fangalla og Fan forpremiere ligger kun i filmens første dage (testdata). På tids-knappen står sal, format, sprog og evt. særforestilling og "Uden undertekster" som tekst i linjen (som på nfbio.dk), fx "Bio 7 · 2D · Eng. tale · Babybio". Danske undertekster står kun i "Din forestilling". Figma: teksten står i "Info" på "Forestilling". Særforestillingen forklares i "Din forestilling" ("Vis forklaring"). Teksterne står i `lib/showtime-tags.js` |
| Filmside - "Billetsalg lukket" | 4034:18166 (Følg-knappen "Ikke logget ind – besked": 4061:17927) | `/film/[slug]` | ShowtimeList (overskrift og biograf-vælger), SaleClosed (kortet i stedet for skemaet, når billetsalget ikke er åbnet), Poster, FollowButton (`label="Følg"`, `toastEnd`). Er man ikke logget ind, viser FollowButton beskeden "Du skal være logget ind for at kunne følge filmen." - man bliver på siden |
| Filmside - sædevalg ("Din forestilling – vælg pladser") | 571:34654 (Advarsel: 541:20076) i filen MtL0GljtzL74QA7v0RISKP | `/film/[slug]` | SeatSelection (i `features/seats/` - vises fra SelectedShowtime 8px under banneret: én boks med salen til venstre, en lodret skillelinje og panelet "Dine billetter" (342px) til højre), SeatMap (salen med navn, ledige pladser og rækkenumre i begge sider - sæderne tegnes med Seat, `components/ui` - Figma "Sæde" 214:3678, farverne er tokens, så de skifter i familie-mode), SeatView (lærredet set fra sædet, billettyperne, Række/Sæder, advarslen, pris og "Fortsæt"), TicketCounter (Voksen/Barn/Pensionist - højst `MAX_TICKETS` eller antallet af ledige pladser; så står der fx "Der er kun 5 ledige pladser"), Button. Billettyper og priser i `lib/ticket-types.js`. Layoutet hentes med `getHallLayouts` i `lib/data/seats.js` og de optagne sæder med `getShowtimes`; sædernes placering står i `seats.col`, og salene bygges med `seed_hall_seats` i skemaet |
| Trailer-modal | 596:3073 (Fortæppe: 636:3749) | `/film/[slug]` og `/film` | TrailerButton, Modal, Curtain (fortæppet, der åbner over videoen), Button (`variant="secondary"` - "Luk" med kryds) |
| Overlay: Dine popkorn blev brændt | | `/film/[slug]` | Overlay, Button (i SeatSelection) |
| Tiden er udløbet | 1625:55285 (Popcorn – loader: 1335:26656, "Tom popkorn 1-2" + "Trin11-12") | `/bestil/[bookingId]/login` og `/betaling` | ReservationExpired (bygger på Overlay - dækker hele skærmen med det svingende popkorn-bæger - vises af siden, eller af Countdown med `expiredHref`, når uret rammer 00:00), Button |
| Loading (+ "Reserverer pladser" ved betaling) | 214:4509 (Popcorn – loader: 1335:26656, Trin 1-4; Prikker – loader: 1352:26878) | alle sider (se "Indlæsning" under Købsflowet) | LoadingState (siger "jeg henter noget"), LoadingHost (tegner loaderen - i hver route-gruppes layout), FormLoader, LinkLoader, Overlay, PopcornLoader, LoadingDots. Loaderen har altid de samme farver, også i thriller og familie (`--color-loader-…`). Bæger + bunke er én svg (`public/popcorn/popkorn.svg`), popkornene, der hopper, er `pop-1…3.svg` |
| Log ind / gæst / opret profil ("Dine oplysninger") | 214:5116 (Gæstebestilling: 1519:35087, Opret profil: 1894:29458, Ordreoversigt: 214:3695) | `/bestil/[bookingId]/login` | StepHeader, OrderSummary ("Din ordre"), CheckoutLogin (log ind; `?gaest=1` giver "Gæstebestilling", `?opret=1` giver "Opret en BioPlus-profil" med CheckoutSignupForm, Chip og Checkbox), AttachOwnerForm, TextField, Button, BottomBar + Countdown. Billettyperne (fx "2 × Voksen") gemmes kun i booking-cookien (`tickets`) |
| Betaling | | `/bestil/[bookingId]/betaling` | StepHeader, OrderSummary ("Din ordre" til venstre), PaymentForm ("Vælg betalingsmetode" til højre - Radio som bokse med titel og tekst, Checkbox til handelsbetingelserne, Button, PaymentLoader - "Reserverer pladser"), BottomBar + Countdown. Samme opbygning som "Dine oplysninger" |
| Betalingsfejl (inline) | 1364:27183 | `/bestil/[bookingId]/betaling?fejl=card` | PaymentForm (`initialError`), Radio (`error` - metoden, der fejlede, får rød kant, fejl-ikon og fejlbeskeden under). Vises, når man kommer fra fejlsiden med "Vælg anden betaling". Resten af siden er uændret |
| Betalingsfejl (side) | Fejlside (Popcorn – loader: 1335:26656, "Brændt 1-4") | `/bestil/[bookingId]/betaling/fejl?metode=card` | PaymentFailed (bygger på Overlay - de brændte popkorn med røg: PopcornLoader `burnt`), PaymentLoader ("Reserverer pladser" - deles med PaymentForm), Button. "Prøv igen" betaler igen med samme metode ("Reserverer pladser" og så fejlsiden igen), "Vælg anden betaling" fører til betalingen med inline-fejlen |
| Billet - printes ("Din billet klargøres til udprintning") | 214:5203 | `/bestil/[bookingId]/billet` | TicketPrint (billetten printes ud af sprækken i fire ryk - `--duration-ticket-print`), StepHeader (`centered`), LoadingDots, PopcornShower (popkornene i stedet for konfetti - `pop-1…3.svg`: skydes op nedefra i buer, popper og falder til jorden, hvor de hopper, triller og stables oven på hinanden (de skubber til hinanden som cirkler). Musen hen over et popkorn får det til at poppe op igen, og et klik/tryk blæser dem væk. Med "Reducer bevægelse" ligger de stille på gulvet) |
| Billet - færdig ("Din billet er printet") | 214:4766 (Billet: 2964:14829, Popkorn: 668:4961) | `/bestil/[bookingId]/billet` | TicketPrint, Ticket (papiret med splinterne `public/billet/moenster.svg` og stubben med isbjørnen `icons/bear.svg` - bruger Figmas variabler), Button ("Tilbage til forsiden"). Underteksten laves med `formatShowtimeLine` i `lib/format.js` |
| Find din biograf | 1480:27857 | `/biografer` | Spotlight (lyskeglen fra Vælg by), CinemaFinder ("Søg efter by eller biograf", "Brug min placering" - finder den nærmeste by ud fra `cities.latitude/longitude` - og by-knapperne med Chip; biograferne grupperet efter `cities.region` i rækkefølgen fra `REGIONS` i `lib/data/cinemas.js`), CinemaCard (Figma "Biografkort" - højst 5 pr. række, færre på smallere skærme, 2 på mobil. Billedet er `cinemas.image_url`, et af publikumsbillederne i `public/biografer/`), TextField. Data fra `getAllCinemas` |
| Biografside ("Detaljeside til by") | 1647:28524 (By-header: 1951:29733, Før du kommer: 1661:28782, Info-række: 1657:28754) | `/biografer/[slug]` | CinemaHero ("By-header"), CinemaTabs (fanerne Program, Events & nyheder og Om filmformater er kun pynt - de linker ikke til noget og har intet indhold), BeforeYouCome (kort fra Google Maps, adresse, "Find vej", "Kontakt os" og rækkerne Åbningstider, Parkering og Tog og bus fra `cinemas.opening_hours/parking/transport` - en tom række vises ikke). Data fra `getCinemaBySlug` |
| 404 side | 1580:35416 | alle ukendte adresser (`app/not-found.js`) | Header, MessagePage (illustrationen til venstre, tekst og knapper til højre - deles med fejlsiden), Button, Footer |
| 500 side (fejlside) | 3745:16005 | `error.js` i hver route-gruppe + `app/global-error.js` | ErrorState (samme MessagePage som 404 med "Noget gik galt hos os.", "Prøv igen" (`retry`) og "Gå til support"), Button. Fontene ligger i `app/fonts.js`, så `global-error.js` (der laver sit eget `<html>`) også får dem |
| Log ind | 761:18178 | `/login` | TextField, Checkbox, Button |
| Opret profil | | `/signup` | - (bruger globale `.form`-styles) |
| Profil | 3885:15442 | `/profile` | AuthScreen (samme skærm som Log ind), ProfileCard + ProfileRow ("Mine oplysninger"), ProfileTickets ("Mine billetter" - Ticket fra billet-siden, data fra `getMyTickets` i `lib/data/tickets.js`), Button |
