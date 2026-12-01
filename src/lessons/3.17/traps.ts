/**
 * Lekcja 3.17 — pułapki: „jeden garb — jedna grupa” (Galeria, słaby kontra średni) i „średnia spadła, więc build
 * pomógł” (zmiana składu sprzętu przy niezmienionych grupach).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Trap } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import { normalPdf } from '../../stats/prob';
import {
  BIN, DOMAIN, G_MEDIUM, binGroups, G_SHARE, G_WEAK, GALERIA, M_STRONG, M_WEAK, N, SD, T60, W_AFTER, W_WEAK, count, drawMix, firstTwoHumps, mixMean, mixSd, mixSf, type Data, type Mix,
} from './model';
import { WIDE_BOX, WIDE_CAM, chartActors, mixCurves, ms1, pct1, term } from './scene';

const G_DOMAIN: [number, number] = [6, 26];
const T_T60 = fmtNum(T60, 1);
const FPS60 = 60;

// ───────────────────────────── pułapka 1: Galeria ─────────────────────────────

/** Galeria: słaby (kod 0) i średni sprzęt; średni trafia na miejsce 2 histogramu, żeby miał kolor niebieski jak jego krzywa. */
export const drawGaleria = (env: Env): Data => drawMix(env, [G_SHARE, 0, 1 - G_SHARE], [G_WEAK, 0, G_MEDIUM], SD, N);
const G_SF = mixSf(GALERIA, T60);
const G_BELL = normalSf(T60, mixMean(GALERIA), mixSd(GALERIA));
const G_SF_W = normalSf(T60, G_WEAK, SD);
const G_SF_M = normalSf(T60, G_MEDIUM, SD);

const galeriaDemo: Demo<{ data: Data; color: boolean }> = {
  params: [{ id: 'kolor', label: 'Pokoloruj według sprzętu', kind: 'toggle', default: false }],
  init: (env) => ({ data: drawGaleria(env), color: env.params.kolor === true }),
  view: (s) => ({
    camera: WIDE_CAM,
    actors: chartActors({
      id: 'galeria', box: WIDE_BOX, domain: G_DOMAIN, yMax: 80, xStep: 2, xTitle: 'średni czas klatki sesji w Galerii [ms]', yTitle: 'sesje w koszyku',
      bins: binsOf(s.data), color: s.color, names: ['słaby', '', 'średni'],
      curves: mixCurves(GALERIA, N * BIN, { comps: s.color }),
      markers: [{ key: 'prog', x: T60, color: 'accent', text: `${T_T60} ms (${fmtInt(FPS60)} kl./s)`, tag: 'budzet' }],
      shadeFrom: T60,
    }),
    caption: s.color ? 'Pomarańczowe: słaby sprzęt, niebieskie: średni. Kolory to podgląd prawdy z generatora.' : 'Jeden garb, lekko pochylony w prawo. Kolumny ze sprzętem w tabeli nie ma.',
  }),
  readouts: (s) => {
    const v = s.data.values;
    const hw = s.data.hw;
    const nW = count(hw, (g) => g === 0);
    const aW = count(v, (x, i) => x > T60 && hw[i] === 0);
    const aM = count(v, (x, i) => x > T60 && hw[i] === 2);
    return [
      { label: `całość powyżej ${T_T60} ms: wzór / dzwon / dane`, text: `${pct1(G_SF)} / ${pct1(G_BELL)} / ${pct1((aW + aM) / N)}`, value: 100 * G_SF, strong: true },
      { label: `słaby powyżej ${T_T60} ms: wzór / dane`, text: `${pct1(G_SF_W)} / ${pct1(nW > 0 ? aW / nW : 0)}` },
      { label: `średni powyżej ${T_T60} ms: wzór / dane`, text: `${pct1(G_SF_M)} / ${pct1(N - nW > 0 ? aM / (N - nW) : 0)}` },
    ];
  },
  intro: 'Przełącz „Pokoloruj według sprzętu” i porównaj odczyty dla całości i dla grup.',
};
const binsOf = (d: Data): number[][] => binGroups(d.values, d.hw, G_DOMAIN, BIN);

// ───────────────────────────── pułapka 2: zmiana składu ─────────────────────────────

const arenaAt = (w: number): Mix => ({ comps: [{ w, m: M_WEAK }, { w: 1 - w, m: M_STRONG }], sd: SD });
const MEAN_BEFORE = mixMean(arenaAt(W_WEAK));
const MEAN_AFTER = mixMean(arenaAt(W_AFTER));

