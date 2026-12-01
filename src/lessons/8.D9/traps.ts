/**
 * Lekcja 8.D9 — pułapki: (1) „chi-kwadrat nic nie wykazał, więc trendu nie ma”, (2) „punktację dobiorę potem”.
 * Pokaz 1: suwak prawdziwego wzrostu odsetka + akcja światów z dwoma licznikami alarmów.
 * Pokaz 2: punktacja na żywo (gotowe warianty albo własna) na stałych danych lekcji.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { chi2Sf, normalSf } from '../../stats/dist';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import {
  ALPHA, EVENTS, Z_CRIT, POWER_CHI, POWER_TREND, POWER_WORLDS, SCORES, SCORE_VARIANTS, SESSIONS, STREAM_TRAP1, STREAM_TRAP1_WORLDS, TRAP_WORLDS, TREND_STEPS, TREND_STEP_DEFAULT,
  alarms, drawCounts, lessonData, trendOf, trendRates, type Trend, type Worlds,
} from './model';
import { chartActors, chiText, summaryText } from './scene';
import { scoreLabel, scoreParams, scoresOf } from './sandbox';

const CAM = flatCamera(20, 13.5);
const BAND = { x0: -9.4, x1: 9.4, y0: -4.8, y1: 5.2 };
const CHUNK = 50;
const stepLabel = (v: number): string => fmtNum(v);
const pointsPl = (n: number): string => fmtCount(n, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');

// ───────────────────────────── pułapka 1: chi-kwadrat nic nie wykazał ─────────────────────────────

interface TrendState {
  step: number;
  rates: number[];
  events: number[];
  totals: number[];
  tr: Trend;
  worlds: Worlds | null;
}

const trendDemo: Demo<TrendState> = {
  intro: `Prawdziwe odsetki rosną o wybraną liczbę punktów procentowych na poziom (domyślnie ${fmtNum(TREND_STEP_DEFAULT)}: ${trendRates(TREND_STEP_DEFAULT).map((r) => fmtNum(r * 100)).join(' / ')}%), po ${fmtInt(SESSIONS)} sesji na poziom. Słupki to jedno losowanie. Akcja „${fmtInt(TRAP_WORLDS)} światów” losuje nowe zestawy i liczy, jak często alarmuje każdy z testów.`,
  params: [{ id: 'krok', label: 'prawdziwy wzrost odsetka na poziom (punkty procentowe)', kind: 'slider', default: TREND_STEP_DEFAULT, values: TREND_STEPS, format: stepLabel }],
  init: (env: Env) => {
    const step = Number(env.params.krok);
    const rates = trendRates(step);
    const totals = rates.map(() => SESSIONS);
    const events = drawCounts(env.rng(STREAM_TRAP1), rates, SESSIONS);
    return { step, rates, events, totals, tr: trendOf(events, totals, SCORES), worlds: null };
  },
  view: (s) => {
    const labels: LabelItem[] = [];
    if (s.worlds) {
      const w = s.worlds;
      const d = Math.max(1, w.done);
      labels.push({ key: 'w', pos: [BAND.x0, -6.15, 0], text: `${fmtInt(w.done)} światów: trend alarmuje w ${fmtPct(w.trend / d, 1)}, chi-kwadrat w ${fmtPct(w.chi / d, 1)}`, style: 'value', color: 'accent', anchor: 'left' });
    }
    return {
      camera: CAM,
      actors: [
        ...chartActors({ band: BAND, events: s.events, totals: s.totals, scores: SCORES, texts: { summary: summaryText(s.tr), chi: chiText(s.tr) }, trend: { slope: s.tr.slope, meanScore: s.tr.meanScore } }),
        { kind: 'labels', id: 'p1-swiaty', items: labels },
      ],
      caption: 'Jedno losowanie z prawdziwymi odsetkami; prosta to dopasowany trend.',
    };
  },
  readouts: (s) => {
    const out: Readout[] = [
      { label: 'prawdziwe odsetki (%)', text: s.rates.map((r) => fmtNum(r * 100)).join(' / ') },
      { label: 'wartość p testu trendu (to losowanie)', text: fmtP(s.tr.p), value: s.tr.p },
      { label: 'wartość p chi-kwadrat (to losowanie)', text: fmtP(s.tr.chiP), value: s.tr.chiP },
    ];
    if (s.worlds) {
      const d = Math.max(1, s.worlds.done);
      out.push({ label: 'alarmy testu trendu', text: fmtPct(s.worlds.trend / d, 1), value: s.worlds.trend / d, strong: true });
      out.push({ label: 'alarmy chi-kwadrat', text: fmtPct(s.worlds.chi / d, 1), value: s.worlds.chi / d, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(TRAP_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP1_WORLDS);
        let w: Worlds = { done: 0, trend: 0, chi: 0 };
        for (let i = 0; i < TRAP_WORLDS; i++) {
          const a = alarms(drawCounts(rng, s.rates, SESSIONS), s.totals, SCORES);
          w = { done: w.done + 1, trend: w.trend + (a.trend ? 1 : 0), chi: w.chi + (a.chi ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < TRAP_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / TRAP_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: punktacja dobrana potem ─────────────────────────────

interface ScoreState {
  scores: number[];
  tr: Trend;
}

const D = lessonData();
const variantTrends = SCORE_VARIANTS.map((v) => ({ v, tr: trendOf(D.events, D.totals, v.scores) }));
const byId = (id: string): Trend => variantTrends.find((x) => x.v.id === id)!.tr;
const zEqual = byId('rowne');
/** Najlepsza możliwa punktacja: z² nie przekroczy chi-kwadrat tabeli (nierówność Cauchy’ego–Schwarza), więc najmniejsze p = 2 × ogon normalny za √chi-kwadrat. */
export const BEST_SCORE_P = 2 * normalSf(Math.sqrt(zEqual.chi));
/** Szukanie punktacji po danych bez trendu: alarm, gdy chi-kwadrat (k − 1 stopni) przekroczy (granica z)², czyli 3,84. */
export const SEARCH_FALSE_ALARMS = chi2Sf(Z_CRIT ** 2, zEqual.chiDf);
const zFar = byId('ultra');
const zStep = byId('prog');

