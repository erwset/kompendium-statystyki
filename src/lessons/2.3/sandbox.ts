/**
 * Lekcja 2.3 — piaskownica: szansa przycięcia, szansa błędu, położenie prostokąta błędu i wybór zdarzenia.
 * Odczyty: szansa „lub” trzema drogami (z pól, z reguły dodawania, przez „nie”), granice „i”, „lub” i „żadne”
 * z samych odsetków oraz iloczyn odsetków („gdyby niezależne”). Liczby z pól — bez losowania.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import { COLS, C_DATA, DAY, ERR_H, bounds, layoutCounts, type Counts, type Layout } from './model';
import { DAY_TITLE, buildScene, eventSegments, sesji, sz, type EventTag } from './scene';

export type SandboxEvent = 'przyciecie' | 'blad' | 'oba' | 'lub' | 'zadne' | 'jedno';

export interface SandboxState {
  L: Layout;
  ev: SandboxEvent;
  counts: Counts;
}

const EVENTS: Array<{ value: SandboxEvent; label: string }> = [
  { value: 'przyciecie', label: 'przycięcie' },
  { value: 'blad', label: 'błąd' },
  { value: 'oba', label: 'oba' },
  { value: 'lub', label: 'lub' },
  { value: 'zadne', label: 'żadne' },
  { value: 'jedno', label: 'dokładnie jedno' },
];

const EVENT_NAME: Record<SandboxEvent, string> = {
  przyciecie: 'szansa przycięcia',
  blad: 'szansa błędu',
  oba: 'szansa obu',
  lub: 'szansa (przycięcie lub błąd)',
  zadne: 'szansa (ani przycięcia, ani błędu)',
  jedno: 'szansa dokładnie jednego problemu',
};

const EVENT_COUNT: Record<SandboxEvent, (c: Counts) => number> = {
  przyciecie: (c) => c.clip,
  blad: (c) => c.err,
  oba: (c) => c.both,
  lub: (c) => c.union,
  zadne: (c) => c.none,
  jedno: (c) => c.one,
};

/** Suwaki: szansa przycięcia co 0,02 (= 1 kolumna), szansa błędu co 0,02 (= 2 kolumny × 20 rzędów). */
export const SB = { clip: { min: 0, max: 0.6, step: 0.02 }, err: { min: 0.02, max: 0.2, step: 0.02 } };

