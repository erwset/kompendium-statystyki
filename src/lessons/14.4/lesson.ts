import { ease, mixBlocks, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { BlockItem, Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DEFAULT_SEED_144, DIGITS, FULL, FULL_OBSERVED, MAR, MAR_OBSERVED, MAR_RATE_STRONG, MAR_RATE_WEAK, MCAR_RATE, MNAR, MNAR_OBSERVED,
  N, N_CRASH, N_STRONG, N_WEAK, TRUTH, WORLD, WORLD_CFG, drawMcarObserved, fadeAt, verdictMnar, worldSummary, type Summary,
} from './model';
import { laneScene, type Markers } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** Numer wykonanego kroku 0…8. */
  phase: number;
  /** Maska widoczności (1 = wartość jest) dla braków zupełnie losowych z kroku 3. */
  mcar: readonly number[] | null;
}

const STEP_ORDER = ['swiat', 'pelne', 'mcar', 'mar', 'sklad', 'rozpoznanie', 'mnar', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
const ms = (x: number): string => `${fmtFixed(x, DIGITS)} ms`;
const c = (x: number): string => fmtNum(x, 1);
const [S_WEAK_OK, S_WEAK_CRASH, S_STRONG_OK, S_STRONG_CRASH] = WORLD.sizes;
const [M_WEAK_OK, M_WEAK_CRASH, M_STRONG_OK, M_STRONG_CRASH] = WORLD_CFG.means;
const GW = FULL.sumVisWeak / N_WEAK, GS = FULL.sumVisStrong / N_STRONG;

const setup = (_env: Env): State => ({ phase: 0, mcar: null });

function maskOf(s: State): readonly number[] {
  if (s.phase === 3) return s.mcar ?? FULL_OBSERVED;
  if (s.phase === 7) return MNAR_OBSERVED;
  return s.phase >= 4 ? MAR_OBSERVED : FULL_OBSERVED;
}
const summaryOf = (s: State): Summary => worldSummary(maskOf(s));

function markersOf(s: State): Markers {
  const sm = summaryOf(s);
  if (s.phase === 0) return {};
  if (s.phase === 1) return { truth: TRUTH };
  if (s.phase <= 4) return { truth: TRUTH, cc: sm.cc };
  if (s.phase === 6) return { cc: sm.cc, rew: sm.reweighted };
  return { truth: TRUTH, cc: sm.cc, rew: sm.reweighted };
}

const MECH = ['zupełnie losowe', 'zależne od sprzętu', 'zależne od wartości'] as const;
function tableOf(s: State): OverlaySpec | null {
  if (s.phase < 3) return null;
  if (s.phase === 6) {
    const rows = [{ name: MECH[0], sm: worldSummary(s.mcar ?? FULL_OBSERVED) }, { name: MECH[1], sm: MAR }];
    return {
      kind: 'table', id: 'tabela', title: 'Odsetek braków w grupach sprzętu', columns: ['słaby', 'mocny', 'ogółem'],
      rows: rows.map(({ name, sm }) => ({ header: name, cells: [{ text: fmtPct(sm.missWeak / sm.nWeak) }, { text: fmtPct(sm.missStrong / sm.nStrong) }, { text: fmtPct(sm.missing / sm.n) }] })),
    };
  }
  const rows: Array<{ name: string; sm: Summary; rew: boolean }> = [{ name: MECH[0], sm: worldSummary(s.mcar ?? FULL_OBSERVED), rew: s.phase >= 5 }];
  if (s.phase >= 4) rows.push({ name: MECH[1], sm: MAR, rew: s.phase >= 5 });
  if (s.phase >= 7) rows.push({ name: MECH[2], sm: MNAR, rew: true });
  return {
    kind: 'table', id: 'tabela', title: 'Średni czas klatki według mechanizmu braków', columns: ['braków', 'z pełnych', 'po przeliczeniu', 'prawda'],
    rows: rows.map(({ name, sm, rew }) => ({
      header: name,
      cells: [{ text: `${fmtInt(sm.missing)} (${fmtPct(sm.missing / sm.n, 1)})` }, { text: ms(sm.cc), tag: 'pelne' }, { text: rew ? ms(sm.reweighted) : '—', tag: 'sklad' }, { text: ms(TRUTH), tag: 'prawda' }],
    })),
  };
}

const CAPTIONS = [
  'Każdy klocek to jedna sesja. Wyższe klocki to sesje z awarią.',
  'Linia ciągła to prawdziwa średnia wszystkich sesji.',
  'Przerywana linia: średnia z pełnych wierszy. Na razie nic nie brakuje.',
  'Bladym klockom brakuje wartości. Braki rozsiane losowo.',
  `Słaby sprzęt traci ${fmtPct(MAR_RATE_WEAK)} wartości, mocny ${fmtPct(MAR_RATE_STRONG)}.`,
  'Kropki: średnie grup ważone pełnym składem sprzętu.',
  'Tak widzi to analityk: brakujących czasów nie znamy.',
  'Brakuje wszystkich sesji z awarią.',
  'Ten tydzień: braki zależne od sprzętu.',
];

function sceneFor(s: State, observed: ArrayLike<number> = maskOf(s), markers: Markers = markersOf(s)): SceneSpec {
  return laneScene({ rows: WORLD, observed, showTruth: s.phase !== 6, markers, table: tableOf(s), caption: CAPTIONS[s.phase] });
}
const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let v = viewCache.get(s);
  if (!v) { v = sceneFor(s); viewCache.set(s, v); }
  return v;
}

