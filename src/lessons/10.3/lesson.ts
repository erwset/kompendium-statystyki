// Lekcja 10.3 — Wygładzanie i opóźnienie: ile kosztuje spokojna linia.
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { ActorSpec, Color, Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, DEFAULT_SEED_103, JUMP, JUMP_AT, K_SIGMA, LEVEL, NOISE_SD, N_MIN, SD_FROM, SD_TO, TARGET_SD, W, W_MAX,
  calm, crossing, delayTo, drawRaw, lagForCalm, lineSd, meanLag, shown, smoothLine, stepNo, type Crossing, type Kind,
} from './model';
import { CAM, calmPanel, fmtAlpha, fmtCalm, fmtLag, legend, mainActors, stepPanel, tradePanel } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; raw: readonly number[] }

// ───────────── liczby ze wzorów (bez losowania) ─────────────
export const HALF_MA = delayTo('ma', W, 0.5), P90_MA = delayTo('ma', W, 0.9), FULL_MA = W - 1;
export const HALF_EW = delayTo('ew', ALPHA, 0.5), P90_EW = delayTo('ew', ALPHA, 0.9);
export const LAG_W = meanLag('ma', W), LAG_A = meanLag('ew', ALPHA);
export const THRESHOLD = LEVEL + K_SIGMA * calm('ma', W);
const CALM_HALF = TARGET_SD * 2, CALM_DOUBLE = TARGET_SD / 2;
export const RATIO = lagForCalm(CALM_DOUBLE) / lagForCalm(TARGET_SD);
const ALPHA_ROUND = Math.round(ALPHA * 100) / 100;

// ───────────── pamięć podręczna linii ─────────────
const lineCache = new WeakMap<readonly number[], Map<string, number[]>>();
export function lineOf(raw: readonly number[], kind: Kind, p: number): number[] {
  let m = lineCache.get(raw);
  if (!m) { m = new Map(); lineCache.set(raw, m); }
  const key = `${kind}${p}`;
  let l = m.get(key);
  if (!l) { l = smoothLine(raw, kind, p); m.set(key, l); }
  return l;
}
const shownCache = new WeakMap<readonly number[], number[]>();
const shownOf = (raw: readonly number[]): number[] => { let s = shownCache.get(raw); if (!s) { s = shown(raw); shownCache.set(raw, s); } return s; };
export const paramOf = (k: Kind): number => (k === 'ma' ? W : ALPHA);
export const crossOf = (raw: readonly number[], k: Kind): Crossing => crossing(lineOf(raw, k, paramOf(k)), THRESHOLD, JUMP_AT);

export const windowOf = (env: Env): number => Math.min(W_MAX, Math.max(1, Math.round(Number(env.params.okno ?? W))));
export const calmOf = (env: Env): number => Math.min(1, Math.max(0.12, Number(env.params.spokoj ?? TARGET_SD)));
export const methodOf = (env: Env): Kind => (env.params.metoda === 'ew' ? 'ew' : 'ma');
const ph = (id: Parameters<typeof stepNo>[0]): number => stepNo(id);
const minutes = (n: number): string => fmtCount(n, 'minuta', 'minuty', 'minut');
const after = (n: number): string => `po ${fmtCountCase(n, 'minucie', 'minutach')}`;
const METHOD_NAME: Record<Kind, string> = { ma: `średnia krocząca ${fmtInt(W)}`, ew: `wykładnicze ${fmtAlpha(ALPHA)}` };

