import { ease, lerp, phase as phaseOf } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, sum } from '../../stats/describe';
import {
  ALPHA, AR_F, AR_MODEL, BAND_FORECASTS, DEFAULT_SEED_X, DEFAULT_WORLD, DEPLOY_DAY, DESEASON, ETS_F, HISTORY, HORIZON, LEVEL, MEAN_D_F, MEAN_F,
  NAIVE_D_F, PERIOD, POST, POST_NO_CHANGE, SEASONAL2_SD, SEASONAL_ERRORS, SEASONAL_SS, SNAIVE_F, STREAM_WORLDS, WORLDS, Z_SHOWN, addWorlds,
  GAMMA, emptyWorlds, falseOutsideVerdict, stepNo, ratioVerdict, round, summaryOf,
  type BandMethod, type WorldsResult,
} from './model';
import {
  CAM, REGION_FULL, REGION_TOP, Y_RANGE, chartActors, fmt2, fmt3, fmtDiff, fmtMs, lowerActors, methodTable,
  type Band, type TableRow,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Symulacja światów bez wdrożenia (od kroku 7). */
  worlds: WorldsResult | null;
}

// ───────────────────────── liczby pokazywane w lekcji (stałe dane) ─────────────────────────

const N = DEPLOY_DAY, H = HORIZON, LAST = H - 1;
const HIST_MEAN = mean(HISTORY), HIST_SUM = sum(HISTORY);
const sd3 = (f: { residualSd: number }): number => round(f.residualSd, 3);
const halfOf = (f: { mean: ArrayLike<number>; upper: ArrayLike<number> }, i: number): number => f.upper[i] - f.mean[i];
const MEAN_MULT = MEAN_F.mult[0];
const SAT_IDX = 5, TUE_IDX = 1; // dni 47 i 43 (indeks w horyzoncie)
const WEEKEND_ABOVE = HISTORY.filter((v, t) => t % PERIOD >= 5 && v > HIST_MEAN).length;
const WEEKEND_DAYS = HISTORY.filter((_, t) => t % PERIOD >= 5).length;
const SN = summaryOf('snaive', false), ET = summaryOf('ets', false), MN = summaryOf('mean', false);
const SNQ = summaryOf('snaive', true), ETQ = summaryOf('ets', true);
const outCount = (s: { below: number; above: number }): number => s.below + s.above;
const negCount = (m: BandMethod): number => POST.filter((v, i) => v < BAND_FORECASTS[m].mean[i]).length;
const lowerShown = (i: number): number => round(SNAIVE_F.mean[i], 1) - round(halfOf(SNAIVE_F, i), 2);
const SN_OUT_DAYS = SN.outside.flatMap((o, i) => (o ? [fmtInt(N + i)] : []));
const AR_PHI = AR_MODEL.phi[0];
const AR_LIMIT = 1 / Math.sqrt(1 - AR_PHI * AR_PHI);
const H_AR1 = halfOf(AR_F, 0), H_AR_LAST = halfOf(AR_F, LAST);
const NAIVE_MULT_LAST = Math.sqrt(H);
const H_N1 = halfOf(NAIVE_D_F, 0), H_NL = halfOf(NAIVE_D_F, LAST);
const H_MD = halfOf(MEAN_D_F, 0);
const ETS_MON = round(ETS_F.lastLevel, 3) + round(ETS_F.season[0], 3);
const FC_SN_MIN = Math.min(...SNAIVE_F.mean), FC_SN_MAX = Math.max(...SNAIVE_F.mean);
const FC_ET_MIN = Math.min(...ETS_F.mean), FC_ET_MAX = Math.max(...ETS_F.mean);
const HALF_ALL = [halfOf(SNAIVE_F, 0), halfOf(SNAIVE_F, LAST), halfOf(ETS_F, 0), halfOf(ETS_F, LAST)];
/** Mnożnik horyzontu wygładzania w dniu 55: liczba dni z samą poprawką poziomu i z poprawką rytmu. */
const ETS_PLAIN_DAYS = Array.from({ length: LAST }, (_, j) => j + 1).filter((j) => j % PERIOD !== 0).length;
const ETS_SEASON_DAYS = LAST - ETS_PLAIN_DAYS;
const ETS_MULT_SQ = 1 + ETS_PLAIN_DAYS * ALPHA ** 2 + ETS_SEASON_DAYS * (ALPHA + GAMMA) ** 2;
/** Mnożnik graniczny AR(1) liczony z pokazanego φ (3 miejsca). */
const PHI3 = round(AR_PHI, 3);
const AR_DENOM = round(1 - PHI3 * PHI3, 3);
/** Prognoza średnią: dni poza pasem po wdrożeniu (indeksy w horyzoncie) — czy wszystkie to dni pn–pt. */
export const MEAN_OUT_WEEKDAYS_ONLY = MN.outside.every((o, i) => !o || (N + i) % PERIOD < 5);
const MNQ = summaryOf('mean', true);
const BELOW_BOTH = POST.every((v, i) => v < SNAIVE_F.mean[i] && v < ETS_F.mean[i]);

