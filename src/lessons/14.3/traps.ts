/**
 * Pułapki 14.3: (1) wysoka sylwetka na jednym podziale, (2) przeszukiwanie podziałów aż jeden „zadziała”.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import {
  DRAWS, aris, bestSplit, bootstrapSet, spreadOf, drawPlayerRows, drawRevenue, preparePlayers, randomSplit, silhouetteOf, streams,
  type Boot, type Players, type Revenue, type Split,
} from './model';
import { stabilityReadouts } from './sandbox';
import { ari2, splitScene, stabilityScene } from './scene';

// ───────────────────────────── pułapka 1: sylwetka ─────────────────────────────

interface SilState { players: Players; boot: Boot; sil: number }
const TRAP_N = [30, 60, 100, 200, 400, 600];

/** Podpis pokazu: liczby z tego losowania (średnia sylwetka i średni indeks z prób). */
export function silCaption(d: SilState): string {
  const s = spreadOf(aris({ draws: d.boot.draws }));
  return `Jedna chmura bez typów, pocięta na k kawałków: średnia sylwetka ${ari2(d.sil)}, średni indeks z prób ${ari2(s.mean)}. Obwódka: gracze, którzy w pierwszej próbie zmienili skupisko.`;
}

const silDemo: Demo<SilState> = {
  params: [
    { id: 'gracze', label: 'Liczba graczy', help: 'Jedna chmura bez typów.', kind: 'slider', default: TRAP_N[1], values: TRAP_N, format: (v) => fmtInt(v) },
    { id: 'k', label: 'Liczba skupisk k', kind: 'slider', default: 4, min: 2, max: 6, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const g = streams(env);
    const players = preparePlayers(drawPlayerRows(g[0], { n: Number(env.params.gracze), structure: 'none' }));
    const boot = bootstrapSet(players, Number(env.params.k), g[1], g[2], DRAWS);
    return { players, boot, sil: silhouetteOf(players, boot.ref.labels, g[3]) };
  },
  view: (d) => stabilityScene({ players: d.players, boot: d.boot, shown: d.boot.draws.length, mark: true, caption: silCaption(d) }),
  readouts: (d) => stabilityReadouts(d.boot.draws, d.sil),
};

// ───────────────────────────── pułapka 2: przeszukiwanie podziałów ─────────────────────────────

interface SplitState { rev: Revenue; splits: Split[] }
const SPLITS = 20;
const sdOf = (xs: readonly number[]): number => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};

const splitDemo: Demo<SplitState> = {
  params: [{ id: 'podzialy', label: 'Liczba podziałów', kind: 'slider', default: SPLITS, min: 5, max: 40, step: 5, format: (v) => fmtInt(v) }],
  init: (env) => ({ rev: drawRevenue(streams(env)[0]), splits: [] }),
  view: (d) => {
    const best = bestSplit(d.splits);
    return splitScene(d.splits, best, d.splits.length === 0 ? 'Gracze są jednakowi. Naciśnij przycisk, żeby przetestować podziały losowymi progami.' : 'Niebieskie słupki: różnica przychodu w tygodniu 1 dla kolejnych podziałów; pomarańczowy: najlepszy z nich.');
  },
  readouts: (d) => {
    if (d.splits.length === 0) return [{ label: 'podziały', text: 'jeszcze nie przetestowane', strong: true }];
    const s = d.splits[bestSplit(d.splits)], n1 = s.share * d.rev.r1.length, n2 = d.rev.r1.length - n1;
    const se = sdOf(d.rev.r1) * Math.sqrt(1 / n1 + 1 / n2);
    const out: Readout[] = [
      { label: 'najlepszy podział, tydzień 1: różnica przychodu [zł]', text: fmtFixed(s.d1, 2), value: s.d1, strong: true },
      { label: 'ten sam podział, tydzień 2: różnica przychodu [zł]', text: fmtFixed(s.d2, 2), value: s.d2, strong: true },
    ];
    if (Number.isFinite(se)) out.push({ label: 'typowy rozrzut różnicy przy jednym podziale [zł]', text: fmtFixed(se, 2), value: se });
    return out;
  },
  actions: [{
    id: 'podzialy', label: 'Przetestuj podziały losowymi progami',
    run: function* (d, env) {
      const rng = streams(env)[1], total = Number(env.params.podzialy);
      let splits: Split[] = [];
      for (let i = 0; i < total; i++) {
        splits = [...splits, randomSplit(d.rev, rng)];
        yield { ...d, splits };
      }
      return { ...d, splits };
    },
    progress: (d, env) => d.splits.length / Number(env.params.podzialy),
  }],
  intro: 'Gracze są jednakowi: przychód w tygodniu 1 i 2 pochodzi z tego samego rozkładu. Każdy podział dzieli ich losowym progiem.',
};

export const traps: Trap[] = [
  {
    id: '14.3-t-sylwetka', title: 'Wysoka sylwetka na jednym podziale wystarczy',
    claim: '„Sylwetka wyszła dodatnia, więc skupiska są dobre. Nic więcej nie trzeba sprawdzać.”',
    body: `[[sylwetka]] ocenia jeden podział: o ile gracze są bliżej swojego skupiska niż obcego. Nie mówi, czy ten podział wróci przy innych graczach. [[stabilność skupisk]] z kolei nie mówi, czy między grupami jest przerwa. Jedna chmura bez typów też dostaje dodatnią sylwetkę, bo każdy jej kawałek jest zwarty. Przy małej liczbie graczy jej podział nie wraca, więc indeks z prób jest niski. Przy dużej liczbie graczy k-średnich może ciąć tę samą chmurę powtarzalnie: indeks rośnie, choć typów nadal nie ma. Żaden sprawdzian sam nie wystarcza: potrzebne są wszystkie trzy z kroku 1.`,
    watch: `Przy ${fmtInt(TRAP_N[1])} graczach porównaj odczyty „średnia sylwetka podziału pełnego” i „średni indeks”: oba są niskie. Potem ustaw liczbę graczy na maksimum (${fmtInt(TRAP_N[TRAP_N.length - 1])}): sylwetka zostaje niska, a indeks rośnie (liczby z tego losowania są w odczytach i w podpisie sceny). Podział jednej chmury bywa powtarzalny, ale to nadal nie są typy.`,
    demo: silDemo,
    fix: { lessonId: '14.1', text: 'Sylwetka i wybór liczby skupisk' },
  },
  {
    id: '14.3-t-ogrod', title: 'Szukaliśmy segmentów, aż jeden zadziałał',
    claim: `„Przetestowaliśmy ${fmtInt(SPLITS)} podziałów, według cech, progów i liczby skupisk, a jeden ma świetnie oddzielone przychody.”`,
    body: 'Przy wielu próbach któryś podział zawsze wygląda dobrze: im więcej podziałów, tym większa szansa, że jeden trafi w przypadkową różnicę. To [[ogród rozwidlających się ścieżek]] (garden of forking paths): wybór po obejrzeniu danych działa jak wiele testów naraz. Tu wszyscy gracze są jednakowi, więc każda różnica to szum. Uczciwy sprawdzian: wybrany podział zmierzyć na nowych danych albo w następnym okresie.',
    watch: 'Naciśnij przycisk i porównaj dwa słupki po prawej: najlepszy podział w tygodniu 1 i ten sam podział w tygodniu 2. Zmień ziarno i powtórz. Potem zwiększ liczbę podziałów.',
    demo: splitDemo,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
];
