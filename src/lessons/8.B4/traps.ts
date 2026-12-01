/**
 * Lekcja 8.B4 — pułapki: (1) „najpierw sprawdzę równość wariancji, potem wybiorę test t”,
 * (2) „Student alarmuje rzadziej, więc jest bezpieczniejszy”. Liczby w tekstach — z tych samych światów co w krokach (model.ts).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import { studentTTest, welchTTest } from '../../stats/htest';
import { ALPHA, BIT, EFFECT, FIXED, MEAN_BEFORE, countBit, drawMasks, fixedWorlds, rateBit, type Data, type FixedKey, type WorldCfg } from './model';
import { dataBand, effectText, groupsSentence, groupsText, rateBars, type RateRow } from './scene';

const WORLDS = 3000;
const CHUNK = 100;
const STREAM_DATA_TRAP = 11;
const STREAM_WORLDS = 12;
const CAM = flatCamera(22, 12, [0, 0, 0]);
const DATA_BAND = { x0: -10, x1: 10, y0: 2.8, y1: 6.7 };
const BARS_BAND = { x0: -10, x1: 10, y0: -6.4, y1: 1.7 };

interface Counts {
  done: number;
  student: number;
  welch: number;
  detect: number;
  two: number;
}
interface TrapState {
  cfg: WorldCfg;
  data: Data;
  worlds: Counts | null;
}

function oneWorld(cfg: WorldCfg, env: Env): Data {
  const rng = env.rng(STREAM_DATA_TRAP);
  return {
    before: Array.from({ length: cfg.n1 }, () => MEAN_BEFORE + cfg.sd1 * rng.normal()),
    after: Array.from({ length: cfg.n2 }, () => MEAN_BEFORE + cfg.effect + cfg.sd2 * rng.normal()),
  };
}

/** Demo na jednym układzie światów: dane jednego świata u góry, słupki odsetków alarmów (po akcji) u dołu. */
function worldsDemo(mode: 'procedura' | 'moc'): Demo<TrapState> {
  const bf = mode === 'procedura';
  const cfgOf = (env: Env): WorldCfg => {
    if (bf) return FIXED.pulapka.cfg;
    return env.params.uklad === 'zamiana' ? FIXED.zamianaMoc.cfg : FIXED.glownyMoc.cfg;
  };
  const d: Demo<TrapState> = {
    intro: bf
      ? `Świat bez efektu: obie grupy z tego samego rozkładu, ale o różnych rozrzutach. Puść ${fmtInt(WORLDS)} światów: w każdym liczymy Welcha, Studenta i procedurę „najpierw wstępny test równości rozrzutów, potem Student albo Welch”.`
      : `Prawdziwy efekt ${fmtNum(EFFECT, 1)} ms jest w danych. Wybierz układ grup i puść ${fmtInt(WORLDS)} światów: słupki pokażą moc, czyli w ilu badaniach test ten efekt wykrywa.`,
    params: bf
      ? []
      : [
          {
            id: 'uklad',
            label: 'układ grup',
            kind: 'choice',
            default: 'glowny',
            options: [
              { value: 'glowny', label: `jak w danych: ${fmtInt(FIXED.glownyMoc.cfg.n1)} (odch. ${fmtNum(FIXED.glownyMoc.cfg.sd1, 0)}) + ${fmtInt(FIXED.glownyMoc.cfg.n2)} (odch. ${fmtNum(FIXED.glownyMoc.cfg.sd2, 0)})` },
              { value: 'zamiana', label: `zamiana: ${fmtInt(FIXED.zamianaMoc.cfg.n1)} (odch. ${fmtNum(FIXED.zamianaMoc.cfg.sd1, 0)}) + ${fmtInt(FIXED.zamianaMoc.cfg.n2)} (odch. ${fmtNum(FIXED.zamianaMoc.cfg.sd2, 0)})` },
            ],
          },
        ],
    init: (env) => {
      const cfg = cfgOf(env);
      return { cfg, data: oneWorld(cfg, env), worlds: null };
    },
    view: (s) => {
      const w = s.worlds;
      const k = Math.max(1, w?.done ?? 1);
      const rows: RateRow[] = bf
        ? [
            { name: 'Welch', rate: (w?.welch ?? 0) / k, color: 'orange', outline: true },
            { name: 'procedura dwuetapowa', rate: (w?.two ?? 0) / k, color: 'accent' },
            { name: 'Student', rate: (w?.student ?? 0) / k, color: 'neutral' },
          ]
        : [
            { name: 'Student', rate: (w?.student ?? 0) / k, color: 'neutral' },
            { name: 'Welch', rate: (w?.welch ?? 0) / k, color: 'orange', outline: true },
          ];
      return {
        camera: CAM,
        actors: [
          ...dataBand(s.data.before, s.data.after, { marks: true, band: DATA_BAND, id: 'pul' }),
          ...rateBars({
            id: 'pul-swiaty',
            band: BARS_BAND,
            rows,
            domain: bf ? [0, 12] : [0, 100],
            axisTitle: `odsetek światów z p poniżej ${fmtPct(ALPHA, 0)} — ${bf ? 'fałszywe alarmy' : 'moc'}${w ? `, ${fmtInt(w.done)} światów` : ''}`,
            head: `${groupsText(s.cfg)}; ${effectText(s.cfg.effect)}`,
            opacity: w ? 1 : 0,
            ref: bf ? ALPHA * 100 : null,
            nameW: bf ? 6.2 : 2.9,
            pitch: bf ? 1.5 : 2,
            thick: bf ? 0.9 : 1.2,
            extra: bf && w ? { text: `wstępny test wykrył różnicę rozrzutów w ${fmtPct(w.detect / k, 0)} światów`, opacity: 1 } : undefined,
          }),
        ],
        caption: bf ? 'Jeden świat bez efektu u góry; odsetki alarmów z wielu światów u dołu.' : 'Jeden świat z prawdziwym efektem u góry; moc z wielu światów u dołu.',
      };
    },
    readouts: (s) => {
      const st = studentTTest(s.data.before, s.data.after);
      const we = welchTTest(s.data.before, s.data.after);
      const out: Readout[] = [
        { label: 'p Studenta (ten świat)', text: fmtP(st.pValue) },
        { label: 'p Welcha (ten świat)', text: fmtP(we.pValue) },
      ];
      if (s.worlds) {
        const k = Math.max(1, s.worlds.done);
        const what = bf ? 'fałszywe alarmy' : 'moc';
        out.push({ label: `${what} Studenta`, text: fmtPct(s.worlds.student / k, 1), value: s.worlds.student / k }, { label: `${what} Welcha`, text: fmtPct(s.worlds.welch / k, 1), value: s.worlds.welch / k });
        if (bf) out.push({ label: 'fałszywe alarmy procedury dwuetapowej', text: fmtPct(s.worlds.two / k, 1), value: s.worlds.two / k }, { label: 'wstępny test wykrył różnicę rozrzutów', text: fmtPct(s.worlds.detect / k, 0), value: s.worlds.detect / k });
      }
      return out;
    },
    actions: [
      {
        id: 'swiaty',
        label: `${fmtInt(WORLDS)} światów`,
        run: function* (s, env) {
          const rng = env.rng(STREAM_WORLDS);
          let w: Counts = { done: 0, student: 0, welch: 0, detect: 0, two: 0 };
          while (w.done < WORLDS) {
            const m = drawMasks(s.cfg, rng, CHUNK, bf);
            w = { done: w.done + CHUNK, student: w.student + countBit(m, BIT.student), welch: w.welch + countBit(m, BIT.welch), detect: w.detect + countBit(m, BIT.detect), two: w.two + countBit(m, BIT.twoStage) };
            if (w.done < WORLDS) yield { ...s, worlds: w };
          }
          return { ...s, worlds: w };
        },
        progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
      },
    ],
  };
  return d;
}