const methodOf = (env: Env): BandMethod => (env.params.metoda === 'ets' ? 'ets' : 'snaive');
const noChangeOf = (env: Env): boolean => env.params.bezZmiany === true;
const METHOD_NAME: Record<BandMethod, string> = { mean: 'średnia', snaive: 'naiwna sezonowa', ets: 'z rytmem' };

export function simulateWorlds(env: Env): WorldsResult {
  return addWorlds(emptyWorlds(H), env.rng(STREAM_WORLDS), DEFAULT_WORLD, WORLDS);
}

// ───────────────────────── obraz ─────────────────────────

function tableRows(phase: number, filled: boolean, env: Env): TableRow[] {
  const nc = noChangeOf(env), sel = methodOf(env);
  const ms: BandMethod[] = phase >= 5 ? ['mean', 'snaive', 'ets'] : ['mean', 'snaive'];
  return ms.map((m) => {
    const f = BAND_FORECASTS[m], s = summaryOf(m, nc);
    return {
      name: METHOD_NAME[m], sigma: f.residualSd, halfFirst: halfOf(f, 0), halfLast: halfOf(f, LAST),
      outside: filled ? `${fmtInt(outCount(s))} z ${fmtInt(H)}` : '—', diff: filled ? fmtDiff(s.meanDiff) : '—', strong: filled && m === sel,
    };
  });
}

const CAPTIONS: Record<number, string> = {
  0: `Oś czasu: ${fmtInt(N + H)} dni od poniedziałku. Szare pasy to weekendy.`,
  1: `Niebieska linia: historia (dni 0–${fmtInt(N - 1)}). Przerywana kreska: build 1.6.`,
  2: `Linia prognozy: średnia historii; pas wokół niej ma pomieścić ${fmtPct(LEVEL)} pojedynczych dni.`,
  3: 'Prognoza naiwna sezonowa powtarza ostatni tydzień historii.',
  4: 'Pas naiwny sezonowy: w drugim tygodniu szerszy.',
  5: 'Wygładzanie z rytmem: spokojniejsza prognoza, węższy pas.',
  6: 'Na dole: szereg bez rytmu i trzy kształty pasa.',
  7: 'Pomarańczowe kropki: dni po wdrożeniu; z obwódką: poza pasem.',
  8: 'Pomarańczowe kropki: dni po wdrożeniu; z obwódką: poza pasem.',
};

interface Anim { historyShown?: number; postShown?: number; mix?: number }

function sceneAt(phase: number, env: Env, a: Anim = {}): SceneSpec {
  const m = methodOf(env), nc = noChangeOf(env);
  let forecast: Band | null = null, legend: { forecast: string; band?: string } | null = null;
  if (phase === 2) { forecast = MEAN_F; legend = { forecast: 'prognoza: średnia historii', band: 'pas 95%' }; }
  else if (phase === 3) { forecast = { mean: SNAIVE_F.mean }; legend = { forecast: 'prognoza naiwna sezonowa' }; }
  else if (phase === 4) { forecast = SNAIVE_F; legend = { forecast: 'prognoza naiwna sezonowa', band: 'pas 95%' }; }
  else if (phase === 5 || phase === 6) { forecast = ETS_F; legend = phase === 5 ? { forecast: 'wygładzanie z rytmem', band: 'pas 95%' } : null; }
  else if (phase >= 7) {
    forecast = BAND_FORECASTS[m];
    legend = { forecast: m === 'ets' ? 'wygładzanie z rytmem' : 'prognoza naiwna sezonowa', band: nc ? 'pas 95% · świat bez wdrożenia' : 'pas 95%' };
  }
  const lowerShownNow = phase === 6 || (a.mix !== undefined && a.mix < 1);
  const mix = phase === 6 ? 0 : a.mix ?? 1;
  const region: [number, number] = [lerp(REGION_TOP[0], REGION_FULL[0], mix), lerp(REGION_TOP[1], REGION_FULL[1], mix)];
  const showPost = phase >= 7 || a.postShown !== undefined;
  const actors = chartActors({
    history: HISTORY, horizon: H, forecast, histMean: phase === 2 ? HIST_MEAN : null,
    historyShown: phase === 0 && a.historyShown === undefined ? 0 : a.historyShown,
    post: showPost ? (nc ? POST_NO_CHANGE : POST) : null, postShown: a.postShown,
    outside: showPost ? summaryOf(m, nc).outside : null,
    yRange: Y_RANGE, region, legend: mix < 1 ? null : legend, xTitle: mix >= 1,
  });
  if (lowerShownNow) {
    actors.push(...lowerActors({
      series: DESEASON, horizon: H, mean: MEAN_D_F, ar: AR_F, naive: NAIVE_D_F, opacity: 1 - mix,
      legend: [`średnia: ±${fmt2(H_MD)} stale`, `autoregresyjny: ±${fmt2(H_AR1)} → ±${fmt2(H_AR_LAST)}`, `naiwna: ±${fmt2(H_N1)} → ±${fmt2(H_NL)}`],
    }));
  }
  const filled = phase >= 7 && (a.postShown === undefined || a.postShown >= H);
  const overlays = phase >= 4 ? [methodTable(tableRows(phase, filled, env), H, phase >= 7 ? (nc ? 'Świat bez wdrożenia' : 'Po wdrożeniu') : 'Metody na historii')] : undefined;
  return { camera: CAM, actors, overlays, caption: CAPTIONS[phase] };
}

