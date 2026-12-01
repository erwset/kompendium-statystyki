/** Zadania 9.12: szerokość wygładzania najbliższa prawdy (manipulacja), waga próbki w oknie (liczbowe), węzły krzywej sklejanej (predykcja na scenie). */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  BUMP, DEFAULT_SEED_912, KNOTS_FEW, KNOTS_MAX, KNOTS_MORE, OFFLINE_RUNS, SPAN0, SPAN_MAX, SPAN_MIN, SPAN_OFFLINE, SPAN_OK_SHARE, SPAN_STEP, SPANS, SPLINE_OFFLINE, STREAM_PRED,
  STREAM_TASK, TOLERANCE, X_ASK, X_MAX, Z2_FAR, Z2_NEAR, drawTunnel, loessCurve, spanVerdict, splineCurve, weightOf, type Tunnel,
} from './model';
import { plotScene } from './scene';

const f1 = (v: number): string => fmtFixed(v, 1);
const ms1 = (v: number): string => `${f1(v)} ms`;
const wezly = (n: number): string => fmtCount(n, 'węzeł', 'węzły', 'węzłów');
/** Suwak może oddać liczbę z ułamkowym śmieciem (0,15000000000000002): przyciągamy do najbliższego z 18 położeń. */
const snap = (v: number): number => SPANS.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), SPANS[0]);
const offlineMse = (span: number): number => SPAN_OFFLINE.find((r) => r.span === span)!.mse;

// ───────────── zadanie 1: szerokość najbliższa prawdy ─────────────

const Z1_START = 0.5;
interface Z1State { data: Tunnel }
const spanOf = (env: Env): number => snap(Number(env.params.szerokosc ?? Z1_START));
const z1Demo: Demo<Z1State> = {
  params: [{ id: 'szerokosc', label: 'szerokość wygładzania', kind: 'slider', default: Z1_START, min: SPAN_MIN, max: SPAN_MAX, step: SPAN_STEP, format: (v) => fmtFixed(v, 2) }],
  init: (env) => ({ data: drawTunnel(env.rng(STREAM_TASK)) }),
  view: (s, env) => {
    const span = spanOf(env), solved = spanVerdict(s.data, span).ok;
    return plotScene({ data: s.data, loess: { values: loessCurve(s.data, span) }, truth: solved ? BUMP : null,
      caption: `Pomarańczowa krzywa: lokalna regresja o szerokości ${fmtFixed(span, 2)}.${solved ? ' Przerywana kreska: prawda (tylko w symulacji), pokazana po zaliczeniu.' : ''}` });
  },
  intro: `Próbki z Tunelu, prawdziwa krzywa jest ukryta. Przesuwaj suwak „szerokość wygładzania” i obserwuj garb przy ${X_ASK} m oraz resztę Tunelu.`,
};
const Z1_SAMPLE = spanVerdict(drawTunnel(makeEnv(DEFAULT_SEED_912, {}).rng(STREAM_TASK)), SPAN0).best;
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '9.12-z1', title: 'Szerokość najbliższa prawdy',
  prompt: `Ustaw [[szerokość wygładzania]] tak, żeby krzywa była jak najbliżej prawdziwej zależności: **średni kwadrat odległości krzywej od prawdy ma być najwyżej o ${fmtPct(TOLERANCE)} większy od najmniejszego możliwego na tym suwaku** (od ${fmtFixed(SPAN_MIN, 2)} do ${fmtFixed(SPAN_MAX, 2)}, krok ${fmtFixed(SPAN_STEP, 2)}). Prawda jest ukryta, ale program liczy warunek na bieżąco.`,
  demo: z1Demo,
  check(state, env) {
    const v = spanVerdict((state as Z1State).data, spanOf(env));
    const status = v.status === 'trafione' ? 'Trafione: krzywa leży blisko prawdy.' : v.status === 'za-waskie' ? 'Za dużo szumu: krzywa zygzakuje poza garbem.' : 'Za gładko: garb się rozmywa.';
    return { ok: v.ok, status };
  },
  hints: [
    `Patrz jednocześnie na garb przy ${X_ASK} m i na zygzaki z dala od niego.`,
    'Szukasz najmniejszego okna, przy którym krzywa z dala od garbu jest już spokojna, a garb jeszcze nie jest spłaszczony.',
    `Zacznij od ${fmtFixed(SPAN0, 2)}. W ${fmtInt(OFFLINE_RUNS.span)} symulacjach to położenie spełniało warunek w ${fmtPct(SPAN_OK_SHARE['0.15'])} przypadków, ${fmtFixed(0.2, 2)} w ${fmtPct(SPAN_OK_SHARE['0.2'])}, a ${fmtFixed(0.1, 2)} w ${fmtPct(SPAN_OK_SHARE['0.1'])}; sprawdź je kolejno.`,
  ],
  explanation: `Dobra szerokość leży pośrodku: przy wąskim oknie krzywa zygzakuje, przy szerokim garb się rozmywa. Średni kwadrat odległości od prawdy wynosił w symulacjach ${fmtFixed(offlineMse(0.15), 2)} dla ${fmtFixed(0.15, 2)}, ${fmtFixed(offlineMse(0.2), 2)} dla ${fmtFixed(0.2, 2)} i ${fmtFixed(offlineMse(0.1), 2)} dla ${fmtFixed(0.1, 2)}; granica ${fmtPct(TOLERANCE)} ponad najmniejszą z nich to ${fmtFixed(offlineMse(0.15) * (1 + TOLERANCE), 2)}. Na konkretnych próbkach najlepsze położenie bywa inne, dlatego warunek liczy się z tych próbek.`,
  samples: { correct: { szerokosc: Z1_SAMPLE }, wrong: { szerokosc: SPAN_MAX } },
};

