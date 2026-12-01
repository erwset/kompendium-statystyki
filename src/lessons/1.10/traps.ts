/**
 * Lekcja 1.10 — pułapki: korelacja to nie przyczyna (trzy klasy sprzętu), korelacja zero to nie brak związku
 * (litera U), jeden punkt robi korelację (bot). Sceny płaskie, kamera ortograficzna z góry.
 * Teksty pułapek (claim, body, watch) są stałe — liczby w nich pochodzą z rachunku bez losowania;
 * liczby z danych podają odczyty pokazu.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, Color, Demo, Env, LabelItem, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  BIG_STRENGTH,
  BOT_BASE_N,
  BOT_MS,
  BOT_R_LIMIT,
  BOT_SLIDER,
  BOT_TYPICAL,
  HW,
  STREAM_BOT,
  STREAM_HW,
  STREAM_U,
  U_CFG,
  U_SLIDER,
  drawBotBase,
  drawHw,
  drawU,
  halvesR,
  hwTruth,
  pairStats,
  truePearson,
  withBot,
  type HwWorld,
  type Pair,
  type PairStats,
} from './model';
import {
  FLAT,
  FLAT_CAM,
  Y_TITLE,
  areaColor,
  axesActors,
  ballsActor,
  botScene,
  f2,
  f3,
  flatSideLabel,
  floorActor,
  meanLines,
  niceDomain,
  plotOf,
  pointItems,
  rText,
  sesji,
} from './scene';

const numParam = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

// ───────────────────────────── 1. korelacja a przyczyna ─────────────────────────────

const HW_NAMES = ['słaby', 'średni', 'mocny'];
const HW_COLORS: Color[] = ['orange', 'neutral', 'blue'];

interface HwState {
  w: HwWorld;
  r: number;
  rc: number[];
}

const hwDemo: Demo<HwState> = {
  intro: 'Trzy klasy sprzętu po tyle samo sesji. Włącz kolorowanie i porównaj korelację całej chmury z korelacją wewnątrz każdej klasy.',
  params: [{ id: 'koloruj', label: 'koloruj według sprzętu', kind: 'toggle', default: false }],
  init: (env) => {
    const w = drawHw(env.rng(STREAM_HW));
    return { w, r: pairStats(w.x, w.y).r, rc: w.classes.map((c) => pairStats(c.x, c.y).r) };
  },
  view: (s, env): SceneSpec => {
    const color = env.params.koloruj === true;
    const p = plotOf(niceDomain(Math.min(...s.w.x), Math.max(...s.w.x)), niceDomain(Math.min(...s.w.y), Math.max(...s.w.y)), 'obiekty w kadrze', Y_TITLE, FLAT);
    const st = pairStats(s.w.x, s.w.y);
    const labels: LabelItem[] = [flatSideLabel('r', 0, `razem: korelacja ${f2(s.r)}`, { tags: ['sesje'] })];
    if (color) HW_NAMES.forEach((name, k) => labels.push(flatSideLabel(`k${k}`, k + 1.3, `${name}: korelacja ${f2(s.rc[k])}`, { color: HW_COLORS[k], tags: [`klasa-${k}`] })));
    const actors: ActorSpec[] = [
      floorActor(p),
      ...axesActors(p, { xCount: 5, yCount: 4 }),
      meanLines(p, st.mx, st.my),
      ballsActor(
        pointItems(p, s.w.x, s.w.y, 'h', {
          size: 0.28,
          color: (i) => (color ? HW_COLORS[s.w.cls[i]] : 'neutral'),
          tags: (i) => [`klasa-${s.w.cls[i]}`],
          info: (i) => `sprzęt ${HW_NAMES[s.w.cls[i]]}: ${fmtInt(s.w.x[i])} obiektów, ${fmtNum(s.w.y[i], 1)} ms`,
        }),
      ),
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return {
      camera: FLAT_CAM,
      actors,
      caption: color
        ? 'Pomarańczowe: słaby sprzęt, szare: średni, niebieskie: mocny. Każda klasa to okrągła plama — wewnątrz niej brak związku.'
        : `${sesji(s.w.x.length)}: razem wyglądają jak pochyła smuga.`,
    };
  },
  readouts: (s): Readout[] => [
    { label: 'korelacja razem', text: f2(s.r), value: s.r, strong: true, tag: 'sesje' },
    ...HW_NAMES.map((name, k) => ({ label: `korelacja: sprzęt ${name}`, text: f2(s.rc[k]), value: s.rc[k], tag: `klasa-${k}` })),
    { label: 'korelacja razem, rachunek bez losowania', text: f2(hwTruth()), value: hwTruth() },
  ],
};

// ───────────────────────────── 2. litera U ─────────────────────────────

interface UState {
  pair: Pair;
  st: PairStats;
  halves: [number, number];
}

const uDemo: Demo<UState> = {
  intro: 'Czas klatki zależy od odległości kamery jak litera U. Porównaj korelację całej chmury z korelacją lewej i prawej połowy.',
  params: [{ id: 'wygiecie', label: 'siła zależności (wygięcie)', kind: 'slider', default: U_CFG.strength, min: U_SLIDER.min, max: U_SLIDER.max, step: U_SLIDER.step, format: (v) => fmtNum(v, 2) }],
  init: (env) => {
    const pair = drawU(env.rng(STREAM_U), Math.round(numParam(env, 'wygiecie', U_CFG.strength) * 100) / 100);
    return { pair, st: pairStats(pair.x, pair.y), halves: halvesR(pair) };
  },
  view: (s): SceneSpec => {
    const xs = Array.from(s.pair.x);
    const ys = Array.from(s.pair.y);
    const p = plotOf(niceDomain(Math.min(...xs), Math.max(...xs)), niceDomain(Math.min(...ys), Math.max(...ys)), 'odległość kamery od sceny (m)', Y_TITLE, FLAT);
    return {
      camera: FLAT_CAM,
      actors: [
        floorActor(p),
        ...axesActors(p, { xCount: 5, yCount: 4 }),
        meanLines(p, s.st.mx, s.st.my),
        ballsActor(
          pointItems(p, xs, ys, 'u', {
            size: 0.28,
            color: (i) => areaColor(s.st.areas[i]),
            tags: (i) => [s.st.areas[i] > 0 ? 'dodatnie' : 'ujemne'],
            info: (i) => `${fmtNum(xs[i], 1)} m, ${fmtNum(ys[i], 1)} ms`,
          }),
        ),
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            flatSideLabel('r', 0, `całość: korelacja ${rText(s.st.r)}`, { tags: ['sesje'] }),
            flatSideLabel('l', 1.3, `lewa połowa: ${rText(s.halves[0])}`, { tags: ['ujemne'] }),
            flatSideLabel('p', 2.3, `prawa połowa: ${rText(s.halves[1])}`, { tags: ['dodatnie'] }),
          ],
        },
      ],
      caption: 'Kolor kulki to znak jej prostokąta od środka chmury: niebieski — pole dodatnie, pomarańczowy — ujemne.',
    };
  },
  readouts: (s): Readout[] => {
    const pos = s.st.areas.filter((a) => a > 0).length;
    return [
      { label: 'korelacja całości', text: rText(s.st.r), value: s.st.r, strong: true, tag: 'sesje' },
      { label: 'korelacja w lewej połowie', text: rText(s.halves[0]), value: s.halves[0], tag: 'ujemne' },
      { label: 'korelacja w prawej połowie', text: rText(s.halves[1]), value: s.halves[1], tag: 'dodatnie' },
      { label: 'sesje z polem dodatnim', text: fmtPct(pos / s.st.n), value: pos / s.st.n, tag: 'dodatnie' },
    ];
  },
};

// ───────────────────────────── 3. jeden punkt ─────────────────────────────

interface BotState {
  base: Pair;
  botX: number;
  pair: Pair;
  r0: number;
  st: PairStats;
}

export function botState(env: Env, botX: number): BotState {
  const base = drawBotBase(env.rng(STREAM_BOT));
  const pair = withBot(base, botX);
  return { base, botX, pair, r0: pairStats(base.x, base.y).r, st: pairStats(pair.x, pair.y) };
}

/** Jaka część sumy pól (bez znaku) przypada na prostokąt bota. */
export const botShare = (st: PairStats): number => {
  const total = st.areas.reduce((a, v) => a + Math.abs(v), 0);
  return total > 0 ? Math.abs(st.areas[st.n - 1]) / total : 0;
};

