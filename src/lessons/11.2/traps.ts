import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import {
  DAYS, DEPLOY, LINE_PLAIN, LINE_PLAIN_POST, LINE_RHYTHM, LINE_RHYTHM_POST, OBSERVED, PLAIN_LEVEL, PLAIN_MEAN_SINCE, PLAIN_SLOPE, POST_MEAN, PRE_MEAN,
  STREAM_TRAP, TRAP_RUNS, TRAP_WEEKS, WEEK, r2, type TrapWorld, trapWorld,
} from './model';
import { F_TRAP, domainOf, flatScene } from './scene';

const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;

// ── pułapka 1: ostatni tydzień przed ──
interface WeekState { tw: TrapWorld; worst: boolean; runs: number[] }
const nanOutside = (y: readonly number[], a: number, b: number, v?: number): number[] => y.map((x, t) => (t >= a && t < b ? (v ?? x) : NaN));
const weekDemo: Demo<WeekState> = {
  params: [{ id: 'worst', label: 'Wdrożenie po najgorszym tygodniu', kind: 'toggle', default: false, help: `Data wdrożenia: dzień po tygodniu (spośród tygodni ${fmtInt(TRAP_WEEKS[0])}–${fmtInt(TRAP_WEEKS[TRAP_WEEKS.length - 1])}) z najdłuższą średnią klatką.` }],
  init: (env) => { const worst = env.params.worst === true; return { tw: trapWorld(env.rng(STREAM_TRAP), worst), worst, runs: [] }; },
  view: (s) => {
    const { y, deploy } = s.tw, lw = mean(y.slice(deploy - WEEK, deploy)), fw = mean(y.slice(deploy, deploy + WEEK));
    const domain = domainOf(y);
    return flatScene({
      f: F_TRAP, n: DAYS, deploy, domain,
      lines: [
        { key: 'przed', values: nanOutside(y, 0, deploy), color: 'blue' },
        { key: 'po', values: nanOutside(y, deploy, DAYS), color: 'orange' },
        { key: 'tydz-przed', values: nanOutside(y, deploy - WEEK, deploy, lw), color: 'blue', width: 3 },
        { key: 'zast', values: nanOutside(y, deploy, deploy + WEEK, lw), color: 'accent', width: 3, dashed: true },
        { key: 'tydz-po', values: nanOutside(y, deploy, deploy + WEEK, fw), color: 'orange', width: 3 },
      ],
      windows: [{ key: 'przed', from: deploy - WEEK, to: deploy, color: 'blue' }, { key: 'po', from: deploy, to: deploy + WEEK, color: 'orange' }],
      caption: `Build bez żadnego efektu. ${s.worst ? 'Wdrożenie zaplanowane po tygodniu z najdłuższą klatką.' : `Wdrożenie w stałym dniu ${fmtInt(DEPLOY)}.`} Przerywana: zastępstwo „ostatni tydzień”.`,
    });
  },
  readouts: (s) => {
    const out = [{ label: 'efekt z zastępstwa „ostatni tydzień” (ten szereg)', text: ms2(s.tw.effect), value: s.tw.effect, tag: 'zastepstwo' }];
    if (s.runs.length > 0) {
      const m = mean(s.runs);
      out.push({ label: `średnio w ${fmtInt(s.runs.length)} szeregach (prawdziwy efekt: 0)`, text: ms2(m), value: m, tag: 'zastepstwo' });
    }
    return out;
  },
  actions: [{
    id: 'sto', label: `${fmtInt(TRAP_RUNS)} szeregów`,
    *run(s, env) {
      const r = env.rng(STREAM_TRAP + 10), runs: number[] = [];
      for (let i = 0; i < TRAP_RUNS; i++) {
        runs.push(trapWorld(r.fork(), s.worst).effect);
        if ((i + 1) % 10 === 0 && i + 1 < TRAP_RUNS) yield { ...s, runs: [...runs] };
      }
      return { ...s, runs };
    },
    progress: (s) => s.runs.length / TRAP_RUNS,
  }],
};

