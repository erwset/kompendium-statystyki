/**
 * Lekcja 9.7 „Naprawiliśmy dziesięć najgorszych sektorów — czy to my?” (Regresja do średniej).
 *
 * Jeden świat (STREAM_WORLD): 60 sektorów, tydzień 1 i tydzień 2 bez żadnej naprawy. Kroki 1–4: wybór najgorszych,
 * „poprawa” z niczego, najlepsze też wracają. Krok 5: prawda (poziom + szum). Krok 6: rzetelność i wzór.
 * Krok 7: wykres tydzień 1 × tydzień 2. Krok 8: suwak szumu (ten sam świat, inna skala szumu). Krok 9: losowa połowa (STREAM_HALF).
 */
import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtSigned, NO_VALUE } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { worstZonesTruth } from '../../world';
import {
  BETWEEN, DEFAULT_SEED_97, HALF_EFFECT, K, MU, N, NOISE, REL, STREAM_HALF, TOTAL_SD, TRUTH, corr, drawWorld, expectedNext, guessVerdict3,
  HALF_SIM_OFFLINE, randomHalf, reliability, spread, stepNo, type Half, type World,
} from './model';
import { f1, f2, ms2, r2, s2, scatterScene, sectorScene, shownGroup, table, type Row } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** Ile kroków wykonano (0…9). */
  phase: number;
  world: World;
  /** Krok 8: ten sam świat z szumem z suwaka. */
  noisy: World | null;
  /** Krok 9: losowa połowa najgorszych naprawiona. */
  half: Half | null;
}

const showTruth = (env: Env): boolean => env.params.prawda !== false;
const noiseOf = (env: Env): number => Number(env.params.szum ?? NOISE);
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const T2 = f2(TRUTH.expectedWorstWeek1), T2b = f2(TRUTH.expectedWorstWeek2), TC = f2(-TRUTH.expectedWorstChange);
const kSek = `${fmtInt(K)} sektorów`;
/** Średnia Stacji w tygodniu do pokazania: z sumy zaokrąglonej do 2 miejsc. */
const stMean = (xs: readonly number[]): number => r2(r2(xs.reduce((a, b) => a + b, 0)) / xs.length);
const REPORT = fmtSigned(TRUTH.expectedWorstChange, 1), X_ONE = 26, NOISE_HI = 4;

// ───────────────────────────── tabela nad wykresem ─────────────────────────────

function groupTable(s: State): Row[] {
  const w = s.world, g = shownGroup(w, w.worst), b = shownGroup(w, w.best), p = s.phase;
  const rows: Row[] = [{ name: `${fmtInt(K)} najgorszych`, cells: [f2(g.m1), p >= 3 ? f2(g.m2) : NO_VALUE, p >= 3 ? s2(g.change) : NO_VALUE], tag: 'wybrane', strong: true }];
  if (p >= 4) rows.push({ name: `${fmtInt(K)} najlepszych`, cells: [f2(b.m1), f2(b.m2), s2(b.change)], tag: 'wybrane' });
  if (p === 5) rows.push({ name: 'szum najgorszych', cells: [s2(g.noise1), s2(g.noise2), s2(r2(g.noise2 - g.noise1))], tag: 'szum' });
  if (p === 6) rows.push({ name: 'oczekiwane ze wzoru', cells: [f2(g.m1), f2(r2(expectedNext(g.m1))), s2(r2(r2(expectedNext(g.m1)) - g.m1))], tag: 'wzor' });
  const m1 = stMean(w.w1), m2 = stMean(w.w2);
  rows.push({ name: 'Stacja: średnia', cells: [f2(m1), p >= 3 ? f2(m2) : NO_VALUE, p >= 3 ? s2(r2(r2(m2) - r2(m1))) : NO_VALUE], tag: 'srednia' });
  if (p >= 4) rows.push({ name: 'Stacja: rozrzut', cells: [f2(spread(w.w1)), f2(spread(w.w2)), s2(r2(r2(spread(w.w2)) - r2(spread(w.w1))))] });
  return rows;
}
const COLS = ['tydzień 1', 'tydzień 2', 'zmiana'];

