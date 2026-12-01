/**
 * LEKCJA 2.4 „Zawężanie świata” — prawdopodobieństwo warunkowe i niezależność (rozdz. 4.2 planu).
 *
 * Układ plików lekcji:
 *   model.ts   — świat lekcji (tabela sesji ze src/world), zliczenia, stałe zadań,
 *   scene.ts   — budowa obrazu: klocki-sesje na podłodze, kwadrat jednostkowy, kamery,
 *   lesson.ts  — stan, dziewięć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan to faza + surowa tabela sesji (która sesja ma jaki sprzęt, awarię, etap lejka). Każda liczba
 * w tekstach, wzorach i podpisach jest liczona z tej tabeli. Świat jest losowany w trybie dokładnym:
 * liczby (100 słabych, 27 + 63 awarii, lejek 600 / 300 / 120) zgadzają się z rachunkiem na papierze,
 * a ziarno decyduje tylko o tym, KTÓRE sesje mają daną cechę.
 */
import { fmtInt, fmtNum, parseNumber } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LiveFormula, PlaneSpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { HW_WEAK } from '../../world';
import { BASE, countsOf, drawWorld, ratio, type Counts, type World } from './model';
import {
  CAM_3D,
  CAM_TOP,
  FRONT,
  SQ,
  boundaryActor,
  floorActor,
  floorRect,
  funnelSlots,
  hardwareSlots,
  krotnie,
  lerpCamera,
  mixBlocks,
  p3,
  pct,
  phase,
  sesji,
  sessionBlocks,
  squareAxes,
  squareLabels,
  xAt,
  zAt,
  type Paint,
  type Slot,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | 'swiat' | 'i' | 'lub' | 'nie' | 'warunek' | 'odwrotnie' | 'odpowiedz' | 'niezaleznosc' | 'lejek';

export interface State {
  phase: Phase;
  /** Tabela 1000 sesji: sprzęt, awaria, etapy lejka (wylosowana raz, w setup). */
  world: World;
}

/** Id predykcji kroku 6 — pod tym kluczem w env.answers leży odpowiedź użytkownika. */
export const PREDICT_REVERSE = '2.4-p-odwrotnie';

function setup(env: Env): State {
  return { phase: 'pytanie', world: drawWorld(env) };
}

const isWeak = (w: World, i: number): boolean => w.hardware[i] === HW_WEAK;

// ───────────────────────────── obraz: widok przestrzenny ─────────────────────────────

interface WorldLabel {
  text: string;
  tags: string[];
}

/** Podpis „ile sesji liczy się teraz jako wszystkie” — to jest mianownik. */
function worldLabel(l: WorldLabel): LabelItem {
  return { key: 'swiat', pos: [SQ.x0, 0.02, SQ.z0 - 0.45], text: l.text, style: 'title', anchor: 'left', tags: l.tags };
}

const WHOLE = (c: Counts): WorldLabel => ({ text: `cały świat: ${sesji(c.n)}`, tags: ['wszystkie'] });
const NARROW_WEAK = (c: Counts): WorldLabel => ({ text: `świat zawężony do słabego sprzętu: ${sesji(c.weak)}`, tags: ['slaby'] });
const NARROW_CRASH = (c: Counts): WorldLabel => ({ text: `świat zawężony do sesji z awarią: ${sesji(c.crash)}`, tags: ['awaria'] });

/** Tytuły pasów i liczby awarii przed kwadratem (widok przestrzenny). */
function groupLabels3d(c: Counts, withCrashes: boolean): LabelItem[] {
  const u = c.weak / c.n;
  const xWeak = xAt(u / 2);
  const xStrong = xAt(u + (1 - u) / 2);
  const out: LabelItem[] = [
    { key: 'tytul-slaby', pos: [xWeak, 0.02, FRONT + 0.55], text: `słaby sprzęt: ${sesji(c.weak)}`, style: 'title', anchor: 'top', tags: ['slaby'] },
    { key: 'tytul-mocny', pos: [xStrong, 0.02, FRONT + 0.55], text: `mocny sprzęt: ${sesji(c.strong)}`, style: 'title', anchor: 'top', tags: ['mocny'] },
  ];
  if (withCrashes) {
    out.push(
      { key: 'awarie-slaby', pos: [xWeak, 0.02, FRONT + 1.75], text: `z awarią: ${fmtInt(c.crashWeak)}`, style: 'value', color: 'orange', anchor: 'top', tags: ['awaria-slaby'] },
      { key: 'awarie-mocny', pos: [xStrong, 0.02, FRONT + 1.75], text: `z awarią: ${fmtInt(c.crashStrong)}`, style: 'value', color: 'orange', anchor: 'top', tags: ['awaria-mocny'] },
    );
  }
  return out;
}

/** Fioletowy prostokąt na podłodze pod częścią wspólną: awaria i słaby sprzęt. */
function intersectionPlane(c: Counts, opacity = 0.28): PlaneSpec {
  return floorRect('czesc-wspolna', 0, c.weak / c.n, 0, ratio(c.crashWeak, c.weak), 'accent', opacity, ['awaria-slaby'], true);
}

interface Scene3d {
  paint: Paint;
  slots: Slot[];
  sink?: (i: number) => number;
  glow?: (i: number) => boolean;
  world: WorldLabel;
  crashes: boolean;
  planes?: PlaneSpec[];
  emphasize?: string[];
  caption: string;
  /** Gotowe klocki (klatki animacji mieszają układy same) — wtedy `paint`, `slots`, `sink` i `glow` nie są używane. */
  blocks?: BlockItem[];
}

function scene3d(s: State, o: Scene3d): SceneSpec {
  const c = countsOf(s.world);
  const actors: ActorSpec[] = [floorActor(), ...(o.planes ?? []), boundaryActor(c.weak / c.n)];
  actors.push(
    { kind: 'blocks', id: 'sesje', shape: 'box', items: o.blocks ?? sessionBlocks(s.world, o.slots, { paint: o.paint, flat: 0, sink: o.sink, glow: o.glow }) },
    { kind: 'labels', id: 'podpisy', items: [worldLabel(o.world), ...groupLabels3d(c, o.crashes)] },
  );
  return { camera: CAM_3D, actors, caption: o.caption, ...(o.emphasize ? { emphasize: o.emphasize } : {}) };
}

// ───────────────────────────── obraz: widok z góry (kwadrat jednostkowy) ─────────────────────────────

/** Pomarańczowe prostokąty awarii w obu pasach — ich pola to szanse „awaria i ta grupa”. */
function crashPlanes(c: Counts, opacity: number): PlaneSpec[] {
  const u = c.weak / c.n;
  return [
    floorRect('pole-slaby', 0, u, 0, ratio(c.crashWeak, c.weak), 'orange', 0.42 * opacity, ['awaria-slaby'], true),
    floorRect('pole-mocny', u, 1, 0, ratio(c.crashStrong, c.strong), 'orange', 0.42 * opacity, ['awaria-mocny'], true),
  ];
}

const topLabels = squareLabels;

interface TopOptions {
  /** Krycie prostokątów awarii (animacja pojawiania się). */
  planes?: number;
  axes?: boolean;
  extra?: ActorSpec[];
  extraLabels?: LabelItem[];
  caption: string;
}

function sceneTop(s: State, o: TopOptions): SceneSpec {
  const c = countsOf(s.world);
  const actors: ActorSpec[] = [floorActor(), ...crashPlanes(c, o.planes ?? 1), boundaryActor(c.weak / c.n)];
  if (o.axes !== false) actors.push(...squareAxes(c.weak / c.n));
  actors.push(
    { kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(s.world, SORTED(s), { paint: 'crash', flat: 1 }) },
    ...(o.extra ?? []),
    { kind: 'labels', id: 'podpisy', items: [...topLabels(c), ...(o.extraLabels ?? [])] },
  );
  return { camera: CAM_TOP, actors, caption: o.caption };
}

/** Krok 8: poziom awarii, jaki byłby w obu pasach, gdyby sprzęt nie miał znaczenia. */
function independenceExtras(c: Counts): { actors: ActorSpec[]; labels: LabelItem[] } {
  const level = c.crash / c.n;
  const u = c.weak / c.n;
  return {
    actors: [
      floorRect('gdyby-niezalezne', 0, u, 0, level, 'accent', 0.2, ['gdyby-niezalezne'], true),
      {
        kind: 'lines',
        id: 'poziom',
        series: [
          {
            key: 'poziom',
            points: [
              [xAt(0), 0.06, zAt(level)],
              [xAt(1), 0.06, zAt(level)],
            ],
            color: 'accent',
            width: 2.5,
            dashed: true,
            tags: ['gdyby-niezalezne'],
          },
        ],
      },
    ],
    labels: [
      {
        key: 'poziom',
        pos: [xAt(u + (1 - u) / 2), 0.06, zAt(level) - 0.08],
        text: `poziom ${p3(level)}: gdyby sprzęt nie miał znaczenia`,
        style: 'muted',
        color: 'accent',
        anchor: 'bottom',
        tags: ['gdyby-niezalezne'],
      },
    ],
  };
}

// ───────────────────────────── obraz: lejek ─────────────────────────────

function funnelPlanes(c: Counts, depth: number): PlaneSpec[] {
  const g = c.gallery / c.n;
  const out: PlaneSpec[] = [floorRect('lejek-galeria', 0, g, 0, 1, 'blueSoft', 0.3, ['galeria'], true)];
  if (depth >= 2) out.push(floorRect('lejek-warsztat', 0, g, 0, ratio(c.workshop, c.gallery), 'blue', 0.22, ['warsztat'], true));
  if (depth >= 3) out.push(floorRect('lejek-zadanie', 0, g * ratio(c.task, c.workshop), 0, ratio(c.workshop, c.gallery), 'orange', 0.32, ['zadanie'], true));
  return out;
}

function funnelLabels(c: Counts, depth: number): LabelItem[] {
  const g = c.gallery / c.n;
  const wk = ratio(c.workshop, c.gallery);
  const tk = g * ratio(c.task, c.workshop);
  const at = (u: number, v: number): [number, number, number] => [xAt(u), 0.06, zAt(v)];
  const out: LabelItem[] = [{ key: 'poza', pos: at(g + (1 - g) / 2, 0.5), text: `poza Galerią: ${fmtInt(c.n - c.gallery)}`, style: 'title', tags: ['poza-galeria'] }];
  if (depth === 1) {
    out.push({ key: 'galeria', pos: at(g / 2, 0.5), text: `Galeria: ${fmtInt(c.gallery)}`, style: 'title', tags: ['galeria'] });
    return out;
  }
  out.push({ key: 'galeria', pos: at(g / 2, wk + (1 - wk) / 2), text: `tylko Galeria: ${fmtInt(c.gallery - c.workshop)}`, style: 'title', tags: ['tylko-galeria'] });
  if (depth === 2) {
    out.push({ key: 'warsztat', pos: at(g / 2, wk / 2), text: `Warsztat: ${fmtInt(c.workshop)}`, style: 'title', tags: ['warsztat'] });
    return out;
  }
  // dwa podpisy w prostokącie Warsztatu stoją na różnych wysokościach — dłuższy nie wejdzie na krótszy;
  // „bez zadania”, nie „Warsztat bez zadania”: dłuższy napis wychodził poza swój prostokąt (Warsztat nazywa podpis sceny)
  out.push(
    { key: 'warsztat', pos: at(tk + (g - tk) / 2, wk * 0.3), text: `bez zadania: ${fmtInt(c.workshop - c.task)}`, style: 'title', tags: ['warsztat-bez-zadania'] },
    { key: 'zadanie', pos: at(tk / 2, wk * 0.7), text: `zadanie: ${fmtInt(c.task)}`, style: 'value', color: 'orange', tags: ['zadanie'] },
  );
  return out;
}

function sceneFunnel(s: State, depth: 1 | 2 | 3, caption: string, blocks?: BlockItem[]): SceneSpec {
  const c = countsOf(s.world);
  return {
    camera: CAM_TOP,
    actors: [
      floorActor(),
      ...funnelPlanes(c, depth),
      { kind: 'blocks', id: 'sesje', shape: 'box', items: blocks ?? sessionBlocks(s.world, FUNNEL(s.world, depth), { paint: 'funnel', flat: 1 }) },
      { kind: 'labels', id: 'podpisy', items: funnelLabels(c, depth) },
    ],
    caption,
  };
}

// ───────────────────────────── obraz dla dowolnego stanu ─────────────────────────────

/**
 * Układy klocków zależą tylko od tabeli sesji, a ta jest wspólna dla wszystkich stanów przebiegu
 * (kroki kopiują stan z tą samą tablicą). Liczymy je raz na tabelę — klatki animacji wołają je
 * kilkadziesiąt razy na sekundę. Tablic miejsc nikt nie zmienia, więc wolno je współdzielić.
 */
const SLOT_CACHE = new WeakMap<World, Map<string, Slot[]>>();
function cachedSlots(w: World, key: string, make: () => Slot[]): Slot[] {
  let m = SLOT_CACHE.get(w);
  if (!m) SLOT_CACHE.set(w, (m = new Map()));
  let slots = m.get(key);
  if (!slots) m.set(key, (slots = make()));
  return slots;
}
const SORTED = (s: State): Slot[] => cachedSlots(s.world, 'sprzet-sort', () => hardwareSlots(s.world, true));
const UNSORTED = (s: State): Slot[] => cachedSlots(s.world, 'sprzet', () => hardwareSlots(s.world, false));
const FUNNEL = (w: World, depth: 1 | 2 | 3): Slot[] => cachedSlots(w, `lejek-${depth}`, () => funnelSlots(w, depth));

/** Krok „lub” (i jego animacja): `lit` — czy lampki nad częścią wspólną świecą. */
function unionScene(s: State, lit: boolean, caption: string): SceneSpec {
  const c = countsOf(s.world);
  return scene3d(s, {
    paint: 'crash',
    slots: SORTED(s),
    glow: lit ? (i) => isWeak(s.world, i) && s.world.crash[i] === 1 : undefined,
    world: WHOLE(c),
    crashes: true,
    planes: [intersectionPlane(c)],
    emphasize: ['awaria-lub-slaby'],
    caption,
  });
}

function view(s: State): SceneSpec {
  const c = countsOf(s.world);
  switch (s.phase) {
    case 'pytanie':
      return scene3d(s, {
        paint: 'neutral',
        slots: UNSORTED(s),
        world: WHOLE(c),
        crashes: false,
        caption: `${fmtInt(c.n)} sesji z jednego dnia, każda to jeden klocek. Wąski pas z lewej: sesje na słabym sprzęcie, szeroki z prawej: na mocnym. Jeszcze nie widać, które miały awarię.`,
      });
    case 'swiat':
      return scene3d(s, {
        paint: 'crash',
        slots: SORTED(s),
        world: WHOLE(c),
        crashes: true,
        caption: 'Pomarańczowe, wyższe klocki: sesje z awarią, ustawione z przodu swojego pasa. Niebieskie: sesje bez awarii.',
      });
    case 'i':
      return scene3d(s, {
        paint: 'crash',
        slots: SORTED(s),
        world: WHOLE(c),
        crashes: true,
        planes: [intersectionPlane(c)],
        emphasize: ['awaria-slaby'],
        caption: 'Wyróżnione: sesje, które spełniają oba warunki naraz — awaria i słaby sprzęt. Fioletowy prostokąt na podłodze to ich miejsce.',
      });
    case 'lub':
      return unionScene(s, true, 'Wyróżnione: sesje z awarią albo na słabym sprzęcie. Lampki świecą nad częścią wspólną — to ją łatwo policzyć dwa razy.');
    case 'nie':
      return scene3d(s, {
        paint: 'crash',
        slots: SORTED(s),
        world: WHOLE(c),
        crashes: true,
        emphasize: ['bez-awarii'],
        caption: 'Wyróżnione: sesje bez awarii — wszystkie niebieskie klocki w obu pasach.',
      });
    case 'warunek':
      return scene3d(s, {
        paint: 'crash',
        slots: SORTED(s),
        sink: (i) => (isWeak(s.world, i) ? 0 : 1),
        world: NARROW_WEAK(c),
        crashes: true,
        caption: 'Mocny sprzęt zapadł się pod podłogę. Na podłodze został tylko świat słabego sprzętu.',
      });
    case 'odwrotnie':
      return scene3d(s, {
        paint: 'crash',
        slots: SORTED(s),
        sink: (i) => (s.world.crash[i] ? 0 : 1),
        world: NARROW_CRASH(c),
        crashes: true,
        caption: 'Pod podłogą są teraz wszystkie sesje bez awarii. Na podłodze został świat sesji z awarią, z obu pasów.',
      });
    case 'odpowiedz':
      return sceneTop(s, {
        caption: 'Kwadrat jednostkowy z góry. Szerokość pasa: udział grupy sprzętu. Wysokość pomarańczowej części pasa: szansa awarii w grupie. Liczba przy pomarańczowym prostokącie: jego pole, czyli szansa „awaria i ta grupa”.',
      });
    case 'niezaleznosc': {
      const ex = independenceExtras(c);
      return sceneTop(s, {
        extra: ex.actors,
        extraLabels: ex.labels,
        caption: 'Przerywana linia: poziom awarii w całym świecie. Fioletowa ramka w lewym pasie: tyle awarii na słabym sprzęcie byłoby, gdyby sprzęt nie miał znaczenia.',
      });
    }
    case 'lejek':
      return sceneFunnel(
        s,
        3,
        'Lejek z góry: pas z lewej to sesje, które weszły do Galerii; jego przednia część — te, które dotarły do Warsztatu; w niej pomarańczowy prostokąt — sesje, które ukończyły zadanie, niebieski — te, które go nie ukończyły.',
      );
  }
}

// ───────────────────────────── animacje kroków ─────────────────────────────

/** Ułamek 0…1 mówiący, jak wcześnie klocek zaczyna się zapadać: kolumny z prawej najpierw. */
function waveOrder(slots: Slot[], i: number): number {
  return (SQ.cols - 1 - slots[i][0]) / (SQ.cols - 1);
}

/** Zapadanie fali: klocek z opóźnieniem `order` (0…1) zapada się w czasie `t` (0…1). */
function waveSink(order: number, t: number): number {
  return phase(t, order * 0.6, order * 0.6 + 0.4);
}

/** Ile sesji jest jeszcze nad podłogą (do licznika „świat się zawęża”). */
function aboveFloor(n: number, sink: (i: number) => number): number {
  let k = 0;
  for (let i = 0; i < n; i++) if (sink(i) < 0.5) k++;
  return k;
}

/** Krok 1: klocki dostają kolor, sesje z awarią rosną, potem w każdym pasie przesuwają się na przód. */
function worldFrame(prev: State, next: State, t: number): SceneSpec {
  const w = next.world;
  const c = countsOf(w);
  const unsorted = UNSORTED(next);
  const colored = sessionBlocks(w, unsorted, { paint: 'crash', flat: 0 });
  const p1 = phase(t, 0, 0.3);
  const p2 = phase(t, 0.38, 1);
  // liczymy tylko te dwa układy, między którymi klatka akurat miesza
  const blocks =
    p2 > 0
      ? mixBlocks(colored, sessionBlocks(w, SORTED(next), { paint: 'crash', flat: 0 }), p2)
      : mixBlocks(sessionBlocks(w, unsorted, { paint: 'neutral', flat: 0 }), colored, p1);
  return scene3d(prev, {
    paint: 'neutral',
    slots: unsorted,
    blocks,
    world: WHOLE(c),
    crashes: false,
    caption: p2 > 0 ? 'Sesje z awarią przesuwają się na przód swojego pasa — łatwiej je policzyć.' : 'Sesje z awarią robią się pomarańczowe i wyższe.',
  });
}

/** Krok 3: lampki nad częścią wspólną mrugają, zanim zaświecą na stałe. */
function unionFrame(next: State, t: number): SceneSpec {
  return unionScene(next, Math.floor(t * 7) % 2 === 0, 'Część wspólna mruga: te sesje należą do obu grup naraz.');
}

/** Kroki 5 i 6: wspólny obraz zapadania się — `sink` mówi, jak głęboko jest każdy klocek. */
function sinkFrame(s: State, sink: (i: number) => number, label: string, caption: string): SceneSpec {
  const c = countsOf(s.world);
  return scene3d(s, {
    paint: 'crash',
    slots: SORTED(s),
    sink,
    world: { text: `${label}: ${sesji(aboveFloor(c.n, sink))}`, tags: ['wszystkie'] },
    crashes: true,
    caption,
  });
}

/** Krok 5: mocny sprzęt zapada się falą od prawej. Licznik pokazuje, ile sesji zostało w świecie. */
function narrowWeakFrame(_prev: State, next: State, t: number): SceneSpec {
  const slots = SORTED(next);
  const w = next.world;
  const sink = (i: number): number => (isWeak(w, i) ? 0 : waveSink(waveOrder(slots, i), t));
  return sinkFrame(next, sink, 'świat się zawęża', 'Klocki mocnego sprzętu zapadają się pod podłogę. Zostaje tylko to, co spełnia warunek.');
}

/** Krok 6: mocny sprzęt wraca na podłogę, potem zapadają się wszystkie sesje bez awarii. */
function narrowCrashFrame(_prev: State, next: State, t: number): SceneSpec {
  const slots = SORTED(next);
  const w = next.world;
  const up = phase(t, 0, 0.35);
  const sink = (i: number): number => {
    if (w.crash[i]) return isWeak(w, i) ? 0 : 1 - up;
    if (!isWeak(w, i) && up < 1) return 1 - up;
    return t < 0.4 ? 0 : waveSink(waveOrder(slots, i), (t - 0.4) / 0.6);
  };
  return sinkFrame(
    next,
    sink,
    t < 0.4 ? 'świat wraca do całości' : 'świat się zawęża',
    t < 0.4 ? 'Mocny sprzęt wraca na podłogę: najpierw cały świat.' : 'Teraz pod podłogę idą sesje bez awarii — z obu pasów.',
  );
}

/** Krok 7: sesje bez awarii wracają, kamera wznosi się nad podłogę, klocki spłaszczają się w kwadrat. */
function answerFrame(_prev: State, next: State, t: number): SceneSpec {
  const w = next.world;
  const c = countsOf(w);
  const up = phase(t, 0, 0.28);
  if (t < 0.3) {
    return scene3d(next, {
      paint: 'crash',
      slots: SORTED(next),
      sink: (i) => (w.crash[i] ? 0 : 1 - up),
      world: WHOLE(c),
      crashes: true,
      caption: 'Wszystkie sesje wracają na podłogę.',
    });
  }
  const p = phase(t, 0.3, 1);
  const actors: ActorSpec[] = [floorActor(), ...crashPlanes(c, p), boundaryActor(c.weak / c.n)];
  actors.push({ kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(w, SORTED(next), { paint: 'crash', flat: p }) });
  actors.push({ kind: 'labels', id: 'podpisy', items: p < 0.6 ? [worldLabel(WHOLE(c)), ...groupLabels3d(c, true)] : topLabels(c) });
  return { camera: lerpCamera(CAM_3D, CAM_TOP, p), actors, caption: 'Kamera wznosi się nad podłogę. Z góry pasy sprzętu stają się kwadratem jednostkowym.' };
}

/** Krok 9: klocki układają się w lejek w trzech ruchach — Galeria, Warsztat, zadanie. */
function funnelFrame(_prev: State, next: State, t: number): SceneSpec {
  const w = next.world;
  const at = (d: 1 | 2 | 3): BlockItem[] => sessionBlocks(w, FUNNEL(w, d), { paint: 'funnel', flat: 1 });
  const p1 = phase(t, 0, 0.3);
  const p2 = phase(t, 0.36, 0.64);
  const p3 = phase(t, 0.7, 1);
  if (p2 <= 0) {
    const start = sessionBlocks(w, SORTED(next), { paint: 'crash', flat: 1 });
    return sceneFunnel(next, 1, 'Pierwszy ruch: sesje, które weszły do Galerii, idą na lewo.', mixBlocks(start, at(1), p1));
  }
  if (p3 <= 0) return sceneFunnel(next, 2, 'Drugi ruch: w pasie Galerii te, które dotarły do Warsztatu, idą na przód.', mixBlocks(at(1), at(2), p2));
  return sceneFunnel(next, 3, 'Trzeci ruch: w prostokącie Warsztatu te, które ukończyły zadanie, idą na lewo.', mixBlocks(at(2), at(3), p3));
}

// ───────────────────────────── wzory ─────────────────────────────

type Term = { label: string; value: number; text: string; tag?: string };
const count = (label: string, value: number, tag?: string): Term => ({ label, value, text: fmtInt(value), ...(tag ? { tag } : {}) });
const share = (label: string, value: number, tag?: string): Term => ({ label, value, text: p3(value), ...(tag ? { tag } : {}) });
/** Liczba dokładnie taka, jaką pokazuje ekran (do rachunków na pokazanych liczbach). */
const shown = (x: number): number => parseNumber(p3(x)) ?? NaN;

/** wynik = licznik / mianownik — oba to liczby sesji. */
function countFormula(result: string, resultTag: string | undefined, num: Term, den: Term, note?: string): LiveFormula {
  const v = num.value / den.value;
  return { result: share(result, v, resultTag), expr: [num, '/', den], ...(note ? { note } : {}) };
}

// ───────────────────────────── predykcja kroku 6 ─────────────────────────────

const predictReverse: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_REVERSE,
  title: 'Warunek w drugą stronę',
  prompt: `Przed chwilą zawęziliśmy świat do słabego sprzętu: awarię miało ${fmtInt(BASE.crashWeak)} z ${fmtInt(BASE.weak)} sesji, więc szansa awarii pod warunkiem słabego sprzętu = ${p3(BASE.crashWeak / BASE.weak)}.\n\nTeraz odwracamy pytanie: **jaka jest szansa słabego sprzętu pod warunkiem awarii?** Czy wyjdzie ta sama liczba?`,
  input: {
    type: 'choice',
    options: [
      { id: 'taka-sama', text: `Taka sama: ${p3(BASE.crashWeak / BASE.weak)}` },
      { id: 'wieksza', text: `Większa niż ${p3(BASE.crashWeak / BASE.weak)}` },
      { id: 'mniejsza', text: `Mniejsza niż ${p3(BASE.crashWeak / BASE.weak)}` },
    ],
  },
  hints: [
    'Zawężenie zmienia świat. Do jakiej grupy sesji zawęzisz teraz: do słabego sprzętu czy do sesji z awarią? Ile ich jest?',
    `Licznik się nie zmienia: oba warunki spełnia tych samych ${fmtInt(BASE.crashWeak)} sesji. Zmienia się mianownik: zamiast ${fmtInt(BASE.weak)} sesji na słabym sprzęcie — wszystkie sesje z awarią, a tych jest ${fmtInt(BASE.crash)}.`,
    `${fmtInt(BASE.crashWeak)} / ${fmtInt(BASE.crash)} = ${p3(BASE.crashWeak / BASE.crash)}, a ${fmtInt(BASE.crashWeak)} / ${fmtInt(BASE.weak)} = ${p3(BASE.crashWeak / BASE.weak)}. Ten sam licznik podzielony przez ${BASE.crash < BASE.weak ? 'mniejszy' : 'większy'} mianownik daje ${BASE.crash < BASE.weak ? 'większy' : 'mniejszy'} wynik.`,
  ],
  explanation: 'Szansa awarii pod warunkiem słabego sprzętu i szansa słabego sprzętu pod warunkiem awarii mają ten sam licznik (sesje spełniające oba warunki), ale różne mianowniki: raz dzielimy przez sesje na słabym sprzęcie, raz przez sesje z awarią. Dlatego to na ogół dwie różne liczby.',
  reveal(answer, state) {
    const s = state as State;
    const c = countsOf(s.world);
    const given = c.crashWeak / c.weak;
    const reversed = c.crashWeak / c.crash;
    const truth = reversed > given ? 'wieksza' : reversed < given ? 'mniejsza' : 'taka-sama';
    const word = { wieksza: 'większa', mniejsza: 'mniejsza', 'taka-sama': 'taka sama' }[truth];
    const result = { wieksza: 'większy', mniejsza: 'mniejszy', 'taka-sama': 'taki sam' }[truth];
    const calc = `szansa słabego sprzętu pod warunkiem awarii = ${fmtInt(c.crashWeak)} / ${fmtInt(c.crash)} = ${p3(reversed)}, a szansa awarii pod warunkiem słabego sprzętu = ${fmtInt(c.crashWeak)} / ${fmtInt(c.weak)} = ${p3(given)}.`;
    let own: string;
    if (answer === truth) {
      own = `Dobrze: licznik ten sam, a mianownik ${c.crash < c.weak ? 'mniejszy' : 'większy'} (${fmtInt(c.crash)} sesji z awarią wobec ${fmtInt(c.weak)} sesji na słabym sprzęcie).`;
    } else if (answer === 'taka-sama') {
      own = `Kusiło, bo w obu pytaniach chodzi o tych samych ${fmtInt(c.crashWeak)} sesji. Ale warunek wybiera mianownik: raz dzielimy przez sesje na słabym sprzęcie (${fmtInt(c.weak)}), raz przez sesje z awarią (${fmtInt(c.crash)}).`;
    } else {
      own = `Licznik jest ten sam (${fmtInt(c.crashWeak)}), więc o kierunku decyduje mianownik: ${fmtInt(c.crash)} sesji z awarią to ${c.crash < c.weak ? 'mniej' : 'więcej'} niż ${fmtInt(c.weak)} sesji na słabym sprzęcie — wynik musi wyjść ${result}.`;
    }
    return {
      truthText: `${word}: ${p3(reversed)} zamiast ${p3(given)}`,
      verdict: answer === truth ? 'trafione' : 'daleko',
      comment: `${calc} ${own}`,
    };
  },
  samples: { correct: BASE.crashWeak / BASE.crash > BASE.crashWeak / BASE.weak ? 'wieksza' : 'mniejsza', wrong: 'taka-sama' },
};

