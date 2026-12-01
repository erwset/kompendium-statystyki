/**
 * Lekcja 6.2 — pułapki.
 *   1. „Rozrzut i niepewność to to samo” — odchylenie sesji to nie dokładność średniej; przełącznik 25 → 400 sesji:
 *      górny odcinek (rozrzut sesji) prawie stoi, dolny (błąd standardowy) kurczy się 4 razy.
 *   2. „Każda próbka to osobna obserwacja” — 25 próbek z 5 sesji to nie 25 sesji: wzór daje 1,11 ms w obu
 *      schematach, a prawdziwe odchylenie średnich to 1,11 i 1,91 ms.
 *   3. „Próba musi rosnąć razem z bazą” — baza 2 000 / 20 000 / 200 000, próba 100: prawie ten sam błąd.
 */
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  N_BASE,
  REPORT,
  T5,
  SAMPLE_SD,
  THEORY_VAR,
  TRAP2,
  TRAP3_N,
  TRAP3_SIZES,
  TRAP3_TRIALS,
  sdNoise,
  TRIALS,
  baseRun,
  clusteredSe,
  drawClustered,
  fpc,
  population,
  roundTo,
  sampleLevelSd,
  shownSd,
  spreadOf,
  type BaseRun,
  type Clustered,
  type Population,
} from './model';
import { L_SMALL, f2, f3, maxBin, ms, scene, sesjach, sesji, sesjiGen } from './scene';
import { sbReadouts, sbScene, sbState, type SbState } from './sandbox';

const SAMPLE_SD2 = SAMPLE_SD * SAMPLE_SD;

// ───────────────────────────── pułapka 1 ─────────────────────────────

const BIG = N_BASE * 16;

const trap1Demo: Demo<SbState> = {
  params: [{ id: 'duza', label: `${sesji(BIG)} zamiast ${sesjiGen(N_BASE)}`, kind: 'toggle', default: false }],
  init: (env) => sbState(env, env.params.duza === true ? BIG : N_BASE, 'mean', 'arena', TRIALS),
  view: (s) => sbScene(s, L_SMALL),
  readouts(s): Readout[] {
    const sd = s.trials.sds[0];
    return [{ label: `rozrzut sesji w próbie (górny odcinek)`, text: ms(sd), value: sd, tag: 'rozrzut', strong: true }, ...sbReadouts(s)];
  },
};

const REP_SE = REPORT.sd / Math.sqrt(REPORT.n);

// ───────────────────────────── pułapka 2 ─────────────────────────────

interface T2State {
  pop: Population;
  c: Clustered;
}

const t2Data = (s: T2State) => {
  const v = shownSd(s.pop).variance;
  const each = roundTo(sampleLevelSd(v), 2);
  const naive = each / Math.sqrt(TRAP2.sessionsA * TRAP2.perA);
  const truth = clusteredSe(v, s.c.sessions, s.c.per);
  return { v, each, naive, truth, sim: spreadOf(s.c.means) };
};

const SCHEMES: Record<string, [number, number]> = { a: [TRAP2.sessionsA, TRAP2.perA], b: [TRAP2.sessionsB, TRAP2.perB] };
const schemeText = (sessions: number, per: number): string => `${sesji(sessions)} po ${fmtInt(per)} ${per === 1 ? 'próbce' : 'próbek'}`;

