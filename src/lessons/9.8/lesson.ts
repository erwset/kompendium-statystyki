/**
 * Lekcja 9.8 — Regresja logistyczna: „Czy dłuższa pierwsza sesja to większa szansa powrotu?”.
 * Kroki 1–5 na 240 graczach w czterech koszykach (stała tablica), krok 6 na 400 graczach z generatora
 * (suwaki przesunięcia i współczynnika), krok 7 wraca do 240 graczy. Faza = liczba wykonanych kroków.
 */
import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  B0, B0_R, B1, B1_R, BINS, BIN_ROWS, DEFAULT_SEED_98, DEFAULT_WORLD, LIN_A, LIN_AT, LIN_B, LIN_PRED_PCT, LL_FLAT, LL_STEP5, N_BIG, N_GROUPED, N_RETURNED, ODDS_AT, ODDS_TRUTH,
  OR10, OR10_CI, PER_BIN, P_NULL, SHIFT, chance, drawModelWorld, fitCloud, gainPp, groupedCloud, lineVerdict, linZ, logLik, oddsOf, oddsVerdict, rd, stepNo,
  type Cloud,
} from './model';
import { BIN_AUX, BIN_MARKS, SPLIT, TALL, binMarksOf, binsTable, sceneOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; big: Cloud | null }

export const PROBE = 25, ANS_A = 35, ANS_B = 10, G1 = 10, G2 = 40;
const setup = (_env: Env): State => ({ phase: 0, big: null });

const groupedCache = new WeakMap<object, Cloud>();
const groupedOf = (env: Env): Cloud => {
  let c = groupedCache.get(env);
  if (!c) { c = groupedCloud(env); groupedCache.set(env, c); }
  return c;
};

/** Krzywa z suwaków (krok 6): przesunięcie do 0,01, współczynnik do 0,001 — tyle, ile pokazują suwaki. */
export const paramsLine = (env: Env): { b0: number; b1: number } => ({ b0: rd(Number(env.params.przesuniecie ?? 0), 2), b1: rd(Number(env.params.wspolczynnik ?? 0), 3) });

const CAPTION: Record<number, string> = {
  0: 'Wykres czeka na graczy: w poziomie czas pierwszej sesji, w pionie szansa powrotu.',
  1: 'Niebieska kulka to gracz. Kwadrat to odsetek powrotów w koszyku.',
  2: 'Prosta wchodzi w pasy „niemożliwe”: szansa większa niż 100% nie istnieje.',
  3: 'Przerywana prosta jest odrzucona; tabela liczy kursy koszyków.',
  4: 'Na dolnym wykresie kwadraty leżą na jednej prostej.',
  5: 'Pomarańczowa krzywa S: szansa liczona z prostej z dolnego wykresu.',
  6: 'Suwaki ustawiają krzywą; kwadraty to odsetki w przedziałach po 10 minut.',
  7: 'Krzywa S dla 240 graczy z koszyków i dwa czasy z odpowiedzi.',
};

const probes = (ms: number[]) => ({ b0: B0_R, b1: B1_R, ms });
const auxOf = (fly: number, line: number, probe?: number) => ({ fly, line, b0: B0_R, b1: B1_R, rows: BIN_AUX, probe });
const linOpt = (grow: number, dashed: boolean) => ({ a: LIN_A, b: LIN_B, grow, dashed });
const curve5 = (grow = 1) => [{ key: 'm', b0: B0, b1: B1, color: 'orange' as const, grow }];

