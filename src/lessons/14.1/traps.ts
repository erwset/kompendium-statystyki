/**
 * Lekcja 14.1 — pułapki: „algorytm znalazł 3 typy", „jednostki nie mają znaczenia", „jeden przebieg wystarczy".
 * Sceny płaskie (rzut prostokątny chmury z ukosa), dane = te same co w krokach (rngs(env).data).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Env, OverlaySpec, Trap } from '../../engine/types';
import { kMeans } from '../../stats/cluster';
import { K_TRUE, SEP_DEFAULT, agreement, displayCenters, drawPlayers, fitBest, rngs, spaceRows, type Fit } from './model';
import { CAM_FLAT, cloudScene, pct, sil2 } from './scene';

const AREA_FLAT = SCENE_AREA.pulapki;

const memo = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  if (!memo.has(key)) {
    if (memo.size > 40) memo.clear();
    memo.set(key, make());
  }
  return memo.get(key) as T;
}

// ───────────────────────────── 1. trzy segmenty = trzy typy ─────────────────────────────

interface SepWorld { rows: number[][]; fits: Fit[] }
export function sepWorld(env: Env): SepWorld {
  const sep = Number(env.params.odstep ?? SEP_DEFAULT);
  return cached(`sep|${env.seed}|${sep}`, () => {
    const g = rngs(env);
    const { rows, truth } = drawPlayers(g.data, { separation: sep });
    const std = spaceRows(rows, { seconds: false, standardize: true });
    return { rows, fits: [2, 3, 4].map((k) => fitBest(rows, truth, std, k, g.fit)) };
  });
}

const demoSep: Demo<Record<string, never>> = {
  params: [{ id: 'odstep', label: 'Odstęp między typami', help: '2 = jak w lekcji, 0 = średnie typów w jednym miejscu.', kind: 'slider', default: SEP_DEFAULT, min: 0, max: SEP_DEFAULT, step: 0.5, format: (v) => fmtFixed(v, 1) }],
  init: () => ({}),
  view: (_d, env) => {
    const w = sepWorld(env), f = w.fits[1];
    return cloudScene({ rows: w.rows, labels: f.labels, centers: f.centers, camera: CAM_FLAT, area: AREA_FLAT, caption: `k = ${K_TRUE}: algorytm zawsze koloruje trzy skupiska.` });
  },
  readouts: (_d, env) => {
    const w = sepWorld(env);
    return [
      { label: `średnia sylwetka przy k = ${K_TRUE}`, text: sil2(w.fits[1].sil), value: w.fits[1].sil, strong: true },
      { label: 'suma kwadratów przy k = 2 / 3 / 4', text: w.fits.map((f) => fmtInt(f.wcss)).join(' / ') },
    ];
  },
};

// ───────────────────────────── 2. jednostki ─────────────────────────────

export function unitFit(env: Env): { rows: number[][]; fit: Fit; agree: number } {
  const seconds = env.params.sekundy === true, standardize = env.params.standaryzacja === true;
  return cached(`unit|${env.seed}|${seconds}|${standardize}`, () => {
    const g = rngs(env);
    const { rows, truth } = drawPlayers(g.data);
    const fit = fitBest(rows, truth, spaceRows(rows, { seconds, standardize }), K_TRUE, g.fit);
    return { rows, fit, agree: agreement(fit.labels, truth as number[], K_TRUE) };
  });
}

const demoUnits: Demo<Record<string, never>> = {
  params: [
    { id: 'sekundy', label: 'Sesja w sekundach', kind: 'toggle', default: false },
    { id: 'standaryzacja', label: 'Standaryzacja', kind: 'toggle', default: false },
  ],
  init: () => ({}),
  view: (_d, env) => {
    const { rows, fit } = unitFit(env), sec = env.params.sekundy === true;
    return cloudScene({ rows, labels: fit.labels, centers: fit.centers, seconds: sec, camera: CAM_FLAT, area: AREA_FLAT, caption: sec && env.params.standaryzacja !== true ? 'Sekundy bez standaryzacji: skupiska tną chmurę w plasterki po długości sesji.' : `k = ${K_TRUE}, sesja w ${sec ? 'sekundach' : 'minutach'}.` });
  },
  readouts: (_d, env) => {
    const u = unitFit(env);
    return [{ label: 'zgodność z prawdziwymi typami', text: pct(u.agree), value: u.agree, strong: true }];
  },
};

// ───────────────────────────── 3. jeden przebieg ─────────────────────────────

export const STARTS = 5;
/** Start „wyraźnie gorszy”: suma kwadratów ponad tyle razy najmniejsza z pięciu. */
export const WORSE_RATIO = 1.2;
const STARTS_TRIES = 50;
export interface StartsWorld { rows: number[][]; runs: Array<{ labels: number[]; centers: number[][]; wcss: number }>; hasWorse: boolean }
export const startsHaveWorse = (runs: ReadonlyArray<{ wcss: number }>): boolean => {
  const w = runs.map((r) => r.wcss);
  return Math.max(...w) > WORSE_RATIO * Math.min(...w);
};
/** Pięć startów; losujemy kolejne piątki (najwyżej 50), aż któryś start da wyraźnie wyższą sumę kwadratów. */
export function startsWorld(env: Env): StartsWorld {
  return cached(`starts|${env.seed}`, () => {
    const g = rngs(env);
    const { rows } = drawPlayers(g.data);
    const std = spaceRows(rows, { seconds: false, standardize: true });
    const batch = (): StartsWorld['runs'] => Array.from({ length: STARTS }, () => {
      const r = kMeans(std, K_TRUE, { init: 'random', rng: g.start, trace: false });
      const labels = Array.from(r.labels);
      return { labels, centers: displayCenters(rows, labels, K_TRUE), wcss: r.wcss };
    });
    let runs = batch();
    for (let t = 1; t < STARTS_TRIES && !startsHaveWorse(runs); t++) runs = batch();
    return { rows, runs, hasWorse: startsHaveWorse(runs) };
  });
}
export const bestStart = (w: StartsWorld): number => w.runs.reduce((b, r, i) => (r.wcss < w.runs[b].wcss - 1e-9 ? i : b), 0);

