/**
 * Lekcja 1.12 — pułapki („kiedy to kłamie”), każda z pokazem na scenie płaskiej:
 *   1. różnica odsetków w procentach zamiast w punktach procentowych,
 *   2. ranking odsetków przy małych mianownikach (tryb losowy, sześć stref, ta sama prawdziwa szansa),
 *   3. zdarzenia na sesję wzięte za odsetek sesji ze zdarzeniem.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import { CLIP_RATES, COUNTS, STREAM_TRAP_EVENTS, STREAM_TRAP_ZONES, T1, T3, WEAK, ZONE_CLAIM_CLIPS, ZONE_RATE, ZONE_SESSIONS, drawSessions, drawZoneClips, tableOf, zoneRanking } from './model';
import { ppText, przyciec, sesji } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Kamera pułapek (obszar ok. 667 × 450 px). */
const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 14.6, viewWidth: 22 };

// ───────────────────────────── 1. punkty procentowe ─────────────────────────────

interface PointsState {
  before: number;
  after: number;
}

/** Odsetek z suwaka co pół punktu: liczby całkowite połówek punktu, żeby różnice były dokładne. */
const halves = (x: number): number => Math.round(x * 200);
const pct1 = (x: number): string => fmtPct(x, halves(x) % 2 === 0 ? 0 : 1);

function pointsNumbers(s: PointsState): { pp: number; rel: number } {
  const pp = (halves(s.after) - halves(s.before)) / 2;
  return { pp, rel: pp / (halves(s.before) / 2) };
}

/** „spadek o 3 punkty procentowe”, „wzrost o 0,5 punktu procentowego”, „bez zmian”. */
function changeText(pp: number, unit: 'pp' | 'rel', rel = 0): string {
  if (pp === 0) return 'bez zmian';
  const dir = pp < 0 ? 'spadek' : 'wzrost';
  return unit === 'pp' ? `${dir} o ${ppText(pp, 1)}` : `${dir} o ${fmtNum(Math.abs(rel) * 100, 1)}%`;
}

const PT = { x0: -7, x1: 8, max: 0.3, bars: [2.4, 0.6], h: 1, axis: -0.5 };