function view(s: State, env: Env): SceneSpec {
  const g = groupedOf(env), p = s.phase, caption = CAPTION[p];
  if (p === 0) return sceneOf({ lay: TALL, caption });
  if (p === 1) return sceneOf({ lay: TALL, cloud: g, marks: BIN_MARKS, caption });
  if (p === 2) return sceneOf({ lay: TALL, cloud: g, marks: BIN_MARKS, lin: linOpt(1, false), strips: 1, caption });
  if (p === 3) return sceneOf({ lay: SPLIT, cloud: g, marks: BIN_MARKS, lin: linOpt(1, true), strips: 1, table: binsTable(), caption });
  if (p === 4) return sceneOf({ lay: SPLIT, cloud: g, marks: BIN_MARKS, lin: linOpt(1, true), aux: auxOf(1, 1), caption });
  if (p === 5) return sceneOf({ lay: SPLIT, cloud: g, marks: BIN_MARKS, lin: linOpt(1, true), curves: curve5(), probes: probes([PROBE]), aux: auxOf(1, 1, PROBE), caption });
  if (p === 6 && s.big) {
    const { b0, b1 } = paramsLine(env);
    return sceneOf({ lay: TALL, cloud: s.big, marks: binMarksOf(s.big).marks, curves: [{ key: 'suwaki', b0, b1, color: 'accent' }], caption });
  }
  return sceneOf({ lay: TALL, cloud: g, marks: BIN_MARKS, curves: curve5(), probes: probes([ANS_A, ANS_B]), caption });
}

// ───────────── wzory ─────────────

const t = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const fmtOdds = (x: number, d = 2): string => fmtFixed(x, d);

function binShareFormulas(): LiveFormula[] {
  return BIN_ROWS.map((r) => ({
    result: t(`odsetek powrotów w koszyku ${fmtInt(r.minutes)} min`, r.share, fmtPct(r.share, 1), 'koszyk'),
    expr: [t('wrócili', r.yes, fmtInt(r.yes), 'koszyk'), '/', t('graczy w koszyku', PER_BIN, fmtInt(PER_BIN), 'koszyk')],
  }));
}
function oddsFormulas(): LiveFormula[] {
  const f: LiveFormula[] = BIN_ROWS.map((r, i) => ({
    result: t(`kurs w koszyku ${fmtInt(r.minutes)} min`, r.odds, fmtNum(r.odds, 2), `kurs${i}`),
    expr: [t('wrócili', r.yes, fmtInt(r.yes)), '/', t('nie wrócili', r.no, fmtInt(r.no))],
  }));
  f.push({ result: t('mnożnik kursu na 10 minut', BIN_ROWS[2].odds / BIN_ROWS[1].odds, fmtNum(BIN_ROWS[2].odds / BIN_ROWS[1].odds, 2)),
    expr: [t('kurs 30 min', BIN_ROWS[2].odds, fmtNum(BIN_ROWS[2].odds, 2)), '/', t('kurs 20 min', BIN_ROWS[1].odds, fmtNum(BIN_ROWS[1].odds, 2))], note: 'To samo wychodzi przy każdej parze sąsiednich koszyków.' });
  return f;
}
const SLOPE_LN = Math.log(BIN_ROWS[2].odds) - Math.log(BIN_ROWS[1].odds);
function logFormulas(): LiveFormula[] {
  const f: LiveFormula[] = BIN_ROWS.map((r) => ({
    result: t(`logarytm kursu, ${fmtInt(r.minutes)} min`, r.logOdds, fmtFixed(r.logOdds, 3)),
    expr: ['ln', '(', t('kurs', r.odds, fmtNum(r.odds, 2)), ')'],
  }));
  f.push({ result: t('nachylenie', B1_R, fmtFixed(B1_R, 4), 'prosta'), expr: [t('przyrost na 10 minut', SLOPE_LN, fmtFixed(SLOPE_LN, 3)), '/', t('minuty', SHIFT, fmtInt(SHIFT))] },
    { result: t('przesunięcie', B0_R, fmtFixed(B0_R, 3), 'prosta'), expr: [t('logarytm kursu, 10 min', BIN_ROWS[0].logOdds, fmtFixed(BIN_ROWS[0].logOdds, 3)), '−', t('nachylenie', B1_R, fmtFixed(B1_R, 4)), '×', t('minuty', SHIFT, fmtInt(SHIFT))],
      note: 'Dla każdego koszyka wychodzi to samo przesunięcie: wszystkie leżą na jednej prostej.' });
  return f;
}
/** Przejście od prostej do szansy dla `m` minut: kurs pokazany z `d` miejscami, szansa liczona z pokazanego kursu. */
export function chainFormulas(m: number, d: number): LiveFormula[] {
  const z = linZ(B0_R, B1_R, m), k = rd(Math.exp(z), d), p = k / (1 + k);
  return [
    { result: t(`logarytm kursu przy ${fmtInt(m)} min`, z, fmtFixed(z, 4), 'prosta'), expr: [t('przesunięcie', B0_R, fmtFixed(B0_R, 3)), '+', t('współczynnik', B1_R, fmtFixed(B1_R, 4)), '×', t('minuty', m, fmtInt(m))] },
    { result: t('kurs', k, fmtOdds(k, d)), expr: ['e', '^', t('logarytm kursu', z, fmtFixed(z, 4))] },
    { result: t(`szansa powrotu przy ${fmtInt(m)} min`, p, fmtPct(p, 1), 'krzywa'), expr: [t('kurs', k, fmtOdds(k, d)), '/', t('(1 + kurs)', 1 + k, fmtOdds(1 + k, d))] },
  ];
}
const orFormula = (): LiveFormula => ({
  result: t('iloraz szans na 10 minut', OR10, fmtFixed(OR10, 2)),
  expr: ['e', '^', '(', t('współczynnik', B1_R, fmtFixed(B1_R, 4)), '×', t('minuty', SHIFT, fmtInt(SHIFT)), ')'],
  note: `Przedział 95% z danych: od ${fmtFixed(OR10_CI[0], 2)} do ${fmtFixed(OR10_CI[1], 2)}.`,
});

