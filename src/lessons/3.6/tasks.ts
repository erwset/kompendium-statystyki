/**
 * Lekcja 3.6 — pięć zadań ze specyfikacji:
 *   1 „który układ jest naprawdę losowy” — trzy Areny 3D (obracalne), kolejność układów wylosowana z ziarna;
 *     silnik nie ma sceny w zadaniu-wyborze, więc to zadanie liczbowe ze sceną: wpisuje się numer Areny;
 *   2 liczbowe: Hol, 40 zdarzeń w 32 wokselach — ile pustych (32 × e^(−1,25) ≈ 9,2);
 *   3 manipulacja „dopasuj średnią na woksel do histogramu 200 zdarzeń w 63 wokselach” (zadanie stałe części 3);
 *   4 dobierz metodę: czysty przypadek / skupiony / regularny / niejednorodny (zadanie stałe);
 *   5 znajdź błąd: najgęstszy woksel i puste woksele wśród 60 przycięć.
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, krotnie, verbFor } from '../../engine/format';
import type { ActorSpec, AxisSpec, BlockItem, Demo, Env, LabelItem, LineSeries, Readout, SceneSpec, Task, Vec3 } from '../../engine/types';
import {
  ARENA,
  DEFAULT_SEED,
  EXP_EMPTY,
  FIT,
  HOL_ANSWER,
  HOL_EVENTS,
  HOL_EXACT,
  HOL_MEAN,
  HOL_NVOX,
  HOL_P0,
  HOL_VOLUME,
  K_HOT,
  N0,
  NVOX,
  PER_VOX,
  REG_DIST,
  STREAM_TASK_FIT,
  STREAM_TASK_TRIO,
  VOLUME,
  VOX,
  VOX_VOLUME,
  drawCsr,
  drawTrio,
  fitOk,
  round,
  voxStats,
  voxelCounts,
  type Trio,
} from './model';
import { arenaLines, ballItems, label, wokseli, zdarzen, zdarzeniami } from './scene';
import { poissonPmf, poissonSf } from '../../stats/dist';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// ───────────────────────────── zadanie 1: trzy Areny ─────────────────────────────

export type TrioKey = keyof Trio;
export const TRIO_NAMES: Record<TrioKey, string> = { clustered: 'skupiony', random: 'losowy', regular: 'regularny' };

export interface TrioTaskState {
  trio: Trio;
  /** Który układ stoi w Arenie 1, 2 i 3. */
  order: TrioKey[];
}