export const NO_WORSE = 'W tym ziarnie wszystkie pięć startów trafiło w ten sam podział. Zmień ziarno (pole „Ziarno” pod sceną), aż któryś start da wyraźnie wyższą sumę.';

function startsTable(w: StartsWorld, chosen: number): OverlaySpec {
  const best = Math.min(...w.runs.map((r) => Math.round(r.wcss)));
  return {
    kind: 'table', id: 'starty', placement: 'corner', title: 'Pięć startów', columns: ['suma kwadratów', ''],
    rows: w.runs.map((r, i) => ({ header: `start ${i + 1}`, cells: [{ text: fmtInt(r.wcss), strong: i === chosen }, { text: Math.round(r.wcss) === best ? 'najmniejsza' : '' }] })),
  };
}

const demoStarts: Demo<Record<string, never>> = {
  params: [{ id: 'start', label: 'Start', kind: 'slider', default: 1, min: 1, max: STARTS, step: 1, format: (v) => fmtInt(v) }],
  init: () => ({}),
  view: (_d, env) => {
    const w = startsWorld(env), i = Math.round(Number(env.params.start ?? 1)) - 1, r = w.runs[i];
    return cloudScene({ rows: w.rows, labels: r.labels, centers: r.centers, camera: CAM_FLAT, area: AREA_FLAT, table: startsTable(w, i), caption: w.hasWorse ? `Start ${i + 1} ze startu losowego, dane wystandaryzowane.` : NO_WORSE });
  },
  readouts: (_d, env) => {
    const w = startsWorld(env), i = Math.round(Number(env.params.start ?? 1)) - 1, b = bestStart(w);
    return [
      { label: `suma kwadratów startu ${i + 1}`, text: fmtInt(w.runs[i].wcss), value: Math.round(w.runs[i].wcss), strong: true },
      { label: 'najmniejsza z pięciu', text: `${fmtInt(w.runs[b].wcss)} (start ${b + 1})` },
      ...(w.hasWorse ? [] : [{ label: 'start wyraźnie gorszy', text: 'brak w tym ziarnie' }]),
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'trzy-segmenty', title: 'Trzy segmenty to jeszcze nie trzy typy',
    claim: '„Algorytm znalazł 3 segmenty, więc mamy 3 typy graczy.”',
    body: 'Kusi, bo wynik algorytmu wygląda jak odkrycie. Ale k-średnich zawsze zwraca dokładnie k grup — także w chmurze bez żadnej struktury. Kolory na scenie niczego nie dowodzą. O tym, czy grupy są prawdziwe, mówi sylwetka (wysoka = gracze są wyraźnie bliżej swoich niż obcych) i łokieć sumy kwadratów, a w lekcji 14.3 także stabilność podziału.',
    watch: 'Przesuwaj „Odstęp między typami” od 2 do 0. Kolory zostają, a sylwetka spada; spadek sumy kwadratów od k = 2 przez 3 do 4 robi się równy — łokieć znika.',
    demo: demoSep,
    fix: { lessonId: '14.3', text: 'Czy segmenty są prawdziwe' },
  },
  {
    id: 'jednostki', title: 'Jednostki zmieniają skupiska',
    claim: '„Cechy są w różnych jednostkach, ale to nic — algorytm sobie poradzi.”',
    body: 'Kusi, bo odległość wydaje się obiektywna. Ale odległość dodaje kwadraty różnic wszystkich cech. Sesja w sekundach daje różnice rzędu setek i tysięcy, Arena i teleporty — kilku, kilkunastu. Wtedy sesja zagłusza resztę i skupiska układają się po samej długości sesji. Standaryzacja (każda cecha: (wartość − średnia) / odchylenie) wyrównuje wagi i jednostka przestaje mieć znaczenie.',
    watch: 'Przy wyłączonej standaryzacji przełączaj „Sesja w sekundach” i patrz na zgodność z prawdziwymi typami. Potem włącz standaryzację — przełącznik jednostki przestaje cokolwiek zmieniać.',
    demo: demoUnits,
    fix: { lessonId: '1.9', text: 'Standaryzacja i wynik z' },
  },
  {
    id: 'jeden-przebieg', title: 'Jeden przebieg to za mało',
    claim: '„Jeden przebieg wystarczy.”',
    body: 'Kusi, bo kroki algorytmu są ściśle określone. Ale start jest losowy, a algorytm zatrzymuje się w pierwszym podziale, którego nie umie poprawić. Zły start potrafi utknąć w podziale z wyższą sumą kwadratów: dwa środki w jednym typie, jeden na dwóch typach naraz. Dlatego uruchamia się algorytm z kilku startów i zostawia podział o najmniejszej sumie kwadratów.',
    watch: 'Przełączaj „Start” od 1 do 5 i porównuj sumy kwadratów w tabeli. Start z wyraźnie wyższą sumą obejrzyj: ile środków stoi w jednej grupie?',
    demo: demoStarts,
    fix: { lessonId: '4.20', text: 'Losowość w praktyce: ziarno' },
  },
];