const blocksOf = (spec: SceneSpec): BlockItem[] => (spec.actors.find((a) => a.kind === 'blocks' && a.id === 'klocki') as { items: BlockItem[] }).items;
const withBlocks = (spec: SceneSpec, items: BlockItem[]): SceneSpec => ({ ...spec, actors: spec.actors.map((a) => (a.kind === 'blocks' && a.id === 'klocki' ? { ...a, items } : a)) });

/** Obraz sprzed kroku i klocki pełnego świata — liczone raz na stan (klatki animacji ich nie przeliczają). */
const restoreCache = new WeakMap<State, { prevView: SceneSpec; from: BlockItem[]; to: BlockItem[] }>();
/** Animacja: (gdy trzeba) powrót do pełnego świata, potem klocki nowego mechanizmu bledną po kolei; linia z pełnych wierszy jedzie za nimi. */
function fadeFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const restore = prev.phase >= 3;
  const p1 = restore ? phase(t, 0, 0.3) : 1, p2 = restore ? phase(t, 0.3, 1) : t;
  if (p1 < 1) {
    let cached = restoreCache.get(prev);
    if (!cached) {
      const prevView = view(prev);
      cached = { prevView, from: blocksOf(prevView), to: blocksOf(sceneFor({ ...prev, phase: 2 }, FULL_OBSERVED, markersOf(prev))) };
      restoreCache.set(prev, cached);
    }
    return withBlocks({ ...cached.prevView, caption: CAPTIONS[next.phase] }, mixBlocks(cached.from, cached.to, ease(p1)));
  }
  const target = maskOf(next), partial = target.map((o, i) => (o === 0 && fadeAt(i) < p2 ? 0 : 1));
  const sm = worldSummary(partial);
  return laneScene({ rows: WORLD, observed: partial, showTruth: true, markers: { truth: TRUTH, cc: sm.cc }, table: tableOf(prev), caption: CAPTIONS[next.phase] });
}

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const ccFormula = (sm: Summary): LiveFormula => ({
  result: term('średnia z pełnych wierszy', sm.cc, ms(sm.cc), 'pelne'),
  expr: [term('suma widocznych czasów', sm.sumVisible, c(sm.sumVisible)), '/', term('liczba widocznych sesji', sm.visible, fmtInt(sm.visible))],
});
const rewFormula = (sm: Summary): LiveFormula => ({
  result: term('po przeliczeniu na skład', sm.reweighted, ms(sm.reweighted), 'sklad'),
  expr: ['(', term('sesje słabe (wszystkie)', sm.nWeak, fmtInt(sm.nWeak), 'slaby'), '×', term('średnia widocznych słabych', sm.meanVisWeak, c(sm.meanVisWeak), 'slaby'), '+',
    term('sesje mocne (wszystkie)', sm.nStrong, fmtInt(sm.nStrong), 'mocny'), '×', term('średnia widocznych mocnych', sm.meanVisStrong, c(sm.meanVisStrong), 'mocny'), ')', '/', term('wszystkie sesje', sm.n, fmtInt(sm.n))],
  note: 'Średnie grup ważone tym, ile sesji każdej grupy było naprawdę.',
});
const rateFormula = (label: string, missing: number, rows: number, tag: string): LiveFormula => ({
  result: term(`odsetek braków: ${label}`, missing / rows, fmtPct(missing / rows), tag),
  expr: [term(`braki: ${label}`, missing, fmtInt(missing), tag), '/', term(`sesje: ${label}`, rows, fmtInt(rows), tag)],
});