export function trioTaskState(env: Env): TrioTaskState {
  const r = env.rng(STREAM_TASK_TRIO);
  const trio = drawTrio(r.fork());
  const order: TrioKey[] = ['clustered', 'random', 'regular'];
  const o = r.fork();
  for (let i = order.length - 1; i > 0; i--) {
    const j = o.int(0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { trio, order };
}

/** Przesunięcia Aren wzdłuż z: Arena 1 z tyłu (u góry ekranu), Arena 3 z przodu. */
const DZ = [-8, 0, 8];
const TRIO_CAM: SceneSpec['camera'] = { mode: 'persp', position: [3, 30, 4], target: [3, 0, -7], fov: 36, viewWidth: 20, orbit: true };

function trioView(s: TrioTaskState): SceneSpec {
  const lines: LineSeries[] = [];
  const balls: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const actors: ActorSpec[] = [];
  s.order.forEach((k, i) => {
    const dz = DZ[i];
    lines.push(...arenaLines(dz, `a${i}-`));
    balls.push(...ballItems(s.trio[k], { dz, key: `a${i}-` }));
    labels.push(label(`n${i}`, [ARENA.min[0] - 0.4, 0, (ARENA.min[2] + ARENA.max[2]) / 2 + dz], `Arena ${fmtInt(i + 1)}`, { style: 'title', anchor: 'right', keepLit: true }));
    actors.push({ kind: 'plane', id: `podloga${i}`, center: [(ARENA.min[0] + ARENA.max[0]) / 2, 0, (ARENA.min[2] + ARENA.max[2]) / 2 + dz], size: [ARENA.max[0] - ARENA.min[0], ARENA.max[2] - ARENA.min[2]], normal: 'y', color: 'floor' });
  });
  actors.push({ kind: 'lines', id: 'areny', series: lines }, { kind: 'blocks', id: 'kulki', shape: 'sphere', items: balls }, { kind: 'labels', id: 'podpisy', items: labels });
  return { camera: TRIO_CAM, actors, caption: `Trzy Areny, w każdej ${zdarzen(N0)}. Obróć je myszą: z boku widać wysokość, z góry — rozkład na podłodze.` };
}

const trioDemo: Demo<TrioTaskState> = { params: [], init: trioTaskState, view: trioView };

export const indexOf = (pts: readonly Vec3[]): number => round(voxStats(voxelCounts(pts)).index, 2);
const TRIO_DEF = trioTaskState(makeEnv(DEFAULT_SEED, {}));
/** Numer Areny z układem losowym (przy ziarnie domyślnym — tym, które pokazuje scena zadania). */
export const TRIO_ANSWER = TRIO_DEF.order.indexOf('random') + 1;
const arenaOf = (k: TrioKey): number => TRIO_DEF.order.indexOf(k) + 1;
const IDX = { clustered: indexOf(TRIO_DEF.trio.clustered), random: indexOf(TRIO_DEF.trio.random), regular: indexOf(TRIO_DEF.trio.regular) };

const ARENA_IDX = TRIO_DEF.order.map((k, i) => `Arena ${fmtInt(i + 1)} — ${fmtFixed(IDX[k], 2)}`).join('; ');

// ───────────────────────────── zadanie 2: Hol ─────────────────────────────

const HOL_E1 = HOL_NVOX * Math.exp(-1);
const HOL_INV = HOL_NVOX * Math.exp(-HOL_NVOX / HOL_EVENTS);
const HOL_BY_EVENTS = HOL_EVENTS * Math.exp(-HOL_MEAN);
const HOL_SHOWN = round(HOL_NVOX * HOL_P0, 1);

// ───────────────────────────── zadanie 3: dopasuj średnią ─────────────────────────────

export interface FitState {
  mean: number;
  counts: Float64Array;
}

/** Słupki k = 0…FIT_K−1 i ostatni „FIT_K lub więcej”. */
export const FIT_K = 11;
export function fitTable(counts: ArrayLike<number>): number[] {
  const out = new Array(FIT_K + 1).fill(0);
  for (let i = 0; i < counts.length; i++) out[Math.min(FIT_K, counts[i])]++;
  return out;
}
const fitModel = (cells: number, m: number): number[] => [...Array.from({ length: FIT_K }, (_, k) => cells * poissonPmf(k, m)), cells * poissonSf(FIT_K - 1, m)];

const onGrid = (v: number): number => Math.round(v / FIT.step) * FIT.step;
const FIT_BOX = { x0: -9.6, x1: 10.6, y0: -5.6, h: 9.6 };
const FIT_CAM: SceneSpec['camera'] = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.3, viewWidth: 23 };

/** Status zadania 3 przy danej średniej (eksport do testów). */
export function fitCheck(s: FitState): { ok: boolean; status: string } {
  const head = `Średnia modelu ${fmtFixed(s.mean, 2)} zdarzenia na woksel`;
  if (fitOk(s.mean)) return { ok: true, status: `${head}: obrys leży na słupkach, średnia modelu różni się od średniej z danych najwyżej o ${fmtNum(FIT.tol, 1)}.` };
  return Math.round(s.mean * 100) * NVOX > 100 * FIT.events
    ? { ok: false, status: `${head}: obrys stoi na prawo od słupków — w danych zdarzeń na woksel jest mniej. Zmniejsz średnią.` }
    : { ok: false, status: `${head}: obrys stoi na lewo od słupków — w danych zdarzeń na woksel jest więcej. Zwiększ średnią.` };
}

function fitView(s: FitState): SceneSpec {
  const data = fitTable(s.counts);
  const model = fitModel(s.counts.length, s.mean);
  const n = FIT_K + 1;
  const w = (FIT_BOX.x1 - FIT_BOX.x0) / n;
  const top = Math.max(...data, ...model) * 1.12;
  const y = (v: number): number => FIT_BOX.y0 + (FIT_BOX.h * v) / top;
  const bars: BlockItem[] = [];
  const labels: LabelItem[] = [];
  data.forEach((c, k) => {
    const x = FIT_BOX.x0 + (k + 0.5) * w;
    const h = y(c) - FIT_BOX.y0;
    if (c > 0) bars.push({ key: k, pos: [x, FIT_BOX.y0 + h / 2, 0], size: [w * 0.7, h, 0.05], color: 'blue', opacity: 0.75, tags: ['dane'], info: `${wokseli(c)} z ${k === FIT_K ? `co najmniej ${zdarzen(k)}` : zdarzen(k)}` });
    if (c > 0) labels.push(label(`n${k}`, [x, y(c) + 0.12, 0], fmtInt(c), { style: 'muted', anchor: 'bottom', tags: ['dane'] }));
  });
  const outline: Vec3[] = [];
  model.forEach((v, k) => {
    const x0 = FIT_BOX.x0 + k * w;
    outline.push([x0, y(v), 0.2], [x0 + w, y(v), 0.2]);
  });
  const axis: AxisSpec = {
    kind: 'axis',
    id: 'os-k',
    from: [FIT_BOX.x0, FIT_BOX.y0, 0],
    to: [FIT_BOX.x1, FIT_BOX.y0, 0],
    ticks: Array.from({ length: n }, (_, k) => ({ t: (k + 0.5) / n, label: k === FIT_K ? `${fmtInt(k)}+` : fmtInt(k) })),
    title: 'liczba zdarzeń w wokselu',
  };
  labels.push(
    label('tytul', [-11, 7.85, 0], `Arena: ${fmtCount(FIT.events, 'zdarzenie', 'zdarzenia', 'zdarzeń')} w ${fmtInt(NVOX)} wokselach`, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [-11, 7.15, 0], `słupki: liczba wokseli z k zdarzeniami · obrys: Poisson ze średnią ${fmtFixed(s.mean, 2)}`, { style: 'muted', anchor: 'left' }),
  );
  return {
    camera: FIT_CAM,
    actors: [
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 'obrys', series: [{ key: 'poisson', points: outline, color: 'ink', width: 2, tags: ['wzor'] }] },
      axis,
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: 'Słupki: dane. Obrys: ile wokseli z k zdarzeniami dałby rozkład Poissona ze średnią z suwaka.',
  };
}

const fitDemo: Demo<FitState> = {
  params: [{ id: 'srednia', label: 'Średnia modelu (zdarzeń na woksel)', kind: 'slider', default: FIT.start, min: FIT.min, max: FIT.max, step: FIT.step, format: (v) => fmtFixed(v, 2) }],
  intro: `Arena podzielona na ${wokseli(NVOX)} po ${fmtInt(VOX_VOLUME)} m³; ${fmtCount(FIT.events, 'zdarzenie', 'zdarzenia', 'zdarzeń')} rozrzuconych losowo. Obrys to rozkład Poissona ze średnią z suwaka.`,
  init: (env) => ({ mean: round(onGrid(Math.min(FIT.max, Math.max(FIT.min, num(env.params.srednia, FIT.start)))), 2), counts: voxelCounts(drawCsr(env.rng(STREAM_TASK_FIT), FIT.events)) }),
  view: fitView,
  readouts(s): Readout[] {
    const v = voxStats(s.counts);
    return [{ label: 'wskaźnik rozproszenia wokseli (wariancja / średnia)', text: fmtFixed(v.index, 2), value: round(v.index, 2), strong: true }];
  },
};

const FIT_MEAN = FIT.events / NVOX;
const FIT_GOOD = round(onGrid(FIT_MEAN), 2);

// ───────────────────────────── zadanie 5 ─────────────────────────────

const EMPTY_SHOWN = Math.round(EXP_EMPTY);

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '3.6-z1',
    title: 'Który układ jest naprawdę losowy',
    prompt: `Trzy Areny, w każdej ${zdarzen(N0)}. Jeden układ powstał z przepisu czystego przypadku, jeden ze skupiania (chmurki wokół kilku ośrodków), jeden z regularności (zdarzenia trzymają odstęp). Obróć Areny, zanim odpowiesz.\n\n**Która Arena pokazuje czysty przypadek?** Wpisz jej numer.`,
    demo: trioDemo,
    answer: TRIO_ANSWER,
    tolerance: 0.1,
    answerText: `Arena ${fmtInt(TRIO_ANSWER)} (układ losowy)`,
    mistakes: [
      { value: arenaOf('regular'), tolerance: 0.1, message: `Kusi, bo ta Arena wygląda najporządniej — zdarzenia są rozłożone równo. Ale czysty przypadek nie pilnuje odstępów: zostawia pustki i zbitki. Tu wskaźnik rozproszenia wokseli to ${fmtFixed(IDX.regular, 2)}, wyraźnie mniej niż 1, a żadne dwa zdarzenia nie są bliżej niż ${fmtNum(REG_DIST, 1)} m.` },
      { value: arenaOf('clustered'), tolerance: 0.1, message: `Kusi, bo przypadek też robi skupiska. Ale tu zdarzenia siedzą w gęstych chmurkach wokół kilku ośrodków, a między nimi zieje pustka: wskaźnik rozproszenia wokseli to ${fmtFixed(IDX.clustered, 2)} — wyraźnie więcej niż 1.` },
    ],
    solution: [
      'Czysty przypadek ma i pustki, i przypadkowe zbitki, ale bez wyraźnych chmurek i bez równego rozstawienia.',
      `wskaźnik rozproszenia = wariancja liczby zdarzeń w wokselu / średnia na woksel; ${ARENA_IDX}.`,
      `Ok. 1 ma tylko Arena ${fmtInt(TRIO_ANSWER)} — to układ losowy. Wskaźnik ${fmtFixed(IDX.clustered, 2)} to skupianie (Arena ${fmtInt(arenaOf('clustered'))}), ${fmtFixed(IDX.regular, 2)} — regularność (Arena ${fmtInt(arenaOf('regular'))}).`,
    ],
    hints: [
      'Czysty przypadek nie pilnuje odstępów i nie zbiera zdarzeń w grupy. Szukaj układu „pośrodku”.',
      'Jedna Arena ma gęste chmurki i duże pustki, jedna — zdarzenia rozstawione prawie równo. Czysty przypadek ma kilka przypadkowych zbitek i dziur, ale bez wyraźnych chmurek. Sprawdź z boku, czy chmurka z góry nie jest złudzeniem rzutu.',
      `Rachunek na wokselach ${fmtInt(VOX)} × ${fmtInt(VOX)} × ${fmtInt(VOX)} m: wskaźnik rozproszenia = wariancja / średnia. Skupianie daje wyraźnie więcej niż 1, regularność mniej niż 1, czysty przypadek ok. 1. W tych Arenach: ${ARENA_IDX}.`,
    ],
    explanation: `Czysty przypadek to Arena ${fmtInt(TRIO_ANSWER)}: wskaźnik rozproszenia ${fmtFixed(IDX.random, 2)}, ok. 1. Skupiony układ (Arena ${fmtInt(arenaOf('clustered'))}) ma ${fmtFixed(IDX.clustered, 2)}, regularny (Arena ${fmtInt(arenaOf('regular'))}) — ${fmtFixed(IDX.regular, 2)}. Najrówniejszy układ nie jest najbardziej losowy: równe odstępy też ktoś albo coś musi wymusić.`,
    samples: { correct: fmtInt(TRIO_ANSWER), wrong: fmtInt(arenaOf('regular')) },
  },
  {
    kind: 'liczbowe',
    id: '3.6-z2',
    title: 'Puste woksele w Holu',
    prompt: `Hol ma ${fmtInt(HOL_VOLUME)} m³, czyli ${wokseli(HOL_NVOX)} po ${fmtInt(VOX_VOLUME)} m³. Zanotowano w nim ${zdarzen(HOL_EVENTS)} rozrzuconych czysto losowo.\n\n**Ile wokseli spodziewasz się pustych?** Podaj liczbę z jednym miejscem po przecinku.`,
    answer: HOL_ANSWER,
    tolerance: 0.3,
    answerText: `ok. ${fmtNum(HOL_SHOWN, 1)}`,
    mistakes: [
      { value: HOL_P0, tolerance: 0.05, message: 'To szansa, że jeden woksel jest pusty. Pytanie jest o liczbę pustych wokseli w całym Holu.' },
      { value: 0, tolerance: 0.1, message: 'Zdarzeń jest więcej niż wokseli, ale nikt nie rozdziela ich po równo. Przy czystym przypadku część wokseli dostaje po kilka zdarzeń, a część zostaje pusta.' },
      { value: HOL_E1, tolerance: 0.15, message: 'Wyszło tak, jakby średnia na woksel wynosiła 1. Zdarzeń jest więcej niż wokseli — średnią trzeba policzyć.' },
      { value: HOL_BY_EVENTS, tolerance: 0.15, message: 'Szansę pustego woksela pomnożono przez liczbę zdarzeń. Pustych może być najwyżej tyle, ile jest wokseli — mnożymy przez ich liczbę.' },
      { value: HOL_INV, tolerance: 0.3, message: 'Średnia wyszła odwrócona: wokseli przez zdarzenia. Średnia na woksel to zdarzenia przez woksele.' },
    ],
    solution: [
      `średnia na woksel = liczba zdarzeń / liczba wokseli = ${fmtInt(HOL_EVENTS)} / ${fmtInt(HOL_NVOX)} = ${fmtNum(HOL_MEAN, 2)}`,
      `szansa pustego woksela = e do potęgi (−średnia) = e^(−${fmtNum(HOL_MEAN, 2)}) = ${fmtFixed(HOL_P0, 4)}`,
      `oczekiwane puste = liczba wokseli × szansa pustego = ${fmtInt(HOL_NVOX)} × ${fmtFixed(HOL_P0, 4)} = ${fmtNum(HOL_SHOWN, 1)}`,
    ],
    hints: [
      'Zacznij od jednego woksela: ile zdarzeń wypada na niego średnio?',
      'Liczba zdarzeń w wokselu ma rozkład Poissona. Szansa, że woksel jest pusty, to e do potęgi (−średnia na woksel). Potem pomnóż przez liczbę wokseli.',
      `średnia na woksel = ${fmtInt(HOL_EVENTS)} / ${fmtInt(HOL_NVOX)} = ${fmtNum(HOL_MEAN, 2)}. Szansa pustego = e^(−${fmtNum(HOL_MEAN, 2)}) = ${fmtFixed(HOL_P0, 4)}. Pustych: ${fmtInt(HOL_NVOX)} × ${fmtFixed(HOL_P0, 4)} = ${fmtNum(HOL_SHOWN, 1)}.`,
    ],
    explanation: `${fmtInt(HOL_NVOX)} × e^(−${fmtNum(HOL_MEAN, 2)}) = ${fmtInt(HOL_NVOX)} × ${fmtFixed(HOL_P0, 4)} = ${fmtNum(HOL_SHOWN, 1)}: mimo że zdarzeń jest więcej niż wokseli, ok. ${fmtInt(Math.round(HOL_ANSWER))} wokseli zostaje pustych. Rachunek dokładny przy ustalonych ${fmtInt(HOL_EVENTS)} zdarzeniach: każde omija dany woksel z szansą ${fmtInt(HOL_NVOX - 1)}/${fmtInt(HOL_NVOX)}, więc pustych ${fmtInt(HOL_NVOX)} × (${fmtInt(HOL_NVOX - 1)}/${fmtInt(HOL_NVOX)}) do potęgi ${fmtInt(HOL_EVENTS)} = ${fmtFixed(round(HOL_EXACT, 1), 1)} — też mieści się w tolerancji. Poisson to wygodne przybliżenie tego rachunku.`,
    samples: { correct: fmtNum(HOL_SHOWN, 1), wrong: '0' },
  },
  {
    kind: 'manipulacja',
    id: '3.6-z3',
    title: 'Dopasuj Poissona do wokseli',
    prompt: `Histogram pokazuje, ile spośród ${fmtInt(NVOX)} wokseli Areny ma 0, 1, 2… zdarzeń. Wszystkich zdarzeń jest ${fmtInt(FIT.events)}.\n\n**Ustaw średnią na woksel tak, żeby obrys Poissona pasował do słupków** — ma się różnić od średniej z danych najwyżej o ${fmtNum(FIT.tol, 1)}. Potem odczytaj wskaźnik rozproszenia: czy to czysty przypadek?`,
    demo: fitDemo,
    hints: [
      'Średnia na woksel nie wymaga zgadywania z wykresu: wystarczy liczba zdarzeń i liczba wokseli.',
      `średnia na woksel = liczba zdarzeń / liczba wokseli = ${fmtInt(FIT.events)} / ${fmtInt(NVOX)}.`,
      `${fmtInt(FIT.events)} / ${fmtInt(NVOX)} = ${fmtFixed(FIT_MEAN, 2)}. Suwak chodzi co ${fmtFixed(FIT.step, 2)} — ustaw ${fmtFixed(FIT_GOOD, 2)}. Wskaźnik rozproszenia ok. 1 mówi, że Poisson pasuje także kształtem.`,
    ],
    explanation: `Rozkład Poissona ma jeden parametr: średnią. Dla wokseli to ${fmtInt(FIT.events)} / ${fmtInt(NVOX)} = ${fmtFixed(FIT_MEAN, 2)}. Gdy obrys pasuje, a wskaźnik rozproszenia jest bliski 1, nie ma śladu ani skupiania (wskaźnik wyraźnie powyżej 1), ani regularności (poniżej 1). Ta sama średnia z intensywności: ${fmtInt(FIT.events)} / ${fmtInt(VOLUME)} m³ × ${fmtInt(VOX_VOLUME)} m³.`,
    check: (state) => fitCheck(state as FitState),
    samples: { correct: { srednia: FIT_GOOD }, wrong: { srednia: FIT.start } },
  },
  {
    kind: 'dobierz-metode',
    id: '3.6-z4',
    title: 'Jaki to układ',
    prompt: '**Do każdego opisu dobierz układ zdarzeń, którego się spodziewasz.**',
    options: [
      { id: 'csr', label: 'czysty przypadek (proces Poissona)' },
      { id: 'skup', label: 'skupiony' },
      { id: 'reg', label: 'regularny' },
      { id: 'niejedn', label: 'niejednorodny (zależny od ruchu)' },
    ],
    scenarios: [
      { id: 'teleport', text: 'Awatary teleportują się w losowe punkty strefy, każdy niezależnie.', correct: 'csr', why: 'Każdy punkt strefy równie możliwy, zdarzenia niezależne — dokładnie przepis czystego przypadku.' },
      { id: 'serie', text: 'Błędy fizyki wybuchają seriami w jednym miejscu: po pierwszym zaraz przychodzą kolejne obok.', correct: 'skup', why: 'Jedno zdarzenie ściąga następne w pobliże — chmurki wokół ośrodków, wskaźnik rozproszenia wyraźnie powyżej 1.' },
      { id: 'sondy', text: `Sondy pomiarowe rozstawione co ${fmtInt(VOX)} m.`, correct: 'reg', why: 'Ktoś pilnuje odstępów — punkty są rozłożone równiej niż przy przypadku, wskaźnik poniżej 1.' },
      { id: 'tlok', text: 'Kolizje są częstsze tam, gdzie jest tłok.', correct: 'niejedn', why: 'Intensywność zmienia się z ruchem: mapa zdarzeń powtarza mapę obecności awatarów. Najpierw dzielimy przez czas obecności.' },
      { id: 'kolejka', text: 'Awatary w kolejce trzymają odstęp ok. 1 m.', correct: 'reg', why: 'Odpychanie: nikt nie staje bliżej niż odstęp — to regularność, nie przypadek.' },
    ],
    hints: [
      'Przy każdym opisie zapytaj: czy zdarzenia coś przyciąga do siebie, coś od siebie odpycha, czy zależą od miejsca?',
      'Przyciąganie (jedno zdarzenie ściąga następne) → skupiony. Odpychanie albo rozstawienie → regularny. Intensywność zmienna z miejscem (ruch, tłok) → niejednorodny. Nic z tego → czysty przypadek.',
      'Teleporty w losowe punkty: czysty przypadek. Serie błędów: skupiony. Sondy co kilka metrów: regularny. Kolizje w tłoku: niejednorodny. Kolejka z odstępem: regularny.',
    ],
    explanation: 'Czysty przypadek to brak przyciągania, brak odpychania i ta sama intensywność wszędzie. Skupiony układ i układ niejednorodny dają podobne mapy z gęstymi miejscami; różni je przyczyna: w skupionym zdarzenia ściągają się nawzajem, w niejednorodnym po prostu idą za ruchem.',
    samples: {
      correct: { teleport: 'csr', serie: 'skup', sondy: 'reg', tlok: 'niejedn', kolejka: 'reg' },
      wrong: { teleport: 'reg', serie: 'skup', sondy: 'reg', tlok: 'skup', kolejka: 'csr' },
    },
  },
  {
    kind: 'znajdz-blad',
    id: '3.6-z5',
    title: 'Wadliwy woksel',
    prompt: '**Wskaż fragmenty wniosku, które są błędne.**',
    context: `Raport z jednego dnia: ${fmtCount(N0, 'przycięcie', 'przycięcia', 'przycięć')} awatarów w Arenie (${fmtInt(VOLUME)} m³), podzielonej na ${wokseli(NVOX)} po ${fmtInt(VOX_VOLUME)} m³. Ruch rozkłada się po Arenie równo.`,
    segments: [
      { id: 'srednia', text: `Średnio wypada mniej niż jedno przycięcie na woksel (${fmtInt(N0)} / ${fmtInt(NVOX)} = ${fmtNum(round(N0 / NVOX, 2), 2)}),`, isError: false, why: 'Rachunek jest dobry: liczba zdarzeń przez liczbę wokseli.' },
      { id: 'cztery', text: `w jednym wokselu są ${fmtInt(K_HOT)},`, isError: false, why: 'To fakt z danych — sama liczba jest w porządku.' },
      { id: 'wadliwe', text: `to ${krotnie(K_HOT / round(N0 / NVOX, 2))} więcej niż średnia, więc to miejsce jest wadliwe,`, isError: true, why: `Najgęstszy z ${fmtInt(NVOX)} wokseli przy czystym przypadku zwykle ma ${fmtInt(K_HOT - 1)} albo ${fmtInt(K_HOT)} zdarzenia. Porównanie maksimum ze średnią zawsze wypada „podejrzanie” — z wielu wokseli wybraliśmy najbardziej skrajny.` },
      { id: 'puste', text: `a ${wokseli(EMPTY_SHOWN)} bez przycięć ${verbFor(EMPTY_SHOWN, 'znaczy', 'znaczą', 'znaczy')}, że tam przycięć nie ma.`, isError: true, why: `Przy jednakowej intensywności rozkład Poissona przewiduje ok. ${fmtInt(EMPTY_SHOWN)} pustych: ${fmtInt(NVOX)} × e^(−${fmtNum(PER_VOX, 2)}) ≈ ${fmtNum(EXP_EMPTY, 1)}. Pusty woksel w jednym dniu to przypadek, nie dowód, że przycięcia są tam niemożliwe.` },
    ],
    correctReasoning: `Zarówno najgęstszy woksel, jak i liczbę pustych trzeba porównać z tym, co daje czysty przypadek: z rozkładu Poissona oczekujemy ok. ${fmtInt(EMPTY_SHOWN)} pustych wokseli, a symulacja wielu dni pokazuje, że woksel z co najmniej ${zdarzeniami(K_HOT)} pojawia się w większości dni. Dopiero wynik, który wychodzi poza symulacje czystego przypadku (lekcja 8.H1), albo poza mapę ruchu (zdarzenia na godzinę obecności, lekcja 12.7), jest powodem do szukania przyczyny.`,
    hints: [
      `Ile wokseli przejrzeliśmy, zanim znaleźliśmy ten z ${fmtInt(K_HOT)}? Czy to ma znaczenie?`,
      'Dla każdego fragmentu zapytaj: co dałby tu sam przypadek? Liczba zdarzeń w wokselu ma rozkład Poissona — policz z niego, ile pustych wokseli i jak gęsty najgęstszy.',
      `średnia na woksel = ${fmtInt(N0)} / ${fmtInt(NVOX)} = ${fmtNum(round(N0 / NVOX, 2), 2)}; oczekiwane puste = ${fmtInt(NVOX)} × e^(−${fmtNum(PER_VOX, 2)}) ≈ ${fmtNum(EXP_EMPTY, 1)}, czyli prawie dokładnie tyle, ile w raporcie (${fmtInt(EMPTY_SHOWN)}). Najgęstszy z ${fmtInt(NVOX)} wokseli przy czystym przypadku ma zwykle ${fmtInt(K_HOT - 1)}–${fmtInt(K_HOT)}. Błędne są więc oba wnioski: o wadliwym miejscu i o miejscach bez przycięć.`,
    ],
    explanation: `Oba wnioski biorą wygląd czystego przypadku za przyczynę. ${fmtInt(K_HOT)} zdarzenia w najgęstszym wokselu i ok. ${fmtInt(EMPTY_SHOWN)} pustych to dokładnie to, co daje przypadek przy ${fmtCountCase(N0, 'zdarzeniu', 'zdarzeniach')} w ${fmtCountCase(NVOX, 'wokselu', 'wokselach')}.`,
    samples: { correct: ['wadliwe', 'puste'], wrong: ['cztery'] },
  },
];

