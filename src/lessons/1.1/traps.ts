/**
 * Lekcja 1.1 — pułapki („kiedy to kłamie”), sceny płaskie (kamera ortograficzna):
 *   1. „Średnia to typowa sesja” — 1000 sesji z generatora, długi ogon, przełącznik 3 sesji botów;
 *   2. „Brak danych to zero”     — 10 sesji z kroków i 3 sesje bez długości wliczone jako 0;
 *   3. „Średnia z kodów kategorii” — kody klasy sprzętu w dwóch numeracjach.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { normalCdf } from '../../stats/prob';
import { DEFAULT_BEFORE_AFTER, HARDWARE, HARDWARE_SHARES, drawCategories, meanDuration } from '../../world';
import { AXIS_SMALL, HALL, STREAM_TRAP_CODES, STREAM_TRAP_TAIL, TRAP_CODES, TRAP_NULLS, TRAP_TAIL, countBelow, drawDurations, meanOf, round2, total } from './model';
import { CAM_FLAT, beamScene, minTxt, sesji, valTxt } from './scene';

// ───────────────────────────── 1. średnia to typowa sesja ─────────────────────────────

export interface TailState {
  /** 1000 długości sesji z generatora (min). */
  values: number[];
  bots: boolean;
}

/** Wartości pokazu: sesje z generatora i (po przełączeniu) sesje botów na końcu. */
export const tailValues = (s: TailState): number[] => (s.bots ? [...s.values, ...Array(TRAP_TAIL.bots).fill(TRAP_TAIL.botMin)] : s.values);

/** Rachunek bez losowania: jaka część sesji z rozkładu logarytmiczno-normalnego jest krótsza od średniej. */
export const TAIL_THEORY_BELOW = normalCdf(DEFAULT_BEFORE_AFTER.durationSigma / 2);
export const TAIL_THEORY_MEAN = meanDuration(DEFAULT_BEFORE_AFTER.durationMedianMin, DEFAULT_BEFORE_AFTER.durationSigma);

const CH = { x0: -9, x1: 9, y0: -2.4, y1: 4.6 };
const TAIL_CAM: CameraSpec = { mode: 'ortho', position: [0, 1.6, 30], target: [0, 1.6, 0], viewHeight: 11.5, viewWidth: 22.4 };
const BINS = TRAP_TAIL.maxMin / TRAP_TAIL.binMin;

/** Liczebności koszyków co 5 min; wszystko od 100 min w ostatnim koszyku. Osobno: sesje botów. */
function tailBins(s: TailState): { counts: number[]; bots: number } {
  const counts = new Array(BINS).fill(0);
  for (const v of s.values) counts[Math.min(BINS - 1, Math.floor(v / TRAP_TAIL.binMin))] += 1;
  return { counts, bots: s.bots ? TRAP_TAIL.bots : 0 };
}