const scoreDemo: Demo<ScoreState> = {
  intro: `Dane stałe: awarie ${EVENTS.join(' / ')} na ${fmtInt(SESSIONS)} sesji na poziom. Przełączaj gotowe punktacje albo wybierz „własna” i ustaw cztery suwaki. z i p przeliczają się na żywo.`,
  params: scoreParams(),
  init: (env) => {
    const scores = scoresOf(env);
    return { scores, tr: trendOf(D.events, D.totals, scores) };
  },
  view: (s) => ({
    camera: CAM,
    actors: [
      ...chartActors({
        band: BAND,
        events: D.events,
        totals: D.totals,
        scores: s.scores,
        texts: { summary: summaryText(s.tr), chi: chiText(s.tr) },
        trend: Number.isFinite(s.tr.slope) ? { slope: s.tr.slope, meanScore: s.tr.meanScore } : undefined,
      }),
      { kind: 'labels', id: 'p2-wynik', items: [{ key: 'z', pos: [BAND.x0, -6.15, 0], text: Number.isFinite(s.tr.z) ? `punktacja ${scoreLabel(s.scores)}: z = ${fmtFixed(s.tr.z, 2)}, p = ${fmtP(s.tr.p)}` : `punktacja ${scoreLabel(s.scores)}: brak zmienności punktacji`, style: 'value', color: 'accent', anchor: 'left' }] },
    ],
    caption: 'Te same słupki, inna hipoteza o kształcie zależności; prosta rysuje się tylko przy równych odstępach punktacji.',
  }),
  readouts: (s) => {
    const tr = s.tr;
    const out: Readout[] = [
      { label: 'T (suma ważonych nadwyżek)', text: fmtFixed(tr.T, 2), value: tr.T },
      { label: 'wariancja T', text: fmtFixed(tr.variance, 2), value: tr.variance },
      { label: 'z', text: fmtFixed(tr.z, 2), value: tr.z, strong: true },
      { label: 'wartość p testu trendu', text: fmtP(tr.p), value: tr.p, strong: true },
      { label: 'nachylenie (punkty procentowe na jednostkę punktacji)', text: fmtSigned(tr.slope * 100, 2), value: tr.slope * 100 },
    ];
    for (const x of variantTrends) out.push({ label: `z przy punktacji ${scoreLabel(x.v.scores)} (${x.v.label})`, text: fmtFixed(x.tr.z, 2), value: x.tr.z });
    return out;
  },
};