const CAPTIONS: Record<number, string> = {
  1: 'Każda kropka to sektor w tygodniu 1, od najszybszego do najwolniejszego.',
  2: 'Obwódki: sektory wybrane „do naprawy”.',
  3: 'Pomarańczowe kropki: tydzień 2 bez żadnej zmiany. Kreski pokazują drogę każdej kropki.',
  4: 'Najgorsze zjeżdżają w dół, najlepsze podjeżdżają w górę. Środek stoi.',
  5: 'Przerywane kreski: prawdziwy poziom sektora. Jasny odcinek do niebieskiej kropki: szum tygodnia 1.',
  6: 'Tabela: oczekiwany tydzień 2 najgorszych ze wzoru obok wyniku z tego losowania.',
};

function view(s: State, env: Env, week2: number | null = null): SceneSpec {
  const p = s.phase, w = s.world;
  if (p === 0) return sectorScene({ w, empty: true, caption: `Za chwilę: ${fmtInt(N)} sektorów Stacji w tygodniu 1.` });
  if (p === 7) {
    const c = corr(w);
    return scatterScene({ w, caption: 'Każdy punkt to sektor: tydzień 1 w poziomie, tydzień 2 w pionie.',
      overlays: [table('tabela', 'W tym losowaniu', ['wartość'], [{ name: 'korelacja tygodni', cells: [f2(c)], tag: 'prosta' }, { name: 'nachylenie prostej', cells: [f2(slopeShown(w))], tag: 'prosta', strong: true }, { name: 'rzetelność (prawda)', cells: [f2(REL)] }])] });
  }
  if (p === 8) {
    const nw = s.noisy!, g = shownGroup(nw, nw.worst), noise = noiseOf(env);
    return sectorScene({ w: nw, week2: 1, outline: nw.worst, caption: `Szum tygodnia ${fmtNum(noise, 1)} ms. Obwódki: najgorsze według tygodnia 1 przy tym szumie.`,
      overlays: [table('tabela', `Szum ${fmtNum(noise, 1)} ms`, COLS, [{ name: `${fmtInt(K)} najgorszych`, cells: [f2(g.m1), f2(g.m2), s2(g.change)], tag: 'wybrane', strong: true }])] });
  }
  if (p >= 9) {
    const h = s.half!, t = shownGroup(w, h.treated, h.w2), c = shownGroup(w, h.control, h.w2);
    return sectorScene({ w, week2: 1, w2: h.w2, outline: h.control, outline2: h.treated, caption: 'Mocne obwódki: wybrane, ale bez naprawy. Słabe obwódki: wylosowane do naprawy.',
      overlays: [table('tabela', `Prawdziwy efekt naprawy ${s2(HALF_EFFECT)} ms`, COLS, [
        { name: `naprawione (${fmtInt(h.treated.length)})`, cells: [f2(t.m1), f2(t.m2), s2(t.change)], tag: 'naprawione' },
        { name: `nienaprawione (${fmtInt(h.control.length)})`, cells: [f2(c.m1), f2(c.m2), s2(c.change)], tag: 'wybrane' },
        { name: 'różnica zmian', cells: [NO_VALUE, NO_VALUE, s2(r2(t.change - c.change))], strong: true },
      ])] });
  }
  return sectorScene({
    w, week2: p >= 3 ? 1 : week2, outline: p >= 2 ? w.worst : undefined, outline2: p >= 4 ? w.best : undefined, truth: (p === 5 || p === 6) && showTruth(env),
    caption: CAPTIONS[p], overlays: [table('tabela', 'Średni czas klatki [ms]', COLS, groupTable(s))],
  });
}

