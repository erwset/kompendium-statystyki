import { fmtFixed, fmtInt, fmtSigned, krotnie } from '../../engine/format';
import type { Demo, LiveFormula, Trap } from '../../engine/types';
import {
  DIRECT_TRAP, EFFECT, F_RULE, RUNS, STAY, STAY_WEAK, STREAM_RUNS, WORLD0, analyze, drawPlayers, expected, oneRun, summarizeRuns, type Run, type RunSummary, type Stats, type World,
} from './model';
import { biasScene, fmtF, runsScene } from './scene';

const f1 = (x: number): string => fmtFixed(x, 1), f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);
const curOf = (a: Stats): { est: number; lo: number; hi: number } | null => (a.est === null ? null : { est: a.est, lo: a.lo as number, hi: a.hi as number });
const ivText = (a: Stats): string => (a.est === null ? 'brak: odsetki są równe' : `${f1(a.est)} min, od ${f1(a.lo as number)} do ${f1(a.hi as number)}`);

// ─── pułapka 1: słaby instrument ───
interface WeakState { w: World; a: Stats; runs: Run[]; sum: RunSummary | null }
const STAY_TRAP_VALUES = [STAY_WEAK * 100, 10, 25, 50, STAY * 100];
const demoWeak: Demo<WeakState> = {
  params: [{ id: 'stay', label: 'ilu pozostałych zostawia domyślne wysokie', kind: 'slider', default: STAY * 100, values: STAY_TRAP_VALUES, format: (v) => `${fmtInt(Math.round(v))}%` }],
  init: (env) => { const w: World = { ...WORLD0, stay: Number(env.params.stay) / 100 }; return { w, a: analyze(drawPlayers(env, w)), runs: [], sum: null }; },
  view: (s) => runsScene(curOf(s.a), s.runs, s.sum, s.w.effect, 'Kropki: ilorazy z kolejnych przebiegów. Pas: środkowa połowa z nich. Przerywana kreska: prawda, tylko w symulacji.'),
  readouts: (s) => {
    const out = [
      { label: 'wpływ parzystości na odsetek z wysokimi cieniami', text: `${f1(s.a.dShare * 100)} punktu procentowego`, value: s.a.dShare },
      { label: `F pierwszego etapu (reguła: powyżej ${fmtInt(F_RULE)})`, text: `${fmtF(s.a.f)}${s.a.f > F_RULE ? '' : ', instrument słaby'}`, value: s.a.f, strong: true },
      { label: 'iloraz z przedziałem (ten przebieg)', text: ivText(s.a), value: s.a.est ?? undefined },
    ];
    if (s.sum) out.push(
      { label: `środkowa połowa ilorazów z ${fmtInt(s.sum.done)} przebiegów`, text: `od ${f1(s.sum.q1)} do ${f1(s.sum.q3)} min`, value: s.sum.q3 - s.sum.q1, strong: true },
      { label: 'przedziały obejmujące zero', text: `${fmtInt(s.sum.cover0)} z ${fmtInt(s.sum.done)}`, value: s.sum.cover0, strong: false },
      { label: 'środkowe F z tych przebiegów', text: fmtF(s.sum.fMed), value: s.sum.fMed, strong: false });
    return out;
  },
  actions: [{
    id: 'przebiegi', label: `${fmtInt(RUNS)} przebiegów`,
    *run(start, env) {
      const rng = env.rng(STREAM_RUNS), runs: Run[] = [];
      for (let i = 0; i < RUNS; i++) {
        const r = oneRun(rng, start.w);
        if (r) runs.push(r);
        if ((i + 1) % 20 === 0 && i + 1 < RUNS) yield { ...start, runs: [...runs], sum: summarizeRuns(runs, start.w.effect) };
      }
      return { ...start, runs: [...runs], sum: summarizeRuns(runs, start.w.effect) };
    },
    progress: (s) => s.runs.length / RUNS,
  }],
};

