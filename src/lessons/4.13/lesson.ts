/**
 * Lekcja 4.13 — z bitów na liczbę z zakresu: ułamek, reszta i obciążenie modulo, rachunek ogólny,
 * tabela 1,5 mld wierszy, mnożenie zamiast reszty, metoda odrzucania.
 * Losowe są tylko: 100 000 wierszy w kroku 4 i ciąg losowań w kroku 6 (env.rng); reszta to rachunek.
 */
import { clamp01, ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BITS32, BITS64, BYTE, DEFAULT_SEED_X, FAR_ROW, HIST_BINS, FIRST_ROWS_SHARE, FIRST_SHARE, NEAR_ROW, RESULTS, ROWS, ROW_BITS, ROW_SPLIT, SAMPLE, SIX, SPAWNS,
  TOY, TOY_BITS, TWO31, TWO32, ZONE_N, assignment, biasRatio, drawRejection, drawRows, full64, rejection, sourceCounts, split, stepNo,
  type RowSample, type Split,
} from './model';
import {
  SRC_Y, VAL_Y, ZONE3, ballActor, fadeActors, fanScene, fmtRatio, fmtSci, fracScene, generalFan, po, rejectFan, srcX, tableScene, toyFan, valX, valuesText,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; rows: RowSample | null; raws: readonly number[] | null }

export const P_BITS = 'lampki', P_RANGE = 'zakres';
const bitsOf = (env: Env): number => Number(env.params[P_BITS]);
const rangeOf = (env: Env): number => Number(env.params[P_RANGE]);

const pct1 = (x: number): string => `${fmtNum(x * 100, 1)}%`;
const REJ = rejection(TOY, ZONE_N);
const BYTE_SPLIT = split(BYTE, SPAWNS), BIG_SPLIT = split(TWO32, SIX);

// ───────────── sceny ─────────────

const counterText = (draws: number, results: number): string => `losowania: ${fmtInt(draws)} · wyniki: ${fmtInt(results)}`;
const accepted = (raws: readonly number[]): number => raws.filter((u) => u < REJ.limit).length;

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 0: return fanScene({ size: TOY, n: ZONE_N, names: ZONE3(), caption: `Źródło: ${TOY} liczb z ${TOY_BITS} lampek. Na dole strefy, do których mamy je rozdzielić.` });
    case 1: return fracScene();
    case 2: return fanScene(toyFan('reszta', `Reszta z ${ZONE_N}: linie prowadzą od liczby do strefy. Słupki liczą źródła; pomarańczowe mają jedno więcej.`));
    case 3: return fanScene(generalFan(bitsOf(env), rangeOf(env), 'Słupki: ile liczb źródła trafia na każdą wartość. Kreska: uczciwy udział.'));
    case 5: return fanScene(toyFan('mnozenie', `Mnożenie: inne linie, te same słupki ${sourceCounts('mnozenie', TOY, ZONE_N).join(', ')}.`));
    case 6: return fanScene(rejectFan(counterText(s.raws!.length, RESULTS), `Liczby od ${REJ.limit} w górę idą do szarego pola i losujemy jeszcze raz. Słupki są równe.`));
    default: return tableScene(s.rows!, 1, 1, s.phase === 7
      ? `Wiersze 0 … ${fmtInt(ROW_SPLIT.rest - 1)} mają dwa źródła: dostają ${pct1(FIRST_SHARE)} losowań, choć to ${pct1(FIRST_ROWS_SHARE)} tabeli.`
      : `U góry: ile liczb źródła trafia na wiersz. Na dole: histogram ${fmtInt(SAMPLE)} wylosowanych wierszy w ${HIST_BINS} koszykach.`);
  }
}

const setup = (): State => ({ phase: 0, rows: null, raws: null });
const go = (phase: number) => (s: State): State => ({ ...s, phase });

// ───────────── wzory ─────────────

const intTerm = (label: string, v: number, tag?: string): FormulaTerm => ({ label, value: v, text: fmtInt(v), tag });
const numTerm = (label: string, v: number, d: number): FormulaTerm => ({ label, value: v, text: fmtNum(v, d) });