// ───────────── obraz ─────────────
export function stepScene(s: State, env: Env, progress = 1): SceneSpec {
  const raw = shownOf(s.raw), p = s.phase;
  const kind: Kind = p >= ph('widac') ? methodOf(env) : 'ma';
  const param = p === ph('spokoj') ? windowOf(env) : paramOf(kind);
  const lines = raw.length && p >= ph('spokoj') ? [{ key: 'gladka', ys: lineOf(s.raw, kind, param), color: 'accent' as Color }] : [];
  const cr = p >= ph('widac') && raw.length ? crossOf(s.raw, kind) : null;
  const actors: ActorSpec[] = mainActors({ raw, lines, levels: [LEVEL, LEVEL + JUMP], threshold: p >= ph('widac') ? THRESHOLD : null, crossMinute: cr?.minute ?? null });
  if (p === ph('spokoj')) actors.push(...calmPanel(windowOf(env)));
  if (p === ph('skok')) actors.push(...stepPanel([{ kind: 'ma', param: W, progress, marks: [HALF_MA, P90_MA] }]));
  if (p === ph('wykladnicze')) actors.push(...stepPanel([{ kind: 'ma', param: W, marks: [HALF_MA, P90_MA] }, { kind: 'ew', param: ALPHA, progress, marks: [HALF_EW, P90_EW] }]));
  if (p === ph('widac')) actors.push(...stepPanel([{ kind: 'ma', param: W, marks: [HALF_MA] }, { kind: 'ew', param: ALPHA, marks: [HALF_EW] }]));
  if (p === ph('kompromis')) actors.push(...tradePanel(calmOf(env)));
  if (p === ph('odpowiedz')) actors.push(...tradePanel(TARGET_SD));
  const leg: Array<{ text: string; color: Color }> = [{ text: 'surowe minuty', color: 'ink' }];
  if (p >= ph('spokoj')) leg.push({ text: 'linia wygładzona', color: 'accent' }, { text: 'średnia krocząca', color: 'blue' });
  if (p >= ph('wykladnicze')) leg.push({ text: 'wykładnicze', color: 'orange' });
  actors.push(legend(leg));
  const captions: Record<number, string> = {
    0: `Tu pojawi się ${minutes(N_MIN)} pulpitu.`,
    1: 'Kropki: surowe minuty. Przerywane szare: prawdziwy poziom przed wdrożeniem i po nim.',
    2: 'Gruba linia: średnia krocząca z wybranego okna. Panel: odchylenie linii dla każdego okna, kropka to bieżące okno.',
    3: `Panel: odpowiedź na skok. Cienkie schodki to surowe minuty, niebieska linia to średnia krocząca z ${minutes(W)}.`,
    4: `Niebieska: średnia krocząca ${fmtInt(W)}, pomarańczowa: wykładnicze z α = ${fmtAlpha(ALPHA)} — ten sam spokój. Kropki: połowa i 90% skoku.`,
    5: 'Panel: krzywa kompromisu. Obie metody leżą na tej samej krzywej; niebieski pas to wymaganie dyżurnych.',
    6: 'Przerywana pozioma: próg. Pionowa przerywana przy linii: minuta, w której linia przekracza próg.',
    7: `Kropka na krzywej kompromisu: wybrany spokój ${fmtNum(TARGET_SD)}.`,
  };
  return { camera: CAM, actors, caption: captions[p] ?? '' };
}
const view = (s: State, env: Env): SceneSpec => stepScene(s, env);
const setup = (_env: Env): State => ({ phase: 0, raw: [] });

