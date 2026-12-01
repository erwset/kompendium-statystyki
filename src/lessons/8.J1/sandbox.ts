/**
 * Lekcja 8.J1 — piaskownica: liczba sesji, wartość podejrzanej, dodatkowe podejrzane, średnie sesji albo pojedyncze klatki.
 * Odczyty Grubbsa na żywo (średnia, odchylenie, G, sufit, granica, p) obok reguł z 1.6, akcja „światy bez awarii”.
 * Przy ustawieniach domyślnych to te same dane co w krokach.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { boxplotStats } from '../../stats/describe';
import { grubbsTest } from '../../stats/htest-survival';
import { ALPHA, EXTRAS, FENCE_K, FRAME_SIGMA, N, ROBUST_LIMIT, SANDBOX_WORLDS, SESSIONS, STREAM_SANDBOX, STREAM_SANDBOX_WORLDS, drawWorld, grubbsCritical, keyNumbers, maxG, robustZOf, runWorlds, suspectOf, type WorldKind } from './model';
import { SHOW_ALL, bandsFor, keyImage } from './scene';

const N_VALUES = [6, 8, 10, 12, 15, 20, 30, 50, 100, 200];
const CHUNK = 100;
const BASE = keyNumbers(SESSIONS);
const TYPICAL = SESSIONS.slice(0, N - 1);

interface Worlds {
  done: number;
  grubbs: number;
  robust: number;
}

interface St {
  mode: WorldKind;
  n: number;
  sigma: number;
  values: number[];
  worlds: Worlds | null;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** Zwykłe sesje (pierwsze z danych kroków, dalsze dolosowane z ich średniej i odchylenia), podejrzana, dodatkowe podejrzane. */
function build(env: Env): St {
  const p = env.params;
  const n = Number(p.n);
  const k = Number(p.dodatkowe);
  const sigma = Number(p.sigma);
  if (p.klatki === true) return { mode: 'klatki', n, sigma, values: drawWorld(env.rng(STREAM_SANDBOX), n, 'klatki', sigma, 0), worlds: null };
  const rng = env.rng(STREAM_SANDBOX);
  const typical = Array.from({ length: n - 1 }, (_, i) => (i < TYPICAL.length ? TYPICAL[i] : round1(rng.normal(BASE.restMean, BASE.restSd))));
  return { mode: 'sesje', n, sigma, values: [...typical, Number(p.podejrzana), ...EXTRAS.slice(0, k)], worlds: null };
}

const fmtN = (v: number): string => fmtInt(v);
const shownRate = (w: Worlds, k: number): string => fmtPct(k / Math.max(1, w.done), 1);

