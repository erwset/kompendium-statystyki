/**
 * Lekcja 8.J1 — pułapki: (1) „Grubbs na czasach klatki z całej sesji” (długi ogon: alarm bez awarii),
 * (2) „dwie dziwne sesje, tym bardziej test je złapie” (maskowanie).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Readout, Trap } from '../../engine/types';
import { grubbsTest } from '../../stats/htest-survival';
import { ALPHA, BUILD, EXTRAS, FRAME_SIGMA, N, ROBUST_LIMIT, SESSIONS, SESSION_ALARM_REF, STREAM_TRAP, STREAM_TRAP_WORLDS, TRAP_WORLDS, drawWorld, grubbsCritical, keyNumbers, maskingNumbers, robustZOf, runWorlds, suspectOf, type WorldKind } from './model';
import { SHOW_ALL, bandsFor, keyImage } from './scene';

const CAM = flatCamera(17, 13, [0, 0, 0]);
const BANDS = bandsFor(8.6);
const CHUNK = 50;
const BASE = keyNumbers(SESSIONS);

// ───────────────────────────── pułapka 1: długi ogon ─────────────────────────────

const TRAP_N = [12, 30, 100, 200];
/** Odsetki alarmów z 20 000 światów policzonych poza aplikacją (do tekstu pułapki; „ok.”). */
const REF_FRAMES_30 = 0.52;
const REF_FRAMES_200 = 0.956;

interface TailState {
  mode: WorldKind;
  n: number;
  values: number[];
  worlds: { done: number; alarms: number } | null;
}

