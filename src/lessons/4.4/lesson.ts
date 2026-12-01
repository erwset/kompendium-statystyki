/**
 * LEKCJA 4.4 „Generator liniowy kongruencyjny (LCG)” — mnożnik, przyrost, zakres; pełny okres; warunki Hulla–Dobella.
 *
 * Układ plików lekcji:
 *   model.ts   — przepis, pętle (functionalGraph), warunki (hullDobell), okresy wszystkich par zakresu 64,
 *   scene.ts   — tarcza, pierścienie pętli, karta warunków, siatka par kolejnych stanów,
 *   lesson.ts  — stan, osiem kroków, obraz i animacja kroku 2 (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan to faza + ziarno drugiego bota (krok 3, z ziarna kompendium) + mnożnik i przyrost z suwaków kroku 5.
 * Wszystkie inne liczby wynikają z przepisu — są stałe, bo to temat lekcji.
 */
import { fmtCount, fmtCountCase, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { BlockItem, Color, Env, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A,
  A_BAD,
  C,
  C_BAD,
  FIX,
  FRIEND,
  M,
  MULT0,
  R100,
  SEED0,
  STEP_ORDER,
  botSeed,
  conditions,
  factorList,
  goodMults,
  loops,
  orbit,
  pairCounts,
  periodFrom,
  raw,
  step,
  stepNo,
  type StepId,
} from './model';
import {
  CAM_STEPS,
  TOP,
  card,
  chords,
  dialBlocks,
  dialNumbers,
  dialPos,
  recipe,
  ringLabels,
  ringLayout,
  ringLines,
  stanow,
  petli,
  type Dial,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Ziarno drugiego bota w kroku 3 (1–63, z generatora kompendium); przed krokiem 3 — null. */
  bot: number | null;
  /** Mnożnik i przyrost z suwaków kroku 5. */
  a: number;
  c: number;
}

export const PREDICT_CHANGE = '4.4-p-zmiana';

const setup = (): State => ({ phase: 'pytanie', bot: null, a: A_BAD, c: C });

const sliderInt = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < M ? v : fallback);

// ───────────────────────────── liczby przebiegu ─────────────────────────────

const ORBIT = orbit(SEED0, A, C);
const PERIOD = periodFrom(SEED0, A, C);
const BAD_LOOPS = loops(A, C_BAD);
const BAD_PERIOD = periodFrom(SEED0, A, C_BAD);
/** Wielokrotności liczby d na tarczy 0 … M − 1 (rosnąco). */
const multiplesOf = (d: number): number[] => Array.from({ length: M / d }, (_, i) => i * d);
const FRIEND_PERIOD = periodFrom(SEED0, FRIEND.a, FRIEND.c);
const FRIEND_STUCK = periodFrom(FRIEND.stuck, FRIEND.a, FRIEND.c);
const A_BAD_PERIOD = periodFrom(SEED0, A_BAD, C);
const ZERO_LOOPS = loops(MULT0.a, MULT0.c);
const R100_GOOD = periodFrom(SEED0, R100.good.a, R100.good.c, R100.m);
const R100_BAD = periodFrom(R100.seed, R100.bad.a, R100.bad.c, R100.m);
const PAIRS = pairCounts();
const PATH_PTS = M + 1;

// ───────────────────────────── obraz ─────────────────────────────

const DIAL: Dial = { cx: -5.7, cy: -0.6, r: 5.0, m: M, size: 0.42 };
const CARD_X = 1.3;
const CARD_Y = 7.4;
const TITLE_Y = TOP - 0.75;
const RIGHT_X = 1.3;

const title = (text: string): LabelItem => ({ key: 'tytul', pos: [-11.6, TITLE_Y, 0], text, style: 'title', anchor: 'left', keepLit: true });

interface Look {
  blocks: BlockItem[];
  lines: LineSeries[];
  labels: LabelItem[];
  caption: string;
}

function compose(o: Look): SceneSpec {
  return {
    camera: CAM_STEPS,
    actors: [
      { kind: 'lines', id: 'linie', series: o.lines },
      { kind: 'blocks', id: 'stany', shape: 'box', items: o.blocks },
      { kind: 'labels', id: 'podpisy', items: o.labels },
    ],
    caption: o.caption,
  };
}

/**
 * Tarcza z drogą od ziarna 0: stany pętli niebieskie, dobieg przygaszony niebieski, pierwszy powtórzony stan pomarańczowy
 * (gdy `closed`), bieżący stan `accent`, nieodwiedzone `muted`. `n` — ile przejść już zrobiono.
 */
function dialScene(a: number, c: number, n: number, closed: boolean): { blocks: BlockItem[]; lines: LineSeries[]; labels: LabelItem[] } {
  const path = orbit(SEED0, a, c);
  const repeat = step(path[path.length - 1], a, c);
  const tail = path.indexOf(repeat);
  const shown = path.slice(0, Math.min(n, path.length - 1) + 1);
  const seen = new Set(shown);
  const current = closed ? -1 : shown[shown.length - 1];
  const color = (x: number): Color => {
    if (closed && x === repeat) return 'orange';
    if (x === current) return 'accent';
    if (!seen.has(x)) return 'muted';
    return path.indexOf(x) < tail ? 'blueSoft' : 'blue';
  };
  const tags = (x: number): string[] => (closed && x === repeat ? ['tarcza', 'powtorka'] : seen.has(x) ? ['tarcza', 'petla'] : ['tarcza']);
  const route = closed ? [...path, repeat] : shown;
  return {
    blocks: dialBlocks(DIAL, color, tags),
    lines: [chords('droga', route, (x) => dialPos(DIAL, x), 'blue', PATH_PTS)],
    labels: dialNumbers(DIAL),
  };
}

