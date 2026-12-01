/**
 * Lekcja 8.G5 — pułapka 1: „ADF nie odrzucił, więc szereg błądzi”. Szeregi pokazu są STACJONARNE (stały poziom, pamięć szumu 0,5 / 0,8 / 0,9);
 * akcja liczy, w ilu z 1 000 takich szeregów ADF mimo to nie odrzuca błądzenia.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { ALPHA, EMPTY_RATES, LEVEL, STREAM_TRAP, STREAM_WORLDS, TRAP_DAYS, TRAP_MEMORIES, TRAP_WORLDS, addWorld, decide, decideFast, share, stationary, type Decision, type Rates } from './model';
import { seriesChart, tablePText } from './scene';

const BAND = { x0: -7.4, x1: 9.8, y0: -3.2, y1: 3.0 };
const CHUNK = 100;

interface State {
  memory: number;
  y: number[];
  d: Decision;
  worlds: Rates | null;
}

const memoryText = (v: number): string => fmtFixed(v, 2);

const demo: Demo<State> = {
  intro: `Szeregi z ${fmtInt(TRAP_DAYS)} dni, które NA PEWNO mają stały poziom ${fmtInt(LEVEL)} ms i do niego wracają; zmienia się tylko pamięć szumu (jak wolno wychylenie wraca). Ustaw pamięć i uruchom akcję „${fmtInt(TRAP_WORLDS)} szeregów”: pokaże, jak często ADF mimo to nie odrzuca błądzenia.`,
  params: [{ id: 'memory', label: 'pamięć szumu', kind: 'slider', default: TRAP_MEMORIES[0], min: TRAP_MEMORIES[0], max: TRAP_MEMORIES[TRAP_MEMORIES.length - 1], values: TRAP_MEMORIES, format: memoryText, help: 'Jaka część wczorajszego wychylenia zostaje dziś.' }],
  init: (env) => {
    const memory = Number(env.params.memory);
    const y = stationary(TRAP_DAYS, memory, env.rng(STREAM_TRAP));
    return { memory, y, d: decide(y, 'c'), worlds: null };
  },
  view: (st) => {
    const lo = Math.min(...st.y);
    const hi = Math.max(...st.y);
    const r = Math.max(hi - lo, 1);
    const labels: LabelItem[] = [{ key: 'v', pos: [BAND.x0, BAND.y1 + 0.9, 0], text: `ADF: ${st.d.adfRejects ? 'odrzuca błądzenie' : 'nie odrzuca błądzenia'} (${tablePText(st.d.adf)})`, style: 'value', color: 'accent', anchor: 'left' }];
    if (st.worlds) labels.push({ key: 'w', pos: [BAND.x1, BAND.y1 + 0.2, 0], text: `${fmtInt(st.worlds.done)} szeregów: ADF nie odrzuca w ${fmtPct(1 - share(st.worlds.adfRejects, st.worlds.done), 1)}`, style: 'value', anchor: 'right' });
    return {
      camera: flatCamera(22, 12, [0, 0, 0]),
      actors: [
        ...seriesChart({ id: 't1', values: st.y, band: { x0: BAND.x0, x1: BAND.x1, y0: BAND.y0, y1: BAND.y1 - 0.6 }, domain: [lo - 0.08 * r, hi + 0.08 * r], yTitle: 'czas klatki (ms)', xTitle: 'dzień', dot: 0.15 }),
        { kind: 'labels', id: 't1-opis', items: labels },
      ],
      caption: 'Szereg stacjonarny z pamięcią szumu; przerywana linia to jego średnia.',
    };
  },
  readouts: (st) => {
    const out: Readout[] = [
      { label: 'tau ADF', text: fmtFixed(st.d.adf.statistic, 2), value: st.d.adf.statistic, strong: true },
      { label: 'ADF: wartość p z tablicy', text: tablePText(st.d.adf) },
      { label: 'η KPSS', text: fmtFixed(st.d.kpss.statistic, 3), value: st.d.kpss.statistic },
    ];
    if (st.worlds) {
      const miss = 1 - share(st.worlds.adfRejects, st.worlds.done);
      out.push({ label: `ADF nie odrzuca (p ≥ ${fmtFixed(ALPHA, 2)})`, text: fmtPct(miss, 1), value: miss, strong: true });
      out.push({ label: `KPSS odrzuca stały poziom (p < ${fmtFixed(ALPHA, 2)})`, text: fmtPct(share(st.worlds.kpssRejects, st.worlds.done), 1), value: share(st.worlds.kpssRejects, st.worlds.done) });
    }
    return out;
  },
  actions: [
    {
      id: 'szeregi',
      label: `${fmtInt(TRAP_WORLDS)} szeregów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = EMPTY_RATES;
        for (let i = 0; i < TRAP_WORLDS; i++) {
          w = addWorld(w, decideFast(stationary(TRAP_DAYS, st.memory, rng.fork()), 'c'));
          if ((i + 1) % CHUNK === 0 && i + 1 < TRAP_WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / TRAP_WORLDS : 0),
    },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.G5-t1',
    title: 'ADF nie odrzucił, więc szereg błądzi',
    claim: '„ADF nie odrzucił błądzenia, więc ten szereg błądzi.”',
    body: `Brak odrzucenia to brak dowodu, a nie potwierdzenie błądzenia (zob. 7.12). Przy ${fmtInt(TRAP_DAYS)} dniach ADF słabo odróżnia szereg błądzący od stacjonarnego z długą pamięcią: gdy wychylenie wraca powoli, w tak krótkim szeregu nie widać powrotu. Szeregi w pokazie na pewno mają stały poziom, a mimo to im dłuższa pamięć szumu, tym częściej ADF „nie odrzuca”. Czytaj ADF razem z KPSS i z wykresem; przy krótkich szeregach traktuj wynik jako wskazówkę.`,
    watch: `Ustaw pamięć szumu na ${memoryText(TRAP_MEMORIES[0])}, ${memoryText(TRAP_MEMORIES[1])} i ${memoryText(TRAP_MEMORIES[2])} i za każdym razem uruchom akcję „${fmtInt(TRAP_WORLDS)} szeregów”: odsetek, w którym ADF nie odrzuca, rośnie, choć wszystkie szeregi są stacjonarne. Zmień ziarno (pole „Ziarno” pod sceną), żeby zobaczyć inne szeregi.`,
    demo,
    fix: { lessonId: '7.3', text: 'Moc testu: kiedy test nie ma szans nic zobaczyć.' },
  },
];