const tailDemo: Demo<TailState> = {
  intro: `Świat bez awarii: wartości z jednego rozkładu, żadnej usterki. Wybierz liczbę wartości i rodzaj (pojedyncze klatki albo średnie sesji), potem puść ${fmtInt(TRAP_WORLDS)} światów i zobacz, jak często test Grubbsa alarmuje.`,
  params: [
    { id: 'n', label: 'liczba wartości', kind: 'slider', default: TRAP_N[1], values: TRAP_N, format: (v) => fmtInt(v) },
    { id: 'klatki', label: 'pojedyncze klatki zamiast średnich sesji', kind: 'toggle', default: true },
  ],
  init: (env) => {
    const mode: WorldKind = env.params.klatki === true ? 'klatki' : 'sesje';
    const n = Number(env.params.n);
    return { mode, n, values: drawWorld(env.rng(STREAM_TRAP), n, mode, FRAME_SIGMA, BASE.suspect.mean), worlds: null };
  },
  view: (s) => ({
    camera: CAM,
    actors: [
      ...keyImage(s.values, SHOW_ALL, { bands: BANDS, unit: s.mode === 'klatki' ? 'klatka' : 'sesja', title: s.mode === 'klatki' ? `${fmtInt(s.n)} pojedynczych klatek, bez awarii` : `${fmtInt(s.n)} średnich sesji, bez awarii` }),
      {
        kind: 'labels',
        id: 'pulapka-swiaty',
        items: s.worlds ? [{ key: 'swiaty', pos: [-8.6, -5.4, 0], text: `${fmtInt(s.worlds.done)} światów: Grubbs alarmuje w ${fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1)}`, style: 'value', anchor: 'left' }] : [],
      },
    ],
    caption: 'Jeden świat bez awarii; pomarańczowa wartość to najdalsza od średniej.',
  }),
  readouts: (s) => {
    const r = grubbsTest(s.values);
    const out: Readout[] = [
      { label: 'G tego świata', text: fmtFixed(r.statistic, 2), value: r.statistic },
      { label: `granica ${fmtPct(1 - ALPHA)}`, text: fmtFixed(grubbsCritical(s.n), 2), value: grubbsCritical(s.n) },
      { label: 'wartość p tego świata', text: fmtP(r.pValue), value: r.pValue },
    ];
    if (s.worlds) out.push({ label: 'odsetek fałszywych alarmów', text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(TRAP_WORLDS)} światów bez awarii`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP_WORLDS);
        let w = { done: 0, alarms: 0 };
        while (w.done < TRAP_WORLDS) {
          const part = runWorlds(rng, s.n, s.mode, FRAME_SIGMA, BASE.suspect.mean, CHUNK);
          w = { done: w.done + CHUNK, alarms: w.alarms + part.grubbs };
          if (w.done < TRAP_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / TRAP_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: maskowanie ─────────────────────────────

const MASK = maskingNumbers(SESSIONS, EXTRAS[0]);
const MASK_P = grubbsTest(MASK.all).pValue;
const BASE_P = grubbsTest(SESSIONS).pValue;

interface MaskState {
  extra: number;
  values: number[];
}

const maskDemo: Demo<MaskState> = {
  intro: `Hol z lekcji: ${fmtInt(N)} sesji i podejrzana ${fmtFixed(BASE.suspect.value, 1)} ms. Suwak dokłada jedną sesję o podobnym czasie (${fmtFixed(EXTRAS[0], 1)} ms). Patrz na G pierwotnej podejrzanej, wartość p i odporny wynik z.`,
  params: [{ id: 'dodatkowa', label: 'dodatkowe podejrzane', kind: 'slider', default: 0, min: 0, max: 1, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => {
    const k = Number(env.params.dodatkowa);
    return { extra: k, values: [...SESSIONS, ...EXTRAS.slice(0, k)] };
  },
  view: (s) => ({
    camera: CAM,
    actors: keyImage(s.values, SHOW_ALL, { bands: BANDS, unit: 'sesja', title: `${fmtInt(s.values.length)} sesji Holu, build ${BUILD}` }),
    caption: s.extra === 0 ? 'Jedna podejrzana: G jest duże.' : 'Dwie podobne podejrzane: każda podnosi średnią i odchylenie, którymi mierzymy drugą.',
  }),
  readouts: (s) => {
    const r = grubbsTest(s.values);
    const su = suspectOf(s.values);
    const gOld = Math.abs(BASE.suspect.value - su.mean) / su.sd;
    const rzOld = robustZOf(s.values, BASE.suspect.value);
    const rows: Readout[] = [
      { label: `G pierwotnej podejrzanej (${fmtFixed(BASE.suspect.value, 1)} ms)`, text: fmtFixed(gOld, 2), value: gOld, strong: true },
      { label: 'największe G w zbiorze', text: fmtFixed(r.statistic, 2), value: r.statistic },
      { label: `granica ${fmtPct(1 - ALPHA)}`, text: fmtFixed(grubbsCritical(s.values.length), 2), value: grubbsCritical(s.values.length) },
      { label: 'wartość p Grubbsa', text: fmtP(r.pValue), value: r.pValue, strong: true },
      { label: `odporny wynik z pierwotnej podejrzanej (próg ${fmtNum(ROBUST_LIMIT, 1)})`, text: fmtFixed(rzOld, 2), value: rzOld },
    ];
    if (s.extra > 0) {
      const rzNew = robustZOf(s.values, EXTRAS[0]);
      rows.push({ label: `odporny wynik z dodatkowej (${fmtFixed(EXTRAS[0], 1)} ms)`, text: fmtFixed(rzNew, 2), value: rzNew });
    }
    return rows;
  },
};

export const traps: Trap[] = [
  {
    id: '8.J1-t1',
    title: 'Grubbs na czasach klatki z całej sesji',
    claim: '„Test z nazwiskiem i wartością p jest pewniejszy niż reguła kciuka, więc puszczę go na czasach klatki z całej sesji.”',
    body: `Test Grubbsa zakłada dzwon. Pojedyncze czasy klatki mają długi prawy ogon (zob. 3.12), więc największa klatka często leży dalej, niż pozwala dzwon, i test alarmuje bez żadnej awarii, tym częściej, im więcej danych: przy ${fmtInt(TRAP_N[1])} klatkach w ok. ${fmtPct(REF_FRAMES_30, 0)} światów, przy ${fmtInt(TRAP_N[3])} w ok. ${fmtPct(REF_FRAMES_200, 0)} (zamiast ${fmtPct(ALPHA, 0)}). Na średnich sesji, które mają kształt dzwonu (zob. 6.3), fałszywych alarmów jest ok. ${fmtPct(SESSION_ALARM_REF, 1)}. Normalność danych sprawdza lekcja 8.E4, a wpływ złamanych założeń na fałszywe alarmy — lekcja 7.11.`,
    watch: `Zostaw „pojedyncze klatki” i ${fmtInt(TRAP_N[1])} wartości, puść światy; potem wyłącz przełącznik (średnie sesji) i puść jeszcze raz.`,
    demo: tailDemo,
    fix: { lessonId: '1.6', text: 'Reguły odporne i skala logarytmiczna dla czasów klatki.' },
  },
  {
    id: '8.J1-t2',
    title: 'Dwie dziwne sesje, więc test je tym bardziej złapie',
    claim: '„Dwie dziwne sesje to mocniejszy sygnał niż jedna, więc test je złapie z jeszcze większą pewnością.”',
    body: `Druga podejrzana podnosi średnią i odchylenie, którymi mierzymy pierwszą (maskowanie, lekcja 1.6), a test zakłada tylko jedną. Po dołożeniu sesji ${fmtFixed(EXTRAS[0], 1)} ms G pierwotnej podejrzanej spada z ${fmtFixed(BASE.suspect.g, 2)} do ${fmtFixed(MASK.gOld, 2)}, a wartość p rośnie z ${fmtP(BASE_P)} do ${fmtP(MASK_P)}: „nic nie odstaje”. Odporny wynik z wskazuje obie (${fmtFixed(MASK.robustOld, 2)} i ${fmtFixed(MASK.robustExtra, 2)} przy progu ${fmtNum(ROBUST_LIMIT, 1)}). Usuwanie po jednej i powtarzanie testu nie ratuje sprawy: każda runda zmienia granicę i zwiększa liczbę porównań (zob. 7.8).`,
    watch: 'Przesuń suwak „dodatkowe podejrzane” z 0 na 1 i porównaj G, wartość p i odporny wynik z.',
    demo: maskDemo,
    fix: { lessonId: '1.6', text: 'Reguły odporne na kilka odstających naraz.' },
  },
];