export function splitFormula(sp: Split): LiveFormula {
  return { result: intTerm('liczba możliwości źródła', sp.size), expr: [intTerm('zakres', sp.n), '×', intTerm('pełne obiegi', sp.full), '+', intTerm('reszta', sp.rest)] };
}
function ratioFormula(sp: Split, note?: string): LiveFormula {
  const r = biasRatio(sp);
  return { result: { label: 'iloraz obciążenia', value: r, text: fmtRatio(r) }, expr: ['(', intTerm('pełne obiegi', sp.full), '+', '1', ')', '/', intTerm('pełne obiegi', sp.full)], note };
}

/** Zdanie o bieżącym ustawieniu suwaków kroku 3. */
export function currentSplitText(bits: number, n: number): string {
  const sp = split(2 ** bits, n), head = `${fmtCount(bits, 'lampka', 'lampki', 'lampek')} ${verbFor(bits, 'daje', 'dają', 'daje')} ${fmtInt(sp.size)} możliwości, zakres ${fmtInt(n)}: ${fmtInt(sp.size)} = ${fmtInt(n)} × ${fmtInt(sp.full)} + ${fmtInt(sp.rest)}`;
  /** „ma” przy jednej wartości, „mają” przy przedziale. */
  const verb = (a: number, b: number, one: string, many: string): string => (a === b ? one : many);
  const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
  if (sp.rest === 0) return `${head}. Dzieli się równo: każda wartość ma ${fmtCount(sp.full, 'źródło', 'źródła', 'źródeł')}, obciążenia nie ma.`;
  if (sp.full === 0) return `${head}. Źródło jest mniejsze niż zakres: ${valuesText(0, sp.rest - 1)} ${verb(0, sp.rest - 1, 'ma', 'mają')} po 1 źródle, a ${valuesText(sp.rest, n - 1)} ${verb(sp.rest, n - 1, 'nie wypada', 'nie wypadają')} wcale.`;
  return `${head}. ${cap(valuesText(0, sp.rest - 1))} ${verb(0, sp.rest - 1, 'ma', 'mają')} ${po(sp.full + 1)}, ${valuesText(sp.rest, n - 1)} ${po(sp.full)}; iloraz (${fmtInt(sp.full)} + 1) / ${fmtInt(sp.full)} = ${fmtRatio(biasRatio(sp))}.`;
}

// ───────────── predykcje ─────────────

export const PREDICT_ONE = '4.13-p-jeden', PREDICT_RAREST = '4.13-p-najrzadsza';

const predictOne: PredictTask = {
  kind: 'predykcja', id: PREDICT_ONE, title: 'czy ułamek sięga 1',
  prompt: `Generator daje liczbę całkowitą z lampek. Ułamek liczymy jako liczba / 2^lampki: przy ${TOY_BITS} lampkach liczbę od 0 do ${TOY - 1} dzielimy przez ${TOY}. **Czy ułamek może wyjść dokładnie 1?**`,
  input: { type: 'choice', options: [{ id: 'tak', text: 'Tak' }, { id: 'nie', text: 'Nie' }, { id: 'czasem', text: 'Tylko czasem, przy szczęściu' }] },
  hints: ['Ile wynosi największa liczba, jaką dają lampki?', `Przy ${TOY_BITS} lampkach największa liczba to ${TOY - 1}.`, `${TOY - 1} / ${TOY} = ${fmtNum((TOY - 1) / TOY, 3)}: do 1 brakuje jednego kroku, a większej liczby lampki nie dadzą.`],
  explanation: 'Licznik jest zawsze mniejszy od mianownika (największa liczba to 2^lampki − 1), więc ułamek kończy się tuż przed 1.',
  reveal: (answer) => {
    if (answer === 'nie') return { truthText: 'nie', verdict: 'trafione', comment: `Tak. Największy ułamek to ${TOY - 1} / ${TOY}, a przy 32 lampkach ${fmtInt(TWO32 - 1)} / ${fmtInt(TWO32)}: tuż przed 1.` };
    if (answer === 'czasem') return { truthText: 'nie', verdict: 'daleko', comment: 'Tu nie ma przypadku: każda możliwa liczba jest mniejsza od 2^lampki, więc żadna nie daje 1, ani rzadko, ani wcale.' };
    return { truthText: 'nie', verdict: 'daleko', comment: `Do 1 potrzebna byłaby liczba ${TOY} przy ${TOY_BITS} lampkach, a największa to ${TOY - 1}. Ułamek obejmuje 0, ale nie 1.` };
  },
  samples: { correct: 'nie', wrong: 'tak' },
};