export const PREDICT_MAR = '14.4-p-mar', PREDICT_MNAR = '14.4-p-mnar';
const predictMar: PredictTask = {
  kind: 'predykcja', id: PREDICT_MAR, title: 'w którą stronę pójdzie średnia',
  prompt: `Słaby sprzęt rzadziej wysyła telemetrię: brakuje ${fmtPct(MAR_RATE_WEAK)} sesji słabych i ${fmtPct(MAR_RATE_STRONG)} mocnych. Wewnątrz każdej grupy braki są losowe. **Średnia z pełnych wierszy będzie większa, mniejsza czy równa prawdzie (${ms(TRUTH)})?**`,
  input: { type: 'choice', options: [{ id: 'wieksza', text: 'większa' }, { id: 'mniejsza', text: 'mniejsza' }, { id: 'rowna', text: 'równa' }] },
  hints: [
    'Pomyśl, która grupa sesji jest wolniejsza i która traci więcej wierszy.',
    `Słabe sesje mają średnio ${c(GW)} ms, mocne ${c(GS)} ms. Wśród widocznych zostaje ${fmtInt(MAR.visWeak)} słabych i ${fmtInt(MAR.visStrong)} mocnych.`,
    `(${fmtInt(MAR.visWeak)} × ${c(GW)} + ${fmtInt(MAR.visStrong)} × ${c(GS)}) / ${fmtInt(MAR.visible)} = ${c(MAR.sumVisible)} / ${fmtInt(MAR.visible)} = ${ms(MAR.cc)}, czyli mniej niż prawda.`,
  ],
  explanation: 'Ubywa głównie wolnych sesji ze słabego sprzętu, więc średnia z pełnych wierszy spada poniżej prawdy.',
  reveal: (answer) => {
    const ok = answer === 'mniejsza';
    return {
      truthText: `${ms(MAR.cc)} — mniejsza niż ${ms(TRUTH)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Tak: wolnych sesji zostaje za mało, więc średnia spada.'
        : answer === 'rowna' ? '„Losowe w każdej grupie” nie znaczy „losowe w całości”. Słaba grupa traci większą część wierszy, a to ona jest wolniejsza.'
          : 'Znikają głównie sesje słabe, czyli wolniejsze. Zostają szybsze, więc średnia spada.',
    };
  },
  samples: { correct: 'mniejsza', wrong: 'rowna' },
};
const predictMnar: PredictTask = {
  kind: 'predykcja', id: PREDICT_MNAR, title: 'średnia bez sesji z awarią',
  prompt: `Sesje z awarią nie wysyłają logu: znikają wszystkie ${fmtInt(N_CRASH)} takie sesje spośród ${fmtInt(N)}. **Ile wyniesie średnia z pełnych wierszy?**`,
  input: { type: 'number', min: 0, max: 40, step: 0.1, unit: 'ms', format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'Które klocki znikną: szybkie czy wolne?',
    `Zostają tylko sesje bez awarii: ${fmtInt(S_WEAK_OK)} słabych po ${c(M_WEAK_OK)} ms i ${fmtInt(S_STRONG_OK)} mocnych po ${c(M_STRONG_OK)} ms.`,
    `(${fmtInt(S_WEAK_OK)} × ${c(M_WEAK_OK)} + ${fmtInt(S_STRONG_OK)} × ${c(M_STRONG_OK)}) / ${fmtInt(MNAR.visible)} = ${c(MNAR.sumVisible)} / ${fmtInt(MNAR.visible)} = ${ms(MNAR.cc)}`,
  ],
  explanation: 'Brakuje niewielu sesji, ale to właśnie najwolniejsze, więc średnia z pełnych wierszy wyraźnie spada.',
  reveal: (answer) => {
    const g = Number(answer), verdict = verdictMnar(g);
    return {
      truthText: ms(MNAR.cc), verdict,
      comment: verdict === 'trafione' ? 'Dobrze: zostają same sesje bez awarii.'
        : Math.abs(g - TRUTH) < Math.abs(g - MNAR.cc) ? `Brakuje tylko ${fmtPct(MNAR.missing / N, 1)} sesji, ale to najwolniejsze. Mały odsetek braków nie chroni przed dużym błędem.`
          : 'Zostają sesje bez awarii: policz ich średnią ważoną liczebnościami grup.',
    };
  },
  samples: { correct: Math.round(MNAR.cc * 10) / 10, wrong: TRUTH },
};

const steps: Array<Step<State>> = [
  {
    id: 'swiat', title: 'Pełny świat',
    what: `Na scenie ${fmtInt(N)} sesji z jednego tygodnia: u góry ${fmtInt(N_WEAK)} na słabym sprzęcie, u dołu ${fmtInt(N_STRONG)} na mocnym. Każdy klocek leży nad swoim czasem klatki; wyższe klocki to sesje z awarią. `
      + `Słaby sprzęt: ${fmtInt(S_WEAK_OK)} sesji bez awarii po średnio ${c(M_WEAK_OK)} ms i ${fmtInt(S_WEAK_CRASH)} z awarią po ${c(M_WEAK_CRASH)} ms, czyli (${fmtInt(S_WEAK_OK)} × ${c(M_WEAK_OK)} + ${fmtInt(S_WEAK_CRASH)} × ${c(M_WEAK_CRASH)}) / ${fmtInt(N_WEAK)} = ${c(FULL.sumVisWeak)} / ${fmtInt(N_WEAK)} = ${c(GW)} ms. `
      + `Mocny: (${fmtInt(S_STRONG_OK)} × ${c(M_STRONG_OK)} + ${fmtInt(S_STRONG_CRASH)} × ${c(M_STRONG_CRASH)}) / ${fmtInt(N_STRONG)} = ${c(FULL.sumVisStrong)} / ${fmtInt(N_STRONG)} = ${c(GS)} ms.\n\n`
      + `Prawda dla wszystkich sesji: (${fmtInt(N_WEAK)} × ${c(GW)} + ${fmtInt(N_STRONG)} × ${c(GS)}) / ${fmtInt(N)} = ${c(FULL.sumAll)} / ${fmtInt(N)} = ${ms(TRUTH)}.`,
    why: `W prawdziwych danych tej liczby nie znamy. Tu świat jest zbudowany, więc zobaczymy, co robi z prawdą każdy rodzaj braku.`,
    formulas: () => [
      { result: term('średnia słabych', GW, `${c(GW)} ms`, 'slaby'), expr: [term('suma czasów słabych', FULL.sumVisWeak, c(FULL.sumVisWeak), 'slaby'), '/', term('sesje słabe', N_WEAK, fmtInt(N_WEAK), 'slaby')] },
      { result: term('średnia mocnych', GS, `${c(GS)} ms`, 'mocny'), expr: [term('suma czasów mocnych', FULL.sumVisStrong, c(FULL.sumVisStrong), 'mocny'), '/', term('sesje mocne', N_STRONG, fmtInt(N_STRONG), 'mocny')] },
      { result: term('prawda', TRUTH, ms(TRUTH), 'prawda'), expr: [term('suma wszystkich czasów', FULL.sumAll, c(FULL.sumAll)), '/', term('wszystkie sesje', N, fmtInt(N))] },
    ],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'pelne', title: 'Usuwamy wiersze z brakami',
    what: `Analityk liczy średnią tylko z sesji, w których jest wartość, a wiersze z pustą kolumną pomija. To [[analiza pełnych wierszy]] (complete-case analysis). Na razie nic nie brakuje, więc średnia z pełnych wierszy = ${c(FULL.sumAll)} / ${fmtInt(N)} = ${ms(FULL.cc)}: przerywana linia leży na prawdzie.\n\n`
      + `W raporcie brakuje ${fmtInt(MAR.missing)} wartości. Reguła, według której wartości znikają, to [[mechanizm braków]] (missingness mechanism). W następnych krokach wartości znikną na trzy sposoby: losowo (ok. ${fmtPct(MCAR_RATE)}), częściej na słabym sprzęcie (${fmtInt(MAR.missing)}, jak w raporcie) i tylko w sesjach z awarią (${fmtInt(N_CRASH)}).`,
    why: 'Tak domyślnie liczą `AVG()` w SQL i `mean()` w pandas: puste pola pomijają po cichu. Trzeba więc wiedzieć, kiedy taki wynik jest dobry.',
    formulas: (s) => [ccFormula(summaryOf(s))],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'mcar', title: 'Mechanizm 1: braki zupełnie losowe',
    what: (s) => {
      const sm = summaryOf(s);
      return `Każda sesja traci wartość z szansą ${fmtPct(MCAR_RATE)}, niezależnie od sprzętu i czasu klatki (błąd sieci). W tym losowaniu ${verbFor(sm.missing, 'zbladł', 'zbladły', 'zbladło')} ${fmtCount(sm.missing, 'klocek', 'klocki', 'klocków')} (${fmtPct(sm.missing / sm.n)}) w obu pasach. To [[braki zupełnie losowe]] (missing completely at random, MCAR).\n\n`
        + `Średnia z pełnych wierszy = ${c(sm.sumVisible)} / ${fmtInt(sm.visible)} = ${ms(sm.cc)}, a prawda to ${ms(TRUTH)}.`;
    },
    why: 'Gdy brak nie zależy od niczego, pełne wiersze są losową próbą wszystkich sesji. Średnia chybia tylko o tyle, ile daje los; tracimy liczebność, więc [[przedział ufności]] jest szerszy.',
    formulas: (s) => [ccFormula(summaryOf(s))],
    apply: (s, env) => ({ ...s, phase: 3, mcar: drawMcarObserved(env) }),
    animate: { duration: 2, lead: 'Losowo wybrane klocki bledną w obu pasach.', frame: (prev, next, t) => fadeFrame(prev, next, t) },
  },
  {
    id: 'mar', title: 'Mechanizm 2: braki zależne od sprzętu', predict: predictMar,
    what: `Słaby sprzęt rzadziej wysyła telemetrię: brakuje ${fmtPct(MAR_RATE_WEAK)} sesji słabych (${fmtInt(MAR.missWeak)}) i ${fmtPct(MAR_RATE_STRONG)} mocnych (${fmtInt(MAR.missStrong)}), razem ${fmtInt(MAR.missing)}. Wewnątrz grup braki są losowe, więc widoczne sesje mają — poza wahaniem losu — średnie całych grup; tu, dla okrągłych rachunków, dokładnie ${c(MAR.meanVisWeak)} ms i ${c(MAR.meanVisStrong)} ms. `
      + `Ale wolnych sesji zostaje za mało: (${fmtInt(MAR.visWeak)} × ${c(MAR.meanVisWeak)} + ${fmtInt(MAR.visStrong)} × ${c(MAR.meanVisStrong)}) / ${fmtInt(MAR.visible)} = ${c(MAR.sumVisible)} / ${fmtInt(MAR.visible)} = ${ms(MAR.cc)}.\n\n`
      + `To [[braki zależne od widocznych danych]] (missing at random, MAR): szansa braku zależy od kolumny, którą widzimy.`,
    why: `„Losowe w każdej grupie” nie znaczy „losowe w całości”. Słabe sesje to ${fmtPct(N_WEAK / N)} wszystkich, ale tylko ${fmtPct(MAR.visWeak / MAR.visible)} widocznych, więc średnia jest zaniżona o ${fmtFixed(TRUTH - MAR.cc, DIGITS)} ms.`,
    formulas: () => [{
      result: term('średnia z pełnych wierszy', MAR.cc, ms(MAR.cc), 'pelne'),
      expr: ['(', term('widoczne słabe', MAR.visWeak, fmtInt(MAR.visWeak), 'slaby'), '×', term('średnia widocznych słabych', MAR.meanVisWeak, c(MAR.meanVisWeak), 'slaby'), '+',
        term('widoczne mocne', MAR.visStrong, fmtInt(MAR.visStrong), 'mocny'), '×', term('średnia widocznych mocnych', MAR.meanVisStrong, c(MAR.meanVisStrong), 'mocny'), ')', '/', term('widoczne sesje', MAR.visible, fmtInt(MAR.visible))],
    }],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 2.4, lead: 'Wracają wszystkie sesje, potem bledną: częściej słabe, rzadziej mocne.', frame: (prev, next, t) => fadeFrame(prev, next, t) },
  },
  {
    id: 'sklad', title: 'Naprawa przez skład',
    what: `W każdej grupie sprzętu średnia widocznych jest dobra: ${c(MAR.meanVisWeak)} ms i ${c(MAR.meanVisStrong)} ms. Kolumna sprzętu jest pełna, więc wiemy, ile sesji każdej grupy było naprawdę. Liczymy [[średnia ważona|średnią ważoną]] pełnym składem: `
      + `(${fmtInt(N_WEAK)} × ${c(MAR.meanVisWeak)} + ${fmtInt(N_STRONG)} × ${c(MAR.meanVisStrong)}) / ${fmtInt(N)} = ${c(N_WEAK * MAR.meanVisWeak + N_STRONG * MAR.meanVisStrong)} / ${fmtInt(N)} = ${ms(MAR.reweighted)}. Kropki stoją na prawdzie.`,
    why: 'Gdy przyczynę braku widać w danych, można ją wyrównać: wystarczy znać skład całości. Lekcja 14.5 rozwija to w uzupełnianie braków i wagi.',
    formulas: () => [rewFormula(MAR)],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'rozpoznanie', title: 'Jak rozpoznać w danych',
    what: (s) => {
      const r = worldSummary(s.mcar ?? FULL_OBSERVED);
      return `Wyłączamy „pokaż prawdę”: brakujące sesje lądują w pasie „brak wartości”, bo ich czasów nie znamy. Liczymy odsetek braków w grupach widocznej kolumny. `
        + `Braki zależne od sprzętu: słaby ${fmtInt(MAR.missWeak)} / ${fmtInt(MAR.nWeak)} = ${fmtPct(MAR.missWeak / MAR.nWeak)}, mocny ${fmtInt(MAR.missStrong)} / ${fmtInt(MAR.nStrong)} = ${fmtPct(MAR.missStrong / MAR.nStrong)}. Brak wyraźnie zależy od sprzętu.\n\n`
        + `Dla porównania braki zupełnie losowe z kroku ${stepNo('mcar')} (w tym losowaniu): słaby ${fmtInt(r.missWeak)} / ${fmtInt(r.nWeak)} = ${fmtPct(r.missWeak / r.nWeak)}, mocny ${fmtInt(r.missStrong)} / ${fmtInt(r.nStrong)} = ${fmtPct(r.missStrong / r.nStrong)}. Tu odsetki różnią się tylko o tyle, ile daje los.`;
    },
    why: 'Braki zupełnie losowe można w danych odrzucić: jeśli odsetek braków zależy od widocznej kolumny, braki nie są zupełnie losowe. Czy brak zależy jeszcze od samej nieznanej wartości, tego tabela nie powie — do tego trzeba by znać brakujące czasy.',
    formulas: () => [rateFormula('słaby', MAR.missWeak, MAR.nWeak, 'slaby'), rateFormula('mocny', MAR.missStrong, MAR.nStrong, 'mocny')],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'mnar', title: 'Mechanizm 3: braki zależne od samej wartości', predict: predictMnar,
    what: `Sesja z awarią nie wysyła logu: brakuje wszystkich ${fmtInt(N_CRASH)} sesji z awarią, czyli najwolniejszych. Średnia z pełnych wierszy = (${fmtInt(S_WEAK_OK)} × ${c(M_WEAK_OK)} + ${fmtInt(S_STRONG_OK)} × ${c(M_STRONG_OK)}) / ${fmtInt(MNAR.visible)} = ${c(MNAR.sumVisible)} / ${fmtInt(MNAR.visible)} = ${ms(MNAR.cc)}. `
      + `Przeliczenie na skład sprzętu nie pomaga: (${fmtInt(N_WEAK)} × ${c(MNAR.meanVisWeak)} + ${fmtInt(N_STRONG)} × ${c(MNAR.meanVisStrong)}) / ${fmtInt(N)} = ${c(N_WEAK * MNAR.meanVisWeak + N_STRONG * MNAR.meanVisStrong)} / ${fmtInt(N)} = ${ms(MNAR.reweighted)}.\n\n`
      + `To [[braki zależne od brakującej wartości]] (missing not at random, MNAR): szansa braku zależy od samej nieznanej wartości.`,
    why: `W każdej grupie brakuje właśnie najgorszych sesji, więc średnie widocznych są za niskie (${c(MNAR.meanVisWeak)} zamiast ${c(GW)} ms, ${c(MNAR.meanVisStrong)} zamiast ${c(GS)} ms). Żadne przeliczenie na widoczne kolumny ich nie odtworzy. Brakuje tylko ${fmtPct(MNAR.missing / N, 1)} sesji, a średnia spada o ${fmtFixed(TRUTH - MNAR.cc, DIGITS)} ms.`,
    formulas: () => [ccFormula(MNAR), rewFormula(MNAR)],
    apply: (s) => ({ ...s, phase: 7 }),
    animate: { duration: 2.4, lead: 'Wracają wszystkie sesje, potem bledną sesje z awarią (wyższe klocki).', frame: (prev, next, t) => fadeFrame(prev, next, t) },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Wynik ${ms(MAR.cc)} z ${fmtInt(MAR.visible)} sesji byłby dobry tylko przy brakach zupełnie losowych. W tym tygodniu braki zależą od sprzętu (${fmtPct(MAR.missWeak / MAR.nWeak)} kontra ${fmtPct(MAR.missStrong / MAR.nStrong)}), więc liczymy średnią w każdej grupie i ważymy pełnym składem: ${ms(MAR.reweighted)}.\n\n`
      + 'Jeśli dodatkowo awarie gubią log, prawdziwa średnia jest wyższa niż wynik po przeliczeniu, a dane same tego nie powiedzą. Potrzebny jest osobny sygnał (licznik awarii po stronie serwera, lekcja 12.11) albo analiza wrażliwości (lekcja 14.5).',
    why: 'Trzy mechanizmy braków dają trzy odpowiedzi na „czy wystarczy pominąć”: tak; nie, ale da się naprawić; nie i samymi danymi nie da się tego naprawić.',
    formulas: () => [ccFormula(MAR), rewFormula(MAR)],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.4', title: `W ${fmtPct(MAR.missing / N)} sesji nie ma czasu klatki — czy wystarczy je pominąć?`, part: 14, level: 'rdzeń', requires: ['12.11', '5.12'],
  defaultSeed: DEFAULT_SEED_144,
  question: `Raport tygodnia podaje średni czas klatki z ${fmtInt(MAR.visible)} sesji. W tabeli jest jednak ${fmtInt(N)} sesji — w ${fmtInt(MAR.missing)} kolumna \`sredni_czas_klatki_ms\` jest pusta. Analityk liczy średnią z wierszy pełnych („i tak ${fmtPct(MAR.visible / N)} danych”). Kiedy taki wynik jest dobry, kiedy da się go naprawić, a kiedy nie da się go naprawić w ogóle?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
