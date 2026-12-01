/**
 * Lekcja 5.14 — Trajektoria z próbek: ile drogi gubi rzadki zapis pozycji, skąd przejścia przez ściany
 * i zgubione wizyty, czego nie odzyska interpolacja.
 */
import { ease, lerp3, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import type { Vec3 } from '../../world';
import {
  ANCHOR, ANCHOR_SESSIONS, CIRCLE_R, DEFAULT_SEED_X, DENSE, DIGITS_M, DIGITS_RATIO, DT, DURATION, INTERVALS, SPARSE, TUNNEL_INT, WALK,
  chordRatio, circleAngle, denseLength, lossVerdict, reconstruct, showcaseSeed, stepNo, trajectory, trajectoryFor, trueLength, trueTunnel, truthDrawn, type Recon,
} from './model';
import { CAM_MAIN, circleScene, stationScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number; // 0 = pytanie, k = po kroku k
  interval: number;
  smooth: boolean;
  /** wyniki losowania sesji: prawdziwa droga, droga z zapisu co 1 s i co 4 s (m) */
  lengths: readonly [number, number, number];
}

// ───────────────────────────── liczby pokazane ─────────────────────────────

const r1 = (x: number): number => Math.round(x * 10) / 10;
/** iloraz liczony z POKAZANYCH długości (z jednym miejscem) — wtedy zapis „a / b = c" się zgadza */
export const shownRatio = (a: number, b: number): number => r1(a) / r1(b);
export const m = (x: number): string => `${fmtFixed(x, DIGITS_M)} m`;
const rt = (x: number): string => fmtFixed(x, DIGITS_RATIO);
const s = (h: number): string => `${fmtNum(h)} s`;
const przejsc = (n: number): string => `${fmtInt(n)} ${plural(n, 'przejście', 'przejścia', 'przejść')}`;
const wizyt = (n: number): string => `${fmtInt(n)} ${plural(n, 'wizyta', 'wizyty', 'wizyt')}`;
const lossPct = (a: number, b: number): number => 1 - shownRatio(a, b); // ułamek straty z pokazanych liczb

export const ODSTEP = 'odstep', GLADKA = 'gladka';
const params: ParamDef[] = [
  { id: ODSTEP, label: 'Odstęp zapisu', kind: 'slider', default: TUNNEL_INT, values: [...INTERVALS], help: 'Co ile sekund zapisujemy pozycję.', format: (v) => s(v) },
  { id: GLADKA, label: 'Gładka krzywa przez próbki', kind: 'toggle', default: true, help: 'Wyłączone: odcinki proste między próbkami.' },
];
const intervalOf = (env: Env): number => {
  const v = Number(env.params[ODSTEP] ?? TUNNEL_INT);
  return (INTERVALS as readonly number[]).includes(v) ? v : TUNNEL_INT;
};

const rec = (env: Env, h: number, smooth = false): Recon => reconstruct(trajectory(env), h, smooth);
/** Sesja pokazowa kroku 6: inna sesja tego dnia, w której rzadki zapis gubi wizytę w Tunelu. */
const showTraj = (env: Env) => trajectoryFor(showcaseSeed(env.seed));

// ───────────────────────────── obraz ─────────────────────────────

const setup = (env: Env): State => ({ phase: 0, interval: DENSE, smooth: false, lengths: [trueLength(trajectory(env)), rec(env, DENSE).length, rec(env, SPARSE).length] });

function sessionView(st: State, env: Env): SceneSpec {
  const traj = trajectory(env), truth = truthDrawn(traj);
  const r = rec(env, st.interval, st.smooth);
  const samples = { samples: r.samples.positions, sampleTimes: r.samples.times, line: r.line.positions };
  switch (st.phase) {
    case 0:
      return stationScene({}, `Stacja z góry pod kątem: strefy, ściany i przerwy na drzwi. Gracz chodzi tu przez ${fmtInt(DURATION / 60)} minut.`);
    case 1:
      return stationScene({ truth }, `Cienka linia: prawdziwa droga gracza (zapis co ${s(DT)}).`);
    case 2:
      return stationScene({ truth, ...samples }, `Pomarańczowe kulki: zapis co ${s(st.interval)}. Pomarańczowe odcinki: droga, którą widzi analityk.`);
    case 3:
      return circleScene();
    case 4:
      return stationScene({ truth, ...samples }, `Zapis co ${s(st.interval)}: zostaje co czwarta kulka.`);
    case 5:
      return stationScene({ truth, ...samples, crossings: r.crossings }, 'Lampki: odcinki przez ścianę albo poza Stację.');
    case 6: {
      const show = showTraj(env), rs = reconstruct(show, st.interval);
      return stationScene({ truth: truthDrawn(show), samples: rs.samples.positions, sampleTimes: rs.samples.times, line: rs.line.positions, crossings: rs.crossings, visits: { truth: show.truth.visits, seen: rs.seenVisits, label: `co ${s(st.interval)}` } },
        `Inna sesja tego dnia. Pasek pod Stacją: wizyty w strefach w czasie sesji (prawda i zapis co ${s(st.interval)}).`);
    }
    case 8:
      return stationScene({ truth, ...samples, crossings: r.crossings, visits: { truth: traj.truth.visits, seen: r.seenVisits, label: `co ${s(st.interval)}` } },
        `Pasek pod Stacją: wizyty w strefach w czasie sesji (prawda i zapis co ${s(st.interval)}).`);
    default:
      return stationScene({ truth, ...samples, crossings: r.crossings },
        st.smooth ? `Gładka krzywa przez próbki co ${s(st.interval)}. Lampki: miejsca, gdzie krzywa przechodzi przez ścianę.` : `Odcinki proste między próbkami co ${s(st.interval)}.`);
  }
}
const view = (st: State, env: Env): SceneSpec => sessionView(st, env);

/** Klatka przerzedzania: kulki spoza co czwartej gasną, a linia z zapisu co 1 s przechodzi w odcinki co 4 s. */
function thinFrame(_prev: State, next: State, t: number, env: Env): SceneSpec {
  const fade = phase(t, 0, 0.2);
  if (fade < 1) {
    const c = circleScene();
    const o = 1 - fade;
    return { ...c, actors: c.actors.map((a) => {
      if (a.kind === 'lines') return { ...a, series: a.series.map((x) => ({ ...x, opacity: o })) };
      if (a.kind === 'blocks') return { ...a, items: a.items.map((x) => ({ ...x, opacity: o })) };
      if (a.kind === 'labels') return { ...a, items: a.items.map((x) => ({ ...x, opacity: o })) };
      return a;
    }) };
  }
  const p = ease(phase(t, 0.3, 1));
  const traj = trajectory(env), d = rec(env, DENSE), sp = rec(env, next.interval);
  const k = Math.round(next.interval / DENSE), P = d.samples.positions, Q = sp.samples.positions;
  const line: Vec3[] = P.map((pt, i) => {
    const j = Math.floor(i / k), u = (i % k) / k;
    const target = j + 1 < Q.length ? lerp3(Q[j], Q[j + 1], u) : Q[Math.min(j, Q.length - 1)];
    return lerp3(pt, target, p);
  });
  return stationScene({ truth: truthDrawn(traj), samples: P, sampleTimes: d.samples.times, sampleOpacity: (i) => (i % k === 0 ? 1 : 1 - p), line },
    'Przerzedzamy zapis: zostaje co czwarta kulka.', CAM_MAIN);
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });

function ratioFormula(label: string, a: number, aLabel: string, b: number, bLabel: string, tagA = 'zapis', tagB = 'prawda'): LiveFormula {
  const v = shownRatio(a, b);
  return { result: term(label, v, rt(v), tagA), expr: [term(aLabel, r1(a), fmtFixed(a, DIGITS_M), tagA), '/', term(bLabel, r1(b), fmtFixed(b, DIGITS_M), tagB)] };
}
function speedFormula(label: string, len: number, tag: string): LiveFormula {
  const v = r1(len) / DURATION;
  return { result: term(label, v, `${fmtFixed(v, 2)} m/s`, tag), expr: [term('długość drogi', r1(len), m(len), tag), '/', term('czas sesji', DURATION, s(DURATION))] };
}

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_LOSS = 'p-strata-4s';
const SAMPLE_LOSS = (() => {
  const env = makeEnv(DEFAULT_SEED_X, {});
  return Math.round(lossPct(rec(env, SPARSE).length, rec(env, DENSE).length) * 100);
})();
export function lossComment(guess: number, truePct: number, verdict: string): string {
  if (guess >= 60) return 'Cztery razy mniej próbek nie znaczy cztery razy krótszej drogi: odcinki między próbkami są po prostu dłuższe i wciąż łączą kolejne położenia.';
  if (guess <= 5) return `Ścinanie zakrętów rośnie z odstępem: przy ${s(SPARSE)} między próbkami mieści się cały zakręt albo cały manewr przy drzwiach.`;
  if (verdict === 'trafione') return Math.abs(guess - truePct) <= 5 ? 'Dobre wyczucie skali.' : `Dobre wyczucie skali. Średnio strata wynosi ${fmtPct(1 - ANCHOR.sparseOverDense)}, a w ${fmtPct(0.9)} sesji od ${fmtPct(1 - ANCHOR.sparseOverDense90[1])} do ${fmtPct(1 - ANCHOR.sparseOverDense90[0])}; ta sesja straciła ${fmtInt(truePct)}%.`;
  return guess < truePct ? `Za mało: przy ${s(SPARSE)} gubimy nie tylko ostre zakręty, ale też łagodne łuki i manewry przy drzwiach.` : 'Za dużo: długie proste przejścia przez strefy zostają w zapisie prawie bez strat.';
}
const predictLoss: PredictTask = {
  kind: 'predykcja', id: PREDICT_LOSS, title: `o ile krótsza droga przy zapisie co ${s(SPARSE)}`,
  prompt: `Zapis co ${s(DENSE)} dał długość drogi podaną w pytaniu lekcji i w kroku ${stepNo('co1')}. **O ile procent krótsza będzie droga z zapisu co ${s(SPARSE)} niż z zapisu co ${s(DENSE)}?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 80, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    `Pomyśl, co dzieje się z jednym zakrętem, gdy między próbkami mija ${s(SPARSE)} zamiast ${s(DENSE)}.`,
    `Na okręgu wokół filaru zapis co ${s(SPARSE)} zachował ${rt(chordRatio(SPARSE))} drogi, a zapis co ${s(DENSE)} ${rt(chordRatio(DENSE))}. W Stacji są też ostre zakręty przy drzwiach, więc strata będzie większa niż na okręgu.`,
    `Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach droga z zapisu co ${s(SPARSE)} = ${fmtNum(ANCHOR.sparseOverDense, 2)} × droga z zapisu co ${s(DENSE)}, czyli o (1 − ${fmtNum(ANCHOR.sparseOverDense, 2)}) × 100 = ${fmtNum((1 - ANCHOR.sparseOverDense) * 100, 0)}% krócej; w ${fmtPct(0.9)} sesji od ${fmtPct(1 - ANCHOR.sparseOverDense90[1])} do ${fmtPct(1 - ANCHOR.sparseOverDense90[0])}.`,
  ],
  explanation: `Strata zależy od tego, ile zakrętów i manewrów mieści się między dwiema próbkami. Przy ${s(SPARSE)} mieści się ich dużo więcej niż przy ${s(DENSE)}.`,
  reveal: (answer, _state, env) => {
    const truePct = Math.round(lossPct(rec(env, SPARSE).length, rec(env, DENSE).length) * 100);
    const g = Number(answer), verdict = lossVerdict(g, truePct);
    return { truthText: `${fmtInt(truePct)}% w tej sesji`, verdict, comment: lossComment(g, truePct, verdict) };
  },
  samples: { correct: SAMPLE_LOSS, wrong: 75 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'prawda', title: 'Prawdziwa droga',
    what: (_s, env) => {
      const traj = trajectory(env), L = trueLength(traj), D = denseLength(traj);
      return `Generator zna dokładny plan ruchu gracza i zapisuje pozycję głowy ${fmtInt(Math.round(1 / DT))} razy na sekundę: ${fmtInt(traj.times.length)} zapisów w ${s(DURATION)}. Cienka linia to ta droga (rysujemy co kilka punktów, liczymy ze wszystkich). Dokładna długość z planu: ${m(L)}. Suma odległości między kolejnymi zapisami co ${s(DT)}: ${m(D)}, czyli ${fmtFixed(D, DIGITS_M)} / ${fmtFixed(L, DIGITS_M)} = ${rt(shownRatio(D, L))} prawdziwej drogi.`;
    },
    why: `To prawda, którą zna tylko generator; w prawdziwej telemetrii jej nie ma. Nawet zapis ${fmtInt(Math.round(1 / DT))} razy na sekundę gubi drobny ułamek drogi, ale tak mały, że w dalszych krokach traktujemy go jak wzorzec.`,
    formulas: (_s, env) => {
      const traj = trajectory(env);
      return [speedFormula('prawdziwa średnia prędkość', trueLength(traj), 'prawda'), ratioFormula('część drogi w gęstym zapisie', denseLength(traj), `droga z zapisów co ${s(DT)}`, trueLength(traj), 'prawdziwa droga', 'prawda')];
    },
    apply: (st) => ({ ...st, phase: 1, interval: DENSE }),
  },
  {
    id: 'co1', title: `Zapis co ${s(DENSE)}`,
    what: (_s, env) => {
      const r = rec(env, DENSE), L = trueLength(trajectory(env));
      return `Dzisiejszy zapis: pozycja co ${s(DENSE)}, ${fmtInt(r.samples.times.length)} pomarańczowych kulek. Odcinki między nimi to droga, którą widzi analityk. Długość z próbek: ${m(r.length)}, czyli ${fmtFixed(r.length, DIGITS_M)} / ${fmtFixed(L, DIGITS_M)} = ${rt(shownRatio(r.length, L))} prawdziwej drogi w tej sesji. Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach generatora: ${rt(ANCHOR.ratio[DENSE])}.`;
    },
    why: `Już zapis co sekundę gubi średnio ${fmtPct(1 - ANCHOR.ratio[DENSE])} drogi. Wynik z próbek jest zawsze niższy od prawdy, nigdy wyższy. Krok ${stepNo('dlaczego')} pokazuje dlaczego.`,
    formulas: (_s, env) => [ratioFormula('zmierzona / prawdziwa droga', rec(env, DENSE).length, `droga z zapisu co ${s(DENSE)}`, trueLength(trajectory(env)), 'prawdziwa droga')],
    apply: (st) => ({ ...st, phase: 2, interval: DENSE }),
  },
  {
    id: 'dlaczego', title: 'Dlaczego krócej',
    what: () => {
      const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;
      const one = (h: number): string => {
        const half = r4(circleAngle(h) / 2), sn = r4(Math.sin(half));
        return `Zapis co ${s(h)}: gracz przechodzi między próbkami łuk ${fmtNum(WALK, 1)} × ${fmtNum(h)} = ${fmtNum(WALK * h, 1)} m; połowa kąta = ${fmtNum(WALK, 1)} × ${fmtNum(h)} / ${fmtNum(CIRCLE_R)} / 2 = ${fmtFixed(half, 4)} rad; sin(${fmtFixed(half, 4)}) = ${fmtFixed(sn, 4)}; cięciwa / łuk = ${fmtFixed(sn, 4)} / ${fmtFixed(half, 4)} = ${rt(sn / half)}.`;
      };
      return `Wstawka: gracz okrąża filar po okręgu o promieniu ${fmtNum(CIRCLE_R)} m z prędkością ${fmtNum(WALK, 1)} m/s. Między dwiema próbkami przechodzi łuk, a zapis widzi tylko prosty odcinek, czyli cięciwę. Kąt mierzymy w radianach: kąt = łuk / promień, pełny obrót to ${fmtNum(2 * Math.PI, 2)} rad. Wzór: cięciwa / łuk = sin(połowa kąta) / połowa kąta, gdzie sin to sinus z kalkulatora w trybie radianów. Dla małego kąta sinus jest prawie równy samemu kątowi, więc iloraz jest bliski 1.\n\n${one(DENSE)}\n\n${one(SPARSE)}\n\nTo [[ścinanie zakrętów]] (corner cutting).`;
    },
    why: 'Prosty odcinek to najkrótsza droga między dwoma punktami, więc droga z próbek nigdy nie wychodzi za długa: błąd ma jeden kierunek, zaniżenie. Im dłuższy łuk między próbkami (rzadszy zapis albo szybszy ruch), tym większa strata.',
    formulas: () => [DENSE, SPARSE].map((h): LiveFormula => {
      const a = circleAngle(h);
      return { result: term(`kąt przy zapisie co ${s(h)}`, a, `${fmtFixed(a, 3)} rad`), expr: [term('prędkość', WALK, `${fmtNum(WALK, 1)} m/s`), '×', term('odstęp', h, s(h)), '/', term('promień', CIRCLE_R, `${fmtNum(CIRCLE_R)} m`)] };
    }),
    apply: (st) => ({ ...st, phase: 3, interval: DENSE }),
  },
  {
    id: 'co4', title: `Zapis co ${s(SPARSE)}`, predict: predictLoss,
    what: (_s, env) => {
      const a = rec(env, SPARSE), b = rec(env, DENSE);
      return `Zostawiamy co czwartą kulkę: ${fmtInt(a.samples.times.length)} próbek. Długość z próbek: ${m(a.length)}. ${fmtFixed(a.length, DIGITS_M)} / ${fmtFixed(b.length, DIGITS_M)} = ${rt(shownRatio(a.length, b.length))}, czyli w tej sesji o ${fmtPct(lossPct(a.length, b.length))} krócej niż z zapisu co ${s(DENSE)}. Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach: × ${fmtNum(ANCHOR.sparseOverDense, 2)}, czyli o ${fmtPct(1 - ANCHOR.sparseOverDense)} krócej; środkowe ${fmtPct(0.9)} sesji leży od ${fmtNum(ANCHOR.sparseOverDense90[0], 2)} do ${fmtNum(ANCHOR.sparseOverDense90[1], 2)}.`;
    },
    why: () => {
      const l1 = 1 - ANCHOR.ratio[DENSE], l4 = 1 - ANCHOR.ratio[SPARSE];
      return `Cztery razy mniej próbek nie daje czterech razy krótszej drogi, ale strata rośnie razem z odstępem: średnio ${fmtPct(l1)} prawdziwej drogi przy ${s(DENSE)} i ${fmtPct(l4)} przy ${s(SPARSE)}, około ${krotnie(Math.round(l4 / l1))} więcej. Zakręty i manewry przy drzwiach trwają kilka sekund: przy odstępie ${s(DENSE)} większość z nich zostaje w zapisie, przy ${s(SPARSE)} mieszczą się między dwiema próbkami.`;
    },
    formulas: (_s, env) => [ratioFormula(`droga co ${s(SPARSE)} / droga co ${s(DENSE)}`, rec(env, SPARSE).length, `droga z zapisu co ${s(SPARSE)}`, rec(env, DENSE).length, `droga z zapisu co ${s(DENSE)}`, 'zapis', 'zapis')],
    apply: (st) => ({ ...st, phase: 4, interval: SPARSE }),
    animate: { duration: 2.5, lead: 'Przerzedzamy zapis: zostaje co czwarta kulka.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : thinFrame(prev, next, t, env)) },
  },
  {
    id: 'sciany', title: 'Przejścia przez ściany',
    what: (_s, env) => {
      const n = rec(env, SPARSE).crossings.length;
      const here = n === 0 ? 'W tej sesji nie ma żadnego takiego odcinka.' : `W tej sesji: ${przejsc(n)}.`;
      return `Lampki pokazują odcinki, które przechodzą przez ścianę zamiast przez drzwi albo wychodzą poza Stację. ${here} Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach: ${fmtNum(ANCHOR.walls[SPARSE], 2)} na sesję przy zapisie co ${s(SPARSE)}, ${fmtNum(ANCHOR.walls[DENSE], 2)} przy zapisie co ${s(DENSE)}. Łączenie próbek odcinkami prostymi to [[interpolacja liniowa]] (linear interpolation).`;
    },
    why: 'Gracz nie przeszedł przez ścianę: skręcił w drzwiach między dwiema próbkami, a odcinek prosty skrócił mu drogę przez róg. Mapa przejść między strefami i mapy ciepła rysowane wzdłuż odcinków pokażą ruch, którego nie było.',
    formulas: () => {
      const a = ANCHOR.walls[SPARSE], b = ANCHOR.walls[DENSE], v = Math.round((a / b) * 10) / 10;
      return [{ result: term(`ile razy więcej przejść przy zapisie co ${s(SPARSE)}`, v, fmtNum(v, 1), 'sciana'),
        expr: [term(`średnio przejść na sesję przy ${s(SPARSE)}`, a, fmtNum(a, 2), 'sciana'), '/', term(`średnio przejść na sesję przy ${s(DENSE)}`, b, fmtNum(b, 2), 'sciana')],
        note: `Zapis ${fmtInt(SPARSE / DENSE)} razy rzadszy, a przejść przez ściany wielokrotnie więcej: odcinki są dłuższe i częściej przecinają rogi.` }];
    },
    apply: (st) => ({ ...st, phase: 5, interval: SPARSE }),
  },
  {
    id: 'wizyty', title: 'Zgubione krótkie wizyty', controls: [ODSTEP],
    what: (st, env) => {
      const show = showTraj(env), r = reconstruct(show, st.interval), truth = trueTunnel(show), seen = r.visits.tunel;
      const tun = truth === 0 ? 'gracz nie wszedł do Tunelu ani razu' : seen === truth ? (truth === 1 ? 'widać jedyną wizytę' : `widać wszystkie ${wizyt(truth)}`) : `widać ${fmtInt(seen)} z ${wizyt(truth)}`;
      const jumps = r.jumps === 0 ? 'W tym zapisie nie ma przeskoku między strefami bez wspólnych drzwi.' : `W tym zapisie ${r.jumps === 1 ? 'raz' : `${fmtInt(r.jumps)} razy`} widać przeskok między strefami bez wspólnych drzwi, np. Hol → Arena z pominięciem Tunelu.`;
      return `Pasek pod Stacją pokazuje wizyty w strefach w innej sesji tego dnia, w której rzadki zapis gubi wizyty: wiersz niebieski to prawda, pomarańczowy to zapis co ${s(st.interval)} (suwak „Odstęp zapisu”). Tunel w tej sesji: ${tun}. ${jumps} Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach: prawdziwie ${fmtNum(ANCHOR.tunnelTrue, 2)} wizyty w Tunelu na sesję, przy zapisie co ${s(SPARSE)} widać ${fmtNum(ANCHOR.tunnelAt4, 2)}, a przy zapisie co ${s(TUNNEL_INT)} tylko ${fmtNum(ANCHOR.tunnelAt8, 2)}: ginie ${fmtPct(1 - ANCHOR.tunnelAt8 / ANCHOR.tunnelTrue)} wizyt. Wizyta w Tunelu trwa średnio ${s(ANCHOR.tunnelMeanS)}.`;
    },
    why: 'Wizyta krótsza od odstępu zapisu może w całości wpaść między dwie próbki. Liczniki wizyt i lejki ze stref zależą więc od odstępu zapisu. Czas spędzony w strefach to osobny temat (lekcja 5.15).',
    formulas: (st, env) => {
      const show = showTraj(env), truth = trueTunnel(show), seen = reconstruct(show, st.interval).visits.tunel;
      return [{ result: term('zgubione wizyty w Tunelu', truth - seen, fmtInt(truth - seen), 'tunel'), expr: [term('prawdziwe wizyty', truth, fmtInt(truth), 'tunel'), '−', term(`widoczne przy zapisie co ${s(st.interval)}`, seen, fmtInt(seen), 'tunel')] }];
    },
    apply: (st, env) => ({ ...st, phase: 6, interval: intervalOf(env) }),
  },
  {
    id: 'interpolacja', title: 'Interpolacja i jej granice', controls: [GLADKA],
    what: (st, env) => {
      const L = trueLength(trajectory(env)), lin = rec(env, SPARSE), sm = rec(env, SPARSE, true);
      const cur = st.smooth ? sm : lin;
      const shown = st.smooth ? 'Przełącznik „Gładka krzywa przez próbki” jest włączony: przez próbki biegnie krzywa Catmulla–Roma (Catmull–Rom spline), gładka linia przechodząca przez każdą próbkę.' : 'Przełącznik „Gładka krzywa przez próbki” jest wyłączony: na scenie odcinki proste.';
      return `${shown} Z tych samych próbek co ${s(SPARSE)}: odcinki dają ${fmtFixed(lin.length, DIGITS_M)} / ${fmtFixed(L, DIGITS_M)} = ${rt(shownRatio(lin.length, L))} prawdziwej drogi, krzywa ${fmtFixed(sm.length, DIGITS_M)} / ${fmtFixed(L, DIGITS_M)} = ${rt(shownRatio(sm.length, L))}. Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach: krzywa ${rt(ANCHOR.smoothAt4)}, odcinki ${rt(ANCHOR.ratio[SPARSE])}. Lampki na scenie: ${przejsc(cur.crossings.length)} przez ścianę albo poza Stację (odcinki: ${fmtInt(lin.crossings.length)}, krzywa: ${fmtInt(sm.crossings.length)}).`;
    },
    why: () => {
      const back = (ANCHOR.smoothAt4 - ANCHOR.ratio[SPARSE]) * 100, lost = (1 - ANCHOR.ratio[SPARSE]) * 100;
      return `Między próbkami nie ma informacji: krzywa zgaduje kształt drogi, nie odtwarza go. Odzyskuje średnio ${fmtNum(back, 0)} z ${fmtNum(lost, 0)} straconych punktów procentowych, a w ciasnych miejscach wychodzi za ścianę. Średnia prędkość = długość drogi / czas, więc z rzadkich próbek jest zaniżona dokładnie tak samo jak droga.`;
    },
    formulas: (st, env) => [speedFormula('prawdziwa średnia prędkość', trueLength(trajectory(env)), 'prawda'), speedFormula(`średnia prędkość z zapisu co ${s(SPARSE)}`, rec(env, SPARSE, st.smooth).length, 'zapis')],
    apply: (st, env) => ({ ...st, phase: 7, interval: SPARSE, smooth: env.params[GLADKA] !== false }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (_s, env) => {
      const a = rec(env, SPARSE), b = rec(env, DENSE);
      const expect = b.length * ANCHOR.sparseOverDense;
      return `Przy zapisie co ${s(SPARSE)} zmierzona droga spadnie średnio o ${fmtPct(1 - ANCHOR.sparseOverDense)}: z ${m(b.length)} w tej sesji spodziewalibyśmy się ok. ${fmtInt(Math.round(expect))} m, a wyszło ${m(a.length)}. Średnia prędkość spadnie tak samo. Pojawią się średnio ${fmtNum(ANCHOR.walls[SPARSE], 2)} przejścia przez ściany na sesję (przy ${s(DENSE)}: ${fmtNum(ANCHOR.walls[DENSE], 2)}), a część krótkich wizyt zniknie: w Tunelu ok. ${fmtPct(1 - ANCHOR.tunnelAt4 / ANCHOR.tunnelTrue)} przy ${s(SPARSE)} i ${fmtPct(1 - ANCHOR.tunnelAt8 / ANCHOR.tunnelTrue)} przy ${s(TUNNEL_INT)}. Interpolacja tego nie naprawi.`;
    },
    why: 'Decyzja dla zespołu: jeśli koszt jest w liczbie wierszy, lepiej zapisywać co sekundę, ale rzadziej wybrane sesje (lekcja 5.8), albo zapisywać przy zmianie położenia (lekcja 5.16). Drogę najlepiej liczyć licznikiem w kliencie, który sumuje ruch co klatkę.',
    formulas: (_s, env) => [speedFormula(`średnia prędkość z zapisu co ${s(SPARSE)}`, rec(env, SPARSE).length, 'zapis'), speedFormula(`średnia prędkość z zapisu co ${s(DENSE)}`, rec(env, DENSE).length, 'zapis')],
    apply: (st) => ({ ...st, phase: 8, interval: SPARSE, smooth: false }),
  },
];

if (steps.length !== 8) throw new Error('Lekcja 5.14: zła liczba kroków.');

const lesson: Lesson<State> = {
  id: '5.14',
  title: 'Ile metrów przeszedł gracz, skoro zapisujemy co 4 sekundy?',
  part: 5,
  level: 'rdzeń',
  requires: ['5.13'],
  defaultSeed: DEFAULT_SEED_X,
  question: (_s, env) =>
    `Pozycja gracza jest dziś zapisywana co ${s(DENSE)}. Z tych danych wychodzi, że w tej ${fmtInt(DURATION / 60)}-minutowej sesji gracz przeszedł ${m(rec(env, DENSE).length)}. Zespół chce obniżyć koszty i zapisywać pozycję co ${s(SPARSE)}. **O ile zmieni się zmierzona długość drogi?** Co jeszcze się zepsuje: mapa przejść między strefami, liczba wizyt w Tunelu, prędkość? I czy da się to naprawić interpolacją?`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
