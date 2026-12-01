/**
 * Lekcja 8.C1 — pułapki specyficzne dla par: (1) dobór graczy według wyniku „przed” (regresja do średniej),
 * (2) pseudopary z sesji zamiast graczy, (3) gubienie graczy bez pary. W każdej efektu nie ma; akcja „1 000 światów”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { pValueT } from '../../stats/htest';
import {
  ALPHA,
  DROP_CUT,
  DROP_PLAYERS,
  DROP_SD,
  PS_PLAYERS,
  PS_SESSIONS,
  PS_SESSION_SD,
  PS_WOBBLE_SD,
  REG_LEVEL_SD,
  REG_NOISE_SD,
  REG_PICK,
  REG_PLAYERS,
  alarm,
  diffsOf,
  dropoutWorld,
  meanOf,
  pseudoDiffs,
  pseudoWorld,
  regressionWorld,
  tOf,
  type Data,
} from './model';
import { diffStrip, topBand } from './scene';

const CAM = flatCamera(22, 14.8, [0, 0, 0]);
const ROWS = { x0: -10, x1: 10, y0: -2.2, y1: 5.6 };
const STRIP = { x0: -10, x1: 10, y0: -3.2, y1: 2.6 };
const WORLDS = 1000;
const CHUNK = 50;

const tp = (xs: number[]): { t: number; p: number } => {
  if (xs.length < 2) return { t: NaN, p: NaN };
  const t = tOf(xs);
  return { t, p: pValueT(t, xs.length - 1, 'two-sided') };
};
const worldLine = (text: string, y = -6.1): LabelItem => ({ key: `w${y}`, pos: [-10, y, 0], text, style: 'value', anchor: 'left' });
const diffDomain = (xs: number[]): [number, number] => [Math.min(-2.5, Math.floor(Math.min(...xs))), Math.max(1, Math.ceil(Math.max(...xs)))];

// ───────────────────────────── pułapka 1: najgorsi gracze ─────────────────────────────

interface RegState {
  slowest: boolean;
  data: Data;
  worlds: { done: number; sum: number; alarms: number } | null;
}

const regDemo: Demo<RegState> = {
  intro: `Efektu nie ma: ${fmtInt(REG_PLAYERS)} graczy, prawdziwy poziom gracza (odchylenie ${fmtNum(REG_LEVEL_SD)} ms) plus szum tygodnia (odchylenie ${fmtNum(REG_NOISE_SD)} ms). Analityk bierze ${fmtInt(REG_PICK)} graczy — losowych albo najwolniejszych w tygodniu 1 — i robi test par z tygodniem 2.`,
  params: [{ id: 'najwolniejsi', label: `wybierz ${fmtInt(REG_PICK)} najwolniejszych z ${fmtInt(REG_PLAYERS)} graczy`, kind: 'toggle', default: true }],
  init: (env) => {
    const slowest = env.params.najwolniejsi === true;
    return { slowest, data: regressionWorld(env.rng(11), slowest), worlds: null };
  },
  view: (s) => {
    const all = [...s.data.before, ...s.data.after];
    const domain: [number, number] = [Math.floor(Math.min(...all) / 2) * 2, Math.ceil(Math.max(...all) / 2) * 2];
    const labels: LabelItem[] = s.worlds ? [worldLine(`${fmtInt(s.worlds.done)} światów: średnia zmiana ${fmtFixed(s.worlds.sum / Math.max(1, s.worlds.done), 2)} ms, alarmy ${fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1)}`)] : [];
    const actors: ActorSpec[] = [...topBand(s.data.before, s.data.after, { band: ROWS, domain, id: 'p1', names: ['tydzień 1', 'tydzień 2'] }).actors, { kind: 'labels', id: 'p1-worlds', items: labels }];
    return { camera: CAM, actors, caption: s.slowest ? 'Najwolniejsi w tygodniu 1: nitki w tygodniu 2 prowadzą głównie w lewo, choć nic się nie zmieniło.' : 'Losowi gracze: nitki w obie strony.' };
  },
  readouts: (s) => {
    const d = diffsOf(s.data);
    const { t, p } = tp(d);
    const out: Readout[] = [
      { label: 'średnia zmiana (ten świat)', text: `${fmtFixed(meanOf(d), 2)} ms`, value: meanOf(d) },
      { label: 't dla par (ten świat)', text: fmtFixed(t, 2), value: t },
      { label: 'wartość p (ten świat)', text: fmtP(p) },
    ];
    if (s.worlds) out.push({ label: 'odsetek alarmów', text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(12);
        let w = { done: 0, sum: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = diffsOf(regressionWorld(rng, s.slowest));
          w = { done: w.done + 1, sum: w.sum + meanOf(d), alarms: w.alarms + (alarm(d) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: pseudopary z sesji ─────────────────────────────

interface PseudoState {
  sessions: boolean;
  diffs: number[];
  worlds: { done: number; players: number; sessions: number } | null;
}

const pseudoDemo: Demo<PseudoState> = {
  intro: `Efektu nie ma: ${fmtInt(PS_PLAYERS)} graczy po ${fmtInt(PS_SESSIONS)} sesji w tygodniu; gracz ma wspólne dla swoich sesji wahanie tygodnia (odchylenie ${fmtNum(PS_WOBBLE_SD, 1)} ms), każda sesja — własny szum (${fmtNum(PS_SESSION_SD, 1)} ms).`,
  params: [{ id: 'sesje', label: 'licz po parach sesji (zamiast po graczach)', kind: 'toggle', default: false }],
  init: (env) => {
    const sessions = env.params.sesje === true;
    const d = pseudoDiffs(pseudoWorld(env.rng(21), PS_SESSIONS));
    return { sessions, diffs: sessions ? d.sessions : d.players, worlds: null };
  },
  view: (s) => {
    const labels: LabelItem[] = s.worlds
      ? [
          worldLine(`${fmtInt(s.worlds.done)} światów — alarmy po graczach: ${fmtPct(s.worlds.players / Math.max(1, s.worlds.done), 1)}`),
          worldLine(`po parach sesji: ${fmtPct(s.worlds.sessions / Math.max(1, s.worlds.done), 1)}`, -6.9),
        ]
      : [];
    const { t } = tp(s.diffs);
    return {
      camera: CAM,
      actors: [
        ...diffStrip(s.diffs, { band: STRIP, domain: diffDomain(s.diffs), id: 'p2', show: 1, mean: 1, se: 1, ci: 0, summary: `${fmtInt(s.diffs.length)} różnic, t = ${fmtFixed(t, 2)}` }),
        { kind: 'labels', id: 'p2-worlds', items: labels },
      ],
      caption: s.sessions ? 'Pary sesji: różnice jednego gracza dzielą jego wahanie tygodnia, a test liczy je jak niezależne.' : 'Po graczach: jedna różnica średnich na gracza.',
    };
  },
  readouts: (s) => {
    const { t, p } = tp(s.diffs);
    const out: Readout[] = [
      { label: 'liczba różnic w teście', text: fmtInt(s.diffs.length), value: s.diffs.length },
      { label: 't dla par (ten świat)', text: fmtFixed(t, 2), value: t },
      { label: 'wartość p (ten świat)', text: fmtP(p) },
    ];
    if (s.worlds) out.push({ label: s.sessions ? 'alarmy po parach sesji' : 'alarmy po graczach', text: fmtPct((s.sessions ? s.worlds.sessions : s.worlds.players) / Math.max(1, s.worlds.done), 1), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(22);
        let w = { done: 0, players: 0, sessions: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = pseudoDiffs(pseudoWorld(rng, PS_SESSIONS));
          w = { done: w.done + 1, players: w.players + (alarm(d.players) ? 1 : 0), sessions: w.sessions + (alarm(d.sessions) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 3: gracze bez pary ─────────────────────────────

interface DropState {
  drop: boolean;
  all: number[];
  kept: number[];
  worlds: { done: number; kept: number; sum: number; alarms: number } | null;
}

const dropDemo: Demo<DropState> = {
  intro: `Efektu nie ma: ${fmtInt(DROP_PLAYERS)} graczy, zmiana gracza ma odchylenie ${fmtNum(DROP_SD, 1)} ms wokół zera. Przełącznik: po buildzie odchodzą ci, którym pogorszyło się o więcej niż ${fmtNum(DROP_CUT, 1)} ms — w drugim tygodniu ich już nie ma.`,
  params: [{ id: 'odejscia', label: `odchodzą gracze z pogorszeniem > ${fmtNum(DROP_CUT, 1)} ms`, kind: 'toggle', default: true }],
  init: (env) => {
    const drop = env.params.odejscia === true;
    return { drop, ...dropoutWorld(env.rng(31), drop), worlds: null };
  },
  view: (s) => {
    const labels: LabelItem[] = s.worlds
      ? [
          worldLine(`${fmtInt(s.worlds.done)} światów — graczy z parą średnio: ${fmtNum(s.worlds.kept / Math.max(1, s.worlds.done), 1)}`),
          worldLine(`średnia zmiana ${fmtFixed(s.worlds.sum / Math.max(1, s.worlds.done), 2)} ms, alarmy ${fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1)}`, -6.9),
        ]
      : [];
    return {
      camera: CAM,
      actors: [
        ...diffStrip(s.kept, { band: STRIP, domain: diffDomain(s.all), id: 'p3', show: 1, mean: 1, se: 1, ci: 0, summary: `zostało ${fmtInt(s.kept.length)} z ${fmtInt(s.all.length)} graczy` }),
        { kind: 'labels', id: 'p3-worlds', items: labels },
      ],
      caption: s.drop ? 'Zostali tylko gracze bez dużego pogorszenia: prawy ogon różnic ucięty.' : 'Wszyscy gracze zostają: różnice wokół zera.',
    };
  },
  readouts: (s) => {
    const { t, p } = tp(s.kept);
    const out: Readout[] = [
      { label: 'graczy z parą', text: `${fmtInt(s.kept.length)} z ${fmtInt(s.all.length)}`, value: s.kept.length },
      { label: 'średnia zmiana pozostałych', text: `${fmtFixed(meanOf(s.kept), 2)} ms`, value: meanOf(s.kept) },
      { label: 't dla par (ten świat)', text: fmtFixed(t, 2), value: t },
      { label: 'wartość p (ten świat)', text: fmtP(p) },
    ];
    if (s.worlds) out.push({ label: 'odsetek alarmów', text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(32);
        let w = { done: 0, kept: 0, sum: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const { kept } = dropoutWorld(rng, s.drop);
          w = { done: w.done + 1, kept: w.kept + kept.length, sum: w.sum + meanOf(kept), alarms: w.alarms + (kept.length >= 2 && alarm(kept) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.C1-t1',
    title: 'Naprawiliśmy najgorszych',
    claim: `„Wzięliśmy ${fmtInt(REG_PICK)} graczy z najgorszym czasem klatki w zeszłym tygodniu. Po poprawce się poprawili, test par daje p < ${fmtNum(ALPHA)}.”`,
    body: `Wybór według pomiaru „przed” zbiera graczy, którzy mieli pechowy tydzień: do ich zwykłego poziomu doszedł duży szum w górę. W następnym tygodniu wracają w stronę swojego poziomu bez żadnej poprawki — to [[regresja do średniej]] (regression to the mean). Test par widzi wtedy „zmianę”, której nie ma, i alarmuje kilka razy częściej niż nominalne ${fmtPct(ALPHA)}.`,
    watch: `Przy włączonym przełączniku puść ${fmtInt(WORLDS)} światów: średnia zmiana wyraźnie poniżej zera i dużo alarmów. Wyłącz przełącznik (losowi gracze) — alarmów jest ok. ${fmtPct(ALPHA)}.`,
    demo: regDemo,
    fix: { lessonId: '9.7', text: 'Regresja do średniej i grupa porównawcza wybrana tak samo.' },
  },
  {
    id: '8.C1-t2',
    title: 'Mam więcej par sesji niż graczy',
    claim: `„Każdy gracz grał ${fmtInt(PS_SESSIONS)} sesji przed i ${fmtInt(PS_SESSIONS)} po. Sparuję je kolejno — będzie ${fmtInt(PS_PLAYERS * PS_SESSIONS)} par zamiast ${fmtInt(PS_PLAYERS)}, więcej danych.”`,
    body: `Sesje jednego gracza w jednym tygodniu dzielą wspólne wahanie (sprzęt, nastrój, łącze). Para „k-ta sesja przed z k-tą po” nie ma sensu, a test liczy ${fmtInt(PS_PLAYERS * PS_SESSIONS)} różnic jak niezależne, choć niezależnych jednostek jest ${fmtInt(PS_PLAYERS)}. Szum wychodzi za mały i test alarmuje kilka razy częściej, niż powinien. To ta sama myśl co [[pseudoreplikacja]] (pseudoreplication).`,
    watch: 'Puść światy i porównaj odsetek alarmów po graczach i po parach sesji.',
    demo: pseudoDemo,
    fix: { lessonId: '12.1', text: 'Pseudoreplikacja: najpierw średnia gracza, potem test.' },
  },
  {
    id: '8.C1-t3',
    title: 'Gracze bez pary po prostu odpadają',
    claim: '„Liczę tylko graczy obecnych w obu tygodniach; inni nic nie mówią.”',
    body: `Jeśli build zniechęcił tych, którym się pogorszyło, w drugim tygodniu zostają głównie ci, którym się nie pogorszyło. Średnia zmiana pozostałych wychodzi ujemna, choć zmiany nie ma, a test alarmuje częściej niż nominalne ${fmtPct(ALPHA)}. To [[przeżywalność]] (survivorship bias) w wersji dla par: zawsze podawaj, ilu graczy odpadło i dlaczego.`,
    watch: 'Porównaj liczbę graczy z parą, średnią zmianę i odsetek alarmów przy włączonym i wyłączonym przełączniku.',
    demo: dropDemo,
    fix: { lessonId: '5.12', text: 'Przeżywalność: kto wypadł z danych i dlaczego.' },
  },
];
