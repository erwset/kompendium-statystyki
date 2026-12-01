import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import type { Color, Demo, Env, Trap } from '../../engine/types';
import { CFG1, CORR_RANGE, N3, STREAM_W1, drawWorld1, r2, stats1, worldsOf, type Stats1, type Stats2, type World1, type World2, type World3 } from './model';
import { F_TRAP, LOAD_HI, LOAD_LO, flatScene, type FlatPanel } from './scene';

const sms = (x: number): string => (Number.isFinite(x) ? `${fmtSigned(r2(x), 2)} ms` : '—');
const BX = 1.5;   // pasy: −1,5 (bez zmiany) i +1,5 (ze zmianą)

/** Para kresek średnich nad dwoma pasami (x w jednostkach panelu). */
const meanSegs = (key: string, lo: number, hi: number, dx = 0, half = 0.6, color: Color = 'ink'): FlatPanel['segs'] =>
  Number.isFinite(lo) && Number.isFinite(hi)
    ? [{ key: `${key}-lo`, a: [-BX + dx - half, lo], b: [-BX + dx + half, lo], color }, { key: `${key}-hi`, a: [BX + dx - half, hi], b: [BX + dx + half, hi], color }]
    : [];

function panelW2(w: World2, s: Stats2, on: boolean, box: FlatPanel['box'], yAxis: boolean, title?: string): FlatPanel {
  const titleDy = title ? 1.6 : undefined;
  const inside = (i: number): boolean => w.mem[i] >= s.slice.lo && w.mem[i] <= s.slice.hi;
  return {
    id: 'p2', box, xDom: [-3, 3], yAxis, title, titleDy, xTitle: 'build',
    xTicks: [{ v: -BX, label: 'stary' }, { v: BX, label: 'nowy' }],
    points: w.ms.map((v, i) => ({ key: `b${i}`, x: (w.build[i] ? BX : -BX) + w.jit[i], y: v, color: (w.build[i] ? 'orange' : 'blue') as Color, opacity: on && !inside(i) ? 0.1 : 0.8 })),
    segs: on ? meanSegs('s', s.slice.meanOld, s.slice.meanNew, 0, 0.6, 'accent') : meanSegs('o', s.meanOld, s.meanNew),
    labels: [{ key: 'd', x: 0, y: 31, text: on ? `w plastrze pamięci: ${sms(s.slice.diff)}` : `bez kontroli: ${sms(s.total)}`, color: 'accent' }],
  };
}
function panelW1(w: World1, s: Stats1, on: boolean, box: FlatPanel['box'], yAxis: boolean, title?: string): FlatPanel {
  const titleDy = title ? 1.6 : undefined;
  const off = (h: number): number => (h - 1) * 0.5;
  return {
    id: 'p1', box, xDom: [-3, 3], yAxis, title, titleDy, xTitle: 'cienie (w pasie: słaby, średni, mocny)',
    xTicks: [{ v: -BX, label: 'niskie' }, { v: BX, label: 'wysokie' }],
    points: w.ms.map((v, i) => ({ key: `a${i}`, x: (w.high[i] ? BX : -BX) + off(w.hw[i]) + w.jit[i] * 0.35, y: v, color: (w.high[i] ? 'orange' : 'blue') as Color, opacity: 0.8 })),
    segs: on ? s.layers.flatMap((l, h) => meanSegs(`l${h}`, l.meanLow, l.meanHigh, off(h), 0.2, 'accent')) : meanSegs('o', s.meanLow, s.meanHigh),
    labels: [{ key: 'd', x: 0, y: 31, text: on ? `po kontroli sprzętu: ${sms(s.adjusted)}` : `bez kontroli: ${sms(s.naive)}`, color: 'accent' }],
  };
}