function llFormulas(s: State, env: Env): LiveFormula[] {
  const c = s.big!, { b0, b1 } = paramsLine(env), cur = logLik(c, b0, b1), f = fitCloud(c), best = logLik(c, f.b0, f.b1);
  const b1r = rd(f.b1, 4), or = Math.exp(b1r * SHIFT);
  return [
    { result: t('log-wiarygodność krzywej z suwaków', cur.total, fmtFixed(cur.total, 1), 'krzywa'),
      expr: [t('suma ln(szansa) u graczy, którzy wrócili', cur.yes, fmtFixed(cur.yes, 1)), '+', t('suma ln(1 − szansa) u graczy, którzy nie wrócili', cur.no, fmtFixed(cur.no, 1))],
      note: 'Im bliżej zera, tym lepsza krzywa. Wszystko, co niżej, to gorsze dopasowanie.' },
    { result: t('log-wiarygodność najlepszej krzywej', best.total, fmtFixed(best.total, 1)),
      expr: [t('suma ln(szansa) u graczy, którzy wrócili', best.yes, fmtFixed(best.yes, 1)), '+', t('suma ln(1 − szansa) u graczy, którzy nie wrócili', best.no, fmtFixed(best.no, 1))],
      note: 'Tyle osiąga krzywa, której szuka program. Suwaki mogą ją dogonić, ale nie przegonić.' },
    { result: t('iloraz szans na 10 minut', or, fmtFixed(or, 2)),
      expr: ['e', '^', '(', t('współczynnik z danych', b1r, fmtFixed(b1r, 4)), '×', t('minuty', SHIFT, fmtInt(SHIFT)), ')'],
      note: `Przedział 95% z tych danych: od ${fmtFixed(f.lo10, 2)} do ${fmtFixed(f.hi10, 2)}.` },
  ];
}

// ───────────── predykcje ─────────────

