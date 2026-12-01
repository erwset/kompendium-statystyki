/**
 * Lekcja 3.17 — Mieszanki. Stan = faza + surowe dane z generatora (1 000 sesji Areny, tryb 'exact')
 * + ustawienia suwaków kroku 4. Liczby kroków idą ze wzorów (model.ts), zdania „w tej próbie” — z danych.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import { percentile } from '../../stats/describe';
import {
  ABOVE_AVG, ARENA, BELL_Z, BETWEEN, BIN, BOUNDARY, BUDGET, DEFAULT_SEED_M, DIFF, DOMAIN, H_STRONG, H_WEAK, HEIGHT_X, M_STRONG, M_WEAK, MEAN, MISS, N, P95,
  Q_AVG, Q_BELL, Q_MIX, Q_STRONG, Q_WEAK, SD, SESSION_X, SF_BELL, SF_MIX, SF_STRONG, SF_WEAK, SLOW, TAIL, TAIL_BELL, TAIL_MIX, TOTAL_SD, TWO_HUMPS_ARENA, VAR,
  W_WEAK, WEAK_PART, WITHIN, budgetVerdict, count, dataSplit, drawArena, humps, mixQuantile, mixSf, rnd, twoGroups, valleyVerdict, type Data,
} from './model';
import { COLOR_NOTE, mainScene, ms1, ms2, pct1, term, type Falling, type MainView } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export const STEP_ORDER = ['maszyna', 'krzywa', 'wariancja', 'garby', 'budzet', 'czyje', 'percentyle', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
const krok = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface State {
  /** Ile kroków za nami (0 = start). */
  phase: number;
  data: Data | null;
  color: boolean;
  diff: number;
  w: number;
}

// ───────────────────────────── napisy stałe ─────────────────────────────

const T_W = fmtNum(W_WEAK);
const T_WS = fmtNum(1 - W_WEAK);
const T_MW = fmtNum(M_WEAK);
const T_MS = fmtNum(M_STRONG);
const T_SD = fmtNum(SD);
const T_N = fmtInt(N);
const T_B = fmtInt(BUDGET);
const T_MEAN = fmtNum(MEAN, 1);
const T_TSD = fmtFixed(TOTAL_SD, 2);
const T_WITHIN = fmtNum(WITHIN, 2);
const T_BETWEEN = fmtFixed(BETWEEN, 2);
const T_VAR = fmtFixed(VAR, 2);
const T_DIFF = fmtNum(DIFF);
const T_SFW = fmtFixed(SF_WEAK, 3);
const T_SFS = fmtFixed(SF_STRONG, 4);
const T_SFM = fmtFixed(SF_MIX, 3);
const T_SFB = fmtFixed(SF_BELL, 3);
const T_PART = fmtFixed(WEAK_PART, 4);
const T_QW = fmtFixed(Q_WEAK, 1);
const T_QS = fmtFixed(Q_STRONG, 1);
const T_QA = fmtFixed(Q_AVG, 1);
const T_QM = fmtFixed(Q_MIX, 1);
const T_BND = fmtFixed(BOUNDARY, 1);
const hWeak = (x: number): number => H_WEAK(x);
const hStrong = (x: number): number => H_STRONG(x);
const MIX_H = rnd(W_WEAK * hWeak(HEIGHT_X) + (1 - W_WEAK) * hStrong(HEIGHT_X), 4);
/** Wysokości krzywych w czasie sesji, pokazane z 4 miejscami; liczniki liczone z pokazanych wysokości. */
const H_W_X = rnd(hWeak(SESSION_X), 4);
const H_S_X = rnd(hStrong(SESSION_X), 4);
const NUM_W = W_WEAK * H_W_X;
const NUM_S = (1 - W_WEAK) * H_S_X;
const RESP = NUM_W / (NUM_W + NUM_S);
const P_WEAK_ABOVE = WEAK_PART / SF_MIX;

// ───────────────────────────── stan i obraz ─────────────────────────────

const setup = (_env: Env): State => ({ phase: 0, data: null, color: false, diff: DIFF, w: 0.5 });

