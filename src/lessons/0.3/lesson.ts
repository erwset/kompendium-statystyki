/**
 * LEKCJA 0.3 „Co jest jednym wierszem" — jednostka analizy i zwijanie tabel (rozdz. 4 planu, część 0).
 *
 * Układ plików: model.ts (świat i rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowy świat (sesje z wizytami i zdarzeniami) + odstęp zapisu próbek.
 * Każda liczba na ekranie jest liczona z tego świata funkcjami z model.ts.
 */
import { lerp3, mixBlocks, mixLabels, phase } from '../../engine/anim';
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { BlockItem, Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  DAY_NAME,
  DAY_SHORT,
  DEFAULT_SEED_0_3,
  GUESS_HIT,
  HINT_ARENA_USERS,
  INTERVAL,
  NEAR_PCT,
  STEP_INTERVALS,
  STEP_ORDER,
  STREAM_WORLD,
  dayRows,
  drawWorld,
  guessVerdict,
  sessionRows,
  stepNo,
  totals,
  userRows,
  USERS,
  type StepId,
  type Totals,
  type World,
} from './model';
import {
  CAM,
  SHARE,
  X0,
  X1,
  actors,
  barCenter,
  barItems,
  dayBlockItems,
  dayInfoLabels,
  dayLabels,
  dayPos,
  dotItems,
  eventItems,
  everyText,
  graczy,
  gridLines,
  laneLabels,
  laneY,
  layoutOf,
  levelTable,
  probek,
  scaleLabel,
  sesji,
  sessionBlockItems,
  shareBar,
  shareLabels,
  titleLabels,
  userBlockItems,
  userName,
  userPos,
  usersTable,
  wierszy,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  world: World;
  /** Odstęp zapisu próbek (s); zmienia go tylko suwak w kroku 8. */
  interval: number;
}

export const PREDICT_USERS = '0.3-p-gracze';

function setup(env: Env): State {
  return { phase: 'pytanie', world: drawWorld(env.rng(STREAM_WORLD)), interval: INTERVAL };
}

