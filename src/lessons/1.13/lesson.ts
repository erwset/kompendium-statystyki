/**
 * LEKCJA 1.13 „Średnia ważona i średnia ze średnich” (specyfikacja: docs/specs/1.13.md).
 *
 * Układ plików: model.ts — stałe i czyste obliczenia; scene.ts — belka, klocki, znaczniki, tabela;
 * lesson.ts — stan, osiem kroków i obraz (ten plik); sandbox/traps/tasks/sheet — pozostałe zakładki.
 *
 * Stan = faza + surowe próbki (czas klatki i numer sesji każdej z 1400 próbek, także drugiej sesji Ali).
 * Liczby próbek, sumy i średnie sesji liczy się z próbek; wszystkie teksty — z nich i ze stałych model.ts.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Env, FormulaTerm, FormulaToken, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALL_SESSIONS,
  AXIS_MS,
  GUESS_HIT,
  GUESS_NEAR,
  PLAYERS,
  PLAYERS_GEN,
  PLAYER_HW,
  SESSIONS,
  STREAM_SAMPLES,
  drawSamples,
  playersOf,
  sessionSums,
  sessionWeights,
  type Mode,
  type PlayerAgg,
  type SessionDef,
} from './model';
import { CAM, MAIN, beamActors, cornerTable, headLines, ms, probek, sesji, weightText, type BeamItem, type Marker } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | 'dane' | 'probki' | 'sesje' | 'wzor' | 'uzytkownicy' | 'druga' | 'grupy' | 'odpowiedz';

export interface State {
  phase: Phase;
  /** Czas klatki każdej próbki (ms), sesje s1…s7 po kolei. */
  times: Float64Array;
  /** Numer sesji każdej próbki (indeks w ALL_SESSIONS). */
  session: Uint8Array;
}

export const PREDICT_SESSIONS = '1.13-p-sesje';
export const PREDICT_SECOND = '1.13-p-druga';

function setup(env: Env): State {
  const sm = drawSamples(env.rng(STREAM_SAMPLES));
  return { phase: 'pytanie', times: sm.times, session: sm.session };
}

/** Sesje odczytane z próbek: liczba próbek, suma czasów i średnia. Druga sesja Ali tylko w fazie „druga”. */
export interface Calc {
  sessions: SessionDef[];
  sums: number[];
  players: PlayerAgg[];
  sumAll: number;
  nAll: number;
  /** Średnia po próbkach, po sesjach, po użytkownikach. */
  m: Record<Mode, number>;
}

export function calcOf(s: State, withExtra = s.phase === 'druga'): Calc {
  const count = withExtra ? ALL_SESSIONS.length : SESSIONS.length;
  const { sum, n } = sessionSums({ times: s.times, session: s.session }, ALL_SESSIONS.length);
  const sessions = ALL_SESSIONS.slice(0, count).map((d, k) => ({ ...d, n: n[k], mean: sum[k] / n[k] }));
  const sums = sum.slice(0, count);
  const players = playersOf(sessions);
  const sumAll = sums.reduce((a, b) => a + b, 0);
  const nAll = sessions.reduce((a, x) => a + x.n, 0);
  return {
    sessions,
    sums,
    players,
    sumAll,
    nAll,
    m: {
      probki: sumAll / nAll,
      sesje: sessions.reduce((a, x) => a + x.mean, 0) / sessions.length,
      uzytkownicy: players.reduce((a, g) => a + g.mean, 0) / players.length,
    },
  };
}

const MODE_NAME: Record<Mode, string> = { probki: 'po próbkach', sesje: 'po sesjach', uzytkownicy: 'po użytkownikach' };
const MODE_OF: Record<Phase, Mode | null> = {
  pytanie: null,
  dane: null,
  probki: 'probki',
  sesje: 'sesje',
  wzor: 'sesje',
  uzytkownicy: 'uzytkownicy',
  druga: 'uzytkownicy',
  grupy: 'probki',
  odpowiedz: 'probki',
};

/** Średnia z jednym miejscem po przecinku (dane kroków dają wyniki dokładne co do dziesiątej). */
const ms1 = (v: number): string => ms(v, 1);
const n1 = (v: number): string => fmtFixed(v, 1);
const tagS = (id: string): string => `sesja-${id}`;
const tagP = (p: number): string => `gracz-${p}`;
const hwText = (p: number): string => `${PLAYER_HW[p]} sprzęt`;

// ───────────────────────────── obraz ─────────────────────────────

function items(c: Calc, mode: Mode | null, orange: ReadonlySet<string>): BeamItem[] {
  const w = mode ? sessionWeights(c.sessions, mode) : c.sessions.map(() => 1);
  return c.sessions.map((x, k) => ({
    key: x.id,
    value: x.mean,
    weight: w[k],
    color: orange.has(x.id) ? 'orange' : 'blue',
    tags: ['sesje', tagS(x.id), tagP(x.player)],
    label: x.id,
    info: `sesja ${x.id}: ${PLAYERS[x.player]}, ${probek(x.n)}, średnio ${ms1(x.mean)}`,
  }));
}