const trap2Demo: Demo<T2State> = {
  params: [
    {
      id: 'schemat',
      label: `Skąd ${fmtInt(TRAP2.sessionsA * TRAP2.perA)} próbek`,
      kind: 'choice',
      default: 'a',
      options: [
        { value: 'a', label: schemeText(TRAP2.sessionsA, TRAP2.perA) },
        { value: 'b', label: schemeText(TRAP2.sessionsB, TRAP2.perB) },
      ],
    },
  ],
  init(env) {
    const [sessions, per] = SCHEMES[env.params.schemat === 'b' ? 'b' : 'a'];
    return { pop: population(env), c: drawClustered(env, sessions, per) };
  },
  view(s): SceneSpec {
    const d = t2Data(s);
    const m = s.c.means[0];
    const first = s.c.first;
    let sq = 0;
    for (let i = 0; i < first.length; i++) sq += (first[i] - m) ** 2;
    const sdFirst = Math.sqrt(sq / (first.length - 1));
    return scene(L_SMALL, {
      mode: 'mean',
      dots: { xs: first, color: () => 'blue', info: (i) => `próbka ${fmtInt(i + 1)}, sesja ${fmtInt(s.c.firstSession[i] + 1)}: ${ms(first[i])}` },
      sample: { mean: m, meanText: `średnia próbek: ${ms(m)}`, sd: sdFirst, sdText: `rozrzut próbek: ± ${ms(sdFirst)}` },
      hist: { values: s.c.means, color: 'orange', scaleMax: maxBin('mean', s.c.means), tag: 'wyniki' },
      truth: { value: s.pop.mean, text: `prawdziwa średnia: ${ms(s.pop.mean)}` },
      sim: { center: d.sim.center, half: d.sim.sd, text: `naprawdę: ± ${ms(d.sim.sd)}` },
      est: { center: d.sim.center, half: d.naive, text: `wzór „każda próbka osobno”: ± ${ms(d.naive)}` },
      topTitle: 'czas klatki próbki (ms)',
      botTitle: `średnia z ${fmtInt(TRAP2.sessionsA * TRAP2.perA)} próbek (ms)`,
      caption: `${schemeText(s.c.sessions, s.c.per)}; na dole średnie z ${fmtInt(TRIALS)} takich prób.`,
    });
  },
  readouts(s): Readout[] {
    const d = t2Data(s);
    return [
      { label: 'wzór „każda próbka osobno” (ms)', text: f2(d.naive), value: d.naive, tag: 'blad-proba', strong: true },
      { label: 'rachunek dla tego schematu (ms)', text: f2(d.truth), value: d.truth, tag: 'blad-wzor', strong: true },
      { label: `odchylenie ${fmtInt(TRIALS)} średnich z symulacji (ms)`, text: f2(d.sim.sd), value: d.sim.sd, tag: 'blad-symulacja' },
    ];
  },
  formulas(s) {
    const d = t2Data(s);
    const r = Math.sqrt(d.v / s.c.sessions + SAMPLE_SD2 / (s.c.sessions * s.c.per));
    return [
      {
        result: { label: 'prawdziwe odchylenie średniej (ms)', value: r, text: f2(r), tag: 'blad-wzor' },
        expr: [
          'pierwiastek z (',
          { label: 'wariancja sesji', value: d.v, text: f2(d.v), tag: 'rozrzut' },
          '/',
          { label: 'liczba sesji', value: s.c.sessions, text: fmtInt(s.c.sessions), tag: 'proba' },
          '+',
          { label: 'wariancja próbek w sesji', value: SAMPLE_SD2, text: fmtInt(SAMPLE_SD2) },
          '/',
          { label: 'liczba próbek', value: s.c.sessions * s.c.per, text: fmtInt(s.c.sessions * s.c.per), tag: 'proba' },
          ')',
        ],
      },
    ];
  },
};


// ───────────────────────────── pułapka 3 ─────────────────────────────

interface T3State {
  run: BaseRun;
}

