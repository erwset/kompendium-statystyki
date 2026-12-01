/**
 * Lekcja 8.B7 — piaskownica: liczebności obu grup, przesunięcie mediany, stosunek rozrzutów, zaokrąglenie zapisu i reguła remisów;
 * odczyty testu Mooda na żywo (dokładnie), obok szare: Mann–Whitney („inne pytanie”) i różnica median.
 * Akcja „1 000 światów” — odsetek alarmów Mooda i Manna–Whitneya obok siebie przy bieżących ustawieniach.
 * Każde ustawienie to nowe losowanie sesji z Tarasu (nie dane z kroków).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { dotRows, flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { median } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { ALPHA, LOAD_SIGMA, POWER_MEDIAN, STREAM_SANDBOX, STREAM_WORLDS, TIES_LABEL, mwFastP, moodP, moodTable, roundHalfUp, type MoodTable, type Ties } from './model';

const N_VALUES = [6, 8, 12, 20, 30, 50, 100, 200];
const WORLDS = 1000;
const CHUNK = 50;
const CAM = flatCamera(23.4, 21.6, [0, 0, 0]);
const BAND = { x0: -10.4, x1: 10.4, y0: 0.2, y1: 8.6 };
const ROUNDS = [0, 0.5, 1];

interface Settings {
  nBefore: number;
  nAfter: number;
  shift: number;
  spread: number;
  round: number;
  ties: Ties;
}

export interface SandboxState {
  s: Settings;
  before: number[];
  after: number[];
  table: MoodTable;
  p: number;
  mwP: number;
  worlds: { done: number; mood: number; mw: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  const round = Number(p.round);
  const ties = p.ties === 'above' || p.ties === 'ignore' ? p.ties : 'below';
  return { nBefore: Number(p.nBefore), nAfter: Number(p.nAfter), shift: Number(p.shift), spread: Number(p.spread), round: ROUNDS.includes(round) ? round : 0, ties };
}

/** Jeden świat: przed — log-normalne (mediana POWER_MEDIAN), po — mediana × przesunięcie, rozrzut × stosunek; zapis zaokrąglony wg ustawienia. */
export function drawGroups(s: Settings, rng: Rng): { before: number[]; after: number[] } {
  const rec = (v: number): number => (s.round > 0 ? Math.max(s.round, roundHalfUp(v, s.round)) : Math.round(v * 100) / 100);
  const before = Array.from({ length: s.nBefore }, () => rec(POWER_MEDIAN * Math.exp(LOAD_SIGMA * rng.normal())));
  const after = Array.from({ length: s.nAfter }, () => rec(POWER_MEDIAN * s.shift * Math.exp(LOAD_SIGMA * s.spread * rng.normal())));
  return { before, after };
}

const shareOf = (up: number, n: number): number => (n === 0 ? 0 : up / n);