/** Klocki-gracze (krok 7): pierwszy klocek gracza rośnie do masy gracza, pozostałe jego klocki znikają w nim. */
function groupItems(c: Calc): BeamItem[] {
  return c.sessions.map((x) => {
    const g = c.players.find((p) => p.player === x.player)!;
    const first = c.sessions.find((y) => y.player === x.player)!.id === x.id;
    return {
      key: x.id,
      value: g.mean,
      weight: first ? g.n : 0,
      tags: ['sesje', tagP(x.player)],
      info: `${PLAYERS[x.player]}: ${probek(g.n)}, średnio ${ms1(g.mean)}`,
    };
  });
}

type Row = { header: string; cells: string[]; tag?: string; strong?: boolean };

function sessionTable(c: Calc, mode: Mode | null, title: string): ReturnType<typeof cornerTable> {
  const w = mode ? sessionWeights(c.sessions, mode) : null;
  const cols = ['próbek', 'średnia (ms)', ...(w ? ['waga'] : [])];
  const rows: Row[] = c.sessions.map((x, k) => ({ header: `${x.id} (${PLAYERS[x.player]})`, cells: [fmtInt(x.n), n1(x.mean), ...(w ? [weightText(w[k])] : [])], tag: tagS(x.id) }));
  const sumW = w ? w.reduce((a, b) => a + b, 0) : 0;
  rows.push({ header: 'razem', cells: [fmtInt(c.nAll), '', ...(w ? [weightText(sumW)] : [])], tag: 'sesje', strong: true });
  return cornerTable(title, cols, rows);
}

function tableFor(s: State, c: Calc): ReturnType<typeof cornerTable> {
  switch (s.phase) {
    case 'pytanie':
    case 'dane':
      return sessionTable(c, null, 'sesje i ich próbki');
    case 'wzor': {
      const wp = sessionWeights(c.sessions, 'probki');
      const ws = sessionWeights(c.sessions, 'sesje');
      const rows: Row[] = c.sessions.map((x, k) => ({ header: `${x.id} (${PLAYERS[x.player]})`, cells: [n1(x.mean), weightText(wp[k]), weightText(ws[k])], tag: tagS(x.id) }));
      rows.push({ header: 'suma wag', cells: ['', weightText(wp.reduce((a, b) => a + b, 0)), weightText(ws.reduce((a, b) => a + b, 0))], tag: 'sesje' });
      return cornerTable('dwa zestawy wag', ['średnia (ms)', 'waga: próbki', 'waga: sesje'], rows);
    }
    case 'grupy': {
      const rows: Row[] = c.players.map((g) => ({ header: PLAYERS[g.player], cells: [fmtInt(g.sessions), fmtInt(g.n), n1(g.mean), fmtPct(g.n / c.nAll)], tag: tagP(g.player) }));
      rows.push({ header: 'razem', cells: [fmtInt(c.sessions.length), fmtInt(c.nAll), '', fmtPct(1)], tag: 'sesje' });
      return cornerTable('gracze jako grupy', ['sesji', 'próbek', 'średnia (ms)', 'udział'], rows);
    }
    case 'odpowiedz': {
      const ws = sessionWeights(c.sessions, 'sesje');
      const wu = sessionWeights(c.sessions, 'uzytkownicy');
      const rows = c.sessions.map((x, k) => ({ header: `${x.id} (${PLAYERS[x.player]})`, cells: [n1(x.mean), fmtInt(x.n), weightText(ws[k]), weightText(wu[k])], tag: tagS(x.id) }));
      return cornerTable('wagi trzech średnich', ['średnia (ms)', 'po próbkach', 'po sesjach', 'po graczach'], rows);
    }
    default: {
      const mode = MODE_OF[s.phase]!;
      return sessionTable(c, mode, `waga ${MODE_NAME[mode]}`);
    }
  }
}

const ORANGE: Partial<Record<Phase, string[]>> = { probki: ['s1'], druga: ['s7'] };

function markersFor(s: State, c: Calc): Marker[] {
  const mk = (mode: Mode, row: number, text?: string): Marker => ({ key: mode, value: c.m[mode], text: text ?? `${MODE_NAME[mode]}: ${ms1(c.m[mode])}`, row, tags: [`m-${mode}`] });
  switch (s.phase) {
    case 'sesje':
    case 'wzor':
      return [mk('probki', 0)];
    case 'uzytkownicy':
      return [mk('probki', 0), mk('sesje', 1)];
    case 'grupy':
      return [mk('uzytkownicy', 0, `średnia ze średnich graczy: ${ms1(c.m.uzytkownicy)}`)];
    case 'odpowiedz': {
      const order = (['sesje', 'uzytkownicy', 'probki'] as Mode[]).slice().sort((a, b) => c.m[a] - c.m[b]);
      const q: Record<Mode, string> = { probki: 'przeciętna sekunda gry', sesje: 'przeciętna sesja', uzytkownicy: 'przeciętny gracz' };
      return order.map((m, i) => mk(m, i, `${ms1(c.m[m])}: ${q[m]}`));
    }
    default:
      return [];
  }
}

const HEAD: Record<Phase, string> = {
  pytanie: 'sześć sesji z jednego dnia w Arenie',
  dane: 'sześć sesji z jednego dnia w Arenie',
  probki: 'ważenie po próbkach: każda próbka to jeden głos',
  sesje: 'ważenie po sesjach: każda sesja to jeden głos',
  wzor: 'ważenie po sesjach, obok wagi po próbkach',
  uzytkownicy: 'ważenie po użytkownikach: każdy gracz to jeden głos',
  druga: 'Ala gra drugą sesję; ważenie po użytkownikach',
  grupy: 'sesje sklejone w graczy, masa = liczba próbek',
  odpowiedz: 'trzy średnie, trzy pytania',
};