export const PREDICT_LINE = '9.8-p-prosta';
const predictLine: PredictTask = {
  kind: 'predykcja', id: PREDICT_LINE, title: 'co przewidzi prosta dla długiej sesji',
  prompt: `Przez zera i jedynki poprowadzimy zwykłą prostą z lekcji 9.1. Wychodzi wzór: szansa powrotu = ${fmtFixed(LIN_A, 4)} + ${fmtFixed(LIN_B, 5)} × minuty. **Jaką szansę powrotu przewidzi ta prosta dla gracza z pierwszą sesją ${fmtInt(LIN_AT)} minut?** Wpisz procent.`,
  input: { type: 'number', min: 0, max: 300, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Prosta nie wie, że szansa ma jakąkolwiek granicę. Wstaw minuty do wzoru i patrz, co wyjdzie.',
    'Wynik wzoru to ułamek. Żeby zamienić go na procent, pomnóż go przez 100.',
    `szansa = ${fmtFixed(LIN_A, 4)} + ${fmtFixed(LIN_B, 5)} × ${fmtInt(LIN_AT)} = ${fmtFixed(LIN_A, 4)} + ${fmtFixed(LIN_B * LIN_AT, 4)} = ${fmtFixed(LIN_A + LIN_B * LIN_AT, 4)}, czyli ${fmtFixed(LIN_PRED_PCT, 0)}%.`,
  ],
  explanation: 'Zwykła prosta rośnie bez końca, więc dla dość długiej sesji przewidzi więcej niż 100%, a dla krótkiej kiedyś mniej niż 0%. Szansa tak nie działa.',
  reveal: (answer) => {
    const a = Number(answer), verdict = lineVerdict(a);
    const comment = verdict === 'trafione' ? 'Tak: prosta nie zatrzymuje się na 100%. Szansa większa niż 100% nie istnieje, więc ten model jest tu po prostu zły.'
      : a <= 100 ? `Kusi myśl, że model sam się zatrzyma przy 100%. Prosta nie zna jednak tej granicy: ${fmtFixed(LIN_A, 4)} + ${fmtFixed(LIN_B, 5)} × ${fmtInt(LIN_AT)} = ${fmtFixed(LIN_A + LIN_B * LIN_AT, 4)}, czyli ${fmtFixed(LIN_PRED_PCT, 0)}%, a to więcej niż możliwe maksimum.`
        : `Rachunek idzie we właściwą stronę, ale dokładny wynik to ${fmtFixed(LIN_A, 4)} + ${fmtFixed(LIN_B, 5)} × ${fmtInt(LIN_AT)} = ${fmtFixed(LIN_A + LIN_B * LIN_AT, 4)}, czyli ${fmtFixed(LIN_PRED_PCT, 0)}%.`;
    return { truthText: `${fmtFixed(LIN_PRED_PCT, 0)}% (więcej niż 100%)`, verdict, comment };
  },
  samples: { correct: Math.round(LIN_PRED_PCT), wrong: 95 },
};

export const PREDICT_ODDS = '9.8-p-kurs';
const predictOdds: PredictTask = {
  kind: 'predykcja', id: PREDICT_ODDS, title: 'jaki kurs w koszyku 50 minut',
  prompt: `W koszykach ${fmtList(BINS.map((b) => `${fmtInt(b)}`))} minut wróciło kolejno ${fmtList(BIN_ROWS.map((r) => `${fmtInt(r.yes)}`))} z ${fmtInt(PER_BIN)} graczy. [[Kurs]] (odds) w koszyku to liczba, którzy wrócili, podzielona przez liczbę tych, którzy nie wrócili. **Jaki kurs będzie w koszyku ${fmtInt(ODDS_AT)} minut, jeśli wzór z czterech koszyków się utrzyma?**`,
  input: { type: 'number', min: 0, max: 50, step: 0.5, format: (v) => fmtNum(v, 1) },
  hints: [
    'Policz kurs w każdym z czterech koszyków i zobacz, jak zmienia się z koszyka na koszyk: dodaje się stała liczba czy coś innego?',
    'Porównaj kolejne kursy przez dzielenie: o ile razy większy jest każdy z poprzedniego?',
    `Kursy: ${BIN_ROWS.map((r) => fmtNum(r.odds, 2)).join('; ')}. Każdy jest 2 razy większy od poprzedniego, więc w koszyku ${fmtInt(ODDS_AT)} minut: ${fmtNum(BIN_ROWS[3].odds, 2)} × 2 = ${fmtNum(BIN_ROWS[3].odds * 2, 2)}.`,
  ],
  explanation: 'Kurs rośnie równym mnożnikiem: co 10 minut razy 2. Szansa rośnie nierówno, ale kurs zachowuje się regularnie.',
  reveal: (answer) => {
    const a = Number(answer), verdict = oddsVerdict(a), truth = rd(ODDS_TRUTH, 1);
    const naive = Math.abs(a - 5) <= 0.5 || Math.abs(a - 6) <= 0.5;
    const comment = verdict === 'trafione' ? 'Tak: kurs mnoży się przez 2 co 10 minut, więc po koszyku z kursem 4 przychodzi koszyk z kursem 8.'
      : naive ? 'Kusi myśl, że kurs rośnie o 1 albo o 2 na koszyk. Kolejne kursy 0,5; 1; 2; 4 nie dodają stałej liczby, tylko mnożą się przez 2.'
        : 'Kursy 0,5; 1; 2; 4 rosną przez mnożenie przez 2, a nie przez dodawanie: kolejny koszyk to 4 × 2.';
    return { truthText: `${fmtNum(truth, 1)} (kurs mnoży się przez 2 co 10 minut)`, verdict, comment };
  },
  samples: { correct: 8, wrong: 5 },
};