export const BOT_PARAM = {
  id: 'botX',
  label: 'obiekty w kadrze bota',
  kind: 'slider' as const,
  default: BOT_SLIDER.min,
  min: BOT_SLIDER.min,
  max: BOT_SLIDER.max,
  step: BOT_SLIDER.step,
  format: (v: number) => fmtInt(v),
};

const botDemo: Demo<BotState> = {
  intro: `${sesji(BOT_BASE_N)} bez żadnego związku i jeden bot z czasem klatki ${fmtInt(BOT_MS)} ms. Przesuwaj liczbę obiektów bota.`,
  params: [BOT_PARAM],
  init: (env) => botState(env, numParam(env, 'botX', BOT_SLIDER.min)),
  view: (s) => botScene(s.pair, s.st.r, 'Prostokąty od środka chmury do każdej sesji. Wyróżniona kulka to bot.'),
  readouts: (s): Readout[] => [
    { label: 'korelacja bez bota', text: f3(s.r0), value: s.r0 },
    { label: 'korelacja z botem', text: f3(s.st.r), value: s.st.r, strong: true, tag: 'korelacja' },
    { label: 'prostokąt bota: część sumy pól', text: fmtPct(botShare(s.st)), value: botShare(s.st), tag: 'bot' },
  ],
};