const C2 = sourceCounts('reszta', TOY, ZONE_N);
const members = (m: 'reszta' | 'mnozenie', v: number): string => fmtList(assignment(m, TOY, ZONE_N).map((t, u) => (t === v ? String(u) : '')).filter(Boolean));
const extraNums = (): string => fmtList(Array.from({ length: TOY - REJ.limit }, (_, i) => String(REJ.limit + i)));

const predictRarest: PredictTask = {
  kind: 'predykcja', id: PREDICT_RAREST, title: 'najrzadsza strefa',
  prompt: `Źródło daje ${TOY} liczb (0–${TOY - 1}), każdą równie często. Strefę wybieramy wzorem strefa = liczba % ${ZONE_N}: reszta 0 to ${ZONE3()[0]}, 1 — ${ZONE3()[1]}, 2 — ${ZONE3()[2]}. **Która strefa będzie wypadać najrzadziej?**`,
  input: { type: 'choice', options: [...ZONE3().map((z, i) => ({ id: `s${i}`, text: z })), { id: 'rowno', text: 'Żadna, wszystkie równo' }] },
  hints: [`Wypisz, jaką resztę z dzielenia przez ${ZONE_N} daje każda z liczb 0–${TOY - 1}.`, `Reszta 0: ${members('reszta', 0)}. Policz pozostałe reszty.`, `Reszta ${ZONE_N - 1} wypada tylko dla ${members('reszta', ZONE_N - 1)}, czyli ${C2[ZONE_N - 1]} razy na ${TOY}; pozostałe reszty po ${C2[0]} razy.`],
  explanation: `${TOY} liczb nie dzieli się równo na ${ZONE_N} strefy: pełne obiegi zużywają ${REJ.limit} liczb, a pozostałe trafiają do najmniejszych reszt.`,
  reveal: (answer) => {
    const name = ZONE3()[2];
    if (answer === 's2') return { truthText: name, verdict: 'trafione', comment: `Tak. ${name} dostaje tylko liczby ${members('reszta', ZONE_N - 1)}, a pozostałe strefy po ${C2[0]} liczby.` };
    if (answer === 'rowno') return { truthText: name, verdict: 'daleko', comment: `Równo byłoby, gdyby ${TOY} dzieliło się przez ${ZONE_N}. Nadmiarowe liczby (${extraNums()}) trafiają do pierwszych stref.` };
    return { truthText: name, verdict: 'daleko', comment: `Nadmiar idzie do najmniejszych reszt: liczby ${extraNums()} dają reszty 0 i 1, więc częściej wypadają ${ZONE3()[0]} i ${ZONE3()[1]}.` };
  },
  samples: { correct: 's2', wrong: 'rowno' },
};

// ───────────── tekst kroków ─────────────

const toyLists = (target: readonly number[]): string =>
  ZONE3().map((z, v) => `${z} ← ${target.map((t, u) => (t === v ? u : -1)).filter((u) => u >= 0).join(', ')}`).join('; ');
const fmtFracs = (): string => Array.from({ length: TOY }, (_, u) => fmtNum(u / TOY, 3)).join('; ');

function rejectedText(raws: readonly number[]): string {
  const bad = raws.filter((u) => u >= REJ.limit);
  const head = `W tym losowaniu: ${fmtCount(raws.length, 'losowanie', 'losowania', 'losowań')} na ${fmtCount(RESULTS, 'wynik', 'wyniki', 'wyników')}`;
  if (bad.length === 0) return `${head}; tym razem żadna liczba nie przekroczyła granicy.`;
  return `${head}; ${fmtCount(bad.length, 'odrzucona liczba', 'odrzucone liczby', 'odrzuconych liczb')}: ${fmtList(bad.map(String))}.`;
}

// ───────────── animacje ─────────────

function rowsFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  const base = tableScene(next.rows!, ease(phase(t, 0.15, 0.95)), clamp01((t - 0.85) / 0.15), view(next, env).caption ?? '');
  return { ...base, actors: [...fadeActors(view(prev, env).actors, 1 - clamp01(t / 0.15)), ...fadeActors(base.actors, clamp01((t - 0.15) / 0.15))] };
}