// ───────────── wzory ─────────────
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const one = term('jeden', 1, '1'), two = term('dwa', 2, '2');
const rawSd = term('odchylenie surowe (ms)', NOISE_SD, fmtFixed(NOISE_SD, 1), 'surowe');
export function calmFormula(w: number): LiveFormula {
  return { result: term('odchylenie linii (ms)', calm('ma', w), fmtCalm(calm('ma', w)), 'gladka'), expr: [rawSd, '/', '√', term('okno (minuty)', w, fmtInt(w))] };
}
const lagMaFormula = (): LiveFormula => ({ result: term('średnie opóźnienie wygładzenia (min)', LAG_W, fmtLag(LAG_W), 'ma'), expr: ['(', term('okno (minuty)', W, fmtInt(W)), '−', one, ')', '/', two] });
const responseFormula = (j: number): LiveFormula => ({ result: term(`część skoku ${after(j)}`, (j + 1) / W, fmtNum((j + 1) / W, 2), 'ma'), expr: ['(', term('minuty po skoku', j, fmtInt(j)), '+', one, ')', '/', term('okno (minuty)', W, fmtInt(W))] });
const alphaTerm = term('α', ALPHA, fmtAlpha(ALPHA), 'ew');
const alphaFormula = (): LiveFormula => ({ result: term('α o tym samym spokoju', ALPHA, fmtAlpha(ALPHA), 'ew'), expr: [two, '/', '(', term('okno (minuty)', W, fmtInt(W)), '+', one, ')'] });
const calmEwFormula = (a: number): LiveFormula => ({ result: term('odchylenie linii (ms)', calm('ew', a), fmtCalm(calm('ew', a)), 'ew'), expr: [rawSd, '×', '√', '(', term('α', a, fmtAlpha(a)), '/', '(', two, '−', term('α', a, fmtAlpha(a)), ')', ')'] });
const lagEwFormula = (): LiveFormula => ({ result: term('średnie opóźnienie wygładzenia (min)', LAG_A, fmtLag(LAG_A), 'ew'), expr: ['(', one, '−', alphaTerm, ')', '/', alphaTerm] });
function tradeFormula(s: number): LiveFormula {
  return { result: term('średnie opóźnienie (min)', lagForCalm(s), fmtLag(lagForCalm(s)), 'ma'), expr: ['(', one, '/', term('spokój (ms)', s, fmtCalm(s)), '²', '−', one, ')', '/', two] };
}
const ratioFormula = (): LiveFormula => ({ result: term('ile razy później', RATIO, fmtNum(RATIO, 1)), expr: [term(`opóźnienie przy spokoju ${fmtNum(CALM_DOUBLE, 3)}`, lagForCalm(CALM_DOUBLE), fmtLag(lagForCalm(CALM_DOUBLE))), '/', term(`opóźnienie przy spokoju ${fmtNum(TARGET_SD)}`, lagForCalm(TARGET_SD), fmtLag(lagForCalm(TARGET_SD)))] });
const thresholdFormula = (): LiveFormula => ({ result: term('próg (ms)', THRESHOLD, fmtFixed(THRESHOLD, 2), 'prog'), expr: [term('poziom (ms)', LEVEL, fmtInt(LEVEL)), '+', term('trzy', K_SIGMA, fmtInt(K_SIGMA)), '×', term('odchylenie linii (ms)', calm('ma', W), fmtCalm(calm('ma', W)), 'gladka')] });

