/**
 * Lekcja 8.B9 — pułapki: (1) „bootstrap da uczciwy przedział dla p99 z kilkudziesięciu sesji”,
 * (2) „p95 wszystkich klatek, bootstrap po klatkach”. Odsetki z tysięcy światów bez efektu (model.ts, pamięć na ziarno).
 */
import { fmtCount, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Trap } from '../../engine/types';
import { ALPHA, CL_BOOT, CL_FRAMES, CL_SESSIONS, CL_WORLDS, TAIL_BOOT, TAIL_N, TAIL_WORLDS, clusterRatesFor, tailRatesFor, type ClusterRates, type TailRates } from './model';
import { rateBars } from './scene';

const CAM = flatCamera(16, 9, [0, 0, 0]);
const BAND = { x0: -7.4, x1: 7.4, y0: -4.1, y1: 4.1 };

// ───────────────────────────── pułapka 1: p99 z małych prób ─────────────────────────────

interface TailState {
  rates: TailRates;
}

const pOf = (env: Env): 95 | 99 => (Number(env.params.percentyl) === 95 ? 95 : 99);
const nOf = (env: Env): number => (TAIL_N.includes(Number(env.params.n)) ? Number(env.params.n) : TAIL_N[1]);

const tailDemo: Demo<TailState> = {
  intro: `Świat bez efektu: obie grupy z tej samej Areny. Każdy słupek to ${fmtInt(TAIL_WORLDS)} światów, w każdym bootstrap ${fmtInt(TAIL_BOOT)} losowań; słupek pokazuje, jak często przedział 95% wykluczył zero, choć różnicy nie ma.`,
  params: [
    { id: 'percentyl', label: 'Percentyl', kind: 'slider', default: 99, values: [95, 99], format: (v) => `p${fmtInt(v)}` },
    { id: 'n', label: 'Sesji w grupie', kind: 'slider', default: TAIL_N[1], values: TAIL_N, format: (v) => fmtInt(v) },
  ],
  init: (env) => ({ rates: tailRatesFor(env) }),
  view: (s, env) => {
    const p = pOf(env);
    const rates = p === 95 ? s.rates.p95 : s.rates.p99;
    return {
      camera: CAM,
      actors: rateBars(
        BAND,
        TAIL_N.map((n, i) => ({ label: fmtCount(n, 'sesja', 'sesje', 'sesji'), rate: rates[i], current: n === nOf(env) })),
        0.2,
        [{ value: ALPHA, label: `uczciwe ${fmtPct(ALPHA)}` }],
        `fałszywe alarmy dla różnicy p${p}`,
      ),
      caption: 'Pomarańczowy słupek: wybrana liczebność. Przerywana linia: tyle alarmów powinien dawać uczciwy przedział 95%.',
    };
  },
  readouts: (s, env) => {
    const p = pOf(env);
    const n = nOf(env);
    const k = TAIL_N.indexOf(n);
    const share = (100 - p) / 100;
    return [
      { label: `fałszywe alarmy p${p}, ${fmtCount(n, 'sesja', 'sesje', 'sesji')}`, text: fmtPct((p === 95 ? s.rates.p95 : s.rates.p99)[k], 1), strong: true },
      { label: `sesji w ${fmtPct(share)} najwolniejszych (średnio)`, text: `${fmtInt(n)} × ${fmtNum(share, 2)} = ${fmtNum(n * share, 2)}` },
    ];
  },
};

// ───────────────────────────── pułapka 2: klatki zamiast sesji ─────────────────────────────

interface ClusterState {
  rates: ClusterRates;
}

const byFrames = (env: Env): boolean => env.params.poKlatkach !== false;