function rejectFrame(next: State, t: number): SceneSpec {
  const raws = next.raws!, d = raws.length, x = t * d, j = Math.min(d - 1, Math.floor(x)), p = x - j, u = raws[j];
  const ok = u < REJ.limit, landed = p >= 0.6;
  const done = accepted(raws.slice(0, j)) + (ok && landed ? 1 : 0);
  const fan = rejectFan(counterText(j + 1, done), 'Kulka to bieżące losowanie. Szare pole: odrzucone, losujemy znowu.');
  const from: [number, number] = [srcX(u, TOY), SRC_Y - 0.5], to: [number, number] = [valX(ok ? u % ZONE_N : ZONE_N, fan), VAL_Y + 0.7];
  const q = ease(clamp01(p / 0.6));
  let pos: [number, number, number] = [lerp(from[0], to[0], q), lerp(from[1], to[1], q), 0.4], op = 1;
  if (landed) {
    const r = (p - 0.6) / 0.4;
    pos = ok ? [to[0], to[1], 0.4] : [to[0], to[1] + 1.6 * Math.sin(Math.PI * Math.min(1, r) * 0.5), 0.4];
    op = 1 - r;
  }
  const sc = fanScene(fan);
  return { ...sc, actors: [...sc.actors, ballActor(pos, clamp01(op), ok ? 'accent' : 'orange')] };
}

// ───────────── kroki ─────────────