// ───────────── kroki ─────────────

const at = (n: number) => (s: State): State => ({ ...s, phase: n });
const share = (c: Cloud): number => c.returned.reduce((a, b) => a + b, 0) / c.returned.length;

const steps: Array<Step<State>> = [
  {
    id: 'dane', title: 'Tak albo nie',
    what: `Na wykresie ${fmtInt(N_GROUPED)} nowych graczy. Każdy ma czas pierwszej sesji (raport zaokrągla go do ${fmtList(BINS.map(String), 'albo')} minut) i jeden z dwóch wyników: wrócił następnego dnia albo nie. Kulki graczy, którzy wrócili, opadają do pasa nad 100%, pozostałe do pasa pod 0%. Kwadraty to odsetek powrotów w koszyku, czyli w grupie graczy o tym samym czasie: ${fmtList(BIN_ROWS.map((r) => fmtPct(r.share, 1)))}. Razem wróciło ${fmtInt(N_RETURNED)} z ${fmtInt(N_GROUPED)}.`,
    why: 'Pojedynczy gracz to 0 albo 1, więc sam szansy nie pokazuje. Szansę widać w grupie: odsetek powrotów w koszyku to średnia zer i jedynek jego graczy. Rośnie z czasem sesji, ale nie wiadomo jeszcze, według jakiej reguły.',
    formulas: () => binShareFormulas(),
    apply: at(1),
    animate: { duration: 1.8, lead: 'Kulki graczy opadają do pasów nad 100% i pod 0%, a w koszykach rosną kwadraty odsetków.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env)
        : sceneOf({ lay: TALL, cloud: groupedOf(env), drop: ease(phase(tt, 0, 0.65)), marks: BIN_MARKS, sq: phase(tt, 0.6, 1), caption: CAPTION[1] })) },
  },
  {
    id: 'prosta', title: 'Prosta przez zera i jedynki', predict: predictLine,
    what: `Prowadzimy przez zera i jedynki zwykłą prostą z lekcji 9.1 (najmniejsze kwadraty). Wychodzi: szansa = ${fmtFixed(LIN_A, 4)} + ${fmtFixed(LIN_B, 5)} × minuty. Dla ${fmtInt(LIN_AT)} minut to ${fmtFixed(LIN_A, 4)} + ${fmtFixed(LIN_B, 5)} × ${fmtInt(LIN_AT)} = ${fmtFixed(LIN_A + LIN_B * LIN_AT, 4)}, czyli ${fmtFixed(LIN_PRED_PCT, 0)}%. Prosta wchodzi w pas „niemożliwe”: szansa nie może przekroczyć 100% (ani spaść poniżej 0%).`,
    why: 'Szansy nie wolno modelować prostą. Potrzebna jest krzywa, która zbliża się do 0% i 100%, ale ich nie przekracza. Jej kształt wyprowadzimy z czegoś, co po prostej rośnie: najpierw trzeba znaleźć taką wielkość.',
    formulas: () => [{ result: t(`szansa według prostej przy ${fmtInt(LIN_AT)} min`, LIN_A + LIN_B * LIN_AT, fmtPct(LIN_A + LIN_B * LIN_AT, 0), 'prosta'),
      expr: [t('przesunięcie', LIN_A, fmtFixed(LIN_A, 4)), '+', t('nachylenie', LIN_B, fmtFixed(LIN_B, 5)), '×', t('minuty', LIN_AT, fmtInt(LIN_AT))] }],
    apply: at(2),
    animate: { duration: 1.6, lead: 'Prosta przedłuża się od zera minut w prawo.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env)
        : sceneOf({ lay: TALL, cloud: groupedOf(env), marks: BIN_MARKS, lin: linOpt(ease(tt), false), strips: phase(tt, 0.2, 0.8), caption: CAPTION[2] })) },
  },
  {
    id: 'kursy', title: 'Kursy w koszykach', predict: predictOdds,
    what: `Odrzucamy prostą i liczymy dla każdego koszyka [[kurs]] (odds): wrócili / nie wrócili. W koszyku ${fmtInt(BINS[0])} minut: ${fmtInt(BIN_ROWS[0].yes)} / ${fmtInt(BIN_ROWS[0].no)} = ${fmtNum(BIN_ROWS[0].odds, 2)}, czyli na jednego gracza, który wrócił, przypada ${fmtInt(BIN_ROWS[0].no / BIN_ROWS[0].yes)} graczy, którzy nie wrócili. Wszystkie kursy: ${BIN_ROWS.map((r) => fmtNum(r.odds, 2)).join('; ')}. Kurs podwaja się co ${fmtInt(SHIFT)} minut.`,
    why: `Szansa rośnie nierówno: o ${fmtNum(rd((BIN_ROWS[1].share - BIN_ROWS[0].share) * 100, 1), 1)}, o ${fmtNum(rd((BIN_ROWS[2].share - BIN_ROWS[1].share) * 100, 1), 1)} i o ${fmtNum(rd((BIN_ROWS[3].share - BIN_ROWS[2].share) * 100, 1), 1)} [[punkt procentowy|punktu procentowego]] między kolejnymi koszykami. Kurs rośnie równym mnożnikiem, razy ${fmtNum(BIN_ROWS[1].odds / BIN_ROWS[0].odds, 0)} za każde ${fmtInt(SHIFT)} minut. Mnożnik da się zamienić w dodawanie, a dodawanie w prostą.`,
    formulas: () => oddsFormulas(),
    apply: at(3),
  },
  {
    id: 'log', title: 'Logarytm kursu: prosta wraca',
    what: `Zamieniamy każdy kurs na jego logarytm naturalny, zapisywany ln: to liczba, do której trzeba podnieść e ≈ 2,718, żeby dostać kurs. ln(${fmtNum(BIN_ROWS[0].odds, 2)}) = ${fmtFixed(BIN_ROWS[0].logOdds, 3)}, ln(${fmtNum(BIN_ROWS[1].odds, 2)}) = ${fmtFixed(BIN_ROWS[1].logOdds, 3)}, ln(${fmtNum(BIN_ROWS[2].odds, 2)}) = ${fmtFixed(BIN_ROWS[2].logOdds, 3)}, ln(${fmtNum(BIN_ROWS[3].odds, 2)}) = ${fmtFixed(BIN_ROWS[3].logOdds, 3)}. To [[logarytm kursu]] (log-odds, logit). Kwadraty przelatują na dolny wykres i leżą na prostej: co ${fmtInt(SHIFT)} minut przybywa ${fmtFixed(SLOPE_LN, 3)}. Prosta: logarytm kursu = ${fmtFixed(B0_R, 3)} + ${fmtFixed(B1_R, 4)} × minuty (przesunięcie i nachylenie jak w lekcji 9.1).`,
    why: 'Mnożenie kursu przez 2 zamieniło się w dodawanie tej samej liczby. Na tej skali wolno użyć prostej: logarytm kursu może być dowolną liczbą, od minus do plus nieskończoności, więc prosta nigdy nie „wyjdzie poza zakres”. Zostaje wrócić do szansy.',
    formulas: () => logFormulas(),
    apply: at(4),
    animate: { duration: 2, lead: 'Kwadraty przelatują na dolny wykres, na którym wysokość to logarytm naturalny kursu.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env)
        : sceneOf({ lay: SPLIT, cloud: groupedOf(env), marks: BIN_MARKS, lin: linOpt(1, true), strips: 1 - phase(tt, 0, 0.4), aux: auxOf(phase(tt, 0, 0.7), phase(tt, 0.65, 1)), caption: CAPTION[4] })) },
  },
  {
    id: 'krzywa', title: 'Z prostej krzywa S',
    what: `Odwracamy dwa kroki. Najpierw od logarytmu do kursu: kurs = e^(logarytm kursu). Potem od kursu do szansy: szansa = kurs / (1 + kurs). Dla ${fmtInt(PROBE)} minut: ${fmtFixed(B0_R, 3)} + ${fmtFixed(B1_R, 4)} × ${fmtInt(PROBE)} = ${fmtFixed(linZ(B0_R, B1_R, PROBE), 4)}, więc kurs = e^${fmtFixed(linZ(B0_R, B1_R, PROBE), 4)} = ${fmtFixed(rd(oddsOf(B0_R, B1_R, PROBE), 3), 3)}, a szansa = ${fmtFixed(rd(oddsOf(B0_R, B1_R, PROBE), 3), 3)} / ${fmtFixed(1 + rd(oddsOf(B0_R, B1_R, PROBE), 3), 3)} = ${fmtPct(chance(B0_R, B1_R, PROBE), 1)}. Zrobione dla każdej minuty daje krzywą S, czyli [[krzywa logistyczna]] (logistic curve); cała metoda to [[regresja logistyczna]] (logistic regression). Współczynnik ${fmtFixed(B1_R, 4)} czytamy przez [[iloraz szans]] (odds ratio): e^(${fmtFixed(B1_R, 4)} × ${fmtInt(SHIFT)}) = e^${fmtFixed(B1_R * SHIFT, 3)} = ${fmtFixed(OR10, 2)}, czyli każde ${fmtInt(SHIFT)} minut mnoży kurs przez ${fmtNum(OR10, 0)}. Uwaga na nazwę: „iloraz szans” dzieli dwa kursy (po dłuższej sesji i przed nią), a nie dwie szanse. W podręcznikach odds nazywa się szansą (stąd „iloraz szans”), a szansę w naszym sensie prawdopodobieństwem; w kompendium odds nazywamy kursem, żeby te dwie rzeczy się nie myliły. W punktach procentowych szansa rośnie raz o ${fmtFixed(gainPp(B0, B1, G1), 1)} (z ${fmtInt(G1)} na ${fmtInt(G1 + SHIFT)} minut i z ${fmtInt(G1 + SHIFT)} na ${fmtInt(G1 + 2 * SHIFT)}), a raz tylko o ${fmtFixed(gainPp(B0, B1, G2), 1)} (z ${fmtInt(G2)} na ${fmtInt(G2 + SHIFT)}).`,
    why: 'Jedna liczba, iloraz szans, opisuje cały model: „kurs razy 2 na każde 10 minut”. Przyrost szansy w punktach procentowych zależy za to od miejsca na krzywej i jest największy tam, gdzie szansa przecina 50%. Dlatego odpowiedź na pytanie zespołu poda liczby dla konkretnych czasów, a nie jedną stałą.',
    formulas: () => [...chainFormulas(PROBE, 3), orFormula()],
    apply: at(5),
    animate: { duration: 2.2, lead: 'Z dolnej prostej rysuje się krzywa S na wykresie głównym.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env)
        : sceneOf({ lay: SPLIT, cloud: groupedOf(env), marks: BIN_MARKS, lin: linOpt(1, true), curves: curve5(ease(phase(tt, 0, 0.8))),
          ...(tt > 0.8 ? { probes: probes([PROBE]) } : {}), aux: auxOf(1, 1, tt > 0.8 ? PROBE : undefined), caption: CAPTION[5] })) },
  },
  {
    id: 'wiarygodnosc', title: 'Dopasowanie bez koszyków', controls: ['przesuniecie', 'wspolczynnik'],
    what: (s) => `Zostawiamy koszyki i bierzemy ${fmtInt(N_BIG)} graczy z generatora, z dokładnymi minutami; w tym losowaniu wróciło ${fmtPct(share(s.big!), 1)} z nich. Dla zer i jedynek kwadratów odstępów nie ma sensu liczyć. Zamiast tego każdy gracz „głosuje” szansą swojego wyniku według krzywej: jeśli wrócił, szansą powrotu; jeśli nie wrócił, szansą niepowrotu, czyli 1 − szansa. Logarytmy tych głosów dodajemy i mamy [[log-wiarygodność]] (log-likelihood) krzywej. Najlepsza krzywa ma ją największą, czyli najbliższą zera; program szuka właśnie jej. Ustaw suwaki tak, żeby zbliżyć się do liczby z drugiego wzoru. Dla porównania: na ${fmtInt(N_GROUPED)} graczach z koszyków krzywa z kroku ${stepNo('krzywa')} ma ${fmtFixed(rd(LL_STEP5, 1), 1)}, a pozioma (wszyscy po ${fmtPct(P_NULL, 1)}, czas bez znaczenia) ${fmtFixed(rd(LL_FLAT, 1), 1)}.`,
    why: (s) => `Tak liczy każdy program: szuka krzywej o największej log-wiarygodności, a nie rysuje kwadratów. Koszyki były tylko drogą do zrozumienia. Z tych danych program odczytuje też iloraz szans na 10 minut. W generatorze prawdziwy wynosi ${fmtFixed(DEFAULT_WORLD.orRatio, 2)} (tylko w symulacji), z tego losowania wyszło ${fmtFixed(Math.exp(rd(fitCloud(s.big!).b1, 4) * SHIFT), 2)}, a przedział pokazuje, jak bardzo losowanie może go odsunąć.`,
    formulas: (s, env) => llFormulas(s, env),
    apply: (s, env) => ({ ...s, phase: 6, big: drawModelWorld(env, N_BIG) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Wracamy do ${fmtInt(N_GROUPED)} graczy z koszyków. Gracz z ${fmtInt(ANS_A)}-minutową pierwszą sesją wraca z szansą ${fmtPct(chance(B0_R, B1_R, ANS_A), 1)} (kurs ${fmtFixed(rd(oddsOf(B0_R, B1_R, ANS_A), 2), 2)}, czyli ${fmtFixed(rd(oddsOf(B0_R, B1_R, ANS_A), 2), 2)} / ${fmtFixed(1 + rd(oddsOf(B0_R, B1_R, ANS_A), 2), 2)}), a z ${fmtInt(ANS_B)}-minutową z szansą ${fmtPct(chance(B0_R, B1_R, ANS_B), 1)}. W tych danych każde ${fmtInt(SHIFT)} minut pierwszej sesji idzie w parze z ${fmtNum(OR10, 0)} razy większym kursem powrotu; [[przedział ufności]] (confidence interval) dla ilorazu szans to od ${fmtFixed(OR10_CI[0], 2)} do ${fmtFixed(OR10_CI[1], 2)}.`,
    why: `To opis związku, a nie obietnica, że wydłużenie samouczka o 10 minut podwoi kurs powrotu: porównujemy różnych graczy, a ci, którzy grają dłużej, mogą się różnić czymś jeszcze (pułapka 2, lekcje 11.1 i 11.3). Dane sięgały ${fmtInt(BINS[BINS.length - 1])} minut; dalej krzywa jest założeniem, nie pomiarem.`,
    formulas: () => [chainFormulas(ANS_A, 2)[2], chainFormulas(ANS_B, 2)[2]],
    apply: at(7),
  },
];

const lesson: Lesson<State> = {
  id: '9.8', title: 'Czy dłuższa pierwsza sesja to większa szansa powrotu?', part: 9, level: 'pogłębienie', requires: ['9.1'], defaultSeed: DEFAULT_SEED_98,
  question: `Zespół retencji ma ${fmtInt(N_GROUPED)} nowych graczy: zna czas ich pierwszej sesji (raport zaokrągla go do ${fmtList(BINS.map(String), 'albo')} minut) i wie, czy gracz wrócił następnego dnia. Wróciło ${fmtInt(N_RETURNED)} z ${fmtInt(N_GROUPED)} (${fmtPct(P_NULL, 1)}). Pytanie produktu: jak szansa powrotu zależy od czasu pierwszej sesji, ile wynosi dla gracza z ${fmtInt(ANS_A)}-minutową sesją i co znaczy „każde ${fmtInt(SHIFT)} minut więcej”? Prosta z lekcji 9.1 tu nie wystarczy: wynik to tak albo nie, a szansa musi zostać między 0% a 100%.`,
  params: [
    { id: 'przesuniecie', label: 'przesunięcie (logarytm kursu przy 0 minut)', kind: 'slider', default: 0, min: -3, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'wspolczynnik', label: 'współczynnik (przyrost logarytmu kursu na minutę)', kind: 'slider', default: 0, min: -0.05, max: 0.2, step: 0.005, format: (v) => fmtFixed(v, 3) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