const shiftDemo: Demo<{ before: number; after: number }> = {
  params: [
    { id: 'przed', label: 'Udział słabego przed (%)', kind: 'slider', default: 100 * W_WEAK, min: 0, max: 100, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'po', label: 'Udział słabego po (%)', kind: 'slider', default: 100 * W_AFTER, min: 0, max: 100, step: 5, format: (v) => `${fmtInt(v)}%` },
  ],
  init: (env) => ({ before: Number(env.params.przed) / 100, after: Number(env.params.po) / 100 }),
  view: (s) => {
    const mb = mixMean(arenaAt(s.before));
    const ma = mixMean(arenaAt(s.after));
    const group = (m: number, key: string): { key: string; f: (x: number) => number; color: 'muted'; width: number } => ({ key, f: (x) => 0.5 * N * BIN * normalPdf(x, m, SD), color: 'muted', width: 1.4 });
    return {
      camera: WIDE_CAM,
      actors: chartActors({
        id: 'sklad', box: WIDE_BOX, domain: DOMAIN, yMax: 80, xStep: 4, xTitle: 'średni czas klatki sesji w Arenie [ms]', yTitle: 'sesje w koszyku',
        curves: [
          group(M_WEAK, 'gw'),
          group(M_STRONG, 'gs'),
          { ...mixCurves(arenaAt(s.before), N * BIN, { comps: false, prefix: 'przed-' })[0], color: 'blue', dashed: true },
          { ...mixCurves(arenaAt(s.after), N * BIN, { comps: false, prefix: 'po-' })[0], color: 'orange' },
        ],
        markers: [
          { key: 'przed', x: mb, color: 'blue', dashed: true, text: `przed: ${ms1(mb)}`, anchor: 'right' },
          { key: 'po', x: ma, color: 'orange', text: `po: ${ms1(ma)}`, anchor: 'right', row: 1 },
        ],
      }),
      caption: 'Cienkie krzywe: dzwony grup (nie ruszają się). Przerywana niebieska: całość przed, pomarańczowa: całość po.',
    };
  },
  formulas: (s) => {
    const ma = mixMean(arenaAt(s.after));
    return [{ result: term('średnia po (ms)', ma, fmtFixed(ma, 2), 'po'), expr: [term('udział słabego po', s.after, fmtNum(s.after, 2)), '×', term('środek słabego', M_WEAK, fmtNum(M_WEAK)), '+', term('udział mocnego po', 1 - s.after, fmtNum(1 - s.after, 2)), '×', term('środek mocnego', M_STRONG, fmtNum(M_STRONG))] }];
  },
  readouts: (s) => {
    const mb = mixMean(arenaAt(s.before));
    const ma = mixMean(arenaAt(s.after));
    return [
      { label: 'średnia przed', text: ms1(mb), value: mb },
      { label: 'średnia po', text: ms1(ma), value: ma },
      { label: 'zmiana średniej', text: `${fmtSigned(ma - mb, 1)} ms`, strong: true },
      { label: 'środki grup przed i po', text: `słaby ${ms1(M_WEAK)}, mocny ${ms1(M_STRONG)} — bez zmian` },
    ];
  },
  intro: 'Przesuwaj udział słabego „przed” i „po”. Grupy stoją w miejscu, a średnia całości i tak się zmienia.',
};

export const traps: Trap[] = [
  {
    id: 'jeden-garb',
    title: 'Jeden garb — jedna grupa',
    claim: `„W Galerii histogram ma jeden garb, więc sprzęt nie ma znaczenia; ${fmtPct(G_SF)} sesji ma średnio poniżej ${fmtInt(FPS60)} klatek na sekundę.”`,
    body: `Słaby i średni sprzęt różnią się w Galerii o ${fmtNum(G_WEAK - G_MEDIUM, 1)} ms przy odchyleniu ${fmtNum(SD)} ms w każdej grupie, czyli o ${fmtNum((G_WEAK - G_MEDIUM) / SD, 1)} odchylenia. Przy udziałach ${fmtInt(100 * G_SHARE)}/${fmtInt(100 * (1 - G_SHARE))} dolina pojawia się dopiero od ok. ${fmtNum(firstTwoHumps(G_SHARE) / SD, 1)} odchylenia, więc całość wygląda jak jeden lekko skośny dzwon. Jeden dzwon o tej samej średniej i odchyleniu daje prawie ten sam odsetek powyżej ${T_T60} ms: ${pct1(G_BELL)} wobec ${pct1(G_SF)}.\n\nAle w grupach: słaby sprzęt przekracza ${T_T60} ms w ${pct1(G_SF_W)} sesji, średni w ${pct1(G_SF_M)}. Brak drugiego garbu nie znaczy brak grup — znaczy tylko, że środki leżą blisko. Sprawdzian: rozbij dane według kolumny, która może być grupą, i policz odsetek w każdej grupie osobno.`,
    watch: `Przełącz „Pokoloruj według sprzętu”: pod jednym garbem siedzą dwie grupy. Porównaj odsetek powyżej ${T_T60} ms dla całości i dla grup.`,
    demo: galeriaDemo,
    fix: { lessonId: '1.14', text: 'Rozbijanie na warstwy' },
  },
  {
    id: 'zmiana-skladu',
    title: 'Średnia spadła, więc build pomógł',
    claim: `„Po wdrożeniu średni czas klatki w Arenie spadł z ${fmtNum(MEAN_BEFORE, 1)} do ${fmtNum(MEAN_AFTER, 1)} ms — build pomógł.”`,
    body: `W tym samym tygodniu udział słabego sprzętu spadł z ${fmtPct(W_WEAK)} do ${fmtPct(W_AFTER)}. W każdej grupie nic się nie zmieniło: słaby dalej ma środek ${fmtNum(M_WEAK)} ms, mocny ${fmtNum(M_STRONG)} ms. Nowa średnia to ta sama średnia ważona z nowymi wagami: ${fmtNum(W_AFTER)} × ${fmtNum(M_WEAK)} + ${fmtNum(1 - W_AFTER)} × ${fmtNum(M_STRONG)} = ${fmtNum(MEAN_AFTER, 1)} ms. Cały spadek o ${fmtNum(MEAN_BEFORE - MEAN_AFTER, 1)} ms to zmiana składu, czyli [[efekt składu]] z lekcji 2.5.\n\nZanim przypiszesz zmianę buildowi, porównaj średnie w każdej grupie osobno albo wyrównaj skład przed i po.`,
    watch: 'Ustaw ten sam udział „przed” i „po”: krzywe całości się pokryją. Potem zmieniaj tylko udział „po”.',
    demo: shiftDemo,
    fix: { lessonId: '11.11', text: 'Wyrównywanie składu' },
  },
];