/** Podpis okresu nad zerem tarczy. */
function periodLabel(p: number, opacity = 1): LabelItem {
  const full = p === M;
  return { key: 'okres', pos: [DIAL.cx, DIAL.cy + DIAL.r + 1.75, 0], text: `okres = ${fmtInt(p)}`, style: 'value', color: full ? 'blue' : 'orange', tags: ['powtorka'], opacity };
}

/** Pierścienie pętli z wyróżnionymi pętlami ziaren: [ziarno, kolor]. */
function ringScene(a: number, c: number, x0: number, x1: number, marks: Array<[number, Color]>, yTop: number): { blocks: BlockItem[]; lines: LineSeries[]; labels: LabelItem[]; bottom: number } {
  const L = loops(a, c);
  const lay = ringLayout(L.cycles, x0, x1, yTop);
  const ringColor = (i: number): Color => marks.find(([s]) => L.ringOf[s] === i)?.[1] ?? 'muted';
  const seeds = new Set(marks.map(([s]) => s));
  const blocks: BlockItem[] = Array.from({ length: M }, (_, x) => {
    const ring = L.ringOf[x];
    const col = seeds.has(x) ? 'accent' : ringColor(ring);
    return { key: `s-${x}`, pos: lay.pos.get(x)!, size: [0.5, 0.5, 0.2], color: col, tags: ['petle', `petla-${ring}`], info: `stan ${fmtInt(x)}: pętla ${fmtInt(L.cycles[ring].length)}` };
  });
  const textColor = (i: number): Color => ({ muted: 'ink', blueSoft: 'blue' } as Record<string, Color>)[ringColor(i)] ?? ringColor(i);
  return { blocks, lines: ringLines(L.cycles, lay.pos, ringColor), labels: ringLabels(lay.rings, textColor), bottom: lay.bottom };
}

const ringLen = (a: number, c: number, seed: number): number => {
  const L = loops(a, c);
  return L.cycles[L.ringOf[seed]].length;
};

/** Legenda pod pierścieniami: jedna linijka na wyróżnione ziarno. */
function legend(lines: Array<{ text: string; color: Color }>, y: number, x = -11.6): LabelItem[] {
  return lines.map((l, i) => ({ key: `leg-${i}`, pos: [x, y - i * 0.7, 0], text: l.text, style: 'normal', anchor: 'left', color: l.color, keepLit: true }));
}

function badRings(bot: number, x1: number): Look & { bottom: number } {
  const marks: Array<[number, Color]> = [[SEED0, 'blue']];
  const same = BAD_LOOPS.ringOf[bot] === BAD_LOOPS.ringOf[SEED0];
  if (!same) marks.push([bot, 'blueSoft']);
  const r = ringScene(A, C_BAD, -11.6, x1, marks, 8.6);
  const leg = [{ text: `niebieski: pętla ziarna ${fmtInt(SEED0)} — ${stanow(BAD_PERIOD)}`, color: 'blue' as Color }];
  leg.push(
    same
      ? { text: `ziarno ${fmtInt(bot)} leży na tej samej pętli`, color: 'blue' }
      : { text: `przygaszony niebieski: pętla ziarna ${fmtInt(bot)} — ${stanow(ringLen(A, C_BAD, bot))}`, color: 'blueSoft' },
  );
  return { ...r, labels: [...r.labels, ...legend(leg, r.bottom - 0.5)], caption: '' };
}