// ───────────── pułapka 1: kontrola pośrednika ─────────────
const demo1: Demo<{ on: boolean; w: World2; s: Stats2 }> = {
  params: [{ id: 'kontrola', label: 'Kontroluj pamięć GPU', kind: 'toggle', default: false }],
  init: (env) => { const d = worldsOf(env); return { on: Boolean(env.params.kontrola), w: d.w2, s: d.s2 }; },
  view: (d) => flatScene(F_TRAP, [panelW2(d.w, d.s, d.on, [-8, 9, -5.2, 5.2], true)], d.on ? 'Kontrola pamięci: zostaje tylko plaster pamięci, reszta przygasa.' : 'Wszystkie sesje: nowy build (pomarańczowe) i stary (niebieskie).'),
  readouts: (d) => [
    { label: 'różnica bez kontroli', text: sms(d.s.total), value: r2(d.s.total), strong: !d.on },
    { label: 'różnica przy ustalonej pamięci', text: sms(d.s.slice.diff), value: r2(d.s.slice.diff), strong: d.on },
  ],
};

// ───────────── pułapka 2: filtr po zderzaku ─────────────
interface D3 { on: boolean; w: World3; rep: readonly boolean[]; all: { corr: number; slope: number; intercept: number }; sel: { corr: number; slope: number; intercept: number } }
const demo2: Demo<D3> = {
  params: [{ id: 'tylko', label: 'Tylko sesje ze zgłoszeniem', kind: 'toggle', default: false }],
  init: (env) => { const d = worldsOf(env); return { on: Boolean(env.params.tylko), w: d.w3, rep: d.rep, all: d.s3.all, sel: d.s3.rep }; },
  view: (d) => {
    const f = d.on ? d.sel : d.all, y = (l: number): number => f.intercept + f.slope * l;
    const panel: FlatPanel = {
      id: 'p3', box: [-8, 9, -5.2, 5.2], xDom: [LOAD_LO, LOAD_HI], yAxis: true, xTitle: 'czas ładowania [s]',
      xTicks: [2, 4, 6, 8, 10].map((v) => ({ v, label: String(v) })),
      points: d.w.ms.map((v, i) => ({ key: `c${i}`, x: Math.min(LOAD_HI, Math.max(LOAD_LO, d.w.load[i])), y: v, color: (d.rep[i] ? 'accent' : 'neutral') as Color, opacity: d.on && !d.rep[i] ? 0.08 : 0.75 })),
      segs: [{ key: 'f', a: [LOAD_LO, y(LOAD_LO)], b: [LOAD_HI, y(LOAD_HI)], color: d.on ? 'accent' : 'ink' }],
      labels: [{ key: 'd', x: 6.5, y: 31, text: `korelacja ${d.on ? 'wśród zgłoszonych' : 'we wszystkich'}: ${fmtFixed(f.corr, 2)}`, color: 'accent' }],
    };
    return flatScene(F_TRAP, [panel], d.on ? 'Tylko zgłoszone: kształt „L” i ujemny związek.' : 'Wszystkie sesje: okrągła chmura bez związku.');
  },
  readouts: (d) => [
    { label: 'korelacja we wszystkich sesjach', text: fmtFixed(d.all.corr, 2), value: r2(d.all.corr), strong: !d.on },
    { label: 'korelacja wśród zgłoszonych', text: fmtFixed(d.sel.corr, 2), value: r2(d.sel.corr), strong: d.on },
  ],
};

// ───────────── pułapka 3: to samo zniknięcie, przeciwne diagramy ─────────────
const CFG1_ZERO = { ...CFG1, effect: 0 };
const ZERO = new Map<number, { w: World1; s: Stats1 }>();
function zeroWorld(env: Env): { w: World1; s: Stats1 } {
  let hit = ZERO.get(env.seed);
  if (!hit) { const w = drawWorld1(CFG1_ZERO, env.rng(STREAM_W1)); hit = { w, s: stats1(w) }; if (ZERO.size > 20) ZERO.clear(); ZERO.set(env.seed, hit); }
  return hit;
}
const demo3: Demo<{ on: boolean; w1: World1; s1: Stats1; w2: World2; s2: Stats2 }> = {
  params: [{ id: 'kontrola', label: 'Kontroluj trzecią zmienną (oba światy)', kind: 'toggle', default: false }],
  init: (env) => {
    const z = zeroWorld(env), d = worldsOf(env);
    return { on: Boolean(env.params.kontrola), w1: z.w, s1: z.s, w2: d.w2, s2: d.s2 };
  },
  view: (d) => flatScene(F_TRAP, [
    panelW1(d.w1, d.s1, d.on, [-8.6, -0.8, -5.2, 4.2], true, 'sprzęt → cienie, sprzęt → klatka'),
    panelW2(d.w2, d.s2, d.on, [1.6, 9.6, -5.2, 4.2], false, 'build → pamięć → klatka'),
  ], 'Lewo: świat 1 bez wpływu cieni. Prawo: świat 2. Po kontroli w obu różnica jest dużo mniejsza niż bez kontroli.'),
  readouts: (d) => [
    { label: 'świat 1 (sprzęt): bez kontroli', text: sms(d.s1.naive), value: r2(d.s1.naive), strong: !d.on },
    { label: 'świat 1 (sprzęt): po kontroli', text: sms(d.s1.adjusted), value: r2(d.s1.adjusted), strong: d.on },
    { label: 'świat 2 (pamięć): bez kontroli', text: sms(d.s2.total), value: r2(d.s2.total), strong: !d.on },
    { label: 'świat 2 (pamięć): po kontroli', text: sms(d.s2.slice.diff), value: r2(d.s2.slice.diff), strong: d.on },
  ],
};

