/**
 * LEKCJA 2.10 „Czy rozrzuty się dodają?” — wariancja zmiennej losowej i wariancja sumy (docs/specs/2.10.md).
 *
 * Układ plików lekcji:
 *   model.ts   — stałe przebiegu i czyste obliczenia (składniki o zadanej korelacji, rachunek wariancji, dni),
 *   scene.ts   — budowa obrazu: wykres rozrzutu, histogram sumy, kwadraty wariancji, belka z 2.9, dni,
 *   lesson.ts  — stan, sześć kroków, obraz i animacja kroku 3 (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasło słownika tej lekcji.
 *
 * Stan to faza + surowe losowania (wspólny czynnik W i zakłócenia Z₁, Z₂ dla 2 000 wejść, sumy 30 dni) + korelacja
 * kroku 4. Czasy etapów, sumy, odchylenia i wszystkie liczby w tekstach są liczone z tych danych albo ze stałych.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { ActorSpec, Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A,
  A_DOMAIN,
  B,
  B_DOMAIN,
  BIN_MS,
  DAY_SESSIONS,
  ENTRIES,
  EV,
  GUESS,
  K_HALF,
  K_SLIDER,
  PROBS,
  SD,
  STEP_ORDER,
  STREAM_ENTRY,
  SUM_DOMAIN,
  VALUES,
  VAR,
  comboSd,
  comboVar,
  components,
  combine,
  daysInBand,
  drawDays,
  drawNoise,
  roundK,
  sampleStats,
  sdSpread,
  sharedPart,
  sqDistances,
  stepNo,
  varContribs,
  verdictOf,
  type Noise,
  type SampleStats,
  type StepId,
} from './model';
import {
  CAM_MAIN,
  HG,
  PPU_MAIN,
  SC,
  beamActors,
  dayActors,
  dni,
  histActors,
  meanBarsActors,
  ms,
  msFast,
  msn,
  num,
  pythagorasBlocks,
  scatterActors,
  sesji,
  sqGeom,
  squaresActors,
  term,
  wejsc,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Wspólny czynnik i zakłócenia 2 000 wejść (te same przy każdej korelacji). */
  noise: Noise;
  /** Korelacja etapów w bieżącym obrazie (krok 4 — z suwaka, poza nim 0). */
  k: number;
  /** Krok 5: dzienne sumy błędów 30 dni; wcześniej null. */
  days: number[] | null;
}

/** Id predykcji przed krokiem 3. */
export const PREDICT_SD = '2.10-p-odchylenie';

function setup(env: Env): State {
  return { phase: 'pytanie', noise: drawNoise(env, STREAM_ENTRY, ENTRIES), k: 0, days: null };
}

const sliderK = (env: Env): number => {
  const v = env.params.k;
  return typeof v === 'number' ? roundK(v) : 0;
};

// ───────────────────────────── dane z losowania (pamięć podręczna) ─────────────────────────────

interface Data {
  a: Float64Array;
  b: Float64Array;
  sum: Float64Array;
  st: SampleStats;
}
const dataCache = new WeakMap<Noise, Map<number, Data>>();

/** Czasy etapów i sumy dla korelacji k (liczone raz na zestaw losowań i korelację). */
export function entryData(noise: Noise, k: number): Data {
  let m = dataCache.get(noise);
  if (!m) {
    m = new Map();
    dataCache.set(noise, m);
  }
  const kk = roundK(k);
  let d = m.get(kk);
  if (!d) {
    const { a, b } = components(noise, kk);
    d = { a, b, sum: combine(a, b), st: sampleStats(a, b) };
    m.set(kk, d);
  }
  return d;
}

// ───────────────────────────── liczby z rachunku ─────────────────────────────

const MU_SUM = A.mu + B.mu;
const V_A = A.sd * A.sd;
const V_B = B.sd * B.sd;
const SD0 = comboSd(A.sd, B.sd, 0);
const SD_HALF = comboSd(A.sd, B.sd, K_HALF);
const SD_ONE = comboSd(A.sd, B.sd, 1);
const SD_NEG = comboSd(A.sd, B.sd, -1);
const SHARED_HALF = sharedPart(A.sd, B.sd, K_HALF);
/** Dzień: oczekiwanie, wariancja i odchylenie sumy niezależnych sesji. */
const DAY_EV = DAY_SESSIONS * EV;
const DAY_VAR = DAY_SESSIONS * VAR;
const DAY_SD = Math.sqrt(DAY_VAR);
/** Błędny rachunek „odchylenia się dodają” z odchyleniem zaokrąglonym jak w tekście. */
const SD_SHOWN = Number(SD.toFixed(2));
const DAY_WRONG = DAY_SESSIONS * SD_SHOWN;
/** „4 razy więcej danych — 2 razy węższy lejek” (lekcja 2.1). */
const MORE_DATA = 4;