// ───────────── zadanie 2: waga próbki ─────────────

const REL = Z2_NEAR / Z2_FAR, CUBE = REL ** 3, BASE = 1 - CUBE, Z2_ANS = weightOf(REL);
const z2: NumericTask = {
  kind: 'liczbowe', id: '9.12-z2', title: 'Waga próbki w oknie',
  prompt: `Lokalna regresja przy ${X_ASK} m: najdalsza próbka w oknie leży ${fmtInt(Z2_FAR)} m od punktu. Waga próbki = (1 − (odległość / największa odległość w oknie)³)³. **Jaką wagę dostaje próbka odległa o ${fmtInt(Z2_NEAR)} m?** Podaj wynik z dwoma miejscami po przecinku.`,
  answer: Z2_ANS, tolerance: 0.01, answerText: fmtFixed(Z2_ANS, 2),
  mistakes: [
    { value: REL, message: 'To sama odległość względna. Brakuje reszty wzoru wag: podniesienia do sześcianu, odjęcia od jedynki i drugiego sześcianu.' },
    { value: BASE, message: 'To waga bez zewnętrznego sześcianu. Wynik z nawiasu trzeba jeszcze podnieść do trzeciej potęgi.' },
    { value: CUBE, message: 'To odległość względna do sześcianu, czyli część, którą się odejmuje od jedynki. Waga to jeszcze „jeden minus to” i trzecia potęga.' },
  ],
  hints: [
    'Odległość względna to odległość próbki podzielona przez największą odległość w oknie.',
    `Odległość względna to ${fmtInt(Z2_NEAR)} / ${fmtInt(Z2_FAR)} = ${fmtNum(REL, 1)}, a 1 − ${fmtNum(REL, 1)} × ${fmtNum(REL, 1)} × ${fmtNum(REL, 1)} = ${fmtNum(BASE, 3)}.`,
    `${fmtNum(REL, 1)} × ${fmtNum(REL, 1)} × ${fmtNum(REL, 1)} = ${fmtNum(CUBE, 3)}; 1 − ${fmtNum(CUBE, 3)} = ${fmtNum(BASE, 3)}; waga = ${fmtNum(BASE, 3)} × ${fmtNum(BASE, 3)} × ${fmtNum(BASE, 3)} = ${fmtFixed(Z2_ANS, 2)}`,
  ],
  solution: [
    `odległość względna = odległość / największa odległość w oknie = ${fmtInt(Z2_NEAR)} / ${fmtInt(Z2_FAR)} = ${fmtNum(REL, 1)}`,
    `część odejmowana = ${fmtNum(REL, 1)} × ${fmtNum(REL, 1)} × ${fmtNum(REL, 1)} = ${fmtNum(CUBE, 3)}; podstawa = 1 − ${fmtNum(CUBE, 3)} = ${fmtNum(BASE, 3)}`,
    `waga = ${fmtNum(BASE, 3)} × ${fmtNum(BASE, 3)} × ${fmtNum(BASE, 3)} = ${fmtFixed(Z2_ANS, 2)}`,
  ],
  explanation: `Próbka dwa razy bliżej niż najdalsza ma wagę ${fmtFixed(Z2_ANS, 2)}, czyli liczy się o ${fmtPct(1 - Z2_ANS)} mniej niż próbka w samym środku okna (waga 1). Najdalsza próbka (${fmtInt(Z2_FAR)} m) dostaje wagę 0.`,
  samples: { correct: fmtFixed(Z2_ANS, 2), wrong: fmtNum(REL, 1) },
};

// ───────────── zadanie 3: więcej węzłów ─────────────

const Z3_ID = '9.12-z3';
interface Z3State { data: Tunnel }
const z3Demo: Demo<Z3State> = {
  params: [],
  init: (env) => ({ data: drawTunnel(env.rng(STREAM_PRED)) }),
  view: (s, env) => {
    const answered = env.answers[Z3_ID] !== undefined, k = answered ? Z3_TO : Z3_FROM;
    return plotScene({ data: s.data, spline: { fit: splineCurve(s.data, k) },
      caption: `Nowe próbki. ${answered ? 'Po dołożeniu węzłów' : 'Teraz'}: ${wezly(k)}. Kawałki krzywej sklejanej na przemian pomarańczowe i blade pomarańczowe; przerywane kreski to węzły.` });
  },
};
/** Zadanie 3 pyta o krok, którego lekcja nie pokazuje: 7 → 9 węzłów (krok 4 pokazuje 3 → 7). */
export const Z3_FROM = KNOTS_MORE, Z3_TO = KNOTS_MAX;
/** Próg „prawie się nie zmieni” (ms). W 3 000 losowań recenzenta |zmiana| < 0,5 ms w 99,8% przypadków. */
export const Z3_SMALL = 0.5;
const gap = (k: number): number => X_MAX / (k + 1);
const z3Heights = (d: Tunnel): { from: number; to: number } =>
  ({ from: splineCurve(d, Z3_FROM).grid[X_ASK], to: splineCurve(d, Z3_TO).grid[X_ASK] });
