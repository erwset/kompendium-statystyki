/**
 * Lekcja 4.16 — z liczby 0–1 na dowolny rozkład: odwracanie dystrybuanty (przerwa wykładnicza), odcinki osi (strefy),
 * metoda aliasów, odrzucanie pod krzywą, Box–Muller. Cały stan to losowania z setup (osobne strumienie); krok tylko
 * przesuwa fazę, więc krok wstecz jest odtworzeniem. Rachunki z kroków (20,79 s; 66,7%; 0,480 i 1,476; szansa Holu) od ziarna nie zależą.
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ACCEPT_HUMP, ALIAS, ALIAS_U1, ALIAS_U2, BM_U1, BM_U2, DEFAULT_SEED_X, FRAME_MEAN, FRAME_SD, HUMP, MEAN_GAP, NZ, N_CLOUD, N_GAPS, N_REJECT, N_ZONES, RECT_AREA,
  REJ, S_REJECT, S_U, SPAWN_POINTS, U_GAP, U_ZONE, ZONE_NAMES, ZONE_SHARES, aliasChanceParts, aliasColumns, binarySearchSteps, bmPoint, cumulativeShares, countsOf, drawCloud,
  drawU, drawZones, gapCounts, gapOf, runRejection, wrongGap, zoneOf, type RejectRun,
} from './model';
import { aliasScene, appear, bmScene, cdfScene, mapScene, rejectScene, zoneScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  us: readonly number[];
  zones: readonly number[];
  rej: RejectRun;
  cloud: ReadonlyArray<readonly [number, number]>;
}

export const STEP_IDS = ['wykladniczy', 'kategorie', 'aliasy', 'odrzucanie', 'boxmuller', 'odpowiedz'] as const;
export const PREDICT_GAP = 'x-p-przerwa', PREDICT_ACCEPT = 'x-p-przyjete';
const GEN: Record<string, string> = { Hol: 'Holu', Galeria: 'Galerii', Warsztat: 'Warsztatu', Taras: 'Tarasu', Tunel: 'Tunelu', Arena: 'Areny' };
const gen = (name: string): string => GEN[name] ?? name;
const BM = bmPoint(BM_U1, BM_U2);
const HIT = zoneOf(U_ZONE), CUM = cumulativeShares();
const ALIAS_COLUMN = Math.min(NZ - 1, Math.floor(ALIAS_U1 * NZ));
const FINAL_ALIAS = ALIAS.steps.length;
const shares = ZONE_NAMES.map((n, i) => `${n} ${fmtPct(ZONE_SHARES[i])}`);

const setup = (env: Env): State => ({
  phase: 0,
  us: drawU(env, S_U, N_GAPS),
  zones: drawZones(env, N_ZONES),
  rej: runRejection(env.rng(S_REJECT), HUMP, HUMP.peak, N_REJECT, 1e9),
  cloud: drawCloud(env, N_CLOUD),
});

// ───────────── sceny faz ─────────────

const wrongView = (s: State): SceneSpec => {
  const h = gapCounts(s.us.map(wrongGap));
  return cdfScene({ curve: false, hist: { ...h, color: 'orange' }, mark: null, mean: false, caption: `Błędny przepis z pytania: wszystkie przerwy mieszczą się między 0 a ${fmtInt(MEAN_GAP)} s.` });
};
const gapsView = (s: State, q = 1): SceneSpec => {
  const k = Math.round(s.us.length * phaseOf(q, 0.35, 1)), h = gapCounts(s.us.slice(0, k).map((u) => gapOf(u)));
  return cdfScene({
    curve: true, hist: k > 0 ? { ...h, color: 'blue' } : null, mean: q >= 1,
    mark: { u: U_GAP, q: Math.min(1, q / 0.35), text: true },
    caption: 'Oś pionowa: liczba u. Krzywa: dystrybuanta. Słupki: histogram przerw policzonych z tych liczb. Kreska: średnia.',
  });
};
const zonesView = (s: State, q = 1): SceneSpec => zoneScene({
  shares: ZONE_SHARES, counts: countsOf(s.zones.slice(0, Math.round(s.zones.length * phaseOf(q, 0.3, 1))), NZ), u: U_ZONE,
  caption: 'Odcinki osi pionowej mają długości udziałów stref. Słupki: z ilu losowań wypadła każda strefa.',
});
const aliasView = (q = 1): SceneSpec => {
  const x = Math.min(FINAL_ALIAS, phaseOf(q, 0, 0.7) * FINAL_ALIAS), done = Math.floor(x);
  return aliasScene({
    table: ALIAS, columns: aliasColumns(ALIAS, ZONE_SHARES, done, done >= FINAL_ALIAS ? 0 : x - done), showTable: q >= 0.7,
    example: q >= 0.85 ? { column: ALIAS_COLUMN, u2: ALIAS_U2 } : null,
    caption: 'Niebieska część kolumny to jej własna strefa, pomarańczowa to kawałek z innej. Kreska: wysokość 1.',
  });
};
const rejectView = (s: State, q = 1): SceneSpec => {
  const shown = s.rej.points.slice(0, Math.round(s.rej.points.length * q));
  return rejectScene({
    d: HUMP, ceiling: HUMP.peak, points: shown, accepted: shown.filter((p) => p.accepted).map((p) => p.x), total: N_REJECT, bad: false,
    caption: 'Niebieskie punkty leżą pod krzywą i są przyjęte, pomarańczowe leżą nad nią i są odrzucone. Pod spodem histogram przyjętych.',
  });
};
const bmView = (s: State, q = 1): SceneSpec => bmScene({
  cloud: s.cloud, point: BM, q, ring: null,
  caption: 'Punkt z promienia i kąta, jego rzuty na osie i chmura punktów z losowych par.',
});

const view = (s: State): SceneSpec => {
  switch (s.phase) {
    case 0: return wrongView(s);
    case 1: return gapsView(s);
    case 2: return zonesView(s);
    case 3: return aliasView();
    case 4: return rejectView(s);
    case 5: return bmView(s);
    default: return mapScene();
  }
};

// ───────────── wzory ─────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const LN_HALF = Math.log(1 - U_GAP);
const lnTerm = (): FormulaTerm => term('logarytm naturalny z (1 − u)', LN_HALF, fmtFixed(LN_HALF, 3));
export function gapFormulas(): LiveFormula[] {
  return [
    { result: lnTerm(), expr: ['ln', '(', '1', '−', term('u', U_GAP, fmtNum(U_GAP, 2), 'u'), ')'] },
    { result: term('przerwa', gapOf(U_GAP), `${fmtFixed(gapOf(U_GAP), 2)} s`, 'wynik'), expr: ['−', term('średnia', MEAN_GAP, `${fmtInt(MEAN_GAP)} s`), '×', '(', lnTerm(), ')'] },
  ];
}
export function zoneFormula(): LiveFormula {
  const lo = HIT === 0 ? 0 : CUM[HIT - 1], hi = CUM[HIT];
  return {
    result: term(`szansa strefy ${ZONE_NAMES[HIT]}`, hi - lo, fmtFixed(hi - lo, 2)),
    expr: [term('koniec odcinka', hi, fmtFixed(hi, 2)), '−', term('początek odcinka', lo, fmtFixed(lo, 2))],
    note: 'Odcinek zaczyna się tam, gdzie kończy się poprzedni.',
  };
}
export function aliasFormulas(): LiveFormula[] {
  const h = ZONE_SHARES[0] * NZ, parts = aliasChanceParts(ALIAS, 0);
  const expr: Array<string | FormulaTerm> = ['(', term('własna kolumna', parts.own, fmtNum(parts.own, 2))];
  for (const pc of parts.pieces) expr.push('+', term(`kawałek w kolumnie ${ZONE_NAMES[pc.column]}`, pc.amount, fmtNum(pc.amount, 2)));
  expr.push(')', '/', term('liczba kolumn', NZ, fmtInt(NZ)));
  return [
    { result: term(`wysokość kolumny ${ZONE_NAMES[0]}`, h, fmtNum(h, 2)), expr: [term('waga', ZONE_SHARES[0], fmtFixed(ZONE_SHARES[0], 2)), '×', term('liczba kolumn', NZ, fmtInt(NZ))] },
    { result: term(`szansa strefy ${ZONE_NAMES[0]}`, parts.chance, fmtFixed(parts.chance, 2)), expr },
  ];
}
export function rejectFormulas(): LiveFormula[] {
  const w = REJ.hi - REJ.lo;
  return [
    { result: term('pole prostokąta', RECT_AREA, fmtNum(RECT_AREA, 2)), expr: [term('szerokość prostokąta (ms)', w, fmtInt(w)), '×', term('wysokość prostokąta (na ms)', HUMP.peak, fmtNum(HUMP.peak, 3))] },
    { result: term('odsetek przyjętych', ACCEPT_HUMP, fmtPct(ACCEPT_HUMP, 1)), expr: [term('pole pod krzywą', 1, '1'), '/', term('pole prostokąta', RECT_AREA, fmtNum(RECT_AREA, 2))] },
  ];
}
export function bmFormulas(): LiveFormula[] {
  const cos = Math.cos(BM.angle), sin = Math.sin(BM.angle), full = 2 * Math.PI;
  const radius = term('promień', BM.radius, fmtFixed(BM.radius, 3)), t1 = term('z₁', BM.z1, fmtFixed(BM.z1, 3)), t2 = term('z₂', BM.z2, fmtFixed(BM.z2, 3));
  const time = (t: FormulaTerm, v: number): LiveFormula => ({
    result: term('czas klatki', v, `${fmtFixed(v, 2)} ms`), expr: [term('średnia', FRAME_MEAN, fmtInt(FRAME_MEAN)), '+', term('odchylenie', FRAME_SD, fmtNum(FRAME_SD, 1)), '×', t],
  });
  return [
    { result: radius, expr: ['√', '(', '−2', '×', 'ln', term('u₁', BM_U1, fmtNum(BM_U1, 1)), ')'] },
    { result: term('kąt (w radianach)', BM.angle, fmtFixed(BM.angle, 3)), expr: [term('pełny obrót', full, fmtFixed(full, 3)), '×', term('u₂', BM_U2, fmtNum(BM_U2, 1))] },
    { result: t1, expr: [radius, '×', term('cosinus kąta', cos, fmtFixed(cos, 3))] },
    { result: t2, expr: [radius, '×', term('sinus kąta', sin, fmtFixed(sin, 3))] },
    time(t1, BM.t1), time(t2, BM.t2),
  ];
}

// ───────────── predykcje w krokach ─────────────

const predictGap: PredictTask = {
  kind: 'predykcja', id: PREDICT_GAP, title: `jaka przerwa z u = ${fmtNum(U_GAP, 1)}`,
  prompt: `Generator dał u = ${fmtNum(U_GAP, 1)}. **Jaka przerwa z tego wyjdzie**, gdy przerwy mają [[rozkład wykładniczy]] ze średnią ${fmtInt(MEAN_GAP)} s?`,
  input: { type: 'choice', options: [
    { id: 'a15', text: `${fmtNum(MEAN_GAP / 2)} s` }, { id: 'a21', text: `około ${fmtNum(gapOf(U_GAP), 0)} s` },
    { id: 'a30', text: `${fmtInt(MEAN_GAP)} s` }, { id: 'a60', text: `${fmtInt(MEAN_GAP * 2)} s` }] },
  hints: [
    `u = ${fmtNum(U_GAP, 1)} to połowa. Zapytaj, czy połowa przerw jest krótsza niż średnia, czy dłuższa.`,
    'W rozkładzie wykładniczym zdarzają się bardzo długie przerwy i one podciągają średnią w górę. Zastanów się, czy połowa przerw kończy się przed średnią, czy po niej.',
    `przerwa = −średnia × ln(1 − u) = −${fmtInt(MEAN_GAP)} × ln(${fmtNum(1 - U_GAP, 1)}) = ${fmtInt(MEAN_GAP)} × ${fmtFixed(-LN_HALF, 3)} = ${fmtFixed(gapOf(U_GAP), 2)} s`,
  ],
  explanation: `Liczba u mówi, jaka część przerw ma być krótsza od wyniku. Dla u = ${fmtNum(U_GAP, 1)} szukamy [[mediana|mediany]]: połowa przerw jest krótsza, połowa dłuższa. W rozkładzie wykładniczym mediana to średnia razy ${fmtFixed(-LN_HALF, 3)}, a nie jej połowa i nie cała średnia.`,
  reveal: (answer) => {
    const a = String(answer), truth = gapOf(U_GAP);
    const comments: Record<string, string> = {
      a21: `Tak. Połowa przerw jest krótsza niż ${fmtFixed(truth, 2)} s, a średnia ${fmtInt(MEAN_GAP)} s leży wyżej, bo długie przerwy ją podciągają.`,
      a15: `To rachunek dla rozkładu jednostajnego od 0 do ${fmtInt(MEAN_GAP)} s, czyli dla przepisu z pytania. Wykładniczy ma długi ogon, więc jego środek leży wyżej.`,
      a30: 'Średnia nie jest środkiem rozkładu. Długie przerwy podnoszą ją ponad środek, więc połowa przerw kończy się wcześniej niż po średniej.',
      a60: `Tyle to dwie średnie: krótsza od niej jest już ${fmtPct(1 - Math.exp(-2), 1)} przerw, a nie połowa.`,
    };
    return { truthText: `${fmtFixed(truth, 2)} s`, verdict: a === 'a21' ? 'trafione' : 'daleko', comment: comments[a] ?? comments.a21 };
  },
  samples: { correct: 'a21', wrong: 'a15' },
};

const predictAccept: PredictTask = {
  kind: 'predykcja', id: PREDICT_ACCEPT, title: 'ile punktów zostanie przyjętych',
  prompt: `Czasy ładowania tekstur leżą między ${REJ.lo} a ${REJ.hi} ms i mają [[gęstość prawdopodobieństwa|gęstość]] w kształcie garbu. Największa wartość to ${fmtNum(HUMP.peak, 3)} na ms, w środku, przy ${fmtInt((REJ.lo + REJ.hi) / 2)} ms. Rzucamy punkty równomiernie w prostokąt od ${REJ.lo} do ${REJ.hi} ms i od 0 do ${fmtNum(HUMP.peak, 3)} na ms. Przyjmujemy punkty pod krzywą. Pole pod całą krzywą wynosi 1, jak pod każdą gęstością. **Jaki odsetek rzuconych punktów zostanie przyjęty?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Prostokąt to pudełko, w którym leży cała krzywa. Szansa trafienia pod krzywą to ta część pudełka, którą krzywa zajmuje.',
    'Odsetek przyjętych to pole pod krzywą podzielone przez pole prostokąta. Pole prostokąta to szerokość razy wysokość.',
    `pole prostokąta = szerokość × wysokość = ${fmtInt(REJ.hi - REJ.lo)} × ${fmtNum(HUMP.peak, 3)} = ${fmtNum(RECT_AREA, 2)}; odsetek przyjętych = pole pod krzywą / pole prostokąta = 1 / ${fmtNum(RECT_AREA, 2)} = ${fmtPct(ACCEPT_HUMP, 1)}`,
  ],
  explanation: `Przyjęte są punkty pod krzywą, więc odsetek przyjętych to pole pod krzywą podzielone przez pole prostokąta: 1 / ${fmtNum(RECT_AREA, 2)} = ${fmtPct(ACCEPT_HUMP, 1)}. Krzywa zajmuje około ${fmtPct(ACCEPT_HUMP, 1)} pudełka, a nie połowę.`,
  reveal: (answer, state) => {
    const g = Number(answer), d = Math.abs(g - ACCEPT_HUMP * 100), run = (state as State).rej;
    const verdict = d <= 1 ? 'trafione' : d <= 5 ? 'blisko' : 'daleko';
    const exact = fmtPct(run.rate, 1) === fmtPct(ACCEPT_HUMP, 1);
    return {
      truthText: `${fmtPct(ACCEPT_HUMP, 1)} (w tym losowaniu: ${fmtPct(run.rate, 1)})`, verdict,
      comment: verdict === 'trafione'
        ? exact ? `Tak. Rachunek daje ${fmtPct(ACCEPT_HUMP, 1)} i to losowanie trafiło dokładnie w tę liczbę.` : `Tak. Rachunek daje ${fmtPct(ACCEPT_HUMP, 1)}, a to losowanie wyszło trochę inaczej, bo punkty są losowe.`
        : verdict === 'blisko' ? 'Dobry kierunek, ale rachunek jest dokładny: pole pod krzywą dzielimy przez pole prostokąta.'
          : g >= 45 && g <= 55 ? 'Pole pod krzywą nie jest połową pudełka. Policz oba pola: pod krzywą jest 1, w prostokącie więcej.'
            : `Policz oba pola: pod krzywą jest 1, a prostokąt ma ${fmtInt(REJ.hi - REJ.lo)} × ${fmtNum(HUMP.peak, 3)} = ${fmtNum(RECT_AREA, 2)}. Odsetek przyjętych to 1 / ${fmtNum(RECT_AREA, 2)}.`,
    };
  },
  samples: { correct: Math.round(ACCEPT_HUMP * 100), wrong: 50 },
};

// ───────────── kroki ─────────────

const stepNo = (id: (typeof STEP_IDS)[number]): number => STEP_IDS.indexOf(id) + 1;
const go = (n: number) => (s: State): State => ({ ...s, phase: n });
const meanGap = (s: State): number => s.us.reduce((a, u) => a + gapOf(u), 0) / s.us.length;
const zonePieces = (): string => ALIAS.steps.map((st) => `${ZONE_NAMES[st.small]} z ${gen(ZONE_NAMES[st.large])}`).join(', ');
const heights = (): string => fmtList(ZONE_SHARES.map((w) => fmtNum(w * NZ, 1)));
const alias = (): { thr: number; to: string } => ({ thr: ALIAS.threshold[ALIAS_COLUMN], to: ZONE_NAMES[ALIAS.alias[ALIAS_COLUMN]] });
const hol = (): { sum: string; total: number } => {
  const p = aliasChanceParts(ALIAS, 0);
  return { sum: [p.own, ...p.pieces.map((q) => q.amount)].map((v) => fmtNum(v, 2)).join(' + '), total: p.own + p.pieces.reduce((a, q) => a + q.amount, 0) };
};

const steps: Array<Step<State>> = [
  {
    id: 'wykladniczy', title: 'Odwracanie dystrybuanty: przerwa wykładnicza', predict: predictGap,
    what: (s) => `Liczba u = ${fmtNum(U_GAP, 1)} stoi na osi pionowej: tyle wynosi [[dystrybuanta]], czyli część przerw leżąca poniżej szukanej wartości. Prowadzimy ją poziomo do krzywej i w dół na oś czasu: wychodzi ${fmtFixed(gapOf(U_GAP), 2)} s. To [[odwracanie dystrybuanty]] (inverse transform sampling): szukamy wartości, przy której dystrybuanta dochodzi do u.\n\nprzerwa = −średnia × ln(1 − u) = −${fmtInt(MEAN_GAP)} × ln(${fmtNum(1 - U_GAP, 1)}) = ${fmtInt(MEAN_GAP)} × ${fmtFixed(-LN_HALF, 3)} = ${fmtFixed(gapOf(U_GAP), 2)} s\n\nPotem tak samo przerabiamy ${fmtInt(N_GAPS)} liczb u. W tym losowaniu średnia z tych przerw wyniosła ${fmtFixed(meanGap(s), 1)} s, przy średniej z rachunku ${fmtInt(MEAN_GAP)} s. Znak [[logarytm naturalny|ln]] oznacza logarytm naturalny.`,
    why: `Każdy rozkład, którego dystrybuantę da się odwrócić, dostajemy jednym rachunkiem na liczbie z generatora. Przepis z pytania, ${fmtInt(MEAN_GAP)} × u, daje rozkład jednostajny od 0 do ${fmtInt(MEAN_GAP)} s, bez długich przerw; widać to na pomarańczowym histogramie sprzed kroku. W kroku ${stepNo('kategorie')} ta sama myśl posłuży do wyboru strefy.`,
    formulas: () => gapFormulas(), apply: go(1),
    animate: { duration: 5, lead: 'Liczba u biegnie od osi pionowej do krzywej, a potem w dół na oś czasu. Za nią idą kolejne liczby.', frame: (p, n, t) => appear(view(p), view(n), (q) => gapsView(n, q), t) },
  },
  {
    id: 'kategorie', title: 'Ta sama reguła dla kategorii',
    what: (s) => `Oś pionowa od 0 do 1 jest podzielona na odcinki o długościach równych udziałom stref (${fmtList(shares)}), w tej kolejności. Liczba u = ${fmtNum(U_ZONE, 2)} leży między ${fmtFixed(CUM[HIT - 1], 2)} a ${fmtFixed(CUM[HIT], 2)}, czyli w odcinku strefy ${ZONE_NAMES[HIT]}. Szansa strefy to długość jej odcinka: ${fmtFixed(CUM[HIT], 2)} − ${fmtFixed(CUM[HIT - 1], 2)} = ${fmtFixed(CUM[HIT] - CUM[HIT - 1], 2)}.\n\nW tym losowaniu strefa ${ZONE_NAMES[HIT]} wypadła ${fmtCount(s.zones.filter((z) => z === HIT).length, 'raz', 'razy', 'razy')} z ${fmtInt(N_ZONES)}, a rachunek mówi, że średnio ${fmtCount(N_ZONES * ZONE_SHARES[HIT], 'raz', 'razy', 'razy')}.`,
    why: `To odwracanie dystrybuanty o schodkach: tak samo jak przy przerwie szukamy miejsca, w którym narastająca szansa dochodzi do u. Dlatego \`round(u × 5)\` z lekcji o liczbie z zakresu psuło skrajne strefy: ich odcinki były o połowę krótsze. Odcinki trzeba jednak przeszukiwać, więc przy wielu kategoriach pomoże krok ${stepNo('aliasy')}.`,
    formulas: () => [zoneFormula()], apply: go(2),
    animate: { duration: 4, lead: 'Liczba u pada na oś podzieloną na odcinki stref. Potem losujemy tak jeszcze wiele razy.', frame: (p, n, t) => appear(view(p), view(n), (q) => zonesView(n, q), t) },
  },
  {
    id: 'aliasy', title: 'Metoda aliasów',
    what: () => `Każda strefa dostaje kolumnę o wysokości waga × liczba stref: ${heights()}. Średnia wysokość to 1, więc niskie kolumny dopełniamy kawałkami wysokich (pomarańczowe): ${zonePieces()}. Po dopełnieniu wszystkie kolumny mają wysokość 1, a próg to wysokość części własnej (niebieskiej). Reszta kolumny należy do jej aliasu, czyli do strefy, z której wzięliśmy kawałek. To [[metoda aliasów]] (alias method).\n\nLosowanie: pierwsza liczba, ${fmtNum(ALIAS_U1, 2)}, wybiera kolumnę: ${fmtNum(ALIAS_U1, 2)} × ${fmtInt(NZ)} = ${fmtNum(ALIAS_U1 * NZ, 2)}, część całkowita to ${fmtInt(ALIAS_COLUMN)}, czyli kolumna ${ZONE_NAMES[ALIAS_COLUMN]} (numerujemy od zera). Druga liczba, ${fmtNum(ALIAS_U2, 2)}, nie jest mniejsza niż próg ${fmtNum(alias().thr, 2)}, więc wynik to alias kolumny: ${ZONE_NAMES[ALIAS.alias[ALIAS_COLUMN]]}.\n\nSprawdzenie: ${ZONE_NAMES[0]} dostaje własną kolumnę i kawałki z ${fmtInt(aliasChanceParts(ALIAS, 0).pieces.length)} innych kolumn: ${hol().sum} = ${fmtNum(hol().total, 2)} z ${fmtInt(NZ)} kolumn, czyli ${fmtNum(hol().total, 2)} / ${fmtInt(NZ)} = ${fmtFixed(hol().total / NZ, 2)}. Tyle samo, co udział strefy ${ZONE_NAMES[0]}.`,
    why: `Zawsze dwa losowania i jedno porównanie, niezależnie od liczby kategorii. Przy ${fmtCountCase(SPAWN_POINTS, 'punkcie', 'punktach')} odrodzenia z wagami odcinki z kroku ${stepNo('kategorie')} trzeba by przeszukiwać (ok. ${fmtInt(binarySearchSteps(SPAWN_POINTS))} porównań na losowanie), a tabeli aliasów nie trzeba.`,
    formulas: () => aliasFormulas(), apply: go(3),
    animate: { duration: 6, lead: 'Niskie kolumny dopełniamy kawałkami wysokich, aż każda ma wysokość 1.', frame: (p, n, t) => appear(view(p), view(n), (q) => aliasView(q), t) },
  },
  {
    id: 'odrzucanie', title: 'Odrzucanie pod krzywą', predict: predictAccept,
    what: (s) => `Rzucamy punkty w prostokąt od ${REJ.lo} do ${REJ.hi} ms i od 0 do ${fmtNum(HUMP.peak, 3)} na ms. Niebieskie leżą pod krzywą i są przyjęte, pomarańczowe nad nią i są odrzucone. W tym losowaniu przyjęto ${fmtInt(N_REJECT)} z ${fmtInt(s.rej.tries)} punktów, czyli ${fmtPct(s.rej.rate, 1)}. Rachunek: odsetek przyjętych = pole pod krzywą / pole prostokąta = 1 / ${fmtNum(RECT_AREA, 2)} = ${fmtPct(ACCEPT_HUMP, 1)}.\n\nPod spodem histogram przyjętych czasów ma kształt krzywej. To ta sama [[metoda odrzucania]] co w lekcji o liczbie z zakresu, tylko dozwolonym obszarem jest pole pod krzywą.`,
    why: 'Metoda działa dla każdej krzywej, którą umiemy narysować, także bez wzoru na dystrybuantę. Płacimy odrzuconymi punktami: im wyższy prostokąt, tym więcej punktów idzie na marne.',
    formulas: () => rejectFormulas(), apply: go(4),
    animate: { duration: 5, lead: 'Rzucamy punkty w prostokąt jeden za drugim.', frame: (p, n, t) => appear(view(p), view(n), (q) => rejectView(n, q), t) },
  },
  {
    id: 'boxmuller', title: 'Box–Muller: dzwon z dwóch liczb',
    what: () => `Dwie liczby jednostajne, u₁ = ${fmtNum(BM_U1, 1)} i u₂ = ${fmtNum(BM_U2, 1)}, zamieniamy na punkt na płaszczyźnie: odległość od środka to promień, a kąt mówi, jaką część pełnego obrotu zrobiliśmy. Promień wynosi ${fmtFixed(BM.radius, 3)}, kąt to ${fmtFixed(BM.angle, 3)} (${fmtNum(BM.turn, 1)} obrotu). Rzuty punktu na dwie osie to dwie niezależne liczby z dzwonu o średniej 0 i odchyleniu 1. Nazwiemy je z₁ i z₂.\n\nz₁ = promień × cosinus kąta = ${fmtFixed(BM.radius, 3)} × ${fmtFixed(Math.cos(BM.angle), 3)} = ${fmtFixed(BM.z1, 3)}\n\nz₂ = promień × sinus kąta = ${fmtFixed(BM.radius, 3)} × ${fmtFixed(Math.sin(BM.angle), 3)} = ${fmtFixed(BM.z2, 3)}\n\nCosinus i sinus to rzuty punktu na kole o promieniu 1. Czasy klatki: ${fmtInt(FRAME_MEAN)} + ${fmtNum(FRAME_SD, 1)} × ${fmtFixed(BM.z1, 3)} = ${fmtFixed(BM.t1, 2)} ms oraz ${fmtInt(FRAME_MEAN)} + ${fmtNum(FRAME_SD, 1)} × ${fmtFixed(BM.z2, 3)} = ${fmtFixed(BM.t2, 2)} ms. To [[Box–Muller]] (Box–Muller transform). Chmura to ${fmtInt(N_CLOUD)} takich punktów z losowych par: okrągły rój z gęstym środkiem.`,
    why: 'Dystrybuanty [[rozkład normalny|dzwonu]] nie da się odwrócić prostym wzorem, więc Box–Muller obchodzi to przez punkt na płaszczyźnie. Z dwóch liczb jednostajnych wychodzą dwie normalne, a czas klatki to średnia + odchylenie × z. W ten sposób liczy liczby normalne także generator losowości tego kompendium.',
    formulas: () => bmFormulas(), apply: go(5),
    animate: { duration: 5, lead: 'Z dwóch liczb jednostajnych powstaje punkt na płaszczyźnie, a jego rzuty na osie to liczby normalne.', frame: (p, n, t) => appear(view(p), view(n), (q) => bmView(n, q), t) },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź: który sposób do czego',
    what: () => `Przerwa: −${fmtInt(MEAN_GAP)} × ln(1 − u), a nie ${fmtInt(MEAN_GAP)} × u, które daje rozkład jednostajny od 0 do ${fmtInt(MEAN_GAP)} s. Strefa: odcinki osi 0–1, a przy wielu kategoriach metoda aliasów. Czas klatki: Box–Muller, potem ${fmtInt(FRAME_MEAN)} + ${fmtNum(FRAME_SD, 1)} × z. Wartość z narysowanej krzywej: odrzucanie pod krzywą.`,
    why: 'Zamykamy pytanie i dostajemy mapę: który sposób, kiedy. Każdy zaczyna od liczby jednostajnej z generatora, a różni się tym, co z nią robi. Dwie pułapki pokażą, dlaczego 1 − u, a nie u, i dlaczego suma 12 liczb nie jest dzwonem.',
    apply: go(6),
  },
];

const lesson: Lesson<State> = {
  id: '4.16', title: 'Jak z liczby 0–1 zrobić przerwę między błędami?', part: 4, level: 'pogłębienie', requires: ['3.8'], defaultSeed: DEFAULT_SEED_X,
  question: `Symulator obciążenia ma odtwarzać ruch Stacji: przerwy między zgłoszeniami błędów ([[rozkład wykładniczy]], średnio ${fmtInt(MEAN_GAP)} s), wybór strefy startowej według udziałów (${fmtList(shares)}) i czasy klatki na mocnym sprzęcie ([[rozkład normalny|dzwon]]: średnio ${fmtInt(FRAME_MEAN)} ms, [[odchylenie standardowe]] ${fmtNum(FRAME_SD, 1)} ms). Generator daje tylko liczby od 0 do 1 o [[rozkład jednostajny|rozkładzie jednostajnym]]. W zgłoszonym błędzie kod \`przerwa = ${fmtInt(MEAN_GAP)} * u\` daje przerwy nigdy dłuższe niż ${fmtInt(MEAN_GAP)} s. Jak poprawnie zamienić liczbę od 0 do 1 na przerwę, strefę i czas klatki?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