const kt = (k: number): string => fmtNum(k, 1);
const krok = (id: StepId): string => fmtInt(stepNo(id));
const klockow = (n: number): string => fmtCount(n, 'klocek', 'klocki', 'klocków');
/** „81 + 144 + 108 = 333” albo „81 + 144 − 108 = 117” — z pokazanych liczb. */
function varSumText(k: number): string {
  const sh = sharedPart(A.sd, B.sd, k);
  const total = V_A + V_B + sh;
  return `${fmtInt(V_A)} + ${fmtInt(V_B)} ${sh < 0 ? '−' : '+'} ${num(Math.abs(sh))} = ${num(total)}`;
}

// ───────────────────────────── obraz ─────────────────────────────

const GEOM = sqGeom(A.sd, B.sd, PPU_MAIN);
const COLORS = 'Kolory znaczą tu składniki, nie „zaszło / nie zaszło”: niebieski — zasoby, pomarańczowy — shadery, fioletowy — suma.';

/** Wykres rozrzutu (2 000 kropek z opisami) liczony raz na zestaw danych — wspólny dla kroków 2, 3, 6 i klatek animacji. */
const scatterCache = new WeakMap<Data, ActorSpec[]>();
function scatterOf(d: Data): ActorSpec[] {
  let hit = scatterCache.get(d);
  if (!hit) {
    hit = scatterActors(d.a, d.b, SC, A_DOMAIN, B_DOMAIN, {
      id: 'roz',
      titleX: 'zasoby [ms]',
      titleY: 'shadery [ms]',
      maxDots: ENTRIES,
      infoOf: (i) => `wejście ${fmtInt(i + 1)}: zasoby ${msFast(d.a[i])}, shadery ${msFast(d.b[i])}`,
      brackets: { muX: A.mu, sdX: A.sd, muY: B.mu, sdY: B.sd },
    });
    scatterCache.set(d, hit);
  }
  return hit;
}

function topActors(d: Data, k: number, band: boolean): ActorSpec[] {
  const sdT = comboSd(A.sd, B.sd, k);
  return [
    ...scatterOf(d),
    ...histActors(d.sum, HG, SUM_DOMAIN, {
      id: 'hist',
      title: 'czas wejścia [ms]',
      binW: BIN_MS,
      mean: MU_SUM,
      band: band ? sdT : null,
      label: band ? `${fmtInt(MU_SUM)} ± ${num(sdT)} ms` : `średnia ${msn(MU_SUM)}`,
      ppu: PPU_MAIN,
    }),
  ];
}

function questionScene(): SceneSpec {
  const lab = (key: string, y: number, text: string, color: LabelItem['color'], style: LabelItem['style'] = 'value'): LabelItem => ({ key, pos: [0, y, 0.3], text, style, color });
  return {
    camera: CAM_MAIN,
    actors: [
      ...squaresActors({ s1: A.sd, s2: B.sd, k: 0, sign: 1, shared: false, result: 'question', geom: GEOM }),
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          lab('t', 7.6, 'czas wejścia do Areny = zasoby + shadery', 'ink', 'title'),
          lab('a', 5.9, `zasoby: średnio ${msn(A.mu)}, odchylenie ${msn(A.sd)}`, 'blue'),
          lab('b', 4.5, `shadery: średnio ${msn(B.mu)}, odchylenie ${msn(B.sd)}`, 'orange'),
          lab('c', 3.1, 'całość: średnio ?, odchylenie ?', 'accent'),
        ],
      },
    ],
    caption: 'Kwadrat etapu ma bok równy jego odchyleniu: niebieski — zasoby, pomarańczowy — shadery. Bok kwadratu dla całego wejścia jest na razie niewiadomą.',
  };
}

const viewCache = new WeakMap<State, SceneSpec>();

function view(s: State): SceneSpec {
  const hit = viewCache.get(s);
  if (hit) return hit;
  const spec = buildView(s);
  viewCache.set(s, spec);
  return spec;
}