const clusterDemo: Demo<ClusterState> = {
  intro: `Świat bez efektu: ${fmtInt(CL_SESSIONS)} + ${fmtInt(CL_SESSIONS)} sesji Areny, każda po ${fmtInt(CL_FRAMES)} klatek; miara to różnica p95 wszystkich klatek. ${fmtInt(CL_WORLDS)} światów, w każdym bootstrap ${fmtInt(CL_BOOT)} losowań. Przełącz, co losujemy.`,
  params: [{ id: 'poKlatkach', label: 'Losuj klatki zamiast sesji', kind: 'toggle', default: true }],
  init: (env) => ({ rates: clusterRatesFor(env) }),
  view: (s, env) => ({
    camera: CAM,
    actors: rateBars(
      BAND,
      [
        { label: 'losujemy klatki', rate: s.rates.frames, current: byFrames(env) },
        { label: 'losujemy sesje', rate: s.rates.sessions, current: !byFrames(env) },
      ],
      0.7,
      [{ value: ALPHA, label: `uczciwe ${fmtPct(ALPHA)}` }],
      'fałszywe alarmy dla różnicy p95 klatek',
    ),
    caption: 'Pomarańczowy słupek: wybrany sposób losowania. Przerywana linia: tyle alarmów powinien dawać uczciwy przedział 95%.',
  }),
  readouts: (s, env) => [
    { label: byFrames(env) ? 'fałszywe alarmy (losujemy klatki)' : 'fałszywe alarmy (losujemy sesje)', text: fmtPct(byFrames(env) ? s.rates.frames : s.rates.sessions, 1), strong: true },
    { label: 'klatek w grupie', text: `${fmtInt(CL_SESSIONS)} × ${fmtInt(CL_FRAMES)} = ${fmtInt(CL_SESSIONS * CL_FRAMES)}` },
    { label: 'niezależnych jednostek w grupie', text: fmtCount(CL_SESSIONS, 'sesja', 'sesje', 'sesji') },
    { label: `ile razy więcej niż uczciwe ${fmtPct(ALPHA)}`, text: krotnie((byFrames(env) ? s.rates.frames : s.rates.sessions) / ALPHA) },
  ],
};

export const traps: Trap[] = [
  {
    id: 'p99-mala-proba',
    title: 'p99 z kilkudziesięciu sesji',
    claim: '„Bootstrap da uczciwy przedział dla p99 z kilkudziesięciu sesji.”',
    body: `Kusi, bo bootstrap zadziałał dla p95 i dla mediany. Ale na 1% najwolniejszych sesji przy ${fmtInt(TAIL_N[1])} sesjach przypada średnio ${fmtInt(TAIL_N[1])} × 0,01 = ${fmtNum(TAIL_N[1] * 0.01, 2)} sesji — niecała jedna. p99 z próby stoi między dwiema najwolniejszymi sesjami, a losowania ze zwracaniem powtarzają w kółko te same największe wartości. Bootstrap nie wie, jak daleko sięga ogon, więc przedział wychodzi za wąski i alarmuje częściej, niż obiecuje.`,
    watch: `Przy percentylu 99 porównaj słupki ${fmtInt(TAIL_N[0])} i ${fmtInt(TAIL_N[1])} sesji z linią ${fmtPct(ALPHA)}, potem przełącz na percentyl 95: tam słupki stoją przy linii ${fmtPct(ALPHA)} albo pod nią.`,
    demo: tailDemo,
    fix: { lessonId: '6.7', text: 'Ile sesji potrzeba dla p99' },
  },
  {
    id: 'klatki-zamiast-sesji',
    title: 'p95 klatek, bootstrap po klatkach',
    claim: '„P95 wszystkich klatek, bootstrap po klatkach.”',
    body: `Kusi, bo tak liczą dashboardy, a klatek jest ${fmtInt(CL_FRAMES)} razy więcej niż sesji. Ale klatki jednej sesji są do siebie podobne — dzielą jej sprzęt i poziom. Losowanie pojedynczych klatek udaje ${fmtInt(CL_SESSIONS * CL_FRAMES)} niezależnych pomiarów w grupie, choć naprawdę jest ich ${fmtInt(CL_SESSIONS)}, więc przedział wychodzi kilka razy za wąski. Losuj całe sesje razem z ich klatkami ([[bootstrap grupowy]]).`,
    watch: `Porównaj słupek „losujemy klatki” z linią uczciwych alarmów, potem wyłącz przełącznik. Przy ${fmtInt(CL_SESSIONS)} sesjach w grupie także losowanie sesji może alarmować trochę za często — ale to już właściwy rząd wielkości.`,
    demo: clusterDemo,
    fix: { lessonId: '6.9', text: 'Bootstrap grupowy' },
  },
];
