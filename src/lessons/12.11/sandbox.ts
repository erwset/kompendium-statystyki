/** Lekcja 12.11 — piaskownica: wszystkie usterki na suwakach, każde sprawdzenie na przełączniku. */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout } from '../../engine/types';
import { type Config, type Data, type Fixes, DEFAULT_CONFIG, N, PEAK_TRUE, SKEW_LIMIT_MIN, TRUE_EFFECT, buildData, missingByHw, report, shownShare, skewedSessions, truthOf } from './model';
import { CAM, R_LEFT, R_RIGHT, barsActors, fmtCrash, fmtHour, fmtHours, fmtMs, fmtSplit, missingBars, tileActors, waterfallBars, waterfallMax } from './scene';

const pct = (v: number): string => `${fmtInt(v)}%`;
const slider = (id: string, label: string, def: number, min: number, max: number, step: number, format = pct): ParamDef => ({ id, label, kind: 'slider', default: def, min, max, step, format });
const toggle = (id: string, label: string): ParamDef => ({ id, label, kind: 'toggle', default: false });

export const SANDBOX_PARAMS: ParamDef[] = [
  slider('dupCrash', 'Szansa duplikatu po awarii', DEFAULT_CONFIG.dupCrash * 100, 0, 40, 1),
  slider('dupOther', 'Szansa duplikatu bez awarii', DEFAULT_CONFIG.dupOther * 100, 0, 40, 1),
  slider('bots', 'Sesje botów', DEFAULT_CONFIG.bots, 0, 500, 10, (v) => fmtInt(v)),
  slider('testers', 'Sesje testerów', DEFAULT_CONFIG.testers, 0, 500, 10, (v) => fmtInt(v)),
  slider('skew', 'Gracze ze złym zegarem', DEFAULT_CONFIG.skewShare * 100, 0, 30, 1),
  slider('missWeak', 'Braki: słaby sprzęt', DEFAULT_CONFIG.miss[0] * 100, 0, 50, 1),
  slider('missMid', 'Braki: średni sprzęt', DEFAULT_CONFIG.miss[1] * 100, 0, 50, 1),
  slider('missStrong', 'Braki: mocny sprzęt', DEFAULT_CONFIG.miss[2] * 100, 0, 50, 1),
  slider('adoption', 'Tempo aktualizacji (dziennie)', DEFAULT_CONFIG.adoption * 100, 10, 90, 5),
  slider('tilt', 'Zachwianie samplera', DEFAULT_CONFIG.tilt * 100, 0, 5, 0.1, (v) => `${fmtFixed(v, 1)}%`),
  toggle('fixDedup', 'Sprawdzenie: duplikaty'),
  toggle('fixTest', 'Sprawdzenie: ruch testowy'),
  toggle('fixServer', 'Sprawdzenie: czas serwera'),
  toggle('fixStrata', 'Sprawdzenie: braki w grupach'),
  toggle('fixVersion', 'Sprawdzenie: wersja z rekordu'),
  toggle('fixSrm', 'Sprawdzenie: proporcje próby'),
];

const num = (env: Env, id: string): number => Number(env.params[id] ?? SANDBOX_PARAMS.find((p) => p.id === id)!.default);
export function configOf(env: Env): Config {
  return {
    dupCrash: num(env, 'dupCrash') / 100, dupOther: num(env, 'dupOther') / 100, bots: num(env, 'bots'), testers: num(env, 'testers'),
    skewShare: num(env, 'skew') / 100, miss: [num(env, 'missWeak') / 100, num(env, 'missMid') / 100, num(env, 'missStrong') / 100],
    adoption: num(env, 'adoption') / 100, tilt: num(env, 'tilt') / 100,
  };
}
export const fixesOf = (env: Env): Fixes => ({
  dedup: env.params.fixDedup === true, test: env.params.fixTest === true, server: env.params.fixServer === true,
  strata: env.params.fixStrata === true, version: env.params.fixVersion === true, srm: env.params.fixSrm === true,
});

interface S { d: Data; f: Fixes }