function buildView(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return questionScene();
    case 'zmienna':
      return {
        camera: CAM_MAIN,
        actors: beamActors(VALUES, PROBS, EV),
        caption: 'Belka z lekcji 2.9: szare słupki to szanse. Nad każdą wartością kwadrat o boku równym jej odległości od wartości oczekiwanej (fioletowa przerywana linia). Wypełniona część kwadratu odpowiada szansie, więc jej pole to wkład do wariancji.',
      };
    case 'srednie': {
      const d = entryData(s.noise, 0);
      let below = 0;
      for (let i = 0; i < d.a.length; i++) if (d.a[i] < 0 || d.b[i] < 0) below++;
      const negNote = below > 0 ? ` Część kropek (tu ${fmtInt(below)}) leży poniżej 0 ms: to uproszczenie modelu (gładki dzwon), w prawdziwych logach ujemnych czasów nie ma. Zostawiamy je, żeby odchylenia wynosiły dokładnie ${fmtInt(A.sd)} i ${fmtInt(B.sd)} ms.` : '';
      return {
        camera: CAM_MAIN,
        actors: [...topActors(d, 0, false), ...meanBarsActors(A.mu, B.mu)],
        caption: `Z lewej ${wejsc(ENTRIES)}: każda kropka to jedno wejście (zasoby poziomo, shadery pionowo). Z prawej histogram sumy, na dole średnie. ${COLORS}${negNote}`,
      };
    }
    case 'kwadraty':
    case 'odpowiedz': {
      const d = entryData(s.noise, 0);
      const blocks = s.phase === 'kwadraty';
      return {
        camera: CAM_MAIN,
        actors: [
          ...topActors(d, 0, true),
          ...squaresActors({ s1: A.sd, s2: B.sd, k: 0, sign: 1, shared: false, result: blocks ? 'blocks' : 'plane', blocks: blocks ? pythagorasBlocks(A.sd, B.sd, GEOM, () => 1) : undefined, geom: GEOM }),
        ],
        caption: `Pas na histogramie: średnia ± jedno odchylenie sumy. Na dole wariancje jako pola: ${klockow(V_A)} zasobów i ${klockow(V_B)} shaderów składają się w jeden kwadrat; jego bok to odchylenie sumy. ${COLORS}`,
      };
    }
    case 'powiazane': {
      const d = entryData(s.noise, s.k);
      return {
        camera: CAM_MAIN,
        actors: [...topActors(d, s.k, true), ...squaresActors({ s1: A.sd, s2: B.sd, k: s.k, sign: 1, shared: true, result: 'plane', geom: GEOM })],
        caption: `Korelacja ${kt(s.k)}. ${s.k > 0 ? 'Chmura pochyla się w górę, histogram sumy się rozszerza.' : s.k < 0 ? 'Chmura pochyla się w dół, histogram sumy się zwęża.' : 'Chmura bez pochylenia — etapy niezależne.'} Pas w paski to wkład wspólny; przy ujemnej korelacji szary i odejmowany. ${COLORS}`,
      };
    }
    case 'wiele': {
      const days = s.days ?? [];
      return {
        camera: CAM_MAIN,
        actors: dayActors(days, DAY_EV, DAY_SD, `pas: ${fmtInt(DAY_EV)} ± ${fmtInt(DAY_SD)} błędów`),
        caption: `${dni(days.length)} po ${sesji(DAY_SESSIONS)}. Fioletowa linia: oczekiwane ${fmtInt(DAY_EV)} błędów; pas: ± jedno odchylenie dziennej sumy. Dni poza pasem są pomarańczowe.`,
      };
    }
  }
}

// ───────────────────────────── animacja kroku 3 (Pitagoras) ─────────────────────────────

function pythagorasFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  // kolejno: średnie gasną, kwadraty się pojawiają, klocki wędrują, na końcu pas i podpis wyniku
  const fadeOut = ease(phase(t, 0, 0.1));
  const fadeIn = ease(phase(t, 0.1, 0.2));
  const cells = A.sd * A.sd + B.sd * B.sd;
  const move = (i: number): number => ease(phase(t, 0.2 + (i / cells) * 0.35, 0.5 + (i / cells) * 0.35));
  const finish = ease(phase(t, 0.85, 1));
  const top = view(next).actors.filter((a) => a.id.startsWith('roz-') || a.id.startsWith('hist-'));
  const topFaded = top.map((a): ActorSpec => {
    if (a.id === 'hist-pas' && a.kind === 'plane') return { ...a, opacity: (a.opacity ?? 1) * finish };
    if (a.id === 'hist-podpisy' && a.kind === 'labels') {
      // podpis średniej: stary gaśnie w pierwszej połowie końcówki, nowy pojawia się w drugiej
      // (ten sam podpis co w obrazie kroku 2 — to samo miejsce, tekst bez pasa)
      const old = a.items.map((l) => ({ ...l, text: `średnia ${msn(MU_SUM)}` }));
      return finish < 0.5 ? { ...a, items: old.map((l) => ({ ...l, opacity: 1 - 2 * finish })) } : { ...a, items: a.items.map((l) => ({ ...l, opacity: 2 * finish - 1 })) };
    }
    return a;
  });
  const blocks = pythagorasBlocks(A.sd, B.sd, GEOM, move).map((b) => ({ ...b, opacity: fadeIn }));
  return {
    camera: CAM_MAIN,
    actors: [
      ...topFaded,
      ...squaresActors({ s1: A.sd, s2: B.sd, k: 0, sign: 1, shared: false, result: 'blocks', blocks, geom: GEOM, fade: { sources: fadeIn, result: finish } }),
      ...meanBarsActors(A.mu, B.mu, 1 - fadeOut),
    ],
    caption: 'Klocki wariancji obu etapów przechodzą do jednego kwadratu.',
  };
}