// ── pułapka 2: trzy modele świata bez zmiany ──
type ModelId = 'bez' | 'z' | 'srednia';
const MODEL_LABELS: Record<ModelId, string> = { bez: 'przedłużona linia bez rytmu', z: 'przedłużona linia z rytmem', srednia: 'sama średnia sprzed wdrożenia' };
const modelLine = (m: ModelId): readonly number[] => (m === 'bez' ? LINE_PLAIN : m === 'z' ? LINE_RHYTHM : OBSERVED.map((_, t) => (t < DEPLOY ? NaN : PRE_MEAN)));
const modelPost = (m: ModelId): number => (m === 'bez' ? LINE_PLAIN_POST : m === 'z' ? LINE_RHYTHM_POST : PRE_MEAN);
export const modelEffect = (m: ModelId): number => r2(r2(POST_MEAN) - r2(modelPost(m)));
const DOMAIN2 = domainOf(OBSERVED, LINE_PLAIN, LINE_RHYTHM);
const modelDemo: Demo<{ m: ModelId }> = {
  params: [{ id: 'm', label: 'Model świata bez zmiany', kind: 'choice', default: 'z', options: (Object.keys(MODEL_LABELS) as ModelId[]).map((value) => ({ value, label: MODEL_LABELS[value] })) }],
  init: (env) => ({ m: String(env.params.m) as ModelId }),
  view: (s) => flatScene({
    f: F_TRAP, n: DAYS, deploy: DEPLOY, domain: DOMAIN2,
    lines: [
      { key: 'przed', values: nanOutside(OBSERVED, 0, DEPLOY), color: 'blue' },
      { key: 'po', values: nanOutside(OBSERVED, DEPLOY, DAYS), color: 'orange' },
      { key: 'model', values: modelLine(s.m), color: 'accent', width: 3, dashed: true },
    ],
    caption: `Przerywana: ${MODEL_LABELS[s.m]}. Te same dane, inne założenie, inna linia.`,
  }),
  formulas: (s) => [{
    result: { label: 'średni efekt po wdrożeniu', value: modelEffect(s.m), text: fmtFixed(modelEffect(s.m), 2), tag: 'zastepstwo' },
    expr: [{ label: 'średnia po', value: r2(POST_MEAN), text: fmtFixed(POST_MEAN, 2), tag: 'po' }, '−', { label: `średnia linii po wdrożeniu: ${MODEL_LABELS[s.m]}`, value: r2(modelPost(s.m)), text: fmtFixed(modelPost(s.m), 2), tag: 'zastepstwo' }],
  }],
};
const LEVEL = r2(PLAIN_LEVEL), SLOPE = Math.round(PLAIN_SLOPE * 1000) / 1000;
const PLAIN_SUM = r2(LEVEL + SLOPE * PLAIN_MEAN_SINCE);

export const traps: Trap[] = [
  {
    id: 'ostatni-tydzien', title: 'Ostatni tydzień jako świat bez zmiany',
    claim: '„Ostatni tydzień przed jest tuż obok, więc to prawie świat bez zmiany.”',
    body: `Kusi, bo krótkie okno ogranicza wpływ trendu. Ale pojedynczy tydzień niesie własny szum, a wdrożenia często planuje się po słabym tygodniu, gdy problem najbardziej boli. Taki tydzień był wysoko po części przypadkiem, więc następny i tak wypadnie niżej (regresja do średniej). Zastępstwo „ostatni tydzień” dopisze tę naturalną poprawę buildowi.`,
    watch: `Szereg nie ma żadnego efektu buildu. Kliknij „${fmtInt(TRAP_RUNS)} szeregów” przy wyłączonym przełączniku, a potem włącz „Wdrożenie po najgorszym tygodniu” i kliknij jeszcze raz. Porównaj średnie. Przy stałej dacie zastępstwo myli się tylko o trend z jednego tygodnia. Po najgorszym tygodniu pokazuje wyraźnie większą poprawę, której nie ma.`,
    demo: weekDemo,
    fix: { lessonId: '11.4', text: 'moment wdrożenia wybrany po złym okresie' },
  },
  {
    id: 'pewna-prognoza', title: 'Prognoza z modelu jako pewny świat bez zmiany',
    claim: '„Mam świat bez zmiany: to prognoza z modelu. Efekt jest pewny.”',
    body: `Kusi, bo linia wygląda jak dane. Ale zastępstwo jest szacunkiem z niepewnością i z założeniem, na przykład „bez buildu trend trwałby dalej”. Inny, równie rozsądny model daje inną linię i inny efekt. Na tych samych danych: ${MODEL_LABELS.bez} daje średni efekt ${ms2(modelEffect('bez'))}, ${MODEL_LABELS.z} ${ms2(modelEffect('z'))}, ${MODEL_LABELS.srednia} ${ms2(modelEffect('srednia'))}. W modelu bez rytmu efekt zmienia się z czasem: skok ${fmtFixed(LEVEL, 2)} ms i zmiana nachylenia ${fmtSigned(SLOPE, 3)} ms dziennie; średnio ${fmtCount(PLAIN_MEAN_SINCE, 'dzień', 'dni', 'dni')} od zmiany, więc ${fmtFixed(LEVEL, 2)} + ${fmtNum(SLOPE, 3)} × ${fmtNum(PLAIN_MEAN_SINCE)} = ${fmtFixed(PLAIN_SUM, 2)} ms.`,
    watch: 'Przełączaj model świata bez zmiany i patrz, jak przesuwa się przerywana linia i jak zmienia się średni efekt we wzorze. Dane się nie zmieniają.',
    demo: modelDemo,
    fix: { lessonId: '11.7', text: 'przedział dla efektu z przedłużonej linii' },
  },
];