function view(s: State, _env: Env): SceneSpec {
  switch (s.phase) {
    case 'pytanie': {
      const d = dialScene(FRIEND.a, FRIEND.c, M, true);
      return compose({
        ...d,
        labels: [...d.labels, title(`przepis kolegi: ${recipe(FRIEND.a, FRIEND.c)}`), periodLabel(FRIEND_PERIOD)],
        caption: `Tarcza: ${stanow(M)}. Niebieskie: stany, które przepis kolegi odwiedza z ziarna ${fmtInt(SEED0)}; reszta tarczy jest wygaszona.`,
      });
    }
    case 'przepis': {
      const d = dialScene(A, C, 2, false);
      const x1 = ORBIT[1];
      const x2 = ORBIT[2];
      const lines = [
        { key: 'p-t', text: 'nowy stan = (mnożnik × stan + przyrost)', style: 'normal' as const },
        { key: 'p-t2', text: 'modulo zakres', style: 'normal' as const },
        { key: 'p-l', text: `mnożnik ${fmtInt(A)}, przyrost ${fmtInt(C)}, zakres ${fmtInt(M)}`, style: 'muted' as const },
        { key: 'p-1', text: `${fmtInt(A)} × ${fmtInt(x1)} + ${fmtInt(C)} = ${fmtInt(raw(x1, A, C))}`, style: 'value' as const },
        { key: 'p-2', text: `${fmtInt(raw(x1, A, C))} − ${fmtInt(Math.floor(raw(x1, A, C) / M))} × ${fmtInt(M)} = ${fmtInt(x2)}`, style: 'value' as const },
      ];
      return compose({
        ...d,
        labels: [
          ...d.labels,
          title(`przepis lekcji: ${recipe(A, C)}`),
          ...lines.map((l, i): LabelItem => ({ key: l.key, pos: [RIGHT_X, CARD_Y - i * 0.85 - (i >= 3 ? 0.4 : 0), 0], text: l.text, style: l.style, anchor: 'left', color: i >= 3 ? 'blue' : undefined, tags: ['przepis'] })),
        ],
        caption: `Dwa pierwsze przejścia od ziarna ${fmtInt(SEED0)}: ${fmtInt(SEED0)} → ${fmtInt(x1)} → ${fmtInt(x2)}. Bieżący stan ma kolor wyróżnienia.`,
      });
    }
    case 'okres':
      return okresScene(1);
    case 'zmiana': {
      const r = badRings(s.bot ?? SEED0, 11.6);
      return compose({ ...r, labels: [...r.labels, title(`przyrost ${fmtInt(C_BAD)}: ${recipe(A, C_BAD)}`)], caption: `Każda pętla to osobny pierścień, od najdłuższej. Liczba pod pierścieniem: ile stanów ma pętla.` });
    }
    case 'warunek1': {
      const r = badRings(s.bot ?? SEED0, 0.6);
      const k = conditions(A, C_BAD, M);
      return compose({
        ...r,
        labels: [...r.labels, title(`przyrost ${fmtInt(C_BAD)}: ${recipe(A, C_BAD)}`), ...card(k, { id: 'k', x0: CARD_X, yTop: CARD_Y, header: `karta: ${fmtInt(A)} × stan + ${fmtInt(C_BAD)}`, footer: `okres z ziarna ${fmtInt(SEED0)}: ${stanow(BAD_PERIOD)}` })],
        caption: 'Z prawej karta warunków: wiersz niespełniony jest pomarańczowy i ma ✗.',
      });
    }
    case 'warunek2': {
      const d = dialScene(s.a, s.c, M, true);
      const p = periodFrom(SEED0, s.a, s.c);
      const k = conditions(s.a, s.c, M);
      return compose({
        ...d,
        labels: [...d.labels, title(`przepis: ${recipe(s.a, s.c)}`), periodLabel(p), ...card(k, { id: 'k', x0: CARD_X, yTop: CARD_Y, header: `karta: ${fmtInt(s.a)} × stan + ${fmtInt(s.c)}`, footer: `okres z ziarna ${fmtInt(SEED0)}: ${stanow(p)}` })],
        caption: `Droga od ziarna ${fmtInt(SEED0)}. Niebieskie: pętla, przygaszone niebieskie: dobieg przed pętlą, pomarańczowy: pierwszy powtórzony stan.`,
      });
    }
    case 'sprawdzian': {
      const kg = conditions(R100.good.a, R100.good.c, R100.m);
      const kb = conditions(R100.bad.a, R100.bad.c, R100.m);
      return compose({
        blocks: [],
        lines: [],
        labels: [
          title(`zakres ${fmtInt(R100.m)} = ${factorList(R100.m).map(fmtInt).join(' × ')}`),
          ...card(kg, { id: 'g', x0: -11.6, yTop: 7.6, header: `${fmtInt(R100.good.a)} × stan + ${fmtInt(R100.good.c)}, lekcja 4.1`, footer: `okres z ziarna ${fmtInt(SEED0)}: ${stanow(R100_GOOD)}` }),
          ...card(kb, { id: 'b', x0: 0.6, yTop: 7.6, header: `${fmtInt(R100.bad.a)} × stan + ${fmtInt(R100.bad.c)}, piaskownica lekcji 4.1`, footer: `okres z ziarna ${fmtInt(R100.seed)}: ${stanow(R100_BAD)}` }),
        ],
        caption: `Dwie karty dla zakresu ${fmtInt(R100.m)}: z lewej generator z lekcji 4.1, z prawej przepis z jej piaskownicy.`,
      });
    }
    case 'bez-przyrostu': {
      const [s1, s2, s0] = MULT0.seeds;
      const r = ringScene(MULT0.a, MULT0.c, -11.6, 11.6, [[s1, 'blue'], [s2, 'blueSoft'], [s0, 'orange']], 8.6);
      const leg = legend(
        [
          { text: `niebieski: ziarno ${fmtInt(s1)} — ${stanow(periodFrom(s1, MULT0.a, MULT0.c))}`, color: 'blue' },
          { text: `przygaszony niebieski: ziarno ${fmtInt(s2)} — ${stanow(periodFrom(s2, MULT0.a, MULT0.c))}`, color: 'blueSoft' },
          { text: `pomarańczowy: ziarno ${fmtInt(s0)} — stoi w miejscu`, color: 'orange' },
        ],
        r.bottom - 0.5,
      );
      return compose({ ...r, labels: [...r.labels, ...leg, title(`bez przyrostu: ${recipe(MULT0.a, MULT0.c)}`)], caption: `Pętle przepisu bez przyrostu, od najdłuższej. ${fmtCount(ZERO_LOOPS.cycles.length, 'pętla', 'pętle', 'pętli')} na tarczy z ${fmtCountCase(M, 'stanem', 'stanami')}.` });
    }
    case 'odpowiedz': {
      const d = dialScene(FIX.a, FIX.c, M, true);
      const k = conditions(FIX.a, FIX.c, M);
      const p = periodFrom(SEED0, FIX.a, FIX.c);
      return compose({
        ...d,
        labels: [...d.labels, title(`naprawiony przepis: ${recipe(FIX.a, FIX.c)}`), periodLabel(p), ...card(k, { id: 'k', x0: CARD_X, yTop: CARD_Y, header: `karta: ${fmtInt(FIX.a)} × stan + ${fmtInt(FIX.c)}`, footer: `okres z ziarna ${fmtInt(SEED0)}: ${stanow(p)}` })],
        caption: `Przepis kolegi z przyrostem ${fmtInt(FIX.c)} zamiast ${fmtInt(FRIEND.c)}: wskazówka obchodzi całą tarczę, wszystkie trzy wiersze karty mają ✓.`,
      });
    }
  }
}