const trap3Demo: Demo<T3State> = {
  params: [
    {
      id: 'baza',
      label: 'Wielkość bazy',
      kind: 'choice',
      default: String(TRAP3_SIZES[0]),
      options: TRAP3_SIZES.map((v) => ({ value: String(v), label: sesji(v) })),
    },
  ],
  init(env) {
    const v = Number(env.params.baza);
    return { run: baseRun(env, TRAP3_SIZES.includes(v) ? v : TRAP3_SIZES[0]) };
  },
  view(s): SceneSpec {
    const r = s.run;
    const sim = spreadOf(r.means);
    let m = 0;
    for (const v of r.first) m += v;
    m /= r.first.length;
    let q = 0;
    for (const v of r.first) q += (v - m) ** 2;
    const sd = Math.sqrt(q / (r.first.length - 1));
    return scene(L_SMALL, {
      mode: 'mean',
      dots: { xs: r.first, color: () => 'blue', info: (i) => `sesja ${fmtInt(i + 1)} próby: ${ms(r.first[i])}` },
      sample: { mean: m, meanText: `średnia z próby: ${ms(m)}`, sd, sdText: `rozrzut sesji: ± ${ms(sd)}` },
      hist: { values: r.means, color: 'orange', scaleMax: maxBin('mean', r.means), tag: 'wyniki' },
      truth: { value: sim.center, text: `średnia wyników: ${ms(sim.center)}` },
      sim: { center: sim.center, half: sim.sd, text: `odchylenie średnich: ± ${ms(sim.sd)}` },
      est: null,
      topTitle: 'średni czas klatki sesji (ms)',
      botTitle: `średnia z próby ${sesjiGen(TRAP3_N)} (ms)`,
      caption: `Baza ${sesji(r.size)}, ${fmtInt(TRAP3_TRIALS)} prób po ${sesjiGen(TRAP3_N)}.`,
    });
  },
  readouts(s): Readout[] {
    const r = s.run;
    const sim = spreadOf(r.means);
    const se = r.sd / Math.sqrt(TRAP3_N);
    return [
      { label: `odchylenie ${fmtInt(TRAP3_TRIALS)} średnich (ms)`, text: f3(sim.sd), value: sim.sd, tag: 'blad-symulacja', strong: true },
      { label: 'wzór: odchylenie bazy / pierwiastek z liczebności (ms)', text: f3(se), value: se, tag: 'blad-wzor' },
      { label: 'poprawka na losowanie bez zwracania (lekcja 5.3)', text: f3(fpc(TRAP3_N, r.size)), value: fpc(TRAP3_N, r.size) },
    ];
  },
};

const fpcs = TRAP3_SIZES.map((N) => fpc(TRAP3_N, N));