function viewOf(s: State, extra: Partial<MainView> = {}): SceneSpec {
  const base: MainView = { data: s.data, shown: s.data ? N : 0, color: false, mix: null, bell: false, budget: false, cdf: null, caption: '' };
  const id = s.phase === 0 ? null : STEP_ORDER[s.phase - 1];
  let v: MainView;
  switch (id) {
    case null:
      v = { ...base, caption: 'Maszyna czeka. Histogram z prawej jest pusty.' };
      break;
    case 'maszyna':
      v = { ...base, caption: `Każdy klocek to jedna sesja. Klocki są szare: w tabeli nie ma kolumny ze sprzętem.` };
      break;
    case 'krzywa':
      v = { ...base, color: s.color, mix: ARENA, caption: `Cienkie krzywe: dzwon grupy × waga. Gruba: ich suma.${s.color ? ` ${COLOR_NOTE}` : ''}` };
      break;
    case 'wariancja':
      v = { ...base, color: s.color, mix: ARENA, bell: true, caption: `Przerywana krzywa: jeden dzwon o średniej ${T_MEAN} ms i odchyleniu ${T_TSD} ms.${s.color ? ` ${COLOR_NOTE}` : ''}` };
      break;
    case 'garby': {
      const h = humps(twoGroups(s.w, s.diff));
      v = { ...base, data: null, shown: 0, mix: twoGroups(s.w, s.diff), note: h >= 2 ? 'dwa garby' : 'jeden garb', caption: 'Same krzywe, bez danych. Suwaki zmieniają różnicę środków i udział słabego.' };
      break;
    }
    case 'budzet':
      v = { ...base, mix: ARENA, bell: true, budget: true, caption: `Podświetlone pole: sesje powyżej budżetu ${T_B} ms.` };
      break;
    case 'czyje':
      v = { ...base, color: true, mix: ARENA, budget: true, markers: [{ key: 'granica', x: BOUNDARY, color: 'muted', dashed: true, text: `po równo ${ms1(BOUNDARY)}`, anchor: 'right', row: 1 }], caption: `Przerywana kreska: granica, przy której szansa słabego = szansa mocnego. ${COLOR_NOTE}` };
      break;
    case 'percentyle':
      v = {
        ...base, color: true, mix: ARENA,
        cdf: { markers: [{ key: 'srednia', x: Q_AVG, color: 'muted', dashed: true, text: `średnia p95: ${fmtFixed(Q_AVG, 1)}`, anchor: 'right' }, { key: 'p95', x: Q_MIX, color: 'ink', text: `p95 = ${ms1(Q_MIX)}` }] },
        caption: `Pod histogramem dystrybuanty: słaby, mocny i gruba krzywa całości. p95 czytamy tam, gdzie krzywa całości przecina ${fmtNum(P95)}.`,
      };
      break;
    default:
      v = { ...base, color: true, mix: ARENA, bell: true, budget: true, caption: COLOR_NOTE };
  }
  return mainScene({ ...v, ...extra });
}
const view = (s: State): SceneSpec => viewOf(s);

// ───────────────────────────── animacja kroku 1 ─────────────────────────────

const SLOW_END = 0.75;
/** Miejsce wskaźnika na pasku dla sesji i (stałe, nie losowe — wskaźnik tylko pokazuje wybraną grupę). */
const pickOf = (i: number, g: number): number => {
  const u = 0.15 + 0.7 * ((i * 0.618034) % 1);
  return g === 0 ? u * W_WEAK : W_WEAK + u * (1 - W_WEAK);
};
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1 || !next.data) return view(next);
  const d = next.data;
  const describe = (i: number): string => `sesja ${fmtInt(i + 1)}: ${d.hw[i] === 0 ? 'słaby' : 'mocny'}, ${ms1(d.values[i])}`;
  if (t < SLOW_END) {
    const pos = (t / SLOW_END) * SLOW;
    const i = Math.min(SLOW - 1, Math.floor(pos));
    const bin = Math.floor((d.values[i] - DOMAIN[0]) / BIN);
    const under = count(d.values.slice(0, i), (v) => Math.floor((v - DOMAIN[0]) / BIN) === bin);
    const falling: Falling = { value: d.values[i], group: d.hw[i], t: pos - i, under, pick: pickOf(i, d.hw[i]) };
    return viewOf({ ...next, phase: 1 }, { shown: i, falling, ...(i > 0 ? { last: describe(i - 1) } : {}) });
  }
  const shown = SLOW + Math.round(ease((t - SLOW_END) / (1 - SLOW_END)) * (N - SLOW));
  return viewOf({ ...next, phase: 1 }, { shown, last: `${fmtCount(shown, 'sesja', 'sesje', 'sesji')} na histogramie` });
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_VALLEY = '3.17-p-dolina';
const predictValley: PredictTask = {
  kind: 'predykcja', id: PREDICT_VALLEY, title: 'kiedy pojawia się dolina',
  prompt: `Dwie grupy po równo, w każdej odchylenie ${T_SD} ms. **Od jakiej różnicy środków grup krzywa całości dostaje dolinę między dwoma garbami?** Wpisz liczbę w ms.`,
  input: { type: 'number', min: 0, max: 20, step: 0.1, unit: 'ms' },
  hints: ['Przy bardzo małej różnicy dwa dzwony zlewają się w jeden szerszy.', 'Porównaj różnicę środków z odchyleniem jednej grupy.', `Dolina pojawia się, gdy środki dzieli ponad 2 odchylenia grupy: 2 × ${T_SD} = ${fmtNum(2 * SD)} ms.`],
  explanation: `Przy równych udziałach i równych odchyleniach dolina pojawia się, gdy różnica środków przekracza 2 odchylenia grupy, tu ${fmtNum(2 * SD)} ms.`,
  reveal: (answer) => {
    const verdict = valleyVerdict(Number(answer));
    const comment =
      Number(answer) <= 2.5
        ? 'Myśl „każda różnica daje dwa garby” nie działa: przy różnicy mniejszej niż 2 odchylenia grupy dwa dzwony zlewają się w jeden szeroki garb.'
        : verdict === 'trafione'
          ? 'Dobrze: dwa odchylenia grupy to próg doliny.'
          : 'Próg to 2 odchylenia grupy. Sprawdź suwakiem „Różnica środków” w tym kroku.';
    return { truthText: `ponad ${fmtNum(2 * SD)} ms (2 odchylenia grupy)`, verdict, comment };
  },
  samples: { correct: 2 * SD, wrong: 1 },
};

