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

// Hvor sidder sæderne i gennemsnit? Giver { row, col }
function middleOf(seats) {
  return {
    row: seats.reduce((sum, seat) => sum + seat.row_number, 0) / seats.length,
    col: seats.reduce((sum, seat) => sum + seat.col, 0) / seats.length,
  };
}

// Hvor langt er sæderne fra et punkt i salen ({ row, col })?
function distanceTo(seats, spot) {
  const middle = middleOf(seats);
  return Math.hypot(middle.row - spot.row, middle.col - spot.col);
}

// Alle blokke af "quantity" sæder ved siden af hinanden i et stykke ledige sæder,
// og om blokken efterlader et sæde alene
function blocksIn(rows, run, quantity) {
  const blocks = [];
  for (let start = 0; start + quantity <= run.length; start++) {
    const block = run.slice(start, start + quantity);
    const leavesLoneSeat = findLoneSeats(rows, block.map((seat) => seat.id), quantity).length > 0;
    blocks.push({ block, leavesLoneSeat });
  }
  return blocks;
}

const isFreeStandard = (seat) => !seat.taken && seat.type === "standard";

// Vælger "quantity" sæder til en, så tæt på midten af salen som muligt.
// Bruges, når sædevalget åbner på filmsiden, og når man ændrer antal billetter - man kan selv ændre dem bagefter.
//   1. Helst sæder ved siden af hinanden i samme række, som ikke efterlader et sæde alene
//   2. Er der ikke plads i én række, deles gruppen op i flere blokke uden et sæde alene (se findSplitSeats)
//   3. Derefter sæder ved siden af hinanden, selvom de efterlader et sæde alene
//   4. Er der ingen, tager vi bare de ledige sæder, der er tættest på midten
// Handicappladser vælges ikke af sig selv.
// keepIds: sæder, man allerede har valgt. Kan de være med i en blok, vælger vi den,
// så man bliver siddende og bare får sæder ved siden af (fx når man går fra 2 til 3 billetter).
export function findBestSeats(rows, quantity, keepIds = []) {
  if (quantity === 0 || rows.length === 0) {
    return [];
  }

  // Midten af salen: den midterste række og den midterste kolonne
  const columns = Math.max(...rows.flatMap((row) => row.seats.map((seat) => seat.col)));
  const center = { row: (rows[0].number + rows[rows.length - 1].number) / 2, col: (columns + 1) / 2 };

  // Alle mulige blokke af "quantity" ledige sæder ved siden af hinanden
  const blocks = freeRuns(rows, isFreeStandard).flatMap((run) => blocksIn(rows, run, quantity));

  // Blokke, hvor de sæder, man allerede har valgt, er med
  const keeping = blocks.filter(({ block }) => keepIds.every((id) => block.some((seat) => seat.id === id)));
  const candidates = keepIds.length > 0 && keeping.some((b) => !b.leavesLoneSeat) ? keeping : blocks;

  // Blokke uden et sæde alene først, og derefter den tætteste på midten
  candidates.sort((a, b) => a.leavesLoneSeat - b.leavesLoneSeat || distanceTo(a.block, center) - distanceTo(b.block, center));
  if (candidates.length > 0 && !candidates[0].leavesLoneSeat) {
    return candidates[0].block;
  }

  const split = findSplitSeats(rows, quantity, center);
  if (split.length > 0) {
    return split;
  }
  if (candidates.length > 0) {
    return candidates[0].block;
  }

  // Ingen blok passer - tag de ledige sæder, der er tættest på midten, hver for sig
  return rows
    .flatMap((row) => row.seats)
    .filter(isFreeStandard)
    .sort((a, b) => distanceTo([a], center) - distanceTo([b], center))
    .slice(0, quantity);
}