export const traps: Trap[] = [
  {
    id: 'rozrzut',
    title: 'Rozrzut to nie niepewność',
    claim: `„Średni czas klatki: ${fmtFixed(REPORT.mean, 1)} ± ${fmtFixed(REPORT.sd, 1)} ms. Tyle wynosi dokładność tej średniej.”`,
    body: `${fmtFixed(REPORT.sd, 1)} ms to odchylenie standardowe sesji: o tyle typowo różnią się między sobą pojedyncze sesje. Ta liczba prawie nie zależy od liczby sesji — więcej danych tylko dokładniej ją mierzy. Niepewność średniej to błąd standardowy: przy ${sesjach(REPORT.n)} ${fmtFixed(REPORT.sd, 1)} / ${fmtInt(Math.sqrt(REPORT.n))} = ${fmtFixed(REP_SE, 3)} ms, ${krotnie(Math.sqrt(REPORT.n), 0)} mniej. Raport „± ${fmtFixed(REPORT.sd, 1)} ms” bez słowa, co to jest, czytelnik weźmie za dokładność średniej i uzna ją za ${krotnie(Math.sqrt(REPORT.n), 0)} gorszą, niż jest. Pisz wprost: „odchylenie sesji ${fmtFixed(REPORT.sd, 1)} ms” albo „błąd standardowy średniej ${fmtFixed(REP_SE, 2)} ms”.`,
    watch: `Przełącz liczebność z ${sesjiGen(N_BASE)} na ${sesji(BIG)}. Porównaj górny odcinek (rozrzut sesji) z dolnymi (błąd standardowy): górny prawie stoi, dolne kurczą się ${krotnie(Math.sqrt(BIG / N_BASE), 0)}.`,
    demo: trap1Demo,
    fix: { lessonId: '6.14', text: 'Gdzie wypadnie następna sesja — to pytanie o rozrzut, nie o średnią' },
  },
  {
    id: 'probki',
    title: 'Próbki z jednej sesji',
    claim: `„Mam ${fmtInt(TRAP2.sessionsA * TRAP2.perA)} pomiarów czasu klatki, więc dzielę odchylenie przez pierwiastek z ${fmtInt(TRAP2.sessionsA * TRAP2.perA)}.”`,
    body: (() => {
      const v = THEORY_VAR;
      const each = roundTo(sampleLevelSd(v), 2);
      const naive = each / Math.sqrt(TRAP2.sessionsA * TRAP2.perA);
      const inner = roundTo(v / TRAP2.sessionsB + (SAMPLE_SD2 / (TRAP2.sessionsB * TRAP2.perB)), 2);
      return `Wzór „odchylenie / pierwiastek z liczebności” zakłada, że każdy pomiar jest osobnym, niezależnym losowaniem. ${fmtInt(TRAP2.sessionsA * TRAP2.perA)} próbek z ${sesjiGen(TRAP2.sessionsB)} (po ${fmtInt(TRAP2.perB)} z każdej) to nie ${fmtInt(TRAP2.sessionsA)} niezależnych sesji: próbki z jednej sesji dzielą jej poziom (sprzęt, szum sesji). Przy wariancji sesji ok. ${fmtFixed(v, 2)} ms² i rozrzucie próbek w sesji ${fmtInt(Math.sqrt(SAMPLE_SD2))} ms pojedyncza próbka ma odchylenie ${f2(each)} ms, więc wzór daje w obu schematach ${f2(each)} / ${fmtInt(Math.sqrt(TRAP2.sessionsA * TRAP2.perA))} = ${f2(naive)} ms. Naprawdę: w schemacie „${schemeText(TRAP2.sessionsA, TRAP2.perA)}” — ${f2(naive)} ms, w schemacie „${schemeText(TRAP2.sessionsB, TRAP2.perB)}” — pierwiastek z (${fmtFixed(v, 2)} / ${fmtInt(TRAP2.sessionsB)} + ${fmtInt(SAMPLE_SD2)} / ${fmtInt(TRAP2.sessionsB * TRAP2.perB)}) = pierwiastek z ${f2(inner)} = ${f2(Math.sqrt(inner))} ms. O niepewności decyduje głównie liczba sesji, a nie liczba próbek. Licz na wierszach-sesjach albo użyj metod dla danych w grupach.`;
    })(),
    watch: `Przełącz schemat na ${schemeText(TRAP2.sessionsB, TRAP2.perB)}. Pomarańczowy odcinek (wzór) zostaje tej samej długości, a histogram średnich i odcinek „naprawdę” wyraźnie się poszerzają.`,
    demo: trap2Demo,
    fix: { lessonId: '6.9', text: 'Bootstrap po sesjach; efektywną liczebność opisuje lekcja 5.8' },
  },
  {
    id: 'baza',
    title: 'Próba proporcjonalna do bazy',
    claim: `„Z ${fmtInt(T5.bigA)} sesji ${fmtInt(T5.n)} to kropla w morzu. Przy ${fmtInt(T5.bigB)} sesjach by wystarczyło, ale przy takiej bazie trzeba więcej.”`,
    body: `Wzór na błąd standardowy zawiera liczebność próby i rozrzut sesji, ale nie wielkość bazy. Dopóki próba to mała część bazy, baza nie ma znaczenia: ${fmtInt(TRAP3_N)} losowych sesji mówi o średniej tyle samo, czy losujemy je z ${fmtInt(TRAP3_SIZES[0])}, czy z ${fmtInt(TRAP3_SIZES[2])}. Wielkość bazy wchodzi tylko przez poprawkę na losowanie bez zwracania z lekcji 5.3: pierwiastek z ((baza − próba) / (baza − 1)), tu ${fpcs.map((f) => f3(f)).join(', ')}. Liczy się, gdy losujemy sporą część bazy, i wtedy błąd jest *mniejszy*, a nie większy.`,
    watch: `Przełączaj wielkość bazy i odczytaj odchylenie ${fmtInt(TRAP3_TRIALS)} średnich. Różnice to szum symulacji (ok. ±${fmtFixed(sdNoise(TRAP3_TRIALS) * 100, 1)}%) i drobna poprawka przy najmniejszej bazie.`,
    demo: trap3Demo,
    fix: { lessonId: '5.3', text: 'Poprawka, gdy losujemy sporą część całości' },
  },
];