export const PREDICT_BUDGET = '3.17-p-budzet';
const predictBudget: PredictTask = {
  kind: 'predykcja', id: PREDICT_BUDGET, title: 'ile sesji przekracza budżet',
  prompt: `Wracamy do Areny: ${fmtPct(W_WEAK)} sesji słabych (środek ${T_MW} ms), ${fmtPct(1 - W_WEAK)} mocnych (środek ${T_MS} ms), odchylenie w każdej grupie ${T_SD} ms. **Jaki odsetek sesji przekracza budżet ${T_B} ms?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 60, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: ['Policz szansę osobno w każdej grupie.', `Słaby ma środek ${T_MW} ms, więc budżet leży poniżej jego środka; mocny ma środek ${T_MS} ms, więc budżet leży daleko w jego ogonie.`, `${T_W} × ${T_SFW} + ${T_WS} × ${T_SFS} = ${T_SFM}`],
  explanation: 'Szansę powyżej progu liczymy w każdej grupie i składamy wagami grup.',
  reveal: (answer) => {
    const g = Number(answer);
    const verdict = budgetVerdict(g);
    const nearBell = Math.abs(g - 100 * SF_BELL) < Math.abs(g - 100 * mixSf(ARENA, BUDGET));
    const comment =
      verdict === 'trafione'
        ? 'Dobrze: szanse grup złożone wagami.'
        : nearBell
          ? `To liczba z jednego dzwonu całości, jak w raporcie. Dzwon nie widzi, że prawie cały słaby sprzęt leży powyżej ${T_B} ms.`
          : `Słaby sprzęt przekracza budżet w ${pct1(SF_WEAK)} sesji, mocny prawie nigdy; złóż to wagami ${T_W} i ${T_WS}.`;
    return { truthText: pct1(mixSf(ARENA, BUDGET)), verdict, comment };
  },
  samples: { correct: Math.round(100 * mixSf(ARENA, BUDGET)), wrong: Math.round(100 * SF_BELL) },
};

// ───────────────────────────── kroki ─────────────────────────────

const dataOf = (s: State): Data => s.data!;
const weakCount = (s: State): number => count(dataOf(s).hw, (g) => g === 0);
const aboveCount = (s: State): number => count(dataOf(s).values, (v) => v > BUDGET);
const weakAbove = (s: State): number => count(dataOf(s).values, (v, i) => v > BUDGET && dataOf(s).hw[i] === 0);

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: najpierw grupa, potem wartość',
    what: (s) => {
      const st = dataSplit(dataOf(s));
      const w = weakCount(s);
      return `Maszyna losuje każdą sesję w dwóch ruchach. Najpierw grupa: wskaźnik trafia w pasek, który w ${fmtPct(W_WEAK)} jest pomarańczowy (słaby sprzęt), a w ${fmtPct(1 - W_WEAK)} niebieski (mocny). Potem czas: z małego dzwonu tej grupy. Słaby ma środek ${T_MW} ms, mocny ${T_MS} ms, oba odchylenie ${T_SD} ms. Najpierw ${fmtCount(SLOW, 'sesja', 'sesje', 'sesji')} powoli, potem reszta do ${T_N}.\n\nsesja = losuj grupę z udziałami, potem losuj czas z dzwonu tej grupy\n\nHistogram ma dwa garby jak w lekcji 1.7, ale klocki są szare: w tabeli sesji nie ma kolumny ze sprzętem, widać same czasy. W tej próbie: ${fmtInt(w)} słabych i ${fmtInt(N - w)} mocnych (tu maszyna rozdaje grupy dokładnie w proporcji ${fmtInt(100 * W_WEAK)}/${fmtInt(100 * (1 - W_WEAK))}, żeby rachunki w kolejnych krokach wychodziły równo; przy zwykłym losowaniu liczba słabych wahałaby się o ok. ${fmtInt(Math.sqrt(N * W_WEAK * (1 - W_WEAK)))} sesji w górę i w dół), średnia z danych ${ms2(st.mean)}, odchylenie z danych ${ms2(st.sd)}.`;
    },
    why: `Każda [[mieszanka]] (mixture) powstaje z dwóch losowań, a drugie zależy od wyniku pierwszego. Raport widzi tylko wynik drugiego. W kroku ${krok('krzywa')} opiszemy kształt histogramu krzywą złożoną z dwóch dzwonów.`,
    formulas: (s) => {
      const w = weakCount(s);
      return [{ result: term('udział słabych w tej próbie', w / N, fmtFixed(w / N, 2)), expr: [term('sesje słabe', w, fmtInt(w)), '/', term('wszystkie sesje', N, T_N)] }];
    },
    apply: (s, env) => ({ ...s, phase: 1, data: drawArena(env) }),
    animate: { duration: 12, lead: `Maszyna puszcza ${fmtCount(SLOW, 'sesję', 'sesje', 'sesji')} powoli, potem resztę szybko.`, frame: machineFrame },
  },
  {
    id: 'krzywa',
    title: 'Krzywa całości to ważona suma',
    what: (s) =>
      `Cienkie krzywe to dwa [[składnik mieszanki|składniki mieszanki]] (mixture components): dzwon słabego i dzwon mocnego. Każdy jest przemnożony przez swoją [[waga składnika|wagę]] (mixture weight), czyli udział grupy: ${T_W} i ${T_WS}. Gruba krzywa całości to ich suma.\n\nwysokość krzywej całości w danym czasie = ${T_W} × wysokość dzwonu słabego w tym czasie + ${T_WS} × wysokość dzwonu mocnego w tym czasie\n\nNa przykład w ${fmtInt(HEIGHT_X)} ms: ${T_W} × ${fmtFixed(hWeak(HEIGHT_X), 4)} + ${T_WS} × ${fmtFixed(hStrong(HEIGHT_X), 4)} = ${fmtFixed(MIX_H, 4)} na ms. Na histogramie: ${T_N} × ${fmtNum(BIN)} × ${fmtFixed(MIX_H, 4)} = ${fmtFixed(N * BIN * MIX_H, 2)} sesji w koszyku.\n\n${
        s.color
          ? 'Przełącznik „Pokoloruj według sprzętu” jest włączony: pomarańczowe klocki leżą pod pomarańczową krzywą, niebieskie pod niebieską.'
          : 'Włącz przełącznik „Pokoloruj według sprzętu”: zobaczysz, że pomarańczowe klocki leżą pod pomarańczową krzywą, a niebieskie pod niebieską.'
      } To podgląd prawdy z generatora — w prawdziwej tabeli tej kolumny nie ma.`,
    why: `Dwa dzwony z wagami opisują kształt, którego nie da jeden dzwon: dwa garby, szeroki grzbiet, skośność. Wagi sumują się do 1, więc pole pod krzywą całości też wynosi 1. W kroku ${krok('wariancja')} z tych samych składników policzymy średnią i rozrzut.`,
    formulas: () => [
      { result: term(`wysokość krzywej całości w ${fmtInt(HEIGHT_X)} ms (na ms)`, MIX_H, fmtFixed(MIX_H, 4), 'calosc'), expr: [term('waga słabego', W_WEAK, T_W), '×', term('wysokość dzwonu słabego', hWeak(HEIGHT_X), fmtFixed(hWeak(HEIGHT_X), 4), 'skladniki'), '+', term('waga mocnego', 1 - W_WEAK, T_WS), '×', term('wysokość dzwonu mocnego', hStrong(HEIGHT_X), fmtFixed(hStrong(HEIGHT_X), 4), 'skladniki')] },
      { result: term('sesji w koszyku (krzywa)', N * BIN * MIX_H, fmtFixed(N * BIN * MIX_H, 2), 'calosc'), expr: [term('liczba sesji', N, T_N), '×', term('szerokość koszyka (ms)', BIN, fmtNum(BIN)), '×', term('wysokość krzywej', MIX_H, fmtFixed(MIX_H, 4), 'calosc')] },
    ],
    controls: ['kolor'],
    apply: (s, env) => ({ ...s, phase: 2, color: env.params.kolor !== false }),
  },
  {
    id: 'wariancja',
    title: 'Średnia i rozrzut słownie',
    what: (s) => {
      const st = dataSplit(dataOf(s));
      return `Średnia całości to [[średnia ważona]] środków grup (lekcja 1.7): ${T_W} × ${T_MW} + ${T_WS} × ${T_MS} = ${T_MEAN} ms.\n\nRozrzut ma dwie części. [[zmienność wewnątrz grup|Zmienność wewnątrz grup]] (within-group variance): sesje rozrzucają się wokół środka własnej grupy; w obu grupach odchylenie ${T_SD} ms, więc [[wariancja]] ${T_SD} × ${T_SD} = ${T_WITHIN}. [[zmienność między grupami|Zmienność między grupami]] (between-group variance): same środki grup leżą daleko od siebie; dla dwóch grup to udział słabego × udział mocnego × (różnica środków)² = ${T_W} × ${T_WS} × ${T_DIFF} × ${T_DIFF} = ${T_BETWEEN}.\n\nwariancja całości = ${T_WITHIN} + ${T_BETWEEN} = ${T_VAR}, odchylenie = pierwiastek z ${T_VAR}, czyli ${T_TSD} ms. Zmienność między grupami to ${T_BETWEEN} / ${T_VAR} = ${fmtPct(BETWEEN / VAR)} wariancji: większość rozrzutu to różnica sprzętu. Przerywana krzywa to jeden [[rozkład normalny|dzwon]] o tej samej średniej i odchyleniu.\n\nW tej próbie (przez liczbę sesji): wewnątrz grup ${fmtFixed(st.within, 2)}, między grupami ${fmtFixed(st.between, 2)}, odchylenie ${ms2(st.sd)}.`;
    },
    why: `Duże odchylenie nie musi znaczyć „niestabilnie” — może znaczyć „dwie różne grupy”. Dzwon o odchyleniu ${T_TSD} ms jest szerszy od każdej grupy i ma szczyt w ${T_MEAN} ms, gdzie sesji jest mało. W kroku ${krok('garby')} sprawdzimy, kiedy dwie grupy w ogóle dają dwa garby.`,
    formulas: () => [
      { result: term('średnia całości (ms)', MEAN, T_MEAN, 'calosc'), expr: [term('waga słabego', W_WEAK, T_W), '×', term('środek słabego', M_WEAK, T_MW), '+', term('waga mocnego', 1 - W_WEAK, T_WS), '×', term('środek mocnego', M_STRONG, T_MS)] },
      { result: term('zmienność między grupami', BETWEEN, T_BETWEEN), expr: [term('udział słabego', W_WEAK, T_W), '×', term('udział mocnego', 1 - W_WEAK, T_WS), '×', term('różnica środków', DIFF, T_DIFF), '×', term('różnica środków', DIFF, T_DIFF)] },
      { result: term('wariancja całości', VAR, T_VAR, 'dzwon'), expr: [term('zmienność wewnątrz grup', WITHIN, T_WITHIN), '+', term('zmienność między grupami', BETWEEN, T_BETWEEN)] },
    ],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'garby',
    title: 'Kiedy widać dwa garby',
    predict: predictValley,
    what: (s) => {
      const h = humps(twoGroups(s.w, s.diff));
      return `Teraz bez danych, same krzywe. Suwak „Różnica środków” odsuwa dzwon słabego od dzwonu mocnego (teraz ${fmtNum(s.diff, 1)} ms), suwak „Udział słabego” zmienia wagi (teraz ${fmtPct(s.w)}). Odchylenie w grupach zostaje ${T_SD} ms.\n\nPrzy równych udziałach dolina między garbami pojawia się dopiero, gdy środki dzieli ponad 2 odchylenia grupy, czyli ponad ${fmtNum(2 * SD)} ms. Przy udziałach ${fmtInt(100 * W_WEAK)}/${fmtInt(100 * (1 - W_WEAK))} potrzeba ok. ${fmtNum(TWO_HUMPS_ARENA, 1)} ms: mniejsza grupa łatwo chowa się w zboczu większej. W Arenie środki dzieli ${T_DIFF} ms, więc garby widać wyraźnie.\n\nTeraz krzywa ma ${h >= 2 ? 'dwa garby' : 'jeden garb'}.`;
    },
    why: `Wiele mieszanek wygląda jak jeden szeroki albo skośny garb. Brak doliny nie dowodzi braku grup — mówi tylko, że ich środki leżą blisko. W kroku ${krok('budzet')} wracamy do Areny i odpowiadamy na pierwsze pytanie.`,
    formulas: (s) => [{ result: term('różnica środków w odchyleniach grupy', s.diff / SD, fmtFixed(s.diff / SD, 2)), expr: [term('różnica środków (ms)', s.diff, fmtFixed(s.diff, 1)), '/', term('odchylenie w grupie (ms)', SD, T_SD)] }],
    controls: ['roznica', 'udzial'],
    apply: (s, env) => ({ ...s, phase: 4, diff: Number(env.params.roznica), w: Number(env.params.udzial) / 100 }),
  },
  {
    id: 'budzet',
    title: 'Odpowiedź 1: ile przekracza budżet',
    predict: predictBudget,
    what: (s) => {
      const c = aboveCount(s);
      return `Szansę przekroczenia liczymy w każdej grupie osobno (pole dzwonu grupy na prawo od ${T_B} ms) i składamy wagami. To [[prawdopodobieństwo całkowite]] z lekcji 2.5.\n\nszansa powyżej ${T_B} ms = ${T_W} × szansa słabego powyżej ${T_B} + ${T_WS} × szansa mocnego powyżej ${T_B} = ${T_W} × ${T_SFW} + ${T_WS} × ${T_SFS} = ${T_SFM}\n\nW tej próbie: ${fmtInt(c)} z ${T_N} sesji, czyli ${pct1(c / N)}.\n\nRaport liczył z jednego dzwonu o średniej ${T_MEAN} ms i odchyleniu ${T_TSD} ms: wynik z budżetu to ${fmtFixed(BELL_Z, 2)}, pole na prawo ${T_SFB}. Zaniża o ${fmtInt(100 * (SF_MIX - rnd(SF_BELL, 3)))} punktów procentowych. W dalekim ogonie odwrotnie: powyżej ${fmtInt(TAIL)} ms dzwon daje ${fmtFixed(100 * TAIL_BELL, 1)}%, a mieszanka ${fmtFixed(100 * TAIL_MIX, 2)}% — ${krotnie(TAIL_BELL / TAIL_MIX)} więcej.`;
    },
    why: `Szanse progów liczymy w grupach i składamy wagami. Jeden dzwon całości myli się w obie strony: przy budżecie zaniża, w dalekim ogonie zawyża, bo prawdziwy kształt to dwa wąskie garby, a nie jeden szeroki. W kroku ${krok('czyje')}: czyje są sesje ponad budżetem.`,
    formulas: (s) => {
      const c = aboveCount(s);
      return [
        { result: term(`szansa powyżej ${T_B} ms`, SF_MIX, T_SFM, 'budzet'), expr: [term('waga słabego', W_WEAK, T_W), '×', term('szansa słabego powyżej', SF_WEAK, T_SFW), '+', term('waga mocnego', 1 - W_WEAK, T_WS), '×', term('szansa mocnego powyżej', SF_STRONG, T_SFS)] },
        { result: term('wynik z budżetu (jeden dzwon)', BELL_Z, fmtFixed(BELL_Z, 2), 'dzwon'), expr: ['(', term('budżet (ms)', BUDGET, T_B), '−', term('średnia całości', MEAN, T_MEAN), ')', '/', term('odchylenie całości', rnd(TOTAL_SD, 2), T_TSD)] },
        { result: term('część ponad budżetem w tej próbie', c / N, fmtFixed(c / N, 3), 'budzet'), expr: [term('sesje ponad budżetem', c, fmtInt(c)), '/', term('wszystkie sesje', N, T_N)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'czyje',
    title: 'Odpowiedź 2: czyje to sesje',
    what: (s) => {
      const a = aboveCount(s);
      const wa = weakAbove(s);
      return `[[wzór Bayesa|Wzór Bayesa]] z lekcji 2.7: szansa, że sesja powyżej ${T_B} ms jest ze słabego = część słabego powyżej ${T_B} / cała szansa powyżej ${T_B} = ${T_PART} / ${T_SFM} = ${pct1(P_WEAK_ABOVE)}.\n\nTo samo działa dla jednej sesji, tylko zamiast szans bierzemy wysokości krzywych. Sesja o czasie ${fmtInt(SESSION_X)} ms:\n\nszansa słabego = ${T_W} × wysokość słabego w ${fmtInt(SESSION_X)} / (${T_W} × wysokość słabego w ${fmtInt(SESSION_X)} + ${T_WS} × wysokość mocnego w ${fmtInt(SESSION_X)}) = ${T_W} × ${fmtFixed(H_W_X, 4)} / (${T_W} × ${fmtFixed(H_W_X, 4)} + ${T_WS} × ${fmtFixed(H_S_X, 4)}) = ${fmtNum(NUM_W, 5)} / (${fmtNum(NUM_W, 5)} + ${fmtNum(NUM_S, 5)}) ≈ ${fmtFixed(RESP, 2)}\n\nGranica „po równo” (szansa słabego = szansa mocnego) leży w ${T_BND} ms. Przypisując sesje według tej granicy, mylimy się w ${pct1(MISS)} sesji: to pomarańczowe klocki na lewo od przerywanej kreski i niebieskie na prawo.\n\nW tej próbie: ${fmtInt(wa)} z ${fmtCount(a, 'sesji', 'sesji', 'sesji')} ponad budżetem to słaby sprzęt.`;
    },
    why: `Budżet łamie prawie wyłącznie słaby sprzęt — tam szukać poprawek. Pojedynczej sesji blisko granicy nie da się przypisać pewnie: przy ${fmtInt(SESSION_X)} ms szansa mocnego to wciąż 1 − ${fmtFixed(RESP, 2)} = ${fmtFixed(1 - rnd(RESP, 2), 2)}. W kroku ${krok('percentyle')}: percentyle.`,
    formulas: () => [
      { result: term(`udział słabego wśród sesji ponad ${T_B} ms`, P_WEAK_ABOVE, fmtFixed(P_WEAK_ABOVE, 3), 'budzet'), expr: [term('część słabego powyżej', WEAK_PART, T_PART), '/', term('cała szansa powyżej', SF_MIX, T_SFM)] },
      { result: term(`szansa słabego przy ${fmtInt(SESSION_X)} ms`, RESP, fmtFixed(RESP, 2)), expr: [term('waga słabego', W_WEAK, T_W), '×', term(`wysokość słabego w ${fmtInt(SESSION_X)}`, H_W_X, fmtFixed(H_W_X, 4)), '/', '(', term('waga słabego', W_WEAK, T_W), '×', term(`wysokość słabego w ${fmtInt(SESSION_X)}`, H_W_X, fmtFixed(H_W_X, 4)), '+', term('waga mocnego', 1 - W_WEAK, T_WS), '×', term(`wysokość mocnego w ${fmtInt(SESSION_X)}`, H_S_X, fmtFixed(H_S_X, 4)), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'percentyle',
    title: 'Percentyle się nie uśredniają',
    what: (s) => {
      const p95 = percentile(dataOf(s).values, 100 * P95);
      return `[[percentyl|Percentyl]] ${fmtInt(100 * P95)} (p95) słabego to ${T_QW} ms, mocnego ${T_QS} ms. Kusi średnia ważona: ${T_W} × ${T_QW} + ${T_WS} × ${T_QS} = ${T_QA} ms. Ale ponad ${T_QA} ms leży ${fmtPct(ABOVE_AVG)} sesji, a nie ${fmtPct(1 - P95)}.\n\nUśredniają się [[dystrybuanta|dystrybuanty]] (krzywe pod histogramem), nie percentyle:\n\nszansa poniżej danego czasu = ${T_W} × szansa słabego poniżej tego czasu + ${T_WS} × szansa mocnego poniżej tego czasu\n\nGruba krzywa całości przecina poziom ${fmtNum(P95)} w ${ms1(Q_MIX)}: to prawdziwy p95. Jeden dzwon całości daje tu ${ms1(Q_BELL)}, ale p99 już ${ms1(normalP99())} zamiast ${ms1(mixQuantile(ARENA, 0.99))}.\n\nW tej próbie p95 z danych wynosi ${ms1(p95)}.`;
    },
    why: 'Progi wydajności dla całej strefy składa się przez dystrybuanty, a nie przez średnią percentyli grup. Średnia percentyli grup nie jest percentylem niczego. W ostatnim kroku: gdzie w telemetrii spotkać mieszanki.',
    formulas: () => [
      { result: term('ważona średnia p95 grup (ms)', Q_AVG, T_QA), expr: [term('waga słabego', W_WEAK, T_W), '×', term('p95 słabego', Q_WEAK, T_QW), '+', term('waga mocnego', 1 - W_WEAK, T_WS), '×', term('p95 mocnego', Q_STRONG, T_QS)] },
      { result: term(`szansa poniżej ${T_QM} ms`, rnd(W_WEAK * cdfAt(0, Q_MIX) + (1 - W_WEAK) * cdfAt(1, Q_MIX), 3), fmtFixed(rnd(W_WEAK * cdfAt(0, Q_MIX) + (1 - W_WEAK) * cdfAt(1, Q_MIX), 3), 3)), expr: [term('waga słabego', W_WEAK, T_W), '×', term('szansa słabego poniżej', cdfAt(0, Q_MIX), fmtFixed(cdfAt(0, Q_MIX), 3)), '+', term('waga mocnego', 1 - W_WEAK, T_WS), '×', term('szansa mocnego poniżej', cdfAt(1, Q_MIX), fmtFixed(cdfAt(1, Q_MIX), 3))] },
    ],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie, jak rozpoznać, pokrewne',
    what: `Mieszanki w telemetrii: klasy sprzętu, platformy, dwa buildy w trakcie wdrażania (lekcja 12.11), ludzie i boty, zwykłe klatki i piki (lekcja 3.9), turyści i stali użytkownicy (lekcja 3.14), użytkownicy o różnej skłonności do błędów — mieszanka rozkładów Poissona daje rozkład ujemny dwumianowy (lekcje 3.3 i 3.5).\n\nJak rozpoznać: kilka garbów; dzwon za szeroki albo za skośny; ogony grubsze niż w dzwonie. Sprawdzian: rozbij dane według kolumny, która mogłaby być grupą (sprzęt, platforma, build), i porównaj histogramy grup.\n\nPokrewne: rozkład normalny jako składnik; gamma i Weibull — mieszanki potrafią udawać ich kształty (lekcje 3.11 i 3.14); normalny wielowymiarowy — mieszanka chmur pozycji (lekcja 3.18); [[paradoks Simpsona]] (lekcja 1.14).`,
    why: `Odpowiedzi na pytanie lekcji: budżet ${T_B} ms przekracza ${pct1(mixSf(ARENA, BUDGET))} sesji, a nie ${fmtPct(SF_BELL)} jak z dzwonu; ${pct1(P_WEAK_ABOVE)} z nich to słaby sprzęt; p95 całości (${ms1(Q_MIX)}) liczy się z sumy ważonych dystrybuant, a nie ze średniej p95 grup (${T_QA} ms).`,
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

function cdfAt(k: 0 | 1, x: number): number {
  return rnd(1 - mixSf({ comps: [{ w: 1, m: ARENA.comps[k].m }], sd: SD }, x), 3);
}
function normalP99(): number {
  return mixQuantile({ comps: [{ w: 1, m: MEAN }], sd: TOTAL_SD }, 0.99);
}

if (steps.some((s, k) => s.id !== STEP_ORDER[k])) throw new Error('Lekcja 3.17: STEP_ORDER nie zgadza się z kolejnością kroków.');

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.17',
  title: 'Ile sesji przekracza budżet — i czyje to sesje?',
  part: 3,
  level: 'rdzeń',
  requires: ['3.9'],
  defaultSeed: DEFAULT_SEED_M,
  question: `Budżet wydajności Areny: średni czas klatki w sesji nie może przekraczać ${T_B} ms (ok. ${fmtInt(1000 / BUDGET)} klatek na sekundę). Z tabeli ${T_N} sesji znamy tylko średnią (ok. ${T_MEAN} ms) i odchylenie (ok. ${T_TSD} ms) — kolumny ze sprzętem w tej tabeli brak. Raport liczy z dzwonu: „budżet przekracza ${fmtPct(SF_BELL)} sesji”. Ile sesji przekracza go naprawdę, czyje to sesje i czy p95 całości da się złożyć z p95 słabego i mocnego sprzętu?`,
  params: [
    { id: 'kolor', label: 'Pokoloruj według sprzętu', kind: 'toggle', default: true },
    { id: 'roznica', label: 'Różnica środków (ms)', kind: 'slider', default: DIFF, min: 0, max: 12, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'udzial', label: 'Udział słabego (%)', kind: 'slider', default: 50, min: 5, max: 95, step: 5, format: (v) => `${fmtInt(v)}%` },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export const _forTests = { RESP, MIX_H, P_WEAK_ABOVE, H_W_X, H_S_X };
