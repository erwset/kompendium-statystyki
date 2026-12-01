/**
 * Lekcja 13.S6 — studium „Czy nasz generator ziaren jest w porządku?”. Siedem etapów śledztwa: kotwica kolizji
 * (paradoks urodzin), ziarno z zegara w tłoku po restarcie, histogram odrodzeń (przechodzi), tablica par (oblewa — niski
 * bit LCG), naprawa (SplitMix64 ze skrótu identyfikatorów, górne bity z odrzucaniem), bateria 20 testów z poprawką Holma,
 * odpowiedź.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, BATTERY_N, CELLS, EXP_64, EXP_RANDOM, EXP_REST, EXP_RUSH, FALSE_ALARM, FIX_CFG, K, LCG, MOD_Q, MOD_REST, PAIRS, PER_SESSION, RESTART_H,
  RUSH, RUSH_MS, SEED_BITS, SEED_SPACE, SESSIONS, SPAWNS, STEP_CFG, TESTS, battery, batteryBase, chiOf, collisionVerdict, emptyCells,
  emptyVerdict, log10PoissonAtLeast, readBattery, simulateDay, sqDev, stepNo, type Day,
} from './model';
import { BATTERY_NAMES, fmtExp, hourText, pText, stepScene, sup } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export const DEFAULT_SEED_S6 = 27;
export interface State { stage: number; day: Day; fix: Day | null; ps: readonly number[] | null }

const setup = (env: Env): State => ({ stage: 0, day: simulateDay(env, STEP_CFG), fix: null, ps: null });

function summaryOverlay(s: State): SceneSpec['overlays'] {
  const d = s.day, f = s.fix!;
  return [{ kind: 'table', id: 'wniosek', placement: 'full', title: 'Odpowiedź: co pokazały dane', columns: ['przed naprawą', 'po naprawie', 'dobry generator'], rows: [
    { header: 'pary sesji z tym samym ziarnem', cells: [{ text: fmtInt(d.pairs), tag: 'odstepstwo', strong: true }, { text: fmtInt(f.pairs) }, { text: `${fmtFixed(EXP_RANDOM, 3)} (31 bitów); ${fmtExp(EXP_64)} (64 bity)` }] },
    { header: 'histogram odrodzeń (chi-kwadrat)', cells: [{ text: pText(chiOf(d.counts).pValue) }, { text: pText(chiOf(f.counts).pValue) }, { text: 'p ≥ 0,05 w 95% dni' }] },
    { header: 'puste komórki tablicy par', cells: [{ text: `${fmtInt(emptyCells(d.table))} z ${CELLS}`, tag: 'odstepstwo', strong: true }, { text: `${fmtInt(emptyCells(f.table))} z ${CELLS}` }, { text: `0 z ${CELLS}` }] },
    { header: `bateria ${TESTS} testów (Holm)`, cells: [{ text: '—' }, { text: `najmniejsze poprawione p = ${fmtFixed(holmShown(s.ps!).adj, 2)}` }, { text: 'żadne poprawione p < 0,05 (w co najmniej 95% baterii)' }] },
  ] }];
}
const view = (s: State): SceneSpec => {
  const spec = stepScene({ stage: Math.min(s.stage, 6), day: s.day, fix: s.fix, ps: s.ps });
  return s.stage >= 7 ? { ...spec, overlays: summaryOverlay(s), caption: 'Wniosek studium: dwie wady, obie naprawione u źródła.' } : spec;
};

// ───────────── wzory ─────────────
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
/** Liczba par z n elementów: n × (n − 1) / 2 — dzielimy przez 2, bo para A–B to ta sama para co B–A. */
const pairsOf = (n: number): number => (n * (n - 1)) / 2;
const pairFormula = (label: string, who: string, n: number): LiveFormula => ({
  result: term(label, pairsOf(n), fmtInt(pairsOf(n))),
  expr: [term(who, n, fmtInt(n)), '× (', term(who, n, fmtInt(n)), '− 1) / 2'],
  note: 'Dzielimy przez 2, bo para A–B to ta sama para co B–A.',
});
const expectedFormulas = (): LiveFormula[] => [pairFormula('liczba par sesji', 'liczba sesji', SESSIONS), {
  result: term('oczekiwane pary', EXP_RANDOM, fmtFixed(EXP_RANDOM, 3), 'oczekiwane'),
  expr: [term('liczba par sesji', pairsOf(SESSIONS), fmtInt(pairsOf(SESSIONS))), '/', term('liczba możliwych ziaren', SEED_SPACE, fmtInt(SEED_SPACE))],
  note: 'Liczba par sesji podzielona przez liczbę możliwych ziaren: tyle par z tym samym ziarnem dałby dobry generator.',
}];
const rushFormulas = (): LiveFormula[] => [pairFormula('liczba par graczy w tłoku', 'graczy w tłoku', RUSH), {
  result: term('oczekiwane pary w tłoku', EXP_RUSH, fmtFixed(EXP_RUSH, 2), 'tlok'),
  expr: [term('liczba par graczy w tłoku', pairsOf(RUSH), fmtInt(pairsOf(RUSH))), '/', term('milisekundy tłoku', RUSH_MS, fmtInt(RUSH_MS))],
  note: 'Ten sam rachunek co w kroku 1, tylko „możliwych ziaren” jest tyle, ile milisekund trwa tłok.',
}];
/** chi-kwadrat = suma (zaobserwowane − oczekiwane)² / oczekiwane; wynik liczony z pokazanych liczb. */
function chiFormula(counts: readonly number[], label: string): LiveFormula {
  const { e, s } = sqDev(counts), sShown = Math.round(s), eShown = Math.round(e * 10) / 10, chi = sShown / eShown;
  if (counts.length === CELLS) {
    // tablica par: oczekiwane podane dokładnie (liczba par / liczba komórek), wynik bez miejsc po przecinku — jak w piaskownicy i pułapce
    const n = Math.round(e * CELLS), stat = chiOf(counts).statistic;
    return {
      result: term(`chi-kwadrat ${label}`, stat, fmtFixed(stat, 0), 'chi'),
      expr: [term('suma (zaobserwowane − oczekiwane)²', sShown, fmtInt(sShown)), '/ (', term('liczba par', n, fmtInt(n)), '/', term('komórki tablicy', CELLS, fmtInt(CELLS), 'oczekiwane'), ')'],
    };
  }
  return {
    result: term(`chi-kwadrat ${label}`, chi, fmtFixed(chi, 2), 'chi'),
    expr: [term('suma (zaobserwowane − oczekiwane)²', sShown, fmtInt(sShown)), '/', term('oczekiwane w komórce', eShown, fmtFixed(eShown, 1), 'oczekiwane')],
  };
}
const modFormula = (): LiveFormula => ({
  result: term('reszta: punkty z jednym trafieniem więcej', MOD_REST, fmtInt(MOD_REST)),
  expr: [term('możliwe stany', SEED_SPACE, fmtInt(SEED_SPACE)), '−', term('punkty odrodzenia', K, fmtInt(K)), '×', term('pełne obroty', MOD_Q, fmtInt(MOD_Q))],
  note: 'Obciążenie modulo: tyle punktów dostaje o jedno trafienie więcej na każde pełne obroty — pomijalnie mało.',
});
/** Najmniejsze p z dwiema cyframi znaczącymi („0,0014”, „0,031”) i poprawka Holma liczona z tej samej liczby (tekst, wzór i tabela). */
export function holmShown(ps: readonly number[]): { p: number; text: string; adj: number } {
  const raw = readBattery(ps).minP, p = raw > 0 ? Number(raw.toPrecision(2)) : 0;
  return { p, text: fmtFixed(p, p > 0 ? Math.max(2, 1 - Math.floor(Math.log10(p))) : 3), adj: Math.min(1, p * TESTS) };
}
const holmFormula = (ps: readonly number[]): LiveFormula => {
  const h = holmShown(ps), p = h.p;
  return { result: term('poprawione najmniejsze p', p * TESTS, fmtFixed(p * TESTS, 2), 'holm'), expr: [term('najmniejsze p', p, h.text), '×', term('liczba testów', TESTS, fmtInt(TESTS))],
    note: 'Procedura Holma dla najmniejszego p: mnożymy je przez liczbę testów (wynik powyżej 1 przycinamy do 1).' };
};