// Deler gruppen op i flere blokke (fx 4 + 2), når den ikke kan sidde samlet i én række.
// Hver blok sidder i sit eget stykke sæder og må ikke efterlade ét sæde alene i stykket.
// En kombination er bedre, jo færre blokke den har, jo tættere blokkene sidder på hinanden
// (helst lige bag hinanden), og jo tættere den er på midten af salen.
// Vi bygger kombinationerne op én blok ad gangen og gemmer kun de bedste undervejs, så det går hurtigt.
// Giver en tom liste, hvis det ikke kan lade sig gøre uden et sæde alene.
const MAX_SPLIT_OPTIONS = 60; // så mange kombinationer gemmer vi pr. trin

function findSplitSeats(rows, quantity, center) {
  // Alle blokke, der ikke efterlader ét ledigt sæde til venstre eller højre for sig i deres stykke
  const blocks = freeRuns(rows, isFreeStandard).flatMap((run, runIndex) => {
    const found = [];
    for (let size = 1; size < Math.min(run.length + 1, quantity); size++) {
      for (let start = 0; start + size <= run.length; start++) {
        if (start === 1 || run.length - start - size === 1) continue;
        found.push({ runIndex, seats: run.slice(start, start + size) });
      }
    }
    return found;
  });

  // Hvor god er en kombination? Lavere er bedre
  function score(chosen) {
    const seats = chosen.flatMap((block) => block.seats);
    const rowNumbers = seats.map((seat) => seat.row_number);
    const middles = chosen.map((block) => middleOf(block.seats).col);
    const rowSpread = Math.max(...rowNumbers) - Math.min(...rowNumbers);
    const columnSpread = Math.max(...middles) - Math.min(...middles);
    return chosen.length * 3 + rowSpread * 2 + columnSpread + distanceTo(seats, center);
  }

  let options = [{ chosen: [], count: 0 }];
  let best = null;

  while (options.length > 0) {
    const next = [];
    for (const option of options) {
      for (const block of blocks) {
        // Ét stykke pr. blok, og ikke flere sæder end billetter
        if (option.chosen.some((b) => b.runIndex === block.runIndex)) continue;
        const count = option.count + block.seats.length;
        if (count > quantity) continue;

        const chosen = [...option.chosen, block];
        const value = score(chosen);
        if (count < quantity) {
          next.push({ chosen, count, value });
          continue;
        }
        // Alle sæder valgt: tjek med den rigtige regel (den samme som når man trykker "Fortsæt")
        const seats = chosen.flatMap((b) => b.seats);
        const ids = seats.map((seat) => seat.id);
        if ((!best || value < best.value) && findLoneSeats(rows, ids, quantity).length === 0) {
          best = { seats, value };
        }
      }
    }
    options = next.sort((a, b) => a.value - b.value).slice(0, MAX_SPLIT_OPTIONS);
  }

  return best ? best.seats : [];
}

// Flytter hele gruppen hen til sædet, man klikker på: "quantity" ledige sæder ved siden af hinanden
// i samme række, hvor det klikkede sæde er med. Helst en blok, der ikke efterlader et sæde alene,
// og hvor det klikkede sæde sidder så midt i gruppen som muligt.
// Giver en tom liste, hvis gruppen ikke kan sidde samlet der (fx for tæt på en gang).
export function findSeatsAround(rows, seatId, quantity) {
  const run = freeRuns(rows, (seat) => !seat.taken).find((seats) => seats.some((seat) => seat.id === seatId));
  if (!run) {
    return [];
  }

  const clicked = run.find((seat) => seat.id === seatId);
  const blocks = blocksIn(rows, run, quantity).filter(({ block }) => block.includes(clicked));
  // Hvor langt er det klikkede sæde fra midten af blokken?
  const offCenter = ({ block }) => Math.abs(middleOf(block).col - clicked.col);
  blocks.sort((a, b) => a.leavesLoneSeat - b.leavesLoneSeat || offCenter(a) - offCenter(b));
  return blocks[0]?.block ?? [];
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
