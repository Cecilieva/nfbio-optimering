// Reglen på sædevalget: man må ikke efterlade et ledigt sæde helt alene
// (med et optaget sæde, en gang eller væggen på begge sider) - så kan ingen andre bruge det.
// Undtagelser, når det er den eneste mulighed:
//   - Man sidder samlet, og der er ingen plads i det samme stykke sæder, hvor man kan sidde uden.
//     Fx 3 personer i en blok på 4 sæder mellem to gange (som i Bio 5) - der bliver altid ét tilbage.
//     Vi ser kun på stykket, man sidder i, så man ikke bliver tvunget over i et hjørne af salen.
//     Sædet, der bliver tilbage, skal stå ude ved gangen eller væggen - ikke som et hul
//     mellem en selv og andre gæster. Fx: [ledig][dig][optaget] er i orden, [dig][ledig][optaget] er ikke.
//     Et hul op ad andre gæster er kun i orden, når der ikke er et bedre sted i hele salen.
//   - Det kan slet ikke undgås (fx når salen er næsten udsolgt).
//
// Bruges både på siden (SeatSelection) og i server action'en (reserveSeats), så reglen kun står ét sted.
// rows kommer fra getSeatMap(): [{ number, seats: [{ id, col, type, taken }] }]

// Finder "stykker" af ledige sæder, der sidder lige op ad hinanden i samme række.
// Et stykke stopper ved et sæde, der ikke er ledigt, og ved en gang.
// isFree(seat) afgør, om et sæde tæller som ledigt.
// Giver fx [[sæde 1, sæde 2, sæde 3], [sæde 6]]
function freeRuns(rows, isFree) {
  const runs = [];

  for (const row of rows) {
    const seats = [...row.seats].sort((a, b) => a.col - b.col);
    let run = [];
    let lastColumn = -Infinity; // den sidste kolonne, vi har set i rækken

    for (const seat of seats) {
      const free = isFree(seat);
      const nextToLast = seat.col === lastColumn + 1;

      // Ikke ledigt, eller der er en gang imellem -> stykket slutter her
      if (!free || !nextToLast) {
        if (run.length > 0) runs.push(run);
        run = [];
      }
      if (free) run.push(seat);

      lastColumn = seat.col;
    }

    if (run.length > 0) runs.push(run);
  }

  return runs;
}

// Kan man overhovedet vælge "quantity" sæder uden at efterlade et sæde alene?
// I et stykke med L ledige sæder kan man tage 0 … L sæder - bare ikke L - 1,
// for så bliver der præcis ét sæde tilbage. (Tager man fra kanten, er resten samlet.)
// Vi lægger stykkerne sammen og ser, om vi kan ramme præcis "quantity".
function canAvoidLoneSeats(rows, quantity) {
  const runs = freeRuns(rows, (seat) => !seat.taken);

  // Hvilke antal sæder kan vi nå op på? Vi starter med 0
  let reachable = new Set([0]);

  for (const { length } of runs) {
    const next = new Set(reachable);
    for (const sum of reachable) {
      for (let take = 1; take <= length; take++) {
        // Efterlader ét sæde alene - spring over (et stykke på 1 sæde var alene i forvejen)
        if (length >= 2 && take === length - 1) continue;
        if (sum + take <= quantity) next.add(sum + take);
      }
    }
    reachable = next;
  }

  return reachable.has(quantity);
}

// Sidder de valgte sæder samlet? (samme række og ingen huller imellem)
function isTogether(rows, selectedIds) {
  const seats = rows.flatMap((row) => row.seats).filter((seat) => selectedIds.includes(seat.id));
  const columns = seats.map((seat) => seat.col);
  const sameRow = seats.every((seat) => seat.row_number === seats[0].row_number);
  return sameRow && Math.max(...columns) - Math.min(...columns) === seats.length - 1;
}

// Står der et optaget sæde lige op ad sædet (i kolonnen "col")? Ellers er det en gang eller væggen
function takenAt(rows, rowNumber, col) {
  const row = rows.find((r) => r.number === rowNumber);
  return Boolean(row?.seats.some((seat) => seat.col === col && seat.taken));
}

// Hvor slemt er det at sidde fra plads nr. "start" i et stykke ledige sæder?
// Giver [antal sæder alene, heraf alene op ad fremmede].
// Et sæde alene ude ved gangen eller væggen er bedre end et hul mellem en selv og andre gæster.
function placementScore(rows, run, start, quantity) {
  const first = run[0];
  const last = run[run.length - 1];
  const leftLone = start === 1; // ét ledigt til venstre
  const rightLone = run.length - start - quantity === 1; // ét ledigt til højre

  const lone = Number(leftLone) + Number(rightLone);
  const nextToOthers =
    Number(leftLone && takenAt(rows, first.row_number, first.col - 1)) +
    Number(rightLone && takenAt(rows, last.row_number, last.col + 1));
  return [lone, nextToOthers];
}

// Er placeringen bedre end den anden? Først tæller antallet af sæder alene, så om de står op ad fremmede
function isBetter([lone, nextToOthers], [otherLone, otherNext]) {
  return lone < otherLone || (lone === otherLone && nextToOthers < otherNext);
}

// Findes der et bedre sted at sidde samlet end "score" - i ét stykke sæder eller i hele salen (runs)?
function hasBetterPlacement(rows, runs, score, quantity) {
  return runs.some((run) => {
    for (let start = 0; start + quantity <= run.length; start++) {
      if (isBetter(placementScore(rows, run, start, quantity), score)) return true;
    }
    return false;
  });
}