const offline = (k: number): { h130: number; mse: number } => SPLINE_OFFLINE.find((r) => r.knots === k)!;
const AVERAGE = `W ${fmtCountCase(OFFLINE_RUNS.spline, 'losowaniu', 'losowaniach')} krzywa miała przy ${X_ASK} m średnio ${f1(offline(Z3_FROM).h130)} ms przy ${Z3_FROM} węzłach i ${f1(offline(Z3_TO).h130)} ms przy ${Z3_TO}, a średni kwadrat odległości od prawdy ${fmtFixed(offline(Z3_FROM).mse, 2)} i ${fmtFixed(offline(Z3_TO).mse, 2)}.`;
const z3: PredictTask = {
  kind: 'predykcja', id: Z3_ID, title: 'Dokładamy węzły', demo: z3Demo,
  prompt: `Nowe próbki z Tunelu. Krzywa sklejana ma ${wezly(Z3_FROM)} (co ${fmtInt(gap(Z3_FROM))} m). Dokładamy węzły: ${Z3_TO} zamiast ${Z3_FROM} (co ${fmtInt(gap(Z3_TO))} m). **Co stanie się z wysokością krzywej przy ${X_ASK} m?**`,
  input: { type: 'choice', options: [
    { id: 'prawie-bez-zmian', text: 'Prawie się nie zmieni.' },
    { id: 'wzrosnie', text: 'Wzrośnie i zbliży się do garbu.' },
    { id: 'spadnie', text: 'Spadnie wyraźnie.' },
    { id: 'prosta', text: 'Krzywa stanie się prostą.' },
  ] },
  hints: [
    `Spójrz na scenę: czy krzywa z ${wezly(Z3_FROM)} już wchodzi na garb przy ${X_ASK} m?`,
    `Przy węzłach co ${fmtInt(gap(Z3_FROM))} m garb obejmują już co najmniej dwa kawałki krzywej. Dodatkowe węzły dają swobodę, ale czy garb jej jeszcze potrzebuje?`,
    `Krzywa z ${wezly(Z3_FROM)} już mieści garb, więc dodatkowe węzły nie mają czego podnosić. ${AVERAGE} Dodatkowa swoboda idzie w drobne zygzaki szumu.`,
  ],
  explanation: `Węzły pomagają, dopóki krzywa nie mieści kształtu danych. Przy ${wezly(Z3_FROM)} garb już się mieści, więc kolejne węzły prawie nie zmieniają wysokości przy ${X_ASK} m; dają tylko swobodę, którą krzywa wydaje na szum.`,
  reveal: (answer, state) => {
    const h = z3Heights((state as Z3State).data), id = String(answer), change = h.to - h.from, small = Math.abs(change) < Z3_SMALL;
    const truth = `z ${ms1(h.from)} (${wezly(Z3_FROM)}) na ${ms1(h.to)} (${wezly(Z3_TO)}), zmiana ${fmtSigned(change, 2)} ms`;
    const why: Record<string, string> = {
      'prawie-bez-zmian': small
        ? `Tak: ${wezly(Z3_FROM)} już mieści garb, więc kolejne węzły nie mają czego podnosić. ${AVERAGE}`
        : `Przy takich próbkach zmiana wyszła większa (${fmtSigned(change, 2)} ms), bo krzywa chwyciła szum, ale rachunek jest dobry: zwykle wysokość prawie stoi. ${AVERAGE}`,
      wzrosnie: `Kusi, bo więcej węzłów pomogło przy ${KNOTS_FEW} → ${Z3_FROM}. Ale ${wezly(Z3_FROM)} już mieści garb; dodatkowe dają swobodę, którą krzywa wydaje na szum. ${AVERAGE}`,
      spadnie: `Kusi: więcej zakrętów kojarzy się z rozmyciem szczytu. Ale więcej węzłów nie wygładza krzywej, tylko daje jej swobodę, a garb, który już się mieści, zostaje. ${AVERAGE}`,
      prosta: `Kusi: więcej kawałków kojarzy się z uproszczeniem. Jest odwrotnie: im mniej węzłów, tym bliżej jednego wielomianu trzeciego stopnia na cały Tunel, a im więcej, tym bardziej krzywa może się giąć. ${AVERAGE}`,
    };
    return { truthText: truth, verdict: id === 'prawie-bez-zmian' ? 'trafione' : 'daleko', comment: why[id] ?? why.wzrosnie };
  },
  samples: { correct: 'prawie-bez-zmian', wrong: 'wzrosnie' },
};

export const tasks: Task[] = [z1, z2, z3];