const tot = (s: State): Totals => totals(s.world, s.interval);
const share = (a: number, b: number): number => (b > 0 ? a / b : NaN);
const krok = (id: StepId): string => fmtInt(stepNo(id));
/** Lista graczy: „U1, U3 i U4". */
function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} i ${names[names.length - 1]}`;
}
const arenaUserNames = (s: State): string[] => userRows(s.world, s.interval).filter((g) => g.arena).map((g) => userName(g.key));

function stepInterval(env: Env): number {
  const v = env.params.odstep;
  return typeof v === 'number' && STEP_INTERVALS.includes(v) ? v : INTERVAL;
}

/** Gracze z największą liczbą próbek (wszyscy przy remisie). */
function topUsers(s: State): { names: string[]; samples: number } {
  const rows = userRows(s.world, s.interval);
  const best = Math.max(...rows.map((g) => g.samples));
  return { names: rows.filter((g) => g.samples === best).map((g) => userName(g.key)), samples: best };
}

// ───────────────────────────── obraz ─────────────────────────────

const counterRows = (what: string, n: number): string => `wierszy w tabeli ${what}: ${fmtInt(n)}`;

function baseLabels(title: string, counter: string, lanes = true): LabelItem[] {
  return [...titleLabels(title, counter), ...(lanes ? laneLabels() : []), ...dayLabels()];
}

function timelineView(s: State, _env?: Env): SceneSpec {
  const w = s.world;
  const L = layoutOf(w);
  const t = tot(s);
  const lines = gridLines(L);
  switch (s.phase) {
    case 'pytanie':
      return {
        camera: CAM,
        actors: actors({ bars: [], dots: [], events: [], units: [], lines: gridLines(null), labels: baseLabels('Trzy dni ruchu w Stacji', `${graczy(t.users)}, ${sesji(t.sessions)}`) }),
        caption: `Tory graczy (${graczy(t.users)}) i kolumny dni. Sesje pojawią się w pierwszym kroku.`,
      };
    case 'tory':
      return {
        camera: CAM,
        actors: actors({ bars: barItems(w, L), dots: [], events: [], units: [], lines, labels: [...baseLabels('Trzy dni ruchu w Stacji', `${graczy(t.users)}, ${sesji(t.sessions)}`), ...scaleLabel(L)] }),
        caption: 'Szary pasek to jedna sesja; jego długość to czas gry. Kreska na dole to podziałka czasu.',
      };
    case 'probki':
      return {
        camera: CAM,
        actors: actors({ bars: barItems(w, L), dots: dotItems(w, L, s.interval), events: [], units: [], lines, labels: [...baseLabels(`Próbki pozycji ${everyText(s.interval)}`, counterRows('próbek', t.samples)), ...scaleLabel(L)] }),
        overlays: [levelTable(w, 'probka', s.interval, 'tabela próbek: wiersz = próbka')],
        caption: 'Wąskie klocki na paskach to próbki: niebieskie poza Areną, pomarańczowe w Arenie. Zlewają się w pas, bo jest ich bardzo dużo.',
      };
    case 'zdarzenia':
      return {
        camera: CAM,
        actors: actors({ bars: barItems(w, L), dots: dotItems(w, L, s.interval), events: eventItems(w, L), units: [], lines, labels: [...baseLabels('Zdarzenia z logu', counterRows('zdarzeń', t.events)), ...scaleLabel(L)] }),
        overlays: [levelTable(w, 'zdarzenie', s.interval, 'tabela zdarzeń: wiersz = zdarzenie')],
        caption: 'Kreska nad paskiem to jedno zdarzenie z logu; pomarańczowe kreski to błędy. Najedź na kreskę, żeby zobaczyć typ.',
      };
    case 'sesje':
      return {
        camera: CAM,
        actors: actors({ bars: sessionBlockItems(w, L, s.interval), dots: [], events: [], units: [], lines: gridLines(null), labels: baseLabels('Zwinięte do sesji', counterRows('sesji', t.sessions)) }),
        overlays: [levelTable(w, 'sesja', s.interval, 'tabela sesji: wiersz = sesja')],
        caption: 'Jeden klocek = jedna sesja. Pomarańczowy: choć jedna próbka sesji leży w Arenie.',
      };
    case 'gracze':
    case 'algorytm':
      return {
        camera: CAM,
        actors: actors({ bars: [], dots: [], events: [], units: userBlockItems(w, s.interval), lines: gridLines(null), labels: baseLabels('Zwinięte do graczy', counterRows('graczy', t.users)) }),
        overlays: [s.phase === 'algorytm' ? usersTable(w, s.interval, `Tabela graczy: n = ${fmtInt(t.users)}`) : levelTable(w, 'uzytkownik', s.interval, 'tabela graczy: wiersz = gracz')],
        caption: 'Jeden klocek = jeden gracz. Pomarańczowy: choć jedna sesja gracza była w Arenie.',
      };
    case 'dni':
      return {
        camera: CAM,
        actors: actors({ bars: [], dots: [], events: [], units: dayBlockItems(w, s.interval), lines: gridLines(null), labels: [...baseLabels('Zwinięte do dni', counterRows('dni', t.days), false), ...dayInfoLabels(w, s.interval)] }),
        overlays: [levelTable(w, 'dzien', s.interval, 'tabela dni: wiersz = dzień')],
        caption: 'Jeden klocek = jeden dzień; sesja liczy się w dniu startu. Pod klockiem: aktywni gracze i sesje.',
      };
    case 'odsetki':
      return threeSharesView(s);
    case 'udzialy':
      return usersShareView(s);
  }
}

/** Krok 7: trzy paski 100% — próbki, sesje, gracze. */
function threeSharesView(s: State): SceneSpec {
  const t = tot(s);
  const rows: Array<{ key: string; y: number; a: number; all: number; title: string; q: string; tag: string }> = [
    { key: 'probki', y: 4.2, a: t.arenaSamples, all: t.samples, title: `próbki: ${fmtInt(t.arenaSamples)} z ${fmtInt(t.samples)}`, q: 'jaka część czasu gry mija w Arenie', tag: 'arena' },
    { key: 'sesje', y: 0, a: t.arenaSessions, all: t.sessions, title: `sesje: ${fmtInt(t.arenaSessions)} z ${fmtInt(t.sessions)}`, q: 'jaka część sesji zagląda do Areny', tag: 'sesje-arena' },
    { key: 'gracze', y: -4.2, a: t.arenaUsers, all: t.users, title: `gracze: ${fmtInt(t.arenaUsers)} z ${fmtInt(t.users)}`, q: 'jaka część graczy była w Arenie choć raz', tag: 'gracze-arena' },
  ];
  const extra: BlockItem[] = rows.flatMap((r) => shareBar(r.key, r.y, r.a, r.all, r.tag, `${r.key}-poza`, `w Arenie: ${fmtInt(r.a)}`, `poza Areną: ${fmtInt(r.all - r.a)}`));
  const labels: LabelItem[] = [
    ...titleLabels('Trzy odsetki z tych samych danych', 'pomarańczowy = w Arenie'),
    ...rows.flatMap((r) => [
      ...shareLabels(r.key, r.y, r.title, fmtPct(share(r.a, r.all)), [r.tag]),
      { key: `${r.key}-q`, pos: [SHARE.x0 - 0.1, r.y - 0.95, 0.3] as Vec3, text: r.q, style: 'muted' as const, anchor: 'left' as const },
    ]),
  ];
  return {
    camera: CAM,
    actors: actors({ bars: [], dots: [], events: [], units: [], extra, lines: [], labels }),
    caption: 'Ten sam ruch, trzy mianowniki: próbki, sesje, gracze. Pomarańczowa część paska to jednostki z Areną.',
  };
}

/** Krok 8: udział każdego gracza w próbkach (niebieski) i w graczach (szary). */
function usersShareView(s: State): SceneSpec {
  const t = tot(s);
  const rows = userRows(s.world, s.interval);
  const full = X1 - X0;
  const extra: BlockItem[] = [];
  const labels: LabelItem[] = [...titleLabels(`Udział w wierszach i w graczach (zapis ${everyText(s.interval)})`, counterRows('próbek', t.samples)), ...laneLabels()];
  for (const g of rows) {
    const y = laneY(g.key);
    const ps = share(g.samples, t.samples);
    const us = 1 / t.users;
    const wp = ps * full;
    const wu = us * full;
    extra.push({ key: `p-${g.key}`, pos: [X0 + wp / 2, y + 0.25, 0], size: [Math.max(wp, 0.02), 0.42, 0.2], color: 'blue', tags: ['udzial-probki', `u${g.key}`], info: `${userName(g.key)}: ${probek(g.samples)} z ${fmtInt(t.samples)}` });
    extra.push({ key: `g-${g.key}`, pos: [X0 + wu / 2, y - 0.25, 0], size: [wu, 0.42, 0.2], color: 'neutral', tags: ['udzial-gracze'], info: `${userName(g.key)}: 1 z ${graczy(t.users)}` });
    labels.push({ key: `udzial-${g.key}`, pos: [X0 + Math.max(wp, wu) + 0.2, y, 0.3], text: `${fmtPct(ps)} próbek, ${fmtPct(us)} graczy`, style: 'muted', anchor: 'left', tags: [`u${g.key}`] });
  }
  return {
    camera: CAM,
    actors: actors({ bars: [], dots: [], events: [], units: [], extra, lines: [], labels }),
    caption: 'Niebieski pasek: jaka część wierszy tabeli próbek pochodzi od gracza. Szary: jego udział wśród graczy — u każdego taki sam.',
  };
}

// ───────────────────────────── animacje ─────────────────────────────

function sceneLabels(spec: SceneSpec): LabelItem[] {
  const a = spec.actors.find((x) => x.id === 'podpisy');
  return a && a.kind === 'labels' ? a.items : [];
}

/** Klocki zjeżdżają do punktu `target(klucz)`, maleją i gasną. */
function collapse(items: BlockItem[], target: (it: BlockItem) => Vec3, p: number): BlockItem[] {
  return items.map((it) => {
    const size = typeof it.size === 'number' ? ([it.size, it.size, it.size] as Vec3) : it.size;
    const k = 1 - 0.85 * p;
    return { ...it, pos: lerp3(it.pos, target(it), p), size: [size[0] * k, size[1] * k, size[2]], opacity: (it.opacity ?? 1) * (1 - p) };
  });
}

const idOfKey = (key: string | number): number => Number.parseInt(String(key).slice(1), 10);

/** Podpisy, nakładki i opis obrazu stanu — liczone raz na stan (klatki animacji pytają o nie wiele razy). */
const viewParts = new WeakMap<State, { labels: LabelItem[]; overlays: SceneSpec['overlays']; caption?: string }>();
function partsOf(s: State): { labels: LabelItem[]; overlays: SceneSpec['overlays']; caption?: string } {
  let hit = viewParts.get(s);
  if (!hit) {
    const v = timelineView(s);
    hit = { labels: sceneLabels(v), overlays: v.overlays, caption: v.caption };
    viewParts.set(s, hit);
  }
  return hit;
}

function frameOf(prev: State, next: State, _env: Env, p: number, parts: Parameters<typeof actors>[0]): SceneSpec {
  const a = partsOf(prev);
  const b = partsOf(next);
  return { camera: CAM, actors: actors({ ...parts, labels: mixLabels(a.labels, b.labels, p) }), overlays: p < 0.5 ? a.overlays : b.overlays, caption: b.caption };
}

function toryFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return timelineView(prev, env);
  if (t >= 1) return timelineView(next, env);
  const p = phase(t, 0, 1);
  const L = layoutOf(next.world);
  return frameOf(prev, next, env, p, { bars: barItems(next.world, L, (1 - p) * (X1 - X0), p), dots: [], events: [], units: [], lines: gridLines(L), labels: [] });
}

function sweepFrame(which: 'probki' | 'zdarzenia') {
  return (prev: State, next: State, t: number, env: Env): SceneSpec => {
    if (t <= 0) return timelineView(prev, env);
    if (t >= 1) return timelineView(next, env);
    const w = next.world;
    const L = layoutOf(w);
    const x = X0 + (X1 - X0) * t;
    const dots = dotItems(w, L, next.interval, which === 'probki' ? x : Infinity);
    const events = which === 'zdarzenia' ? eventItems(w, L, x) : [];
    const spec = frameOf(prev, next, env, phase(t, 0, 0.3), { bars: barItems(w, L), dots, events, units: [], lines: gridLines(L), labels: [] });
    const n = which === 'probki' ? dots.length : events.length;
    const labels = sceneLabels(spec).map((l) => (l.key === 'licznik' ? { ...l, text: counterRows(which === 'probki' ? 'próbek' : 'zdarzeń', n), opacity: 1 } : l));
    return { ...spec, actors: spec.actors.map((a) => (a.kind === 'labels' ? { ...a, items: labels } : a)) };
  };
}

/**
 * Klocki próbek i zdarzeń oraz środki ich sesji — liczone raz na świat i odstęp zapisu, bo animacja kroku 4
 * pyta o nie w każdej klatce, a próbek są tysiące.
 */
const collapseCache = new WeakMap<World, Map<number, { dots: BlockItem[]; events: BlockItem[]; centres: Map<string | number, Vec3> }>>();
function collapseParts(w: World, interval: number): { dots: BlockItem[]; events: BlockItem[]; centres: Map<string | number, Vec3> } {
  let byInterval = collapseCache.get(w);
  if (!byInterval) collapseCache.set(w, (byInterval = new Map()));
  let hit = byInterval.get(interval);
  if (!hit) {
    const L = layoutOf(w);
    const dots = dotItems(w, L, interval);
    const events = eventItems(w, L);
    const centres = new Map<string | number, Vec3>();
    for (const it of [...dots, ...events]) {
      const s = w.sessions[idOfKey(it.key)];
      centres.set(it.key, [barCenter(s, L), laneY(s.user), 0.05]);
    }
    hit = { dots, events, centres };
    byInterval.set(interval, hit);
  }
  return hit;
}

function sessionsFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return timelineView(prev, env);
  if (t >= 1) return timelineView(next, env);
  const w = next.world;
  const L = layoutOf(w);
  const p = phase(t, 0, 0.75);
  const q = phase(t, 0.45, 1);
  const parts = collapseParts(w, next.interval);
  const centre = (it: BlockItem): Vec3 => parts.centres.get(it.key)!;
  return frameOf(prev, next, env, p, {
    bars: mixBlocks(barItems(w, L), sessionBlockItems(w, L, next.interval), q),
    dots: collapse(parts.dots, centre, p),
    events: collapse(parts.events, centre, p),
    units: [],
    lines: gridLines(p < 0.5 ? L : null),
    labels: [],
  });
}

function usersFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return timelineView(prev, env);
  if (t >= 1) return timelineView(next, env);
  const w = next.world;
  const L = layoutOf(w);
  const p = phase(t, 0, 0.8);
  const q = phase(t, 0.4, 1);
  const target = (it: BlockItem): Vec3 => userPos(w.sessions[idOfKey(it.key)].user);
  return frameOf(prev, next, env, p, {
    bars: collapse(sessionBlockItems(w, L, next.interval), target, p),
    dots: [],
    events: [],
    units: mixBlocks([], userBlockItems(w, next.interval), q),
    lines: gridLines(null),
    labels: [],
  });
}

function daysFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return timelineView(prev, env);
  if (t >= 1) return timelineView(next, env);
  const w = next.world;
  const L = layoutOf(w);
  const a = phase(t, 0, 0.35);
  const b = phase(t, 0.35, 1);
  // najpierw klocki graczy gasną, a klocki sesji wracają na swoje miejsca; potem sesje zjeżdżają do dni
  const sessions = sessionBlockItems(w, L, next.interval);
  const users = a < 1 ? userBlockItems(w, next.interval).map((it) => ({ ...it, opacity: 1 - a })) : [];
  const days = b > 0 ? mixBlocks([], dayBlockItems(w, next.interval), b) : [];
  const bars = b <= 0 ? sessions.map((it) => ({ ...it, opacity: a })) : collapse(sessions, (it) => dayPos(w.sessions[idOfKey(it.key)].day), b);
  return frameOf(prev, next, env, phase(t, 0.2, 0.8), { bars, dots: [], events: [], units: [...users, ...days], lines: gridLines(null), labels: [] });
}

// ───────────────────────────── wzory ─────────────────────────────

function pctFormula(label: string, numLabel: string, num: number, denLabel: string, den: number, tags: [string, string]): LiveFormula {
  const v = share(num, den);
  return {
    result: { label, value: v, text: fmtPct(v), tag: tags[0] },
    expr: [{ label: numLabel, value: num, text: fmtInt(num), tag: tags[0] }, '/', { label: denLabel, value: den, text: fmtInt(den), tag: tags[1] }],
  };
}

const samplesFormula = (t: Totals): LiveFormula => pctFormula('odsetek próbek w Arenie', 'próbki w Arenie', t.arenaSamples, 'wszystkie próbki', t.samples, ['arena', 'probki']);
const sessionsFormula = (t: Totals): LiveFormula => pctFormula('odsetek sesji w Arenie', 'sesje w Arenie', t.arenaSessions, 'wszystkie sesje', t.sessions, ['sesje-arena', 'sesje']);
const usersFormula = (t: Totals): LiveFormula => pctFormula('odsetek graczy w Arenie', 'gracze w Arenie', t.arenaUsers, 'wszyscy gracze', t.users, ['gracze-arena', 'gracze']);

// ───────────────────────────── predykcja (krok 5, przed zwinięciem do graczy) ─────────────────────────────

const predictUsers: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_USERS,
  title: 'odsetek graczy w Arenie',
  prompt: `Raport kolegi z pytania lekcji podaje odsetek **próbek** w Arenie. Na scenie z kroku ${krok('sesje')} widać, ile **sesji** zajrzało do Areny (pomarańczowe klocki). Teraz zwiniemy sesje do graczy.\n\n**Jaki odsetek graczy był w Arenie choć raz?** Nie licz torów — ustaw suwak tam, gdzie podpowiada intuicja.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => fmtPct(v / 100) },
  hints: [
    'W tym pytaniu jedną obserwacją jest gracz, nie próbka ani sesja. Ilu graczy jest w ogóle?',
    'Gracz „był w Arenie”, jeśli choć jedna jego sesja była. Gracz z pięcioma sesjami liczy się raz.',
    `Policz na scenie: (1) graczy jest ${fmtInt(USERS)} — tyle torów; (2) zlicz tory, na których stoi choć jeden pomarańczowy klocek sesji; (3) odsetek graczy w Arenie = gracze w Arenie / wszyscy gracze. Na przykład przy ${fmtInt(HINT_ARENA_USERS)} takich torach: ${fmtInt(HINT_ARENA_USERS)} / ${fmtInt(USERS)} = ${fmtPct(HINT_ARENA_USERS / USERS)}. W mianowniku stoi liczba graczy, a nie liczba próbek ani sesji.`,
  ],
  explanation: 'Odsetek graczy liczymy na tabeli zwiniętej do graczy: jeden gracz = jeden wiersz, niezależnie od tego, ile miał próbek.',
  reveal(answer, state) {
    const s = state as State;
    const t = tot(s);
    const truth = share(t.arenaUsers, t.users);
    const sample = share(t.arenaSamples, t.samples);
    const g = Math.round(Number(answer));
    const verdict = guessVerdict(g, truth);
    const nearSample = Math.abs(g - Math.round(sample * 100)) <= GUESS_HIT;
    const comment =
      verdict === 'trafione'
        ? `Trafione: mianownikiem są gracze (${fmtInt(t.users)}), nie próbki.`
        : nearSample
          ? `Twój typ leży przy odsetku próbek (${fmtPct(sample)}). To częsta odpowiedź: „ta sama liczba, tylko inaczej policzona”. Ale próbki mierzą czas — długie sesje mają ich dużo, krótkie mało — a gracz liczy się raz, choćby był w Arenie przez jedną próbkę.`
          : `Odsetek graczy liczymy tylko z tabeli graczy: ${fmtInt(t.arenaUsers)} z ${fmtInt(t.users)}. Odsetek próbek (${fmtPct(sample)}) i sesji (${fmtPct(share(t.arenaSessions, t.sessions))}) odpowiadają na inne pytania.`;
    return { truthText: `${fmtPct(truth)} (${fmtInt(t.arenaUsers)} z ${graczy(t.users)})`, verdict, comment };
  },
  samples: { correct: 67, wrong: 30 },
};