export const traps: Trap[] = [
  { id: 'kontrola-po-zmianie', title: 'Kontrola zmiennych zmierzonych po wdrożeniu',
    claim: '„Kontroluję wszystko, co mierzymy po wdrożeniu — im więcej, tym czyściej.”',
    body: 'Kusi, bo dodatkowe kolumny „tłumaczą rozrzut”. Błąd: zmienne zmierzone po zmianie (zużycie pamięci, FPS, liczba przycięć) często są [[pośrednik|pośrednikami]]. Build działa właśnie przez nie, więc kontrola zjada efekt, o który pytamy. Wyrównywać warto tylko cechy sprzed zmiany.',
    watch: 'Przełącz „Kontroluj pamięć GPU” i porównaj dwa odczyty: różnica bez kontroli i przy ustalonej pamięci.',
    demo: demo1, fix: { lessonId: '11.11', text: 'Wyrównanie składu cechami sprzed zmiany' } },
  { id: 'tylko-zgloszenia', title: 'Analiza samych zgłoszeń',
    claim: '„Patrzę tylko na sesje ze zgłoszeniem — tam są problemy, więc tam szukam przyczyn.”',
    body: `Kusi, bo zgłoszenia są ciekawsze. Błąd: zgłoszenie jest [[zderzak|zderzakiem]] dla wszystkiego, co je wywołuje. Wewnątrz zgłoszeń pojawiają się związki, których w Stacji nie ma. Przy ${fmtInt(N3)} sesjach korelacja wśród zgłoszonych wychodzi zwykle od ${fmtFixed(CORR_RANGE[0], 2)} do ${fmtFixed(CORR_RANGE[1], 2)} (300 ziaren), choć w całości wynosi około 0. To [[obciążenie doboru]] w czystej postaci.`,
    watch: 'Przełącz „Tylko sesje ze zgłoszeniem” i patrz, jak okrągła chmura zmienia się w kształt „L”, a linia się pochyla.',
    demo: demo2, fix: { lessonId: '5.12', text: 'Obciążenie doboru i przeżywalność' } },
  { id: 'znikniecie-rozstrzyga', title: 'Zniknięcie różnicy nie mówi, dlaczego zniknęła',
    claim: '„Różnica zniknęła po kontroli, więc to zmienna wyjaśnia efekt — build nie działa.”',
    body: 'Kusi, bo „kontrola usunęła efekt”. Błąd: zniknięcie wygląda tak samo dla [[zmienna zakłócająca|zmiennej zakłócającej]] (efekt był pozorny) i dla pośrednika (efekt był prawdziwy, tylko idzie przez zmienną). Liczby tego nie rozstrzygną. Rozstrzyga diagram: czy trzecia zmienna istniała przed zmianą, czy jest jej skutkiem.',
    watch: 'Włącz kontrolę: w obu panelach różnica topnieje. Po lewej sprzęt był przed cieniami (efekt był pozorny), po prawej pamięć jest skutkiem buildu (efekt był prawdziwy).',
    demo: demo3, fix: { lessonId: '11.1', text: 'Wiele wyjaśnień jednej zależności' } },
];