const r = (key: FixedKey, bit: number): number => rateBit(fixedWorlds(key), bit);

export const traps: Trap[] = [
  {
    id: '8.B4-t1',
    title: 'Najpierw sprawdzę równość wariancji',
    claim: 'Najpierw wstępnym testem sprawdzę, czy rozrzuty są równe, a potem wybiorę test t.',
    body: `Kusi, bo tak wygląda w wielu podręcznikach i kreatorach. Błąd: wstępny test równości rozrzutów przy kilkudziesięciu sesjach często nie wykrywa różnicy. W symulacji ${fmtInt(fixedWorlds('pulapka').length)} światów (${groupsSentence(FIXED.pulapka.cfg)}) wykrył ją w ${fmtPct(r('pulapka', BIT.detect), 0)} światów, więc procedura i tak często wybiera Studenta. Do tego dokłada drugą decyzję na tych samych danych (zob. 7.9). Fałszywe alarmy bez efektu: Welch zawsze ${fmtPct(r('pulapka', BIT.welch), 1)}, procedura dwuetapowa ${fmtPct(r('pulapka', BIT.twoStage), 1)}, Student zawsze ${fmtPct(r('pulapka', BIT.student), 1)}. Zwykły Welch jest prostszy i uczciwszy.`,
    watch: 'Puść światy i porównaj trzy słupki oraz odsetek światów, w których wstępny test wykrył różnicę rozrzutów.',
    demo: worldsDemo('procedura'),
    fix: { lessonId: '8.B14', text: 'Test równości rozrzutów, gdy rozrzut jest pytaniem, a nie bramką.' },
  },
  {
    id: '8.B4-t2',
    title: 'Mniej alarmów znaczy bezpieczniej',
    claim: 'Student alarmuje rzadziej, więc jest ostrożniejszy i bezpieczniejszy.',
    body: `Kusi, bo mniej alarmów wygląda jak ostrożność. Błąd: gdy duża grupa ma duży rozrzut (${groupsSentence(FIXED.zamiana.cfg)}), Student zawyża szum. W symulacji alarmuje wtedy w ${fmtPct(r('zamiana', BIT.student), 1)} światów bez efektu zamiast w ${fmtPct(ALPHA, 0)}, ale razem z fałszywymi alarmami gubi prawdziwe: poprawę o ${fmtFixed(Math.abs(EFFECT), 1)} ms wykrywa w ${fmtPct(r('zamianaMoc', BIT.student), 0)} badań, a Welch w ${fmtPct(r('zamianaMoc', BIT.welch), 0)} (zob. 7.3). Ostrożność, która nie odróżnia fałszywego od prawdziwego, to po prostu mniejsza moc; rzeczywisty odsetek fałszywych alarmów trzeba zawsze czytać razem z nią (zob. 7.11).`,
    watch: `Ustaw układ „zamiana” i puść światy: Welch wykrywa poprawę częściej. Potem wróć do układu „jak w danych”: tu Student wykrywa ją częściej, ale tylko dlatego, że bez efektu też alarmuje za często (${fmtPct(r('glowny', BIT.student), 0)} zamiast ${fmtPct(ALPHA, 0)}, krok 4). Taka „moc” jest kupiona fałszywymi alarmami.`,
    demo: worldsDemo('moc'),
    fix: { lessonId: '7.3', text: 'Dwa rodzaje błędów i moc testu.' },
  },
];