// ───────────────────────────── kroki ─────────────────────────────

/** Karta algorytmu (krok 9). */
const ALGO: readonly string[] = [
  'Znajdź w pytaniu, *czego* odsetek albo średnią chcesz: graczy, sesji, wejść do Tunelu, dni. To jest jednostka analizy.',
  'Sprawdź poziom szczegółowości tabeli: co znaczy jeden wiersz.',
  'Jeśli wiersz jest drobniejszy niż jednostka — zwiń tabelę do jednostki, z regułą dla każdej kolumny („czy któryś”, „zlicz”, „suma”).',
  'Policz miarę na zwiniętej tabeli.',
  'Podaj n = liczba jednostek, nie wierszy.',
];
/** Który punkt karty to zwijanie (indeks od 0). */
const ALGO_COLLAPSE = 2;
/** Numer pułapki „brak wiersza” na liście pułapek. */
const trapNo = fmtInt(traps.findIndex((t) => t.id === 'brak-wiersza') + 1);

const steps: Array<Step<State>> = [
  {
    id: 'tory',
    title: 'Trzy dni ruchu',
    what: (s) => {
      const t = tot(s);
      return `Na scenie ${graczy(t.users)} — tory od ${userName(0)} do ${userName(t.users - 1)} — i trzy dni: ${DAY_NAME.join(', ')}. Szary pasek to jedna sesja: od wejścia do wyjścia ze Stacji. Długość paska to czas gry; sesje jednego gracza z jednego dnia stoją jedna za drugą. Razem ${sesji(t.sessions)} i ok. ${fmtInt(Math.round(t.durMin))} min gry.`;
    },
    why: () =>
      'Z tego jednego ruchu zbudujemy pięć różnych tabel: zapisów pozycji, zdarzeń z logu, sesji, graczy i dni. Każda tabela w hurtowni to inny przekrój tych samych chwil gry. Zanim cokolwiek policzysz, musisz wiedzieć, który przekrój masz w ręku — od tego zależy, co znaczy „jeden wiersz”.',
    formulas: (s) => {
      const rows = userRows(s.world, s.interval);
      const all = rows.reduce((a, g) => a + g.sessions, 0);
      return [
        {
          result: { label: 'wszystkie sesje', value: all, text: fmtInt(all), tag: 'sesje' },
          expr: rows.flatMap((g, i) => [...(i > 0 ? ['+'] : []), { label: `sesje ${userName(g.key)}`, value: g.sessions, text: fmtInt(g.sessions), tag: `gracz-${g.key}` }]),
          note: 'Najedź na składnik wzoru: na scenie podświetlą się paski sesji tego gracza.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'tory' }),
    animate: { duration: 2.5, frame: toryFrame, lead: 'Wjeżdżają paski sesji.' },
  },
  {
    id: 'probki',
    title: 'Próbki pozycji',
    what: (s) => {
      const t = tot(s);
      return `Gra zapisuje pozycję awatara ${everyText(s.interval)}. Każdy zapis to [[próbka]] (sample point, record): jeden pomiar z jednej chwili — w której strefie był gracz. Na paskach próbki to wąskie klocki zlane w pas: niebieskie poza Areną, pomarańczowe w Arenie. Tabela próbek ma ${wierszy(t.samples)}, z tego ${fmtInt(t.arenaSamples)} w Arenie. Nie myl próbki z [[próba|próbą]] (lekcja 2.1): próba to cały zbiór obserwacji, z którego coś liczymy.`;
    },
    why: (s) => {
      const t = tot(s);
      return `Tabela w rogu pokazuje [[poziom szczegółowości tabeli]] (grain), czyli co znaczy jeden jej wiersz: tutaj jeden wiersz = jedna próbka. To największa z pięciu tabel, ale liczbę jej wierszy ustawia zapis, a nie gracze: zapis ${everyText(s.interval / 2)} dałby mniej więcej dwa razy więcej wierszy z tych samych ${fmtInt(t.sessions)} sesji. Następny krok: inna tabela z tego samego ruchu.`;
    },
    formulas: (s) => {
      const t = tot(s);
      const sec = s.world.sessions.reduce((a, x) => a + x.dur, 0);
      return [
        {
          result: { label: 'wiersze tabeli próbek (z dzielenia)', value: sec / s.interval, text: fmtNum(sec / s.interval, 1), tag: 'probki' },
          expr: [{ label: 'łączny czas sesji (s)', value: sec, text: fmtInt(sec), tag: 'sesje' }, '/', { label: 'odstęp zapisu (s)', value: s.interval, text: fmtInt(s.interval) }],
          note: `To ok. ${fmtInt(Math.round(sec / 60))} min gry × ${fmtInt(60 / s.interval)} próbek na minutę. Tabela ma ${wierszy(t.samples)}: każda sesja zaczyna się próbką w chwili 0, więc w każdej sesji zaokrąglamy w górę.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'probki' }),
    animate: { duration: 3, frame: sweepFrame('probki'), lead: 'Gra zapisuje pozycję co kilka sekund.' },
  },
  {
    id: 'zdarzenia',
    title: 'Zdarzenia z logu',
    what: (s) => {
      const t = tot(s);
      return `Nad paskami pojawiają się kreski. Każda to jedno zdarzenie z logu: interakcja, teleport, błąd albo przycięcie przy wejściu do Tunelu. Błędy są pomarańczowe, pozostałe kreski przygaszone. Tabela zdarzeń ma ${wierszy(t.events)}: jeden wiersz = jedno zdarzenie z logu.`;
    },
    why: (s) => {
      const t = tot(s);
      const none = sessionRows(s.world, s.interval).filter((r) => r.errors === 0).length;
      const gap =
        none > 0
          ? `${fmtInt(none)} z ${fmtInt(t.sessions)} sesji nie ma ani jednego błędu, więc w tabeli zdarzeń nie mają ani jednego wiersza „błąd”. Brak wiersza znaczy tu „zero”, a nie „brak danych” (pułapka ${trapNo}).`
          : `Tu akurat każda sesja ma choć jeden błąd. Gdyby któraś nie miała, nie miałaby w tabeli ani jednego wiersza „błąd” — brak wiersza znaczyłby „zero”, a nie „brak danych” (pułapka ${trapNo}).`;
      return `Wiersz w tej tabeli powstaje tylko wtedy, gdy coś się stało. ${gap}\n\nInna tabela, inny poziom szczegółowości, inna liczba wierszy: ${fmtInt(t.events)} zamiast ${fmtInt(t.samples)}. Od następnego kroku tabele zwijamy.`;
    },
    formulas: (s) => {
      const c = { interakcja: 0, teleport: 0, blad: 0, przyciecie: 0 };
      for (const x of s.world.sessions) for (const e of x.events) c[e.kind] += 1;
      const n = c.interakcja + c.teleport + c.blad + c.przyciecie;
      return [
        {
          result: { label: 'wiersze tabeli zdarzeń', value: n, text: fmtInt(n), tag: 'zdarzenia' },
          expr: [
            { label: 'interakcje', value: c.interakcja, text: fmtInt(c.interakcja), tag: 'inne' },
            '+',
            { label: 'teleporty', value: c.teleport, text: fmtInt(c.teleport), tag: 'inne' },
            '+',
            { label: 'błędy', value: c.blad, text: fmtInt(c.blad), tag: 'bledy' },
            '+',
            { label: 'przycięcia', value: c.przyciecie, text: fmtInt(c.przyciecie), tag: 'inne' },
          ],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'zdarzenia' }),
    animate: { duration: 3, frame: sweepFrame('zdarzenia'), lead: 'Dokładamy zdarzenia z logu.' },
  },
  {
    id: 'sesje',
    title: 'Zwijamy do sesji',
    what: (s) => {
      const t = tot(s);
      return `Próbki i kreski każdej sesji zjeżdżają do środka paska, a pasek staje się jednym klockiem. Tabela sesji ma ${wierszy(t.sessions)}. Każda kolumna dostaje regułę zwijania: długość = koniec − start; liczba zdarzeń = zlicz wiersze zdarzeń tej sesji; „była w Arenie” = czy *choć jedna* próbka sesji leży w Arenie. Klocek pomarańczowy: sesja była w Arenie (${fmtInt(t.arenaSessions)}), niebieski: nie była (${fmtInt(t.sessions - t.arenaSessions)}).`;
    },
    why: () =>
      'Takie zwijanie to [[agregacja]] (aggregation; w SQL `GROUP BY`): wiele wierszy w jeden wiersz na jednostkę. Bez reguły dla każdej kolumny zwinąć się nie da — trzeba zdecydować, czy sumować, liczyć, brać najdłuższy czas, czy pytać „czy któryś”. Na tej tabeli liczy się odsetek sesji. Następny krok zwija sesje do graczy.',
    formulas: (s) => [sessionsFormula(tot(s))],
    apply: (s) => ({ ...s, phase: 'sesje' }),
    animate: { duration: 3.2, frame: sessionsFrame, lead: 'Zwijamy każdą sesję w jeden wiersz.' },
  },
  {
    id: 'gracze',
    title: 'Zwijamy do graczy',
    what: (s) => {
      const t = tot(s);
      const names = arenaUserNames(s);
      return `Klocki sesji zjeżdżają w jeden klocek na torze. Tabela graczy ma ${wierszy(t.users)}. Reguła: gracz „był w Arenie”, jeśli choć jedna jego sesja była. ${names.length === 0 ? 'Takiego gracza tu nie ma.' : `Takich graczy jest ${fmtInt(t.arenaUsers)} z ${fmtInt(t.users)}: ${listNames(names)}.`}`;
    },
    why: (s) => {
      const t = tot(s);
      const most = Math.max(...userRows(s.world, s.interval).map((g) => g.sessions));
      return `Pytanie „jaki odsetek graczy był w Arenie” liczy graczy, więc w mianowniku stoi ${fmtInt(t.users)} — tyle jest graczy, choćby próbek było ${fmtInt(t.samples)}. Gracz z ${fmtInt(most)} ${most === 1 ? 'sesją' : 'sesjami'} liczy się tu raz, tak samo jak gracz z jedną. Zostało ostatnie zwinięcie: do dni.`;
    },
    formulas: (s) => [usersFormula(tot(s))],
    predict: predictUsers,
    apply: (s) => ({ ...s, phase: 'gracze' }),
    animate: { duration: 3, frame: usersFrame, lead: 'Zwijamy sesje każdego gracza w jeden wiersz.' },
  },
  {
    id: 'dni',
    title: 'Zwijamy do dni',
    what: (s) => {
      const d = dayRows(s.world, s.interval);
      return `Każda sesja liczy się w dniu startu, nawet gdy skończyła się po północy. Klocki zjeżdżają do trzech kolumn: tabela dni ma ${wierszy(d.length)}. Aktywni gracze: ${d.map((g) => `${DAY_SHORT[g.key]} ${fmtInt(g.users)}`).join(', ')}; sesje: ${d.map((g) => `${DAY_SHORT[g.key]} ${fmtInt(g.sessions)}`).join(', ')}.`;
    },
    why: (s) => {
      const t = tot(s);
      const d = dayRows(s.world, s.interval);
      const sumUsers = d.reduce((a, g) => a + g.users, 0);
      const add =
        sumUsers > t.users
          ? ` Uwaga na dodawanie: aktywnych graczy z trzech dni jest razem ${fmtInt(sumUsers)}, a graczy — ${fmtInt(t.users)}, bo gracz grający w dwa dni liczy się w obu.`
          : ' Uwaga na dodawanie: gracz grający w dwa dni liczy się w obu, więc suma aktywnych z dni nie musi być liczbą graczy.';
      return `Pytania o rytm tygodnia i trend mają jednostkę „dzień”. Wtedy obserwacji są ${fmtInt(t.days)} — choćby próbek było ${fmtInt(t.samples)}.${add} Mamy już pięć tabel; w następnym kroku zestawimy trzy odsetki.`;
    },
    formulas: (s) => {
      const t = tot(s);
      return [
        {
          result: { label: 'sesje na dzień', value: t.sessions / t.days, text: fmtNum(t.sessions / t.days, 1), tag: 'sesje' },
          expr: [{ label: 'wszystkie sesje', value: t.sessions, text: fmtInt(t.sessions), tag: 'sesje' }, '/', { label: 'dni', value: t.days, text: fmtInt(t.days), tag: 'dni' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'dni' }),
    animate: { duration: 3.4, frame: daysFrame, lead: 'Zwijamy sesje do dni, w których się zaczęły.' },
  },
  {
    id: 'odsetki',
    title: 'Trzy odsetki, trzy pytania',
    what: (s) => {
      const t = tot(s);
      return `Trzy paski z tych samych danych. Próbki w Arenie: ${fmtInt(t.arenaSamples)} z ${fmtInt(t.samples)}. Sesje, które zajrzały do Areny: ${fmtInt(t.arenaSessions)} z ${fmtInt(t.sessions)}. Gracze, którzy byli w Arenie choć raz: ${fmtInt(t.arenaUsers)} z ${fmtInt(t.users)}. Pod każdym paskiem — pytanie, na które ten odsetek odpowiada.`;
    },
    why: (s) => {
      const t = tot(s);
      return `Żadna z trzech liczb nie jest błędna. Każda ma inną [[jednostka analizy|jednostkę analizy]] (unit of analysis) — to, czego dotyczy pytanie i co liczymy jako jedną obserwację. Błędem jest podpisanie jednej liczby pytaniem drugiej, jak w raporcie kolegi: ${fmtPct(share(t.arenaSamples, t.samples))} to część czasu gry, a nie część graczy. Następny krok pokazuje, czemu wiersze próbek tak mało mówią o graczach.`;
    },
    formulas: (s) => {
      const t = tot(s);
      return [
        { ...samplesFormula(t), note: 'Każda próbka to równy kawałek czasu, więc to odpowiedź na pytanie „jaką część czasu gry spędza się w Arenie”.' },
        { ...sessionsFormula(t), note: 'Odpowiedź na pytanie „jaka część sesji zagląda do Areny”.' },
        { ...usersFormula(t), note: 'Odpowiedź na pytanie „jaka część graczy była w Arenie choć raz”.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odsetki' }),
  },
  {
    id: 'udzialy',
    title: 'Wiersze to nie informacja',
    what: (s) => {
      const t = tot(s);
      const top = topUsers(s);
      const who = top.names.length === 1 ? `Najwięcej próbek ma ${top.names[0]}` : `Najwięcej próbek mają ${listNames(top.names)} (każdy tyle samo)`;
      return `Niebieski pasek: jaka część wierszy tabeli próbek pochodzi od gracza. Szary: jego udział wśród graczy, u każdego ${fmtPct(1 / t.users)}. ${who}: ${fmtPct(share(top.samples, t.samples))} wszystkich wierszy. Suwak pod kartą zmienia odstęp zapisu — teraz ${everyText(s.interval)}, tabela ma ${wierszy(t.samples)}.`;
    },
    why: (s) => {
      const t = tot(s);
      const lo = totals(s.world, STEP_INTERVALS[0]);
      const hi = totals(s.world, STEP_INTERVALS[STEP_INTERVALS.length - 1]);
      const base = totals(s.world, INTERVAL);
      const users = `Liczba graczy stoi: ${fmtInt(t.users)}.`;
      const arena =
        t.arenaUsers === base.arenaUsers
          ? ` Odsetek graczy w Arenie też: ${fmtInt(t.arenaUsers)} z ${fmtInt(t.users)}.`
          : ` Odsetek graczy w Arenie zmienił się z ${fmtInt(base.arenaUsers)} na ${fmtInt(t.arenaUsers)} z ${fmtInt(t.users)}: przy rzadkim zapisie krótka wizyta w Arenie może wpaść między dwie próbki.`;
      return `Przy zapisie ${everyText(STEP_INTERVALS[0])} tabela miałaby ${wierszy(lo.samples)}, a przy zapisie ${everyText(STEP_INTERVALS[STEP_INTERVALS.length - 1])} — ${fmtInt(hi.samples)}. ${users}${arena} Setki wierszy od jednego człowieka mówią o jednym człowieku. Jak porządnie liczyć, gdy wiersze jednej osoby są do siebie podobne, pokażą lekcje 5.6, 5.8 i 12.1. Ostatni krok zbiera całą lekcję w algorytm.`;
    },
    formulas: (s) => {
      const t = tot(s);
      const top = topUsers(s);
      return [
        {
          result: { label: `udział ${top.names[0]} w próbkach`, value: share(top.samples, t.samples), text: fmtPct(share(top.samples, t.samples)), tag: 'udzial-probki' },
          expr: [{ label: `próbki ${top.names[0]}`, value: top.samples, text: fmtInt(top.samples), tag: 'udzial-probki' }, '/', { label: 'wszystkie próbki', value: t.samples, text: fmtInt(t.samples) }],
        },
        {
          result: { label: `udział ${top.names[0]} w graczach`, value: 1 / t.users, text: fmtPct(1 / t.users), tag: 'udzial-gracze' },
          expr: [{ label: 'jeden gracz', value: 1, text: '1', tag: 'udzial-gracze' }, '/', { label: 'wszyscy gracze', value: t.users, text: fmtInt(t.users) }],
        },
      ];
    },
    controls: ['odstep'],
    apply: (s, env) => ({ ...s, phase: 'udzialy', interval: stepInterval(env) }),
  },
  {
    id: 'algorytm',
    title: 'Odpowiedź: jak wybrać jednostkę',
    what: (s) => {
      const t = tot(s);
      return `Algorytm na każde pytanie do danych:\n\n${ALGO.map((a, i) => `**${fmtInt(i + 1)}.** ${a}`).join('\n\n')}\n\nOdpowiedź na pytanie lekcji: Arenę odwiedziło ${fmtInt(t.arenaUsers)} z ${graczy(t.users)} (${fmtPct(share(t.arenaUsers, t.users))}). To pytanie ma ${fmtInt(t.users)} obserwacji, nie ${fmtInt(t.samples)}. A ${fmtPct(share(t.arenaSamples, t.samples))} z raportu to część czasu gry spędzanego w Arenie.${
        Math.abs(share(t.arenaUsers, t.users) - share(t.arenaSamples, t.samples)) * 100 < NEAR_PCT
          ? ' Tym razem obie liczby wyszły prawie równe. To przypadek tego losowania: liczą co innego i przy innych danych się rozjeżdżają.'
          : ''
      }`;
    },
    why: () =>
      `Tabela na scenie to punkt ${fmtInt(ALGO_COLLAPSE + 1)} algorytmu: kolumna „był w Arenie” ma zera i jedynki, a odsetek graczy to ich średnia. Ten sam algorytm wraca w próbkowaniu (lekcja 5.6: na jakim poziomie losować), w testach (lekcja 7.1: tasuj sesje, nie próbki) i w telemetrii 3D (lekcja 12.1). Przy średnich liczonych po próbkach, sesjach i graczach pomoże lekcja 1.13.`,
    formulas: (s) => {
      const t = tot(s);
      return [{ ...usersFormula(t), note: `n = ${fmtInt(t.users)}: tyle obserwacji ma pytanie o graczy.` }];
    },
    apply: (s) => ({ ...s, phase: 'algorytm', interval: INTERVAL }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 0.3: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '0.3',
  title: 'Ile naprawdę masz obserwacji?',
  part: 0,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_0_3,
  question: (s) => {
    const t = tot(s);
    const p = fmtPct(share(t.arenaSamples, t.samples));
    return `Tabela \`probki_pozycji\` z trzech ostatnich dni (zapis ${everyText(s.interval)}) ma **${wierszy(t.samples)}**. W ${fmtInt(t.arenaSamples)} z nich \`strefa = 'arena'\`, czyli ${p}. Kolega pisze w raporcie: „Arenę odwiedza ${p} graczy — policzone na ${fmtInt(t.samples)} obserwacjach”. **Ilu graczy naprawdę było w Arenie, ile obserwacji ma to pytanie i co właściwie mówi liczba ${p}?**`;
  },
  params: [
    {
      id: 'odstep',
      label: 'Odstęp zapisu próbek',
      help: 'Co ile sekund gra zapisuje pozycję awatara. Ruch graczy zostaje ten sam.',
      kind: 'slider',
      default: INTERVAL,
      values: [...STEP_INTERVALS],
      format: (v) => `${fmtInt(v)} s`,
    },
  ],
  setup,
  steps,
  view: timelineView,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
