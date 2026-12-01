/**
 * Lekcja 1.12 — piaskownica: liczba sesji, szansa przycięcia i długość sesji w każdej klasie sprzętu;
 * widok klocki / mozaika / tabela; wybór odsetka (z całości / z wiersza / z kolumny) i wyróżnionej klasy.
 * Świat ze strumienia kroków (tryb dokładny): przy ustawieniach domyślnych to te same sesje, co w krokach.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { CLASSES, CLASSES_LOC, CLIP_RATES, COUNTS, EVENTS_PER_CLIP, MINUTES, MIN_PER_HOUR, STREAM_MAIN, STRONG, WEAK, drawSessions, exposureOf, pctCol, pctRow, pctTotal, ratio, shareOf, tableOf, type Exposure, type Table } from './model';
import { CAM, ROW, cellTag, colCenter, fitX, columnsOf, mosaicActors, mosaicRowLabel, pctOr, placeSessions, ppText, sessionBlocks, sesji, tableOverlay } from './scene';

type Kind = 'calosc' | 'wiersz' | 'kolumna';

export interface SandboxState {
  counts: number[];
  rates: number[];
  minutes: number[];
  view: 'klocki' | 'mozaika' | 'tabela';
  kind: Kind;
  /** Wyróżniona klasa (komórka „klasa, z przycięciem”). */
  cls: number;
  hw: Uint8Array;
  clip: Uint8Array;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const KIND_NAME: Record<Kind, string> = { calosc: 'odsetek z całości', wiersz: 'odsetek z wiersza', kolumna: 'odsetek z kolumny' };
/** W piaskownicy odsetki zawsze z jednym miejscem po przecinku (liczby obok siebie zapisane tak samo). */
const D = 1;

function pctOf(t: Table, kind: Kind, k: number): number {
  return kind === 'calosc' ? pctTotal(t, k) : kind === 'wiersz' ? pctRow(t, k) : pctCol(t, k);
}

/** Godziny zaokrąglone do setnych — tak, jak stoją we wzorze; tempo liczone z nich (składniki dają wynik). */
const round2 = (x: number): number => Math.round(x * 100) / 100;

function exposure(s: SandboxState, t: Table): Exposure {
  return exposureOf(t, s.minutes);
}

function labels(s: SandboxState, t: Table): LabelItem[] {
  const c = columnsOf(t.n);
  const out: LabelItem[] = [
    { key: 'tytul', pos: [0, ROW.title, 0.1], text: s.view === 'mozaika' ? 'szerokość: udział w sesjach, wysokość: odsetek z wiersza' : `${sesji(t.total)}, nad blokami: ${KIND_NAME[s.kind]}`, style: 'title', keepLit: true },
  ];
  for (let k = 0; k < 3; k++) {
    if (t.n[k] === 0) continue;
    const x = colCenter(c, k);
    const head = s.view === 'mozaika' ? `${CLASSES[k]}: ${fmtPct(shareOf(t, k), D)}` : `${CLASSES[k]}: ${fmtInt(t.n[k])}`;
    out.push({ key: `glowa-${k}`, pos: [fitX(x, head, 'title'), ROW.head, 0.1], text: head, style: 'title', tags: [`klasa-${k}`] });
    if (s.view === 'mozaika') {
      const row = mosaicRowLabel(t, c, k, D);
      if (row) out.push(row);
      out.push({ key: `dol-${k}`, pos: [fitX(x, `pole ${fmtPct(pctTotal(t, k), D)}`), ROW.below, 0.1], text: `pole ${fmtPct(pctTotal(t, k), D)}`, style: 'normal', color: 'orange', tags: [cellTag(k, true)] });
    } else {
      out.push({ key: `proc-${k}`, pos: [x, ROW.pct, 0.1], text: pctOr(pctOf(t, s.kind, k), D), style: 'value', color: 'orange', tags: [cellTag(k, true)] });
      out.push({ key: `dol-${k}`, pos: [fitX(x, `z przycięciem: ${fmtInt(t.clip[k])}`), ROW.below, 0.1], text: `z przycięciem: ${fmtInt(t.clip[k])}`, style: 'normal', color: 'orange', tags: [cellTag(k, true)] });
    }
  }
  return out;
}