/** Nachylenie do pokazania = korelacja × rozrzut tygodnia 2 / rozrzut tygodnia 1, z pokazanych liczb. */
function slopeShown(w: World): number { return r2((r2(corr(w)) * r2(spread(w.w2))) / r2(spread(w.w1))); }

const setup = (env: Env): State => ({ phase: 0, world: drawWorld(env), noisy: null, half: null });

// ───────────────────────────── predykcja kroku 3 ─────────────────────────────

export const PREDICT_W2 = '9.7-p-tydzien2';
const SAMPLE = ((): { m1: number; m2: number } => { const w = drawWorld(makeEnv(DEFAULT_SEED_97, {})), g = shownGroup(w, w.worst); return { m1: g.m1, m2: g.m2 }; })();
const predictW2: PredictTask = {
  kind: 'predykcja', id: PREDICT_W2, title: 'tydzień 2 najgorszych',
  prompt: `Obwódki to ${fmtInt(K)} najgorszych sektorów tygodnia 1; ich średnia stoi w tabeli. **Nikt niczego nie zmienił. Jaka będzie średnia tych ${kSek} w tygodniu 2?** Ustaw suwak.`,
  input: { type: 'slider', min: 18, max: 27, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'Zastanów się, dlaczego akurat te sektory trafiły na listę: tylko dlatego, że są naprawdę wolne?',
    'Część nadwyżki nad średnią Stacji to stała cecha sektora, a część to pech tego tygodnia. Pech się nie powtarza.',
    `W tym świecie połowa wariancji pomiarów (rozrzutu w kwadratach) to prawdziwe różnice: oczekiwany tydzień 2 = ${fmtInt(MU)} + ${fmtNum(REL, 2)} × (średnia z tygodnia 1 − ${fmtInt(MU)}).`,
  ],
  explanation: `Wybrane sektory wracają mniej więcej do połowy drogi do średniej Stacji (${fmtInt(MU)} ms), choć nikt ich nie dotknął.`,
  reveal: (answer, state) => {
    const w = (state as State).world, g = shownGroup(w, w.worst), e = r2(expectedNext(g.m1)), a = Number(answer);
    const verdict = guessVerdict3(a, g.m1, g.m2, e);
    const anchor = `Ze wzoru: ${fmtInt(MU)} + ${fmtNum(REL, 2)} × (${f2(g.m1)} − ${fmtInt(MU)}) = ${ms2(e)}; w tym losowaniu wyszło ${ms2(g.m2)}.`;
    const comment = Math.abs(a - g.m1) < Math.min(Math.abs(a - g.m2), Math.abs(a - e))
      ? `Kusi „nic się nie zmieniło, więc tyle samo”. Ale te sektory trafiły na listę częściowo przez pecha w tygodniu 1, a w tygodniu 2 pech jest nowy. ${anchor}`
      : verdict === 'trafione' ? `Tak: połowa nadwyżki wraca. ${anchor}` : `Średnia wraca do połowy drogi między tygodniem 1 a średnią Stacji. ${anchor}`;
    return { truthText: `${ms2(g.m2)} (w tym losowaniu; ze wzoru ${ms2(e)})`, verdict, comment };
  },
  samples: { correct: Math.round(SAMPLE.m2 * 10) / 10, wrong: Math.round(SAMPLE.m1 * 10) / 10 },
};

// ───────────────────────────── wzory ─────────────────────────────