const CAPTION: Record<Phase, string> = {
  pytanie: 'Każdy klocek to jedna sesja, stoi w miejscu średniego czasu klatki tej sesji. Pod osią: czyje to sesje.',
  dane: 'Klocki tej samej wielkości: na razie nie mówimy, ile który waży. W tabeli liczba próbek każdej sesji.',
  probki: 'Pole klocka odpowiada liczbie jego próbek. Trójkąt pod belką to punkt podparcia, czyli średnia.',
  sesje: 'Wszystkie klocki tej samej wielkości: każda sesja waży tyle samo. Niski znacznik przy osi: poprzednia średnia.',
  wzor: 'Ten sam obraz co w kroku wcześniej; w tabeli dwa zestawy wag dla tej samej formuły.',
  uzytkownicy: 'Sesje jednego gracza dzielą się jego głosem: im więcej sesji, tym mniejszy każdy klocek.',
  druga: 'Na klocku s1 stoi s7, druga sesja Ali. W lewym górnym rogu trzy średnie przed i po.',
  grupy: 'Jeden klocek na gracza, pole ∝ liczbie jego próbek. Punkt podparcia to średnia całości.',
  odpowiedz: 'Klocki ważone próbkami; pod osią trzy średnie i pytania, na które odpowiadają.',
};