function view(s: SandboxState): SceneSpec {
  const t = tableOf(s);
  const emphasize = [cellTag(s.cls, true)];
  if (s.view === 'tabela') {
    const extra = (row: number, col: 'p' | 'g' | 'r'): string => {
      if (s.kind === 'calosc') return pctOr(ratio(row < 3 ? (col === 'p' ? t.clip[row] : col === 'g' ? t.smooth[row] : t.n[row]) : col === 'p' ? t.totalClip : col === 'g' ? t.totalSmooth : t.total, t.total), D);
      if (s.kind === 'wiersz') {
        const n = row < 3 ? t.n[row] : t.total;
        const v = row < 3 ? (col === 'p' ? t.clip[row] : col === 'g' ? t.smooth[row] : n) : col === 'p' ? t.totalClip : col === 'g' ? t.totalSmooth : n;
        return pctOr(ratio(v, n), D);
      }
      if (col === 'r') return '';
      const colTotal = col === 'p' ? t.totalClip : t.totalSmooth;
      const v = row < 3 ? (col === 'p' ? t.clip[row] : t.smooth[row]) : colTotal;
      return pctOr(ratio(v, colTotal), D);
    };
    return {
      camera: CAM,
      actors: [{ kind: 'labels', id: 'podpisy', items: [] }],
      overlays: [tableOverlay(t, 'full', `Tabela krzyżowa, w nawiasie: ${KIND_NAME[s.kind]}`, extra)],
      emphasize,
      caption: 'Tabela krzyżowa z liczbami brzegowymi. W nawiasie wybrany odsetek: każda komórka podzielona przez wybraną sumę.',
    };
  }
  const actors: ActorSpec[] =
    s.view === 'mozaika' ? mosaicActors(t) : [{ kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(placeSessions(s), (p) => (s.kind === 'kolumna' && !p.clipped ? 0.12 : 1)) }];
  actors.push({ kind: 'labels', id: 'podpisy', items: labels(s, t) });
  return {
    camera: CAM,
    actors,
    emphasize,
    caption:
      s.view === 'mozaika'
        ? 'Mozaika: szerokość kolumny to udział sprzętu w sesjach, wysokość pomarańczowej części to odsetek z wiersza, pole to odsetek z całości.'
        : 'Pomarańczowe klocki u dołu bloku: sesje z przycięciem, niebieskie: bez przycięcia. Wyróżniona komórka „klasa, z przycięciem” z suwaka wyboru.',
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    ...CLASSES.map((c, k) => ({ id: `n${k}`, label: `Sesje: ${c} sprzęt`, kind: 'slider' as const, default: COUNTS[k], min: 0, max: 1000, step: 50, format: fmtInt })),
    ...CLASSES.map((c, k) => ({ id: `p${k}`, label: `Szansa przycięcia: ${c}`, kind: 'slider' as const, default: CLIP_RATES[k], min: 0, max: 0.5, step: 0.01, format: (v: number) => fmtPct(v) })),
    ...CLASSES.map((c, k) => ({ id: `m${k}`, label: `Długość sesji (min): ${c}`, kind: 'slider' as const, default: MINUTES[k], min: 10, max: 120, step: 5, format: fmtInt })),
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'klocki',
      options: [
        { value: 'klocki', label: 'klocki' },
        { value: 'mozaika', label: 'mozaika' },
        { value: 'tabela', label: 'tabela' },
      ],
    },
    {
      id: 'odsetek',
      label: 'Odsetek',
      kind: 'choice',
      default: 'wiersz',
      options: [
        { value: 'calosc', label: 'z całości' },
        { value: 'wiersz', label: 'z wiersza' },
        { value: 'kolumna', label: 'z kolumny' },
      ],
    },
    { id: 'klasa', label: 'Wyróżniona klasa', kind: 'choice', default: 'slaby', options: [{ value: 'slaby', label: 'słaby' }, { value: 'sredni', label: 'średni' }, { value: 'mocny', label: 'mocny' }] },
  ],
  intro:
    'Ustawiasz liczbę sesji, szansę przycięcia i długość sesji w każdej klasie sprzętu. Sprawdź: (1) czy odsetek z kolumny słabego sprzętu rośnie, gdy dokładasz sesji na słabym sprzęcie, a szansa przycięcia stoi w miejscu; (2) przy jakiej długości sesji stosunek na godzinę zrówna się ze stosunkiem na sesję; (3) dlaczego mozaika przy równych szansach przycięcia ma pomarańczowe części tej samej wysokości.',
  init(env) {
    const counts = [0, 1, 2].map((k) => num(env.params[`n${k}`], COUNTS[k]));
    const rates = [0, 1, 2].map((k) => num(env.params[`p${k}`], CLIP_RATES[k]));
    const minutes = [0, 1, 2].map((k) => num(env.params[`m${k}`], MINUTES[k]));
    const v = env.params.widok;
    const k = env.params.odsetek;
    const c = env.params.klasa;
    const sessions = drawSessions(env.rng(STREAM_MAIN), counts, rates);
    return {
      counts,
      rates,
      minutes,
      view: v === 'mozaika' || v === 'tabela' ? v : 'klocki',
      kind: k === 'calosc' || k === 'kolumna' ? k : 'wiersz',
      cls: c === 'sredni' ? 1 : c === 'mocny' ? 2 : 0,
      hw: sessions.hw,
      clip: sessions.clip,
    };
  },
  view,
  readouts(s): Readout[] {
    const t = tableOf(s);
    const e = exposure(s, t);
    const k = s.cls;
    const tag = cellTag(k, true);
    const pct = (label: string, x: number, strong = false): Readout => (Number.isFinite(x) ? { label, text: fmtPct(x, D), value: x, tag, strong } : { label, text: '— (pusty mianownik)', tag, strong });
    const out: Readout[] = [
      pct(`z całości: ${fmtInt(t.clip[k])} / ${fmtInt(t.total)}`, pctTotal(t, k), s.kind === 'calosc'),
      pct(`z wiersza: ${fmtInt(t.clip[k])} / ${fmtInt(t.n[k])}`, pctRow(t, k), s.kind === 'wiersz'),
      pct(`z kolumny: ${fmtInt(t.clip[k])} / ${fmtInt(t.totalClip)}`, pctCol(t, k), s.kind === 'kolumna'),
    ];
    const rw = pctRow(t, WEAK);
    const rs = pctRow(t, STRONG);
    const ratioReadout = (label: string, a: number, b: number): Readout => {
      const r = ratio(a, b);
      return Number.isFinite(a) && Number.isFinite(r) ? { label, text: fmtNum(r, 2), value: r } : { label, text: '— (brak przycięć na mocnym sprzęcie albo brak sesji)' };
    };
    out.push(ratioReadout('stosunek słaby / mocny: odsetek sesji', rw, rs));
    const hw = round2(e.hours[WEAK]);
    const hs = round2(e.hours[STRONG]);
    out.push(ratioReadout('stosunek słaby / mocny: tempo na godzinę', ratio(e.events[WEAK], hw), ratio(e.events[STRONG], hs)));
    out.push(
      Number.isFinite(rw) && Number.isFinite(rs)
        ? { label: 'różnica słaby − mocny', text: `${rw < rs ? '−' : ''}${ppText((rw - rs) * 100, D)}`, value: Math.round((rw - rs) * 1000) / 10 }
        : { label: 'różnica słaby − mocny', text: '— (brak sesji w którejś klasie)' },
    );
    for (let j = 0; j < 3; j++) {
      const h = round2(e.hours[j]);
      const r = ratio(e.events[j], h);
      out.push(Number.isFinite(r) ? { label: `tempo: ${CLASSES[j]} (przycięcia na godzinę)`, text: fmtFixed(r, 2), value: Number(fmtFixed(r, 2).replace(',', '.')), tag: cellTag(j, true) } : { label: `tempo: ${CLASSES[j]}`, text: '— (brak sesji)' });
    }
    const th = round2(e.totalHours);
    const tr = ratio(e.totalEvents, th);
    out.push(Number.isFinite(tr) ? { label: 'tempo: wszystkie sesje', text: fmtFixed(tr, 2), value: Number(fmtFixed(tr, 2).replace(',', '.')) } : { label: 'tempo: wszystkie sesje', text: '— (brak sesji)' });
    return out;
  },
  formulas(s): LiveFormula[] {
    const t = tableOf(s);
    const e = exposure(s, t);
    const k = s.cls;
    const out: LiveFormula[] = [];
    const den = s.kind === 'calosc' ? t.total : s.kind === 'wiersz' ? t.n[k] : t.totalClip;
    const denLabel = s.kind === 'calosc' ? 'wszystkie sesje' : s.kind === 'wiersz' ? `wszystkie sesje na ${CLASSES_LOC[k]} sprzęcie` : 'wszystkie sesje z przycięciem';
    const denTag = s.kind === 'calosc' ? 'sesje' : s.kind === 'wiersz' ? `klasa-${k}` : 'przyciecie';
    if (den > 0) {
      const v = t.clip[k] / den;
      out.push({
        result: { label: `${KIND_NAME[s.kind]} (${CLASSES[k]})`, value: v, text: fmtPct(v, D), tag: cellTag(k, true) },
        expr: [{ label: `sesje na ${CLASSES_LOC[k]} sprzęcie z przycięciem`, value: t.clip[k], text: fmtInt(t.clip[k]), tag: cellTag(k, true) }, '/', { label: denLabel, value: den, text: fmtInt(den), tag: denTag }],
      });
    }
    const h = round2(e.hours[k]);
    if (h > 0) {
      const r = e.events[k] / h;
      out.push({
        result: { label: `tempo (${CLASSES[k]}), przycięcia na godzinę`, value: r, text: fmtFixed(r, 2), tag: cellTag(k, true) },
        expr: [{ label: `przycięcia na ${CLASSES_LOC[k]} sprzęcie`, value: e.events[k], text: fmtInt(e.events[k]), tag: cellTag(k, true) }, '/', { label: `godziny gry na ${CLASSES_LOC[k]} sprzęcie`, value: h, text: fmtNum(h, 2) }],
        note: `Przycięcia = sesje z przycięciem × ${fmtInt(EVENTS_PER_CLIP)}; godziny gry = sesje × ${fmtInt(s.minutes[k])} min / ${fmtInt(MIN_PER_HOUR)}${Math.abs(h - e.hours[k]) > 1e-9 ? ' (zaokrąglone do setnych)' : ''}.`,
      });
    }
    return out;
  },
};