export const sandbox: Demo<S> = {
  params: SANDBOX_PARAMS,
  init: (env) => ({ d: buildData(env, configOf(env)), f: fixesOf(env) }),
  view: ({ d, f }) => {
    const bars = waterfallBars(d, 2), m = missingBars(d);
    return {
      camera: CAM,
      actors: [
        ...tileActors(d, f),
        ...barsActors('wodospad', bars, waterfallMax(bars), R_LEFT),
        ...barsActors('braki', m.bars, Math.max(0.35, ...m.bars.map((b) => b.value)) * 1.1, R_RIGHT, { value: m.overall, text: '', color: 'accent' }),
      ],
      caption: 'Lewo: odsetek awarii surowo, bez kopii, bez ruchu testowego i prawda. Prawo: odsetek pustych czasów klatki w klasach sprzętu, linia przerywana — cała tabela.',
    };
  },
  readouts: ({ d, f }) => {
    const r = report(d, f), t = truthOf(d), mh = missingByHw(d), bars = waterfallBars(d, 2);
    const skew = skewedSessions(d), byClient = report(d, { ...f, server: false }), byServer = report(d, { ...f, server: true });
    const out: Readout[] = [
      { label: 'sesje (prawda)', text: `${fmtInt(r.sessions)} (${fmtInt(t.sessions)})`, value: r.sessions, tag: 'sesje' },
      { label: 'awarie (prawda)', text: `${fmtCrash(r.crashRate)} (${fmtCrash(t.crashRate)})`, value: r.crashRate, tag: 'awarie', strong: true },
      { label: 'czas klatki w Arenie (prawda)', text: `${fmtMs(r.frameMean)} (${fmtMs(t.frameMean)})`, value: r.frameMean, tag: 'klatka' },
      { label: 'szczyt profilu (prawda)', text: `${fmtHours(r.peakHours)} (${fmtHour(PEAK_TRUE)})`, tag: 'profil' },
      { label: `sesje z rozjazdem zegara powyżej ${fmtInt(SKEW_LIMIT_MIN)} min`, text: `${fmtInt(skew)} (${fmtPct(skew / N, 1)})`, value: skew, tag: 'profil' },
      { label: `sesje startujące o ${fmtHour(PEAK_TRUE)}: zegar klienta / serwera`, text: `${fmtPct(byClient.hourly[PEAK_TRUE], 1)} / ${fmtPct(byServer.hourly[PEAK_TRUE], 1)}`, tag: 'profil' },
      { label: 'efekt buildu (prawda)', text: `${fmtMs(r.effect)} (${fmtMs(TRUE_EFFECT)})`, value: r.effect, tag: 'efekt' },
      { label: 'podział A/B', text: r.srmHold ? 'wstrzymany (SRM)' : fmtSplit(r.control, r.treatment), tag: 'podzial' },
      { label: 'wodospad awarii', text: bars.map((b) => b.text).join(' → ') },
      { label: 'puste: słaby / średni / mocny', text: mh.rows.map((n, k) => fmtPct(mh.empty[k] / n, 1)).join(' / ') },
      { label: 'puste w całej tabeli', text: fmtPct(mh.totalEmpty / (mh.rows[0] + mh.rows[1] + mh.rows[2]), 1) },
      { label: 'średni udział wersji 1.7 w tygodniu', text: fmtPct(shownShare(r.meanShare), 1), value: r.meanShare },
      { label: 'chi-kwadrat podziału, wartość p', text: `${fmtFixed(r.chi2, 2)}, p = ${fmtP(r.p)}`, value: r.chi2 },
    ];
    return out;
  },
  intro: `Suwaki psują dane, przełączniki włączają sprawdzenia. Ustaw obie szanse duplikatu na tę samą wartość: liczba sesji rośnie, a odsetek awarii prawie się nie zmienia — duplikaty losowe zawyżają tylko liczebność. Suwak „Gracze ze złym zegarem” prawie nie rusza szczytu profilu; zmienia liczbę sesji z rozjazdem zegara i udział godziny ${fmtHour(PEAK_TRUE)} według zegara klienta.`,
};
