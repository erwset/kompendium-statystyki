/**
 * Lekcja 8.D3 — piaskownica: liczba sesji, przesunięcie stref (skala log), rozrzut, zawieszone ładowanie w Galerii,
 * kształt trzeciej strefy, zaokrąglenie. Odczyty Kruskala–Wallisa (chi-kwadrat i tasowanie rang) i — szare — analizy wariancji;
 * akcja „1 000 światów”: odsetek alarmów obu testów.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { dotRows, flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, Env, LabelItem, LineSeries, Readout } from '../../engine/types';
import { kruskalWallis, tieSizes } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, MEM_LO, NET_HI, SAME_MEDIAN, ZONE_NAMES, anova, medianOf, rankParts, roundTo, shuffleP } from './model';

const N_VALUES = [3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 100];
const BASE_MEDIAN = 3.5;
const SANDBOX_SHUFFLES = 2000;
const WORLDS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_SHUFFLE = 4;
const STREAM_WORLDS = 5;

interface Settings {
  n: number;
  shift: number;
  sigma: number;
  hang: number;
  memNet: boolean;
  round: number;
}

interface SandboxState {
  s: Settings;
  groups: number[][];
  pShuffle: number;
  worlds: { done: number; kw: number; anova: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { n: Number(p.n), shift: Number(p.shift), sigma: Number(p.sigma), hang: Number(p.hang), memNet: p.shape === 'pamiec', round: Number(p.round) };
}

/** Jedno losowanie trzech stref z ustawień (log-normalne; trzecia strefa może mieć kształt „pamięć + sieć” o tej samej medianie). */
function draw(s: Settings, rng: Rng): number[][] {
  const groups = [0, 1, 2].map((gi) => {
    const m = BASE_MEDIAN * Math.exp(s.shift * (gi - 1));
    return Array.from({ length: s.n }, () => {
      if (gi === 2 && s.memNet) {
        const lo = m * (MEM_LO / SAME_MEDIAN);
        const hi = m * (NET_HI / SAME_MEDIAN);
        return rng.float() < 0.5 ? lo + (m - lo) * rng.float() : m + (hi - m) * rng.float();
      }
      return m * Math.exp(s.sigma * rng.normal());
    });
  });
  if (s.hang > 0) groups[1][s.n - 1] = s.hang;
  return groups.map((g) => g.map((v) => (s.round > 0 ? Math.max(s.round, roundTo(v, s.round)) : v)));
}

const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const TIME_BAND = { x0: -10.6, x1: 10.6, y0: 2.5, y1: 9.5 };
const RANK_BAND = { x0: -10.6, x1: 10.6, y0: -8.5, y1: -1.0 };

export function sandboxView(groups: number[][], caption: string): { camera: typeof CAM; actors: ActorSpec[]; caption: string } {
  const hi = Math.max(8, Math.ceil(Math.max(...groups.flat()) / 2) * 2);
  const names = ZONE_NAMES.map((n) => n as string);
  const colors = ['neutral', 'neutral', 'neutral'] as const;
  const time = dotRows({ id: 'pc', groups: groups.map((g, i) => ({ values: g, color: colors[i], name: names[i] })), domain: [0, hi], band: TIME_BAND, axisTitle: 'czas ładowania (s)' });
  const p = rankParts(groups);
  const rank = dotRows({ id: 'pr', groups: p.ranks.map((r, i) => ({ values: r, color: colors[i], name: names[i] })), domain: [1, p.N], band: RANK_BAND, axisTitle: 'ranga we wspólnym szeregu', format: (v) => fmtInt(v) });
  const series: LineSeries[] = [];
  const cx = rank.x(p.center);
  p.means.forEach((m, i) => {
    const y = rank.rowBase[i] + 0.15;
    series.push({ key: `m${i}`, points: [[cx, y, -0.02], [rank.x(m), y, -0.02]], color: 'orange', width: 5, tags: ['miedzy'] });
    series.push({ key: `sr${i}`, points: [[rank.x(m), rank.rowBase[i] - 0.1, 0.05], [rank.x(m), rank.rowTop[i] + 0.2, 0.05]], color: 'ink', width: 3, tags: ['srednia-rang'] });
  });
  series.push({ key: 'srodek', points: [[cx, rank.axisY, -0.03], [cx, RANK_BAND.y1 - 0.4, -0.03]], color: 'muted', width: 2, dashed: true });
  const labels: LabelItem[] = [
    { key: 'sr', pos: [RANK_BAND.x1, RANK_BAND.y1 + 0.4, 0], text: Number.isFinite(p.H) ? `średnie rangi ${p.means.map((m) => fmtFixed(m, 2)).join(' / ')}, środek ${fmtNum(p.center, 2)}` : 'wszystkie wartości równe', style: 'value', anchor: 'right', tags: ['srednia-rang'] },
  ];
  return {
    camera: CAM,
    actors: [...time.actors, ...rank.actors, { kind: 'lines', id: 'pr-marks', series }, { kind: 'labels', id: 'pr-labels', items: labels }],
    caption,
  };
}

const share = (k: number, n: number): number => k / Math.max(1, n);