const pointsDemo: Demo<PointsState> = {
  params: [
    { id: 'przed', label: 'Odsetek przed zmianą', kind: 'slider', default: T1.before, min: 0.005, max: PT.max, step: 0.005, format: pct1 },
    { id: 'po', label: 'Odsetek po zmianie', kind: 'slider', default: T1.after, min: 0, max: PT.max, step: 0.005, format: pct1 },
  ],
  intro: `Dwa odsetki sesji z przycięciem: przed poprawką i po niej. Ustaw najpierw ${pct1(T1.before)} → ${pct1(T1.after)}, potem ${pct1(T1.smallBefore)} → ${pct1(T1.smallAfter)} i porównaj oba odczyty.`,
  init: (env) => ({ before: num(env.params.przed, T1.before), after: num(env.params.po, T1.after) }),
  view(s) {
    const x = linearScale([0, PT.max], [PT.x0, PT.x1]);
    const { pp, rel } = pointsNumbers(s);
    const bar = (key: string, y: number, v: number, color: 'blue' | 'orange', tag: string): BlockItem => {
      const w = Math.max(x(v) - PT.x0, 0.02);
      return { key, pos: [PT.x0 + w / 2, y, 0], size: [w, PT.h, 0.2], color, tags: [tag], info: `${key}: ${pct1(v)}` };
    };
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [0, 5.6, 0], text: 'odsetek sesji z przycięciem przed poprawką i po niej', style: 'title' },
      { key: 'przed-n', pos: [PT.x0 - 0.2, PT.bars[0], 0], text: 'przed', style: 'normal', anchor: 'right', tags: ['przed'] },
      { key: 'po-n', pos: [PT.x0 - 0.2, PT.bars[1], 0], text: 'po', style: 'normal', anchor: 'right', tags: ['po'] },
      { key: 'przed-v', pos: [x(s.before) + 0.2, PT.bars[0], 0], text: pct1(s.before), style: 'value', color: 'blue', anchor: 'left', tags: ['przed'] },
      { key: 'po-v', pos: [Math.max(x(s.after), PT.x0) + 0.2, PT.bars[1], 0], text: pct1(s.after), style: 'value', color: 'orange', anchor: 'left', tags: ['po'] },
      { key: 'pp', pos: [PT.x0, -3.2, 0], text: `w punktach procentowych: ${changeText(pp, 'pp')}`, style: 'value', anchor: 'left', tags: ['pp'] },
      { key: 'rel', pos: [PT.x0, -4.6, 0], text: `względnie: ${changeText(pp, 'rel', rel)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['rel'] },
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'paski', shape: 'box', items: [bar('przed', PT.bars[0], s.before, 'blue', 'przed'), bar('po', PT.bars[1], s.after, 'orange', 'po')] },
        { kind: 'axis', id: 'os', from: [PT.x0, PT.axis, 0], to: [PT.x1, PT.axis, 0], ticks: axisTicks([0, PT.max], 6, (v) => fmtPct(v)), title: 'odsetek sesji z przycięciem' },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Niebieski pasek: odsetek przed poprawką, pomarańczowy: po. Pod osią ta sama zmiana opisana dwa razy.',
    };
  },
  readouts(s): Readout[] {
    const { pp, rel } = pointsNumbers(s);
    return [
      { label: 'różnica odsetków', text: changeText(pp, 'pp'), tag: 'pp', strong: true },
      { label: 'zmiana względna', text: changeText(pp, 'rel', rel), tag: 'rel', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const { pp, rel } = pointsNumbers(s);
    const b = { label: 'odsetek przed', value: halves(s.before) / 2, text: fmtNum(halves(s.before) / 2, 1), tag: 'przed' };
    const a = { label: 'odsetek po', value: halves(s.after) / 2, text: fmtNum(halves(s.after) / 2, 1), tag: 'po' };
    return [
      { result: { label: 'różnica w punktach procentowych', value: pp, text: fmtNum(pp, 1), tag: 'pp' }, expr: [a, '−', b], note: 'Odsetki zapisane w procentach, bez znaku %: wynik to punkty procentowe.' },
      {
        result: { label: 'zmiana względna', value: rel, text: `${fmtNum(rel * 100, 1)}%`, tag: 'rel' },
        expr: [{ label: 'różnica w punktach procentowych', value: pp, text: fmtNum(pp, 1), tag: 'pp' }, '/', b],
        note: 'Dzielimy przez wartość PRZED zmianą.',
      },
    ];
  },
};

// ───────────────────────────── 2. małe mianowniki ─────────────────────────────

interface ZonesState {
  clips: number[];
}

const ZN = { x0: -2.5, len: 10, y0: 4.2, pitch: 1.3, h: 0.8 };
const zonePct = (s: ZonesState, k: number): number => s.clips[k] / ZONE_SESSIONS[k].n;
/** Szansa, że na Tarasie (najmniejsza strefa) nie będzie ani jednej sesji z przycięciem — dokładnie, bez losowania. */
const SMALLEST = ZONE_SESSIONS.reduce((best, z, k) => (z.n < ZONE_SESSIONS[best].n ? k : best), 0);
const P_ZERO = binomialPmf(0, ZONE_SESSIONS[SMALLEST].n, ZONE_RATE);
const STEP_PP = 100 / ZONE_SESSIONS[SMALLEST].n;
const TOTAL_N = ZONE_SESSIONS.reduce((a, z) => a + z.n, 0);

const zonesDemo: Demo<ZonesState> = {
  params: [],
  intro: `Sześć stref Stacji, w każdej ta sama prawdziwa szansa przycięcia: ${fmtPct(ZONE_RATE)}. Strefy różnią się tylko liczbą sesji. Kliknij „Nowe ziarno” kilka razy: każde ziarno to inny tydzień ruchu.`,
  init: (env) => ({ clips: drawZoneClips(env.rng(STREAM_TRAP_ZONES)) }),
  view(s) {
    const order = zoneRanking(s.clips);
    const maxPct = Math.max(...order.map((k) => zonePct(s, k)));
    const top = Math.max(0.6, Math.ceil(maxPct * 4) / 4);
    const x = linearScale([0, top], [ZN.x0, ZN.x0 + ZN.len]);
    const bars: BlockItem[] = [];
    const labels: LabelItem[] = [{ key: 'tytul', pos: [0, 6.5, 0], text: `ranking stref według odsetka sesji z przycięciem`, style: 'title' }];
    order.forEach((k, r) => {
      const y = ZN.y0 - r * ZN.pitch;
      const p = zonePct(s, k);
      const w = Math.max(x(p) - ZN.x0, 0.02);
      const z = ZONE_SESSIONS[k];
      bars.push({ key: z.name, pos: [ZN.x0 + w / 2, y, 0], size: [w, ZN.h, 0.2], color: 'orange', tags: [`strefa-${k}`], info: `${z.name}: ${fmtInt(s.clips[k])} z ${sesji(z.n)} z przycięciem` });
      labels.push(
        { key: `${z.name}-n`, pos: [ZN.x0 - 0.2, y, 0], text: `${z.name}: ${fmtInt(s.clips[k])} / ${fmtInt(z.n)}`, style: 'normal', anchor: 'right', tags: [`strefa-${k}`] },
        { key: `${z.name}-v`, pos: [ZN.x0 + w + 0.2, y, 0], text: fmtPct(p), style: 'value', color: 'orange', anchor: 'left', tags: [`strefa-${k}`] },
      );
    });
    const yTop = ZN.y0 + 0.9;
    const yBottom = ZN.y0 - 5 * ZN.pitch - 0.6;
    labels.push({ key: 'prawda', pos: [x(ZONE_RATE) + 0.15, yTop + 0.35, 0], text: `prawdziwa szansa: ${fmtPct(ZONE_RATE)}`, style: 'muted', color: 'accent', anchor: 'left', tags: ['prawda'] });
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'paski', shape: 'box', items: bars },
        { kind: 'lines', id: 'linie', series: [{ key: 'prawda', points: [[x(ZONE_RATE), yTop, 0.3], [x(ZONE_RATE), yBottom, 0.3]], color: 'accent', width: 2, dashed: true, tags: ['prawda'] }] },
        { kind: 'axis', id: 'os', from: [ZN.x0, yBottom, 0], to: [ZN.x0 + ZN.len, yBottom, 0], ticks: axisTicks([0, top], 5, (v) => fmtPct(v)), title: 'odsetek sesji z przycięciem' },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Paski: odsetek sesji z przycięciem w strefie, od najwyższego. Z lewej mianownik: ile sesji miała strefa. Przerywana linia: prawdziwa szansa, ta sama wszędzie.',
    };
  },
  readouts(s): Readout[] {
    const order = zoneRanking(s.clips);
    const best = zonePct(s, order[0]);
    const tops = order.filter((k) => Math.abs(zonePct(s, k) - best) < 1e-12);
    const smallestRank = order.indexOf(SMALLEST) + 1;
    const all = s.clips.reduce((a, b) => a + b, 0);
    return [
      { label: tops.length > 1 ? 'na górze rankingu (remis)' : 'na górze rankingu', text: `${fmtList(tops.map((k) => `${ZONE_SESSIONS[k].name} (${fmtInt(s.clips[k])} z ${fmtInt(ZONE_SESSIONS[k].n)})`))}: ${fmtPct(best)}`, strong: true },
      { label: `${ZONE_SESSIONS[SMALLEST].name}: miejsce w rankingu`, text: `${fmtInt(smallestRank)} z ${fmtInt(ZONE_SESSIONS.length)}` },
      { label: `wszystkie strefy razem: ${fmtInt(all)} / ${fmtInt(TOTAL_N)}`, text: fmtPct(all / TOTAL_N, 1), value: all / TOTAL_N },
    ];
  },
  formulas(s): LiveFormula[] {
    const k = zoneRanking(s.clips)[0];
    const z = ZONE_SESSIONS[k];
    return [
      {
        result: { label: `odsetek z wiersza (${z.name}, pierwsze miejsce)`, value: zonePct(s, k), text: fmtPct(zonePct(s, k)), tag: `strefa-${k}` },
        expr: [{ label: 'sesje z przycięciem', value: s.clips[k], text: fmtInt(s.clips[k]), tag: `strefa-${k}` }, '/', { label: 'wszystkie sesje w strefie', value: z.n, text: fmtInt(z.n), tag: `strefa-${k}` }],
        note: `Przy ${fmtInt(z.n)} sesjach jedna sesja z przycięciem więcej zmienia ten odsetek o ${ppText(100 / z.n, 1)}.`,
      },
    ];
  },
};

// ───────────────────────────── 3. zdarzenia na sesję ─────────────────────────────

interface EventsState {
  perClip: number;
  hw: Uint8Array;
  clip: Uint8Array;
}

const EV = { cols: 20, x0: -10.2, y0: 2.6, pitch: 0.52, text: 1.4 };

const eventsDemo: Demo<EventsState> = {
  params: [{ id: 'zdarzen', label: 'Przycięć w każdej sesji z przycięciem', kind: 'slider', default: 2, min: T3.min, max: T3.max, step: 1, format: (v) => fmtInt(v) }],
  intro: `Tylko słaby sprzęt: ${sesji(COUNTS[WEAK])}, przycięcie ma ${fmtPct(CLIP_RATES[WEAK])} z nich. Suwak zmienia, ile przycięć zdarza się w jednej sesji z przycięciem. Patrz, która liczba się zmienia, a która stoi w miejscu.`,
  init(env) {
    const s = drawSessions(env.rng(STREAM_TRAP_EVENTS), [COUNTS[WEAK], 0, 0], CLIP_RATES);
    return { perClip: Math.round(num(env.params.zdarzen, 2)), hw: s.hw, clip: s.clip };
  },
  view(s) {
    const t = tableOf(s);
    const blocks: BlockItem[] = [];
    const dots: BlockItem[] = [];
    // sesje z przycięciem pierwsze (od góry), potem bez — kolejność numerów sesji
    const order = [...Array.from({ length: s.clip.length }, (_, i) => i).filter((i) => s.clip[i] === 1), ...Array.from({ length: s.clip.length }, (_, i) => i).filter((i) => s.clip[i] === 0)];
    order.forEach((i, r) => {
      const x = EV.x0 + ((r % EV.cols) + 0.5) * EV.pitch;
      const y = EV.y0 - (Math.floor(r / EV.cols) + 0.5) * EV.pitch;
      const clipped = s.clip[i] === 1;
      blocks.push({ key: i, pos: [x, y, 0], size: EV.pitch * 0.82, color: clipped ? 'orange' : 'blue', tags: [clipped ? 'przyciecie' : 'gladko'], info: `sesja ${fmtInt(i + 1)}: ${clipped ? przyciec(s.perClip) : 'bez przycięcia'}` });
      if (clipped) {
        for (let j = 0; j < s.perClip; j++) {
          const dx = (j - (s.perClip - 1) / 2) * EV.pitch * 0.17;
          dots.push({ key: `${i}-${j}`, pos: [x + dx, y, 0.35], size: EV.pitch * 0.12, color: 'ink', tags: ['zdarzenia'] });
        }
      }
    });
    const events = t.clip[WEAK] * s.perClip;
    const rows = Math.ceil(order.length / EV.cols);
    const yBottom = EV.y0 - rows * EV.pitch;
    const tx = EV.x0 + EV.cols * EV.pitch + 0.6;
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [EV.x0, 5.6, 0], text: `słaby sprzęt: ${sesji(t.n[WEAK])}, kropka = jedno przycięcie`, style: 'title', anchor: 'left' },
      { key: 'na-sesje', pos: [tx, 1.6, 0], text: `${fmtFixed(events / t.n[WEAK], 2)} przycięcia na sesję`, style: 'value', anchor: 'left', tags: ['zdarzenia'] },
      { key: 'odsetek', pos: [tx, -0.4, 0], text: `${fmtPct(t.clip[WEAK] / t.n[WEAK])} sesji z przycięciem`, style: 'value', color: 'orange', anchor: 'left', tags: ['przyciecie'] },
      { key: 'dol', pos: [EV.x0, yBottom - 0.7, 0], text: `${przyciec(events)} w ${fmtCountCase(t.clip[WEAK], 'sesji', 'sesjach')} z przycięciem`, style: 'normal', anchor: 'left', tags: ['zdarzenia'] },
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'sesje', shape: 'box', items: blocks },
        { kind: 'blocks', id: 'zdarzenia', shape: 'sphere', items: dots },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Pomarańczowe klocki: sesje z przycięciem, niebieskie: bez. Kropki na pomarańczowym klocku: przycięcia w tej sesji.',
    };
  },
  readouts(s): Readout[] {
    const t = tableOf(s);
    const events = t.clip[WEAK] * s.perClip;
    return [
      { label: `przycięcia na sesję: ${fmtInt(events)} / ${fmtInt(t.n[WEAK])}`, text: fmtFixed(events / t.n[WEAK], 2), value: events / t.n[WEAK], tag: 'zdarzenia', strong: true },
      { label: `odsetek sesji z przycięciem: ${fmtInt(t.clip[WEAK])} / ${fmtInt(t.n[WEAK])}`, text: fmtPct(t.clip[WEAK] / t.n[WEAK]), value: t.clip[WEAK] / t.n[WEAK], tag: 'przyciecie', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const t = tableOf(s);
    const events = t.clip[WEAK] * s.perClip;
    return [
      {
        result: { label: 'przycięcia na sesję', value: events / t.n[WEAK], text: fmtFixed(events / t.n[WEAK], 2), tag: 'zdarzenia' },
        expr: [{ label: 'wszystkie przycięcia', value: events, text: fmtInt(events), tag: 'zdarzenia' }, '/', { label: 'wszystkie sesje', value: t.n[WEAK], text: fmtInt(t.n[WEAK]) }],
      },
      {
        result: { label: 'odsetek sesji z przycięciem', value: t.clip[WEAK] / t.n[WEAK], text: fmtPct(t.clip[WEAK] / t.n[WEAK]), tag: 'przyciecie' },
        expr: [{ label: 'sesje z co najmniej jednym przycięciem', value: t.clip[WEAK], text: fmtInt(t.clip[WEAK]), tag: 'przyciecie' }, '/', { label: 'wszystkie sesje', value: t.n[WEAK], text: fmtInt(t.n[WEAK]) }],
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const EX_W = { n: COUNTS[WEAK], clip: Math.round(COUNTS[WEAK] * CLIP_RATES[WEAK]) };
const PP1 = (T1.after - T1.before) * 100;
const PP2 = (T1.smallAfter - T1.smallBefore) * 100;

export const traps: Trap[] = [
  {
    id: 'procent-czy-punkt',
    title: 'Procent czy punkt procentowy',
    claim: `„Odsetek przycięć spadł z ${fmtPct(T1.before)} do ${fmtPct(T1.after)}, czyli o ${fmtNum(-PP1, 1)}%.”`,
    body: `Kusi, bo obie liczby są w procentach, więc i różnica „powinna” być w procentach. Ale różnica dwóch odsetków to ${ppText(PP1, 1)}, a zmiana względna to ${fmtNum(-PP1, 1)} / ${fmtNum(T1.before * 100, 1)} = ${fmtPct(-PP1 / (T1.before * 100))}. Przy małych odsetkach rozjazd jest jeszcze większy: spadek z ${pct1(T1.smallBefore)} do ${pct1(T1.smallAfter)} to tylko ${ppText(PP2, 1)}, ale sesji z przycięciem jest o ${fmtPct(-PP2 / (T1.smallBefore * 100))} mniej. Zasada: „punkty procentowe” przy różnicy odsetków, „%” przy zmianie względnej.`,
    watch: `Ustaw suwaki na ${pct1(T1.before)} → ${pct1(T1.after)}, potem na ${pct1(T1.smallBefore)} → ${pct1(T1.smallAfter)}. Porównaj dwa odczyty pod osią: który się zmienia bardziej?`,
    demo: pointsDemo,
    fix: { lessonId: '7.5', text: 'Wielkość efektu: ryzyko względne i różnica w punktach' },
  },
  {
    id: 'maly-mianownik',
    title: 'Ranking odsetków bez mianownika',
    claim: `„Taras ma najwyższy odsetek przycięć: ${fmtPct(ZONE_CLAIM_CLIPS / ZONE_SESSIONS[SMALLEST].n)}. Tam trzeba szukać problemu.”`,
    body: `Kusi, bo ranking odsetków wygląda obiektywnie: każda strefa liczona tak samo. Ale gdy w mianowniku są tylko ${sesji(ZONE_SESSIONS[SMALLEST].n)}, odsetek z wiersza skacze o ${ppText(STEP_PP, 1)} od jednej sesji. W pokazie wszystkie strefy mają tę samą prawdziwą szansę ${fmtPct(ZONE_RATE)}, a mimo to Taras prawie zawsze stoi na którymś końcu rankingu: z ${fmtPct(0)}, gdy żadna z jego sesji nie miała przycięcia (szansa na to: ${fmtPct(P_ZERO)}), albo z ${fmtPct(STEP_PP / 100)} i więcej. W więcej niż połowie losowań na górze rankingu stoi Taras albo Tunel — dwie najmniejsze strefy. Duży Hol prawie nie odjeżdża od ${fmtPct(ZONE_RATE)}. Wniosek: przy każdym odsetku pokazuj mianownik („${fmtInt(ZONE_CLAIM_CLIPS)} z ${fmtInt(ZONE_SESSIONS[SMALLEST].n)}”), a małe grupy oceniaj ostrożnie.`,
    watch: 'Kliknij „Nowe ziarno” kilka razy. Patrz, kto staje na górze i na dole rankingu i ile sesji ma ta strefa (liczba za ukośnikiem).',
    demo: zonesDemo,
    fix: { lessonId: '6.6', text: 'Przedział dla odsetka: ile wart jest odsetek z małej grupy' },
  },
  {
    id: 'zdarzenia-na-sesje',
    title: 'Zdarzenia na sesję to nie odsetek sesji',
    claim: `„${fmtNum((EX_W.clip * 2) / EX_W.n, 2)} przycięcia na sesję, czyli ${fmtPct((EX_W.clip * 2) / EX_W.n)} sesji ma przycięcie.”`,
    body: `Kusi, bo obie liczby wyglądają jak ułamek z tym samym mianownikiem. Ale zdarzenia na sesję liczą wszystkie przycięcia — jedna sesja może mieć ich kilka — a odsetek sesji liczy sesje z co najmniej jednym przycięciem. Słaby sprzęt: ${fmtInt(EX_W.clip * 2)} przycięć w ${fmtInt(EX_W.clip)} sesjach z ${fmtInt(EX_W.n)}. Na sesję wychodzi ${fmtInt(EX_W.clip * 2)} / ${fmtInt(EX_W.n)} = ${fmtFixed((EX_W.clip * 2) / EX_W.n, 2)}, a odsetek sesji z przycięciem to ${fmtInt(EX_W.clip)} / ${fmtInt(EX_W.n)} = ${fmtPct(EX_W.clip / EX_W.n)}. Pierwsza liczba może być większa od jedności, druga nigdy nie przekroczy ${fmtPct(1)}.`,
    watch: 'Przesuwaj suwak i patrz na dwa odczyty z prawej: jeden rośnie razem z liczbą kropek, drugi stoi.',
    demo: eventsDemo,
    fix: { lessonId: '3.5', text: 'Rozkład Poissona: zliczenia zdarzeń' },
  },
];