export const sandbox: Demo<SandboxState> = {
  intro:
    'Każde ustawienie to nowe losowanie sesji z Tarasu (nie dane z kroków). Zmieniaj liczebności, przesunięcie mediany i rozrzut grupy „po”. Patrz, jak zmienia się tabela i p Mooda — a co z Mannem–Whitneyem (szare: inne pytanie). Zaokrąglenie zapisu i reguła remisów pokazują, kiedy sesje leżą dokładnie na wspólnej medianie. „1 000 światów” liczy, jak często oba testy alarmują przy tych ustawieniach.',
  params: [
    { id: 'nBefore', label: 'sesji przed', kind: 'slider', default: 12, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'nAfter', label: 'sesji po', kind: 'slider', default: 12, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'shift', label: 'mnożnik mediany po', kind: 'slider', default: 0.8, min: 0.6, max: 1.4, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'spread', label: 'stosunek rozrzutów po/przed', kind: 'slider', default: 1, min: 0.5, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'round', label: 'zaokrąglenie zapisu', kind: 'choice', default: '0', options: [{ value: '0', label: 'brak' }, { value: '0.5', label: '0,5 s' }, { value: '1', label: '1 s' }] },
    { id: 'ties', label: 'reguła remisów', kind: 'choice', default: 'below', options: (['below', 'above', 'ignore'] as Ties[]).map((t) => ({ value: t, label: TIES_LABEL[t] })), help: 'Sesje równe dokładnie wspólnej medianie liczymy jako „nie powyżej”, jako „powyżej” albo pomijamy.' },
  ],
  init: (env) => {
    const s = settings(env);
    const d = drawGroups(s, env.rng(STREAM_SANDBOX));
    const table = moodTable(d.before, d.after, s.ties);
    return { s, ...d, table, p: moodP(table), mwP: mwFastP(d.before, d.after), worlds: null };
  },
  view: (st) => {
    const t = st.table;
    const hi = Math.min(40, Math.max(12, Math.ceil(Math.max(...st.before, ...st.after) / 2) * 2));
    const clamp = (xs: number[]): number[] => xs.map((v) => Math.min(v, hi));
    const rows = dotRows({
      id: 'pias',
      groups: [{ values: clamp(st.before), color: 'blue', name: 'przed' }, { values: clamp(st.after), color: 'orange', name: 'po' }],
      domain: [0, hi],
      band: BAND,
      axisTitle: 'czas ładowania (s)',
      block: 0.22,
    });
    const mx = rows.x(Math.min(t.grand, hi));
    const x0 = -8.4;
    const len = 9;
    const bars = [
      { key: 'przed', y: -4.3, share: shareOf(t.up1, t.n1), up: t.up1, n: t.n1, color: 'blue' as const },
      { key: 'po', y: -6.5, share: shareOf(t.up2, t.n2), up: t.up2, n: t.n2, color: 'orange' as const },
    ];
    const labels: LabelItem[] = [
      { key: 'mediana', pos: [Math.max(-8, Math.min(8, mx)), BAND.y1 + 0.8, 0], text: `wspólna mediana ${fmtFixed(t.grand, 2)} s`, style: 'value', color: 'ink', anchor: 'center' },
      { key: 'tytul', pos: [-10.4, -2.5, 0], text: 'odsetek sesji powyżej wspólnej mediany', style: 'muted', anchor: 'left' },
      ...bars.flatMap((b): LabelItem[] => [
        { key: `n-${b.key}`, pos: [-10.4, b.y, 0], text: b.key, style: 'title', color: b.color, anchor: 'left', keepLit: true },
        { key: `p-${b.key}`, pos: [x0 + b.share * len + 0.3, b.y, 0], text: `${fmtPct(b.share)} (${fmtInt(b.up)} z ${fmtInt(b.n)})`, style: 'normal', anchor: 'left' },
      ]),
      { key: 'polowa', pos: [x0 + len / 2, -8.2, 0], text: 'połowa', style: 'muted', anchor: 'center' },
    ];
    if (st.worlds) labels.push({ key: 'w', pos: [-10.4, -9.6, 0], text: `${fmtInt(st.worlds.done)} światów: Mood ${fmtPct(st.worlds.mood / Math.max(1, st.worlds.done), 1)}, Mann–Whitney ${fmtPct(st.worlds.mw / Math.max(1, st.worlds.done), 1)}`, style: 'value', anchor: 'left' });
    return {
      camera: CAM,
      actors: [
        ...rows.actors,
        { kind: 'lines', id: 'pias-mediana', series: [{ key: 'm', points: [[mx, rows.axisY, 0.3], [mx, BAND.y1 + 0.2, 0.3]], color: 'ink', width: 3 }] },
        { kind: 'blocks', id: 'pias-slupki', shape: 'box', items: bars.map((b) => ({ key: b.key, pos: [x0 + (b.share * len) / 2, b.y, 0], size: [Math.max(b.share * len, 0.02), 1.3, 0.1], color: b.color })) },
        { kind: 'lines', id: 'pias-polowa', series: [{ key: 'p', points: [[x0 + len / 2, -3.3, 0.1], [x0 + len / 2, -7.5, 0.1]], color: 'ink', dashed: true, width: 2 }] },
        { kind: 'labels', id: 'pias-podpisy', items: labels },
      ],
      caption: 'Test Mooda porównuje dwa słupki: jaka część sesji każdej grupy leży powyżej wspólnej mediany.',
    };
  },
  readouts: (st) => {
    const t = st.table;
    const out: Readout[] = [
      { label: 'wspólna mediana', text: `${fmtFixed(t.grand, 2)} s`, value: t.grand },
      { label: 'tabela (powyżej / nie powyżej): przed', text: `${fmtInt(t.up1)} / ${fmtInt(t.down1)}`, value: t.up1 },
      { label: 'tabela (powyżej / nie powyżej): po', text: `${fmtInt(t.up2)} / ${fmtInt(t.down2)}`, value: t.up2 },
      { label: 'sesje na wspólnej medianie (remisy)', text: fmtInt(t.tied), value: t.tied },
      { label: 'wartość p testu Mooda (dokładnie)', text: fmtP(st.p), value: st.p, strong: true },
      { label: 'różnica median po − przed', text: `${fmtSigned(median(st.after) - median(st.before), 2)} s` },
      { label: 'inne pytanie — p Manna–Whitneya', text: fmtP(st.mwP), value: st.mwP },
    ];
    if (st.worlds) {
      const n = Math.max(1, st.worlds.done);
      out.push({ label: 'alarmy testu Mooda w światach', text: fmtPct(st.worlds.mood / n, 1), value: st.worlds.mood / n, strong: true });
      out.push({ label: 'alarmy Manna–Whitneya w światach', text: fmtPct(st.worlds.mw / n, 1), value: st.worlds.mw / n });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, mood: 0, mw: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawGroups(st.s, rng);
          const mood = moodP(moodTable(d.before, d.after, st.s.ties)) < ALPHA ? 1 : 0;
          const mw = mwFastP(d.before, d.after) < ALPHA ? 1 : 0;
          w = { done: w.done + 1, mood: w.mood + mood, mw: w.mw + mw };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};