// ───────────────────────────── kroki ─────────────────────────────

const C = (s: State): Counts => countsOf(s.world);

const steps: Array<Step<State>> = [
  {
    id: 'swiat',
    title: 'Cały świat',
    what: (s) => {
      const c = C(s);
      return `Zaznaczamy sesje, w których była awaria: ich klocki robią się pomarańczowe i wyższe, a w każdym pasie przesuwają się na przód. Awarię miało ${fmtInt(c.crash)} z ${sesji(c.n)}: ${fmtInt(c.crashWeak)} na słabym sprzęcie i ${fmtInt(c.crashStrong)} na mocnym.`;
    },
    why: (s) => {
      const c = C(s);
      return `Zaczynamy od całego świata, bez żadnego warunku. Wyobraź sobie, że losujesz jedną z ${sesji(c.n)}, każdą z tą samą szansą — jak punkt startowy w lekcji 2.1. Szansa trafienia na awarię — [[prawdopodobieństwo]] (probability) awarii — to wtedy liczba sesji z awarią podzielona przez liczbę wszystkich sesji. Awaria jest tu [[zdarzenie|zdarzeniem]] (event): czymś, co w sesji zaszło albo nie.\n\nTa liczba to punkt odniesienia. W następnych krokach dołożymy drugą cechę sesji — sprzęt — i będziemy patrzeć, jak szansa się zmienia.`;
    },
    formulas: (s) => {
      const c = C(s);
      return [countFormula('szansa awarii', 'awaria', count('sesje z awarią', c.crash, 'awaria'), count('wszystkie sesje', c.n, 'wszystkie'), 'Najedź na składnik wzoru: w scenie podświetlą się klocki, które liczy. Działa też w drugą stronę.')];
    },
    apply: (s) => ({ ...s, phase: 'swiat' }),
    animate: {
      duration: 3.6,
      lead: 'Zaznaczamy sesje, w których była awaria: ich klocki robią się pomarańczowe i wyższe, a potem w każdym pasie przesuwają się na przód. Spróbuj ocenić na oko, w którym pasie awarie zajmują większą część.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : worldFrame(prev, next, t)),
    },
  },
  {
    id: 'i',
    title: 'I: awaria i słaby sprzęt',
    what: (s) => `Wyróżniamy sesje, które spełniają oba warunki naraz: miały awarię i działały na słabym sprzęcie. To pomarańczowe klocki w lewym pasie — jest ich ${fmtInt(C(s).crashWeak)}.`,
    why: (s) => {
      const c = C(s);
      return `„I” działa jak dwa sita jedno za drugim: sesja musi przejść przez oba. Dlatego szansa „i” nigdy nie jest większa od szansy każdego warunku osobno — ${fmtInt(c.crashWeak)} to mniej niż ${fmtInt(c.crash)} sesji z awarią i mniej niż ${fmtInt(c.weak)} sesji na słabym sprzęcie. Sesje spełniające oba warunki to [[część wspólna]] (intersection).\n\nMianownik się nie zmienił: dalej dzielimy przez wszystkie ${sesji(c.n)}. Zapamiętaj ten licznik — za trzy kroki zostanie ten sam, a zmieni się mianownik.`;
    },
    formulas: (s) => {
      const c = C(s);
      return [countFormula('szansa (awaria i słaby sprzęt)', 'awaria-slaby', count('sesje spełniające oba warunki', c.crashWeak, 'awaria-slaby'), count('wszystkie sesje', c.n, 'wszystkie'))];
    },
    apply: (s) => ({ ...s, phase: 'i' }),
  },
  {
    id: 'lub',
    title: 'Lub: suma minus część wspólna',
    what: () =>
      'Teraz sesje, które spełniają co najmniej jeden warunek: miały awarię albo działały na słabym sprzęcie (albo jedno i drugie). To cały lewy pas i pomarańczowe klocki w prawym. Klocki części wspólnej — awaria na słabym sprzęcie — mrugają, a potem świecą.',
    why: (s) => {
      const c = C(s);
      const union = c.crash + c.weak - c.crashWeak;
      return `Kusi, żeby po prostu dodać: ${fmtInt(c.crash)} sesji z awarią plus ${fmtInt(c.weak)} sesji na słabym sprzęcie. Ale wtedy ${fmtInt(c.crashWeak)} sesji z awarią na słabym sprzęcie liczymy dwa razy — raz jako awarię, raz jako słaby sprzęt. Dlatego część wspólną raz odejmujemy: ${fmtInt(c.crash)} + ${fmtInt(c.weak)} − ${fmtInt(c.crashWeak)} = ${fmtInt(union)}. Takie „lub” to [[suma zdarzeń]] (union).\n\nDrugi wzór liczy te same sesje wprost, klocek po klocku — wychodzi to samo. Odejmowanie części wspólnej przyda się zawsze, gdy dwie grupy mogą się nakładać, na przykład przy liczeniu sesji „z awarią lub z przycięciem”.`;
    },
    formulas: (s) => {
      const c = C(s);
      const w = s.world;
      let direct = 0;
      for (let i = 0; i < c.n; i++) if (w.crash[i] || isWeak(w, i)) direct++;
      const pA = c.crash / c.n;
      const pB = c.weak / c.n;
      const pAB = c.crashWeak / c.n;
      return [
        {
          result: share('szansa (awaria lub słaby sprzęt)', pA + pB - pAB, 'awaria-lub-slaby'),
          expr: [share('szansa awarii', pA, 'awaria'), '+', share('szansa słabego sprzętu', pB, 'slaby'), '−', share('szansa (awaria i słaby sprzęt)', pAB, 'awaria-slaby')],
        },
        countFormula(
          'to samo, policzone wprost',
          'awaria-lub-slaby',
          count('sesje z awarią lub na słabym sprzęcie', direct, 'awaria-lub-slaby'),
          count('wszystkie sesje', c.n, 'wszystkie'),
          `Bez odejmowania wyszłoby (${fmtInt(c.crash)} + ${fmtInt(c.weak)}) / ${fmtInt(c.n)} = ${p3((c.crash + c.weak) / c.n)} — o ${sesji(c.crashWeak)} za dużo.`,
        ),
      ];
    },
    apply: (s) => ({ ...s, phase: 'lub' }),
    animate: {
      duration: 2.4,
      lead: 'Wyróżniamy sesje, które spełniają co najmniej jeden warunek: awaria albo słaby sprzęt. Klocki należące do obu grup naraz mrugają.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : unionFrame(next, t)),
    },
  },
  {
    id: 'nie',
    title: 'Nie: reszta do jedności',
    what: (s) => `Wyróżniamy sesje bez awarii — niebieskie klocki w obu pasach. Jest ich ${fmtInt(C(s).n - C(s).crash)}.`,
    why: () =>
      'Każda sesja albo miała awarię, albo nie — trzeciej możliwości nie ma. Dlatego szansa braku awarii to reszta do 1. Brak awarii to [[zdarzenie przeciwne]] (complement) do awarii.\n\nTo najtańszy rachunek w prawdopodobieństwie: często łatwiej policzyć „nie” i odjąć od 1, niż liczyć wprost. Wróci w lekcji 2.6 („co najmniej raz”). A w następnym kroku robimy coś nowego: zamiast wyróżniać część świata, zmniejszamy sam świat.',
    formulas: (s) => {
      const c = C(s);
      const pA = c.crash / c.n;
      return [
        { result: share('szansa braku awarii', 1 - pA, 'bez-awarii'), expr: ['1', '−', share('szansa awarii', pA, 'awaria')] },
        countFormula('sprawdzenie na klockach', 'bez-awarii', count('sesje bez awarii', c.n - c.crash, 'bez-awarii'), count('wszystkie sesje', c.n, 'wszystkie')),
      ];
    },
    apply: (s) => ({ ...s, phase: 'nie' }),
  },
  {
    id: 'warunek',
    title: 'Warunek: tylko słaby sprzęt',
    what: (s) => `Pytamy już nie o cały świat, tylko o sesje na słabym sprzęcie. Klocki mocnego sprzętu zapadają się pod podłogę i zostaje ${sesji(C(s).weak)}. Podpis z tyłu sceny mówi, ile sesji liczy się teraz jako „wszystkie”.`,
    why: (s) => {
      const c = C(s);
      return `Warunek zawęża świat. Od tej chwili „wszystkie sesje” to tylko ${sesji(c.weak)} na słabym sprzęcie — i to one stoją w mianowniku. Tak powstaje [[prawdopodobieństwo warunkowe]] (conditional probability): szansa liczona tylko wśród sesji, które spełniają warunek. Czytamy: „szansa awarii pod warunkiem słabego sprzętu”.\n\nLicznik jest ten sam co w kroku „i” (${sesji(c.crashWeak)}). Zmienił się tylko mianownik: ${fmtInt(c.n)} → ${fmtInt(c.weak)}. Dlatego wynik jest ${krotnie(c.n / c.weak)} większy: ${p3(c.crashWeak / c.n)} zamienia się w ${p3(c.crashWeak / c.weak)}. W następnym kroku odwrócimy warunek — zastanów się, co wtedy trafi do mianownika.`;
    },
    formulas: (s) => {
      const c = C(s);
      return [
        countFormula(
          'szansa awarii pod warunkiem słabego sprzętu',
          'awaria-slaby',
          count('sesje (awaria i słaby sprzęt)', c.crashWeak, 'awaria-slaby'),
          count('sesje na słabym sprzęcie', c.weak, 'slaby'),
          `Ten sam licznik co w kroku „i”, inny mianownik: ${fmtInt(c.weak)} zamiast ${fmtInt(c.n)}.`,
        ),
      ];
    },
    apply: (s) => ({ ...s, phase: 'warunek' }),
    animate: {
      duration: 3.2,
      lead: 'Zawężamy świat do słabego sprzętu: klocki mocnego sprzętu zapadają się pod podłogę. Licznik z tyłu sceny pokazuje, ile sesji zostaje w świecie.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : narrowWeakFrame(prev, next, t)),
    },
  },
  {
    id: 'odwrotnie',
    title: 'Warunek w drugą stronę',
    what: (s) => {
      const c = C(s);
      return `Odwracamy pytanie: wśród sesji z awarią — jaka część działała na słabym sprzęcie? Mocny sprzęt wraca na podłogę, a pod podłogę zapadają się wszystkie sesje bez awarii. Zostaje ${sesji(c.crash)} z awarią: ${fmtInt(c.crashWeak)} w lewym pasie i ${fmtInt(c.crashStrong)} w prawym.`;
    },
    why: (s) => {
      const c = C(s);
      const given = c.crashWeak / c.weak;
      const reversed = c.crashWeak / c.crash;
      const close = Math.abs(c.crash - c.weak) <= 0.2 * c.weak;
      return `Licznik znów ten sam: ${sesji(c.crashWeak)} spełnia oba warunki. Ale mianownik to teraz wszystkie sesje z awarią (${fmtInt(c.crash)}), a nie wszystkie sesje na słabym sprzęcie (${fmtInt(c.weak)}). Wychodzą dwie różne liczby: ${p3(given)} i ${p3(reversed)}.${close ? ` Leżą blisko tylko dlatego, że ${fmtInt(c.crash)} jest blisko ${fmtInt(c.weak)}.` : ''}\n\nDla mocnego sprzętu ta sama zamiana daje przepaść: szansa awarii pod warunkiem mocnego sprzętu to ${fmtInt(c.crashStrong)} / ${fmtInt(c.strong)} = ${p3(c.crashStrong / c.strong)}, a szansa mocnego sprzętu pod warunkiem awarii — ${fmtInt(c.crashStrong)} / ${fmtInt(c.crash)} = ${p3(c.crashStrong / c.crash)}. Ta druga liczba stoi w pytaniu lekcji. Kolejność w zdaniu „szansa A pod warunkiem B” ma znaczenie (A i B to dowolne dwie cechy sesji, tu na przykład A — awaria, B — słaby sprzęt): warunek wybiera mianownik.`;
    },
    formulas: (s) => {
      const c = C(s);
      return [
        countFormula('szansa słabego sprzętu pod warunkiem awarii', 'awaria-slaby', count('sesje (awaria i słaby sprzęt)', c.crashWeak, 'awaria-slaby'), count('sesje z awarią', c.crash, 'awaria')),
        countFormula(
          'dla porównania: szansa awarii pod warunkiem słabego sprzętu',
          'awaria-slaby',
          count('sesje (awaria i słaby sprzęt)', c.crashWeak, 'awaria-slaby'),
          count('sesje na słabym sprzęcie', c.weak, 'slaby'),
          'Ten sam licznik, inny mianownik — to dwie różne szanse.',
        ),
      ];
    },
    predict: predictReverse,
    apply: (s) => ({ ...s, phase: 'odwrotnie' }),
    animate: {
      duration: 4,
      lead: 'Odwracamy warunek: mocny sprzęt wraca na podłogę, a pod podłogę idą wszystkie sesje bez awarii — z obu pasów. Licznik z tyłu sceny pokazuje, ile sesji zostaje.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : narrowCrashFrame(prev, next, t)),
    },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź: skąd te procenty',
    what: () =>
      'Wszystkie klocki wracają, a kamera wznosi się nad podłogę. Z góry układ staje się [[kwadrat jednostkowy|kwadratem jednostkowym]] (unit square): cały kwadrat to wszystkie sesje, czyli szansa 1. Szerokość pasa to udział grupy sprzętu, wysokość pomarańczowej części pasa — szansa awarii w tej grupie (jaka część sesji grupy miała awarię), a pole pomarańczowego prostokąta — szansa „awaria i ta grupa”.',
    why: (s) => {
      const c = C(s);
      const uW = c.weak / c.n;
      const uS = c.strong / c.n;
      const rW = c.crashWeak / c.weak;
      const rS = c.crashStrong / c.strong;
      // porównanie „część awarii na mocnym” z „częścią sesji na mocnym” na liczbach całkowitych
      const vsShare = Math.sign(c.crashStrong * c.n - c.strong * c.crash);
      const verdict =
        vsShare < 0
          ? `zbiera mniej, więc psuje się rzadziej niż przeciętna sesja`
          : vsShare > 0
            ? `zbiera więcej, więc psuje się częściej niż przeciętna sesja`
            : `zbiera dokładnie tyle, więc psuje się tak samo często jak przeciętna sesja`;
      const cmp = rW > rS ? `słaby sprzęt psuje się ${krotnie(shown(rW) / shown(rS))} częściej` : rW < rS ? `mocny sprzęt psuje się ${krotnie(shown(rS) / shown(rW))} częściej` : 'obie grupy psują się tak samo często';
      return `Pomarańczowy prostokąt mocnego sprzętu jest niski (${pct(rS)} wysokości kwadratu), ale bardzo szeroki (${pct(uS)} szerokości). Prostokąt słabego sprzętu jest wyższy (${pct(rW)} wysokości), ale wąski (${pct(uW)} szerokości). Pole to szerokość razy wysokość: ${p3(uS)} × ${p3(rS)} = ${p3(c.crashStrong / c.n)} dla mocnego wobec ${p3(uW)} × ${p3(rW)} = ${p3(c.crashWeak / c.n)} dla słabego.\n\nOdpowiedź na pytanie lekcji: z tej liczby to nie wynika. Mocny sprzęt zbiera ${pct(c.crashStrong / c.crash)} awarii, bo aż ${pct(uS)} wszystkich sesji działa na mocnym sprzęcie. Gdyby sprzęt nie miał znaczenia, mocny zbierałby ${pct(uS)} awarii — ${verdict}. Wprost widać to w szansach awarii *wśród* grup: ${p3(rS)} wśród mocnych wobec ${p3(rW)} wśród słabych — ${cmp}. Zdanie „${pct(c.crashStrong / c.crash)} awarii jest na mocnym sprzęcie” opisuje skład zgłoszeń, a nie to, jak awaryjny jest sprzęt.`;
    },
    formulas: (s) => {
      const c = C(s);
      const uW = c.weak / c.n;
      const uS = c.strong / c.n;
      const rW = c.crashWeak / c.weak;
      const rS = c.crashStrong / c.strong;
      const times = shown(rW) / shown(rS);
      return [
        countFormula(
          'szansa mocnego sprzętu pod warunkiem awarii',
          'awaria-mocny',
          count('sesje (awaria i mocny sprzęt)', c.crashStrong, 'awaria-mocny'),
          count('sesje z awarią', c.crash, 'awaria'),
          `Na kwadracie: część pomarańczowego pola, która leży w pasie mocnego sprzętu — ${p3(c.crashStrong / c.n)} / (${p3(c.crashWeak / c.n)} + ${p3(c.crashStrong / c.n)}).`,
        ),
        { result: share('pole: szansa (awaria i słaby sprzęt)', uW * rW, 'awaria-slaby'), expr: [share('udział słabego sprzętu', uW, 'slaby'), '×', share('szansa awarii wśród słabych', rW, 'awaria-slaby')] },
        { result: share('pole: szansa (awaria i mocny sprzęt)', uS * rS, 'awaria-mocny'), expr: [share('udział mocnego sprzętu', uS, 'mocny'), '×', share('szansa awarii wśród mocnych', rS, 'awaria-mocny')] },
        {
          result: { label: 'ile razy częściej psuje się słaby sprzęt', value: times, text: fmtNum(times, 1) },
          expr: [share('szansa awarii wśród słabych', rW, 'awaria-slaby'), '/', share('szansa awarii wśród mocnych', rS, 'awaria-mocny')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
    animate: {
      duration: 4.2,
      lead: 'Wszystkie klocki wracają na podłogę, a kamera wznosi się nad nią. Patrz, w co z góry zamieniają się pasy sprzętu.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : answerFrame(prev, next, t)),
    },
  },
  {
    id: 'niezaleznosc',
    title: 'Niezależność',
    what: (s) => {
      const c = C(s);
      return `Na kwadracie rysujemy przerywaną linię na wysokości ${p3(c.crash / c.n)} — tyle wynosi szansa awarii w całym świecie. Gdyby sprzęt nie miał znaczenia, pomarańczowe w obu pasach sięgałoby właśnie do tej linii. Fioletowa ramka w lewym pasie pokazuje, ile awarii na słabym sprzęcie byłoby wtedy.`;
    },
    why: (s) => {
      const c = C(s);
      const pA = c.crash / c.n;
      const pB = c.weak / c.n;
      const prod = pA * pB;
      const ghost = Math.round(prod * c.n);
      return `Dwa zdarzenia są [[niezależność|niezależne]] (independent), gdy wiedza o jednym nie zmienia szansy drugiego. Tu: gdy szansa awarii pod warunkiem słabego sprzętu jest taka sama jak pod warunkiem mocnego — a więc taka sama jak w całym świecie. Na kwadracie widać to od razu: pomarańczowe tworzy wtedy jeden równy pas na całej szerokości.\n\nTylko wtedy wolno liczyć szansę „i” mnożeniem: szansa (awaria i słaby sprzęt) = szansa awarii × szansa słabego sprzętu. Tu dałoby to ${p3(pA)} × ${p3(pB)} = ${p3(prod)}, czyli ${sesji(ghost)} z awarią na słabym sprzęcie. W danych jest ich ${fmtInt(c.crashWeak)} — ${krotnie(shown(c.crashWeak / c.n) / shown(prod))} więcej, bo słaby sprzęt psuje się częściej. Awaria i sprzęt są więc zależne. W ostatnim kroku zobaczysz, jak mnożyć poprawnie, gdy zdarzenia są zależne.`;
    },
    formulas: (s) => {
      const c = C(s);
      const pA = c.crash / c.n;
      const pB = c.weak / c.n;
      const prod = pA * pB;
      const real = c.crashWeak / c.n;
      return [
        { result: share('gdyby niezależne: szansa (awaria i słaby sprzęt)', prod, 'gdyby-niezalezne'), expr: [share('szansa awarii', pA, 'awaria'), '×', share('szansa słabego sprzętu', pB, 'slaby')] },
        countFormula('w danych: szansa (awaria i słaby sprzęt)', 'awaria-slaby', count('sesje (awaria i słaby sprzęt)', c.crashWeak, 'awaria-slaby'), count('wszystkie sesje', c.n, 'wszystkie')),
        {
          result: { label: 'ile razy więcej niż przy niezależności', value: shown(real) / shown(prod), text: fmtNum(shown(real) / shown(prod), 1) },
          expr: [share('w danych', real, 'awaria-slaby'), '/', share('gdyby niezależne', prod, 'gdyby-niezalezne')],
          note: `Przy niezależności wyszłoby dokładnie 1. To samo widać na szansach warunkowych: ${p3(c.crashWeak / c.weak)} wśród słabych wobec ${p3(pA)} w całym świecie.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'niezaleznosc' }),
  },
  {
    id: 'lejek',
    title: 'Łańcuch warunków: lejek',
    what: (s) => {
      const c = C(s);
      return `Patrzymy na inne cechy tych samych sesji: zamiast sprzętu i awarii — na drogę przez Stację. Klocki układają się w lejek w trzech ruchach: najpierw sesje, które weszły do Galerii (${fmtInt(c.gallery)}), potem wśród nich te, które dotarły do Warsztatu (${fmtInt(c.workshop)}), a wśród tych — te, które ukończyły zadanie (${fmtInt(c.task)}).`;
    },
    why: (s) => {
      const c = C(s);
      return `Każdy etap lejka to szansa warunkowa. Do Warsztatu dociera się tylko z Galerii, więc tę szansę liczymy wśród sesji z Galerii. Zadanie kończy się tylko w Warsztacie, więc tę liczymy wśród sesji z Warsztatu. Szansę przejścia całości dostajemy, mnożąc te szanse po kolei — to [[reguła łańcuchowa]] (chain rule). Na kwadracie to prostokąt w prostokącie: każda szansa warunkowa odcina kawałek poprzedniego prostokąta, a pole ostatniego to ${p3(c.task / c.n)}.\n\nMnożenie jest tu poprawne, choć etapy są mocno zależne. Każdy czynnik liczymy w świecie zawężonym przez poprzedni etap — i to odróżnia łańcuch od mnożenia „na ślepo” z poprzedniego kroku.`;
    },
    formulas: (s) => {
      const c = C(s);
      const g = c.gallery / c.n;
      const wg = c.workshop / c.gallery;
      const tw = c.task / c.workshop;
      return [
        countFormula('szansa wejścia do Galerii', 'galeria', count('sesje w Galerii', c.gallery, 'galeria'), count('wszystkie sesje', c.n, 'wszystkie')),
        countFormula('szansa dotarcia do Warsztatu pod warunkiem Galerii', 'warsztat', count('sesje w Warsztacie', c.workshop, 'warsztat'), count('sesje w Galerii', c.gallery, 'galeria')),
        countFormula('szansa ukończenia zadania pod warunkiem Warsztatu', 'zadanie', count('sesje z ukończonym zadaniem', c.task, 'zadanie'), count('sesje w Warsztacie', c.workshop, 'warsztat')),
        {
          result: share('szansa przejścia całego lejka', g * wg * tw, 'zadanie'),
          expr: [share('szansa Galerii', g, 'galeria'), '×', share('szansa Warsztatu pod warunkiem Galerii', wg, 'warsztat'), '×', share('szansa zadania pod warunkiem Warsztatu', tw, 'zadanie')],
          note: `Sprawdzenie na klockach: ${fmtInt(c.task)} / ${fmtInt(c.n)} = ${p3(c.task / c.n)}. Kolejne mianowniki skracają się z licznikami: (${fmtInt(c.gallery)} / ${fmtInt(c.n)}) × (${fmtInt(c.workshop)} / ${fmtInt(c.gallery)}) × (${fmtInt(c.task)} / ${fmtInt(c.workshop)}) = ${fmtInt(c.task)} / ${fmtInt(c.n)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'lejek' }),
    animate: {
      duration: 6,
      lead: 'Patrzymy na drogę sesji przez Stację. Klocki układają się w lejek w trzech ruchach: Galeria, potem Warsztat, potem ukończone zadanie.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : funnelFrame(prev, next, t)),
    },
  },
];

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane tak, żeby na ekranie startowym awarie były rozsiane równo (patrz test „przebieg domyślny”). */
export const DEFAULT_SEED_2_4 = 1127;

const lesson: Lesson<State> = {
  id: '2.4',
  title: 'Zawężanie świata',
  part: 2,
  level: 'rdzeń',
  requires: ['2.1'],
  defaultSeed: DEFAULT_SEED_2_4,
  question: (s) => {
    const c = C(s);
    return `W dziennym raporcie awarii stoi: **${pct(c.crashStrong / c.crash)} awarii zgłaszają sesje na mocnym sprzęcie**. Ktoś z zespołu wnioskuje: „mocny sprzęt jest bardziej awaryjny, trzeba go sprawdzić w pierwszej kolejności”. Czy z tej liczby to wynika?`;
  },
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