const steps: Array<Step<State>> = [
  {
    id: 'ulamek', title: 'Ułamek od 0 do 1', predict: predictOne,
    what: () => `Zabawka z ${TOY_BITS} lampek daje liczby od 0 do ${TOY - 1}. Dzielimy je przez ${TOY}: ułamek = liczba / ${TOY}, czyli ${fmtFracs()}. Największy to ${TOY - 1} / ${TOY} = ${fmtNum((TOY - 1) / TOY, 3)}: do 1 brakuje jednego kroku. Generator kompendium daje ${BITS32} lampki: ułamek = liczba / ${fmtInt(TWO32)}. To ${fmtInt(TWO32)} równo odległych wartości co ${fmtSci(1 / TWO32)}; największa to ${fmtInt(TWO32 - 1)} / ${fmtInt(TWO32)} ≈ ${fmtFixed((TWO32 - 1) / TWO32, 11)}, nigdy 1.`,
    why: `Ułamek to „liczba z generatora” od 0 do 1 z lekcji 3.8, gdzie miał [[rozkład jednostajny]]. Teraz wiadomo, z czego jest zrobiony: z liczby całkowitej podzielonej przez 2^32, więc ma 2^32 równo rozmieszczonych wartości, 0 włącznie, 1 wyłącznie. W kroku ${stepNo('reszta')} zrobimy z liczby numer strefy.`,
    formulas: () => [{ result: numTerm('największy ułamek', (TOY - 1) / TOY, 3), expr: [intTerm('największa liczba', TOY - 1), '/', intTerm('liczba możliwości', TOY)] }],
    apply: go(1),
  },
  {
    id: 'reszta', title: 'Liczba z zakresu przez resztę', predict: predictRarest,
    what: () => {
      const c = sourceCounts('reszta', TOY, ZONE_N);
      return `Każdą liczbę od 0 do ${TOY - 1} dzielimy przez ${ZONE_N} i bierzemy resztę ([[modulo]]): ${toyLists(assignment('reszta', TOY, ZONE_N))}. Słupki liczą źródła: ${c.join(', ')}. Szanse to ${c.map((k) => `${k} z ${TOY}`).join(', ')}, więc ${ZONE3()[0]} wypada ${c[0]} / ${c[2]} = ${fmtNum(c[0] / c[2], 2)} raza częściej niż ${ZONE3()[2]}. To [[obciążenie modulo]] (modulo bias): nierówne szanse wartości, gdy liczba możliwości źródła nie dzieli się równo przez zakres.`;
    },
    why: `Przepis „liczba % n” to najpopularniejszy sposób na losową liczbę od 0 do n − 1, a jest obciążony. ${TOY} nie dzieli się przez ${ZONE_N}: pełne obiegi po ${ZONE_N} strefy zużywają ${REJ.limit} liczb, a pozostałe (${extraNums()}) dostają tylko ${ZONE3()[0]} i ${ZONE3()[1]}. W kroku ${stepNo('ogolnie')} policzymy to dla dowolnego źródła.`,
    formulas: () => {
      const c = sourceCounts('reszta', TOY, ZONE_N);
      return [{ result: numTerm('iloraz szans', c[0] / c[2], 2), expr: [intTerm(`źródła strefy ${ZONE3()[0]}`, c[0]), '/', intTerm(`źródła strefy ${ZONE3()[2]}`, c[2])] }];
    },
    apply: go(2),
  },
  {
    id: 'ogolnie', title: 'Rachunek ogólny', controls: [P_BITS, P_RANGE],
    what: (_s, env) => `Rozpisujemy liczbę możliwości źródła: liczba możliwości źródła = zakres × pełne obiegi + reszta. Wartości mniejsze od reszty dostają (pełne obiegi + 1) źródeł, pozostałe tyle, ile pełnych obiegów. Przykłady: ${TOY} = ${ZONE_N} × ${split(TOY, ZONE_N).full} + ${split(TOY, ZONE_N).rest} daje słupki ${sourceCounts('reszta', TOY, ZONE_N).join(', ')}; bajt na ${SPAWNS} punktów odrodzenia: ${BYTE} = ${SPAWNS} × ${BYTE_SPLIT.full} + ${BYTE_SPLIT.rest}, więc punkty 0–${BYTE_SPLIT.rest - 1} mają ${po(BYTE_SPLIT.full + 1)}, a ${BYTE_SPLIT.rest}–${SPAWNS - 1} ${po(BYTE_SPLIT.full)}, iloraz (${BYTE_SPLIT.full} + 1) / ${BYTE_SPLIT.full} = ${fmtRatio(biasRatio(BYTE_SPLIT))} (${fmtPct(biasRatio(BYTE_SPLIT) - 1)} częściej); ${BITS32} lampki na ${SIX} stref: ${fmtInt(TWO32)} = ${SIX} × ${fmtInt(BIG_SPLIT.full)} + ${BIG_SPLIT.rest}, czyli ${fmtInt(BIG_SPLIT.full + 1)} wobec ${fmtInt(BIG_SPLIT.full)} źródeł: różnica 1 na ok. ${fmtNum(BIG_SPLIT.full / 1e6, 0)} milionów (${fmtSci(1 / BIG_SPLIT.full)}).\n\nNa scenie: ${currentSplitText(bitsOf(env), rangeOf(env))}`,
    why: `Obciążenie jest tym mniejsze, im więcej pełnych obiegów: iloraz = (pełne obiegi + 1) / pełne obiegi. Przy ${BITS32} lampkach i małym zakresie obiegów są setki milionów i różnica praktycznie znika. Przesuń suwaki „lampki źródła” i „zakres”. W kroku ${stepNo('tabela')} sprawdzimy, co się dzieje, gdy zakres jest porównywalny ze źródłem.`,
    formulas: (_s, env) => {
      const sp = split(2 ** bitsOf(env), rangeOf(env));
      return sp.full > 0 && sp.rest > 0 ? [splitFormula(sp), ratioFormula(sp)] : [splitFormula(sp)];
    },
    apply: go(3),
  },
  {
    id: 'tabela', title: 'Kiedy to boli: tabela 1,5 mld wierszy',
    what: (s) => `Wracamy do pytania. ${ROW_BITS} lampek daje ${fmtInt(TWO31)} możliwości, a tabela ma ${fmtInt(ROWS)} wierszy: ${fmtInt(TWO31)} = ${fmtInt(ROWS)} × ${ROW_SPLIT.full} + ${fmtInt(ROW_SPLIT.rest)}. Wiersze 0 … ${fmtInt(ROW_SPLIT.rest - 1)} mają po 2 źródła, pozostałe po 1, więc wiersz ${NEAR_ROW} ma 2 razy większą szansę niż wiersz ${fmtInt(FAR_ROW)}. Udział losowań w pierwszych ${fmtInt(ROW_SPLIT.rest)} wierszach = 2 × ${fmtInt(ROW_SPLIT.rest)} / ${fmtInt(TWO31)} = ${pct1(FIRST_SHARE)}, choć to tylko ${fmtInt(ROW_SPLIT.rest)} / ${fmtInt(ROWS)} = ${pct1(FIRST_ROWS_SHARE)} tabeli. W tym losowaniu ${fmtInt(SAMPLE)} wierszy do tej części trafiło ${pct1(s.rows!.inFirst / SAMPLE)}; histogram ma dwa poziomy, pomarańczowy wyżej.`,
    why: `Obciążenie modulo to nie teoria. Wiersze są ułożone według czasu, więc próba przechyla się ku starszym danym, a z nią przesuwa się średni czas klatki. Taką przechyloną próbę lekcja 5.2 nazwie obciążoną. W kroku ${stepNo('mnozenie')} sprawdzimy, czy pomaga mnożenie zamiast reszty.`,
    formulas: () => [
      { result: { label: 'udział losowań w pierwszych wierszach', value: FIRST_SHARE, text: pct1(FIRST_SHARE) }, expr: ['2', '×', intTerm('wiersze z 2 źródłami', ROW_SPLIT.rest), '/', intTerm('możliwości źródła', TWO31)] },
      { result: numTerm('iloraz szans', 2, 0), expr: [intTerm(`źródła wiersza ${NEAR_ROW}`, 2), '/', intTerm(`źródła wiersza ${fmtInt(FAR_ROW)}`, 1)] },
    ],
    apply: (s, env) => ({ ...s, phase: 4, rows: drawRows(env) }),
    animate: { duration: 2.5, lead: `Losujemy ${fmtInt(SAMPLE)} wierszy przepisem z pytania.`, frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : rowsFrame(prev, next, t, env)) },
  },
  {
    id: 'mnozenie', title: 'Mnożenie zamiast reszty',
    what: () => `Zamiast reszty bierzemy ułamek i mnożymy: strefa = część całkowita z (ułamek × ${ZONE_N}), gdzie ułamek = liczba / ${TOY}. Liczby od 0 do ${TOY - 1} dają strefy ${assignment('mnozenie', TOY, ZONE_N).join(', ')}: ${toyLists(assignment('mnozenie', TOY, ZONE_N))}. Wachlarz linii jest inny, słupki te same: ${sourceCounts('mnozenie', TOY, ZONE_N).join(', ')}.`,
    why: `Mnożenie przenosi obciążenie na inne liczby źródła, ale go nie usuwa: ${TOY} nie dzieli się przez ${ZONE_N}, więc żaden przepis, który przypisuje wszystkie ${TOY} liczb, nie da trzech równych części. W kroku ${stepNo('odrzucanie')} część liczb po prostu wyrzucimy.`,
    formulas: () => {
      const u = TOY - 1, z = assignment('mnozenie', TOY, ZONE_N)[u];
      return [{ result: intTerm(`strefa liczby ${u}`, z), expr: ['część całkowita z (', numTerm('ułamek', u / TOY, 3), '×', intTerm('zakres', ZONE_N), ')'], note: `${fmtNum(u / TOY, 3)} × ${ZONE_N} = ${fmtNum((u / TOY) * ZONE_N, 3)}, część całkowita: ${z}.` }];
    },
    apply: go(5),
  },
  {
    id: 'odrzucanie', title: 'Naprawa: odrzucanie',
    what: (s) => `granica = zakres × pełne obiegi = ${ZONE_N} × ${split(TOY, ZONE_N).full} = ${REJ.limit}. Liczby od 0 do ${REJ.limit - 1} przyjmujemy i bierzemy resztę z ${ZONE_N}; liczby ${fmtList(Array.from({ length: TOY - REJ.limit }, (_, i) => String(REJ.limit + i)))} odrzucamy i losujemy jeszcze raz. Każda strefa ma teraz ${po(sourceCounts('odrzucanie', TOY, ZONE_N)[0])}. To [[metoda odrzucania]] (rejection method): losuj, odrzuć wynik spoza dozwolonego obszaru, powtórz; to, co zostaje, ma równe szanse. Średnio losowań na wynik = liczba możliwości / granica = ${TOY} / ${REJ.limit} ≈ ${fmtNum(REJ.meanDraws, 2)}. ${rejectedText(s.raws!)}`,
    why: `Szansa odrzucenia to ${TOY - REJ.limit} z ${TOY}, czyli ${fmtPct(REJ.rejectChance)}: niewielki koszt za uczciwy wynik. Tak losują \`rng.int\` kompendium, numpy \`integers\` i Python \`randrange\` (odrzucają nadmiar z dołu albo z góry, wynik jest równie uczciwy). W kroku ${stepNo('odpowiedz')} wrócimy do tabeli.`,
    formulas: () => [{ result: numTerm('średnio losowań na wynik', REJ.meanDraws, 2), expr: [intTerm('liczba możliwości', TOY), '/', intTerm('granica', REJ.limit)] }],
    apply: (s, env) => ({ ...s, phase: 6, raws: drawRejection(env) }),
    animate: {
      duration: 4, lead: `Losujemy z ${TOY_BITS} lampek, aż zbierzemy ${fmtCount(RESULTS, 'wynik', 'wyniki', 'wyników')}.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : rejectFrame(next, t)),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => {
      const q64 = full64(ROWS), rej = rejection(TWO31, ROWS);
      return `Nie. \`liczba % ${fmtInt(ROWS)}\` z ${ROW_BITS} lampek daje wierszom 0 … ${fmtInt(ROW_SPLIT.rest - 1)} po dwa źródła, a pozostałym po jednym: wiersz ${NEAR_ROW} ma **2 razy** większą szansę niż wiersz ${fmtInt(FAR_ROW)}, a starsze dane dostają ${pct1(FIRST_SHARE)} próby zamiast ${pct1(FIRST_ROWS_SHARE)}. Stąd przesunięty czas klatki.\n\nUczciwie można na dwa sposoby. Liczba z co najmniej ${BITS64} lampek: pełnych obiegów jest wtedy ${fmtInt(q64)}, więc różnica szans to 1 na ok. ${fmtNum(q64 / 1e9, 0)} mld (${fmtSci(1 / q64)}). Albo odrzucanie: granica = ${fmtInt(ROWS)} × ${ROW_SPLIT.full} = ${fmtInt(rej.limit)}, odrzucamy ${fmtPct(rej.rejectChance)} losowań, średnio ${fmtNum(rej.meanDraws, 2)} losowania na wiersz. W praktyce gotowa funkcja: \`rng.integers(0, 1_500_000_000)\` w numpy; w BigQuery \`TABLESAMPLE\` albo skrót (lekcja 5.21).`;
    },
    why: 'Reguła: liczbę z zakresu bierz z gotowej funkcji albo przez odrzucanie. Sama reszta wystarcza tylko wtedy, gdy źródło ma o wiele rzędów wielkości więcej możliwości niż zakres albo gdy zakres dzieli liczbę możliwości bez reszty (i niskie lampki generatora są dobre).',
    formulas: () => [{ result: numTerm('ile razy większa szansa', 2, 0), expr: [intTerm(`źródła wiersza ${NEAR_ROW}`, 2), '/', intTerm(`źródła wiersza ${fmtInt(FAR_ROW)}`, 1)] }],
    apply: go(7),
  },
];

