/**
 * Lekcja 12.1 — Pseudoreplikacja. Milion próbek pozycji: 200 graczy × 5 sesji × 1 000 próbek.
 * Test po próbkach daje absurdalnie małe p; efekt schematu na dwóch piętrach (680,7) pokazuje, ile naprawdę
 * jest obserwacji; 1 000 światów bez różnicy — fałszywe alarmy 94% / 21% / 5%; analiza na poziomie gracza.
 */
import { ease, lerpCamera, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { variance } from '../../stats/describe';
import { welchTTest } from '../../stats/htest-two';
import {
  ALPHA, BASE, DEFAULT_SEED_X, GROUP, ICC_EXTRA, ICC_USER, P_ARENA, SAMPLES, SESSIONS, SHOWN_PER_GROUP, STREAM_DOTS, WORLDS, Z95,
  alarmCount, alarmRate, deffOf, drawDots, groupCount, iccSession, playerCount, playerShares, playerTotal, playerVar, samplesPerGroup, seNaive,
  seSessions, seTrue, sessionShares, shownPlayers, stepNo, stepWorlds, studyOf, twoPropTest, type Dot, type Study, type Worlds,
} from './model';
import {
  HIST_CAM, LEVEL_NAMES, dotsCaption, hierarchyActors, hierarchyCamera, pText, pp, roundTo, stepHistActors, tableOverlay, type ViewMode,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  study: Study;
  dots: Dot[][];
  worlds: Worlds | null;
}

// ───────────────────────────── liczby z danych (pokazane i liczone z pokazanych) ─────────────────────────────

interface Facts {
  n: number;
  x: [number, number];
  /** udziały w procentach, 2 miejsca */
  w: [number, number];
  /** różnica mocny − słaby (punkty procentowe), z dokładnych udziałów, 2 miejsca */
  d: number;
  seN: number;
  z: number;
  pN: number;
  seS: number;
  pS: number;
  seP: number;
  t: number;
  pP: number;
  lo: number;
  hi: number;
}
const factsCache = new WeakMap<Study, Facts>();
function seOf(a: number[], b: number[]): number {
  return Math.sqrt(variance(a, 1) / a.length + variance(b, 1) / b.length);
}
export function factsOf(st: Study): Facts {
  let f = factsCache.get(st);
  if (f) return f;
  const n = samplesPerGroup(st.design), x: [number, number] = [groupCount(st, 0), groupCount(st, 1)];
  const tp = twoPropTest(x[0], n, x[1], n);
  const w: [number, number] = [roundTo(tp.p0 * 100, 2), roundTo(tp.p1 * 100, 2)];
  const d = roundTo((tp.p1 - tp.p0) * 100, 2), seN = roundTo(tp.se * 100, 3);
  const ps = [playerShares(st, 0), playerShares(st, 1)], ss = [sessionShares(st, 0), sessionShares(st, 1)];
  const seP = roundTo(seOf(ps[0], ps[1]) * 100, 2), seS = roundTo(seOf(ss[0], ss[1]) * 100, 2);
  const z95 = roundTo(Z95, 2);
  f = {
    n, x, w, d, seN, z: roundTo(d / seN, 1), pN: tp.p, seS, pS: welchTTest(ss[0], ss[1]).pValue, seP, t: roundTo(d / seP, 2), pP: welchTTest(ps[0], ps[1]).pValue,
    lo: roundTo(d - z95 * seP, 2), hi: roundTo(d + z95 * seP, 2),
  };
  factsCache.set(st, f);
  return f;
}
const Z_TXT = fmtFixed(Z95, 2);
const z95 = roundTo(Z95, 2);

function claim(f: Facts): string {
  if (f.d > 0) return '„słaby sprzęt wyraźnie unika Areny”';
  if (f.d < 0) return '„słaby sprzęt wyraźnie częściej siedzi w Arenie”';
  return '„sprzęt nie zmienia czasu w Arenie”';
}

// ───────────────────────────── kotwice (bez losowania) ─────────────────────────────

const DEFF = deffOf(BASE);
const DEFF_SHOWN = roundTo(DEFF, 1);
const N_GROUP = samplesPerGroup(BASE);
const R_S = roundTo(iccSession(BASE), 2);
const SE_N = roundTo(seNaive(BASE) * 100, 3);
const SE_S = roundTo(seSessions(BASE) * 100, 2);
const SE_T = roundTo(seTrue(BASE) * 100, 2);
const VP = roundTo(playerVar(BASE), 4);
const SD_P = roundTo(Math.sqrt(VP), 3);
const PART_S = roundTo((1 - ICC_USER) * ICC_EXTRA, 2);
const PART_E = roundTo((1 - ICC_USER) * (1 - ICC_EXTRA), 2);
const RATE = [0, 1, 2].map((l) => alarmRate(BASE, l as 0 | 1 | 2));
const n2 = (x: number): string => fmtFixed(x, 2);
const PLAYERS = 2 * GROUP;
const ROWS = PLAYERS * SESSIONS * SAMPLES;
const TIMES = Math.round(SE_T / SE_N);

// ───────────────────────────── scena ─────────────────────────────

const setup = (env: Env): State => {
  const study = studyOf(env);
  return { phase: 0, study, dots: drawDots(study, env.rng(STREAM_DOTS)), worlds: null };
};

/** Dwaj pokazani gracze: najniższy i najwyższy udział w Arenie. */
function extremes(st: Study): [number, number] {
  const shares = shownPlayers(st.design).map((i) => playerCount(st, i) / playerTotal(st));
  let lo = 0, hi = 0;
  shares.forEach((v, c) => { if (v < shares[lo]) lo = c; if (v > shares[hi]) hi = c; });
  return [lo, hi];
}
function sessionRange(st: Study, c: number): [number, number] {
  const i = shownPlayers(st.design)[c], k = st.design.sessions;
  const xs = st.counts.slice(i * k, (i + 1) * k).map((v) => v / st.design.samples);
  return [Math.min(...xs), Math.max(...xs)];
}
const grp = (c: number): string => (c < SHOWN_PER_GROUP ? 'słaby' : 'mocny');

function overlays(s: State): OverlaySpec[] {
  const f = factsOf(s.study);
  if (s.phase === 1) {
    return [tableOverlay('odruch', 'Każda próbka osobno', ['próbek', 'w Arenie'], [
      ['słaby sprzęt', fmtInt(f.n), fmtPct(f.w[0] / 100, 2)], ['mocny sprzęt', fmtInt(f.n), fmtPct(f.w[1] / 100, 2)], ['test dwóch odsetków', `z = ${fmtFixed(f.z, 1)}`, pText(f.pN)],
    ])];
  }
  if (s.phase === 3) {
    const [a, b] = extremes(s.study);
    const row = (c: number): [string, string, string] => {
      const i = shownPlayers(s.study.design)[c], [lo, hi] = sessionRange(s.study, c);
      return [`gracz ${c + 1} (${grp(c)})`, fmtPct(playerCount(s.study, i) / playerTotal(s.study), 1), `${fmtPct(lo, 1)} – ${fmtPct(hi, 1)}`];
    };
    return [tableOverlay('dwaj', 'Udział próbek w Arenie', ['cały gracz', 'jego sesje'], [row(a), row(b)])];
  }
  if (s.phase === 4) return [tableOverlay('bledy', 'Błąd różnicy grup (punkty procentowe)', ['błąd'], [['naiwny (każda próbka osobno)', fmtFixed(SE_N, 3)], ['prawdziwy (z rozrzutu graczy)', n2(SE_T)]])];
  if (s.phase === 6) {
    const sd = (g: 0 | 1): string => fmtPct(Math.sqrt(variance(playerShares(s.study, g), 1)), 1);
    return [tableOverlay('gracze', 'Jeden udział na gracza', ['słaby', 'mocny'], [
      ['graczy', fmtInt(GROUP), fmtInt(GROUP)], ['średni udział', fmtPct(f.w[0] / 100, 2), fmtPct(f.w[1] / 100, 2)], ['odchylenie udziałów', sd(0), sd(1)],
    ])];
  }
  if (s.phase === 7) {
    return [tableOverlay('jednostka', 'Pytanie → jednostka analizy', ['jednostka', 'dlaczego'], [
      ['sprzęt a czas w Arenie', 'gracz', 'sprzęt należy do gracza'],
      ['oświetlenie losowane przy starcie sesji', 'sesja', 'to sesję losowano'],
      ['nowy serwer od danego dnia', 'dzień', 'warunki wspólne dla całego dnia'],
    ])];
  }
  if (s.phase === 8) {
    return [tableOverlay('trzy', 'Te same dane, trzy testy (błąd w punktach procentowych)', ['jednostek', 'błąd', 'p'], [
      [LEVEL_NAMES[0], fmtInt(PLAYERS * SESSIONS * SAMPLES), fmtFixed(f.seN, 3), pText(f.pN).replace(/^p (= )?/, '')],
      [LEVEL_NAMES[1], fmtInt(PLAYERS * SESSIONS), n2(f.seS), pText(f.pS).replace(/^p (= )?/, '')],
      [LEVEL_NAMES[2], fmtInt(PLAYERS), n2(f.seP), pText(f.pP).replace(/^p (= )?/, '')],
    ])];
  }
  return [];
}

const CAPTIONS: Record<number, string> = {
  2: 'Piętro 1: słupek = sesja, jego wysokość = udział jej próbek w Arenie. Piętro 2: kula = gracz.',
  3: 'Kępki próbek wiszą na jednej sesji, a sesje — na jednym graczu.',
  5: `Słupki: ile z ${fmtInt(WORLDS)} światów bez różnicy dało daną różnicę (punkty procentowe). Pomarańczowe — test ogłosił różnicę (fałszywy alarm), niebieskie — uznał ją za przypadek. Niebieski pas — granica testu. Symulacja losuje udziały graczy i sesji z dzwonu o tych samych rozrzutach co model.`,
  6: 'Kula gracza niesie teraz jedną liczbę: jego udział w Arenie.',
};

function sceneAt(s: State, env: Env, lift: number, histCount: number | null): SceneSpec {
  const mode = String(env.params.widok ?? 'ukos') as ViewMode;
  const [a, b] = extremes(s.study);
  const actors = hierarchyActors(s.study, s.dots, { lift, dim: s.phase === 5, focus: s.phase === 3 ? [a, b] : undefined, playersLit: s.phase === 6, top: mode === 'gora' });
  if (s.worlds && histCount !== null && s.phase === 5) actors.push(...stepHistActors(s.worlds, histCount));
  const camera = s.phase === 5 ? HIST_CAM : hierarchyCamera(mode);
  return { camera, actors, overlays: overlays(s), caption: CAPTIONS[s.phase] ?? dotsCaption() };
}
const view = (s: State, env: Env): SceneSpec => sceneAt(s, env, s.phase >= 2 ? 1 : 0, s.worlds ? WORLDS : null);

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_UNITS = '12.1-p-jednostki';
const predictUnits: PredictTask = {
  kind: 'predykcja', id: PREDICT_UNITS, title: 'ile niezależnych jednostek',
  prompt: `W danych jest ${fmtInt(ROWS)} próbek pozycji: ${fmtInt(PLAYERS)} graczy × ${fmtInt(SESSIONS)} sesji × ${fmtInt(SAMPLES)} próbek. **Ile niezależnych jednostek jest w tych danych?**`,
  input: { type: 'number', min: 1, max: 1_000_000, step: 1 },
  hints: [
    'Zapytaj, co trafia do danych niezależnie od reszty: próbka, sesja czy gracz?',
    'Kolejne sekundy jednej sesji zależą od siebie, a sesje jednego gracza dzielą jego upodobania.',
    `Gracze przychodzą do danych niezależnie, więc jednostek jest tyle, ilu graczy: ${fmtInt(GROUP)} + ${fmtInt(GROUP)} = ${fmtInt(PLAYERS)}.`,
  ],
  explanation: `Niezależnych jednostek jest ${fmtInt(PLAYERS)} — tylu jest graczy. Ich sesje i próbki nie są od siebie niezależne.`,
  reveal: (answer) => {
    const g = Number(answer);
    const truthText = `${fmtInt(PLAYERS)} graczy`;
    if (g === PLAYERS) return { truthText, verdict: 'trafione', comment: 'Tak: gracze trafiają do danych niezależnie, ich sesje i próbki — nie.' };
    if (g === GROUP) return { truthText, verdict: 'blisko', comment: `Tylu graczy ma jedna grupa; w danych są obie grupy, razem ${fmtInt(PLAYERS)}.` };
    if (g === PLAYERS * SESSIONS) return { truthText, verdict: 'daleko', comment: 'To liczba sesji. Sesje jednego gracza dzielą jego upodobania, więc nie są niezależne.' };
    if (g >= PLAYERS * SESSIONS * SAMPLES / 10) return { truthText, verdict: 'daleko', comment: 'To liczba wierszy, nie obserwacji. Próbki jednej sesji są do siebie podobne.' };
    return { truthText, verdict: 'daleko', comment: 'Niezależnie trafiają do danych gracze — każdy przyszedł sam. Ich sesje i próbki zależą od nich.' };
  },
  samples: { correct: PLAYERS, wrong: PLAYERS * SESSIONS * SAMPLES },
};

export const PREDICT_ALARMS = '12.1-p-alarmy';
const predictAlarms: PredictTask = {
  kind: 'predykcja', id: PREDICT_ALARMS, title: 'fałszywe alarmy po próbkach',
  prompt: 'Sprzęt nie ma żadnego wpływu na Arenę. To samo badanie powtarzamy wiele razy i za każdym razem liczymy test dwóch odsetków na próbkach, na poziomie 0,05. **W ilu na 100 takich światów test ogłosi różnicę?**',
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)} na 100` },
  hints: [
    `Poziom ${fmtNum(ALPHA)} obiecuje ${fmtInt(ALPHA * 100)} alarmów na 100 — ale tylko wtedy, gdy obserwacje są niezależne.`,
    `Test po próbkach zakłada błąd ok. ${fmtInt(TIMES)} razy mniejszy od prawdziwego, więc jego granica „przypadku” jest bardzo wąska.`,
    `Granica testu to ${Z_TXT} × ${fmtFixed(SE_N, 3)} = ${fmtFixed(roundTo(z95 * SE_N, 2), 2)} punktu procentowego, a typowy rozrzut różnicy w świecie bez różnicy to ${n2(SE_T)}. Prawie każdy świat wypada poza granicę: ok. ${fmtInt(Math.round(RATE[0] * 100))} na 100.`,
  ],
  explanation: `Ok. ${fmtInt(Math.round(RATE[0] * 100))} na 100 — test po próbkach alarmuje prawie zawsze, choć różnicy nie ma.`,
  reveal: (answer, state) => {
    const g = Number(answer), w = (state as State).worlds;
    const truth = Math.round(RATE[0] * 100);
    const sim = w ? ` (w tym losowaniu ${fmtPct(alarmCount(w, 0) / w.done, 1)})` : '';
    const truthText = `ok. ${fmtInt(truth)} na 100${sim}`;
    if (g <= 10) return { truthText, verdict: 'daleko', comment: `Obietnica ${fmtInt(ALPHA * 100)} na 100 działa tylko przy niezależnych obserwacjach. Tu test liczy ${fmtInt(ROWS)} próbek tam, gdzie jest ${fmtInt(PLAYERS)} graczy.` };
    if (Math.abs(g - truth) <= 5) return { truthText, verdict: 'trafione', comment: 'Tak: przy liczeniu po próbkach fałszywy alarm jest regułą, nie wyjątkiem.' };
    if (g >= 70) return { truthText, verdict: 'blisko', comment: 'Dobry kierunek. Granica testu jest tak wąska, że poza nią wypada prawie każdy świat.' };
    return { truthText, verdict: 'daleko', comment: `Granica testu po próbkach jest ok. ${fmtInt(TIMES)} razy za wąska, więc za przypadek uznaje tylko maleńki środek wyników.` };
  },
  samples: { correct: Math.round(RATE[0] * 100), wrong: 5 },
};

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): { label: string; value: number; text: string; tag?: string } => ({ label, value, text, tag });

function deffFormulas(): LiveFormula[] {
  const nEff = roundTo(N_GROUP / DEFF_SHOWN, 1);
  return [
    { result: term('efekt schematu', DEFF_SHOWN, fmtFixed(DEFF_SHOWN, 1)), expr: ['1', '+', term('próbek w sesji − 1', SAMPLES - 1, fmtInt(SAMPLES - 1)), '×', term('korelacja w sesji', R_S, n2(R_S)), '+',
      term('sesji gracza − 1', SESSIONS - 1, fmtInt(SESSIONS - 1)), '×', term('próbek w sesji', SAMPLES, fmtInt(SAMPLES)), '×', term('korelacja w graczu', ICC_USER, n2(ICC_USER))] },
    { result: term('efektywna liczebność na grupę', nEff, fmtFixed(nEff, 1)), expr: [term('próbek w grupie', N_GROUP, fmtInt(N_GROUP)), '/', term('efekt schematu', DEFF_SHOWN, fmtFixed(DEFF_SHOWN, 1))] },
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const CONTROLS = ['widok'];
const steps: Array<Step<State>> = [
  {
    id: 'pytanie', title: 'Pytanie i odruchowy rachunek', controls: CONTROLS,
    what: (s) => {
      const f = factsOf(s.study);
      return `Liczymy tak, jakby każda próbka była osobną obserwacją. Słaby sprzęt: ${fmtInt(f.x[0])} z ${fmtInt(f.n)} próbek w Arenie, czyli ${fmtPct(f.w[0] / 100, 2)}. Mocny: ${fmtInt(f.x[1])} z ${fmtInt(f.n)}, czyli ${fmtPct(f.w[1] / 100, 2)}. Test dwóch odsetków dzieli różnicę przez błąd liczony z ${fmtInt(2 * f.n)} próbek: ${fmtFixed(f.d, 2)} / ${fmtFixed(f.seN, 3)} = ${fmtFixed(f.z, 1)}, ${pText(f.pN)}.`;
    },
    why: `Tak liczy każde narzędzie, któremu podamy surową tabelę pozycji. Wynik wygląda na pewny. W kroku ${stepNo('hierarchia')} sprawdzimy, czy te próbki to naprawdę ${fmtInt(ROWS)} niezależnych obserwacji.`,
    formulas: (s) => {
      const f = factsOf(s.study);
      return [
        { result: term('udział słabego sprzętu', f.w[0] / 100, fmtPct(f.w[0] / 100, 2)), expr: [term('próbki w Arenie', f.x[0], fmtInt(f.x[0]), 'w-arenie'), '/', term('wszystkie próbki', f.n, fmtInt(f.n))] },
        { result: term('udział mocnego sprzętu', f.w[1] / 100, fmtPct(f.w[1] / 100, 2)), expr: [term('próbki w Arenie', f.x[1], fmtInt(f.x[1]), 'w-arenie'), '/', term('wszystkie próbki', f.n, fmtInt(f.n))] },
        { result: term('miara testu z', f.z, fmtFixed(f.z, 1)), expr: [term('różnica (punkty procentowe)', f.d, fmtFixed(f.d, 2)), '/', term('błąd z próbek (punkty procentowe)', f.seN, fmtFixed(f.seN, 3))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'hierarchia', title: 'Hierarchia: próbka → sesja → gracz', controls: CONTROLS, predict: predictUnits,
    what: `Kropki unoszą się do swoich sesji, a sesje do swoich graczy: ${fmtInt(PLAYERS)} × ${fmtInt(SESSIONS)} × ${fmtInt(SAMPLES)} = ${fmtInt(PLAYERS * SESSIONS * SAMPLES)} próbek (graczy × sesji × próbek). Takie dane, w których pomiary należą do grup, a grupy do większych grup, to [[dane zagnieżdżone]] (nested data). Do danych niezależnie trafiają gracze — każdy przyszedł sam. Sesje i próbki jednego gracza już nie: dzielą jego upodobania. Niezależnych jednostek jest więc ${fmtInt(PLAYERS)}.`,
    why: 'Szukamy poziomu, na którym wiersze są od siebie niezależne. Tylko takie wiersze wolno liczyć jako osobne obserwacje.',
    formulas: () => [{ result: term('próbek', PLAYERS * SESSIONS * SAMPLES, fmtInt(PLAYERS * SESSIONS * SAMPLES)), expr: [term('graczy', PLAYERS, fmtInt(PLAYERS), 'gracz'), '×', term('sesji gracza', SESSIONS, fmtInt(SESSIONS), 'sesja'), '×', term('próbek w sesji', SAMPLES, fmtInt(SAMPLES))] }],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 3, lead: 'Kropki unoszą się do swoich sesji, sesje do swoich graczy.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(next, env, ease(t), null)),
    },
  },
  {
    id: 'podobienstwo', title: 'Podobieństwo na dwóch piętrach', controls: CONTROLS,
    what: (s) => {
      const [a, b] = extremes(s.study);
      const one = (c: number): string => {
        const i = shownPlayers(s.study.design)[c], [lo, hi] = sessionRange(s.study, c);
        return `gracz ${c + 1} (${grp(c)} sprzęt) ma w Arenie ${fmtPct(playerCount(s.study, i) / playerTotal(s.study), 1)} próbek, a jego sesje od ${fmtPct(lo, 1)} do ${fmtPct(hi, 1)}`;
      };
      return `Wyróżniamy dwóch z ${fmtInt(2 * SHOWN_PER_GROUP)} pokazanych graczy: ${one(a)}; ${one(b)}. Próbki jednej sesji mówią podobnie: [[korelacja wewnątrzgrupowa]] (intraclass correlation) w sesji wynosi ${n2(ICC_USER)} + ${n2(1 - ICC_USER)} × ${n2(ICC_EXTRA)} = ${n2(R_S)}. Sesje jednego gracza też mówią podobnie: korelacja w graczu ${n2(ICC_USER)}. [[efekt schematu]] (design effect) z lekcji 5.8 dostaje drugi składnik: efekt schematu = 1 + (próbek w sesji − 1) × korelacja w sesji + (sesji gracza − 1) × próbek w sesji × korelacja w graczu = 1 + ${fmtInt(SAMPLES - 1)} × ${n2(R_S)} + ${fmtInt(SESSIONS - 1)} × ${fmtInt(SAMPLES)} × ${n2(ICC_USER)} = ${fmtFixed(DEFF_SHOWN, 1)}. [[efektywna liczebność]] (effective sample size) = ${fmtInt(N_GROUP)} / ${fmtFixed(DEFF_SHOWN, 1)} = ${fmtFixed(roundTo(N_GROUP / DEFF_SHOWN, 1), 1)} na grupę.`;
    },
    why: `W lekcji 5.8 wzór miał jeden składnik: podobieństwo próbek jednej sesji. Tu drugi składnik, sesje tego samego gracza, jest nawet większy. ${fmtInt(N_GROUP)} próbek grupy waży tyle, co ${fmtFixed(roundTo(N_GROUP / DEFF_SHOWN, 1), 1)} niezależnych. W kroku ${stepNo('blad')} zobaczymy, co to robi z błędem.`,
    formulas: () => deffFormulas(),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'blad', title: 'Ile wart jest naiwny błąd', controls: CONTROLS,
    what: `Błąd naiwny traktuje każdą próbkę jako osobną obserwację: błąd naiwny = 100 × √(${fmtNum(P_ARENA)} × ${fmtNum(1 - P_ARENA)} × 2 / ${fmtInt(N_GROUP)}) = ${pp(SE_N, 3)}; ${fmtNum(P_ARENA)} to typowy udział próbek w Arenie (ok. ${fmtPct(P_ARENA, 0)}). Prawdziwy błąd liczymy z rozrzutu udziałów graczy. [[wariancja]] (variance) udziału jednego gracza = ${fmtNum(P_ARENA * (1 - P_ARENA))} × (${n2(ICC_USER)} + ${n2(PART_S)} / ${fmtInt(SESSIONS)} + ${n2(PART_E)} / ${fmtInt(SESSIONS * SAMPLES)}) = ${fmtFixed(VP, 4)}, czyli odchylenie √${fmtFixed(VP, 4)} = ${fmtFixed(SD_P, 3)} (${pp(SD_P * 100, 1)}). Tu ${n2(ICC_USER)} to część wspólna dla wszystkich sesji gracza, ${n2(1 - ICC_USER)} × ${n2(ICC_EXTRA)} = ${n2(PART_S)} zmienia się z sesji na sesję (uśrednia się po ${fmtInt(SESSIONS)} sesjach), a ${n2(1 - ICC_USER)} × ${n2(1 - ICC_EXTRA)} = ${n2(PART_E)} to szum pojedynczych próbek. Prawdziwy błąd = 100 × √(2 × ${fmtFixed(VP, 4)} / ${fmtInt(GROUP)}) = ${pp(SE_T, 2)}. To ${n2(SE_T)} / ${fmtFixed(SE_N, 3)} = ${fmtInt(TIMES)} razy więcej, czyli pierwiastek z efektu schematu (√${fmtFixed(DEFF_SHOWN, 1)} ≈ ${fmtFixed(Math.sqrt(DEFF), 1)}).`,
    why: `Test z kroku ${stepNo('pytanie')} dzielił różnicę przez błąd naiwny. Prawdziwy błąd jest ${fmtInt(TIMES)} razy większy, więc i miara testu powinna być tyle razy mniejsza. Stąd absurdalnie małe p.`,
    formulas: () => [
      { result: term('błąd naiwny (punkty procentowe)', SE_N, fmtFixed(SE_N, 3)), expr: ['100 × √(', term('0,4 × 0,6', P_ARENA * (1 - P_ARENA), fmtNum(P_ARENA * (1 - P_ARENA))), '× 2 /', term('próbek w grupie', N_GROUP, fmtInt(N_GROUP)), ')'] },
      { result: term('prawdziwy błąd (punkty procentowe)', SE_T, n2(SE_T)), expr: ['100 × √(2 ×', term('wariancja udziału gracza', VP, fmtFixed(VP, 4), 'gracz'), '/', term('graczy w grupie', GROUP, fmtInt(GROUP)), ')'] },
      { result: term('ile razy za mały', Math.round(SE_T / SE_N), fmtInt(Math.round(SE_T / SE_N))), expr: [term('prawdziwy błąd', SE_T, n2(SE_T)), '/', term('błąd naiwny', SE_N, fmtFixed(SE_N, 3))] },
    ],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'swiaty', title: `Świat bez różnicy, ${fmtInt(WORLDS)} razy`, predict: predictAlarms,
    what: (s) => {
      const w = s.worlds!;
      const sim = (l: 0 | 1 | 2): string => fmtPct(alarmCount(w, l) / w.done, 1);
      return `Sprzęt nie ma tu wpływu na Arenę. To samo badanie (${fmtInt(PLAYERS)} graczy × ${fmtInt(SESSIONS)} sesji × ${fmtInt(SAMPLES)} próbek) powtarzamy ${fmtInt(WORLDS)} razy i każdy wynik testujemy trzema sposobami. Test po próbkach uznaje za przypadek tylko różnice do ${Z_TXT} × ${fmtFixed(SE_N, 3)} = ${fmtFixed(roundTo(z95 * SE_N, 2), 2)} punktu procentowego, po sesjach do ${Z_TXT} × ${n2(SE_S)} = ${n2(roundTo(z95 * SE_S, 2))}, po graczach do ${Z_TXT} × ${n2(SE_T)} = ${n2(roundTo(z95 * SE_T, 2))}. A typowy rozrzut różnicy w świecie bez różnicy to ${pp(SE_T, 2)}. [[fałszywy alarm|Fałszywe alarmy]] ze wzoru: po próbkach ${fmtPct(RATE[0], 1)}, po sesjach ${fmtPct(RATE[1], 1)}, po graczach ${fmtPct(RATE[2], 1)}. W tym losowaniu: ${sim(0)}, ${sim(1)} i ${sim(2)}. To [[pseudoreplikacja]] (pseudoreplication): traktowanie powtórzonych pomiarów tej samej jednostki jak niezależnych powtórzeń.`;
    },
    why: `Fałszywy alarm nie zdarza się tu „czasem” — przy liczeniu po próbkach jest regułą. Zagregowanie do sesji pomaga tylko częściowo, bo sesje jednego gracza też są podobne. W kroku ${stepNo('gracze')} liczymy na właściwym poziomie.`,
    formulas: () => [
      { result: term('granica testu po próbkach', roundTo(z95 * SE_N, 2), fmtFixed(roundTo(z95 * SE_N, 2), 2)), expr: [term('1,96 (19 z 20)', z95, Z_TXT), '×', term('błąd naiwny', SE_N, fmtFixed(SE_N, 3))] },
      { result: term('granica testu po sesjach', roundTo(z95 * SE_S, 2), n2(roundTo(z95 * SE_S, 2))), expr: [term('1,96 (19 z 20)', z95, Z_TXT), '×', term('błąd z sesji', SE_S, n2(SE_S), 'sesja')] },
      { result: term('granica testu po graczach', roundTo(z95 * SE_T, 2), n2(roundTo(z95 * SE_T, 2))), expr: [term('1,96 (19 z 20)', z95, Z_TXT), '×', term('błąd z graczy', SE_T, n2(SE_T), 'gracz')] },
    ],
    apply: (s, env) => {
      const next: State = { ...s, phase: 5, worlds: stepWorlds(env) };
      // części klatek niezależne od t (przygaszona hierarchia, histogramy) liczymy raz tutaj — pamięć podręczna sceny
      sceneAt(next, env, 1, 0);
      sceneAt(next, env, 1, WORLDS);
      return next;
    },
    animate: {
      duration: 4, lead: 'Powtarzamy badanie w świecie bez różnicy i liczymy alarmy trzech testów.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const sc = sceneAt(next, env, 1, Math.floor(ease(phase(t, 0.25, 1)) * WORLDS)), before = view(prev, env), p = ease(phase(t, 0, 0.25));
        // podpisy pięter gasną razem z ruchem kamery (na scenie histogramów ich nie ma)
        const fading = before.actors.filter((a) => a.id === 'podpisy-pieter' && p < 1).map((a) => (a.kind === 'labels' ? { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * (1 - p) })) } : a));
        return { ...sc, actors: [...sc.actors, ...fading], camera: lerpCamera(before.camera, HIST_CAM, p) };
      },
    },
  },
  {
    id: 'gracze', title: 'Analiza na właściwym poziomie', controls: CONTROLS,
    what: (s) => {
      const f = factsOf(s.study), i = shownPlayers(s.study.design)[0], c = playerCount(s.study, i), tot = playerTotal(s.study);
      return `Każdego gracza zamieniamy na jedną liczbę — to [[agregacja]] (aggregation): udział gracza w Arenie = próbki gracza w Arenie / wszystkie próbki gracza. Gracz 1: ${fmtInt(c)} / ${fmtInt(tot)} = ${fmtPct(c / tot, 1)}. Sesje mają równą długość, więc to także średnia z jego sesji. Potem test na ${fmtInt(PLAYERS)} liczbach (t Welcha): różnica ${pp(f.d, 2)}, błąd z rozrzutu graczy ${pp(f.seP, 2)}, miara testu ${fmtFixed(f.d, 2)} / ${n2(f.seP)} = ${n2(f.t)}, ${pText(f.pP)}.`;
    },
    why: `Ta sama różnica, uczciwa niepewność: błąd liczymy z rozrzutu ${fmtInt(PLAYERS)} graczy, czyli jednostek, które naprawdę są niezależne. Wzór z kroku ${stepNo('blad')} przewidywał błąd ${pp(SE_T, 2)}; tu policzyliśmy go z danych.`,
    formulas: (s) => {
      const f = factsOf(s.study);
      return [{ result: term('miara testu t', f.t, n2(f.t)), expr: [term('różnica (punkty procentowe)', f.d, fmtFixed(f.d, 2)), '/', term('błąd z graczy (punkty procentowe)', f.seP, n2(f.seP), 'gracz')] }];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'jednostka', title: 'Jak wybrać jednostkę', controls: CONTROLS,
    what: '[[jednostka analizy]] (unit of analysis) to poziom, który spełnia trzy warunki. (a) Na nim różni się porównywana cecha: sprzęt należy do gracza. (b) Z niego chcemy uogólniać: na graczy, nie na ich sekundy. (c) Ten poziom losowano albo on trafia do danych niezależnie. Tabela na scenie pokazuje trzy pytania i ich jednostki.',
    why: 'Jedna reguła na każdą tabelę telemetrii: zanim policzysz błąd, zapytaj, czego dotyczy pytanie i co trafiło do danych niezależnie.',
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: CONTROLS,
    what: (s) => {
      const f = factsOf(s.study);
      const ci = `${n2(f.d)} − ${Z_TXT} × ${n2(f.seP)} = ${n2(f.lo)} i ${n2(f.d)} + ${Z_TXT} × ${n2(f.seP)} = ${n2(f.hi)}`;
      const head = `Danych jest ${fmtInt(PLAYERS * SESSIONS * SAMPLES)} wierszy, ale ${fmtInt(PLAYERS)} obserwacji. Granice [[przedział ufności|przedziału ufności]] (confidence interval) różnicy: ${ci}.`;
      if (f.lo > 0) return `${head} Cały przedział leży powyżej zera (${pText(f.pP)}). Raport: „Słaby sprzęt spędza w Arenie mniej czasu: o ${fmtFixed(f.lo, 1)} do ${pp(f.hi, 1)} udziału próbek”.`;
      if (f.hi < 0) return `${head} Cały przedział leży poniżej zera (${pText(f.pP)}). Raport: „Słaby sprzęt spędza w Arenie więcej czasu: o ${fmtFixed(-f.hi, 1)} do ${pp(-f.lo, 1)} udziału próbek”.`;
      return `${head} Różnica ${pp(f.d, 2)} mieści się w zwykłej zmienności między graczami (${pText(f.pP)}). Raport: „Nie widać, żeby sprzęt zmieniał czas w Arenie; dane wykluczają tylko, że słaby sprzęt bywa w Arenie rzadziej o więcej niż ok. ${pp(f.hi, 1)} albo częściej o więcej niż ok. ${pp(-f.lo, 1)}”.`;
    },
    why: 'Zdanie gotowe do raportu: odpowiada na pytanie zespołu i mówi, jak dużych różnic dane nie wykluczają. Kolejne lekcje części 12 liczą niepewność tak samo — po graczach albo po sesjach.',
    formulas: (s) => {
      const f = factsOf(s.study);
      const part = (sign: '−' | '+', r: number, label: string): LiveFormula => ({
        result: term(label, r, n2(r), 'wynik'), expr: [term('różnica', f.d, n2(f.d)), sign, term('1,96 (19 z 20)', z95, Z_TXT), '×', term('błąd z graczy', f.seP, n2(f.seP), 'gracz')],
      });
      return [part('−', f.lo, 'dolna granica'), part('+', f.hi, 'górna granica')];
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '12.1',
  title: 'Milion próbek pozycji — ile to naprawdę obserwacji?',
  part: 12,
  level: 'rdzeń',
  requires: ['5.8'],
  defaultSeed: DEFAULT_SEED_X,
  question: (s) => {
    const f = factsOf(s.study);
    return `Zespół sprzętu pyta: „Czy gracze na słabym sprzęcie spędzają w Arenie mniej czasu niż na mocnym?”. Z tygodnia jest ${fmtInt(PLAYERS * SESSIONS * SAMPLES)} próbek pozycji: ${fmtInt(PLAYERS)} graczy (${fmtInt(GROUP)} ze słabym, ${fmtInt(GROUP)} z mocnym sprzętem), każdy grał ${fmtInt(SESSIONS)} sesji, a z każdej sesji jest ${fmtInt(SAMPLES)} próbek (zapis co sekundę, ok. ${fmtInt(Math.round(SAMPLES / 60))} minut). W Arenie leży ${fmtPct(f.w[0] / 100, 2)} próbek słabego sprzętu i ${fmtPct(f.w[1] / 100, 2)} mocnego. Test na próbkach daje ${pText(f.pN)}${f.pN < 0.05 ? `, więc raport ma brzmieć ${claim(f)}` : ''}. Ile naprawdę obserwacji jest w tych danych i co z tego wynika?`;
  },
  params: [{ id: 'widok', label: 'Widok', kind: 'choice', default: 'ukos', options: [{ value: 'ukos', label: 'ukośnie' }, { value: 'gora', label: 'z góry' }, { value: 'bok', label: 'z boku' }] }],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;

/** Dla testów: stan po kroku 5 z ziarna domyślnego. */
export const defaultWorlds = (): Worlds => stepWorlds(makeEnv(DEFAULT_SEED_X, {}));