export const traps: Trap[] = [
  {
    id: '8.D9-t1',
    title: 'Chi-kwadrat nic nie wykazał, więc trendu nie ma',
    claim: `„Chi-kwadrat dało p = ${fmtP(zEqual.chiP)}, nic nie wykryto — zamykam temat”`,
    body: `Ogólny test rozkłada uwagę na wszystkie możliwe układy odsetków. Gdy odsetek naprawdę rośnie z poziomem, test trendu jest wyraźnie czulszy: w ${fmtInt(POWER_WORLDS)} światów z prawdziwymi odsetkami ${trendRates(TREND_STEP_DEFAULT).map((r) => fmtNum(r * 100)).join(' / ')}% wykrywa wzrost w ${fmtPct(POWER_TREND)} światów, a chi-kwadrat w ${fmtPct(POWER_CHI)}. Ale brak alarmu w chi-kwadrat nie znaczy, że trendu nie ma, a wybór testu po obejrzeniu wyników to [[ogród rozwidlających się ścieżek|ogród ścieżek]]: test trendu trzeba zaplanować, zanim spojrzymy na słupki.`,
    watch: `Zostaw wzrost o ${pointsPl(TREND_STEP_DEFAULT)} na poziom i puść ${fmtInt(TRAP_WORLDS)} światów: licznik testu trendu wyjdzie wyraźnie wyżej niż licznik chi-kwadrat. Potem ustaw wzrost 0: oba liczniki spadną do okolic ${fmtPct(ALPHA)}.`,
    demo: trendDemo,
    fix: { lessonId: '7.3', text: 'Moc testu: ile światów z prawdziwym efektem test wykrywa.' },
  },
  {
    id: '8.D9-t2',
    title: 'Punktacja to formalność, dobiorę ją potem',
    claim: '„Spróbuję kilku numeracji poziomów i wezmę tę, która da najmniejsze p”',
    body: `Punktacja to hipoteza o kształcie zależności. Rozsądne odstępy dają podobny wynik (${scoreLabel(SCORE_VARIANTS[0].scores)} daje z = ${fmtFixed(zEqual.z, 2)}, ${scoreLabel(SCORE_VARIANTS[1].scores)} daje ${fmtFixed(zFar.z, 2)}), ale inna hipoteza, „tylko niski różni się od reszty” (${scoreLabel(SCORE_VARIANTS[2].scores)}), daje z = ${fmtFixed(zStep.z, 2)} i p = ${fmtP(zStep.p)}. Przebieranie w punktacjach po obejrzeniu danych to [[ogród rozwidlających się ścieżek|ogród ścieżek]]: każda próba to kolejna szansa na przypadkowo małe p.`,
    watch: `Przełącz trzy gotowe punktacje i patrz na z oraz p. Potem wybierz „własna” i poszukaj punktacji z najmniejszym p. Tu zysk jest mały (najlepsza możliwa daje p ok. ${fmtP(BEST_SCORE_P)}), bo słupki rosną prawie równo. Ale w danych bez żadnego trendu szukanie punktacji po obejrzeniu słupków podnosi odsetek fałszywych alarmów z ${fmtPct(ALPHA)} do ok. ${fmtPct(SEARCH_FALSE_ALARMS)}.`,
    demo: scoreDemo,
    fix: { lessonId: '7.9', text: 'Ogród ścieżek: decyzje analityczne podejmowane po obejrzeniu danych.' },
  },
];