// ───────────── predykcje ─────────────
export const PREDICT_SHAPE = '10.3-p-wykladnicze';
export const PREDICT_RATIO = '10.3-p-kompromis';
const cmp = (a: number, b: number): 'w' | 't' | 'p' => (a < b ? 'w' : a > b ? 'p' : 't');
export const SHAPE_OPTIONS = [
  { id: 'w-p', text: 'połowę wcześniej, 90% później' },
  { id: 'w-w', text: 'połowę i 90% wcześniej' },
  { id: 'p-p', text: 'połowę i 90% później' },
  { id: 't-t', text: 'połowę i 90% tak samo' },
  { id: 'p-w', text: 'połowę później, 90% wcześniej' },
];
export const SHAPE_TRUE = `${cmp(HALF_EW, HALF_MA)}-${cmp(P90_EW, P90_MA)}`;
const predictShape: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHAPE, title: 'wykładnicze a średnia krocząca',
  prompt: `Wygładzanie wykładnicze ustawimy tak, żeby linia była tak samo spokojna jak średnia krocząca z ${minutes(W)}. **Kiedy pokaże połowę skoku, a kiedy 90% — w porównaniu ze średnią kroczącą?**`,
  input: { type: 'choice', options: SHAPE_OPTIONS },
  hints: [
    'Porównaj, jaką wagę każda metoda daje minucie tuż po skoku, a jaką minutom sprzed kwadransa.',
    `Średnia krocząca daje każdej z ${minutes(W)} tę samą wagę i zapomina starsze minuty od razu. Wykładnicze daje najświeższej minucie największą wagę, a starszym coraz mniejszą, ale nigdy zerową.`,
    `Duża waga świeżej minuty = szybki start; wagi starszych minut, które nigdy nie znikają = długi ogon. Ze wzorów: połowa ${after(HALF_EW)} zamiast ${fmtInt(HALF_MA)}, 90% ${after(P90_EW)} zamiast ${fmtInt(P90_MA)}.`,
  ],
  explanation: `Wykładnicze startuje szybciej (połowa skoku ${after(HALF_EW)} zamiast ${fmtInt(HALF_MA)}), ale ma długi ogon (90% ${after(P90_EW)} zamiast ${fmtInt(P90_MA)}).`,
  reveal: (answer) => {
    const ok = answer === SHAPE_TRUE;
    const comment = ok ? 'Tak: przy tym samym spokoju wykładnicze reaguje od razu, ale długo „pamięta” stare minuty.'
      : answer === 'w-w' ? 'Kusi „wykładnicze zawsze szybsze”, bo mocno waży świeżą minutę. Ale starsze minuty nie znikają z niego nigdy, więc ostatnie 10% skoku przychodzi później.'
      : answer === 'p-p' ? 'Kusi „wykładnicze zawsze wolniejsze”, bo ma długą pamięć. Ale pierwsza minuta po skoku dostaje w nim większą wagę niż w średniej kroczącej, więc połowę pokazuje wcześniej.'
      : answer === 't-t' ? 'Ten sam spokój daje to samo średnie opóźnienie, ale nie ten sam kształt odpowiedzi: wykładnicze szybciej startuje i wolniej kończy.'
      : 'Odwrotnie: wykładnicze szybciej startuje (duża waga świeżej minuty) i wolniej kończy (długi ogon).';
    return { truthText: SHAPE_OPTIONS.find((o) => o.id === SHAPE_TRUE)!.text, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: SHAPE_TRUE, wrong: 'w-w' },
};
export function ratioVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - RATIO);
  if (d <= 0.5) return 'trafione';
  if (Math.abs(g - 2) <= 0.5) return 'daleko';          // „dwa razy spokojniej = dwa razy później”
  return d <= 1.5 ? 'blisko' : 'daleko';
}
const predictRatio: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATIO, title: 'cena dwa razy spokojniejszej linii',
  prompt: `Teraz odchylenie linii wynosi ${fmtNum(TARGET_SD)} ms. **Ile razy później zobaczysz zmianę (średnie opóźnienie wygładzenia), jeśli chcesz linii dwa razy spokojniejszej, z odchyleniem ${fmtNum(CALM_DOUBLE, 3)} ms?** Wpisz liczbę.`,
  input: { type: 'number', min: 1, max: 20, step: 0.1, unit: 'razy', format: (v) => krotnie(v) },
  hints: [
    'Najpierw policz, jakiego okna potrzeba na nowy spokój.',
    `Odchylenie linii = 1 / √okno, więc dwa razy mniejsze odchylenie wymaga okna 2² = 4 razy większego: ${fmtInt(W)} × 4 = ${fmtInt(W * 4)}.`,
    `Średnie opóźnienie = (okno − 1) / 2: przy oknie ${fmtInt(W)} to ${fmtLag(LAG_W)} min, przy ${fmtInt(W * 4)} to ${fmtLag(meanLag('ma', W * 4))} min; ${fmtLag(meanLag('ma', W * 4))} / ${fmtLag(LAG_W)} = ${fmtNum(meanLag('ma', W * 4) / LAG_W, 1)}.`,
  ],
  explanation: `Spokój rośnie jak pierwiastek z okna, a opóźnienie jak samo okno: dwa razy spokojniej to cztery razy większe okno i ok. ${krotnie(RATIO)} dłuższe opóźnienie.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = ratioVerdict(g);
    const comment = verdict === 'trafione' ? 'Tak: dwa razy spokojniej to ok. cztery razy później.'
      : Math.abs(g - 2) <= 0.5 ? 'Kusi „dwa razy spokojniej, dwa razy później”. Ale odchylenie spada jak 1 / √okno, więc okno musi urosnąć 4 razy, a opóźnienie rośnie razem z oknem.'
      : 'Policz okno dla nowego spokoju (1 / √okno), a potem opóźnienie (okno − 1) / 2.';
    return { truthText: `${fmtNum(RATIO, 1)} raza (${fmtLag(lagForCalm(CALM_DOUBLE))} / ${fmtLag(lagForCalm(TARGET_SD))})`, verdict, comment };
  },
  samples: { correct: Math.round(RATIO), wrong: 2 },
};

// ───────────── kroki ─────────────
function crossText(raw: readonly number[]): string {
  const part = (k: Kind): string => { const c = crossOf(raw, k); return `${METHOD_NAME[k]} ${c.delay === null ? 'nie przekracza progu do końca wykresu' : `przekracza próg ${after(c.delay)}`}`; };
  const fa = (['ma', 'ew'] as Kind[]).map((k) => crossOf(raw, k).falseBefore);
  const falseTxt = fa[0] + fa[1] === 0 ? 'Przed wdrożeniem żadna linia nie wyszła ponad próg.'
    : `Przed wdrożeniem linie wyszły ponad próg mimo braku zmiany (średnia krocząca: ${fmtCount(fa[0], 'raz', 'razy', 'razy')}, wykładnicze: ${fmtCount(fa[1], 'raz', 'razy', 'razy')}) — to fałszywe alarmy.`;
  return `W tym przebiegu ${part('ma')}, a ${part('ew')}; szum przesuwa te minuty o kilka w obie strony. ${falseTxt}`;
}
const steps: Array<Step<State>> = [
  {
    id: 'pytanie', title: `${fmtInt(N_MIN)} minut pulpitu`,
    what: (s) => {
      const xs = shownOf(s.raw);
      return `Kropki to [[szereg czasowy]] (time series) minutowych średnich czasu klatki w Arenie: ${minutes(N_MIN)}. Przerywane szare linie to prawdziwy poziom: ${fmtInt(LEVEL)} ms przed wdrożeniem i ${fmtNum(LEVEL + JUMP)} ms po nim (skok o ${fmtNum(JUMP)} ms w minucie ${fmtInt(JUMP_AT)}). Surowe minuty mają odchylenie ${fmtFixed(NOISE_SD, 1)} ms, więc zwykle skaczą o ±${fmtNum(2 * NOISE_SD)} ms i skok ginie w szumie. W tym przebiegu najniższa minuta ma ${fmtFixed(Math.min(...xs), 1)} ms, najwyższa ${fmtFixed(Math.max(...xs), 1)} ms.`;
    },
    why: `Dyżurni chcą dwóch rzeczy naraz: spokojnej linii (małe wahania) i szybkiej reakcji na zmianę. W krokach ${stepNo('spokoj')}–${stepNo('wykladnicze')} zmierzymy każdą z nich liczbą.`,
    apply: (s, env) => ({ ...s, phase: ph('pytanie'), raw: drawRaw(env) }),
  },
  {
    id: 'spokoj', title: 'Spokój: o ile mniej skacze linia', controls: ['okno'],
    what: (s, env) => {
      const w = windowOf(env), d = lineSd(lineOf(s.raw, 'ma', w));
      const def = w === 1 ? 'Przy oknie 1 linia to po prostu surowe minuty.' : `Każdy jej punkt to średnia z bieżącej minuty i ${fmtInt(w - 1)} poprzednich (lekcja 1.16).`;
      return `Gruba linia to [[średnia krocząca]] (moving average) z ${fmtCountCase(w, 'minuty', 'minut')}. ${def} Spokój linii mierzymy jej odchyleniem: odchylenie linii = odchylenie surowe / √okno = ${fmtFixed(NOISE_SD, 1)} / √${fmtInt(w)} = ${fmtCalm(calm('ma', w))} ms. W tym przebiegu linia w minutach ${fmtInt(SD_FROM)}–${fmtInt(SD_TO)} (przed wdrożeniem) ma odchylenie ${fmtCalm(d)} ms. Suwak „okno” zmienia [[okno]]; panel u góry pokazuje spokój dla każdego okna.`;
    },
    why: () => `Średnia z niezależnych minut ma tyle razy mniejszy rozrzut, ile wynosi pierwiastek z ich liczby — ten sam rachunek co [[błąd standardowy]] z lekcji 6.2. To strona „zysk”: przy oknie ${fmtInt(W)} odchylenie spada do ${fmtCalm(calm('ma', W))} ms, czyli wahania ±${fmtNum(2 * calm('ma', W))} ms, jak chcą dyżurni.`,
    formulas: (_s, env) => [calmFormula(windowOf(env))],
    apply: (s) => ({ ...s, phase: ph('spokoj') }),
  },
  {
    id: 'skok', title: 'Opóźnienie: odpowiedź na skok',
    what: `Panel u góry pokazuje [[odpowiedź na skok]] (step response): poziom skacze z 0 na 100% w minucie skoku, a my patrzymy, jaką część skoku pokazuje linia po j minutach (minuta skoku to j = 0, następna to j = 1). Średnia krocząca z ${minutes(W)} rośnie równo, o 1/${fmtInt(W)} skoku na minutę: po j minutach pokazuje (j + 1) / ${fmtInt(W)} skoku. Połowę pokazuje ${after(HALF_MA)}, 90% ${after(P90_MA)} (wtedy już ${fmtInt(P90_MA + 1)} / ${fmtInt(W)} = ${fmtNum((P90_MA + 1) / W, 2)}), całość ${after(FULL_MA)}. [[opóźnienie wygładzenia|Opóźnienie wygładzenia]] (smoothing lag) to średni wiek minut, z których składa się linia: (okno − 1) / 2 = ${fmtLag(LAG_W)} minuty.`,
    why: 'Linia na pulpicie jest zawsze trochę „wczorajsza”: każdy jej punkt miesza świeżą minutę ze starszymi. Opóźnienie wygładzenia mówi, o ile średnio — to druga waluta, w której płacimy za spokój.',
    formulas: () => [responseFormula(HALF_MA), lagMaFormula()],
    apply: (s) => ({ ...s, phase: ph('skok') }),
    animate: { duration: 2, lead: `Puszczamy skok przez średnią kroczącą z ${minutes(W)}.`, frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : stepScene(next, env, ease(t))) },
  },
  {
    id: 'wykladnicze', title: 'To samo dla wygładzania wykładniczego', predict: predictShape,
    what: `[[wygładzanie wykładnicze|Wygładzanie wykładnicze]] (lekcja 1.16) bierze część α bieżącej minuty i resztę (1 − α) z poprzedniej wartości linii. Ten sam spokój co okno ${fmtInt(W)} daje α = 2 / (okno + 1) = 2 / ${fmtInt(W + 1)} = ${fmtAlpha(ALPHA)}; sprawdzenie: √(${fmtAlpha(ALPHA)} / (2 − ${fmtAlpha(ALPHA)})) = ${fmtCalm(calm('ew', ALPHA))}. Pomarańczowa krzywa: po j minutach linia pokazuje 1 − ${fmtAlpha(1 - ALPHA)} do potęgi (j + 1) skoku. Połowę pokazuje ${after(HALF_EW)} (średnia krocząca: ${fmtInt(HALF_MA)}), 90% ${after(P90_EW)} (średnia krocząca: ${fmtInt(P90_MA)}). Średnie opóźnienie wygładzenia = (1 − α) / α = ${fmtAlpha(1 - ALPHA)} / ${fmtAlpha(ALPHA)} = ${fmtLag(LAG_A)} minuty — **takie samo** jak średniej kroczącej.`,
    why: `Metoda nie znosi kosztu, tylko go przestawia. Wykładnicze daje minucie tuż po skoku wagę ${fmtAlpha(ALPHA)}, a średnia krocząca 1/${fmtInt(W)}, więc wykładnicze reaguje od razu. Za to starsze minuty „pamięta” długo i nigdy do końca nie zapomina, więc ogon odpowiedzi ciągnie się dłużej.`,
    formulas: () => [alphaFormula(), calmEwFormula(ALPHA), lagEwFormula()],
    apply: (s) => ({ ...s, phase: ph('wykladnicze') }),
    animate: { duration: 2, lead: `Puszczamy ten sam skok przez wygładzanie wykładnicze z α = ${fmtAlpha(ALPHA)}.`, frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : stepScene(next, env, ease(t))) },
  },
  {
    id: 'kompromis', title: 'Krzywa kompromisu', controls: ['spokoj'], predict: predictRatio,
    what: (_s, env) => {
      const s = calmOf(env);
      return `Każde ustawienie to punkt na panelu: spokój (odchylenie linii) i średnie opóźnienie wygładzenia. Ze wzorów kroków ${stepNo('spokoj')} i ${stepNo('skok')}: opóźnienie = (1 / spokój² − 1) / 2. Spokój ${fmtNum(CALM_HALF)} → ${fmtLag(lagForCalm(CALM_HALF))} min, ${fmtNum(TARGET_SD)} → ${fmtLag(lagForCalm(TARGET_SD))} min, ${fmtNum(CALM_DOUBLE, 3)} → ${fmtLag(lagForCalm(CALM_DOUBLE))} min. Przerywana pomarańczowa krzywa wykładniczego leży dokładnie na niebieskiej: przy tym samym spokoju obie metody mają to samo średnie opóźnienie. Kropka (suwak „spokój”): ${fmtCalm(s)} ms → ${fmtLag(lagForCalm(s))} min. Linia dwa razy spokojniejsza kosztuje ${fmtLag(lagForCalm(CALM_DOUBLE))} / ${fmtLag(lagForCalm(TARGET_SD))} = ${fmtNum(RATIO, 1)} raza dłuższe opóźnienie.`;
    },
    why: 'Nie ma ustawienia gładkiego i szybkiego naraz: spokój rośnie jak pierwiastek z okna, a opóźnienie jak samo okno — dwa razy spokojniej to ok. cztery razy później. Trzeba wybrać punkt na krzywej według tego, co ważniejsze.',
    formulas: (_s, env) => [tradeFormula(calmOf(env)), ratioFormula()],
    apply: (s) => ({ ...s, phase: ph('kompromis') }),
  },
  {
    id: 'widac', title: 'Co znaczy „widać zmianę”', controls: ['metoda'],
    what: (s) => `Zmianę widać, gdy linia wychodzi poza swoje zwykłe wahania: próg = poziom + ${fmtInt(K_SIGMA)} × odchylenie linii = ${fmtInt(LEVEL)} + ${fmtInt(K_SIGMA)} × ${fmtCalm(calm('ma', W))} = ${fmtFixed(THRESHOLD, 2)} ms, czyli ${fmtNum(THRESHOLD - LEVEL)} ms ponad poziom — połowa skoku ${fmtNum(JUMP)} ms. Ze wzorów: średnia krocząca ${fmtInt(W)} przekracza go ${after(HALF_MA)}, wykładnicze ${fmtAlpha(ALPHA)} — ${after(HALF_EW)}. Przełącznik „metoda” zmienia linię na wykresie. ${crossText(s.raw)}`,
    why: 'Przy wymaganiu „szybko zauważyć” liczy się początek odpowiedzi (kto pierwszy dojdzie do połowy), przy wymaganiu „szybko zobaczyć pełną zmianę” — jej koniec (kto pierwszy dojdzie do 90%). To dwa różne pytania i każde ma innego zwycięzcę.',
    formulas: () => [thresholdFormula()],
    apply: (s) => ({ ...s, phase: ph('widac') }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Wymaganie „wahania ±${fmtNum(2 * TARGET_SD)} ms” to spokój ${fmtNum(TARGET_SD)}: średnia krocząca z ${minutes(W)} albo wykładnicze z α ≈ ${fmtNum(ALPHA_ROUND)} (dokładnie 2 / ${fmtInt(W + 1)} = ${fmtAlpha(ALPHA)}; przy ${fmtNum(ALPHA_ROUND)} odchylenie linii wynosi już ${fmtCalm(calm('ew', ALPHA_ROUND))}). Żeby **zauważyć** pogorszenie najszybciej, lepsze jest wykładnicze: połowa skoku ${after(HALF_EW)} zamiast ${fmtInt(HALF_MA)}. Żeby szybko zobaczyć **całą** zmianę i odczytać nowy poziom, lepsza jest średnia krocząca: 90% skoku ${after(P90_MA)} zamiast ${fmtInt(P90_EW)}. Obie płacą to samo średnie opóźnienie ${fmtLag(LAG_W)} minuty. Alarmuje jednak nie linia na pulpicie, tylko reguła z progiem i rachunkiem [[fałszywy alarm|fałszywych alarmów]] — lekcja 10.6.`,
    why: 'Gładkość kupuje się opóźnieniem. Metoda decyduje tylko, czy to opóźnienie przyjdzie na początku odpowiedzi, czy na jej końcu.',
    formulas: () => [calmEwFormula(ALPHA_ROUND)],
    apply: (s) => ({ ...s, phase: ph('odpowiedz') }),
  },
];