// ─── pułapka 2: instrument działa na wynik obok cechy ───
interface BiasState { w: World; a: Stats }
const demoBias: Demo<BiasState> = {
  params: [{ id: 'direct', label: 'błąd zmienił też jasność [min]', help: 'Bezpośredni wpływ parzystości na długość sesji, obok cieni.', kind: 'slider', default: 0, min: -2, max: 2, step: 0.5, format: (v) => fmtSigned(v, 1) }],
  init: (env) => { const w: World = { ...WORLD0, direct: Number(env.params.direct) }; return { w, a: analyze(drawPlayers(env, w)) }; },
  view: (s) => biasScene(curOf(s.a), s.w.effect, 'Przerywana kreska: prawda, tylko w symulacji. Punkt z przedziałem: iloraz z danych.'),
  formulas: (s): LiveFormula[] => {
    const out: LiveFormula[] = [], e = expected(s.w);
    if (s.a.est !== null) out.push({
      result: { label: 'iloraz (min)', value: s.a.est, text: f1(s.a.est) },
      expr: [{ label: 'wpływ parzystości na czas sesji (min)', value: s.a.dTime, text: f2(s.a.dTime) }, '/', { label: 'wpływ parzystości na odsetek z wysokimi cieniami', value: s.a.dShare, text: f3(s.a.dShare) }],
    });
    if (e.ratio !== null) out.push({
      result: { label: 'iloraz oczekiwany (min)', value: e.ratio, text: f1(e.ratio) },
      expr: [{ label: 'prawda (min)', value: s.w.effect, text: f1(s.w.effect) }, '+', '(', { label: 'wpływ jasności (min)', value: s.w.direct, text: f1(s.w.direct) }, ')', '/',
        { label: 'wpływ parzystości na odsetek z wysokimi cieniami (oczekiwany)', value: e.dShare, text: f2(e.dShare) }],
      note: 'Bez losowania: tyle wychodziłoby średnio z wielu losowań.',
    });
    return out;
  },
  readouts: (s) => {
    const e = expected(s.w);
    return [
      { label: 'iloraz z przedziałem', text: ivText(s.a), value: s.a.est ?? undefined, strong: true },
      { label: 'prawda (tylko w symulacji)', text: `${f1(s.w.effect)} min`, value: s.w.effect },
      { label: 'iloraz oczekiwany: prawda + wpływ jasności / wpływ parzystości na odsetek', text: e.ratio === null ? 'brak' : `${f1(e.ratio)} min`, value: e.ratio ?? undefined },
    ];
  },
};

const weakShare = expected({ ...WORLD0, stay: STAY_WEAK }).dShare, strongShare = expected(WORLD0).dShare;

export const traps: Trap[] = [
  {
    id: 'slaby-instrument', title: 'Słaby instrument',
    claim: '„Parzystość przesunęła cienie tylko u małej części graczy, ale wzór działa dla każdej liczby, więc po prostu podzielę.”',
    body: `Wzór „wpływ na wynik / wpływ na cechę” da się policzyć dla każdej liczby w mianowniku, ale gdy mianownik jest mały, dzielenie wzmacnia szum licznika. Przy domyślnym ustawieniu parzystość przesuwa odsetek z wysokimi cieniami średnio o ${fmtFixed(strongShare * 100, 1)} punktu procentowego. Gdyby domyślne ustawienie przestawiało cienie tylko ${fmtInt(STAY_WEAK * 100)}% pozostałych graczy, byłoby to średnio ${fmtFixed(weakShare * 100, 1)} punktu procentowego (w pojedynczym losowaniu trochę więcej albo mniej): losowa różnica czasu sesji dzieli się wtedy przez liczbę ${krotnie(strongShare / weakShare, 0)} mniejszą. Ilorazy z kolejnych przebiegów rozrzucają się szeroko, przedział prawie zawsze obejmuje zero, a pojedynczy wynik nic nie mówi. Miara to F pierwszego etapu: poniżej ${fmtInt(F_RULE)} instrument uznaje się za słaby i wyniku nie wolno brać poważnie.`,
    watch: `Ustaw suwak na ${fmtInt(STAY_WEAK * 100)}% i kliknij „${fmtInt(RUNS)} przebiegów”. Porównaj rozstęp środkowej połowy ilorazów i liczbę przedziałów obejmujących zero z przebiegiem przy domyślnym ustawieniu.`,
    demo: demoWeak,
    fix: { lessonId: '7.3', text: 'Dwa rodzaje błędów i moc' },
  },
  {
    id: 'losowy-nie-znaczy-dobry', title: 'Losowy instrument, ale z drugą drogą',
    claim: '„Parzystość identyfikatora jest losowa, więc to dobry instrument.”',
    body: 'Losowość spełnia tylko warunek (c): instrument nie wiąże się z ukrytą cechą. Warunek (b) to osobna sprawa: instrument ma działać na wynik wyłącznie przez cechę. Jeśli ten sam błąd zmienił jeszcze coś, na przykład jasność, która też zmienia długość sesji, to część różnicy czasu pochodzi od jasności, a iloraz przypisze ją cieniom. Przesunięcie to wpływ jasności podzielony przez wpływ parzystości na odsetek z wysokimi cieniami. Same dane tego nie pokażą, trzeba wiedzieć, co dokładnie zmienił błąd (diagramy przyczynowe: lekcja 11.5).',
    watch: `Ustaw suwak „błąd zmienił też jasność” na ${fmtSigned(DIRECT_TRAP, 1)} min. Prawda się nie zmienia (${f1(EFFECT)} min), a iloraz odchodzi od niej o wpływ jasności podzielony przez wpływ na odsetek.`,
    demo: demoBias,
    fix: { lessonId: '11.14', text: 'Sprawdziany wiarygodności' },
  },
];