/** Krok 2 i jego klatki: `t` — ile z 64 przejść już zrobiono (1 = cały obieg, pomarańczowe 0 i podpis okresu). */
function okresScene(t: number): SceneSpec {
  const n = Math.min(M, Math.floor(M * t + 1e-9));
  const closed = t >= 1;
  const d = dialScene(A, C, n, closed);
  const recent = ORBIT.slice(Math.max(0, Math.min(n, M - 1) - 5), Math.min(n, M - 1) + 1);
  const labels: LabelItem[] = [
    ...d.labels,
    title(`przepis lekcji: ${recipe(A, C)}`),
    { key: 'o-t', pos: [RIGHT_X, CARD_Y, 0], text: 'ostatnie stany wskazówki', style: 'normal', anchor: 'left', tags: ['przepis'] },
    { key: 'o-l', pos: [RIGHT_X, CARD_Y - 0.85, 0], text: `${recent.map(fmtInt).join(' → ')}${closed ? ` → ${fmtInt(SEED0)}` : ''}`, style: 'value', anchor: 'left', color: 'blue', tags: ['przepis'] },
    { key: 'o-n', pos: [RIGHT_X, CARD_Y - 1.7, 0], text: `przejścia: ${fmtInt(n)} z ${fmtInt(M)}`, style: 'muted', anchor: 'left' },
  ];
  if (closed) labels.push(periodLabel(PERIOD));
  return compose({
    ...d,
    labels,
    caption: closed ? `Po ${fmtInt(M)} przejściach wskazówka wraca do ${fmtInt(SEED0)} (pomarańczowy klocek). Wszystkie klocki są niebieskie: żaden stan nie został pominięty.` : 'Wskazówka obchodzi tarczę; niebieskie klocki są już odwiedzone.',
  });
}

function okresFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return okresScene(Math.max(2 / M, t * 0.999));
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, tag?: string, text: string = fmtInt(value)) => ({ label, value, text, ...(tag ? { tag } : {}) });

/** Rachunek jednego przejścia i odjęcie pełnych obiegów zegara. */
function stepFormulas(x: number, a: number, c: number): LiveFormula[] {
  const r = raw(x, a, c);
  const turns = Math.floor(r / M);
  const rt = term('rachunek', r, 'przepis');
  return [
    { result: rt, expr: [term('mnożnik', a, 'przepis'), '×', term('stan', x, 'petla'), '+', term('przyrost', c, 'przepis')] },
    {
      result: term('nowy stan', step(x, a, c), 'petla'),
      expr: [rt, '−', term('pełne obiegi zegara', turns), '×', term('zakres', M)],
      note: `„modulo ${fmtInt(M)}” to reszta z dzielenia przez ${fmtInt(M)}: odejmujemy pełne obiegi zegara, aż zostanie liczba od 0 do ${fmtInt(M - 1)}.`,
    },
  ];
}

// ───────────────────────────── predykcja ─────────────────────────────

const predictChange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_CHANGE,
  title: 'jedna liczba zmieniona',
  prompt: `Zmieniamy przyrost z ${fmtInt(C)} na ${fmtInt(C_BAD)}, mnożnik zostaje ${fmtInt(A)}. **Ile różnych stanów obejdzie generator z ziarna ${fmtInt(SEED0)}, zanim wróci do ${fmtInt(SEED0)}?** Wpisz liczbę od 1 do ${fmtInt(M)}.`,
  input: { type: 'number', min: 1, max: M, step: 1, format: (v) => stanow(v) },
  hints: [
    `Policz kilka pierwszych przejść od ${fmtInt(SEED0)} i sprawdź, przez jaką liczbę dzielą się wszystkie wyniki.`,
    `Z ${fmtInt(SEED0)} wychodzi ${fmtInt(step(SEED0, A, C_BAD))}. Z ${fmtInt(step(SEED0, A, C_BAD))}: ${fmtInt(A)} × ${fmtInt(step(SEED0, A, C_BAD))} + ${fmtInt(C_BAD)} = ${fmtInt(raw(step(SEED0, A, C_BAD), A, C_BAD))}, a ${fmtInt(raw(step(SEED0, A, C_BAD), A, C_BAD))} − ${fmtInt(Math.floor(raw(step(SEED0, A, C_BAD), A, C_BAD) / M))} × ${fmtInt(M)} = ${fmtInt(step(step(SEED0, A, C_BAD), A, C_BAD))}. Oba wyniki dzielą się przez ${fmtInt(C_BAD)}. Ile takich stanów jest na tarczy?`,
    `Stan podzielny przez ${fmtInt(C_BAD)}, pomnożony przez ${fmtInt(A)} i powiększony o ${fmtInt(C_BAD)}, znowu dzieli się przez ${fmtInt(C_BAD)}. Odjęcie pełnych obiegów niczego nie psuje, bo ${fmtInt(M)} też dzieli się przez ${fmtInt(C_BAD)}. Stanów podzielnych przez ${fmtInt(C_BAD)} jest ${fmtInt(M)} / ${fmtInt(C_BAD)} = ${fmtInt(M / C_BAD)}: ${fmtList(orbit(SEED0, A, C_BAD).sort((p, q) => p - q).map(fmtInt))}. Generator obchodzi je wszystkie, więc wynik to ${fmtInt(BAD_PERIOD)}.`,
  ],
  explanation: `Przyrost ${fmtInt(C_BAD)} i zakres ${fmtInt(M)} mają wspólny dzielnik ${fmtInt(C_BAD)}. Od ziarna ${fmtInt(SEED0)} generator nie wyjdzie poza wielokrotności ${fmtInt(C_BAD)}.`,
  reveal(answer, state) {
    const truthN = periodFrom(SEED0, A, C_BAD);
    const truth = stanow(truthN);
    const bot = (state as State).bot ?? SEED0;
    const botLen = ringLen(A, C_BAD, bot);
    const botNote = botLen === truthN ? `Bot z ziarnem ${fmtInt(bot)} też obchodzi ${stanow(botLen)}.` : `A bot z ziarnem ${fmtInt(bot)} obchodzi ${stanow(botLen)} — inne ziarno, inna pętla.`;
    const a = Math.round(Number(answer));
    if (a === truthN) return { truthText: truth, verdict: 'trafione', comment: `Tak. Z ziarna ${fmtInt(SEED0)} generator chodzi tylko po wielokrotnościach ${fmtInt(C_BAD)}. ${botNote}` };
    if (a === M) return { truthText: truth, verdict: 'daleko', comment: `Przyrost nie jest „tylko przesunięciem”: zmiana z ${fmtInt(C)} na ${fmtInt(C_BAD)} rozbiła tarczę na ${petli(BAD_LOOPS.cycles.length)}. ${botNote}` };
    if (a === truthN * 2 || a === truthN / 2) return { truthText: truth, verdict: 'blisko', comment: `Blisko: pętla tej długości istnieje, ale ziarno ${fmtInt(SEED0)} leży na innej. ${botNote}` };
    return { truthText: truth, verdict: 'daleko', comment: `Długości pętli to ${fmtList(BAD_LOOPS.cycles.map((x) => fmtInt(x.length)))}. Ziarno ${fmtInt(SEED0)} trafia na pętlę ${stanow(truthN)}. ${botNote}` };
  },
  samples: { correct: BAD_PERIOD, wrong: M },
};