const lesson: Lesson<State> = {
  id: '10.3', title: 'Spokojna linia czy szybki alarm — ile kosztuje gładkość?', part: 10, level: 'rdzeń', requires: ['1.16'], defaultSeed: DEFAULT_SEED_103,
  question: `Pulpit dyżurny pokazuje minutowy średni czas klatki w Arenie. Surowa linia skacze z minuty na minutę (odchylenie ok. ${fmtNum(NOISE_SD)} ms), więc dyżurni chcą ją wygładzić: wahania linii mają się mieścić w ±${fmtNum(2 * TARGET_SD)} ms (dwa odchylenia linii wygładzonej, czyli jej odchylenie najwyżej ${fmtNum(TARGET_SD)} ms). Jednocześnie pogorszenie o ${fmtNum(JUMP)} ms po złym wdrożeniu ma być widać jak najszybciej. **Średnia krocząca czy wygładzanie wykładnicze — i z jakim ustawieniem?**`,
  params: [
    { id: 'okno', label: 'okno (minuty)', kind: 'slider', default: W, min: 1, max: W_MAX, step: 1, format: (v) => minutes(v) },
    { id: 'spokoj', label: 'spokój (odchylenie linii, ms)', kind: 'slider', default: TARGET_SD, min: 0.12, max: 1, step: 0.01, format: (v) => fmtCalm(v) },
    { id: 'metoda', label: 'metoda', kind: 'choice', default: 'ma', options: [{ value: 'ma', label: `średnia krocząca ${fmtInt(W)}` }, { value: 'ew', label: `wykładnicze ${fmtAlpha(ALPHA)}` }] },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