// ───────────────────────────── wzory ─────────────────────────────

function sqTerms(s: number, name: string, tag: string): Array<string | ReturnType<typeof term>> {
  return [term(`odchylenie (${name})`, s, fmtInt(s), tag), '×', term(`odchylenie (${name})`, s, fmtInt(s), tag)];
}

function sumVarFormula(k: number | null): LiveFormula {
  const kk = k ?? 0;
  const total = comboVar(A.sd, B.sd, kk);
  const expr: Array<string | ReturnType<typeof term>> = [...sqTerms(A.sd, 'zasoby', 'zasoby'), '+', ...sqTerms(B.sd, 'shadery', 'shadery')];
  // korelacja na końcu: ujemna dostaje na ekranie nawias, a „… × (−0,5)” czyta się lepiej niż nawias w środku iloczynu
  if (k !== null) expr.push('+', '2', '×', term('odchylenie (zasoby)', A.sd, fmtInt(A.sd), 'zasoby'), '×', term('odchylenie (shadery)', B.sd, fmtInt(B.sd), 'shadery'), '×', term('korelacja', kk, kt(kk), 'wspolny'));
  return { result: term('wariancja sumy', total, num(total), 'wynik'), expr };
}

const sqrtFormula = (label: string, v: number, vLabel: string, tag: string, d = 1): LiveFormula => ({
  result: term(label, Math.sqrt(v), num(Math.sqrt(v), d), tag),
  expr: ['pierwiastek z (', term(vLabel, v, num(v, d === 2 ? 4 : 1), tag), ')'],
});

/** Zdanie o losowaniu: odchylenie z danych obok rachunku. */
function sampleNote(d: Data, k: number): string {
  const sdT = comboSd(A.sd, B.sd, k);
  return `Z losowania (${fmtInt(ENTRIES)} wejść): korelacja ${fmtFixed(d.st.corr, 2)}, odchylenie sumy ${ms(d.st.sdC)}; z rachunku ${ms(sdT)}. Typowy rozrzut wyniku z losowania: ±${fmtFixed(sdSpread(sdT, ENTRIES), 2)} ms.`;
}

// ───────────────────────────── predykcja (przed krokiem 3) ─────────────────────────────

function guessComment(g: number): string {
  const sum = A.sd + B.sd;
  if (Math.abs(g - sum) <= 0.5) return `${msn(sum)} to dodane odchylenia, ${fmtInt(A.sd)} + ${fmtInt(B.sd)}. Tyle wyszłoby tylko wtedy, gdyby etapy zawsze zwalniały razem. Przy niezależnych etapach skrajności częściowo się znoszą — krok ${krok('kwadraty')} pokazuje, o ile.`;
  if (Math.abs(g - SD0) <= GUESS.hit) return `Trafione: niezależne rozrzuty dodają się w kwadratach. Krok ${krok('kwadraty')} pokazuje to na klockach.`;
  if (g > sum) return `Więcej niż ${fmtInt(A.sd)} + ${fmtInt(B.sd)} = ${fmtInt(sum)} ms nie wyjdzie nawet przy etapach idealnie zgodnych: wtedy odchylenia dodają się wprost, a to górna granica.`;
  if (g < B.sd) return `Suma nie może mieć mniejszego rozrzutu niż jej bardziej rozrzucony niezależny składnik (${msn(B.sd)}): drugi etap tylko dokłada wahań, niczego nie wygładza.`;
  return g > SD0
    ? `Za wysoko: przy niezależnych etapach skrajności znoszą się mocniej, niż podpowiada intuicja. Krok ${krok('kwadraty')} pokaże, ile zostaje.`
    : `Za nisko: drugi etap dokłada więcej wahań, niż się wydaje. Krok ${krok('kwadraty')} pokaże, ile ich jest.`;
}