function relFormula(between: number, noise: number): LiveFormula {
  const b2 = between * between, n2 = noise * noise, rel = reliability(between, noise);
  return { result: term('rzetelność', rel, fmtFixed(rel, 2), 'wzor'), expr: [term('rozrzut prawdziwy²', b2, fmtNum(b2, 2), 'poziom'), '/ (', term('rozrzut prawdziwy²', b2, fmtNum(b2, 2), 'poziom'), '+', term('szum²', n2, fmtNum(n2, 2), 'szum'), ')'] };
}
function expectedFormula(m1: number, label: string): LiveFormula {
  const e = r2(expectedNext(m1));
  return { result: term(label, e, f2(e), 'wzor'), expr: [term('średnia Stacji', MU, fmtInt(MU), 'srednia'), '+', term('rzetelność', REL, fmtFixed(REL, 2)), '× (', term('tydzień 1', m1, f2(m1), 'wybrane'), '−', term('średnia Stacji', MU, fmtInt(MU), 'srednia'), ')'] };
}
const changeFormula = (label: string, m1: number, m2: number, tag: string): LiveFormula => ({
  result: term(label, r2(m2 - m1), s2(r2(m2 - m1)), tag), expr: [term('tydzień 2', m2, f2(m2), 'tydzien2'), '−', term('tydzień 1', m1, f2(m1), 'tydzien1')],
});

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'tydzien1', title: `${fmtInt(N)} sektorów, tydzień 1`,
    what: (s) => {
      const w = s.world;
      return `Każda kropka to jeden z ${fmtInt(N)} sektorów Stacji (sektor to wycinek strefy), a jej wysokość to średni czas klatki w tygodniu 1. Kropki stoją od najszybszego sektora (${f1(Math.min(...w.w1))} ms) do najwolniejszego (${f1(Math.max(...w.w1))} ms). Średnia Stacji w tym tygodniu: ${ms2(stMean(w.w1))}, rozrzut ([[odchylenie standardowe]] przez liczbę sektorów): ${ms2(spread(w.w1))}. To wynik jednego tygodnia; prawdziwa średnia wszystkich sektorów w tym świecie wynosi ${fmtInt(MU)} ms i to ją dalej nazywamy średnią Stacji.`;
    },
    why: `Tak wygląda raport, z którego wybiera się sektory „do naprawy”. W kroku ${stepNo('najgorsze')} zaznaczymy te, które wypadły najgorzej.`,
    formulas: (s) => {
      const w = s.world, tot = r2(w.w1.reduce((a, b) => a + b, 0)), m = stMean(w.w1);
      return [{ result: term('średnia Stacji w tygodniu 1', m, f2(m), 'srednia'), expr: [term('suma czasów sektorów', tot, f2(tot), 'tydzien1'), '/', term('liczba sektorów', N, fmtInt(N))] }];
    },
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'najgorsze', title: 'Dziesięć najgorszych',
    what: (s) => {
      const g = shownGroup(s.world, s.world.worst);
      return `Obwódki: ${fmtInt(K)} sektorów z najdłuższym czasem klatki w tygodniu 1. Ich średnia: ${f2(g.sum1)} / ${fmtInt(K)} = ${f2(g.m1)} ms, czyli ${f2(r2(g.m1 - MU))} ms powyżej prawdziwej średniej Stacji (${fmtInt(MU)} ms).`;
    },
    why: `To wszystko, co zespół wie: te sektory zmierzyły się najgorzej. Na tej podstawie w poniedziałek trafiły „do naprawy”. W kroku ${stepNo('tydzien2')} zmierzymy je znowu, bez żadnej naprawy.`,
    formulas: (s) => {
      const g = shownGroup(s.world, s.world.worst);
      return [{ result: term(`średnia ${fmtInt(K)} najgorszych w tygodniu 1`, g.m1, f2(g.m1), 'wybrane'), expr: [term('suma ich czasów', g.sum1, f2(g.sum1), 'tydzien1'), '/', term('liczba sektorów', K, fmtInt(K))] }];
    },
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'tydzien2', title: 'Tydzień 2 bez żadnej naprawy', predict: predictW2,
    what: (s) => {
      const g = shownGroup(s.world, s.world.worst);
      const verdict = g.change < 0 ? `Raport ogłosiłby „poprawę o ${f2(-g.change)} ms”, choć nikt niczego nie naprawił.` : 'W tym losowaniu wyjątkowo nie spadły, ale to rzadkie: średnio spadają o ' + TC + ' ms.';
      return `Nikt niczego nie zmienił, mierzymy znowu. Pomarańczowe kropki to tydzień 2, kreski pokazują drogę każdej kropki. ${fmtInt(K)} najgorszych: średnio ${f2(g.m2)} ms zamiast ${f2(g.m1)} ms, zmiana ${f2(g.m2)} − ${f2(g.m1)} = ${s2(g.change)} ms. ${verdict}`;
    },
    why: `Gdyby w poniedziałek ktoś coś w tych sektorach zmienił, raport przypisałby mu cały ten spadek. W kroku ${stepNo('najlepsze')} sprawdzimy, co w tym czasie działo się z najlepszymi.`,
    formulas: (s) => { const g = shownGroup(s.world, s.world.worst); return [changeFormula(`zmiana ${fmtInt(K)} najgorszych`, g.m1, g.m2, 'wybrane')]; },
    apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 2.5, lead: 'Mierzymy te same sektory tydzień później. Kropki ruszają z miejsc z tygodnia 1.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : view({ ...next, phase: 2 }, env, ease(t))) },
  },
  {
    id: 'najlepsze', title: 'Najlepsze też wracają',
    what: (s) => {
      const w = s.world, b = shownGroup(w, w.best);
      const dir = b.change > 0 ? `pogorszyły się o ${f2(b.change)} ms, choć ich też nikt nie dotykał` : `w tym losowaniu wyjątkowo się nie pogorszyły (zmiana ${s2(b.change)} ms); średnio pogarszają się o ${TC} ms`;
      return `Teraz także ${fmtInt(K)} najlepszych sektorów (najkrótszy czas klatki w tygodniu 1): ${f2(b.m1)} ms w tygodniu 1, ${f2(b.m2)} ms w tygodniu 2, czyli ${dir}. Cała Stacja: średnia ${f2(stMean(w.w1))} i ${f2(stMean(w.w2))} ms, rozrzut ${f2(spread(w.w1))} i ${f2(spread(w.w2))} ms. W prawdzie tego świata oba tygodnie mają średnią ${fmtInt(MU)} ms i rozrzut ${f2(TOTAL_SD)} ms; różnice w tabeli to szum tego losowania.`;
    },
    why: `To nie trend ani skutek naprawy: skrajne wyniki z obu stron wracają w stronę środka, a cała Stacja stoi w miejscu. W kroku ${stepNo('dlaczego')} zobaczymy, skąd ten powrót.`,
    formulas: (s) => { const b = shownGroup(s.world, s.world.best); return [changeFormula(`zmiana ${fmtInt(K)} najlepszych`, b.m1, b.m2, 'wybrane')]; },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'dlaczego', title: 'Dlaczego: pomiar = poziom + szum', controls: ['prawda'],
    what: (s, env) => {
      const g = shownGroup(s.world, s.world.worst);
      const look = showTruth(env) ? 'Przerywane kreski to prawdziwe poziomy sektorów, a jasne odcinki od kreski do niebieskiej kropki to' : 'Włącz „pokaż prawdę”, a zobaczysz prawdziwe poziomy sektorów (przerywane kreski) i';
      return `W symulacji znamy prawdę: pomiar tygodnia = prawdziwy poziom sektora + szum tygodnia. ${look} [[szum]] tygodnia 1: pech albo szczęście (tłum graczy, doczytywanie). Wśród ${fmtInt(K)} najgorszych przeciętny szum tygodnia 1 to ${s2(g.noise1)} ms, a nowy szum tygodnia 2 to ${s2(g.noise2)} ms. Te sektory trafiły na listę częściowo dlatego, że miały pecha. W tygodniu 2 szum jest nowy i średnio wynosi 0. To [[regresja do średniej]] (regression to the mean).`;
    },
    why: 'Wybór „najgorszych według pomiaru” wybiera także pecha, a pech się nie powtarza. Dlatego poprawa pojawia się bez żadnej zmiany. Krok ' + stepNo('wzor') + ' policzy, jak duża powinna być.',
    formulas: (s) => {
      const g = shownGroup(s.world, s.world.worst);
      return [{ result: term(`${fmtInt(K)} najgorszych w tygodniu 1`, g.m1, f2(g.m1), 'wybrane'), expr: [term('średni prawdziwy poziom', g.level, f2(g.level), 'poziom'), '+', term('średni szum tygodnia 1', g.noise1, f2(g.noise1), 'szum')], note: 'Tylko w symulacji: w prawdziwych danych poziomu i szumu nie widać osobno.' }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'wzor', title: 'Ile wróci: wzór', controls: ['prawda'],
    what: (s) => {
      const g = shownGroup(s.world, s.world.worst), e = r2(expectedNext(g.m1));
      return `Jaka część wariancji pomiarów (rozrzutu liczonego w kwadratach) to prawdziwe różnice między sektorami? To [[rzetelność pomiaru]] (reliability): rzetelność = rozrzut prawdziwy² / (rozrzut prawdziwy² + szum²) = ${fmtInt(BETWEEN)}² / (${fmtInt(BETWEEN)}² + ${fmtInt(NOISE)}²) = ${fmtInt(BETWEEN ** 2)} / ${fmtInt(BETWEEN ** 2 + NOISE ** 2)} = ${fmtNum(REL, 2)}. Oczekiwany tydzień 2 = średnia + rzetelność × (tydzień 1 − średnia). Dla ${fmtInt(K)} najgorszych: ${fmtInt(MU)} + ${fmtNum(REL, 2)} × (${f2(g.m1)} − ${fmtInt(MU)}) = ${f2(e)} ms; w tym losowaniu wyszło ${f2(g.m2)} ms. Dla pojedynczego sektora z ${fmtInt(X_ONE)} ms: ${fmtInt(MU)} + ${fmtNum(REL, 2)} × ${fmtInt(X_ONE - MU)} = ${fmtNum(expectedNext(X_ONE), 2)} ms. Bez losowania (prawda tego świata) ${fmtInt(K)} najgorszych ma średnio ${T2} ms w tygodniu 1 i ${T2b} ms w tygodniu 2.`;
    },
    why: `„Powrót” nie jest przypadkowy: da się go przewidzieć, gdy wiadomo, jaka część wariancji to prawdziwe różnice. Wybrane wracają o (1 − rzetelność) swojej nadwyżki, tu o połowę. W kroku ${stepNo('nazwa')} zobaczymy to samo na wykresie tydzień 1 × tydzień 2.`,
    formulas: (s) => [relFormula(BETWEEN, NOISE), expectedFormula(shownGroup(s.world, s.world.worst).m1, `${fmtInt(K)} najgorszych, oczekiwany tydzień 2`)],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'nazwa', title: 'Skąd nazwa',
    what: (s) => {
      const w = s.world, c = r2(corr(w));
      return `Każdy punkt to sektor: w poziomie tydzień 1, w pionie tydzień 2 ([[wykres punktowy]]). Przerywana przekątna to „tydzień 2 = tydzień 1”: tam leżałyby punkty, gdyby pomiar nie miał szumu. Pomarańczowa [[prosta regresji]] z lekcji 9.1 ma [[nachylenie]] = [[korelacja]] × rozrzut tygodnia 2 / rozrzut tygodnia 1 = ${f2(c)} × ${f2(spread(w.w2))} / ${f2(spread(w.w1))} = ${f2(slopeShown(w))}. W prawdzie tego świata korelacja tygodni i nachylenie są równe rzetelności: ${fmtNum(REL, 2)}.`;
    },
    why: 'Gdy oba tygodnie mają ten sam rozrzut, nachylenie prostej równa się korelacji, więc przy korelacji mniejszej od 1 prosta jest bardziej płaska niż przekątna: skrajnym wynikom przewiduje wartości bliższe średniej. Od tego zjawiska wzięła się nazwa „regresja” w metodzie z lekcji 9.1. To ta sama asymetria co w pułapce 1 lekcji 9.1.',
    formulas: (s) => {
      const w = s.world, c = r2(corr(w)), a = r2(spread(w.w2)), b = r2(spread(w.w1)), sl = slopeShown(w);
      return [{ result: term('nachylenie prostej', sl, f2(sl), 'prosta'), expr: [term('korelacja tygodni', c, f2(c), 'prosta'), '×', term('rozrzut tygodnia 2', a, f2(a), 'tydzien2'), '/', term('rozrzut tygodnia 1', b, f2(b), 'tydzien1')], note: 'W tym losowaniu.' }];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'szum', title: 'Suwak szumu', controls: ['szum'],
    what: (s, env) => {
      const noise = noiseOf(env), n2 = noise * noise, rel = reliability(BETWEEN, noise), nw = s.noisy!, g = shownGroup(nw, nw.worst);
      const tr = worstZonesTruth({ noiseSd: noise }), e1 = r2(tr.expectedWorstWeek1), e2 = r2(tr.expectedWorstWeek2);
      const end = noise === 0 ? ' Szum 0: tydzień 2 powtarza tydzień 1, więc nic nie wraca.' : '';
      return `Suwak „szum tygodnia” zmienia, jak daleko tygodniowy pomiar odchodzi od prawdziwego poziomu (te same sektory i te same losowania, inna skala szumu). Teraz szum ${fmtNum(noise, 1)} ms: rzetelność = ${fmtInt(BETWEEN ** 2)} / (${fmtInt(BETWEEN ** 2)} + ${fmtNum(n2, 2)}) = ${fmtInt(BETWEEN ** 2)} / ${fmtNum(BETWEEN ** 2 + n2, 2)} = ${fmtFixed(rel, 2)}. ${fmtInt(K)} najgorszych w tym losowaniu: ${f2(g.m1)} ms, potem ${f2(g.m2)} ms (zmiana ${s2(g.change)} ms). W prawdzie przy tym szumie: ${f2(e1)} ms, potem ${f2(e2)} ms (zmiana ${s2(r2(e2 - e1))} ms).${end}`;
    },
    why: () => {
      const tr = worstZonesTruth({ noiseSd: NOISE_HI });
      return `Im bardziej zaszumiona metryka (krótkie okno, mało sesji w sektorze), tym większa „poprawa z niczego”. Przy szumie 0 nic nie wraca, a przy szumie ${fmtInt(NOISE_HI)} ms rzetelność wynosi ${fmtNum(reliability(BETWEEN, NOISE_HI), 2)} i najgorsze wracają średnio z ${f2(tr.expectedWorstWeek1)} do ${f2(tr.expectedWorstWeek2)} ms, blisko średniej Stacji.`;
    },
    formulas: (s, env) => { const nw = s.noisy!, g = shownGroup(nw, nw.worst); return [relFormula(BETWEEN, noiseOf(env)), changeFormula(`zmiana ${fmtInt(K)} najgorszych`, g.m1, g.m2, 'wybrane')]; },
    apply: (s, env) => ({ ...s, phase: 8, noisy: drawWorld(env, noiseOf(env)) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź i sprawdzian',
    what: (s) => {
      const w = s.world, g = shownGroup(w, w.worst), h = s.half!, t = shownGroup(w, h.treated, h.w2), c = shownGroup(w, h.control, h.w2), sim = HALF_SIM_OFFLINE;
      const d = r2(t.change - c.change);
      return `Bez żadnej zmiany ${fmtInt(K)} najgorszych sektorów zmieniło się w tym losowaniu o ${s2(g.change)} ms, a w prawdzie tego świata średnio o ${s2(r2(TRUTH.expectedWorstChange))} ms. Raport „optymalizacja dała ${REPORT} ms” nie mówi więc nic o optymalizacji.\n\nUczciwy plan: z wybranych ${kSek} losowo naprawić ${fmtInt(h.treated.length)}, a ${fmtInt(h.control.length)} zostawić; efekt = zmiana naprawionych − zmiana nienaprawionych. Na scenie prawdziwy efekt naprawy to ${s2(HALF_EFFECT)} ms: naprawione zmieniły się o ${s2(t.change)} ms, nienaprawione o ${s2(c.change)} ms, różnica ${s2(d)} ms. W ${fmtInt(sim.runs)} symulacjach takiego sprawdzianu (policzonych poza aplikacją) różnica wychodzi średnio ${fmtSigned(sim.mean, 1)} ms, czyli tyle, ile prawdziwy efekt, ale z typowym rozrzutem ${f1(sim.sd)} ms. Przy ${fmtInt(h.treated.length)} + ${fmtInt(h.control.length)} sektorach to za mało: trzeba więcej sektorów albo tygodni (lekcja 11.15).`;
    },
    why: 'Wylosowana połowa przeszła ten sam wybór co naprawiona (ten sam pech w tygodniu 1) i różni się od niej tylko naprawą. Regresja do średniej działa na obie połowy tak samo, więc w różnicy zmian się odejmuje. Porównanie z resztą sektorów tego nie daje (pułapka 2).',
    formulas: (s) => {
      const w = s.world, h = s.half!, t = shownGroup(w, h.treated, h.w2), c = shownGroup(w, h.control, h.w2);
      return [{ result: term('efekt naprawy (oszacowanie)', r2(t.change - c.change), s2(r2(t.change - c.change)), 'naprawione'), expr: [term('zmiana naprawionych', t.change, s2(t.change), 'naprawione'), '− (', term('zmiana nienaprawionych', c.change, s2(c.change), 'wybrane'), ')'], note: `W tym losowaniu; prawdziwy efekt ${s2(HALF_EFFECT)} ms.` }];
    },
    apply: (s, env) => ({ ...s, phase: 9, half: randomHalf(s.world, env.rng(STREAM_HALF), HALF_EFFECT) }),
  },
];

const lesson: Lesson<State> = {
  id: '9.7', title: 'Naprawiliśmy dziesięć najgorszych sektorów — czy to my?', part: 9, level: 'rdzeń', requires: ['1.10'], defaultSeed: DEFAULT_SEED_97,
  question: `W poniedziałek zespół wybrał ${kSek} Stacji (z ${fmtInt(N)}) z najdłuższym czasem klatki w ubiegłym tygodniu (średnio ok. ${fmtNum(TRUTH.expectedWorstWeek1, 1)} ms przy średniej Stacji ${fmtInt(MU)} ms) i „zoptymalizował” je. Tydzień później te same sektory mają średnio ok. ${fmtNum(TRUTH.expectedWorstWeek2, 1)} ms. Raport: „optymalizacja dała ${REPORT} ms”. Co by się stało, gdyby nikt niczego nie dotknął?`,
  params: [
    { id: 'prawda', label: 'pokaż prawdę', kind: 'toggle', default: true, help: `Kroki ${stepNo('dlaczego')}–${stepNo('wzor')}: prawdziwe poziomy sektorów (znane tylko w symulacji).` },
    { id: 'szum', label: 'szum tygodnia', kind: 'slider', default: NOISE, min: 0, max: 4, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms`, help: `Krok ${stepNo('szum')}: rozrzut szumu tygodniowego pomiaru; prawdziwe poziomy różnią się o ${fmtInt(BETWEEN)} ms.` },
  ],
  setup, steps, view: (s, env) => view(s, env), sandbox, traps, tasks, sheet,
};
export default lesson;
