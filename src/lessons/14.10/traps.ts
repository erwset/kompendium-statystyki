/**
 * Pułapki 14.10: (1) losowanie graczy wyrównuje grupy, ale nie rozdziela ich światów; (2) przedział po graczach przy losowaniu meczów.
 * Pokazy płaskie: słupki z wąsami przedziału, histogram z powtórzeń.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Trap } from '../../engine/types';
import { DIRECT, MATCHES, NO_REPS, REPS, STREAM_REPS, TEAM, addReps, summarize, totalEffect, worldOf, type Reps } from './model';
import { barChartScene, histScene, interval, pts, tr } from './scene';

const ROWS = MATCHES * 2 * TEAM;

// ───────────── pułapka 1: suwak przelewu przy losowaniu graczy ─────────────
const spillOf = (env: Env): number => Number(env.params.spill);
const demo1: Demo<Record<string, never>> = {
  params: [{ id: 'spill', label: 'Efekt przelewający się', help: 'O ile zmienia się wynik gracza, gdy wszyscy jego rywale mają karabin.', kind: 'slider', default: 0, min: -3, max: 0, step: 0.5, format: (v) => fmtNum(v, 1) }],
  init: () => ({}),
  view: (_s, env) => {
    const sh = summarize(worldOf(env, { spill: spillOf(env) })).shown, total = totalEffect(DIRECT, spillOf(env));
    return barChartScene([
      { key: 'test', label: 'test po graczach', value: sh.diff, color: 'blue', text: pts(sh.diff), lo: sh.naive[0], hi: sh.naive[1] },
      { key: 'prawda', label: 'wdrożenie wszystkim', value: total, color: 'accent', text: tr(total) },
    ], [], [-2, 4], 'Niebieski słupek: różnica z testu po graczach z przedziałem. Słupek accent: prawda po wdrożeniu karabinu wszystkim.');
  },
  readouts: (_s, env) => {
    const sh = summarize(worldOf(env, { spill: spillOf(env) })).shown, total = totalEffect(DIRECT, spillOf(env));
    return [
      { label: 'różnica w teście po graczach', text: `${pts(sh.diff)} pkt`, value: sh.diff, strong: true },
      { label: 'przedział naiwny', text: interval(sh.naive) },
      { label: 'prawda po wdrożeniu wszystkim', text: `${tr(total)} pkt`, value: total, strong: true },
      { label: 'prawda: efekt bezpośredni', text: `${tr(DIRECT)} pkt`, value: DIRECT },
    ];
  },
  intro: 'Test losuje graczy. Przesuwaj efekt przelewający się i patrz, co robi różnica z testu, a co prawda po wdrożeniu.',
};

// ───────────── pułapka 2: przedział po graczach przy losowaniu meczów ─────────────
interface S2 { reps: Reps | null }
const demo2: Demo<S2> = {
  params: [],
  init: () => ({ reps: null }),
  view: (s, env) => {
    const w = worldOf(env, { unit: 'match' }), sh = summarize(w).shown, total = totalEffect(DIRECT, w.cfg.spill);
    const truths = [{ key: 'calk', label: `prawda całkowita ${tr(total)}`, value: total }];
    if (s.reps) return histScene(s.reps.diffs, truths, `Różnice z ${fmtInt(s.reps.diffs.length)} testów z losowaniem meczów; linia to prawda całkowita.`);
    return barChartScene([
      { key: 'naiwny', label: 'przedział naiwny', value: sh.diff, color: 'blue', text: pts(sh.diff), lo: sh.naive[0], hi: sh.naive[1] },
      { key: 'grupowy', label: 'przedział grupowy', value: sh.diff, color: 'orange', text: pts(sh.diff), lo: sh.clustered[0], hi: sh.clustered[1] },
    ], truths, [-2, 3], 'Ten sam test z losowaniem meczów: wąsy to przedział liczony po graczach (naiwny) i po meczach (grupowy).');
  },
  readouts: (s, env) => {
    const sh = summarize(worldOf(env, { unit: 'match' })).shown, out = [
      { label: 'błąd naiwny (po graczach)', text: `${fmtNum(sh.naiveSe, 2)} pkt`, value: sh.naiveSe },
      { label: 'błąd grupowy (po meczach)', text: `${fmtNum(sh.clusterSe, 2)} pkt`, value: sh.clusterSe },
    ];
    const r = s.reps;
    if (r && r.diffs.length > 0) {
      const n = r.diffs.length;
      out.push({ label: 'przedział naiwny obejmuje prawdę', text: fmtPct(r.coverNaive / n), value: r.coverNaive / n }, { label: 'przedział grupowy obejmuje prawdę', text: fmtPct(r.coverCluster / n), value: r.coverCluster / n });
    }
    return out;
  },
  actions: [{
    id: 'powtorz', label: `Powtórz ${REPS} razy`, progress: (s) => (s.reps ? s.reps.diffs.length / REPS : 0),
    *run(s, env) {
      const w = worldOf(env, { unit: 'match' }), rng = env.rng(STREAM_REPS), batch = 20;
      let reps = NO_REPS;
      for (let k = 0; k < REPS / batch; k++) { reps = addReps(reps, w.cfg, w.skill10, rng, batch); yield { ...s, reps }; }
      return { ...s, reps };
    },
  }],
  intro: `Losujemy mecze, a przedział liczymy dwoma sposobami. „Powtórz ${REPS} razy” sprawdza, jak często każdy z nich obejmuje prawdę całkowitą.`,
};

export const traps: Trap[] = [
  { id: 'losowalismy-graczy', title: 'Losowaliśmy graczy, więc porównanie jest uczciwe',
    claim: '„Losowaliśmy graczy, więc porównanie jest uczciwe.”',
    body: 'Losowanie wyrównuje obie grupy, ale nie rozdziela ich światów: gracze z karabinem i bez niego grają w tych samych meczach. Grupa „bez karabinu” też odczuwa karabiny rywali, więc nie jest [[świat bez zmiany|światem bez zmiany]]. Test po graczach mierzy głównie [[efekt bezpośredni przy interferencji|efekt bezpośredni]], a nie to, co da wdrożenie wszystkim. Gdy przelew jest ujemny, test zawyża zysk; gdy dodatni, zaniża.',
    watch: `Ustaw „Efekt przelewający się” na 0, a potem przesuń go do −3. Różnica z testu prawie się nie rusza, a prawda po wdrożeniu wszystkim spada z ${tr(DIRECT)} do ${tr(totalEffect(DIRECT, -3))}.`,
    demo: demo1, fix: { lessonId: '11.15', text: 'Grupa wstrzymana i przełączanie' } },
  { id: 'przedzial-po-graczach', title: 'Losujemy mecze, ale przedział liczymy po graczach',
    claim: `„Losujemy mecze, ale przedział liczymy po graczach: przecież mamy ${fmtInt(ROWS)} wyników.”`,
    body: `Gracze jednego meczu dzielą poziom meczu i los, więc informacja jest na poziomie meczów (${fmtInt(MATCHES)}), a nie graczy (${fmtInt(ROWS)}). Błąd naiwny traktuje wszystkie wyniki jak niezależne, więc jest za mały, a przedział naiwny obejmuje prawdę rzadziej, niż obiecuje. [[błąd standardowy grupowy|Błąd grupowy]] liczy sumy po meczach i trzyma się obiecanych 95%. To ta sama wada co [[pseudoreplikacja]].`,
    watch: `Naciśnij „Powtórz ${REPS} razy”. Przedział naiwny obejmuje prawdę całkowitą wyraźnie rzadziej niż w 95% powtórzeń, a przedział grupowy mniej więcej w 95%.`,
    demo: demo2, fix: { lessonId: '12.1', text: 'Pseudoreplikacja' } },
];