const predictSd: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SD,
  title: 'odchylenie czasu wejścia',
  prompt: `Zasoby mają odchylenie standardowe ${msn(A.sd)}, shadery ${msn(B.sd)}; etapy są od siebie niezależne. **Jakie będzie odchylenie standardowe czasu wejścia (zasoby + shadery)?** Wpisz liczbę w milisekundach.`,
  input: { type: 'number', min: GUESS.min, max: GUESS.max, step: GUESS.step, unit: 'ms', format: (v) => msn(v) },
  hints: [
    'Zacznij od dwóch skrajności: ile wyszłoby, gdyby oba etapy zawsze zwalniały razem, a ile, gdyby nie miały na siebie żadnego wpływu?',
    'Gdy etapy idą razem, rozrzuty dodają się wprost — to górna granica. Przy niezależności część skrajności się znosi, więc wynik jest mniejszy, ale nie mniejszy od rozrzutu bardziej rozrzuconego etapu.',
    `Przepis: każde odchylenie podnieś do kwadratu (${fmtInt(A.sd)} × ${fmtInt(A.sd)} = ${fmtInt(V_A)} i ${fmtInt(B.sd)} × ${fmtInt(B.sd)} = ${fmtInt(V_B)}), kwadraty dodaj (${fmtInt(V_A)} + ${fmtInt(V_B)} = ${fmtInt(V_A + V_B)}), a z sumy wyciągnij pierwiastek (${msn(SD0)}). Krok ${krok('kwadraty')} zrobi to na klockach.`,
  ],
  explanation: 'Odchylenie sumy niezależnych etapów to pierwiastek z sumy kwadratów odchyleń. Dodawanie odchyleń jest poprawne tylko wtedy, gdy etapy zawsze zwalniają razem (korelacja 1).',
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const d = entryData(s.noise, 0);
    return { truthText: `${ms(SD0)} z rachunku (z losowania ${ms(d.st.sdC)})`, verdict: verdictOf(g, SD0, GUESS.hit, GUESS.near), comment: guessComment(g) };
  },
  samples: { correct: SD0, wrong: A.sd + B.sd },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'zmienna',
    title: 'Rozrzut zmiennej losowej',
    what: () => {
      const dist = sqDistances(VALUES, PROBS);
      const c = varContribs(VALUES, PROBS);
      const last = VALUES.length - 1;
      const far = VALUES[last] - EV;
      return `Wracamy na chwilę do belki z lekcji 2.9. Liczba błędów w sesji przyjmuje wartości ${VALUES.map((v) => fmtInt(v)).join(', ')} z szansami ${PROBS.map((p) => fmtFixed(p, 2)).join(', ')}, a wartość oczekiwana to ${num(EV)}. Nad każdą masą stoi kwadrat o boku równym odległości wartości od ${num(EV)}: dla ${fmtInt(VALUES[last])} bok to ${fmtInt(VALUES[last])} − ${num(EV)} = ${num(far)}, a pole ${num(far)} × ${num(far)} = ${num(dist[last], 2)}. Wypełniona część kwadratu odpowiada szansie, więc ma pole „szansa × kwadrat odległości”. Dodajemy wypełnione pola: ${c.map((x) => num(x, 4)).join(' + ')} = ${num(VAR, 4)}. To wariancja (variance) zmiennej. Pierwiastek z niej, √${num(VAR, 4)} ≈ ${num(SD, 2)}, to odchylenie standardowe (standard deviation).`;
    },
    why: () => {
      const c = varContribs(VALUES, PROBS);
      const last = VALUES.length - 1;
      return `To ta sama wariancja co w lekcji 1.4 — średni kwadrat odległości od średniej — tylko liczebności zastąpiliśmy szansami, tak jak przy wartości oczekiwanej w lekcji 2.9. Najwięcej daje rzadka seria ${fmtInt(VALUES[last])} błędów: ${fmtPct(PROBS[last])} sesji, ale ${fmtPct(c[last] / VAR)} wariancji, bo odległość liczy się w kwadracie.\n\nTej samej miary użyjemy do pytania z początku: ile rozrzutu ma suma dwóch etapów wejścia.`;
    },
    formulas: () => {
      const dist = sqDistances(VALUES, PROBS);
      const expr: Array<string | ReturnType<typeof term>> = [];
      VALUES.forEach((v, i) => {
        if (i > 0) expr.push('+');
        expr.push(term(`szansa: ${fmtCount(v, 'błąd', 'błędy', 'błędów')}`, PROBS[i], fmtFixed(PROBS[i], 2), `w${i}`), '×', term(`kwadrat odległości ${fmtInt(v)} od ${num(EV)}`, dist[i], fmtFixed(dist[i], 2), `w${i}`));
      });
      return [
        { result: term('wariancja', VAR, num(VAR, 4), 'ev'), expr, note: 'Najedź na składnik: podświetli się jego kwadrat na scenie.' },
        sqrtFormula('odchylenie standardowe', VAR, 'wariancja', 'ev', 2),
      ];
    },
    apply: (s) => ({ ...s, phase: 'zmienna' }),
  },
  {
    id: 'srednie',
    title: 'Suma dwóch składników: średnie',
    what: () =>
      `Losujemy ${wejsc(ENTRIES)} do Areny. Każde ma dwa czasy: wczytanie zasobów (średnio ${msn(A.mu)}, odchylenie ${msn(A.sd)}) i kompilację shaderów (średnio ${msn(B.mu)}, odchylenie ${msn(B.sd)}). Na razie etapy są od siebie niezależne. Kropka na wykresie z lewej to jedno wejście. Z prawej histogram sumy, czyli czasu wejścia, w koszykach po ${msn(BIN_MS)}. Fioletowa linia stoi w średniej sumy: ${fmtInt(A.mu)} + ${fmtInt(B.mu)} = ${fmtInt(MU_SUM)} ms.`,
    why: () =>
      `Średnie dodają się zawsze. Każde wejście składa się z obu etapów, więc całość trwa średnio tyle, ile średnio trwa jeden etap plus drugi — bez względu na to, czy etapy są powiązane (sprawdzisz to w kroku ${krok('powiazane')}).\n\nZ rozrzutem nie jest już tak prosto. Zanim przejdziesz dalej, zgadnij odchylenie czasu wejścia.`,
    formulas: (s) => {
      const d = entryData(s.noise, 0);
      return [
        {
          result: term('średnia sumy', MU_SUM, fmtInt(MU_SUM), 'suma'),
          expr: [term('średnia zasobów', A.mu, fmtInt(A.mu), 'zasoby'), '+', term('średnia shaderów', B.mu, fmtInt(B.mu), 'shadery')],
          note: `W milisekundach. Średnia z ${fmtInt(ENTRIES)} wylosowanych wejść: ${ms(d.st.meanC, 2)} — rachunek mówi, wokół czego losowanie się kręci.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'srednie', k: 0 }),
  },
  {
    id: 'kwadraty',
    title: 'Rozrzuty: dodają się kwadraty',
    predict: predictSd,
    what: (s) => {
      const d = entryData(s.noise, 0);
      return `Rozrzut etapu mierzymy wariancją, czyli kwadratem odchylenia. Zasoby: ${fmtInt(A.sd)} × ${fmtInt(A.sd)} = ${fmtInt(V_A)} — to ${klockow(V_A)} w niebieskim kwadracie. Shadery: ${fmtInt(B.sd)} × ${fmtInt(B.sd)} = ${fmtInt(V_B)} — ${klockow(V_B)} w pomarańczowym. Rozbieramy oba na klocki i składamy w jeden kwadrat: ${fmtInt(V_A)} + ${fmtInt(V_B)} = ${fmtInt(V_A + V_B)}, a z ${fmtInt(V_A + V_B)} klocków powstaje kwadrat o boku ${num(SD0)}. Bok to odchylenie sumy: ${msn(SD0)}, a nie ${fmtInt(A.sd)} + ${fmtInt(B.sd)} = ${fmtInt(A.sd + B.sd)} ms. Z losowania wychodzi ${ms(d.st.sdC)} (z rachunku ${ms(SD0)}).`;
    },
    why: () =>
      `Wolne zasoby trafiają się równie często z szybkimi, jak z wolnymi shaderami, więc skrajności obu etapów rzadko spotykają się w jednym wejściu i częściowo się znoszą. Dlatego dla etapów niezależnych dodają się wariancje, a nie odchylenia — to [[wariancja sumy]] (variance of a sum). Odchylenie sumy to pierwiastek z sumy kwadratów, jak najdłuższy bok trójkąta prostokątnego o krótszych bokach ${fmtInt(A.sd)} i ${fmtInt(B.sd)}.\n\nW następnym kroku etapy przestaną być niezależne.`,
    formulas: (s) => {
      const d = entryData(s.noise, 0);
      return [sumVarFormula(null), { ...sqrtFormula('odchylenie sumy', V_A + V_B, 'wariancja sumy', 'wynik'), note: `${sampleNote(d, 0)}` }];
    },
    apply: (s) => ({ ...s, phase: 'kwadraty', k: 0 }),
    animate: {
      duration: 5,
      lead: `Rozbieramy kwadraty wariancji obu etapów (${fmtInt(A.sd)} × ${fmtInt(A.sd)} i ${fmtInt(B.sd)} × ${fmtInt(B.sd)}) na klocki i składamy z nich jeden kwadrat.`,
      frame: (prev, next, t) => pythagorasFrame(prev, next, t),
    },
  },
  {
    id: 'powiazane',
    title: 'Gdy składniki są powiązane',
    controls: ['k'],
    what: (s) => {
      const d = entryData(s.noise, s.k);
      const tilt = s.k > 0 ? 'pochyla się w górę: wolne zasoby idą w parze z wolnymi shaderami' : s.k < 0 ? 'pochyla się w dół: wolne zasoby idą w parze z szybkimi shaderami' : 'nie jest pochylona — etapy są niezależne';
      return `Suwakiem pod kartą ustawiasz korelację (correlation) etapów. Dodatnia znaczy: na słabym sprzęcie oba etapy zwalniają razem. Ujemna: gdy jeden zwalnia, drugi zwykle przyspiesza. Teraz korelacja wynosi ${kt(s.k)}, więc chmura kropek ${tilt}. Do kwadratów doszedł pas „wkład wspólny” = 2 × ${fmtInt(A.sd)} × ${fmtInt(B.sd)} × korelacja. Wariancja sumy: ${varSumText(s.k)}, odchylenie ${msn(comboSd(A.sd, B.sd, s.k))}. Z losowania: korelacja ${fmtFixed(d.st.corr, 2)}, odchylenie ${ms(d.st.sdC)}.`;
    },
    why: () =>
      `Składnik „2 × odchylenie × odchylenie × korelacja” to podwojona kowariancja (covariance) z lekcji 1.10 — miara tego, jak bardzo etapy zmieniają się razem. Gdy oba zwalniają razem, skrajności się nie znoszą, tylko nakładają, więc rozrzut rośnie: przy korelacji ${kt(K_HALF)} wychodzi ${msn(SD_HALF)}, przy korelacji ${kt(1)} aż ${msn(SD_ONE)}, czyli ${fmtInt(A.sd)} + ${fmtInt(B.sd)}. „Odchylenia się dodają” to więc przypadek skrajny: etapy idealnie zgodne. Przy korelacji ${kt(-1)} zostają ${msn(SD_NEG)} — etapy prawie się wyrównują.\n\nNa koniec dodamy nie dwa, a tysiące składników.`,
    formulas: (s) => {
      const d = entryData(s.noise, s.k);
      return [sumVarFormula(s.k), { ...sqrtFormula('odchylenie sumy', comboVar(A.sd, B.sd, s.k), 'wariancja sumy', 'wynik'), note: sampleNote(d, s.k) }];
    },
    apply: (s, env) => ({ ...s, phase: 'powiazane', k: sliderK(env) }),
  },
  {
    id: 'wiele',
    title: 'Wiele składników: pierwiastek z liczby',
    what: (s) => {
      const days = s.days ?? [];
      const inBand = daysInBand(days, DAY_EV, DAY_SD);
      const out = days.length - inBand;
      return `Zostawiamy czas wejścia i wracamy do błędów z kroku ${krok('zmienna')}. Dzienna liczba błędów to suma ${fmtInt(DAY_SESSIONS)} niezależnych sesji, a każda ma wariancję ${num(VAR, 4)}. Wariancje niezależnych składników się dodają: ${fmtInt(DAY_SESSIONS)} × ${num(VAR, 4)} = ${fmtInt(DAY_VAR)}, odchylenie √${fmtInt(DAY_VAR)} ≈ ${fmtInt(DAY_SD)}. Kropki to ${dni(days.length)} symulowanych jak w lekcji 2.9, fioletowy pas to ${fmtInt(DAY_EV)} ± ${fmtInt(DAY_SD)}. W pasie ${verbFor(inBand, 'leży', 'leżą', 'leży')} ${fmtInt(inBand)} z ${dni(days.length)}, poza nim ${out === 0 ? 'nie ma żadnego' : out === 1 ? 'jest jeden (pomarańczowy)' : `${verbFor(out, 'jest', 'są', 'jest')} ${fmtInt(out)} (pomarańczowe)`}. Gdyby dodawać odchylenia, wyszłoby ${fmtInt(DAY_SESSIONS)} × ${num(SD_SHOWN, 2)} = ${fmtInt(DAY_WRONG)} — pas wiele razy wyższy niż cały wykres.`;
    },
    why: () =>
      `Odchylenie sumy n niezależnych, jednakowych części rośnie jak pierwiastek z n: ${fmtInt(DAY_SESSIONS)} sesji to ${krotnie(DAY_SESSIONS, 0)} większa wariancja, ale tylko ${krotnie(Math.sqrt(DAY_SESSIONS), 0)} większe odchylenie. Oczekiwanie rośnie szybciej — ${krotnie(DAY_SESSIONS, 0)} — więc rozrzut względem oczekiwania maleje: tu to ok. ${fmtPct(DAY_SD / DAY_EV)} z ${fmtInt(DAY_EV)} błędów. Przy ${krotnie(MORE_DATA, 0)} większej liczbie sesji oczekiwanie rośnie ${krotnie(MORE_DATA, 0)}, a odchylenie ${krotnie(Math.sqrt(MORE_DATA), 0)}, czyli względny rozrzut maleje ${krotnie(Math.sqrt(MORE_DATA), 0)}. Stąd „${krotnie(MORE_DATA, 0)} więcej danych — ${krotnie(Math.sqrt(MORE_DATA), 0)} węższy lejek” z lekcji 2.1. Dla średnich rozwinie to lekcja 6.2.`,
    formulas: () => [
      {
        result: term('oczekiwana liczba błędów dziennie', DAY_EV, fmtInt(DAY_EV), 'pas'),
        expr: [term('liczba sesji', DAY_SESSIONS, fmtInt(DAY_SESSIONS)), '×', term('wartość oczekiwana na sesję', EV, num(EV))],
      },
      {
        result: term('wariancja dziennej sumy', DAY_VAR, fmtInt(DAY_VAR), 'pas'),
        expr: [term('liczba sesji', DAY_SESSIONS, fmtInt(DAY_SESSIONS)), '×', term('wariancja jednej sesji', VAR, num(VAR, 4))],
      },
      {
        ...sqrtFormula('odchylenie dziennej sumy', DAY_VAR, 'wariancja dziennej sumy', 'pas'),
        note: `Nie ${fmtInt(DAY_SESSIONS)} × ${num(SD_SHOWN, 2)} = ${fmtInt(DAY_WRONG)}: tak wyszłoby tylko wtedy, gdyby wszystkie sesje dnia psuły się razem (korelacja 1).`,
      },
    ],
    apply: (s, env) => ({ ...s, phase: 'wiele', k: 0, days: drawDays(env) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: () =>
      `Średni czas wejścia do Areny to zawsze ${fmtInt(A.mu)} + ${fmtInt(B.mu)} = ${fmtInt(MU_SUM)} ms. Odchylenie zależy od tego, czy etapy są powiązane: ${msn(SD0)}, gdy są niezależne (${fmtInt(V_A)} + ${fmtInt(V_B)} = ${fmtInt(V_A + V_B)}, pierwiastek ${num(SD0)}), ok. ${msn(SD_HALF)} przy korelacji ${kt(K_HALF)} (${fmtInt(V_A + V_B)} + ${num(SHARED_HALF)} = ${num(V_A + V_B + SHARED_HALF)}) i ${msn(SD_ONE)} dopiero wtedy, gdy zawsze zwalniają razem. Którą wersję przyjąć, rozstrzygają dane: policz korelację czasów obu etapów w logach wejść (kod w zakładce Ściąga).`,
    why: () =>
      `Pytanie z początku miało haczyk w drugiej części: „${fmtInt(A.sd)} + ${fmtInt(B.sd)} = ${fmtInt(A.sd + B.sd)}” wymaga etapów idealnie zgodnych. W praktyce zmierz korelację, a odchylenie licz z wariancji: suma wariancji plus wkład wspólny, na końcu pierwiastek.`,
    formulas: (s) => {
      const d = entryData(s.noise, 0);
      return [
        { result: term('średnia sumy', MU_SUM, fmtInt(MU_SUM), 'suma'), expr: [term('średnia zasobów', A.mu, fmtInt(A.mu), 'zasoby'), '+', term('średnia shaderów', B.mu, fmtInt(B.mu), 'shadery')] },
        {
          result: term('odchylenie sumy (etapy niezależne)', SD0, num(SD0), 'wynik'),
          expr: ['pierwiastek z (', term('wariancja zasobów', V_A, fmtInt(V_A), 'zasoby'), '+', term('wariancja shaderów', V_B, fmtInt(V_B), 'shadery'), ')'],
          note: sampleNote(d, 0),
        },
        {
          result: term(`odchylenie sumy (korelacja ${kt(K_HALF)})`, SD_HALF, num(SD_HALF), 'wynik'),
          expr: ['pierwiastek z (', term('wariancja zasobów', V_A, fmtInt(V_A), 'zasoby'), '+', term('wariancja shaderów', V_B, fmtInt(V_B), 'shadery'), '+', term('wkład wspólny', SHARED_HALF, num(SHARED_HALF)), ')'],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', k: 0 }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.10: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem: odchylenie sumy z losowania przy niezależnych etapach różni się od rachunku o 0,1–0,25 ms
 * (typowo, ale widocznie), średnia sumy różni się od 65 ms mniej niż o 0,5 ms, a w pasie ± jedno odchylenie leży
 * od 18 do 23 z 30 dni (tests/lessons/2.10.test.ts: „przebieg domyślny”).
 */
export const DEFAULT_SEED_2_10 = 36;

const lesson: Lesson<State> = {
  id: '2.10',
  title: 'Czy rozrzuty się dodają?',
  part: 2,
  level: 'pogłębienie',
  requires: ['2.9', '1.4'],
  defaultSeed: DEFAULT_SEED_2_10,
  question: `Czas wejścia do Areny to wczytanie zasobów plus kompilacja shaderów. Zasoby trwają średnio **${msn(A.mu)}** (odchylenie standardowe ${msn(A.sd)}), shadery średnio **${msn(B.mu)}** (odchylenie ${msn(B.sd)}). Jaka jest średnia i odchylenie całego wejścia? Czy odchylenie to po prostu ${fmtInt(A.sd)} + ${fmtInt(B.sd)} = ${fmtInt(A.sd + B.sd)} ms?`,
  params: [
    {
      id: 'k',
      label: 'Korelacja etapów',
      help: 'Jak mocno zasoby i shadery zmieniają się razem: 1 — zawsze zwalniają razem, 0 — niezależne, −1 — jeden zwalnia, gdy drugi przyspiesza.',
      kind: 'slider',
      default: 0,
      min: K_SLIDER.min,
      max: K_SLIDER.max,
      step: K_SLIDER.step,
      format: (v) => kt(roundK(v)),
    },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