// ───────────────────────────── kroki ─────────────────────────────

const lengthsSum = (lens: readonly number[]): LiveFormula => ({
  result: term('stany na tarczy', lens.reduce((s, x) => s + x, 0), 'petle'),
  expr: lens.flatMap((x, i) => (i === 0 ? [term(`pętla ${i + 1}`, x, `petla-${i}`)] : ['+', term(`pętla ${i + 1}`, x, `petla-${i}`)])),
});

const steps: Array<Step<State>> = [
  {
    id: 'przepis',
    title: 'Przepis',
    what: () => {
      const r = raw(ORBIT[1], A, C);
      const turns = Math.floor(r / M);
      return `Bierzemy stan, mnożymy go przez stałą liczbę, dodajemy drugą stałą i zostawiamy resztę z dzielenia przez liczbę stanów. Na tarczy z ${fmtCountCase(M, 'stanem', 'stanami')}: z ${fmtInt(SEED0)} wychodzi ${fmtInt(ORBIT[1])}, a ze stanu ${fmtInt(ORBIT[1])} wychodzi ${fmtInt(A)} × ${fmtInt(ORBIT[1])} + ${fmtInt(C)} = ${fmtInt(r)}. To ${turns === 1 ? 'jeden pełny obieg' : `${fmtInt(turns)} pełne obiegi`} zegara (${fmtInt(turns)} × ${fmtInt(M)} = ${fmtInt(turns * M)}) i jeszcze ${fmtInt(ORBIT[2])}. Nowy stan to ${fmtInt(ORBIT[2])}. Taki generator to [[generator liniowy kongruencyjny]] (linear congruential generator, LCG). Ma trzy liczby: [[mnożnik]] (multiplier) ${fmtInt(A)}, [[przyrost]] (increment) ${fmtInt(C)} i [[zakres generatora|zakres]] (modulus) ${fmtInt(M)}.`;
    },
    why: 'To ten sam [[przepis przejścia]] co w lekcjach 4.1 i 4.3, teraz z nazwami. To najstarsza i najczęściej spotykana rodzina generatorów: jedno mnożenie, jedno dodawanie i reszta z dzielenia. Trzy liczby przepisu decydują, ile stanów generator obejdzie, zanim wróci do startu. Następny krok puszcza wskazówkę po całej tarczy.',
    formulas: () => stepFormulas(ORBIT[1], A, C),
    apply: (s) => ({ ...s, phase: 'przepis' }),
  },
  {
    id: 'okres',
    title: 'Okres na tarczy',
    what: () =>
      `Wskazówka rusza ze stanu ${fmtInt(SEED0)} i robi ${fmtCount(PERIOD, 'przejście', 'przejścia', 'przejść')}. Każdy klocek robi się niebieski przy pierwszej wizycie. Po ${fmtInt(PERIOD)} przejściach wskazówka wraca do ${fmtInt(SEED0)} (pomarańczowy klocek), a wcześniej ani razu nie trafiła dwa razy w ten sam stan. [[okres|Okres]] tego generatora to ${fmtInt(PERIOD)}, czyli tyle, ile stanów ma tarcza. Taki okres nazywa się [[pełny okres]] (full period).`,
    why: () =>
      `Dłuższej pętli być nie może: stanów jest ${fmtInt(M)}, więc po ${fmtInt(M)} przejściach któryś musi wrócić. Pełny okres oznacza, że każdy stan pada dokładnie raz na obieg: każde stanowisko Areny dostaje jednego bota na każde ${fmtInt(M)} kolejnych. Czy każdy przepis tak robi? Następny krok zmienia jedną liczbę.`,
    formulas: () => [
      { result: term('okres z ziarna 0', PERIOD, 'powtorka'), expr: [term('przejścia do pierwszego powrotu', PERIOD, 'powtorka')] },
      { result: term('stany pominięte', M - new Set(ORBIT).size), expr: [term('zakres', M), '−', term('stany odwiedzone', new Set(ORBIT).size, 'petla')] },
    ],
    apply: (s) => ({ ...s, phase: 'okres' }),
    animate: { duration: 7, frame: okresFrame, lead: `Wskazówka rusza z ${fmtInt(SEED0)} i idzie po strzałkach przepisu, przejście po przejściu. Patrz, kiedy pierwszy raz trafi w stan, w którym już była.` },
  },
  {
    id: 'zmiana',
    title: 'Jedna liczba zmieniona',
    what: (s) => {
      const bot = s.bot ?? SEED0;
      const len = ringLen(A, C_BAD, bot);
      const botText =
        BAD_LOOPS.ringOf[bot] === BAD_LOOPS.ringOf[SEED0]
          ? `Drugi bot dostał ziarno ${fmtInt(bot)} i trafił na tę samą pętlę co ziarno ${fmtInt(SEED0)}.`
          : `Drugi bot dostał ziarno ${fmtInt(bot)} i trafił na pętlę ${len === BAD_PERIOD ? 'tej samej długości, ale inną' : 'innej długości'}: ${stanow(len)}.`;
      return `Przyrost ${fmtInt(C)} zamieniamy na ${fmtInt(C_BAD)}, reszta bez zmian. Z ziarna ${fmtInt(SEED0)} generator obchodzi tylko ${stanow(BAD_PERIOD)} i wraca do ${fmtInt(SEED0)}. Tarcza rozpada się na ${fmtCount(BAD_LOOPS.cycles.length, 'osobną [[pętla|pętlę]]', 'osobne [[pętla|pętle]]', 'osobnych [[pętla|pętli]]')} o długościach ${fmtList(BAD_LOOPS.cycles.map((x) => fmtInt(x.length)))}. Każda stoi teraz jako osobny pierścień, od najdłuższej. ${botText} Ziarno drugiego bota wylosował generator kompendium: inne ziarno kompendium da inne.`;
    },
    why: () =>
      `Jedna zmieniona liczba skróciła okres z ${fmtInt(PERIOD)} do ${fmtInt(BAD_PERIOD)}. Okres zależy więc od liczb przepisu, a przy złym przepisie także od ziarna: ziarno wybiera pierścień, a pierścienie mają różne długości. Liczenie pętli dla każdego przepisu byłoby żmudne. Następne kroki dają trzy proste sprawdzenia.`,
    formulas: () => [lengthsSum(BAD_LOOPS.cycles.map((x) => x.length))],
    predict: predictChange,
    apply: (s, env) => ({ ...s, phase: 'zmiana', bot: botSeed(env) }),
  },
  {
    id: 'warunek1',
    title: 'Warunek 1: przyrost',
    what: () =>
      `Dlaczego z ziarna ${fmtInt(SEED0)} tylko ${fmtInt(BAD_PERIOD)}? Przyrost ${fmtInt(C_BAD)} i zakres ${fmtInt(M)} mają wspólny dzielnik ${fmtInt(conditions(A, C_BAD, M).g)} (największy wspólny dzielnik z lekcji 4.3). Od ${fmtInt(SEED0)} mnożymy i dodajemy ${fmtInt(C_BAD)}: wynik zawsze dzieli się przez ${fmtInt(C_BAD)}, a takich stanów jest ${fmtInt(M)} / ${fmtInt(C_BAD)} = ${fmtInt(M / C_BAD)}. Warunek 1 słownie: **przyrost nie może mieć wspólnego dzielnika z zakresem** (poza 1). Zakres ${fmtInt(M)} to sama dwójka pomnożona przez siebie, więc znaczy to po prostu: przyrost nieparzysty. Na karcie z prawej wiersz 1 ma ✗ dla przyrostu ${fmtInt(C_BAD)}. Dla ${fmtInt(C)} miałby ✓: ${fmtInt(C)} i ${fmtInt(M)} nie mają wspólnego dzielnika poza 1.`,
    why: () =>
      `Przy wspólnym dzielniku część tarczy jest nieosiągalna z danego pierścienia: ze stanu podzielnego przez ${fmtInt(C_BAD)} nie da się dojść do stanu, który się przez ${fmtInt(C_BAD)} nie dzieli. Dwa pozostałe wiersze karty dotyczą mnożnika i przy ${fmtInt(A)} są spełnione. Sam dobry przyrost jednak nie wystarcza — pokaże to następny krok.`,
    formulas: () => [
      {
        result: term(`stany podzielne przez ${fmtInt(conditions(A, C_BAD, M).g)} (poza nie ziarno ${fmtInt(SEED0)} nie wyjdzie)`, M / conditions(A, C_BAD, M).g, 'petla-0'),
        expr: [term('zakres', M), '/', term('wspólny dzielnik przyrostu i zakresu', conditions(A, C_BAD, M).g, 'warunek-1')],
        note: `To dokładnie wielokrotności ${fmtInt(conditions(A, C_BAD, M).g)}: ${fmtList(multiplesOf(conditions(A, C_BAD, M).g).map(fmtInt))}. ${BAD_PERIOD === M / conditions(A, C_BAD, M).g ? 'Tu generator obchodzi je wszystkie, ale ogólnie to tylko górna granica — mnożnik może skrócić pętlę jeszcze bardziej.' : `Tu generator obchodzi tylko ${fmtInt(BAD_PERIOD)} z nich: to tylko górna granica, a mnożnik skraca pętlę jeszcze bardziej.`}`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'warunek1' }),
  },
  {
    id: 'warunek2',
    title: 'Warunki 2 i 3: mnożnik',
    what: (s) => {
      const p = periodFrom(SEED0, s.a, s.c);
      const k = conditions(s.a, s.c, M);
      const bad = [k.inc, k.prime, k.four].filter((b) => !b).length;
      const now =
        s.a === A_BAD && s.c === C
          ? 'Przesuń suwaki pod kartą: karta i okres liczą się na żywo.'
          : `Teraz na suwakach: ${recipe(s.a, s.c)}, okres z ziarna ${fmtInt(SEED0)}: ${stanow(p)}. ${k.full ? 'Wszystkie trzy wiersze karty mają ✓, okres jest pełny.' : `Karta ma ✗ w ${fmtCountCase(bad, 'wierszu', 'wierszach')}, więc okres jest krótszy niż ${fmtInt(M)}.`}`;
      return `Przyrost jest teraz dobry (${fmtInt(C)}), a mnożnik to ${fmtInt(A_BAD)}: ${recipe(A_BAD, C)} ma okres tylko ${fmtInt(A_BAD_PERIOD)}. Winny jest mnożnik. [[liczba pierwsza|Liczba pierwsza]] (prime number) to liczba większa od 1, która dzieli się bez reszty tylko przez 1 i przez samą siebie, np. 2, 3, 5, 7. Warunek 2: **mnożnik − 1 musi dzielić się przez każdą liczbę pierwszą, która dzieli zakres**. Zakres ${fmtInt(M)} = ${factorList(M).map(fmtInt).join(' × ')} ma jedną taką liczbę: ${fmtInt(factorList(M)[0])}. ${fmtInt(A_BAD)} − 1 = ${fmtInt(A_BAD - 1)} dzieli się przez ${fmtInt(factorList(M)[0])} ✓. Warunek 3: **jeśli zakres dzieli się przez 4, mnożnik − 1 też musi**. ${fmtInt(A_BAD - 1)} nie dzieli się przez 4 ✗. Dla mnożnika ${fmtInt(A)} jest ${fmtInt(A - 1)}, a ${fmtInt(A - 1)} dzieli się przez 4 ✓. Trzy warunki razem to warunki Hulla–Dobella (Hull–Dobell theorem). ${now}`;
    },
    why: () =>
      `Trzy sprawdzenia zamiast liczenia ${fmtInt(M)} przejść: jedno o przyroście i dwa o mnożniku. Gdy wszystkie trzy są spełnione, okres jest pełny z każdego ziarna. Gdy choć jedno zawodzi, okres jest krótszy. Czy to działa też dla zakresu, który nie jest potęgą dwójki? Następny krok sprawdza generator z lekcji 4.1.`,
    formulas: (s) => {
      const k = conditions(s.a, s.c, M);
      const am1 = term('mnożnik pomniejszony o 1', k.am1, 'warunek-2');
      const q = k.am1 / 4;
      return [
        { result: am1, expr: [term('mnożnik', k.a, 'przepis'), '−', term('1', 1)] },
        {
          result: term(`ile razy 4 mieści się w ${fmtInt(k.am1)}`, q, 'warunek-3', fmtNum(q, 2)),
          expr: [am1, '/', term('4', 4)],
          note: Number.isInteger(q) ? `Wynik całkowity: ${fmtInt(k.am1)} dzieli się przez 4, warunek 3 spełniony.` : `Wynik nie jest całkowity: ${fmtInt(k.am1)} nie dzieli się przez 4, warunek 3 niespełniony.`,
        },
      ];
    },
    controls: ['mnoznik', 'przyrost'],
    apply: (s, env) => ({ ...s, phase: 'warunek2', a: sliderInt(env.params.mnoznik, A_BAD), c: sliderInt(env.params.przyrost, C) }),
  },
  {
    id: 'sprawdzian',
    title: 'Sprawdzian na znanym generatorze',
    what: () => {
      const kg = conditions(R100.good.a, R100.good.c, R100.m);
      const kb = conditions(R100.bad.a, R100.bad.c, R100.m);
      const ps = kg.primes.map((p) => fmtInt(p.p));
      const badP = kb.primes.filter((p) => !p.ok).map((p) => fmtInt(p.p));
      return `Wracamy do generatora z lekcji 4.1: ${recipe(R100.good.a, R100.good.c, R100.m)}. Zakres ${fmtInt(R100.m)} = ${factorList(R100.m).map(fmtInt).join(' × ')}, więc liczby pierwsze zakresu to ${fmtList(ps)}. Warunek 1: przyrost ${fmtInt(kg.c)} i ${fmtInt(R100.m)} nie mają wspólnego dzielnika poza 1 ${kg.inc ? '✓' : '✗'}. Warunek 2: ${fmtInt(kg.a)} − 1 = ${fmtInt(kg.am1)} dzieli się przez ${fmtList(ps)} ${kg.prime ? '✓' : '✗'}. Warunek 3: ${fmtInt(R100.m)} dzieli się przez 4, ${fmtInt(kg.am1)} też ${kg.four ? '✓' : '✗'}. Okres ${fmtInt(R100_GOOD)}, tak jak w lekcji 4.1. Druga karta: ${recipe(R100.bad.a, R100.bad.c, R100.m)} z piaskownicy lekcji 4.1. ${fmtInt(kb.a)} − 1 = ${fmtInt(kb.am1)} nie dzieli się przez ${fmtList(badP)} ✗${kb.inc ? '' : `, a przyrost ${fmtInt(kb.c)} ma z ${fmtInt(R100.m)} wspólny dzielnik ${fmtInt(kb.g)} ✗`}. Okres jest więc krótszy: z ziarna ${fmtInt(R100.seed)} tylko ${fmtInt(R100_BAD)}.`;
    },
    why: () =>
      `Warunki działają dla każdego zakresu, nie tylko dla potęg dwójki. Trzeba tylko znać liczby pierwsze, które dzielą zakres: przy potędze dwójki jest jedna, przy ${fmtInt(R100.m)} są ${conditions(1, 1, R100.m).primes.length === 2 ? 'dwie' : fmtInt(conditions(1, 1, R100.m).primes.length)}. Następny krok pokazuje generator, który w ogóle nie ma przyrostu.`,
    formulas: () => {
      const f = factorList(R100.m);
      const five = f[f.length - 1];
      const div = (a: number, tag: string): LiveFormula => ({
        result: term(`ile razy ${fmtInt(five)} mieści się w ${fmtInt(a - 1)}`, (a - 1) / five, tag, fmtNum((a - 1) / five, 2)),
        expr: [term(`mnożnik ${fmtInt(a)} pomniejszony o 1`, a - 1, tag), '/', term('liczba pierwsza zakresu', five)],
      });
      return [
        { result: term('zakres', R100.m), expr: f.flatMap((p, i) => (i === 0 ? [term('czynnik', p)] : ['×', term('czynnik', p)])) },
        div(R100.good.a, 'warunek-2'),
        div(R100.bad.a, 'warunek-2'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'sprawdzian' }),
  },
  {
    id: 'bez-przyrostu',
    title: 'Bez przyrostu',
    what: () => {
      const [s1, s2, s0] = MULT0.seeds;
      return `Wiele znanych generatorów nie ma przyrostu, bo jedno dodawanie mniej to szybszy krok. Przepis ${recipe(MULT0.a, MULT0.c)} łamie warunek 1 z zasady: przyrost 0 dzieli się przez wszystko, więc jego wspólny dzielnik z ${fmtInt(M)} to ${fmtInt(M)}. Z ziarna ${fmtInt(s1)} okres wynosi ${fmtInt(periodFrom(s1, MULT0.a, MULT0.c))}, czyli ${fmtInt(M)} / 4. Z ziarna ${fmtInt(s2)} — ${fmtInt(periodFrom(s2, MULT0.a, MULT0.c))}. Z ziarna ${fmtInt(s0)} generator stoi w miejscu: zero razy cokolwiek to zero. Słownie: **przy przyroście 0 i zakresie będącym potęgą dwójki (od 8 w górę) okres to najwyżej ćwiartka zakresu, i to tylko z nieparzystego ziarna**.`;
    },
    why: 'To zapowiedź lekcji 4.5. Słynny generator RANDU nie ma przyrostu, a jego zakres to potęga dwójki — zostaje mu więc ćwiartka zakresu. Ma też inną wadę, którą widać dopiero w trzech wymiarach.',
    formulas: () => [
      {
        result: term(`okres z ziarna ${fmtInt(MULT0.seeds[0])}`, periodFrom(MULT0.seeds[0], MULT0.a, MULT0.c), 'petla-0'),
        expr: [term('zakres', M), '/', term('4', 4)],
        note: 'Ćwiartka zakresu to najdłuższy okres, jaki może mieć generator bez przyrostu na zakresie będącym potęgą dwójki (od 8 w górę).',
      },
    ],
    apply: (s) => ({ ...s, phase: 'bez-przyrostu' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: () => {
      const k = conditions(FRIEND.a, FRIEND.c, M);
      return `Przepis kolegi ${recipe(FRIEND.a, FRIEND.c)} łamie warunek 1: przyrost ${fmtInt(FRIEND.c)} ma z ${fmtInt(M)} wspólny dzielnik ${fmtInt(k.g)}. Mnożnik ${fmtInt(FRIEND.a)} jest w porządku: ${fmtInt(FRIEND.a)} − 1 = ${fmtInt(FRIEND.a - 1)} dzieli się przez 4. Wystarczy więc przyrost nieparzysty: ${recipe(FIX.a, FIX.c)} przechodzi przez wszystkie ${fmtInt(M)} stanowiska. Reguła dla zakresu ${fmtInt(M)}: przyrost nieparzysty i mnożnik z resztą 1 z dzielenia przez 4 (${goodMults(6).map(fmtInt).join(', ')}, …). Takich par jest ${fmtInt(PAIRS.full)} z ${fmtInt(PAIRS.pairs)}.`;
    },
    why: () =>
      `Reguła do zapamiętania i jej granica. Pełny okres mówi tylko tyle, że nic się nie powtórzy przed końcem obiegu. Nie mówi, że liczby wyglądają losowo: ${recipe(1, 1)} też ma pełny okres, a daje 0, 1, 2, 3… Zobacz pierwszą pułapkę tej lekcji i lekcję 4.5.`,
    formulas: () => [
      {
        result: term('pary z pełnym okresem', PAIRS.mults * PAIRS.incs, 'okres'),
        expr: [term('dobre mnożniki', PAIRS.mults), '×', term('dobre przyrosty', PAIRS.incs)],
        note: `Policzone też wprost, przejściem po pętli dla każdej z ${fmtInt(PAIRS.pairs)} par: ${fmtInt(PAIRS.full)}.`,
      },
      {
        result: term('udział par z pełnym okresem', PAIRS.full / PAIRS.pairs, 'okres', fmtPct(PAIRS.full / PAIRS.pairs, 1)),
        expr: [term('pary z pełnym okresem', PAIRS.full), '/', term('wszystkie pary', PAIRS.pairs)],
      },
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 4.4: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno kompendium dobrane skryptem: drugi bot w kroku 3 trafia na pętlę 16 stanów — najczęstszą (32 z 63 ziaren) i inną niż pętla ziarna 0 (test „przebieg domyślny”). */
export const DEFAULT_SEED_4_4 = 2;

const lesson: Lesson<State> = {
  id: '4.4',
  title: 'Jak dobrać mnożnik i przyrost, żeby nic się nie powtarzało za wcześnie?',
  part: 4,
  level: 'rdzeń',
  requires: ['4.3'],
  defaultSeed: DEFAULT_SEED_4_4,
  question: () =>
    `Symulator obciążenia przydziela botom jedno z ${fmtInt(M)} stanowisk startowych w Arenie (numery 0–${fmtInt(M - 1)}). Numer daje generator „razy coś plus coś na zegarze ${fmtInt(M)}”. Kolega wpisał \`nowy stan = ${recipe(FRIEND.a, FRIEND.c)}\`. Z ziarna ${fmtInt(SEED0)} boty dostają tylko ${fmtInt(FRIEND_PERIOD)} różnych stanowisk, a z ziarna ${fmtInt(FRIEND.stuck)} ${FRIEND_STUCK === 1 ? 'wszystkie to samo' : `tylko ${fmtInt(FRIEND_STUCK)}`}. **Jak dobrać mnożnik i przyrost, żeby generator przeszedł wszystkie ${fmtInt(M)} stany, zanim zacznie się powtarzać?** I czy da się to sprawdzić bez przeliczania całego ciągu?`,
  params: [
    { id: 'mnoznik', label: 'Mnożnik', kind: 'slider', default: A_BAD, min: 0, max: M - 1, step: 1, format: (v) => fmtInt(v) },
    { id: 'przyrost', label: 'Przyrost', kind: 'slider', default: C, min: 0, max: M - 1, step: 1, format: (v) => fmtInt(v) },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów: numery kroków. */
export { stepNo };