const view = (s: State, env: Env): SceneSpec => sceneAt(s.phase, env);

// ───────────────────────── wzory ─────────────────────────

const t = (label: string, text: string, value: number, tag?: string): { label: string; text: string; value: number; tag?: string } => ({ label, text, value, tag });

function meanFormulas(): LiveFormula[] {
  const half = halfOf(MEAN_F, 0);
  return [
    { result: t('prognoza', fmt2(HIST_MEAN), HIST_MEAN, 'prognoza'), expr: [t('suma 42 dni', fmtFixed(HIST_SUM, 1), HIST_SUM, 'historia'), '/', t('liczba dni', fmtInt(N), N)] },
    { result: t('połowa pasa', fmt2(half), half, 'pas'), expr: [t('kwantyl 95%', fmt2(Z_SHOWN), Z_SHOWN), '×', t('odchylenie historii', fmt3(MEAN_F.residualSd), sd3(MEAN_F)), '×', t('mnożnik √(1 + 1/liczba dni)', fmt3(MEAN_MULT), round(MEAN_MULT, 3))] },
  ];
}
function seasonalFormula(): LiveFormula[] {
  const v = HISTORY[N - PERIOD + SAT_IDX];
  return [{ result: t(`prognoza na sobotę dnia ${N + SAT_IDX}`, fmtFixed(SNAIVE_F.mean[SAT_IDX], 1), SNAIVE_F.mean[SAT_IDX], 'prognoza'), expr: [t(`sobota dnia ${N - PERIOD + SAT_IDX}`, fmtFixed(v, 1), v, 'historia')] }];
}
function bandFormulas(): LiveFormula[] {
  const s = SNAIVE_F.residualSd, h1 = halfOf(SNAIVE_F, 0), h2 = halfOf(SNAIVE_F, PERIOD);
  return [
    { result: t('σ', fmt3(s), s), expr: ['√(', t('suma kwadratów błędów', fmt2(SEASONAL_SS), SEASONAL_SS), '/', t('liczba błędów', fmtInt(SEASONAL_ERRORS.length), SEASONAL_ERRORS.length), ')'] },
    { result: t('pas w tygodniu 1', fmt2(h1), h1, 'pas'), expr: [t('kwantyl 95%', fmt2(Z_SHOWN), Z_SHOWN), '×', t('σ', fmt3(s), round(s, 3))] },
    { result: t('pas w tygodniu 2', fmt2(h2), h2, 'pas'), expr: [t('kwantyl 95%', fmt2(Z_SHOWN), Z_SHOWN), '×', t('σ', fmt3(s), round(s, 3)), '×', t('√2', fmt3(Math.SQRT2), round(Math.SQRT2, 3))] },
  ];
}
function etsFormulas(): LiveFormula[] {
  const x = HISTORY[N - 1], pl = round(ETS_F.prevLevel, 3), ps = round(ETS_F.prevSeason, 3);
  const lv = round(ETS_F.lastLevel, 3), sMon = round(ETS_F.season[0], 3), sSun = round(ETS_F.season[PERIOD - 1], 3);
  const h1 = halfOf(ETS_F, 0), hl = halfOf(ETS_F, LAST);
  return [
    { result: t(`poziom po dniu ${N - 1}`, fmt3(lv), lv, 'prognoza'), expr: ['0,8 ×', t(`poziom po dniu ${N - 2}`, fmt3(pl), pl), '+ 0,2 × (', t(`wartość dnia ${N - 1}`, fmtFixed(x, 1), x, 'historia'), '−', t('rytm niedzieli tydzień wcześniej', fmt3(ps), ps), ')'] },
    { result: t('rytm niedzieli', fmt3(sSun), sSun), expr: ['0,9 ×', t('rytm niedzieli tydzień wcześniej', fmt3(ps), ps), '+ 0,1 × (', t(`wartość dnia ${N - 1}`, fmtFixed(x, 1), x, 'historia'), '−', t(`poziom po dniu ${N - 2}`, fmt3(pl), pl), ')'] },
    { result: t('prognoza na poniedziałek', fmt3(ETS_MON), ETS_MON, 'prognoza'), expr: [t('ostatni poziom', fmt3(lv), lv), '+ (', t('rytm poniedziałku', fmt3(sMon), sMon), ')'] },
    { result: t(`pas w dniu ${N + LAST}`, fmt2(hl), hl, 'pas'), expr: [t('kwantyl 95%', fmt2(Z_SHOWN), Z_SHOWN), '×', t('σ jednokrokowe', fmt3(ETS_F.residualSd), sd3(ETS_F)), '×', t('mnożnik horyzontu', fmt3(ETS_F.mult[LAST]), round(ETS_F.mult[LAST], 3))],
      note: `W dniu ${N}: ±${fmt2(h1)}. mnożnik horyzontu = √(1 + ${fmtInt(ETS_PLAIN_DAYS)} × ${fmtNum(ALPHA)}² + ${ETS_SEASON_DAYS === 1 ? '' : `${fmtInt(ETS_SEASON_DAYS)} × `}(${fmtNum(ALPHA)} + ${fmtNum(GAMMA)})²) = √${fmtNum(ETS_MULT_SQ, 3)} = ${fmt3(Math.sqrt(ETS_MULT_SQ))}: każdy z ${fmtInt(LAST)} dni między końcem historii a dniem ${N + LAST} dokłada niepewność poprawki poziomu (waga ${fmtNum(ALPHA)}), a co ${fmtInt(PERIOD)}. dzień także poprawki rytmu (waga ${fmtNum(GAMMA)}).` },
  ];
}
function shapeFormulas(): LiveFormula[] {
  return [
    { result: t('pas autoregresyjny, 1 dzień', fmt2(H_AR1), H_AR1, 'ar'), expr: [t('kwantyl 95%', fmt2(Z_SHOWN), Z_SHOWN), '×', t('σ szumu', fmt3(AR_F.residualSd), round(AR_F.residualSd, 3))] },
    { result: t('pas autoregresyjny, daleko', fmt2(H_AR_LAST), H_AR_LAST, 'ar'), expr: [t('kwantyl 95%', fmt2(Z_SHOWN), Z_SHOWN), '×', t('σ szumu', fmt3(AR_F.residualSd), round(AR_F.residualSd, 3)), '×', t('mnożnik graniczny', fmt3(AR_LIMIT), round(AR_LIMIT, 3))],
      note: `mnożnik graniczny = √(1 / (1 − ${fmt3(PHI3)}²)) = √(1 / ${fmt3(AR_DENOM)}) = ${fmt3(Math.sqrt(1 / AR_DENOM))}: tyle razy daleki pas jest szerszy niż pas na 1 dzień, gdy szereg wraca do poziomu.` },
    { result: t(`pas naiwny, ${H} dni`, fmt2(H_NL), H_NL, 'naiwna'), expr: [t('kwantyl 95%', fmt2(Z_SHOWN), Z_SHOWN), '×', t('σ zmian dzień do dnia', fmt3(NAIVE_D_F.residualSd), round(NAIVE_D_F.residualSd, 3)), '×', t(`√${H}`, fmt3(NAIVE_MULT_LAST), round(NAIVE_MULT_LAST, 3))] },
  ];
}
function diffFormula(env: Env): LiveFormula[] {
  const m = methodOf(env), obs = noChangeOf(env) ? POST_NO_CHANGE : POST, f = BAND_FORECASTS[m];
  const total = round(sum(obs.map((v, i) => v - f.mean[i])), 2);
  const d = total / H;
  return [{ result: t('średnia różnica', fmtDiff(d), d, 'po'), expr: [t(`suma różnic obserwacja − prognoza (${METHOD_NAME[m]})`, fmtFixed(total, 2), total, 'po'), '/', t('liczba dni', fmtInt(H), H)] }];
}

