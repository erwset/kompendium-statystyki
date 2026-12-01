/**
 * Lekcja 8.B6 — pułapki: (1) „Mann–Whitney istotny, więc sesje po są zwykle wolniejsze”, (2) „Brunner–Munzel zawsze trzyma 5%”.
 * Oba pokazy: jeden świat bez efektu (sesje) + akcja „1 000 światów” ze słupkami odsetka fałszywych alarmów.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, ParamDef, Readout, Trap } from '../../engine/types';
import { brunnerMunzel, mannWhitneyU, type TestResult } from '../../stats/htest';
import { ALPHA, DEFAULT_CONFIG, LEVEL, NO_ADVANTAGE, OFFLINE, OFFLINE_WORLDS, RATIOS, STREAM_DATA, STREAM_WORLDS, drawGroups, fastTests, winsOf, type Config, type Data, type Rates } from './model';
import { alarmActors, dataBand, sideOf } from './scene';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const BAND_DATA = { x0: -10, x1: 10, y0: 1.6, y1: 7.0 };
const BAND_ALARMS = { x0: -10, x1: 10, y0: -6.3, y1: 0.5 };
const WORLDS = 1000;
const CHUNK = 100;

interface State {
  cfg: Config;
  data: Data;
  bm: TestResult;
  mw: TestResult;
  worlds: { done: number; rates: Rates } | null;
}

interface DemoOptions {
  intro: string;
  params: ParamDef[];
  cfg(env: Env): Config;
  /** Czy rysować słupek Manna–Whitneya (pułapka 2 pokazuje tylko Brunnera–Munzela). */
  showMw: boolean;
  caption: string;
}

function worldsDemo(o: DemoOptions): Demo<State> {
  return {
    intro: o.intro,
    params: o.params,
    init: (env) => {
      const cfg = o.cfg(env);
      const data = drawGroups(env.rng(STREAM_DATA), cfg);
      return { cfg, data, bm: brunnerMunzel(data.before, data.after, 'two-sided', LEVEL), mw: mannWhitneyU(data.before, data.after), worlds: null };
    },
    view: (s) => {
      const top = dataBand(s.data, { band: BAND_DATA, id: 'pul', names: [`przed: ${fmtInt(s.cfg.nBefore)}`, `po: ${fmtInt(s.cfg.nAfter)}`] });
      const r = s.worlds?.rates ?? null;
      const bars = [
        ...(o.showMw ? [{ key: 'mw', name: 'Mann–Whitney', color: 'neutral' as const, rate: r ? r.mw : null }] : []),
        { key: 'bm', name: 'Brunner–Munzel', color: 'orange' as const, rate: r ? r.bm : null },
      ];
      return {
        camera: CAM,
        actors: [
          ...top.actors,
          ...alarmActors(bars, BAND_ALARMS, { grow: s.worlds ? 1 : 0, scaleMax: 0.2, title: `fałszywe alarmy w ${fmtInt(WORLDS)} światów`, side: sideOf(s.cfg.nBefore, s.cfg.nAfter, s.cfg.ratio), id: 'pul-alarmy' }),
        ],
        caption: o.caption,
      };
    },
    readouts: (s) => {
      const ok = Number.isFinite(s.bm.statistic);
      const wins = winsOf(s.data.before, s.data.after);
      const out: Readout[] = [
        { label: 'szansa przewagi w tym świecie', text: fmtFixed(wins.pHat, 3), value: wins.pHat },
        { label: 'p Manna–Whitneya (ten świat)', text: fmtP(s.mw.pValue), value: s.mw.pValue },
        { label: 'p Brunnera–Munzela (ten świat)', text: ok ? fmtP(s.bm.pValue) : '— (grupy całkowicie rozdzielone)', ...(ok ? { value: s.bm.pValue } : {}) },
      ];
      if (s.worlds) {
        if (o.showMw) out.push({ label: 'fałszywe alarmy Manna–Whitneya', text: fmtPct(s.worlds.rates.mw, 1), value: s.worlds.rates.mw, strong: true });
        out.push({ label: 'fałszywe alarmy Brunnera–Munzela', text: fmtPct(s.worlds.rates.bm, 1), value: s.worlds.rates.bm, strong: true });
      }
      return out;
    },
    actions: [
      {
        id: 'swiaty',
        label: `${fmtInt(WORLDS)} światów bez efektu`,
        run: function* (s, env) {
          const rng = env.rng(STREAM_WORLDS + 3).fork();
          let mw = 0;
          let bm = 0;
          for (let i = 0; i < WORLDS; i++) {
            const d = drawGroups(rng, s.cfg);
            const t = fastTests(d.before, d.after);
            if (t.mwAlarm) mw++;
            if (t.bmAlarm) bm++;
            if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: { done: i + 1, rates: { mw: mw / (i + 1), bm: bm / (i + 1) } } };
          }
          return { ...s, worlds: { done: WORLDS, rates: { mw: mw / WORLDS, bm: bm / WORLDS } } };
        },
        progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
      },
    ],
  };
}