/** Oczekiwana liczba sesji: całkowita z odmianą, ułamkowa z jednym miejscem („ok. 0,8 sesji”). */
function expectedSessions(x: number): string {
  return Math.abs(x - Math.round(x)) < 1e-9 ? sesji(Math.round(x)) : `ok. ${fmtNum(x, 1)} sesji`;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Układ z ustawień: liczba klocków przycięcia, szerokość prostokąta i jego położenie (przycięte do kwadratu). */
export function sandboxLayout(clip: number, err: number, c: number): Layout {
  const k = Math.round(clip * DAY.sessions);
  const w = Math.round((err * DAY.sessions) / ERR_H);
  return { clip: k, w, c: Math.min(COLS - w, Math.max(0, Math.round(c))) };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'clip', label: 'Szansa przycięcia', kind: 'slider', default: DAY.clips / DAY.sessions, ...SB.clip, format: sz },
    { id: 'err', label: 'Szansa błędu', kind: 'slider', default: DAY.errors / DAY.sessions, ...SB.err, format: sz },
    { id: 'c', label: 'Położenie prostokąta błędu (kolumna)', kind: 'slider', default: C_DATA, min: 0, max: COLS - Math.round((SB.err.min * DAY.sessions) / ERR_H), step: 1, format: (v) => `kolumna ${fmtInt(v)}` },
    { id: 'ev', label: 'Wyróżnij zdarzenie', kind: 'choice', default: 'lub', options: EVENTS },
  ],
  intro:
    'Ustaw dwie szanse i położenie prostokąta błędu, a potem wybierz zdarzenie do wyróżnienia. Sprawdź trzy rzeczy: przy jakim położeniu szansa „lub” jest największa, a przy jakim najmniejsza; czy szansa „lub” liczona trzema drogami zawsze wychodzi tak samo; gdzie w przedziale z samych odsetków leży iloczyn. Szeroki prostokąt zatrzymuje się na prawej krawędzi kwadratu.',
  init(env) {
    const clip = num(env.params.clip, DAY.clips / DAY.sessions);
    const err = num(env.params.err, DAY.errors / DAY.sessions);
    const c = num(env.params.c, C_DATA);
    const raw = env.params.ev;
    const ev = (EVENTS.some((e) => e.value === raw) ? raw : 'lub') as SandboxEvent;
    const L = sandboxLayout(clip, err, c);
    return { L, ev, counts: layoutCounts(L) };
  },
  view(s) {
    const segs = eventSegments(s.ev as EventTag, s.counts);
    const n = segs[0].n + segs[1].n;
    return buildScene({
      L: s.L,
      reveal: 'oba',
      emphasize: [s.ev],
      segments: [...segs, { key: 'pasek-granica', n: 0, color: 'accent', tags: ['oba'] }],
      barN: n,
      barTags: [s.ev],
      title: DAY_TITLE,
      caption: `Prostokąt błędu od kolumny ${fmtInt(s.L.c)}. Wyróżnione zdarzenie: ${EVENTS.find((e) => e.value === s.ev)!.label}; pasek z prawej pokazuje jego pole.`,
    });
  },
  formulas(s): LiveFormula[] {
    const c = s.counts;
    const p = (n: number): number => n / c.all;
    const t = (label: string, n: number, tag: string) => ({ label, value: p(n), text: sz(p(n)), tag });
    const out: LiveFormula[] = [
      {
        result: t('szansa „lub” z pól', c.union, 'lub'),
        expr: [{ label: 'sesje z przycięciem lub błędem', value: c.union, text: fmtInt(c.union), tag: 'lub' }, '/', { label: 'wszystkie sesje', value: c.all, text: fmtInt(c.all), tag: 'sesje' }],
      },
      { result: t('szansa „lub” z reguły dodawania', c.union, 'lub'), expr: [t('szansa przycięcia', c.clip, 'przyciecie'), '+', t('szansa błędu', c.err, 'blad'), '−', t('szansa obu', c.both, 'oba')] },
      { result: t('szansa „lub” przez „nie”', c.union, 'lub'), expr: ['1', '−', t('szansa (ani przycięcia, ani błędu)', c.none, 'zadne')] },
    ];
    if (s.ev !== 'lub') {
      const n = EVENT_COUNT[s.ev](c);
      out.push({
        result: t(EVENT_NAME[s.ev], n, s.ev),
        expr: [{ label: 'sesje w zdarzeniu', value: n, text: fmtInt(n), tag: s.ev }, '/', { label: 'wszystkie sesje', value: c.all, text: fmtInt(c.all), tag: 'sesje' }],
      });
    }
    return out;
  },
  readouts(s): Readout[] {
    const c = s.counts;
    const a = c.clip / c.all;
    const b = c.err / c.all;
    const bd = bounds(a, b);
    const prod = a * b;
    return [
      { label: 'sesje: przycięcie / błąd / oba', text: `${fmtInt(c.clip)} / ${fmtInt(c.err)} / ${fmtInt(c.both)}` },
      { label: 'szansa obu (zmierzona na kwadracie)', text: sz(c.both / c.all), value: c.both / c.all, tag: 'oba', strong: true },
      { label: 'szansa obu — z samych odsetków', text: `od ${sz(bd.andLo)} do ${sz(bd.andHi)}`, tag: 'oba' },
      { label: 'szansa „lub” — z samych odsetków', text: `od ${sz(bd.orLo)} do ${sz(bd.orHi)}`, tag: 'lub' },
      { label: 'szansa „żadne” — z samych odsetków', text: `od ${sz(bd.noneLo)} do ${sz(bd.noneHi)}`, tag: 'zadne' },
      { label: 'gdyby niezależne: iloczyn szans', text: `${fmtFixed(prod, 3)} (${expectedSessions(prod * c.all)})`, tag: 'oba' },
    ];
  },
};