// ───────────────────────── predykcje ─────────────────────────

export const PREDICT_RATIO = '10.5-p-pas';
export const PREDICT_SHAPE = '10.5-p-ksztalt';
export const PREDICT_FALSE = '10.5-p-falszywe';
const TRUE_RATIO = SNAIVE_F.mult[PERIOD] / SNAIVE_F.mult[0];

const predictRatio: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATIO, title: 'pas w drugim tygodniu',
  prompt: 'Prognoza naiwna sezonowa na drugi tydzień po wdrożeniu powtarza ten sam ostatni tydzień historii. **Ile razy szerszy będzie pas w drugim tygodniu niż w pierwszym?**',
  input: { type: 'number', min: 0, max: 5, step: 0.01, format: (v) => krotnie(v, 2) },
  hints: [
    'W drugim tygodniu do prognozy dochodzi jeszcze jeden tydzień nieznanego szumu.',
    'Rozrzuty się nie dodają; dodają się ich kwadraty (wariancje).',
    'Dwa tygodnie szumu: wariancja 2 razy większa, więc rozrzut √2 ≈ 1,41 raza większy.',
  ],
  explanation: `Metoda zakłada, że błąd prognozy w drugim tygodniu to suma dwóch niezależnych tygodniowych błędów. Wariancja sumy rośnie wtedy 2 razy, a szerokość pasa jak pierwiastek: √2 ≈ 1,41. Tyle zakłada metoda. Czy szereg naprawdę tak się zachowuje, pokaże krok ${stepNo('ksztalt')}.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = ratioVerdict(g, TRUE_RATIO);
    const comment = verdict === 'trafione' ? 'Tak: pierwiastek z liczby tygodni, bo sumują się wariancje, nie rozrzuty.'
      : Math.abs(g - 2) < 0.15 ? 'Dwa razy dalej nie znaczy dwa razy szerzej: sumują się wariancje, więc rozrzut rośnie jak √2.'
        : Math.abs(g - 1) < 0.15 ? 'Metoda ta sama, ale w drugim tygodniu prognoza stoi na wartości sprzed dwóch tygodni — niepewność rośnie.'
          : 'Pas rośnie jak pierwiastek z liczby tygodni horyzontu: √2 ≈ 1,41.';
    return { truthText: `${krotnie(TRUE_RATIO, 2)} (√2)`, verdict, comment };
  },
  samples: { correct: 1.41, wrong: 2 },
};

const predictShape: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHAPE, title: 'który pas rośnie bez końca',
  prompt: 'Szereg bez rytmu (historia minus średnia danego dnia tygodnia) prognozujemy trzema sposobami. **Który pas będzie rósł bez końca, im dalej w przyszłość?**',
  input: { type: 'choice', options: [
    { id: 'srednia', text: 'pas prognozy średnią' },
    { id: 'ar', text: 'pas prognozy „jutrzejsze odchylenie od średniej to ułamek dzisiejszego”' },
    { id: 'naiwna', text: 'pas prognozy naiwnej „jutro = dziś”' },
    { id: 'wszystkie', text: 'wszystkie trzy — przyszłość jest coraz mniej pewna' },
  ] },
  hints: [
    'Zapytaj, czy szereg według danej metody ma poziom, do którego wraca.',
    'Prognoza naiwna zakłada, że każdy dzień dokłada nowy, trwały krok.',
    'Kroki błądzenia sumują się: wariancja rośnie z liczbą dni, pas jak √(liczba dni). Pozostałe dwie metody wracają do średniej.',
  ],
  explanation: 'Tylko prognoza naiwna zakłada błądzenie: każdy dzień dokłada trwały krok, więc pas rośnie jak pierwiastek z horyzontu. Model z powrotem do średniej ma pas, który rośnie chwilę i staje; pas prognozy średnią jest stały.',
  reveal: (answer) => {
    const ok = answer === 'naiwna';
    return {
      truthText: `naiwna: od ±${fmt2(H_N1)} do ±${fmt2(H_NL)}; autoregresyjny staje na ±${fmt2(H_AR_LAST)}; średnia ±${fmt2(H_MD)} stale`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Tak: tylko założenie błądzenia każe niepewności rosnąć bez końca.'
        : answer === 'wszystkie' ? 'Nie każda niepewność rośnie bez końca: gdy szereg wraca do poziomu, daleka przyszłość jest tak niepewna jak zwykły dzień — pas staje.'
          : 'Ten pas staje (albo jest stały), bo metoda zakłada powrót do średniej. Rośnie bez końca tylko pas naiwny.',
    };
  },
  samples: { correct: 'naiwna', wrong: 'wszystkie' },
};

const SAMPLE_FALSE = simulateWorlds(makeEnv(DEFAULT_SEED_X, {})).meanOutside;
const predictFalse: PredictTask = {
  kind: 'predykcja', id: PREDICT_FALSE, title: 'fałszywe wyjścia poza pas',
  prompt: `Wyobraź sobie, że build nic nie zmienił. Pas naiwny sezonowy ma poziom ${fmtPct(LEVEL)}. **Ile z ${fmtInt(H)} dni po wdrożeniu wyjdzie średnio poza pas?** (Średnio w wielu takich światach.)`,
  input: { type: 'number', min: 0, max: 14, step: 0.1, format: (v) => `${fmtNum(v, 1)} dnia` },
  hints: [
    'Pas 95% z definicji nie mieści części zwykłych dni.',
    'Gdyby dni były niezależne, poza pasem byłoby 5% z 14 dni.',
    `Gdyby dni były niezależne, a pas trafiony, byłoby ${fmtPct(1 - LEVEL)} × ${fmtInt(HORIZON)} = ${fmtNum((1 - LEVEL) * HORIZON, 1)} dnia. Tu w pierwszym tygodniu wypada trochę więcej niż ${fmtPct(1 - LEVEL)} zwykłych dni, a w drugim, gdzie pas jest 1,41 raza (√2) szerszy, prawie żaden. Razem wychodzi mniej niż jeden dzień.`,
  ],
  explanation: 'Pas 95% przepuszcza zwykłe wahania, więc i bez zmiany coś wypada poza pas: głównie w pierwszym tygodniu, bo pas drugiego tygodnia jest za szeroki. Średnio wychodzi ok. pół dnia z 14. Jeden dzień poza pasem niczego nie dowodzi. Dużo dni po tej samej stronie — tak.',
  reveal: (answer, state) => {
    const w = (state as State).worlds!, g = Number(answer), verdict = falseOutsideVerdict(g, w.meanOutside);
    return {
      truthText: `średnio ${fmtFixed(w.meanOutside, 2)} dnia z ${H} (${fmtInt(w.worlds)} światów w tym losowaniu; 0 dni w ${fmtPct(w.counts[0] / w.worlds)} światów)`,
      verdict,
      comment: g < 0.15 ? 'Pas 95% z definicji nie mieści ok. 5% zwykłych dni — wyjścia zdarzają się i bez zmiany.'
        : verdict === 'trafione' ? 'Tak: ok. pół dnia na 14, bo pas 95% przepuszcza zwykłe wahania.'
          : 'Bez zmiany poza pas wypada średnio mniej niż jeden dzień z 14, głównie w pierwszym tygodniu.',
    };
  },
  samples: { correct: round(SAMPLE_FALSE, 1), wrong: 0 },
};

// ───────────────────────── kroki ─────────────────────────

const sat = SAT_IDX, tue = TUE_IDX;
const steps: Array<Step<State>> = [
  {
    id: 'pytanie', title: `${fmtInt(N)} dni historii i build 1.6`,
    what: `Na wykresie ${fmtInt(N)} dni średniego dziennego czasu klatki w Arenie (dni 0–${fmtInt(N - 1)}, od poniedziałku). Szare pasy to weekendy — wtedy klatka jest dłuższa. Przerywana kreska to wdrożenie buildu 1.6 w poniedziałek dnia ${fmtInt(N)}. Dni po wdrożeniu na razie zakrywamy.`,
    why: 'Najpierw budujemy „świat bez zmiany” wyłącznie z historii. Gdybyśmy patrzyli na dni po wdrożeniu, mimowolnie dopasowalibyśmy do nich to, czego się spodziewamy.',
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 1.5, lead: 'Rysujemy historię dzień po dniu.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env) : sceneAt(1, env, { historyShown: N * ease(tt) })) },
  },
  {
    id: 'srednia', title: 'Najprostsza prognoza: średnia',
    what: `Na każdy dzień po wdrożeniu stawiamy średnią historii: ${fmt2(HIST_MEAN)} ms. To [[prognoza]] (forecast) — czego spodziewamy się w przyszłości na podstawie samej historii. Wokół niej rysujemy [[pas prognozy]] (prediction band): [[przedział predykcji]] z lekcji 6.14 dla każdego dnia, ±${fmt2(halfOf(MEAN_F, 0))} ms. Przerywana linia przez historię pokazuje, że taka prognoza zaniża weekendy: ${fmtInt(WEEKEND_ABOVE)} z ${fmtInt(WEEKEND_DAYS)} weekendowych dni leży nad nią.`,
    why: 'Prognoza jest naszym „światem bez zmiany”: tym, co by było, gdyby build nic nie zrobił. Prognoza bez rytmu jest zła na dwa sposoby: pas musi pomieścić cały rytm tygodnia, więc jest szeroki, a weekendy i dni robocze dają fałszywe sygnały.',
    formulas: () => meanFormulas(),
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'sezonowa', title: 'Prognoza naiwna sezonowa',
    what: `Każdy dzień po wdrożeniu dostaje wartość tego samego dnia tygodnia z ostatniego tygodnia historii: prognoza na sobotę dnia ${fmtInt(N + sat)} = wartość z soboty dnia ${fmtInt(N - PERIOD + sat)} = ${fmtFixed(SNAIVE_F.mean[sat], 1)} ms. Cały tydzień ${fmtInt(N)}–${fmtInt(N + PERIOD - 1)}: ${Array.from(SNAIVE_F.mean.slice(0, PERIOD), (v) => fmtFixed(v, 1)).join('; ')} ms; drugi tydzień tak samo. To [[prognoza naiwna sezonowa]] (seasonal naive forecast).`,
    why: 'To najprostszy świat bez zmiany, który zna [[rytm tygodniowy]]. Każda ambitniejsza metoda musi być od niej lepsza, inaczej nie ma po co jej używać (ocena prognoz: lekcja 14.23).',
    formulas: () => seasonalFormula(),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'pas', title: 'Pas niepewności i horyzont', predict: predictRatio,
    what: `Liczymy, jak bardzo myli się „ten sam dzień tydzień wcześniej” w historii: ${fmtInt(SEASONAL_ERRORS.length)} błędów, suma kwadratów ${fmt2(SEASONAL_SS)}. σ = pierwiastek ze średniej kwadratów błędów = √(${fmt2(SEASONAL_SS)} / ${fmtInt(SEASONAL_ERRORS.length)}) = ${fmt3(SNAIVE_F.residualSd)} ms. Pas = ±1,96 × σ × √(numer tygodnia horyzontu), gdzie dni 1–7 po wdrożeniu to tydzień 1, dni 8–14 tydzień 2, dni 15–21 tydzień 3: w tygodniu 1 ±${fmt2(halfOf(SNAIVE_F, 0))} ms, w tygodniu 2 ±${fmt2(halfOf(SNAIVE_F, PERIOD))} ms. Liczba kroków naprzód to [[horyzont prognozy]] (forecast horizon).`,
    why: `W drugim tygodniu prognoza wciąż stoi na tym samym tygodniu sprzed wdrożenia. Metoda naiwna sezonowa zakłada, że każdy tydzień dokłada nowy, niezależny szum (rytm i poziom błądzą). Przy tym założeniu błędy się sumują, a rozrzut sumy rośnie jak pierwiastek ([[wariancja sumy]], lekcja 2.10). To jednak założenie metody, nie prawo. Nasz szereg wraca do poziomu (krok ${stepNo('ksztalt')}), więc w historii błąd „dzień − ten sam dzień dwa tygodnie wcześniej” ma σ ${fmt3(SEASONAL2_SD)} ms, nie więcej niż błąd tygodniowy (${fmt3(SNAIVE_F.residualSd)} ms). Pas drugiego tygodnia jest tu ostrożny, czyli za szeroki.`,
    formulas: () => bandFormulas(),
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'wygladzanie', title: 'Wygładzanie wykładnicze z rytmem',
    what: `Idziemy przez historię dzień po dniu i poprawiamy dwie rzeczy: poziom dziś = 0,2 × (wartość dziś − rytm tego dnia) + 0,8 × poziom wczoraj; rytm dnia = 0,1 × (wartość − poziom) + 0,9 × rytm tego dnia tydzień wcześniej. Start: poziom = średnia pierwszego tygodnia, rytm = pierwszy tydzień minus ta średnia. Prognoza = ostatni poziom + rytm dnia tygodnia: na poniedziałek ${fmt3(round(ETS_F.lastLevel, 3))} + (${fmt3(round(ETS_F.season[0], 3))}) = ${fmt3(ETS_MON)} ms. σ błędów prognoz na dzień naprzód: ${fmt3(ETS_F.residualSd)} ms; pas ±${fmt2(halfOf(ETS_F, 0))} ms w dniu ${fmtInt(N)}, ±${fmt2(halfOf(ETS_F, LAST))} ms w dniu ${fmtInt(N + LAST)}. To [[wygładzanie wykładnicze z rytmem]] (Holt–Winters, exponential smoothing with seasonality) — [[wygładzanie wykładnicze]] z lekcji 1.16 zastosowane osobno do poziomu i do rytmu.`,
    why: 'Zamiast jednej wartości sprzed tygodnia metoda uśrednia wiele tygodni. Prognoza mniej skacze, σ spada, pas jest węższy — słabszy efekt da się zauważyć.',
    formulas: () => etsFormulas(),
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'ksztalt', title: 'Kształt pasa zależy od modelu', predict: predictShape,
    what: `Na dole: historia bez rytmu (od każdego dnia odjęta średnia jego dnia tygodnia). [[model autoregresyjny]] (autoregressive model, AR): jutro − średnia = ${fmt3(PHI3)} × (dziś − średnia) + szum o σ ${fmt3(AR_F.residualSd)} ms. Prognoza wraca do średniej, a pas rośnie z ±${fmt2(H_AR1)} do ±${fmt2(H_AR_LAST)} i staje. Prognoza naiwna „jutro = dziś” zakłada [[błądzenie losowe]] i jej pas rośnie bez końca: ±${fmt2(H_N1)} × √(liczba dni), po ${fmtInt(H)} dniach ±${fmt2(H_NL)}. Prognoza średnią: ±${fmt2(H_MD)} stale. ARIMA to rodzina takich modeli: AR (zależność od poprzednich dni) + I ([[różnicowanie]] z lekcji 10.4, gdy szereg błądzi) + MA (zależność od poprzednich błędów).`,
    why: 'Szerokość pasa to założenie o świecie. Szereg, który wraca do poziomu, ma pas, który staje; szereg błądzący — pas bez końca. Źle dobrany model daje za wąski albo za szeroki świat bez zmiany.',
    formulas: () => shapeFormulas(),
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'obserwacje', title: 'Nakładamy dni po wdrożeniu', predict: predictFalse, controls: ['metoda', 'bezZmiany'],
    what: (s) => `Pas naiwny sezonowy: poniżej pasa ${fmtInt(SN.below)} z ${fmtInt(H)} dni (dni ${fmtList(SN_OUT_DAYS)}). Wtorek dnia ${fmtInt(N + tue)}: ${fmtMs(POST[tue])} przy prognozie ${fmtFixed(SNAIVE_F.mean[tue], 1)} i dolnej granicy ${fmt2(lowerShown(tue))} — w pasie. Sobota dnia ${fmtInt(N + sat)}: ${fmtMs(POST[sat])} przy prognozie ${fmtFixed(SNAIVE_F.mean[sat], 1)} i dolnej granicy ${fmt2(lowerShown(sat))} — poza. Pas wygładzania z rytmem: ${fmtInt(outCount(ET))} z ${fmtInt(H)}. Z przełącznikiem „świat bez wdrożenia” (ten sam szum, bez efektu): ${fmtInt(outCount(SNQ))} z ${fmtInt(H)} przy pasie naiwnym sezonowym i ${fmtInt(outCount(ETQ))} z ${fmtInt(H)} przy pasie z rytmem. W ${fmtInt(s.worlds!.worlds)} symulowanych światach bez wdrożenia (w tym losowaniu) poza pasem naiwnym wypadało średnio ${fmtFixed(s.worlds!.meanOutside, 2)} dnia.`,
    why: 'Jeden dzień poza pasem zdarza się i bez zmiany. Wiele dni po tej samej stronie prognozy — już nie. Liczy się średnia różnica obserwacja − prognoza ze wszystkich dni.',
    formulas: (_s, env) => diffFormula(env),
    apply: (s, env) => ({ ...s, phase: 7, worlds: simulateWorlds(env) }),
    animate: { duration: 2.5, lead: 'Dni po wdrożeniu pojawiają się jeden po drugim.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env)
        : sceneAt(7, env, { mix: ease(phaseOf(tt, 0, 0.2)), postShown: H * phaseOf(tt, 0.2, 1) })) },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['metoda', 'bezZmiany'],
    what: (s) => `Bez buildu czas klatki byłby według prognozy naiwnej sezonowej od ${fmtFixed(FC_SN_MIN, 1)} do ${fmtFixed(FC_SN_MAX, 1)} ms zależnie od dnia tygodnia (wygładzanie z rytmem: od ${fmt2(FC_ET_MIN)} do ${fmt2(FC_ET_MAX)} ms), z pasem od ±${fmt2(Math.min(...HALF_ALL))} do ±${fmt2(Math.max(...HALF_ALL))} ms. Po wdrożeniu dni leżą średnio ${fmt2(Math.abs(SN.meanDiff))} ms ${SN.meanDiff < 0 ? 'poniżej' : 'powyżej'} prognozy naiwnej sezonowej i ${fmt2(Math.abs(ET.meanDiff))} ms ${ET.meanDiff < 0 ? 'poniżej' : 'powyżej'} wygładzania z rytmem. ${BELOW_BOTH ? `Wszystkie ${fmtInt(H)} dni są poniżej obu linii prognozy` : `Poniżej linii prognozy jest ${fmtInt(negCount('snaive'))} i ${fmtInt(negCount('ets'))} z ${fmtInt(H)} dni`}, a poza pasem jest ${fmtInt(outCount(SN))} dni (naiwna sezonowa) i ${fmtInt(outCount(ET))} (wygładzanie z rytmem). W światach bez wdrożenia (w tym losowaniu) poza pasem byłoby średnio ${fmtFixed(s.worlds!.meanOutside, 2)} dnia. Pojedynczy wtorek ${fmtMs(POST[tue])} w pasie niczego nie przesądza.`,
    why: `Prognoza z pasem odpowiada na „czego się spodziewać bez zmiany”. Efekt z przedziałem i sprawdzian fałszywą datą — lekcja 11.7; ocena trafności prognoz na historii — lekcja 14.23. Prognoza średnią dała tu ${fmtInt(outCount(MN))} z ${fmtInt(H)} dni poza pasem${MEAN_OUT_WEEKDAYS_ONLY ? ' i były to wyłącznie dni od poniedziałku do piątku' : ''}. Bez buildu dałaby ${fmtInt(outCount(MNQ))} z ${fmtInt(H)}, więc to też ślad buildu. To jednak rytm wybrał, które dni wypadną: prognoza bez rytmu leży za wysoko dla dni roboczych i za nisko dla weekendów. Liczba dni poza pasem zależy od metody, dlatego efekt opisuje średnia różnica.`,
    formulas: (_s, env) => diffFormula(env),
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const setup = (_env: Env): State => ({ phase: 0, worlds: null });

const lesson: Lesson<State> = {
  id: '10.5',
  title: 'Gdzie byłby czas klatki bez buildu 1.6?',
  part: 10,
  level: 'rdzeń',
  requires: ['10.1'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Przez ${fmtInt(N / PERIOD)} tygodni (dni 0–${fmtInt(N - 1)}, od poniedziałku) średni dzienny czas klatki w Arenie wahał się wokół ${fmt2(HIST_MEAN)} ms, z wyższymi weekendami. W poniedziałek dnia ${fmtInt(N)} wszedł build 1.6. We wtorek po wdrożeniu było ${fmtMs(POST[tue])}, w sobotę ${fmtMs(POST[sat])}. Gdzie byłby czas klatki, gdyby buildu nie było — i czy dni po wdrożeniu wychodzą poza to, czego można się było spodziewać?`,
  params: [
    { id: 'metoda', label: 'Pas prognozy', kind: 'choice', default: 'snaive', options: [{ value: 'snaive', label: 'naiwna sezonowa' }, { value: 'ets', label: 'wygładzanie z rytmem' }] },
    { id: 'bezZmiany', label: 'Świat bez wdrożenia', kind: 'toggle', default: false, help: 'Ten sam szum, ale bez efektu buildu.' },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