const ratioDemo = worldsDemo({
  intro: `Grupy ${fmtInt(DEFAULT_CONFIG.nBefore)} + ${fmtInt(DEFAULT_CONFIG.nAfter)} sesji, obie z tą samą medianą (efektu nie ma). Wybierz stosunek rozrzutów i puść ${fmtInt(WORLDS)} światów.`,
  params: [{ id: 'ratio', label: 'rozrzut po / rozrzut przed', kind: 'slider', default: DEFAULT_CONFIG.ratio, values: [...RATIOS], format: (v) => fmtNum(v, 1) }],
  cfg: (env) => ({ ...DEFAULT_CONFIG, ratio: Number(env.params.ratio) }),
  showMw: true,
  caption: 'Jeden świat bez efektu: te same mediany, różny rozrzut.',
});

const SMALL_N = OFFLINE.smallN;
const smallDemo = worldsDemo({
  intro: 'Obie grupy mają tyle samo sesji i ten sam rozrzut (założenia Manna–Whitneya stoją). Wybierz liczbę sesji w grupie i puść światy.',
  params: [{ id: 'n', label: 'sesji w każdej grupie', kind: 'slider', default: SMALL_N[0], values: [...SMALL_N, 15, 20], format: (v) => fmtInt(v) }],
  cfg: (env) => ({ ...DEFAULT_CONFIG, nBefore: Number(env.params.n), nAfter: Number(env.params.n), ratio: 1 }),
  showMw: false,
  caption: 'Jeden świat bez efektu: obie grupy z tego samego rozkładu.',
});

const pct = (x: number): string => fmtPct(x, 1);

export const traps: Trap[] = [
  {
    id: '8.B6-t1',
    title: 'Mann–Whitney istotny, więc sesje po są zwykle wolniejsze',
    claim: 'Mann–Whitney wyszedł istotny, więc sesje po zmianie są zwykle wolniejsze.',
    body: `Kusi, bo test Manna–Whitneya (zob. 8.B5) tak właśnie tłumaczyliśmy: istotny wynik to szansa przewagi różna od ${fmtNum(NO_ADVANTAGE, 1)}. Ale ten test zakłada, że w świecie bez efektu obie grupy mają ten sam rozkład. Przy różnych rozrzutach i nierównych grupach alarm może pochodzić z samego rozrzutu, choć szansa przewagi wynosi dokładnie ${fmtNum(NO_ADVANTAGE, 1)}. W długiej symulacji (${fmtInt(OFFLINE_WORLDS)} światów, ${fmtInt(DEFAULT_CONFIG.nBefore)} + ${fmtInt(DEFAULT_CONFIG.nAfter)} sesji) alarmów jest ${OFFLINE.mw.map(pct).join(' → ')} przy stosunku rozrzutów ${RATIOS.map((r) => fmtNum(r, 1)).join(' / ')}, a Brunner–Munzel trzyma się blisko ${fmtPct(ALPHA)} (${OFFLINE.bm.map(pct).join(', ')}). Sam rozrzut jest osobną wiadomością (zob. 8.B14).`,
    watch: 'Zwiększaj stosunek rozrzutów i puszczaj światy: słupek Manna–Whitneya rośnie ponad linię, słupek Brunnera–Munzela stoi przy niej.',
    demo: ratioDemo,
    fix: { lessonId: '8.B5', text: 'Test Manna–Whitneya i jego założenie o takich samych rozkładach.' },
  },
  {
    id: '8.B6-t2',
    title: `Brunner–Munzel zawsze trzyma ${fmtPct(ALPHA)}`,
    claim: `Brunner–Munzel naprawił problem, więc zawsze trzyma ${fmtPct(ALPHA)} fałszywych alarmów.`,
    body: `Kusi, skoro w poprzedniej pułapce trzymał się blisko ${fmtPct(ALPHA)}. Ale jego wartość p pochodzi z przybliżenia rozkładem t, a to przybliżenie potrzebuje kilku sesji w każdej grupie. Przy ${fmtInt(SMALL_N[0])} + ${fmtInt(SMALL_N[0])} sesjach i równych rozrzutach fałszywych alarmów jest około ${pct(OFFLINE.smallBm[0])}, przy ${fmtInt(SMALL_N[2])} + ${fmtInt(SMALL_N[2])} — ${pct(OFFLINE.smallBm[2])} (długa symulacja, ${fmtInt(OFFLINE_WORLDS)} światów). Przy bardzo małych grupach lepsza jest wersja permutacyjna: tasowanie etykiet i liczenie miary Brunnera–Munzela od nowa.`,
    watch: `Ustaw ${fmtInt(SMALL_N[0])} sesji w grupie i puść światy: słupek zwykle wychodzi ponad linię ${fmtPct(ALPHA)}; przy większych grupach wraca blisko niej.`,
    demo: smallDemo,
    fix: { lessonId: '8.B1', text: 'Wersja permutacyjna: tasowanie etykiet.' },
  },
];