// Vælger "quantity" sæder til en, så tæt på midten af salen som muligt.
// Bruges, når sædevalget åbner på filmsiden - man kan selv ændre dem bagefter.
//   1. Helst sæder ved siden af hinanden i samme række, som ikke efterlader et sæde alene
//   2. Derefter sæder ved siden af hinanden, selvom de efterlader et sæde alene
//   3. Er der ingen, tager vi bare de ledige sæder, der er tættest på midten
// Handicappladser vælges ikke af sig selv.
// keepIds: sæder, man allerede har valgt. Kan de være med i en blok, vælger vi den,
// så man bliver siddende og bare får sæder ved siden af (fx når man går fra 2 til 3 billetter).
export function findBestSeats(rows, quantity, keepIds = []) {
  if (quantity === 0 || rows.length === 0) {
    return [];
  }

  // Midten af salen: den midterste række og den midterste kolonne
  const centerRow = (rows[0].number + rows[rows.length - 1].number) / 2;
  const columns = Math.max(...rows.flatMap((row) => row.seats.map((seat) => seat.col)));
  const centerColumn = (columns + 1) / 2;

  // Hvor langt er sæderne fra midten? (gennemsnittet af deres række og kolonne)
  function distanceToCenter(seats) {
    const row = seats.reduce((sum, seat) => sum + seat.row_number, 0) / seats.length;
    const column = seats.reduce((sum, seat) => sum + seat.col, 0) / seats.length;
    return Math.hypot(row - centerRow, column - centerColumn);
  }

  const isFreeStandard = (seat) => !seat.taken && seat.type === "standard";

  // Alle mulige blokke af "quantity" ledige sæder ved siden af hinanden
  const blocks = [];
  for (const run of freeRuns(rows, isFreeStandard)) {
    for (let start = 0; start + quantity <= run.length; start++) {
      const block = run.slice(start, start + quantity);
      const leavesLoneSeat = findLoneSeats(rows, block.map((seat) => seat.id), quantity).length > 0;
      blocks.push({ block, leavesLoneSeat, distance: distanceToCenter(block) });
    }
  }

  // Blokke, hvor de sæder, man allerede har valgt, er med
  const keeping = blocks.filter(({ block }) => keepIds.every((id) => block.some((seat) => seat.id === id)));
  const candidates = keepIds.length > 0 && keeping.some((b) => !b.leavesLoneSeat) ? keeping : blocks;

  if (candidates.length > 0) {
    // Blokke uden et sæde alene først, og derefter den tætteste på midten
    candidates.sort((a, b) => a.leavesLoneSeat - b.leavesLoneSeat || a.distance - b.distance);
    return candidates[0].block;
  }

  // Ingen blok passer - tag de ledige sæder, der er tættest på midten, hver for sig
  return rows
    .flatMap((row) => row.seats)
    .filter(isFreeStandard)
    .sort((a, b) => distanceToCenter([a]) - distanceToCenter([b]))
    .slice(0, quantity);
}

// De sæder, som det valgte efterlader alene - og som man derfor skal undgå.
// Giver en tom liste, hvis valget er i orden, ikke er færdigt endnu,
// eller hvis det er den eneste mulighed (se øverst i filen).
//
//   rows        - fra getSeatMap()
//   selectedIds - de valgte sæders id'er
//   quantity    - hvor mange sæder man skal vælge
export function findLoneSeats(rows, selectedIds, quantity) {
  // Vi tjekker først, når alle sæderne er valgt
  if (selectedIds.length !== quantity) {
    return [];
  }

  const selected = new Set(selectedIds);

  // Hvor langt var hvert sædes stykke, før man valgte? (Sæder, der var alene i forvejen, er ikke ens skyld)
  const runLengthBefore = new Map();
  for (const run of freeRuns(rows, (seat) => !seat.taken)) {
    for (const seat of run) {
      runLengthBefore.set(seat.id, run.length);
    }
  }

  // Stykker på ét sæde efter valget, som var længere før = sæder, valget har efterladt alene
  const lone = freeRuns(rows, (seat) => !seat.taken && !selected.has(seat.id))
    .filter((run) => run.length === 1 && runLengthBefore.get(run[0].id) >= 2)
    .map((run) => run[0]);

  // Ingen sæder alene -> i orden
  if (lone.length === 0) {
    return [];
  }

  // Man sidder samlet
  if (isTogether(rows, selectedIds)) {
    const runs = freeRuns(rows, (seat) => !seat.taken);
    const run = runs.find((seats) => seats.some((seat) => selected.has(seat.id)));
    const start = run.findIndex((seat) => selected.has(seat.id));
    const score = placementScore(rows, run, start, quantity);

    // Sædet står ude ved gangen eller væggen, og man kan ikke gøre det bedre i stykket -> i orden.
    // Fx 3 personer i en blok på 4 mellem to gange (Bio 5)
    if (score[1] === 0 && !hasBetterPlacement(rows, [run], score, quantity)) {
      return [];
    }
    // Sædet står op ad andre gæster: kun i orden, hvis der ikke er et bedre sted i hele salen
    if (!hasBetterPlacement(rows, runs, score, quantity)) {
      return [];
    }
  }

  // Det kan slet ikke undgås -> i orden
  if (!canAvoidLoneSeats(rows, quantity)) {
    return [];
  }

  return lone;
}
