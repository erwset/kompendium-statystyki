/**
 * Lekcja 2.6 — piaskownica: szansa w jednym powtórzeniu, liczba sesji, paczki, prosta n × p i symulacja roku.
 *
 * Wykres na osi logarytmicznej (1…10 000 sesji), pod nim kalendarz 365 dni. Rachunki bez losowania; losowy
 * jest tylko kalendarz z akcji „Symuluj 365 dni” (porcje po 30 dni). Paczki: błąd psuje naraz całą paczkę
 * k sesji, więc niezależnych powtórzeń jest tyle, ile paczek (ostatnia może być niepełna).
 */
import { fmtCount, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Demo, FormulaTerm, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { APPROX_LIMIT, BATCH_SIZES, DAY_SESSIONS, P_ERR, STREAM_SANDBOX, T_HALF, T_HIGH, YEAR_DAYS, atLeast, blocksOf, drawDays, firstReaching, none, zeroDays } from './model';
import { CAL_SANDBOX, CAM, CHART_SANDBOX, P4, assemble, calendarBlocks, calendarCols, curveSeries, dni, fp, fadd, legendLabel, linePoints, markerParts, pair, sesjachLoc, sesji, titleLabel } from './scene';

export interface SandboxState {
  p: number;
  n: number;
  /** Rozmiar paczki z suwaka i czy paczki są włączone (k = 1, gdy wyłączone). */
  kSlider: number;
  batched: boolean;
  line: boolean;
  /** Kalendarz: liczba sesji z błędem w kolejnych dniach (puste — jeszcze nie symulowano). */
  days: number[];
}

export const P_VALUES = [0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5];
export const N_VALUES = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
/** Porcja akcji „Symuluj 365 dni”. */
export const SIM_CHUNK = 30;
/** Szukanie najmniejszego n kończy się na tylu sesjach. */
export const SEARCH_LIMIT = 1_000_000;

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Efektywny rozmiar paczki. */
export const kOf = (s: Pick<SandboxState, 'kSlider' | 'batched'>): number => (s.batched ? s.kSlider : 1);
/** Niezależne powtórzenia przy n sesjach. */
export const trialsOf = (s: Pick<SandboxState, 'n' | 'kSlider' | 'batched'>): number => blocksOf(s.n, kOf(s));
/**
 * Odpowiednik dodawania szans: liczba niezależnych powtórzeń × szansa w jednym powtórzeniu.
 * Bez paczek to n × p; w paczkach powtórzeniem jest paczka (5 000 sesji po 10 → 500 × p), a n × p to tylko
 * średnia liczba błędnych sesji.
 */
export const addOf = (s: Pick<SandboxState, 'n' | 'p' | 'kSlider' | 'batched'>): number => trialsOf(s) * s.p;
/** Nazwa wyniku dodawania (inna przy paczkach, bo mnożymy liczbę paczek, nie sesji). */
const addLabel = (k: number): string => (k > 1 ? 'paczki × p (dodawanie)' : 'n × p (dodawanie)');

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

const CHART_TITLE_Y = 8.6;
const CAL_TITLE_Y = -4.15;
const CAL_COUNT_Y = -7.7;
const LEGEND_Y = -9.4;

function view(s: SandboxState): SceneSpec {
  const f = CHART_SANDBOX;
  const k = kOf(s);
  const m = trialsOf(s);
  const pr = pair(none(s.p, m), P4);
  const add = addOf(s);
  const mk = markerParts(f, { n: s.n, ...pr, add: s.line ? { value: add, text: fadd(add) } : null });
  // prosta dodawania: przy paczkach rośnie o p na każdą paczkę, czyli o p / k na sesję
  const series = curveSeries(f, { p: s.p, k, line: s.line }).map((x) => (x.key === 'prosta' && k > 1 ? { ...x, points: linePoints(f, s.p / k) } : x));
  const simulated = s.days.length;
  const blue = zeroDays(s.days);
  const x1 = CAL_SANDBOX.x0 + calendarCols(CAL_SANDBOX, YEAR_DAYS) * CAL_SANDBOX.pitch;
  const calLabels: LabelItem[] = [
    { key: 'cal-tytul', pos: [0, CAL_TITLE_Y, 0.1], text: `rok: ${dni(YEAR_DAYS)}, każdy po ${sesji(s.n)}`, style: 'muted', keepLit: true },
    simulated === 0
      ? { key: 'cal-bez', pos: [CAL_SANDBOX.x0, CAL_COUNT_Y, 0.1], text: `kliknij „Symuluj ${fmtInt(YEAR_DAYS)} dni”`, style: 'muted', anchor: 'left', keepLit: true }
      : { key: 'cal-bez', pos: [CAL_SANDBOX.x0, CAL_COUNT_Y, 0.1], text: `bez błędu: ${dni(blue)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['bez-bledu'], keepLit: true },
  ];
  if (simulated > 0) calLabels.push({ key: 'cal-z', pos: [x1, CAL_COUNT_Y, 0.1], text: `z błędem: ${dni(simulated - blue)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['z-bledem'], keepLit: true });
  const kText = k > 1 ? `, paczka = ${sesji(k)}` : '';
  return assemble({
    camera: CAM,
    frame: f,
    series: [...series, ...mk.series],
    dots: mk.dots,
    blocks: calendarBlocks(CAL_SANDBOX, YEAR_DAYS, simulated > 0 ? s.days : null, simulated),
    labels: [
      titleLabel(`szansa ${fp(s.p)} w jednym powtórzeniu${kText}`, CHART_TITLE_Y),
      ...mk.labels,
      ...calLabels,
      legendLabel('niebieskie: ani razu · pomarańczowe: co najmniej raz · klocek = dzień', LEGEND_Y),
    ],
    caption: `Przy ${sesjachLoc(s.n)} (${fmtCount(m, 'niezależne powtórzenie', 'niezależne powtórzenia', 'niezależnych powtórzeń')}) szansa „co najmniej raz” to ${pr.leastText}.${simulated > 0 ? ` Kalendarz: ${dni(blue)} z ${fmtInt(simulated)} bez błędu.` : ''}`,
  });
}

function minNText(p: number, target: number, k: number): { text: string; value?: number } {
  const n = firstReaching(p, target, k, SEARCH_LIMIT);
  return n === null ? { text: `ponad ${sesji(SEARCH_LIMIT)}` } : { text: sesji(n), value: n };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'p', label: 'Szansa w jednym powtórzeniu', kind: 'slider', default: P_ERR, values: P_VALUES, scale: 'log', format: (v) => fp(v) },
    { id: 'n', label: 'Liczba sesji n', kind: 'slider', default: DAY_SESSIONS, values: N_VALUES, scale: 'log', format: (v) => sesji(v) },
    { id: 'paczki', label: 'Błędy w paczkach', kind: 'toggle', default: false, help: 'Błąd psuje naraz całą paczkę sesji (jedną instancję serwera).' },
    { id: 'k', label: 'Rozmiar paczki', kind: 'slider', default: 10, values: [...BATCH_SIZES], format: (v) => sesji(v) },
    { id: 'prosta', label: 'Pokaż prostą n × p', kind: 'toggle', default: true },
  ],
  intro: `Ustaw szansę w jednym powtórzeniu i liczbę sesji — wykres pokaże obie strony: „ani razu” i „co najmniej raz”. Sprawdź: przy jakim n prosta n × p odkleja się od krzywej; jak włączenie paczek zmienia szansę dnia bez błędu, choć średnia liczba błędnych sesji zostaje ta sama. Akcja „Symuluj ${fmtInt(YEAR_DAYS)} dni” wypełnia kalendarz dniami po n sesji.`,
  init(env) {
    const p = num(env.params.p, P_ERR);
    const n = Math.max(1, Math.round(num(env.params.n, DAY_SESSIONS)));
    const kSlider = Math.max(1, Math.round(num(env.params.k, 10)));
    return { p, n, kSlider, batched: env.params.paczki === true, line: env.params.prosta !== false, days: [] };
  },
  view,
  readouts(s): Readout[] {
    const k = kOf(s);
    const m = trialsOf(s);
    const pr = pair(none(s.p, m), P4);
    const out: Readout[] = [
      { label: 'ani razu', text: pr.noneText, value: pr.none, tag: 'ani-razu' },
      { label: 'co najmniej raz', text: pr.leastText, value: pr.least, tag: 'co-najmniej', strong: true },
      { label: addLabel(k), text: fadd(addOf(s)), value: addOf(s), tag: 'dodawanie' },
    ];
    const h = minNText(s.p, T_HALF, k);
    const w = minNText(s.p, T_HIGH, k);
    out.push({ label: `najmniejsze n, przy którym co najmniej raz ≥ ${fmtPct(T_HALF)}`, text: h.text, ...(h.value !== undefined ? { value: h.value } : {}) });
    out.push({ label: `najmniejsze n, przy którym co najmniej raz ≥ ${fmtPct(T_HIGH)}`, text: w.text, ...(w.value !== undefined ? { value: w.value } : {}) });
    if (s.days.length > 0) {
      const blue = zeroDays(s.days);
      out.push({ label: `dni bez błędu w symulacji (z ${fmtInt(s.days.length)})`, text: fmtInt(blue), value: blue, tag: 'bez-bledu' });
      const exp = s.days.length * none(s.p, m);
      out.push({ label: 'tyle średnio z rachunku', text: fmtNum(exp, 1), value: exp });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const k = kOf(s);
    const m = trialsOf(s);
    const pr = pair(none(s.p, m), P4);
    const nTerm = k > 1 ? term('liczba niezależnych paczek', m, fmtInt(m)) : term('liczba sesji', s.n, fmtInt(s.n), 'n');
    const out: LiveFormula[] = [
      {
        result: term('ani razu', none(s.p, m), pr.noneText, 'ani-razu'),
        expr: ['(', '1', '−', term('szansa w jednym powtórzeniu', s.p, fp(s.p)), ')', 'do potęgi', nTerm],
        ...(k > 1
          ? { note: `Paczki po ${fmtInt(k)}: ${sesji(s.n)} to ${fmtInt(m)} niezależnych powtórzeń${s.n % k === 0 ? '' : ' (ostatnia paczka niepełna)'}. Błąd psuje całą paczkę naraz.` }
          : {}),
      },
      { result: term('co najmniej raz', atLeast(s.p, m), pr.leastText, 'co-najmniej'), expr: ['1', '−', term('ani razu', pr.none, pr.noneText, 'ani-razu')] },
      {
        result: term(addLabel(k), addOf(s), fadd(addOf(s)), 'dodawanie'),
        expr: [k > 1 ? term('liczba niezależnych paczek', m, fmtInt(m)) : term('liczba sesji', s.n, fmtInt(s.n), 'n'), '×', term('szansa w jednym powtórzeniu', s.p, fp(s.p))],
        note:
          addOf(s) > 1
            ? `Wynik większy niż 1 nie jest szansą: dodawanie liczy kilka razy przypadki, w których błąd trafił ${k > 1 ? 'dwie albo więcej paczek' : 'dwie albo więcej sesji'}.`
            : addOf(s) <= APPROX_LIMIT + 1e-12
              ? 'Mały iloczyn: dodawanie jest tu niegroźnym przybliżeniem „co najmniej raz”.'
              : `Iloczyn powyżej ${fmtNum(APPROX_LIMIT)}: dodawanie już wyraźnie zawyża.`,
      },
    ];
    if (s.days.length > 0) {
      const blue = zeroDays(s.days);
      out.push({
        result: term('dni bez błędu w symulacji', blue, fmtInt(blue), 'bez-bledu'),
        expr: [term('dni zasymulowane', s.days.length, fmtInt(s.days.length)), '−', term('dni z błędem', s.days.length - blue, fmtInt(s.days.length - blue), 'z-bledem')],
        note: `${verbFor(blue, 'Wyszedł', 'Wyszły', 'Wyszło')} ${dni(blue)} bez błędu, a rachunek daje średnio ${fmtNum(s.days.length * none(s.p, m), 1)}.`,
      });
    }
    return out;
  },
  actions: [
    {
      id: 'symuluj-rok',
      label: `Symuluj ${fmtInt(YEAR_DAYS)} dni`,
      *run(state, env) {
        const parent = env.rng(STREAM_SANDBOX);
        const k = kOf(state);
        let days: number[] = [];
        let cur: SandboxState = { ...state, days };
        while (days.length < YEAR_DAYS) {
          const chunk = Math.min(SIM_CHUNK, YEAR_DAYS - days.length);
          days = [...days, ...drawDays(parent, chunk, state.p, state.n, k)];
          cur = { ...state, days };
          if (days.length < YEAR_DAYS) yield cur;
        }
        return cur;
      },
      progress: (s) => s.days.length / YEAR_DAYS,
    },
  ],
};