// ───────────────────────────── pułapki ─────────────────────────────

const typical = BOT_TYPICAL[0] === BOT_TYPICAL[1] ? `około ${fmtInt(BOT_TYPICAL[0])}` : `${fmtInt(BOT_TYPICAL[0])}–${fmtInt(BOT_TYPICAL[1])}`;

export const traps: Trap[] = [
  {
    id: 'przyczyna',
    title: 'Korelacja to nie przyczyna',
    claim: `„Korelacja ${fmtNum(BIG_STRENGTH, 1)} dowodzi, że obiekty spowalniają klatkę.”`,
    body: `Kusi, bo kierunek wydaje się oczywisty: więcej do narysowania, więc dłużej. Ale korelacja mówi tylko, że dwie kolumny idą w parze, a nie dlaczego. Obie mogą zależeć od trzeciej rzeczy.\n\nW pokazie jest ${sesji(3 * HW.n)} z trzech klas sprzętu, po ${fmtInt(HW.n)} w każdej. Mocny sprzęt ma wyższe ustawienia, więc więcej obiektów w kadrze, i w tym pokazie wyższą rozdzielczość, więc dłuższą klatkę. Wewnątrz każdej klasy obiekty i czas klatki są niezależne. A jednak razem korelacja wychodzi około ${f2(hwTruth())} (rachunek bez losowania z ustawień pokazu). Ograniczenie obiektów nic by tu nie przyspieszyło: klatkę wydłuża rozdzielczość.`,
    watch: 'Włącz „koloruj według sprzętu”. Chmura rozpada się na trzy okrągłe plamy. Porównaj korelację razem z korelacją w każdej klasie.',
    demo: hwDemo,
    fix: { lessonId: '11.1', text: 'Pięć wyjaśnień zależności: przyczyna to tylko jedno z nich' },
  },
  {
    id: 'litera-u',
    title: 'Zero to nie brak związku',
    claim: '„Korelacja bliska zera, więc czas klatki nie zależy od odległości kamery.”',
    body: `Kusi, bo „0 = nic”. Ale korelacja mierzy tylko zależność „po prostej”: czy jedna kolumna rośnie, gdy rośnie druga. W pokazie czas klatki zależy od odległości kamery od sceny jak litera U: jest najkrótszy przy średniej odległości, a dłuższy, gdy kamera stoi blisko i daleko.\n\nW lewej połowie chmury skrajne sesje (kamera blisko, długa klatka) dają duże prostokąty o polu ujemnym, w prawej (kamera daleko, długa klatka) — duże o polu dodatnim. Sesje z dna litery U dają małe pola. Na wadze duże pola z obu stron się znoszą. Prawdziwa korelacja w tym świecie wynosi ${fmtNum(Math.abs(truePearson(U_CFG.strength, 'uShape')) < 0.005 ? 0 : truePearson(U_CFG.strength, 'uShape'), 2)}, a zależność jest silna: znając odległość, dobrze przewidzisz czas klatki.`,
    watch: 'Porównaj korelację całości z korelacją lewej i prawej połowy. Zmieniaj siłę zależności: wygięcie rośnie, a korelacja całości zostaje blisko zera.',
    demo: uDemo,
    fix: { lessonId: '1.11', text: 'Korelacja rangowa i zależności wygięte' },
  },
  {
    id: 'jeden-punkt',
    title: 'Jeden punkt robi korelację',
    claim: '„Jedna dziwna sesja nie zmieni korelacji całego zbioru.”',
    body: `Kusi, bo jedna sesja z wielu to mało. Ale korelacja to średnie pole prostokątów (liczone na wynikach z), a sesja daleko od środka chmury w obu kolumnach daje prostokąt ogromny, większy niż wszystkie pozostałe razem.\n\nW pokazie jest ${sesji(BOT_BASE_N)} bez żadnego związku i jeden bot z czasem klatki ${fmtInt(BOT_MS)} ms. Gdy bot ma dość obiektów, sam robi „silną korelację”: przy tych ustawieniach korelacja zwykle przekracza ${fmtNum(BOT_R_LIMIT, 1)}, gdy bot ma ${typical} obiektów. Bot, tester albo błąd zapisu potrafi więc zrobić związek z niczego. Zanim policzysz korelację, obejrzyj wykres i poszukaj [[wartość odstająca|wartości odstających]] (lekcja 1.6).`,
    watch: 'Przesuwaj suwak obiektów bota. Patrz na prostokąt bota i na korelację z botem i bez niego.',
    demo: botDemo,
    fix: { lessonId: '1.11', text: 'Korelacja rangowa: odporna na pojedyncze punkty' },
  },
];