export const sandbox: Demo<St> = {
  intro: `Przy ustawieniach domyślnych to te same ${fmtInt(N)} sesji co w krokach, więc G wychodzi tak samo. Zmieniaj liczbę sesji, wartość podejrzanej i liczbę dodatkowych podejrzanych albo przełącz na pojedyncze klatki z długim ogonem: wtedy suwaki podejrzanej i dodatkowych nic nie robią, a podejrzana to najdalsza klatka. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'n', label: 'liczba sesji (bez dodatkowych podejrzanych)', kind: 'slider', default: N, values: N_VALUES, format: fmtN },
    { id: 'podejrzana', label: 'wartość podejrzanej (ms)', kind: 'slider', default: SESSIONS[N - 1], min: 12, max: 22, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'dodatkowe', label: 'dodatkowe podejrzane', kind: 'slider', default: 0, min: 0, max: EXTRAS.length, step: 1, format: fmtN },
    { id: 'klatki', label: 'pojedyncze klatki zamiast średnich sesji', kind: 'toggle', default: false },
    { id: 'sigma', label: 'rozrzut logarytmu (przy klatkach)', kind: 'slider', default: FRAME_SIGMA, min: 0.1, max: 0.8, step: 0.1, format: (v) => fmtNum(v, 1) },
  ],
  init: (env) => build(env),
  view: (s) => {
    const labels = s.worlds
      ? [{ key: 'swiaty', pos: [-6.3, -5.4, 0] as [number, number, number], text: `${fmtInt(s.worlds.done)} światów bez awarii: Grubbs alarmuje w ${shownRate(s.worlds, s.worlds.grubbs)}, odporny wynik z w ${shownRate(s.worlds, s.worlds.robust)}`, style: 'normal' as const, anchor: 'left' as const }]
      : [];
    return {
      camera: flatCamera(14.1, 13, [0, 0, 0]),
      actors: [
        ...keyImage(s.values, SHOW_ALL, { bands: bandsFor(6.3), unit: s.mode === 'klatki' ? 'klatka' : 'sesja', title: s.mode === 'klatki' ? `${fmtInt(s.values.length)} pojedynczych klatek` : `${fmtInt(s.values.length)} sesji` }),
        { kind: 'labels', id: 'pias-swiaty', items: labels },
      ],
      caption: s.mode === 'klatki' ? 'Pojedyncze klatki z długim ogonem: G rośnie bez żadnej awarii.' : 'Wartości, pasy odchyleń i G każdej wartości.',
    };
  },
  readouts: (s) => {
    const r = grubbsTest(s.values);
    const su = suspectOf(s.values);
    const n = s.values.length;
    const d = s.mode === 'klatki' ? 2 : 1;
    const rz = robustZOf(s.values, su.value);
    const out = boxplotStats(s.values, FENCE_K).outliers.length;
    const rows: Readout[] = [
      { label: 'średnia', text: `${fmtFixed(su.mean, 2)} ms`, value: su.mean, tag: 'srednia' },
      { label: 'odchylenie (dzielnik: liczba sesji − 1)', text: `${fmtFixed(su.sd, 3)} ms`, value: su.sd },
      { label: 'najdalsza (podejrzana)', text: `${fmtFixed(su.value, d)} ms`, value: su.value, tag: 'podejrzana' },
      { label: 'G = odległość od średniej / odchylenie', text: fmtFixed(r.statistic, 2), value: r.statistic, tag: 'wynik', strong: true },
      { label: 'największy możliwy G', text: fmtFixed(maxG(n), 2), value: maxG(n), tag: 'sufit' },
      { label: `granica ${fmtPct(1 - ALPHA)}`, text: fmtFixed(grubbsCritical(n), 2), value: grubbsCritical(n) },
      { label: 'wartość p', text: fmtP(r.pValue), value: r.pValue, strong: true },
      { label: 'odporny wynik z podejrzanej (zob. 1.6)', text: Number.isFinite(rz) ? fmtFixed(rz, 2) : '—', ...(Number.isFinite(rz) ? { value: rz } : {}) },
      { label: `poza płotkami ${fmtNum(FENCE_K, 1)} × IQR (zob. 1.6)`, text: `${fmtInt(out)} z ${fmtInt(n)}`, value: out },
    ];
    if (s.worlds) {
      rows.push({ label: 'alarmy Grubbsa w światach bez awarii', text: shownRate(s.worlds, s.worlds.grubbs), value: s.worlds.grubbs / Math.max(1, s.worlds.done), strong: true });
      rows.push({ label: `alarmy reguły „odporny wynik z ponad ${fmtNum(ROBUST_LIMIT, 1)}”`, text: shownRate(s.worlds, s.worlds.robust), value: s.worlds.robust / Math.max(1, s.worlds.done) });
    }
    return rows;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SANDBOX_WORLDS)} światów bez awarii`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_SANDBOX_WORLDS);
        let w: Worlds = { done: 0, grubbs: 0, robust: 0 };
        while (w.done < SANDBOX_WORLDS) {
          const part = runWorlds(rng, s.values.length, s.mode, s.sigma, BASE.suspect.mean, CHUNK);
          w = { done: w.done + CHUNK, grubbs: w.grubbs + part.grubbs, robust: w.robust + part.robust };
          if (w.done < SANDBOX_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / SANDBOX_WORLDS : 0),
    },
  ],
};
