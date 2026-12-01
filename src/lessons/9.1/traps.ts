/**
 * Pułapki 9.1: prosta x od y ≠ prosta y od x; przedłużanie prostej poza dane (Arena, awatary);
 * jedna dziwna sesja przechyla prostą (30 sesji + bot 60 ms).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, Trap, Vec3 } from '../../engine/types';
import { pearson } from '../../stats/describe';
import { DEFAULT_PAIR } from '../../world';
import { ARENA_AV, ARENA_CUT, ARENA_FAR, ARENA_Y, BOT_MS, N_BOT, UNIT, arenaTruth, drawBig, drawBot, fit, shownFit, type Pair } from './model';
import { CAM_FRONT, CH5, CH_BIG, axes, dots, lineSeries, segments, sx, sy, type Chart } from './scene';

// ───────────── 1. prosta obiektów od czasu ─────────────

const SLOPE_TRUE = (DEFAULT_PAIR.strength * DEFAULT_PAIR.ySd) / (DEFAULT_PAIR.xSd / UNIT);
const SLOPE_REV = DEFAULT_PAIR.ySd / (DEFAULT_PAIR.strength * (DEFAULT_PAIR.xSd / UNIT));

interface RevState { p: Pair; horizontal: boolean }
const reverseDemo: Demo<RevState> = {
  params: [{ id: 'poziome', label: 'odstępy poziome (prosta obiektów od czasu)', kind: 'toggle', default: false }],
  init: (env) => ({ p: drawBig(env), horizontal: Boolean(env.params.poziome) }),
  view: (s) => {
    const c = CH_BIG, f = shownFit(s.p), mx = f.meanX, my = f.meanY;
    const revA = my - f.reverse * mx;
    const series = [lineSeries(c, f.intercept, f.slope, 'yx', 'orange')];
    if (s.horizontal) series.push(lineSeries(c, revA, f.reverse, 'xy', 'accent', { tags: ['odwrotna'] }));
    const actors: ActorSpec[] = [
      ...axes(c), dots(c, s.p.x, s.p.y, { size: 0.16, opacity: () => 0.75 }),
      s.horizontal ? segments(c, s.p.x, s.p.y, 0, 0, 1, 'odstepy', { a: revA, b: f.reverse }) : segments(c, s.p.x, s.p.y, f.intercept, f.slope),
      { kind: 'lines', id: 'prosta', series },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'yx', pos: [c.x0 + c.w - 0.1, c.y0 + c.h - 0.4, 0], text: `czas od obiektów: ${fmtFixed(f.slope, 2)} ms na 100 obiektów`, style: 'value', color: 'orange', anchor: 'right' },
        ...(s.horizontal ? [{ key: 'xy', pos: [c.x0 + c.w - 0.1, c.y0 + c.h - 1.05, 0] as Vec3, text: `obiekty od czasu: ${fmtFixed(f.reverse, 2)} ms na 100 obiektów`, style: 'value' as const, color: 'accent' as const, anchor: 'right' as const }] : []),
      ] },
    ];
    return { camera: CAM_FRONT, actors, caption: s.horizontal ? 'Druga prosta minimalizuje odstępy poziome — jest stromsza.' : 'Prosta regresji minimalizuje odstępy pionowe.' };
  },
  readouts: (s) => {
    const f = shownFit(s.p), r = pearson(s.p.x, s.p.y);
    return [
      { label: 'korelacja (w tym losowaniu)', text: fmtFixed(r, 2), value: r },
      { label: 'nachylenie: czas od obiektów', text: `${fmtFixed(f.slope, 2)} ms na 100 obiektów`, value: f.slope, strong: true },
      { label: 'prosta obiektów od czasu, w ms na 100 obiektów', text: fmtFixed(f.reverse, 2), value: f.reverse, strong: s.horizontal },
    ];
  },
  intro: 'Włącz odstępy poziome i porównaj nachylenia obu prostych.',
};

// ───────────── 2. przedłużanie prostej (Arena, awatary) ─────────────

const CH_ARENA: Chart = { ...CH5, xDom: [0, 70], yDom: [0, 30] };
const IN = ARENA_AV.map((_, i) => i).filter((i) => ARENA_AV[i] <= ARENA_CUT);
const AX = IN.map((i) => ARENA_AV[i]), AY = IN.map((i) => ARENA_Y[i]);
const AFIT = fit(AX, AY);
const A_PRED = AFIT.intercept + AFIT.slope * ARENA_FAR;
const A_MEAS = ARENA_Y[ARENA_AV.length - 1];

interface ArenaState { all: boolean }
const arenaDemo: Demo<ArenaState> = {
  params: [{ id: 'reszta', label: 'pokaż resztę sesji', kind: 'toggle', default: false }],
  init: (env) => ({ all: Boolean(env.params.reszta) }),
  view: (s) => {
    const c = CH_ARENA, show = s.all ? ARENA_AV.length : IN.length;
    const xs = ARENA_AV.slice(0, show), ys = ARENA_Y.slice(0, show);
    const curve: Vec3[] = Array.from({ length: 31 }, (_, k) => { const a = (k / 30) * c.xDom[1]; return [sx(c, a), sy(c, Math.min(c.yDom[1], arenaTruth(a))), 0.08]; });
    const labels: LabelItem[] = [
      { key: 'pred', pos: [sx(c, ARENA_FAR) - 0.35, sy(c, A_PRED) - 0.1, 0.2], text: `prosta: ${fmtFixed(A_PRED, 1)} ms`, style: 'value', color: 'orange', anchor: 'right' },
    ];
    if (s.all) labels.push({ key: 'pomiar', pos: [sx(c, ARENA_FAR) - 0.35, sy(c, A_MEAS) + 0.1, 0.2], text: `pomiar: ${fmtFixed(A_MEAS, 1)} ms`, style: 'value', color: 'blue', anchor: 'right' },
      { key: 'prawda', pos: [c.x0 + c.w - 0.1, c.y0 + 0.45, 0], text: 'przerywana: prawda, tylko w symulacji', style: 'muted', anchor: 'right' });
    const series = [
      lineSeries(c, AFIT.intercept, AFIT.slope, 'dane', 'orange', { xRange: [AX[0], ARENA_CUT] }),
      lineSeries(c, AFIT.intercept, AFIT.slope, 'dalej', 'orange', { xRange: [ARENA_CUT, ARENA_FAR], dashed: true, width: 2 }),
    ];
    if (s.all) series.push({ key: 'prawda', points: curve, color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    const actors: ActorSpec[] = [
      ...axes(c, 'awatary w Arenie', 'czas klatki (ms)'),
      dots(c, xs, ys, { info: (i) => `sesja ${i + 1}: ${fmtInt(xs[i])} awatarów, ${fmtFixed(ys[i], 1)} ms` }),
      { kind: 'lines', id: 'prosta', series },
      { kind: 'blocks', id: 'przewidywanie', shape: 'sphere', items: [{ key: 'p', pos: [sx(c, ARENA_FAR), sy(c, A_PRED), 0.2], size: 0.34, color: 'accent' }] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: CAM_FRONT, actors, caption: s.all ? 'Reszta sesji leży nad przedłużeniem: zależność jest wygięta.' : `Prosta dopasowana do sesji z najwyżej ${fmtInt(ARENA_CUT)} awatarami, przedłużona do ${fmtInt(ARENA_FAR)}.` };
  },
  readouts: (s) => {
    const out = [{ label: `prosta przy ${fmtInt(ARENA_FAR)} awatarach`, text: `${fmtFixed(A_PRED, 1)} ms`, value: A_PRED, strong: true }];
    if (s.all) out.push({ label: 'prawda generatora (tylko w symulacji)', text: `${fmtFixed(arenaTruth(ARENA_FAR), 1)} ms`, value: arenaTruth(ARENA_FAR), strong: false },
      { label: 'pomiar tej sesji', text: `${fmtFixed(A_MEAS, 1)} ms`, value: A_MEAS, strong: false });
    return out;
  },
  intro: 'Włącz „pokaż resztę sesji” i porównaj przedłużoną prostą z tym, co naprawdę zmierzono.',
};

// ───────────── 3. jedna dziwna sesja ─────────────

const CH_BOT: Chart = { ...CH5, xDom: [0, 16], yDom: [0, 64] };
interface BotState { p: Pair; botX: number }
const botDemo: Demo<BotState> = {
  params: [{ id: 'bot', label: 'obiekty w kadrze bota', kind: 'slider', default: 500, min: 500, max: 1500, step: 50, format: (v) => fmtInt(v) }],
  init: (env) => ({ p: drawBot(env), botX: Math.round(Number(env.params.bot ?? 500)) / UNIT }),
  view: (s) => {
    const c = CH_BOT, f0 = fit(s.p.x, s.p.y), f1 = fit([...s.p.x, s.botX], [...s.p.y, BOT_MS]);
    const actors: ActorSpec[] = [
      ...axes(c),
      dots(c, s.p.x, s.p.y, { size: 0.22 }),
      { kind: 'blocks', id: 'bot', shape: 'sphere', items: [{ key: 'b', pos: [sx(c, s.botX), sy(c, BOT_MS), 0.1], size: 0.4, color: 'accent', tags: ['bot'], info: `bot: ${fmtInt(s.botX * UNIT)} obiektów, ${fmtInt(BOT_MS)} ms` }] },
      { kind: 'lines', id: 'prosta', series: [
        lineSeries(c, f0.intercept, f0.slope, 'bez', 'orangeSoft', { width: 2, tags: ['bez-bota'] }),
        lineSeries(c, f1.intercept, f1.slope, 'z', 'orange'),
      ] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'z', pos: [c.x0 + 0.3, c.y0 + c.h - 0.4, 0], text: `z botem: ${fmtFixed(f1.slope, 2)} ms na 100 obiektów`, style: 'value', color: 'orange', anchor: 'left' },
        { key: 'bez', pos: [c.x0 + 0.3, c.y0 + c.h - 1.05, 0], text: `bez bota: ${fmtFixed(f0.slope, 2)}`, style: 'muted', anchor: 'left' },
      ] },
    ];
    return { camera: CAM_FRONT, actors, caption: 'Jasna prosta: bez bota; wyraźna: z botem.' };
  },
  readouts: (s) => {
    const f0 = fit(s.p.x, s.p.y), f1 = fit([...s.p.x, s.botX], [...s.p.y, BOT_MS]);
    return [
      { label: `nachylenie bez bota (${fmtInt(N_BOT)} sesji)`, text: `${fmtFixed(f0.slope, 2)} ms na 100 obiektów`, value: f0.slope },
      { label: 'nachylenie z botem', text: `${fmtFixed(f1.slope, 2)} ms na 100 obiektów`, value: f1.slope, strong: true },
    ];
  },
  intro: 'Przesuwaj bota w prawo i patrz, jak przechyla się prosta.',
};

export const traps: Trap[] = [
  {
    id: 'odwrotna', title: 'Prosta x od y to inna prosta',
    claim: '„Prosta czasu od obiektów i prosta obiektów od czasu to ta sama prosta.”',
    body: `Kusi, bo korelacja jest symetryczna: zamiana kolumn jej nie zmienia. Ale prosta regresji minimalizuje odstępy **pionowe** (pomyłki w czasie klatki). Gdy przewidujemy obiekty z czasu, minimalizujemy odstępy **poziome** i wychodzi inna prosta. W generatorze: czas od obiektów ma nachylenie korelacja × odchylenie y / odchylenie x = ${fmtNum(DEFAULT_PAIR.strength)} × ${fmtNum(DEFAULT_PAIR.ySd)} / ${fmtNum(DEFAULT_PAIR.xSd / UNIT)} = ${fmtNum(SLOPE_TRUE, 1)} ms na 100 obiektów, a prosta obiektów od czasu, przeliczona na ms na 100 obiektów, ma odchylenie y / (korelacja × odchylenie x) = ${fmtNum(DEFAULT_PAIR.ySd)} / (${fmtNum(DEFAULT_PAIR.strength)} × ${fmtNum(DEFAULT_PAIR.xSd / UNIT)}) = ${fmtNum(SLOPE_REV, 1)}. Obie przechodzą przez środek chmury; różnią się tym, czego używamy do przewidywania.`,
    watch: 'Włącz odstępy poziome: druga prosta jest wyraźnie stromsza, choć dane się nie zmieniły.',
    demo: reverseDemo,
    fix: { lessonId: '9.7', text: 'Regresja do średniej' },
  },
  {
    id: 'przedluzanie', title: 'Prostej nie wolno przedłużać daleko poza dane',
    claim: `„Prostą można przedłużyć: dla ${fmtInt(ARENA_FAR)} awatarów będzie ${fmtNum(A_PRED, 0)} ms.”`,
    body: `Kusi, bo prosta nie ma końca. Ale opisuje związek tylko tam, gdzie były dane. Sesje Areny z najwyżej ${fmtInt(ARENA_CUT)} awatarami dają prostą ${fmtFixed(AFIT.intercept, 3)} + ${fmtFixed(AFIT.slope, 4)} × awatary. Przy ${fmtInt(ARENA_FAR)} awatarach mówi ona ${fmtFixed(AFIT.intercept, 3)} + ${fmtFixed(AFIT.slope, 4)} × ${fmtInt(ARENA_FAR)} = ${fmtFixed(A_PRED, 1)} ms, a prawda generatora to ${fmtFixed(arenaTruth(ARENA_FAR), 1)} ms (pomiar: ${fmtFixed(A_MEAS, 1)} ms), bo zależność jest wygięta. W wąskim zakresie krzywa wygląda jak prosta. Wykres odstępów zdradza krzywiznę (lekcja 9.2), a elastyczną krzywą da wygładzanie (lekcja 9.12).`,
    watch: 'Włącz „pokaż resztę sesji”: kolejne sesje uciekają coraz wyżej nad przerywaną część prostej.',
    demo: arenaDemo,
    fix: { lessonId: '9.2', text: 'Reszty i R²' },
  },
  {
    id: 'bot', title: 'Jedna sesja potrafi przechylić prostą',
    claim: `„Jedna dziwna sesja nie przesunie prostej z ${fmtInt(N_BOT)} sesji.”`,
    body: `Kusi, bo to tylko jeden punkt z wielu. Ale kwadrat robi z dużego odstępu olbrzyma: odstęp ${fmtNum(30)} ms waży tyle co sto odstępów po ${fmtNum(3)} ms. Prosta przechyla się, żeby go zmniejszyć. Bot z czasem klatki ${fmtInt(BOT_MS)} ms w środku chmury (ok. ${fmtInt(DEFAULT_PAIR.xMean)} obiektów) prawie nie zmienia nachylenia — podnosi tylko prostą. Im dalej w prawo, tym mocniej ją przechyla, zwykle najmocniej między ok. ${fmtInt(750)} a ${fmtInt(1000)} obiektów. Jeszcze dalej wpływ znów słabnie, bo bot leży coraz bliżej przedłużenia prostej. Punkty wpływowe opisuje lekcja 9.5, a karanie odstępów bez kwadratu — lekcja 9.10.`,
    watch: `Przesuń bota z ${fmtInt(500)} do ${fmtInt(1500)} obiektów i obserwuj odczyt „nachylenie z botem”: najpierw rośnie, potem znów maleje.`,
    demo: botDemo,
    fix: { lessonId: '9.5', text: 'Diagnostyka' },
  },
];