const lesson: Lesson<State> = {
  id: '4.13',
  title: 'Czy wiersz numer 100 ma taką samą szansę jak wiersz numer miliard?',
  part: 4, level: 'rdzeń', requires: ['4.1'], defaultSeed: DEFAULT_SEED_X,
  question: `Tabela próbek pozycji z Areny ma ${fmtInt(ROWS)} wierszy, ułożonych według czasu. Skrypt losuje ${fmtInt(SAMPLE)} wierszy wzorem \`wiersz = liczba % ${fmtInt(ROWS)}\`, gdzie liczba to ${ROW_BITS} lampek ([[bit|bitów]]) z [[generator liczb pseudolosowych|generatora]] (0 … ${fmtInt(TWO31 - 1)}). Średni czas klatki z próby wyszedł zauważalnie inny niż z całej tabeli, choć ${fmtInt(SAMPLE)} wierszy to dużo. Czy każdy wiersz miał tę samą szansę? Ile razy większą szansę miał wiersz numer ${NEAR_ROW} niż wiersz numer ${fmtInt(FAR_ROW)}, i jak losować uczciwie?`,
  params: [
    { id: P_BITS, label: 'lampki źródła', kind: 'slider', default: 8, min: 3, max: 32, step: 1, format: (v) => fmtInt(v) },
    { id: P_RANGE, label: 'zakres', kind: 'slider', default: 10, min: 2, max: 20, step: 1, format: (v) => fmtInt(v) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