const tailDemo: Demo<TailState> = {
  params: [{ id: 'boty', label: `Dołóż ${fmtCount(TRAP_TAIL.bots, 'sesję', 'sesje', 'sesji')} botów po ${fmtInt(TRAP_TAIL.botMin)} min`, kind: 'toggle', default: false }],
  intro: `${sesji(TRAP_TAIL.n)} w Holu z generatora Stacji. Połowa trwa krócej niż ${fmtInt(DEFAULT_BEFORE_AFTER.durationMedianMin)} min, ale nieliczne trwają godzinami. Słupki: ile sesji trwało 0–${fmtInt(TRAP_TAIL.binMin)} min, ${fmtInt(TRAP_TAIL.binMin)}–${fmtInt(2 * TRAP_TAIL.binMin)} min itd.; ostatni zbiera wszystkie od ${fmtInt(TRAP_TAIL.maxMin)} min wzwyż.`,
  init(env) {
    return { values: drawDurations(TRAP_TAIL.n, env.rng(STREAM_TRAP_TAIL)), bots: env.params.boty === true };
  },
  view(s) {
    const { counts, bots } = tailBins(s);
    const all = tailValues(s);
    const m = meanOf(all);
    const below = countBelow(all, m);
    const top = Math.max(...counts, 1);
    const yMax = Math.ceil(top / 50) * 50;
    const x = linearScale([0, TRAP_TAIL.maxMin], [CH.x0, CH.x1]);
    const y = linearScale([0, yMax], [CH.y0, CH.y1]);
    const w = (CH.x1 - CH.x0) / BINS;
    const bars: BlockItem[] = counts.map((c, k) => {
      const lo = k * TRAP_TAIL.binMin;
      const shorter = lo + TRAP_TAIL.binMin <= m;
      const h = Math.max(0.001, y(c) - CH.y0);
      return {
        key: k,
        pos: [CH.x0 + (k + 0.5) * w, CH.y0 + h / 2, 0],
        size: [w * 0.88, h, 0.3],
        color: shorter ? 'blue' : 'blueSoft',
        tags: shorter ? ['krotsze'] : ['dluzsze'],
        info: `${k === BINS - 1 ? `od ${fmtInt(lo)} min` : `${fmtInt(lo)}–${fmtInt(lo + TRAP_TAIL.binMin)} min`}: ${sesji(c)}`,
      };
    });
    if (bots > 0) {
      const base = y(counts[BINS - 1]);
      const h = Math.max(0.12, y(bots) - CH.y0);
      bars.push({ key: 'boty', pos: [CH.x0 + (BINS - 0.5) * w, base + h / 2, 0], size: [w * 0.88, h, 0.3], color: 'orange', tags: ['boty'], info: `${sesji(bots)} botów po ${fmtInt(TRAP_TAIL.botMin)} min` });
    }
    const xm = x(Math.min(m, TRAP_TAIL.maxMin));
    const labels: LabelItem[] = [
      { key: 'srednia', pos: [xm + 0.15, CH.y1 + 0.35, 0], text: `średnia: ${minTxt(m)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['srednia'] },
      { key: 'krotsze', pos: [xm + 0.15, CH.y1 - 0.5, 0], text: `krótszych od średniej: ${fmtPct(below / all.length)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['krotsze'] },
    ];
    if (bots > 0) labels.push({ key: 'boty', pos: [CH.x1, y(counts[BINS - 1] + bots) + 0.5, 0], text: `boty: ${fmtInt(bots)}`, style: 'muted', color: 'orange', anchor: 'right', tags: ['boty'] });
    const actors: ActorSpec[] = [
      { kind: 'axis', id: 'os-x', from: [CH.x0, CH.y0, 0], to: [CH.x1, CH.y0, 0], ticks: axisTicks([0, TRAP_TAIL.maxMin], 5, (v) => (v >= TRAP_TAIL.maxMin ? `${fmtInt(v)}+` : fmtInt(v))), title: 'długość sesji (min)' },
      { kind: 'axis', id: 'os-y', from: [CH.x0, CH.y0, 0], to: [CH.x0, CH.y1, 0], ticks: axisTicks([0, yMax], 4, (v) => fmtInt(v)), tickDir: [-1, 0, 0], title: 'liczba sesji' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      {
        kind: 'lines',
        id: 'linie',
        series: [
          {
            key: 'srednia',
            points: [
              [xm, CH.y0, 0.3],
              [xm, CH.y1 + 0.1, 0.3],
            ],
            color: 'accent',
            width: 3,
            tags: ['srednia'],
          },
        ],
      },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: TAIL_CAM, actors, caption: 'Pionowa linia w kolorze średniej. Słupki w pełnym kolorze leżą całe na lewo od niej: to sesje krótsze od średniej; blade słupki sięgają poza nią.' };
  },
  readouts(s): Readout[] {
    const all = tailValues(s);
    const m = meanOf(all);
    const below = countBelow(all, m);
    return [
      { label: 'liczba sesji', text: fmtInt(all.length), value: all.length },
      { label: 'średnia (min)', text: fmtNum(m, 2), value: m, tag: 'srednia' },
      { label: 'krótszych od średniej', text: fmtPct(below / all.length), value: below / all.length, tag: 'krotsze', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const all = tailValues(s);
    const m = meanOf(all);
    const below = countBelow(all, m);
    const out: LiveFormula[] = [
      {
        result: { label: 'odsetek sesji krótszych od średniej', value: below / all.length, text: fmtPct(below / all.length), tag: 'krotsze' },
        expr: [{ label: 'sesje krótsze od średniej', value: below, text: fmtInt(below), tag: 'krotsze' }, '/', { label: 'liczba sesji', value: all.length, text: fmtInt(all.length) }],
        note: `Rachunek bez losowania dla świata Stacji: krótszych od średniej jest ${fmtPct(TAIL_THEORY_BELOW)} sesji.`,
      },
    ];
    if (s.bots) {
      const old = round2(meanOf(s.values));
      const change = (TRAP_TAIL.bots * (TRAP_TAIL.botMin - old)) / all.length;
      out.push({
        result: { label: 'przesunięcie średniej przez boty', value: change, text: fmtNum(change, 2), tag: 'srednia' },
        expr: [
          { label: 'liczba botów', value: TRAP_TAIL.bots, text: fmtInt(TRAP_TAIL.bots), tag: 'boty' },
          '×',
          '(',
          { label: 'długość sesji bota', value: TRAP_TAIL.botMin, text: fmtInt(TRAP_TAIL.botMin), tag: 'boty' },
          '−',
          { label: 'średnia bez botów', value: old, text: fmtNum(old, 2) },
          ')',
          '/',
          { label: 'nowa liczba sesji', value: all.length, text: fmtInt(all.length) },
        ],
      });
    }
    return out;
  },
};

// ───────────────────────────── 2. brak danych to zero ─────────────────────────────

export interface NullState {
  zeros: boolean;
}

const nullValues = (_s: NullState): number[] => [...HALL, ...Array(TRAP_NULLS).fill(0)];
/** Średnia, jaką liczy zapytanie: z zerami albo z pominięciem braków. */
export const nullMean = (s: NullState): number => (s.zeros ? total(HALL) / (HALL.length + TRAP_NULLS) : meanOf(HALL));

const nullDemo: Demo<NullState> = {
  params: [{ id: 'zera', label: `${fmtCount(TRAP_NULLS, 'sesja', 'sesje', 'sesji')} bez długości jako 0`, kind: 'toggle', default: false }],
  intro: `${sesji(HALL.length)} z Holu z kroków lekcji i ${sesji(TRAP_NULLS)}, ${verbFor(TRAP_NULLS, 'której', 'których', 'których')} długość się nie zapisała (zerwane połączenie). Przełącznik wpisuje im 0 min, tak jak robi to \`COALESCE(dlugosc_min, 0)\`.`,
  init(env) {
    return { zeros: env.params.zera === true };
  },
  view(s) {
    const values = nullValues(s);
    const m = nullMean(s);
    return beamScene({
      values,
      D: AXIS_SMALL,
      fulcrum: m,
      fulcrumOpacity: 1,
      tilt: 0,
      posts: 0,
      orange: (i) => i >= HALL.length,
      drop: (i) => (i >= HALL.length && !s.zeros ? { dy: 2.6, opacity: 0.25 } : { dy: 0, opacity: 1 }),
      tagsOf: (i) => (i >= HALL.length ? ['braki'] : []),
      labelOf: (i) => (i >= HALL.length && !s.zeros ? 'brak' : undefined),
      showValues: false,
      fulcrumText: `średnia: ${minTxt(m)}`,
      footer: s.zeros ? `${sesji(values.length)}, w tym ${fmtInt(TRAP_NULLS)} z zerem zamiast braku` : `${sesji(HALL.length)} z długością; ${fmtInt(TRAP_NULLS)} bez długości pominięte`,
      camera: CAM_FLAT,
      caption: s.zeros
        ? 'Pomarańczowe klocki: sesje bez długości wpisane jako 0 min. Stoją na samym początku osi i ciągną podparcie w lewo.'
        : 'Blade pomarańczowe klocki nad belką: sesje bez długości. Nie wchodzą do średniej.',
    });
  },
  readouts(s): Readout[] {
    const skip = meanOf(HALL);
    const zero = total(HALL) / (HALL.length + TRAP_NULLS);
    return [
      { label: 'średnia z pominięciem braków (min)', text: fmtNum(skip, 2), value: skip, strong: !s.zeros },
      { label: 'średnia z brakami jako 0 (min)', text: fmtNum(zero, 2), value: zero, tag: 'braki', strong: s.zeros },
    ];
  },
  formulas(s): LiveFormula[] {
    const n = s.zeros ? HALL.length + TRAP_NULLS : HALL.length;
    const T = total(HALL);
    return [
      {
        result: { label: s.zeros ? 'średnia z zerami' : 'średnia bez braków', value: T / n, text: fmtNum(T / n, 2), tag: 'srednia' },
        expr: [{ label: 'suma długości', value: T, text: valTxt(T), tag: 'sesje' }, '/', { label: s.zeros ? 'liczba sesji razem z brakami' : 'liczba sesji z długością', value: n, text: fmtInt(n), tag: s.zeros ? 'braki' : 'sesje' }],
        note: s.zeros ? 'Zera nie zmieniły sumy, ale powiększyły liczbę sesji: ta sama suma dzieli się na więcej części.' : 'Tak liczy `AVG(dlugosc_min)`: wiersze z NULL pomija w sumie i w liczbie.',
      },
    ];
  },
};

// ───────────────────────────── 3. średnia z kodów kategorii ─────────────────────────────

export interface CodesState {
  /** Klasa sprzętu każdej sesji: 0 słaby, 1 średni, 2 mocny (indeksy z src/world). */
  cls: number[];
  renumbered: boolean;
}

/** Kod klasy w bieżącej numeracji. */
export const codeOf = (s: CodesState, c: number): number => (s.renumbered ? TRAP_CODES.codesB : TRAP_CODES.codesA)[c];
export const classCounts = (s: CodesState): number[] => [0, 1, 2].map((c) => s.cls.filter((v) => v === c).length);
export const codesMean = (s: CodesState): number => {
  const counts = classCounts(s);
  return counts.reduce((a, n, c) => a + codeOf(s, c) * n, 0) / s.cls.length;
};

/** Numeracje jako napisy: „0/1/2”, „2/0/1”; lista kodów „0, 1, 2”. */
const NUM_A = TRAP_CODES.codesA.map((v) => fmtInt(v)).join('/');
const NUM_B = TRAP_CODES.codesB.map((v) => fmtInt(v)).join('/');
const CODE_LIST = TRAP_CODES.codesA.map((v) => fmtInt(v)).join(', ');

const CODE_X = linearScale([0, 2], [-6, 6]);
const CODE_COLS = 5;
const CODE_PITCH = 0.36;
const CODE_CAM: CameraSpec = { mode: 'ortho', position: [0, 1.4, 30], target: [0, 1.4, 0], viewHeight: 11, viewWidth: 21 };

const codesDemo: Demo<CodesState> = {
  params: [{ id: 'numeracja', label: `Numeracja ${NUM_B} zamiast ${NUM_A}`, kind: 'toggle', default: false }],
  intro: `${sesji(TRAP_CODES.n)} z kolumną \`klasa_sprzetu\`: słaby, średni, mocny. Te same sesje można zapisać kodami ${NUM_A} albo ${NUM_B} — obie numeracje są równie poprawne.`,
  init(env) {
    return { cls: Array.from(drawCategories('exact', TRAP_CODES.n, HARDWARE_SHARES, env.rng(STREAM_TRAP_CODES))), renumbered: env.params.numeracja === true };
  },
  view(s) {
    const counts = classCounts(s);
    const filled = [0, 0, 0];
    const items: BlockItem[] = s.cls.map((c, i) => {
      const k = filled[c]++;
      const x0 = CODE_X(codeOf(s, c)) - ((CODE_COLS - 1) / 2) * CODE_PITCH;
      return {
        key: i,
        pos: [x0 + (k % CODE_COLS) * CODE_PITCH, -1.2 + Math.floor(k / CODE_COLS) * CODE_PITCH + CODE_PITCH / 2, 0],
        size: CODE_PITCH * 0.82,
        color: 'blue',
        tags: [`klasa-${c}`],
        info: `sesja ${fmtInt(i + 1)}: sprzęt ${HARDWARE[c].name}, kod ${fmtInt(codeOf(s, c))}`,
      };
    });
    const m = codesMean(s);
    const rows = Math.max(...counts.map((n) => Math.ceil(n / CODE_COLS)));
    const top = -1.2 + rows * CODE_PITCH;
    const labels: LabelItem[] = [0, 1, 2].map((c) => ({
      key: `klasa-${c}`,
      pos: [CODE_X(codeOf(s, c)), top + 0.45, 0],
      text: `${HARDWARE[c].name}: ${fmtInt(counts[c])}`,
      style: 'title' as const,
      tags: [`klasa-${c}`],
    }));
    labels.push({ key: 'srednia', pos: [CODE_X(m), -3.15, 0.2], text: `„średni sprzęt”: ${fmtFixed(m, 2)}`, style: 'value', color: 'accent', anchor: 'top', tags: ['srednia'] });
    return {
      camera: CODE_CAM,
      actors: [
        { kind: 'axis', id: 'os', from: [CODE_X(0), -1.3, 0], to: [CODE_X(2), -1.3, 0], ticks: [0, 1, 2].map((v) => ({ t: v / 2, label: fmtInt(v) })), title: 'kod klasy sprzętu' },
        { kind: 'blocks', id: 'sesje', shape: 'box', items },
        { kind: 'blocks', id: 'znacznik', shape: 'sphere', items: [{ key: 'srednia', pos: [CODE_X(m), -1.3, 0.3], size: 0.36, color: 'accent', tags: ['srednia'], info: `średnia kodów: ${fmtFixed(m, 2)}` }] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Każdy kwadrat to sesja, stoi nad kodem swojej klasy. Kula w kolorze średniej: średnia kodów.',
    };
  },
  readouts(s): Readout[] {
    const a = codesMean({ ...s, renumbered: false });
    const b = codesMean({ ...s, renumbered: true });
    return [
      { label: `średnia kodów ${NUM_A}`, text: fmtFixed(a, 2), value: a, strong: !s.renumbered },
      { label: `średnia kodów ${NUM_B}`, text: fmtFixed(b, 2), value: b, strong: s.renumbered },
    ];
  },
  formulas(s): LiveFormula[] {
    const counts = classCounts(s);
    const m = codesMean(s);
    const expr: LiveFormula['expr'] = ['('];
    [0, 1, 2].forEach((c) => {
      if (c > 0) expr.push('+');
      expr.push({ label: `kod: ${HARDWARE[c].name}`, value: codeOf(s, c), text: fmtInt(codeOf(s, c)), tag: `klasa-${c}` }, '×', { label: `sesje: ${HARDWARE[c].name}`, value: counts[c], text: fmtInt(counts[c]), tag: `klasa-${c}` });
    });
    expr.push(')', '/', { label: 'liczba sesji', value: s.cls.length, text: fmtInt(s.cls.length) });
    return [{ result: { label: 'średnia kodów', value: m, text: fmtFixed(m, 2), tag: 'srednia' }, expr, note: 'Przełącz numerację: sesje te same, a wynik inny. Liczba, która zależy od dowolnej numeracji, nic nie mówi o sprzęcie.' }];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const CODES_A = [0, 1, 2].reduce((a, c) => a + TRAP_CODES.codesA[c] * HARDWARE_SHARES[c], 0);
const CODES_B = [0, 1, 2].reduce((a, c) => a + TRAP_CODES.codesB[c] * HARDWARE_SHARES[c], 0);
const NULL_MEAN = total(HALL) / (HALL.length + TRAP_NULLS);

export const traps: Trap[] = [
  {
    id: 'typowa-sesja',
    title: 'Średnia to typowa sesja',
    claim: `„Średnia długość sesji wynosi ok. ${fmtInt(TAIL_THEORY_MEAN)} min, więc typowa sesja trwa ok. ${fmtInt(TAIL_THEORY_MEAN)} minut.”`,
    body: `Kusi, bo w raportach średnia stoi jako „przeciętna sesja”. Ale średnia to punkt równowagi, a nie najczęstsza wartość. Gdy dane mają długi ogon, nieliczne bardzo długie sesje ciągną średnią w prawo, a większość sesji zostaje po lewej. W świecie Stacji (połowa sesji krótsza niż ${fmtInt(DEFAULT_BEFORE_AFTER.durationMedianMin)} min) krótszych od średniej jest zwykle około dwóch trzecich: rachunek bez losowania daje ${fmtPct(TAIL_THEORY_BELOW)}.\n\nŚrednia odpowiada na pytanie „ile minut łącznie na sesję”. Na pytanie „ile trwa typowa sesja” odpowiada inna miara.`,
    watch: 'Odczytaj, jaka część sesji jest krótsza od średniej. Potem dołóż sesje botów: kilka sesji na tysiąc przesuwa linię średniej w prawo, a sesji krótszych od niej przybywa.',
    demo: tailDemo,
    fix: { lessonId: '1.3', text: 'którą miarę wpisać do raportu: średnia czy mediana' },
  },
  {
    id: 'brak-to-zero',
    title: 'Brak danych to zero',
    claim: '„W kolumnie długości są NULL-e, więc daję `COALESCE(dlugosc_min, 0)` — i średnia się liczy.”',
    body: `Kusi, bo zapytanie przestaje zwracać puste wartości. Ale brak zapisu to nie sesja trwająca 0 minut: połączenie się zerwało i długości po prostu nie znamy. Zero wchodzi do średniej jak każda inna wartość i ciągnie ją w dół: ${sesji(TRAP_NULLS)} wpisane jako 0 zmieniają średnią ${sesji(HALL.length)} z ${minTxt(meanOf(HALL))} na ${valTxt(total(HALL))} / ${fmtInt(HALL.length + TRAP_NULLS)} = ${fmtNum(NULL_MEAN, 2)} min.\n\n\`AVG(dlugosc_min)\` bez \`COALESCE\` pomija braki. To też decyzja: zakłada, że zerwane sesje są takie jak pozostałe. Co robić z brakami, zależy od tego, skąd się wzięły.`,
    watch: 'Włącz przełącznik i patrz na punkt podparcia: suma się nie zmienia, a podparcie jedzie w lewo, bo dzielimy przez więcej sesji. Porównaj oba odczyty.',
    demo: nullDemo,
    fix: { lessonId: '12.11', text: 'jakość danych: braki, boty, testerzy' },
  },
  {
    id: 'kody-kategorii',
    title: 'Średnia z kodów kategorii',
    claim: `„Kolumna \`klasa_sprzetu\` ma wartości ${CODE_LIST}, a \`AVG(klasa_sprzetu)\` coś zwraca — to średni sprzęt graczy.”`,
    body: `Kusi, bo kody są liczbami i baza danych chętnie je uśredni. Ale kod to tylko etykieta: ${CODE_LIST} można równie dobrze przypisać inaczej. Przy udziałach sprzętu Stacji średnia kodów ${NUM_A} wynosi ${fmtFixed(CODES_A, 2)}, a w numeracji ${NUM_B} — ${fmtFixed(CODES_B, 2)}. Sesje te same, wynik inny, więc ta liczba nic nie znaczy.\n\nDla kategorii liczy się udział każdej klasy (ile sesji ma słaby, średni, mocny sprzęt), a nie średnia z kodów.`,
    watch: 'Przełącz numerację. Kwadraty-sesje przestawiają się nad nowe kody, liczebności klas zostają te same, a „średni sprzęt” skacze.',
    demo: codesDemo,
    fix: { lessonId: '0.2', text: 'rodzaje danych: co wolno liczyć na kategoriach' },
  },
];