export const sandbox: Demo<SandboxState> = {
  intro:
    'Piaskownica losuje nowe sesje z rozkładu logarytmiczno-normalnego (inne losowanie: pole „Ziarno” pod sceną), więc liczby różnią się od kroków. Przesuwaj strefy i rozrzut, wydłużaj zawieszone ładowanie w Galerii (0 = brak), zmień kształt Tarasu na „pamięć + sieć” albo zaokrąglaj czasy. Wydłużaj zawieszone ładowanie: F analizy wariancji spada, a H stoi, dopóki ta sesja jest najdłuższa. Przy zaokrąglaniu do pełnych sekund patrz na remisy.',
  params: [
    { id: 'n', label: 'sesji w strefie', kind: 'slider', default: 6, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'shift', label: 'przesunięcie stref (skala log)', kind: 'slider', default: 0.2, min: 0, max: 0.5, step: 0.05, format: (v) => `× ${fmtFixed(Math.exp(v), 2)} na strefę` },
    { id: 'sigma', label: 'rozrzut (odchylenie logarytmu)', kind: 'slider', default: 0.2, min: 0.05, max: 0.8, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'hang', label: 'zawieszone ładowanie w Galerii (s)', kind: 'slider', default: 14.8, min: 0, max: 30, step: 0.2, format: (v) => (v > 0 ? `${fmtNum(v, 1)} s` : 'brak') },
    { id: 'shape', label: 'kształt Tarasu', kind: 'choice', default: 'dzwon', options: [{ value: 'dzwon', label: 'jak pozostałe' }, { value: 'pamiec', label: 'pamięć + sieć (ta sama mediana)' }] },
    { id: 'round', label: 'zaokrąglenie czasów', kind: 'slider', default: 0, values: [0, 0.1, 1], format: (v) => (v > 0 ? `do ${fmtNum(v, 1)} s` : 'bez') },
  ],
  init: (env) => {
    const s = settings(env);
    const groups = draw(s, env.rng(STREAM_SANDBOX));
    return { s, groups, pShuffle: shuffleP(groups, env.rng(STREAM_SHUFFLE), SANDBOX_SHUFFLES), worlds: null };
  },
  view: (st) => sandboxView(st.groups, st.s.round === 1 ? 'Czasy zaokrąglone do pełnych sekund: dużo remisów, klocki stoją w słupkach.' : 'Górny panel — sekundy, dolny — rangi; pomarańczowe odcinki: średnia ranga toru od środka.'),
  readouts: (st) => {
    const p = rankParts(st.groups);
    const k = kruskalWallis(st.groups);
    const a = anova(st.groups);
    const ok = Number.isFinite(p.H);
    const ties = tieSizes(st.groups.flat());
    const out: Readout[] = [
      ...p.means.map((m, i): Readout => ({ label: `średnia ranga: ${ZONE_NAMES[i]}`, text: fmtFixed(m, 2), value: m })),
      ok ? { label: 'H Kruskala–Wallisa', text: fmtFixed(p.H, 2), value: p.H, strong: true } : { label: 'H Kruskala–Wallisa', text: 'brak (wszystkie wartości równe)' },
      { label: `wartość p (chi-kwadrat, ${fmtCount(k.df ?? 2, 'stopień', 'stopnie', 'stopni')})`, text: ok ? fmtP(k.pValue) : '—', strong: true },
      { label: `wartość p (tasowanie rang, ${fmtInt(SANDBOX_SHUFFLES)} razy)`, text: ok ? fmtP(st.pShuffle) : '—' },
      ok ? { label: 'epsilon kwadrat', text: fmtFixed(p.epsilon2, 2), value: p.epsilon2 } : { label: 'epsilon kwadrat', text: '—' },
      { label: 'remisy', text: ties.length > 0 ? `${fmtCount(ties.length, 'grupa', 'grupy', 'grup')}, ${fmtCount(ties.reduce((x, y) => x + y, 0), 'sesja', 'sesje', 'sesji')}` : 'brak' },
      { label: 'mediany (s)', text: st.groups.map((g) => fmtFixed(medianOf(g), 2)).join(' / ') },
      Number.isFinite(a.statistic) ? { label: 'szare: F analizy wariancji', text: fmtFixed(a.statistic, 2), value: a.statistic } : { label: 'szare: F analizy wariancji', text: '—' },
      { label: 'szare: wartość p analizy wariancji', text: Number.isFinite(a.pValue) ? fmtP(a.pValue) : '—' },
    ];
    if (st.worlds) {
      out.push(
        { label: `alarmy Kruskala–Wallisa (${fmtInt(st.worlds.done)} światów)`, text: fmtPct(share(st.worlds.kw, st.worlds.done), 1), value: share(st.worlds.kw, st.worlds.done), strong: true },
        { label: 'alarmy analizy wariancji', text: fmtPct(share(st.worlds.anova, st.worlds.done), 1), value: share(st.worlds.anova, st.worlds.done) },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, kw: 0, anova: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const g = draw(st.s, rng);
          const pk = kruskalWallis(g).pValue;
          const pa = anova(g).pValue;
          w = { done: w.done + 1, kw: w.kw + (pk < ALPHA ? 1 : 0), anova: w.anova + (pa < ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
