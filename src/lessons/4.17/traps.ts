/**
 * Pułapki 4.17: rzut chmury a generator, losowy promień w kuli, normalizacja sześcianu.
 * Dane z tych samych strumieni co kroki (wysokość równomiernie — krok 4, losowe kąty — krok 3,
 * R × u — krok 2, normalizacja sześcianu — krok 5); poprawne odpowiedniki z osobnego strumienia.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, SceneSpec, Trap, Vec3 } from '../../engine/types';
import {
  CORNER, CORNER_UNIFORM, DIAG, HALF, N, R, SMALL_FRAC, SMALL_NAIVE, STREAM, VERTICAL, ballCloud, countNearCorners, countWithin,
  heightHist, sphereCloud,
} from './model';
import { ORIGIN, ballFrame, cornerCaps, countText, cubeActor, dotsActor, histActors, orthoCam, sphereCam, sphereCounter, sphereGrid } from './scene';

const cache = new Map<string, Vec3[]>();
const cached = (key: string, make: () => Vec3[]): Vec3[] => {
  let v = cache.get(key);
  if (!v) cache.set(key, (v = make()));
  return v;
};

// ───────────────────────────── 1. rzut ─────────────────────────────

interface ProjState { pts: Vec3[]; hist: boolean; angles: boolean }
const projDemo: Demo<ProjState> = {
  params: [
    { id: 'hist', label: 'Histogram wysokości (zamiast rzutu z góry)', kind: 'toggle', default: false },
    { id: 'katy', label: 'Generator z losowymi kątami', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const angles = Boolean(env.params.katy);
    const pts = cached(`${env.seed}|${angles}`, () => sphereCloud(angles ? 'katy' : 'wysokosc', N, env.rng(angles ? STREAM.angles : STREAM.sphere)));
    return { pts, hist: Boolean(env.params.hist), angles };
  },
  view: (s): SceneSpec => {
    const name = s.angles ? 'losowe kąty' : 'wysokość równomiernie';
    if (!s.hist) {
      return {
        camera: orthoCam(0, 89, ORIGIN, 2.6, 2.6),
        actors: [sphereGrid('siatka', ORIGIN, 1, 0.35), dotsActor('punkty', s.pts, 0.028)],
        caption: `Rzut z góry, przepis: ${name}. Przy brzegu tarczy sfera jest widziana z boku, więc punkty gęstnieją.`,
      };
    }
    const h = heightHist(s.pts, VERTICAL), over = h.some((c) => c > 1.5 * (s.pts.length / h.length));
    return {
      camera: sphereCam(0, 0),
      actors: [sphereGrid('siatka', ORIGIN, 1, 0.35), dotsActor('punkty', s.pts, 0.028), ...histActors('hist', h, 0, 0, 'wysokość punktów: koszyki od −1 do 1')],
      caption: over
        ? `Widok z boku i histogram wysokości, przepis: ${name}. Pomarańczowe słupki mają ponad 1,5 raza więcej punktów niż przy równych szansach.`
        : `Widok z boku i histogram wysokości, przepis: ${name}. Słupki są równe: żaden nie przekracza 1,5 raza oczekiwanej.`,
    };
  },
};

// ───────────────────────────── 2. losowy promień ─────────────────────────────

interface BallsState { naive: Vec3[]; ok: Vec3[]; az: number }
const LEFT: Vec3 = [-7.5, 0, 0];
const RIGHT: Vec3 = [7.5, 0, 0];
const ballsDemo: Demo<BallsState> = {
  params: [{ id: 'az', label: 'Azymut kamery', kind: 'slider', default: 0, min: 0, max: 360, step: 5, format: (v) => `${fmtInt(v)}°` }],
  init: (env) => ({
    naive: cached(`${env.seed}|naive`, () => ballCloud('promien', N, env.rng(STREAM.naive))),
    ok: cached(`${env.seed}|cbrt`, () => ballCloud('pierwiastek', N, env.rng(STREAM.trap))),
    az: Number(env.params.az),
  }),
  view: (s): SceneSpec => {
    const small = (pts: Vec3[]): string => countText(`do ${fmtNum(HALF)} m`, countWithin(pts, HALF), N);
    const a = (s.az * Math.PI) / 180;
    const shift = (pts: Vec3[], c: Vec3): Vec3[] => pts.map((p) => [c[0] + p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)]);
    return {
      camera: orthoCam(0, 15, ORIGIN, 15, 31),
      actors: [
        ...ballFrame('lewa', LEFT, small(s.naive), `promień = ${fmtInt(R)} m × u`), dotsActor('punkty-lewa', shift(s.naive, LEFT), 0.16),
        ...ballFrame('prawa', RIGHT, small(s.ok), `promień = ${fmtInt(R)} m × ∛u`), dotsActor('punkty-prawa', shift(s.ok, RIGHT), 0.16),
      ],
      caption: `Z rachunku: lewa ${fmtPct(SMALL_NAIVE, 1)}, prawa ${fmtPct(SMALL_FRAC, 1)}. Suwak obraca obie chmury wokół pionu.`,
    };
  },
};

// ───────────────────────────── 3. normalizacja sześcianu ─────────────────────────────

interface CubeState { pts: Vec3[]; reject: boolean }
const cubeDemo: Demo<CubeState> = {
  params: [{ id: 'odrzuc', label: 'Najpierw odrzuć punkty spoza kuli', kind: 'toggle', default: false }],
  init: (env) => {
    const reject = Boolean(env.params.odrzuc);
    return { reject, pts: cached(`${env.seed}|cube|${reject}`, () => sphereCloud(reject ? 'odrzucanie' : 'szescian', N, env.rng(reject ? STREAM.trap : STREAM.cube))) };
  },
  view: (s): SceneSpec => ({
    camera: sphereCam(DIAG.az, DIAG.el),
    actors: [
      sphereGrid('siatka', ORIGIN, 1, 0.35), cubeActor('szescian', 1 / Math.sqrt(3), ORIGIN, 0.5, 'muted'), dotsActor('punkty', s.pts, 0.028), cornerCaps('czapy'),
      sphereCounter('licznik', countText('przy narożnikach', countNearCorners(s.pts, CORNER), N), DIAG.az, DIAG.el),
      ...histActors('hist', heightHist(s.pts, VERTICAL), DIAG.az, DIAG.el, 'wysokość punktów: koszyki od −1 do 1'),
    ],
    caption: `Widok wzdłuż przekątnej sześcianu. Przy równych kierunkach w 8 czapach leżałoby ok. ${fmtPct(CORNER_UNIFORM, 1)} punktów.`,
  }),
};

export const traps: Trap[] = [
  {
    id: 'rzut',
    title: 'Nierówny rzut to jeszcze nie zły generator',
    claim: '„Patrzę z góry na kierunki: przy brzegu tarczy punktów jest gęsto, w środku rzadko — generator jest zepsuty.”',
    body: 'Rzut równomiernej sfery na płaszczyznę sam gęstnieje przy brzegu: tam sfera jest widziana z boku i na tę samą szerokość obrazu przypada większy kawałek jej powierzchni. Generatora nie ocenia się po jednym rzucie, tylko po obrocie bryły i po histogramie wysokości. Dla poprawnego przepisu histogram jest płaski, dla losowych kątów ma wysokie słupki na obu końcach. Ten sam błąd oka dotyczy rzutów chmur z lekcji 4.5.',
    watch: 'Przy wyłączonych przełącznikach zobacz gęsty pierścień przy brzegu. Włącz histogram: słupki są równe. Włącz losowe kąty: skrajne słupki robią się pomarańczowe.',
    demo: projDemo,
    fix: { lessonId: '4.19', text: 'Jak się bada generator' },
  },
  {
    id: 'promien',
    title: 'Losowy promień to nie losowy punkt',
    claim: `„Teleport: odległość 0–${fmtInt(R)} m równomiernie, kierunek losowy — chyba uczciwie.”`,
    body: `Kula o połowie promienia ma tylko jedną ósmą objętości (${fmtPct(SMALL_FRAC, 1)}), a przepis „odległość = ${fmtInt(R)} m × u” wkłada tam połowę punktów (${fmtPct(SMALL_NAIVE, 1)}), bo połowa wartości u leży poniżej 0,5. Żeby szansa „bliżej niż r” wynosiła (r / ${fmtInt(R)} m)³, promień trzeba brać jako ${fmtInt(R)} m × ∛u — to odwracanie dystrybuanty. Zasada z lekcji 2.12: szansa = objętość.`,
    watch: 'Porównaj liczniki nad kulami i obracaj suwakiem: w lewej kuli rdzeń jest gęsty z każdej strony.',
    demo: ballsDemo,
    fix: { lessonId: '4.16', text: 'Z jednostajnego na dowolny rozkład' },
  },
  {
    id: 'szescian',
    title: 'Wektor z sześcianu podzielony przez długość',
    claim: '„Biorę trzy liczby z [−1, 1], dzielę przez długość — gotowe, tak robi każdy.”',
    body: `Punkty z narożników sześcianu leżą poza kulą, a po podzieleniu przez długość trafiają w kierunki narożnikowe. Dlatego w promieniu ${fmtInt(CORNER)}° od 8 narożników ląduje więcej punktów niż ${fmtPct(CORNER_UNIFORM, 1)}, które wypadłyby przy równych kierunkach. Naprawa jest prosta: najpierw odrzuć punkty spoza kuli o promieniu 1, potem dziel przez długość.`,
    watch: 'Przy wyłączonym przełączniku zobacz skupiska w czapach wewnątrz obręczy. Włącz odrzucanie: skupiska znikają, licznik spada.',
    demo: cubeDemo,
    fix: { lessonId: '5.24', text: 'Monte Carlo' },
  },
];