// ───────────── predykcje ─────────────
export const PREDICT_COLL = '13.S6-p-kolizje', PREDICT_EMPTY = '13.S6-p-puste', PREDICT_BATTERY = '13.S6-p-bateria';
const predictColl: PredictTask = {
  kind: 'predykcja', id: PREDICT_COLL, title: 'ile kolizji dałby dobry generator',
  prompt: `Stacja ma ${fmtInt(SESSIONS)} sesji dziennie. Ile par sesji z tym samym ziarnem dziennie dałyby **losowe** ziarna ${SEED_BITS}-bitowe (${fmtInt(SEED_SPACE)} możliwości)?`,
  input: { type: 'number', min: 0, max: 1000, step: 0.001, unit: 'par', format: (v) => `${fmtNum(v, 3)} ${plural(v, 'para', 'pary', 'par', 'pary')}` },
  hints: ['Liczy się liczba par sesji, a nie liczba sesji — tak jak w paradoksie urodzin.', `Par sesji jest ${fmtInt(SESSIONS)} × ${fmtInt(SESSIONS - 1)} / 2, czyli prawie 50 milionów.`, `${fmtInt(SESSIONS)} × ${fmtInt(SESSIONS - 1)} / 2 / ${fmtInt(SEED_SPACE)} = ${fmtFixed(EXP_RANDOM, 3)}`],
  explanation: `Każda z prawie 50 milionów par ma szansę 1 na ${fmtInt(SEED_SPACE)}, że ziarna się zgadzają. Razem ${fmtFixed(EXP_RANDOM, 3)} pary dziennie, czyli jedna para mniej więcej raz na ${fmtInt(Math.round(1 / EXP_RANDOM))} dni.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = collisionVerdict(g);
    const comment = verdict === 'trafione' ? 'Dobra kotwica. Teraz zestaw ją z tym, co pokazują dane.'
      : g === 0 || !(g > 0) ? `Dwa miliardy możliwości to dużo, ale par sesji jest prawie 50 milionów — dlatego wynik nie jest zerem (paradoks urodzin).`
        : g > 1 ? 'To raczej liczba, którą widać w danych. Dobry generator daje kolizję rzadziej niż raz na miesiąc.'
          : 'Rząd wielkości dobry; policz dokładniej: liczba par / liczba ziaren.';
    return { truthText: `${fmtFixed(EXP_RANDOM, 3)} pary dziennie`, verdict, comment };
  },
  samples: { correct: Math.round(EXP_RANDOM * 1000) / 1000, wrong: 0 },
};
const predictEmpty: PredictTask = {
  kind: 'predykcja', id: PREDICT_EMPTY, title: 'ile komórek tablicy par będzie pustych',
  prompt: `Ułożymy ${fmtInt(PAIRS)} par (punkt odrodzenia, następny punkt tego samego gracza) w tablicę ${K} × ${K}. **Ile z ${CELLS} komórek będzie pustych?** Pamiętaj zgłoszenie testerów.`,
  input: { type: 'number', min: 0, max: CELLS, step: 1, format: (v) => fmtCount(v, 'komórka', 'komórki', 'komórek') },
  hints: ['Testerzy mówią: po punkcie parzystym następny jest zawsze nieparzysty.', `Ile komórek tablicy ${K} × ${K} łączy dwa punkty tej samej parzystości?`, `Parzysty → parzysty: 3 × 3 = 9 komórek; nieparzysty → nieparzysty: 3 × 3 = 9; razem 9 + 9 = 18.`],
  explanation: 'Ostatni bit stanu LCG o zakresie 2³¹ zmienia się co krok, a reszta z dzielenia przez 6 ma tę samą parzystość co stan. Dlatego żadna para nie łączy dwóch punktów tej samej parzystości.',
  reveal: (answer, state) => {
    const truth = emptyCells((state as State).day.table), g = Number(answer), verdict = emptyVerdict(g, truth);
    return { truthText: fmtCount(truth, 'komórka', 'komórki', 'komórek'), verdict,
      comment: verdict === 'trafione' ? 'Dokładnie: połowa tablicy pusta, bo parzystość przełącza się co krok.' : g === 0 ? 'Równy histogram nie gwarantuje pełnej tablicy par: pusta jest połowa komórek.' : 'Policz komórki, w których obie liczby mają tę samą parzystość.' };
  },
  samples: { correct: 18, wrong: 0 },
};
const predictBattery: PredictTask = {
  kind: 'predykcja', id: PREDICT_BATTERY, title: 'jeden oblany test na dwadzieścia',
  prompt: `Po naprawie puszczamy baterię ${TESTS} testów. Załóżmy, że jeden test dał p = 0,031, a pozostałe ponad 0,05. **Co robimy?**`,
  input: { type: 'choice', options: [
    { id: 'odrzucamy', text: 'odrzucamy nowy generator' },
    { id: 'oczekiwane', text: 'nic — taki wynik jest oczekiwany' },
    { id: 'powtarzamy', text: 'powtarzamy ten jeden test na nowym ciągu' },
  ] },
  hints: [`Ile testów jest w baterii i jak często dobry generator daje p < 0,05 w jednym teście?`, `Szansa, że żaden z ${TESTS} testów nie da p < 0,05, to 0,95 do potęgi ${TESTS}.`, `1 − 0,95${sup(TESTS)} = ${fmtPct(FALSE_ALARM)}; Holm: 0,031 × ${TESTS} = ${fmtNum(0.031 * TESTS)}, więcej niż 0,05.`],
  explanation: `Przy ${TESTS} testach dobry generator daje co najmniej jedno p < 0,05 w ${fmtPct(FALSE_ALARM)} baterii. Po poprawce Holma 0,031 × ${TESTS} = ${fmtNum(0.031 * TESTS)} — nic istotnego. Powtórka tego testu na nowym ciągu to dobra praktyka: jeśli p wróci do zwykłych wartości, zamykamy sprawę.`,
  reveal: (answer) => {
    const a = String(answer);
    const verdict = a === 'oczekiwane' ? 'trafione' : a === 'powtarzamy' ? 'blisko' : 'daleko';
    const comment = a === 'oczekiwane' ? 'Tak: jeden fałszywy alarm na dwadzieścia testów to norma, a nie nowy problem.'
      : a === 'powtarzamy' ? 'Rozsądne i stosowane w praktyce, ale już sama poprawka Holma mówi: nic istotnego.'
        : `Bateria sama produkuje fałszywe alarmy: dobry generator ma ${fmtPct(FALSE_ALARM)} szans na co najmniej jedno p < 0,05.`;
    return { truthText: 'nic — wynik oczekiwany (najwyżej powtórka tego testu)', verdict, comment };
  },
  samples: { correct: 'oczekiwane', wrong: 'odrzucamy' },
};

// ───────────── kroki ─────────────
const hist = (d: Day): string => fmtList(d.counts.map((c) => fmtInt(c)), 'i');
const passText = (p: number): string => (p >= ALPHA ? 'przechodzi' : 'nie przechodzi');

const steps: Array<Step<State>> = [
  {
    id: 'kolizje', title: 'Kolizje: ile powinno ich być?', predict: predictColl,
    what: (s) => {
      const d = s.day, lg = Math.round(log10PoissonAtLeast(d.pairs, EXP_RANDOM));
      return `Grupujemy sesje po ziarnie i liczymy pary z tym samym ziarnem, czyli [[kolizja|kolizje]] (collisions). W tym losowaniu jest ich ${fmtInt(d.pairs)}, a ${fmtCount(d.sharing, 'sesja dzieli', 'sesje dzielą', 'sesji dzieli')} ziarno z inną sesją.\n\nKotwica z [[paradoks urodzin|paradoksu urodzin]] (birthday problem): ${fmtInt(SESSIONS)} × ${fmtInt(SESSIONS - 1)} / 2 / ${fmtInt(SEED_SPACE)} = ${fmtFixed(EXP_RANDOM, 3)} pary dziennie przy losowych ziarnach.${lg < -3 ? ` Szansa na co najmniej ${fmtCount(d.pairs, 'parę', 'pary', 'par')} przy takiej średniej to ok. 10${sup(lg)} — to nie pech.` : ''}`;
    },
    why: `Najpierw kotwica: co daje dobry generator. Dopiero z nią widać, że ${fmtInt(SESSIONS)} sesji to za mało, żeby kolizje zdarzały się codziennie. W kroku ${stepNo('zegar')} szukamy, skąd się biorą.`,
    formulas: () => expectedFormulas(),
    apply: (s) => ({ ...s, stage: 1 }),
  },
  {
    id: 'zegar', title: 'Przyczyna: ziarno z zegara',
    what: (s) => {
      const d = s.day;
      return `Powiększamy godzinę ${hourText(RESTART_H)}: po restarcie ${fmtInt(RUSH)} graczy łączy się w ${fmtInt(RUSH_MS)} ms. Serwer liczy [[ziarno]] (seed) z czasu startu w milisekundach, więc dwie sesje z tej samej milisekundy dostają to samo ziarno.\n\nOczekiwane pary w tłoku: ${fmtInt(RUSH)} × ${fmtInt(RUSH - 1)} / 2 / ${fmtInt(RUSH_MS)} = ${fmtFixed(EXP_RUSH, 2)}. W tym losowaniu: ${fmtInt(d.rushPairs)} w tłoku i ${fmtInt(d.pairs - d.rushPairs)} poza nim (oczekiwane poza tłokiem ${fmtFixed(EXP_REST, 2)}). Generator jest deterministyczny: to samo ziarno daje ten sam [[stan generatora]] (generator state) na starcie, więc te same odrodzenia i łupy.`;
    },
    why: `Problem nie siedzi w przepisie LCG, tylko w tym, skąd bierze się ziarno (katalog typowych błędów, rodzina F: „ziarno z zegara”). Kolizje są wyjaśnione. W kroku ${stepNo('histogram')} sprawdzamy drugie zgłoszenie: rozkład punktów odrodzenia.`,
    formulas: () => rushFormulas(),
    apply: (s) => ({ ...s, stage: 2 }),
  },
  {
    id: 'histogram', title: 'Równomierność: histogram odrodzeń',
    what: (s) => {
      const c = chiOf(s.day.counts);
      return `Liczymy, ile z ${fmtInt(SPAWNS)} odrodzeń wypadło w każdym z ${K} punktów: ${hist(s.day)}. Oczekiwane: ${fmtInt(SPAWNS)} / ${K} = ${fmtFixed(SPAWNS / K, 1)} w każdym.\n\n[[statystyka chi-kwadrat|Statystyka chi-kwadrat]] (chi-squared statistic) = suma (zaobserwowane − oczekiwane)² / oczekiwane = ${fmtFixed(chiFormula(s.day.counts, '').result.value, 2)} przy ${K - 1} stopniach swobody, ${pText(c.pValue)}. Test równomierności ${passText(c.pValue)}${c.pValue >= ALPHA ? '' : ' w tym losowaniu (zdarza się to dobremu generatorowi w 5% dni)'}.`;
    },
    why: `Test zgodności liczebności patrzy tylko na to, czy każdy punkt wypada równie często — i to jest pułapka z lekcji o badaniu generatorów. Nie widzi kolejności. W kroku ${stepNo('pary')} sprawdzamy, co następuje po czym.`,
    formulas: (s) => [chiFormula(s.day.counts, 'histogramu')],
    apply: (s) => ({ ...s, stage: 3 }),
  },
  {
    id: 'pary', title: 'Pary kolejnych odrodzeń', predict: predictEmpty,
    what: (s) => {
      const d = s.day, c = chiOf(d.table), empty = emptyCells(d.table);
      return `Każdy gracz odradza się ${fmtInt(PER_SESSION)} razy, więc daje ${PER_SESSION - 1} pary (punkt, następny punkt): razem ${fmtInt(SESSIONS)} × ${PER_SESSION - 1} = ${fmtInt(PAIRS)}. To [[test par i trójek]] (serial test). Pustych komórek: ${fmtInt(empty)} z ${CELLS}; chi-kwadrat = ${fmtFixed(c.statistic, 0)} przy ${CELLS - 1} stopniach swobody, ${pText(c.pValue)}.\n\nPrzyczyna to [[niskie bity]] (low-order bits). Nowy stan = ${fmtInt(LCG.multiplier)} × stan + ${fmtInt(LCG.increment)}: mnożnik i przyrost są nieparzyste, więc parzysty stan daje nieparzysty, a nieparzysty — parzysty. Ostatni bit kolejnych stanów: ${d.bits.join(' ')}. Stan mod ${K} ma tę samą parzystość co stan, bo ${K} jest parzyste.`;
    },
    why: 'Generator zły dla par może mieć idealny histogram: testy patrzą na różne wady. Mamy dwie przyczyny — źródło ziarna i niski bit. Teraz naprawa obu.',
    formulas: (s) => [chiFormula(s.day.table, 'tablicy par')],
    apply: (s) => ({ ...s, stage: 4 }),
  },
  {
    id: 'naprawa', title: 'Naprawa u źródła',
    what: (s) => {
      const f = s.fix!, c = chiOf(f.table);
      return `Ziarno = SplitMix64([[skrót]](gracz_id, sesja_id)). [[splitmix|SplitMix64]] (SplitMix) to [[generator licznikowy]] (counter-based generator): stan to licznik, a wyjście — jego wymieszanie. Zegar znika, więc różne sesje dostają różne ziarna bez względu na chwilę startu. Punkt odrodzenia bierzemy z górnych bitów [[metoda odrzucania|metodą odrzucania]] (rejection method).\n\nPo naprawie, na tych samych startach i graczach: ${fmtCount(f.pairs, 'para', 'pary', 'par')} z tym samym ziarnem (oczekiwane ${fmtExp(EXP_64)} dziennie przy 64 bitach), ${fmtInt(emptyCells(f.table))} pustych komórek, chi-kwadrat tablicy par = ${fmtFixed(c.statistic, 0)}, ${pText(c.pValue)}.${c.pValue < ALPHA ? ` Pojedynczy test raz na ${fmtInt(1 / ALPHA)} razy daje p < ${fmtNum(ALPHA)} także przy dobrym generatorze — w kroku ${stepNo('bateria')} zobaczymy, jak czytać wiele testów naraz.` : ''}\n\nCzy winne było [[obciążenie modulo]] (modulo bias)? ${fmtInt(SEED_SPACE)} − ${K} × ${fmtInt(MOD_Q)} = ${MOD_REST}, więc ${MOD_REST} z ${K} punktów dostają 1 trafienie więcej na ${fmtInt(MOD_Q)} — pomijalne.`;
    },
    why: `Naprawiamy przyczyny (źródło ziarna i niski bit), a nie objaw: dosypanie losowego opóźnienia do startu tylko rozrzedziłoby kolizje. Obciążenie modulo policzone i wykluczone — studium uczy też, czego nie obwiniać. W kroku ${stepNo('bateria')} pełna bateria testów.`,
    formulas: () => [modFormula()],
    apply: (s, env) => ({ ...s, stage: 5, fix: simulateDay(env, FIX_CFG) }),
  },
  {
    id: 'bateria', title: `Bateria ${TESTS} testów po naprawie`, predict: predictBattery,
    what: (s) => {
      const r = readBattery(s.ps!), h = holmShown(s.ps!), p = h.p;
      const which = fmtList(r.minAt.map((i) => `${i + 1} (${BATTERY_NAMES[i]})`));
      const below = r.below === 0 ? `Żaden test nie dał p < ${fmtNum(ALPHA)}.` : `${r.below === 1 ? 'Jeden test dał' : `${fmtCount(r.below, 'test dał', 'testy dały', 'testów dało')}`} p < ${fmtNum(ALPHA)}.`;
      return `Każdy z ${TESTS} testów dostaje własny ciąg ${fmtInt(BATTERY_N)} wyjść nowego generatora. ${below} Najmniejsze p = ${h.text} — test ${which}.\n\nSzansa co najmniej jednego p < ${fmtNum(ALPHA)} przy dobrym generatorze: 1 − 0,95${sup(TESTS)} = ${fmtPct(FALSE_ALARM)}. Poprawka Holma: ${h.text} × ${TESTS} = ${fmtFixed(p * TESTS, 2)}${h.adj < ALPHA ? ', poniżej 0,05 — ten test trzeba powtórzyć na nowym ciągu.' : `, ${p * TESTS > 1 ? 'po przycięciu 1, ' : ''}więcej niż ${fmtNum(ALPHA)} — nic istotnego.`}`;
    },
    why: 'Bateria sama produkuje fałszywe alarmy — to [[problem wielokrotnych porównań]] (multiple comparisons problem). Czytamy ją z poprawką ([[procedura holma|procedura Holma]], Holm procedure), a pojedynczy niski wynik najwyżej sprawdzamy powtórką.',
    formulas: (s) => [holmFormula(s.ps!)],
    apply: (s, env) => ({ ...s, stage: 6, ps: battery('splitmix64', batteryBase(env)) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const h = holmShown(s.ps!);
      return `Generator nie był w porządku z dwóch powodów. Pierwszy: ziarno z zegara — ${fmtCount(s.day.pairs, 'para', 'pary', 'par')} z tym samym ziarnem w tym losowaniu przy oczekiwanych ${fmtFixed(EXP_RANDOM, 3)}, czyli identyczne łupy w tłoku po restarcie. Drugi: naprzemienna parzystość odrodzeń (niski bit LCG) — histogram tego nie widzi, tablica par tak.\n\nPo naprawie (ziarno ze skrótu identyfikatorów przez SplitMix64, górne bity z odrzucaniem) bateria ${TESTS} testów ${h.adj < ALPHA ? 'ma jeden wynik do powtórki' : 'nie pokazuje nic ponad przypadek'}.`;
    },
    why: 'Telemetria wystarczyła do diagnozy: kolumny `ziarno`, `czas_startu_ms`, `punkt_odrodzenia` i numer odrodzenia w sesji.',
    apply: (s) => ({ ...s, stage: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '13.S6', title: 'Czy nasz generator ziaren jest w porządku?', part: 13, level: 'rdzeń', requires: ['4.19'], defaultSeed: DEFAULT_SEED_S6,
  question: `Gracze po restarcie serwera dostają te same łupy. Generator, dane czy pech? Ziarno sesji liczy serwer: ziarno = (${fmtInt(LCG.multiplier)} × czas_ms + ${fmtInt(LCG.increment)}) mod 2${sup(SEED_BITS)}, a kolejne punkty odrodzenia to kolejne stany tego LCG mod ${K}. Stacja ma ${fmtInt(SESSIONS)} sesji dziennie. Testerzy mówią: „po punkcie parzystym następny jest zawsze nieparzysty”. Histogram ${fmtInt(SPAWNS)} odrodzeń jest równy. Czy generator jest w porządku — i jak to sprawdzić na danych z telemetrii?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