function view(s: State, env: Env): SceneSpec {
  void env;
  const c = calcOf(s);
  const mode = MODE_OF[s.phase];
  const blockItems = s.phase === 'grupy' ? groupItems(c) : items(c, mode, new Set(ORANGE[s.phase] ?? []));
  const fv = mode ? c.m[mode] : c.m.probki;
  const heads: Array<{ key: string; text: string; style?: LabelItem['style']; color?: 'accent'; tags?: string[] }> = [{ key: 'tytul', text: HEAD[s.phase] }];
  if (s.phase === 'druga') {
    const before = calcOf(s, false);
    (['probki', 'sesje', 'uzytkownicy'] as Mode[]).forEach((m) =>
      heads.push({ key: `przed-po-${m}`, text: `${MODE_NAME[m]}: ${ms(before.m[m], 2)} → ${ms(c.m[m], 2)}`, style: 'normal', tags: [`m-${m}`] }),
    );
  }
  const actors = beamActors(
    {
      layout: MAIN,
      domain: AXIS_MS,
      items: blockItems,
      fulcrum: { value: fv, opacity: mode ? 1 : 0, text: mode ? `${MODE_NAME[mode]}: ${ms1(fv)}` : undefined },
      markers: markersFor(s, c),
      groups: c.players.map((g) => ({ key: String(g.player), value: g.mean, text: PLAYERS[g.player], tags: [tagP(g.player)] })),
      axisTitle: 'czas klatki (ms)',
    },
    headLines(heads),
  );
  return {
    camera: CAM,
    actors,
    overlays: [tableFor(s, c)],
    caption: CAPTION[s.phase],
    ...(s.phase === 'druga' ? { emphasize: [tagP(0)] } : {}),
  };
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const join = (parts: FormulaToken[][], op: string): FormulaToken[] => parts.flatMap((p, i) => (i > 0 ? [op, ...p] : p));

/** suma czasów wszystkich próbek = próbek × średnia + … */
function sumFormula(c: Calc): LiveFormula {
  return {
    result: term('suma czasów wszystkich próbek (ms)', c.sumAll, fmtInt(c.sumAll), 'sesje'),
    expr: join(
      c.sessions.map((x) => [term(`próbek w ${x.id}`, x.n, fmtInt(x.n), tagS(x.id)), '×', term(`średnia ${x.id}`, x.mean, fmtNum(x.mean, 2), tagS(x.id))]),
      '+',
    ),
    note: 'Suma czasów sesji = liczba jej próbek × jej średnia, bo średnia = suma / liczba. Na ekranie suma liczona wprost z próbek wychodzi tak samo.',
  };
}

function sampleFormula(c: Calc, d = 1): LiveFormula {
  return {
    result: term('średnia po próbkach (ms)', c.m.probki, fmtFixed(c.m.probki, d), 'srednia'),
    expr: [term('suma czasów wszystkich próbek', c.sumAll, fmtInt(c.sumAll), 'sesje'), '/', term('liczba próbek', c.nAll, fmtInt(c.nAll), 'sesje')],
  };
}

function sessionSumTerm(c: Calc): FormulaTerm {
  const tot = c.sessions.reduce((a, x) => a + x.mean, 0);
  return term('suma średnich sesji', tot, fmtNum(tot, 2), 'sesje');
}

function sessionFormula(c: Calc, d = 1): LiveFormula {
  return {
    result: term('średnia po sesjach (ms)', c.m.sesje, fmtFixed(c.m.sesje, d), 'srednia'),
    expr: [sessionSumTerm(c), '/', term('liczba sesji', c.sessions.length, fmtInt(c.sessions.length), 'sesje')],
  };
}

function userFormula(c: Calc, d = 1): LiveFormula {
  const tot = c.players.reduce((a, g) => a + g.mean, 0);
  return {
    result: term('średnia po użytkownikach (ms)', c.m.uzytkownicy, fmtFixed(c.m.uzytkownicy, d), 'srednia'),
    expr: ['(', ...join(c.players.map((g) => [term(`średnia ${PLAYERS_GEN[g.player]}`, g.mean, fmtNum(g.mean, 2), tagP(g.player))]), '+'), ')', '/', term('liczba graczy', c.players.length, fmtInt(c.players.length))],
    note: `Suma średnich graczy: ${fmtNum(tot, 2)}.`,
  };
}

/** średnia ważona = (waga × wartość + …) / suma wag */
function weightedFormula(c: Calc, mode: Mode, d = 1): LiveFormula {
  const w = sessionWeights(c.sessions, mode);
  const sumW = w.reduce((a, b) => a + b, 0);
  return {
    result: term(`średnia ważona, wagi ${MODE_NAME[mode]} (ms)`, c.m[mode], fmtFixed(c.m[mode], d), 'srednia'),
    expr: [
      '(',
      ...join(
        c.sessions.map((x, k) => [term(`waga ${x.id}`, w[k], weightText(w[k]), tagS(x.id)), '×', term(`średnia ${x.id}`, x.mean, fmtNum(x.mean, 2), tagS(x.id))]),
        '+',
      ),
      ')',
      '/',
      term('suma wag', sumW, weightText(sumW)),
    ],
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

const S_MEANS = SESSIONS.map((x) => x.mean);
const S_SUM = S_MEANS.reduce((a, b) => a + b, 0);
const S_TRUTH = S_SUM / SESSIONS.length;
const P_TRUTH = SESSIONS.reduce((a, x) => a + x.n * x.mean, 0) / SESSIONS.reduce((a, x) => a + x.n, 0);
const LO = Math.min(...S_MEANS);
const HI = Math.max(...S_MEANS);

const predictSessions: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SESSIONS,
  title: 'gdzie stanie podparcie',
  prompt: 'Teraz każda sesja waży tyle samo, bez względu na liczbę próbek: sześć klocków tej samej wielkości. **Gdzie stanie punkt podparcia?** Ustaw suwak, zanim klikniesz „Dalej”.',
  input: { type: 'slider', min: AXIS_MS[0], max: AXIS_MS[1], step: 0.1, format: (v) => ms(v, 1) },
  hints: [
    'Gdy wszystkie klocki ważą tyle samo, punkt równowagi to zwykła średnia ich położeń. Położenia są w kolumnie „średnia” tabeli.',
    'Zsumuj średnie sześciu sesji i podziel przez liczbę sesji. Liczba próbek nie ma tu znaczenia.',
    `Suma średnich: ${S_MEANS.map((v) => fmtNum(v)).join(' + ')} = ${fmtNum(S_SUM)}. Średnia: ${fmtNum(S_SUM)} / ${fmtInt(SESSIONS.length)} = ${fmtFixed(S_TRUTH, 1)} ms.`,
  ],
  explanation: 'Gdy każda sesja liczy się raz, długość sesji nie ma znaczenia: każda z sześciu średnich liczy się raz. Długa sesja Ali traci przewagę, a trzy szybkie sesje Celiny ciągną wynik w lewo.',
  reveal(answer, state) {
    const c = calcOf(state as State);
    const truth = c.m.sesje;
    const g = Number(answer);
    const miss = Math.abs(g - truth);
    const verdict = miss <= GUESS_HIT + 1e-9 ? 'trafione' : miss <= GUESS_NEAR + 1e-9 ? 'blisko' : 'daleko';
    const truthText = `${ms1(truth)} (${fmtNum(c.sessions.reduce((a, x) => a + x.mean, 0), 2)} / ${fmtInt(c.sessions.length)})`;
    let comment: string;
    if (verdict === 'trafione') comment = 'Dobrze: gdy każda sesja waży tyle samo, punkt podparcia to zwykła średnia sześciu średnich sesji.';
    else if (Math.abs(g - c.m.probki) < 0.15)
      comment = `${ms1(c.m.probki)} to średnia po próbkach z poprzedniego kroku. Te same dane, ale inaczej rozdane głosy: teraz sesja Ali ma jeden głos z ${fmtInt(c.sessions.length)}, a nie ${fmtInt(c.sessions[0].n)} z ${fmtInt(c.nAll)}.`;
    else if (g > c.m.probki)
      comment = `Typ był na prawo nawet od średniej po próbkach. Środek między ${fmtNum(LO)} a ${fmtNum(HI)} ms nie jest średnią: na lewo od wyniku stoją ${sesji(c.sessions.filter((x) => x.mean < truth).length)}, na prawo ${sesji(c.sessions.filter((x) => x.mean > truth).length)}, a każda liczy się tak samo.`;
    else comment = `Średnia sześciu liczb z tabeli wynosi ${ms1(truth)}. ${g > truth ? 'Typ był za wysoki' : 'Typ był za niski'}: zsumuj średnie sesji i podziel przez ich liczbę.`;
    return { truthText, verdict, comment };
  },
  samples: { correct: Math.round(S_TRUTH * 10) / 10, wrong: Math.round(P_TRUTH * 10) / 10 },
};

const OPT_TEXT: Record<string, string> = { probki: 'po próbkach', sesje: 'po sesjach', uzytkownicy: 'po użytkownikach', wszystkie: 'zmienią się wszystkie trzy' };

const predictSecond: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SECOND,
  title: 'która średnia się nie ruszy',
  prompt: 'Ala gra drugą sesję, taką samą jak pierwsza: tyle samo próbek i ten sam średni czas klatki. **Która średnia się NIE zmieni?**',
  input: { type: 'choice', options: Object.entries(OPT_TEXT).map(([id, text]) => ({ id, text })) },
  hints: [
    'Zapytaj przy każdej średniej: kto w niej głosuje i czy przybył nowy głos?',
    'Po próbkach przybywa dużo próbek z wolną klatką, po sesjach — jedna sesja. A po użytkownikach: czy przybył gracz albo zmieniła się średnia Ali?',
    'Średnia Ali z dwóch takich samych sesji jest taka sama jak z jednej, a Ala dalej ma jeden głos. Nie zmieni się średnia po użytkownikach; dwie pozostałe przesuną się w stronę czasu klatki Ali.',
  ],
  explanation: 'Średnia po użytkownikach liczy graczy, a nie sesje ani sekundy. Druga sesja Ali nie dodaje gracza i nie zmienia jego średniej, więc wynik stoi. Pozostałe dwie średnie rosną, choć gra nie stała się wolniejsza: zmienił się tylko skład głosów.',
  reveal(answer, state) {
    const c = calcOf(state as State);
    const b = calcOf(state as State, false);
    const changes = (m: Mode): string => `${MODE_NAME[m]} ${ms(b.m[m], 2)} → ${ms(c.m[m], 2)}`;
    const truthText = `nie zmienia się średnia po użytkownikach: ${fmtList((['probki', 'sesje', 'uzytkownicy'] as Mode[]).map(changes))}`;
    const a = String(answer);
    if (a === 'uzytkownicy') return { truthText, verdict: 'trafione', comment: 'Dobrze: Ala dalej ma jeden głos i tę samą średnią, więc średnia graczy stoi w miejscu.' };
    const comment =
      a === 'wszystkie'
        ? `Kusi, bo przybyły nowe dane. Ale średnia po użytkownikach liczy graczy: Ala dalej jest jedna, a jej średnia to dalej ${ms1(c.players[0].mean)}.`
        : `Ta średnia się zmienia: ${changes(a as Mode)}. Przybyły nowe głosy — ${a === 'probki' ? probek(c.sessions[c.sessions.length - 1].n) : 'jedna sesja'} z wolną klatką.`;
    return { truthText, verdict: 'daleko', comment };
  },
  samples: { correct: 'uzytkownicy', wrong: 'wszystkie' },
};

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

/** „Celina (mocny sprzęt) — 3 sesje: 100, 100 i 100 próbek” */
function playerLine(c: Calc, p: number): string {
  const own = c.sessions.filter((x) => x.player === p);
  const last = own[own.length - 1].n;
  return `${PLAYERS[p]} (${hwText(p)}) — ${sesji(own.length)}: ${fmtList(own.map((x) => fmtInt(x.n)))} ${plural(last, 'próbka', 'próbki', 'próbek')}`;
}

/** Wagi sesji gracza po użytkownikach: „s2 i s3 po 1/2” albo „s1 = 1”. */
function playerWeights(c: Calc): string {
  const w = sessionWeights(c.sessions, 'uzytkownicy');
  return fmtList(
    c.players.map((g) => {
      const ks = c.sessions.map((x, k) => (x.player === g.player ? k : -1)).filter((k) => k >= 0);
      const same = ks.every((k) => Math.abs(w[k] - w[ks[0]]) < 1e-12);
      if (ks.length === 1) return `${c.sessions[ks[0]].id} waży ${weightText(w[ks[0]])}`;
      return same ? `${fmtList(ks.map((k) => c.sessions[k].id))} po ${weightText(w[ks[0]])}` : fmtList(ks.map((k) => `${c.sessions[k].id} ${weightText(w[k])}`));
    }),
  );
}

const dirText = (from: number, to: number): string => (to < from ? 'w lewo' : to > from ? 'w prawo' : 'nigdzie');
const shareText = (k: number, n: number): string => `${fmtInt(k)} z ${fmtInt(n)}`;

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'dane',
    title: 'Dane',
    what: (s) => {
      const c = calcOf(s);
      return `Na belce stoi ${sesji(c.sessions.length)} z jednego dnia w Arenie. Każdy klocek stoi w miejscu średniego czasu klatki swojej sesji, na razie wszystkie są tej samej wielkości. W tabeli: ile [[próbka|próbek]] (samples) ma każda sesja — próbka to jeden pomiar czasu klatki zapisany co sekundę, więc liczba próbek to też liczba sekund gry. ${c.players.map((g) => playerLine(c, g.player)).join('; ')}.`;
    },
    why: (s) => {
      const c = calcOf(s);
      return `Ten sam ruch można uśrednić na trzy sposoby: jednym głosem jest próbka, sesja albo gracz. Gracze grają tu bardzo różnie — jedna długa sesja kontra kilka krótkich — więc trzy sposoby dadzą trzy różne liczby. W następnych krokach nadamy klockom masę i sprawdzimy, gdzie belka z ${fmtCountCase(c.nAll, 'próbki', 'próbek')} jest w równowadze.`;
    },
    formulas: (s) => {
      const c = calcOf(s);
      return [
        {
          result: term('liczba próbek razem', c.nAll, fmtInt(c.nAll), 'sesje'),
          expr: join(c.sessions.map((x) => [term(`próbek w ${x.id}`, x.n, fmtInt(x.n), tagS(x.id))]), '+'),
          note: 'Najedź na składnik: podświetli się klocek sesji i jej wiersz tabeli.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'dane' }),
  },
  {
    id: 'probki',
    title: 'Średnia po próbkach',
    what: (s) => {
      const c = calcOf(s);
      const ns = c.sessions.map((x) => x.n);
      const big = c.sessions.filter((x) => x.n === Math.max(...ns)).map((x) => x.id);
      const small = c.sessions.filter((x) => x.n === Math.min(...ns)).map((x) => x.id);
      return `Każda próbka to jeden głos. Klocek dostaje masę równą liczbie swoich próbek: ${fmtList(big)} rośnie do ${fmtInt(Math.max(...ns))}, ${fmtList(small)} ${small.length > 1 ? 'mają' : 'ma'} po ${fmtInt(Math.min(...ns))}. Pole klocka odpowiada masie. Punkt podparcia staje tam, gdzie belka jest w równowadze, czyli w średniej — jak w lekcji 1.1: ${ms1(c.m.probki)}.`;
    },
    why: (s) => {
      const c = calcOf(s);
      const a = c.sessions[0];
      return `Tak liczy pulpit: zwykła średnia na tabeli próbek. To średnia „przeciętnej sekundy gry”: długa sesja ${PLAYERS_GEN[a.player]} to ${fmtInt(a.n)} sekund, więc ma ${fmtInt(a.n)} głosów z ${fmtInt(c.nAll)}. Dlatego wynik ciągnie w stronę jej ${ms1(a.mean)}. Następny krok da każdej sesji tyle samo głosów.`;
    },
    formulas: (s) => {
      const c = calcOf(s);
      return [sampleFormula(c), sumFormula(c)];
    },
    apply: (s) => ({ ...s, phase: 'probki' }),
  },
  {
    id: 'sesje',
    title: 'Średnia po sesjach',
    predict: predictSessions,
    what: (s) => {
      const c = calcOf(s);
      return `Teraz każda sesja to jeden głos, bez względu na długość. Klocki wyrównują się, a punkt podparcia jedzie ${dirText(c.m.probki, c.m.sesje)}: z ${n1(c.m.probki)} na ${ms1(c.m.sesje)}. Taka liczba to [[średnia ze średnich]] (mean of means): zwykła średnia policzona z gotowych średnich sesji.`;
    },
    why: (s) => {
      const c = calcOf(s);
      const n = c.sessions.length;
      const cel = c.sessions.filter((x) => x.player === 2).length;
      const ala = c.sessions.filter((x) => x.player === 0).length;
      return `${PLAYERS[2]} ma teraz ${shareText(cel, n)} głosów, a długa sesja ${PLAYERS_GEN[0]} — ${shareText(ala, n)}. Tak liczy raport sesji: najpierw średnia w każdej sesji, potem średnia z nich. Obie liczby wyszły z tych samych ${probek(c.nAll)}; różnią się tylko tym, ile głosów ma każda sesja. Następny krok zapisze oba rachunki jednym wzorem.`;
    },
    formulas: (s) => {
      const c = calcOf(s);
      return [
        sessionFormula(c),
        { result: sessionSumTerm(c), expr: join(c.sessions.map((x) => [term(`średnia ${x.id}`, x.mean, fmtNum(x.mean, 2), tagS(x.id))]), '+') },
      ];
    },
    apply: (s) => ({ ...s, phase: 'sesje' }),
  },
  {
    id: 'wzor',
    title: 'Jedna formuła: średnia ważona',
    what: () =>
      'Oba wyniki daje ten sam przepis: [[średnia ważona]] (weighted mean). Każdą wartość mnożymy przez jej [[waga|wagę]] (weight) — liczbę, która mówi, ile głosów ma ta wartość. Iloczyny sumujemy i dzielimy przez sumę wag. W tabeli stoją obok siebie dwa zestawy wag: liczby próbek i same jedynki.',
    why: (s) => {
      const c = calcOf(s);
      return `Każda średnia jest średnią ważoną; zwykła średnia to ta z równymi wagami. Pytanie nie brzmi więc „czy ważyć”, tylko „jakie wagi wybrać” — świadomie albo nie. Pulpit wybrał liczby próbek (${ms1(c.m.probki)}), raport sesji jedynki (${ms1(c.m.sesje)}). Trzecia liczba z pytania ma jeszcze inne wagi.`;
    },
    formulas: (s) => {
      const c = calcOf(s);
      return [weightedFormula(c, 'probki'), weightedFormula(c, 'sesje')];
    },
    apply: (s) => ({ ...s, phase: 'wzor' }),
  },
  {
    id: 'uzytkownicy',
    title: 'Średnia po użytkownikach',
    what: (s) => {
      const c = calcOf(s);
      return `Teraz każdy gracz waży tyle samo. Najpierw średnia każdego gracza z jego próbek: ${fmtList(c.players.map((g) => `${PLAYERS[g.player]} ${ms1(g.mean)}`))} (podpisy pod osią). Potem zwykła średnia ${fmtCountCase(c.players.length, 'gracza', 'graczy')}. Na belce sesje jednego gracza dzielą się jego głosem: ${playerWeights(c)}.`;
    },
    why: (s) => {
      const c = calcOf(s);
      const lo = Math.min(c.m.probki, c.m.sesje);
      const hi = Math.max(c.m.probki, c.m.sesje);
      const between = c.m.uzytkownicy > lo && c.m.uzytkownicy < hi ? ` Wyszło ${ms1(c.m.uzytkownicy)} — między średnią po sesjach a średnią po próbkach.` : ` Wyszło ${ms1(c.m.uzytkownicy)}.`;
      const cel = c.players.find((g) => g.player === 2);
      return `Ta średnia odpowiada na pytanie „jak gra przeciętny gracz”: ani długie sesje, ani częste granie nie dają dodatkowych głosów. ${PLAYERS[2]} zagrała ${cel ? fmtInt(cel.sessions) : '0'} razy, ale liczy się raz.${between} Następny krok sprawdzi, która z trzech średnich reaguje na samo częstsze granie.`;
    },
    formulas: (s) => {
      const c = calcOf(s);
      const out: LiveFormula[] = [userFormula(c)];
      const b = c.players.find((g) => g.player === 1);
      if (b) {
        const own = c.sessions.filter((x) => x.player === 1);
        const equal = own.every((x) => x.n === own[0].n);
        out.push({
          result: term(`średnia ${PLAYERS_GEN[1]} (ms)`, b.mean, fmtNum(b.mean, 2), tagP(1)),
          expr: [term('suma czasów jego próbek', b.sum, fmtInt(b.sum), tagP(1)), '/', term('liczba jego próbek', b.n, fmtInt(b.n), tagP(1))],
          note: equal ? `Sesje ${PLAYERS_GEN[1]} mają po tyle samo próbek, więc to samo co zwykła średnia jego sesji: (${own.map((x) => fmtNum(x.mean, 2)).join(' + ')}) / ${fmtInt(own.length)}.` : undefined,
        });
      }
      out.push({ ...weightedFormula(c, 'uzytkownicy'), note: 'Ta sama średnia jako średnia ważona sesji: waga sesji = jej część próbek gracza, więc wagi każdego gracza sumują się do 1.' });
      return out;
    },
    apply: (s) => ({ ...s, phase: 'uzytkownicy' }),
  },
  {
    id: 'druga',
    title: 'Ala gra drugą sesję',
    predict: predictSecond,
    what: (s) => {
      const c = calcOf(s);
      const x = c.sessions[c.sessions.length - 1];
      const w = sessionWeights(c.sessions, 'uzytkownicy');
      return `Na klocku s1 staje klocek ${x.id}: druga sesja ${PLAYERS_GEN[x.player]}, ${probek(x.n)}, średnio ${ms1(x.mean)}. Belka pokazuje ważenie po użytkownikach: ${PLAYERS[x.player]} ma teraz dwie sesje, więc każda waży ${weightText(w[w.length - 1])}. W lewym górnym rogu trzy średnie przed i po.`;
    },
    why: (s) => {
      const c = calcOf(s);
      const b = calcOf(s, false);
      const x = c.sessions[c.sessions.length - 1];
      const ch = (m: Mode): string => `${ms(b.m[m], 2)} → ${ms(c.m[m], 2)}`;
      return `Po próbkach przybyło ${fmtInt(x.n)} głosów przy ${ms1(x.mean)}: ${ch('probki')}. Po sesjach przybył jeden głos: ${ch('sesje')}. Po użytkownikach ${PLAYERS[x.player]} dalej ma jeden głos i tę samą średnią: ${ch('uzytkownicy')}. Zmiana średniej mówi tu o tym, kto głosuje, a nie o tym, czy gra działa wolniej. Następny krok sprawdzi, kiedy średnia średnich zgadza się ze średnią całości.`;
    },
    formulas: (s) => {
      const c = calcOf(s);
      const b = calcOf(s, false);
      const x = c.sessions[c.sessions.length - 1];
      const xs = c.sums[c.sums.length - 1];
      const bSum = b.sessions.reduce((a, y) => a + y.mean, 0);
      return [
        {
          result: term('średnia po próbkach po drugiej sesji (ms)', c.m.probki, fmtFixed(c.m.probki, 2), 'm-probki'),
          expr: ['(', term('suma czasów sześciu pierwszych sesji', b.sumAll, fmtInt(b.sumAll), 'sesje'), '+', term(`suma czasów ${x.id}`, xs, fmtInt(xs), tagS(x.id)), ')', '/', term('liczba próbek', c.nAll, fmtInt(c.nAll))],
        },
        {
          result: term('średnia po sesjach po drugiej sesji (ms)', c.m.sesje, fmtFixed(c.m.sesje, 2), 'm-sesje'),
          expr: ['(', term('suma średnich sześciu sesji', bSum, fmtNum(bSum, 2), 'sesje'), '+', term(`średnia ${x.id}`, x.mean, fmtNum(x.mean, 2), tagS(x.id)), ')', '/', term('liczba sesji', c.sessions.length, fmtInt(c.sessions.length))],
        },
        { ...userFormula(c, 2), note: `Średnia ${PLAYERS_GEN[x.player]} z dwóch sesji: ${fmtInt(c.players[0].sum)} / ${fmtInt(c.players[0].n)} = ${fmtNum(c.players[0].mean, 2)} — tyle samo co z jednej.` },
      ];
    },
    apply: (s) => ({ ...s, phase: 'druga' }),
  },
  {
    id: 'grupy',
    title: 'Średnia ze średnich grup',
    what: (s) => {
      const c = calcOf(s);
      return `Wracamy do sześciu sesji i sklejamy sesje każdego gracza w jeden klocek: ${fmtList(c.players.map((g) => `${PLAYERS[g.player]} ${ms1(g.mean)}`))}. Masa klocka to liczba próbek gracza: ${fmtList(c.players.map((g) => fmtInt(g.n)))}, czyli udziały ${fmtList(c.players.map((g) => fmtPct(g.n / c.nAll)))}. Punkt podparcia staje na ${ms1(c.m.probki)}, tam gdzie po próbkach. Niski znacznik przy osi to zwykła średnia trzech średnich graczy: ${ms1(c.m.uzytkownicy)}.`;
    },
    why: (s) => {
      const c = calcOf(s);
      const equal = c.players.every((g) => g.n === c.players[0].n);
      return `Średnia całości to suma udziałów grup razy średnie grup — wzór [[mieszanka|mieszanki]] z lekcji 1.7. Zwykła średnia średnich grup na pewno równa się średniej całości, gdy grupy mają po tyle samo próbek; przy różnych liczebnościach zwykle się rozjeżdża${equal ? ' (tu grupy są równe)' : ' — tu nie są, stąd różnica'}. Uśrednianie średnich dziennych, strefowych czy serwerowych bez wag to ten sam błąd; rozbiera go pierwsza pułapka.`;
    },
    formulas: (s) => {
      const c = calcOf(s);
      return [
        {
          result: term('średnia całości (ms)', c.m.probki, fmtFixed(c.m.probki, 1), 'srednia'),
          expr: join(c.players.map((g) => [term(`udział ${PLAYERS_GEN[g.player]}`, g.n / c.nAll, fmtNum(g.n / c.nAll, 3), tagP(g.player)), '×', term(`średnia ${PLAYERS_GEN[g.player]}`, g.mean, fmtNum(g.mean, 2), tagP(g.player))]), '+'),
          note: `Udział grupy = próbki gracza / wszystkie próbki, np. ${fmtInt(c.players[0].n)} / ${fmtInt(c.nAll)} = ${fmtNum(c.players[0].n / c.nAll, 3)}.`,
        },
        { ...userFormula(c), result: term('średnia ze średnich graczy (ms)', c.m.uzytkownicy, fmtFixed(c.m.uzytkownicy, 1), 'm-uzytkownicy') },
      ];
    },
    apply: (s) => ({ ...s, phase: 'grupy' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const c = calcOf(s);
      return `Nikt się nie pomylił. ${ms1(c.m.probki)} odpowiada na pytanie „jak wygląda przeciętna sekunda gry w Arenie” — wagi to czas, czyli próbki. ${ms1(c.m.sesje)} — „jak wygląda przeciętna sesja” — wagi to sesje. ${ms1(c.m.uzytkownicy)} — „jak gra przeciętny gracz” — wagi to gracze.`;
    },
    why: () =>
      'Trzy liczby to odpowiedzi na trzy różne pytania, a nie trzy pomiary jednej rzeczy. Dlatego w raporcie zawsze dopisz, po czym uśredniasz („średnia po sesjach”), a łącząc gotowe średnie dni, stref czy serwerów — dobierz wagi do pytania. Pułapki pokazują, co się dzieje bez tego.',
    formulas: (s) => {
      const c = calcOf(s);
      return [
        { ...sampleFormula(c), note: 'Pulpit: przeciętna sekunda gry.' },
        { ...sessionFormula(c), note: 'Zespół wydajności: przeciętna sesja.' },
        { ...userFormula(c), note: 'Zespół produktu: przeciętny gracz.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno domyślne: liczby kroków od ziarna nie zależą (szum próbek ma dokładne średnie sesji). Ziarno wybrano
 * pod piaskownicę „dane z generatora”: sześciu graczy z sesjami i wyraźny rozjazd trzech średnich
 * (tests/lessons/1.13.test.ts, „przebieg domyślny”).
 */
export const DEFAULT_SEED_1_13 = 23;

function question(s: State): string {
  const c = calcOf(s);
  return `Ten sam dzień w Arenie, te same pomiary czasu klatki: ${probek(c.nAll)} zapisywanych co sekundę. Pulpit pokazuje **${ms1(c.m.probki)}**. Zespół wydajności raportuje **${ms1(c.m.sesje)}**, zespół produktu — **${ms1(c.m.uzytkownicy)}**. Nikt nie zrobił błędu w kodzie. Skąd trzy liczby i która odpowiada na które pytanie?`;
}

const lesson: Lesson<State> = {
  id: '1.13',
  title: 'Trzy zespoły, jedne dane, trzy średnie — kto się pomylił?',
  part: 1,
  level: 'rdzeń',
  requires: ['1.1'],
  defaultSeed: DEFAULT_SEED_1_13,
  question,
  params: [],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
