/**
 * Lekcja 5.13 — Próbkowanie w czasie: częstość i aliasing.
 * Karuzela 0,9 obrotu/s w Arenie, zapis kąta co Δt, odtwarzacz łączy próbki najkrótszą drogą.
 * Kroki 6–7: czas klatki z rytmem doczytu co 2 s, zapis punktowy i zagregowany (szum z ziarna).
 */
import { fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Color, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BASE_MS, DT_ASKED, DT_FREEZE, DT_GOOD, DT_LIMIT, DT_POINT, DT_SLIDER, DT_SYNC, FREQ, HELIX_SECONDS, PEAK_MS, PERIOD, STEP_ORDER, TURN,
  aliasHz, apparentFreq, apparentRev, drawNoise, faithful, frameValues, pointSamples, rangeOf, revPerSample, sampleTimes, windowAgg,
} from './model';
import { chartScene, dirWord, fDeg, fDt, fHz, fLim, fMs, fRev, fSpeed, helixScene, type ChartLine, type ChartDots } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** 0 = pytanie, 1…8 = po kroku. */
  phase: number;
  /** Szum czasu klatki (ms) dla kroków 6–7. */
  noise: Float64Array;
  /** Odstęp z suwaka w kroku 5. */
  dt5: number;
  /** Widok z góry (jak patrzy odtwarzacz). */
  top: boolean;
}

export const PREDICT_DIRECTION = '5.13-p-kierunek';

const setup = (env: Env): State => ({ phase: 0, noise: drawNoise(env), dt5: DT_SLIDER.default, top: false });

function sliderDt(env: Env): number {
  const v = env.params.odstep;
  return typeof v === 'number' && v >= DT_SLIDER.min && v <= DT_SLIDER.max ? Math.round(v * 100) / 100 : DT_SLIDER.default;
}
const topOf = (env: Env): boolean => env.params.gora === true || env.params.gora === 1;

/** Odstęp zapisu pokazany w danej fazie. */
export function dtOf(s: State): number {
  if (s.phase === 4) return DT_FREEZE;
  if (s.phase === 5) return s.dt5;
  if (s.phase >= 8) return DT_GOOD;
  return DT_ASKED;
}

// ───────────────────────────── wzory ─────────────────────────────

const t = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
/** Komplet wzorów dla odstępu: obrót między próbkami, w stopniach, najkrótsza droga, pozorna prędkość. */
export function rotationFormulas(dt: number, dtText: string = fDt(dt)): LiveFormula[] {
  const rev = revPerSample(FREQ, dt), whole = Math.round(rev - apparentRev(rev)), app = apparentRev(rev), speed = app / dt;
  const revS = Number(fRev(rev).replace(',', '.').replace('−', '-'));
  return [
    { result: t('obrót między próbkami (obroty)', rev, fRev(rev), 'probki'), expr: [t('częstotliwość (obroty/s)', FREQ, fHz(FREQ)), '×', t('odstęp zapisu (s)', dt, dtText)] },
    { result: t('obrót między próbkami (°)', revS * TURN, fDeg(revS * TURN)), expr: [t('obrót między próbkami (obroty)', rev, fRev(rev)), '×', t('stopni w obrocie', TURN, fmtInt(TURN))] },
    { result: t('najkrótsza droga (obroty)', app, fRev(app), 'odtworzenie'), expr: [t('obrót między próbkami', rev, fRev(rev)), '−', t('najbliższa liczba pełnych obrotów', whole, fmtInt(whole))],
      note: whole === 0 ? 'Najbliższa całość to 0: krótsza droga prowadzi w prawo.' : 'Odtwarzacz nie wie o pełnym obrocie pomiędzy próbkami, więc go odejmuje.' },
    { result: t('pozorna prędkość (obroty/s, minus = w lewo)', speed, fSpeed(speed), 'odtworzenie'), expr: [t('najkrótsza droga', app, fRev(app)), '/', t('odstęp zapisu (s)', dt, dtText)] },
  ];
}
const limitFormula = (): LiveFormula => ({
  result: t('największy odstęp (s)', DT_LIMIT, fLim(DT_LIMIT), 'granica'),
  expr: ['1 /', '(', t('dwa razy', 2, '2'), '×', t('częstotliwość (obroty/s)', FREQ, fHz(FREQ)), ')'],
  note: 'Odstęp musi być mniejszy: przy dokładnie tej wartości próbki leżą pół obrotu od siebie.',
});

// ───────────────────────────── czas klatki ─────────────────────────────

const valuesCache = new WeakMap<Float64Array, Float64Array>();
export function framesOf(s: State): Float64Array {
  let v = valuesCache.get(s.noise);
  if (!v) valuesCache.set(s.noise, (v = frameValues(s.noise)));
  return v;
}
const pairs = (pts: { t: number; v: number }[]): [number, number][] => pts.map((p) => [p.t, p.v]);
const shown1 = (x: number): number => Number(fMs(x).replace(',', '.').replace('−', '-'));

function frameChart(s: State): SceneSpec {
  const vals = framesOf(s), pt = pointSamples(vals, DT_POINT);
  const dense: [number, number][] = Array.from(vals, (v, i) => [i * 0.02, v]);
  const agg = s.phase >= 7;
  const lines: ChartLine[] = [{ key: 'gra', pts: dense, color: 'ink', width: 1, opacity: 0.55, tags: ['prawda'] },
    { key: 'punkt', pts: pairs(pt), color: agg ? 'muted' : 'orange', width: agg ? 1.5 : 3, tags: ['punkt'] }];
  const dots: ChartDots[] = [{ key: 'pt', pts: pairs(pt), color: agg ? 'muted' : 'orange', tags: ['punkt'], info: (i) => `zapis co ${fmtNum(DT_POINT)} s: ${fMs(pt[i].v)} ms` }];
  const legend: { key: string; text: string; color: Color }[] = [{ key: 'gra', text: 'czas klatki w grze', color: 'ink' }, { key: 'punkt', text: `zapis punktowy co ${fmtNum(DT_POINT)} s`, color: agg ? 'muted' : 'orange' }];
  if (!agg) {
    const sy = pointSamples(vals, DT_SYNC);
    lines.push({ key: 'sync', pts: pairs(sy), color: 'orangeSoft', width: 2, dashed: true, tags: ['sync'] });
    legend.push({ key: 'sync', text: `zapis punktowy co ${fmtNum(DT_SYNC)} s`, color: 'orangeSoft' });
  } else {
    const w = windowAgg(vals, DT_POINT);
    lines.push({ key: 'srednie', pts: w.map((a) => [a.t, a.mean]), color: 'blue', width: 3, tags: ['srednie'] },
      { key: 'maksima', pts: w.map((a) => [a.t, a.max]), color: 'orange', width: 3, tags: ['maksima'] });
    dots.push({ key: 'mx', pts: w.map((a) => [a.t, a.max]), color: 'orange', tags: ['maksima'], info: (i) => `maksimum okna ${fmtInt(i + 1)}: ${fMs(w[i].max)} ms` });
    legend.push({ key: 'srednie', text: `średnia z okna ${fmtNum(DT_POINT)} s`, color: 'blue' }, { key: 'maksima', text: `maksimum z okna ${fmtNum(DT_POINT)} s`, color: 'orange' });
  }
  return chartScene({ x: [0, 24], y: [14, 28], xTicks: 6, yTicks: 7, yFmt: (v) => fmtInt(v), yTitle: 'czas klatki [ms]', lines, dots, legend,
    caption: agg ? 'Zapis zagregowany: dla każdego okna średnia (niebieska) i maksimum (pomarańczowa).' : 'Cienka linia to czas każdej klatki w grze. Pomarańczowe — to, co zapisane.' });
}

// ───────────────────────────── widok ─────────────────────────────

function sceneAt(s: State, T: number = HELIX_SECONDS): SceneSpec {
  if (s.phase === 6 || s.phase === 7) return frameChart(s);
  if (s.phase <= 1) return helixScene({ f: FREQ, times: sampleTimes(DT_ASKED), T: 0, caption: 'Karuzela w Arenie. Znacznik na brzegu pokazuje kąt.' });
  const dt = dtOf(s);
  const ok = faithful(FREQ, dt);
  return helixScene({
    f: FREQ, times: sampleTimes(dt), T, samples: true, replay: s.phase >= 3, top: s.top,
    caption: s.phase === 2 ? `Pomarańczowe kulki: kąt zapisany co ${fDt(dt)} s. Pomarańczowy znacznik na karuzeli to odtworzenie.`
      : `Cienka helisa: karuzela w grze. Pomarańczowa: odtworzenie z próbek co ${s.phase === 4 ? fLim(dt) : fDt(dt)} s — ${ok ? 'wierne' : 'niewierne'}.`,
    emphasize: s.phase === 3 ? ['odtworzenie'] : undefined,
  });
}
const view = (s: State): SceneSpec => sceneAt(s);

// ───────────────────────────── predykcja ─────────────────────────────

const predictDirection: PredictTask = {
  kind: 'predykcja', id: PREDICT_DIRECTION, title: 'kierunek na odtworzeniu',
  prompt: 'Kąt karuzeli zapisujemy raz na sekundę. Odtwarzacz łączy kolejne zapisy najkrótszą drogą po okręgu. **Jak będzie się kręcić karuzela na odtworzeniu?**',
  input: { type: 'choice', options: [
    { id: 'prawo-tak-samo', text: `w prawo, ${fHz(FREQ)} obrotu/s` },
    { id: 'prawo-wolniej', text: 'w prawo, wolniej' },
    { id: 'lewo-wolno', text: 'w lewo, wolno' },
    { id: 'stoi', text: 'stoi' },
  ] },
  hints: ['Policz, gdzie jest znacznik po jednej sekundzie: ile obrotu zdążył zrobić?',
    `W sekundę karuzela robi ${fHz(FREQ)} obrotu — prawie pełny obrót. Która droga od starego do nowego położenia jest krótsza?`,
    `${fHz(FREQ)} obrotu = ${fDeg(FREQ * TURN)}° w prawo. Ta sama zmiana położenia to ${fDeg(FREQ * TURN)}° − ${fmtInt(TURN)}° = ${fDeg(FREQ * TURN - TURN)}°, czyli krótka droga w lewo.`],
  explanation: 'Odtwarzacz widzi tylko położenia w chwilach zapisu. Prawie pełny obrót w prawo wygląda jak mały krok w lewo.',
  reveal: (answer) => {
    const a = String(answer), v = apparentFreq(FREQ, DT_ASKED);
    const truthText = `w lewo, ${fSpeed(Math.abs(v))} obrotu/s`;
    if (a === 'lewo-wolno') return { truthText, verdict: 'trafione', comment: 'Tak: każda próbka leży trochę w lewo od poprzedniej, więc odtwarzacz rysuje powolny ruch w lewo.' };
    if (a === 'stoi') return { truthText, verdict: 'blisko', comment: `Prawie: ${fHz(FREQ)} obrotu to niemal pełny obrót, ale brakuje kawałka — i ten brak odtwarzacz pokazuje jako ruch w lewo.` };
    return { truthText, verdict: 'daleko', comment: 'Odtwarzacz nie wie, co działo się między zapisami. Widzi tylko, że znacznik jest trochę w lewo od poprzedniego położenia.' };
  },
  samples: { correct: 'lewo-wolno', wrong: 'prawo-tak-samo' },
};

// ───────────────────────────── kroki ─────────────────────────────

const askedSpeed = apparentFreq(FREQ, DT_ASKED);
const point = (s: State) => rangeOf(pointSamples(framesOf(s), DT_POINT).map((p) => p.v));

const steps: Array<Step<State>> = [
  {
    id: 'karuzela', title: 'Karuzela w grze',
    what: `Karuzela w Arenie kręci się w prawo: ${fHz(FREQ)} obrotu na sekundę. Tę liczbę nazywamy [[częstotliwość|częstotliwością]] (frequency): ile pełnych cykli przypada na sekundę. Jednostka to herc (Hz). Jeden obrót trwa 1 / ${fHz(FREQ)} = ${fLim(1 / FREQ)} s.`,
    why: 'Nazywamy prędkość zmiany, której szukamy w danych. Za chwilę porównamy ją z tym, jak często zapisujemy kąt.',
    formulas: () => [{ result: t('czas jednego obrotu (s)', 1 / FREQ, fLim(1 / FREQ)), expr: ['1 /', t('częstotliwość (obroty/s)', FREQ, fHz(FREQ))] }],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'zapis-1', title: 'Zapis co sekundę', predict: predictDirection, controls: ['gora'],
    what: () => {
      const rev = revPerSample(FREQ, DT_ASKED), app = apparentRev(rev);
      return `Zapisujemy kąt co ${fDt(DT_ASKED)} s. Między dwiema [[próbka|próbkami]] karuzela robi ${fHz(FREQ)} × ${fDt(DT_ASKED)} = ${fRev(rev)} obrotu, czyli ${fDeg(rev * TURN)}° w prawo. Najkrótsza droga do tego samego miejsca to ${fDeg(rev * TURN)}° − ${fmtInt(TURN)}° = ${fDeg(app * TURN)}°. Odtwarzacz rysuje więc ruch w lewo: ${fRev(app)} / ${fDt(DT_ASKED)} = ${fSpeed(askedSpeed)} obrotu na sekundę.`;
    },
    why: 'Odtwarzacz widzi tylko próbki i wybiera najkrótszą drogę. Nie ma skąd wiedzieć o prawie pełnym obrocie pomiędzy nimi. Kod robi dokładnie to, co powinien.',
    formulas: () => rotationFormulas(DT_ASKED),
    apply: (s, env) => ({ ...s, phase: 2, top: topOf(env) }),
    animate: {
      duration: 6, lead: 'Karuzela kręci się, a raz na sekundę zapisujemy kąt znacznika.',
      frame: (prev, next, tt) => (tt <= 0 ? view(prev) : tt >= 1 ? view(next) : sceneAt(next, HELIX_SECONDS * tt)),
    },
  },
  {
    id: 'helisa', title: 'Helisa czasu', controls: ['gora'],
    what: () => {
      const truthTurns = FREQ * HELIX_SECONDS, repTurns = askedSpeed * HELIX_SECONDS;
      return `Łączymy kulki tak, jak odtwarzacz: najkrótszą drogą. Pomarańczowa helisa skręca w lewo. W ${fmtInt(HELIX_SECONDS)} s liczba obrotów prawdziwej helisy to ${fHz(FREQ)} × ${fmtInt(HELIX_SECONDS)} = ${fmtNum(truthTurns, 1)}, a odtworzenia ${fSpeed(askedSpeed)} × ${fmtInt(HELIX_SECONDS)} = ${fmtNum(repTurns, 1)} (minus = w lewo): ${krotnie(truthTurns / Math.abs(repTurns))} mniej i w przeciwną stronę. Szybka zmiana zapisana za rzadko udaje wolniejszą: to [[aliasing]] (aliasing). Ile próbek zapisujemy na sekundę, mówi [[częstość próbkowania]] (sampling rate): tu 1 / ${fDt(DT_ASKED)} = ${fRev(1 / DT_ASKED)} Hz.`;
    },
    why: 'Skręt helisy to kierunek i prędkość obrotu. Z góry (przełącznik „Widok z góry”) widać tylko punkty na okręgu i nie wiadomo, w którą stronę idą. Dopiero helisa pokazuje, że odtworzenie wynika z samych próbek, a nie z błędu w kodzie.',
    formulas: () => [
      { result: t('częstość próbkowania (Hz)', 1 / DT_ASKED, fRev(1 / DT_ASKED)), expr: ['1 /', t('odstęp zapisu (s)', DT_ASKED, fDt(DT_ASKED))] },
      { result: t(`obroty odtworzenia w ${fmtInt(HELIX_SECONDS)} s`, askedSpeed * HELIX_SECONDS, fmtNum(askedSpeed * HELIX_SECONDS, 1), 'odtworzenie'), expr: [t('pozorna prędkość (obroty/s)', askedSpeed, fSpeed(askedSpeed)), '×', t('sekund na helisie', HELIX_SECONDS, fmtInt(HELIX_SECONDS))] },
    ],
    apply: (s, env) => ({ ...s, phase: 3, top: topOf(env) }),
  },
  {
    id: 'zapis-stoi', title: 'Zapis co jeden obrót', controls: ['gora'],
    what: () => {
      const rev = revPerSample(FREQ, DT_FREEZE);
      return `Zapisujemy co ${fLim(DT_FREEZE)} s, czyli dokładnie co jeden obrót. Między próbkami karuzela robi ${fHz(FREQ)} × ${fLim(DT_FREEZE)} = ${fRev(rev)} obrotu. Każda próbka trafia w to samo miejsce, więc na odtworzeniu karuzela stoi. Pomarańczowa linia biegnie prosto w górę.`;
    },
    why: `Zapis zgodny z rytmem „zamraża” ruch. To ta sama mechanika co w lekcji 5.4, gdzie krok zapisu był równy okresowi rytmu silnika: próbki zawsze trafiają w tę samą fazę. Następny krok szuka odstępu, przy którym odtworzenie jest wierne.`,
    formulas: () => rotationFormulas(DT_FREEZE, fLim(DT_FREEZE)),
    apply: (s, env) => ({ ...s, phase: 4, top: topOf(env) }),
  },
  {
    id: 'regula', title: 'Reguła dwóch razy', controls: ['odstep', 'gora'],
    what: (s) => {
      const dt = s.dt5, rev = revPerSample(FREQ, dt), app = apparentRev(rev), v = app / dt, ok = faithful(FREQ, dt);
      return `Suwakiem „Odstęp zapisu” zmieniasz odstęp. Teraz ${fDt(dt)} s: obrót między próbkami ${fHz(FREQ)} × ${fDt(dt)} = ${fRev(rev)} obrotu. Odtworzenie ${v === 0 ? 'stoi' : `kręci się ${dirWord(v)} z prędkością ${fSpeed(Math.abs(v))} obrotu/s`} — ${ok ? 'wiernie' : 'niewiernie'}. Wierność wraca, gdy obrót między próbkami jest mniejszy niż pół obrotu. Stąd największy odstęp: 1 / (2 × ${fHz(FREQ)}) = ${fLim(DT_LIMIT)} s. To [[reguła Nyquista]] (Nyquist criterion): próbkuj ponad dwa razy częściej, niż powtarza się najszybsza zmiana, którą chcesz zobaczyć.`;
    },
    why: 'Poniżej pół obrotu krótsza droga prowadzi w prawo, więc odtwarzacz wybiera właściwą. Między pół a całym obrotem krótsza jest droga w lewo. Powyżej całego obrotu odtwarzacz gubi pełne obroty i pokazuje ruch wolniejszy: raz w prawo, raz w lewo. Granica daje liczbę do konfiguracji zapisu: odstęp mniejszy niż połowa czasu jednego obrotu.',
    formulas: (s) => [...rotationFormulas(s.dt5), limitFormula()],
    apply: (s, env) => ({ ...s, phase: 5, dt5: sliderDt(env), top: topOf(env) }),
  },
  {
    id: 'czas-klatki', title: 'To samo w czasie klatki',
    what: (s) => {
      const r = point(s), fr = 1 / PERIOD, fs = 1 / DT_POINT, a = aliasHz(PERIOD, DT_POINT);
      return `Płaski wykres: czas klatki w Arenie z doczytem zasobów co ${fmtInt(PERIOD)} s, czyli ${fHz(fr)} Hz. Cienka linia to [[szereg czasowy]] wszystkich klatek. Zapis punktowy co ${fmtNum(DT_POINT)} s skacze w tym losowaniu od ${fMs(r.lo)} do ${fMs(r.hi)} ms i tworzy falę, której w grze nie ma. Częstość próbkowania to 1 / ${fmtNum(DT_POINT)} = ${fRev(fs)} Hz, a pozorna częstotliwość ${fRev(fs)} − ${fHz(fr)} = ${fRev(a)} Hz, czyli fala co 1 / ${fRev(a)} = ${fmtNum(1 / a, 1)} s. Zapis co ${fmtInt(DT_SYNC)} s trafia zawsze w tę samą fazę rytmu i daje linię płaską poza szumem.`;
    },
    why: `Aliasing tworzy fałszywe rytmy w wykresach wydajności. Ktoś zobaczy falę co ${fmtNum(1 / aliasHz(PERIOD, DT_POINT), 1)} s i zacznie szukać jej przyczyny. Zapis co ${fmtInt(DT_SYNC)} s ukrywa doczyt całkiem albo pokazuje go wszędzie — zależnie od fazy. Następny krok pokazuje, jak zapisywać, żeby szczyty nie znikały.`,
    formulas: () => {
      const fr = 1 / PERIOD, fs = 1 / DT_POINT, a = aliasHz(PERIOD, DT_POINT);
      const fsS = Number(fRev(fs).replace(',', '.')), aS = Number(fRev(a).replace(',', '.'));
      return [
        { result: t('częstość próbkowania (Hz)', fs, fRev(fs), 'punkt'), expr: ['1 /', t('odstęp zapisu (s)', DT_POINT, fmtNum(DT_POINT))] },
        { result: t('pozorna częstotliwość (Hz)', a, fRev(a), 'punkt'), expr: [t('częstość próbkowania', fsS, fRev(fs)), '−', t('częstotliwość rytmu (Hz)', fr, fHz(fr))],
          note: 'Pozorna częstotliwość to odległość częstotliwości rytmu od najbliższej wielokrotności częstości próbkowania (tu jednej).' },
        { result: t('okres fałszywej fali (s)', 1 / a, fmtNum(1 / a, 1), 'punkt'), expr: ['1 /', t('pozorna częstotliwość', aS, fRev(a))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'zagregowany', title: 'Zapis zagregowany',
    what: (s) => {
      const w = windowAgg(framesOf(s), DT_POINT), mx = rangeOf(w.map((a) => a.max)), mn = rangeOf(w.map((a) => a.mean)), r = point(s);
      return `Zamiast jednej klatki co ${fmtNum(DT_POINT)} s zapisujemy średnią i maksimum z całego okna ${fmtNum(DT_POINT)} s. To [[zapis zagregowany]] (aggregated logging). Doczyt trwa tu ok. ${fmtNum(PERIOD / 2)} s z każdych ${fmtNum(PERIOD)} s, więc każde okno ${fmtNum(DT_POINT)} s zahacza o któryś szczyt: maksima w tym losowaniu leżą od ${fMs(mx.lo)} do ${fMs(mx.hi)} ms i żaden szczyt nie ginie. Średnie wahają się od ${fMs(mn.lo)} do ${fMs(mn.hi)} ms, a zapis punktowy od ${fMs(r.lo)} do ${fMs(r.hi)} ms.`;
    },
    why: `Szybkich zmian nie da się „pominąć” rzadszym zapisem — wracają jako fałszywy rytm. Trzeba je streścić przed zapisem: maksimum zachowuje szczyty, średnia zostawia mały ślad wahań, bo okno ${fmtNum(DT_POINT)} s nie mieści całkowitej liczby okresów ${fmtInt(PERIOD)} s.`,
    formulas: (s) => {
      const w = windowAgg(framesOf(s), DT_POINT), mx = rangeOf(w.map((a) => a.max)), mn = rangeOf(w.map((a) => a.mean)), r = point(s);
      const sp = (lo: number, hi: number, label: string, tag: string): LiveFormula => ({
        result: t(label, shown1(hi) - shown1(lo), fMs(shown1(hi) - shown1(lo)), tag),
        expr: [t('największa wartość', hi, fMs(hi), tag), '−', t('najmniejsza wartość', lo, fMs(lo), tag)],
      });
      return [
        sp(r.lo, r.hi, 'wahania zapisu punktowego (ms)', 'punkt'),
        sp(mn.lo, mn.hi, 'wahania średnich z okien (ms)', 'srednie'),
        { result: t('najniższe maksimum ponad poziom bez doczytu (ms)', shown1(mx.lo) - BASE_MS, fMs(shown1(mx.lo) - BASE_MS), 'maksima'),
          expr: [t('najniższe maksimum okna', mx.lo, fMs(mx.lo), 'maksima'), '−', t('poziom bez doczytu', BASE_MS, fmtInt(BASE_MS))],
          note: `Szczyt doczytu ma ${fmtInt(PEAK_MS)} ms ponad poziom bez doczytu (plus szum).` },
      ];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['gora'],
    what: () => {
      const rev = revPerSample(FREQ, DT_GOOD);
      return `Kod odtwarzania jest w porządku. Zapis co ${fDt(DT_ASKED)} s nie nadąża za karuzelą: przy ${fHz(FREQ)} Hz odstęp musi być mniejszy niż ${fLim(DT_LIMIT)} s. Na scenie zapis co ${fDt(DT_GOOD)} s: między próbkami ${fHz(FREQ)} × ${fDt(DT_GOOD)} = ${fRev(rev)} obrotu, mniej niż pół, więc odtworzenie kręci się w prawo z prędkością ${fSpeed(apparentFreq(FREQ, DT_GOOD))} obrotu/s, jak w grze. Druga droga: zapisywać też prędkość obrotu, wtedy odtwarzacz zna kierunek. Dla wykresów wydajności — okna z maksimum i średnią.`;
    },
    why: 'To decyzja dla zgłoszenia (zamknąć jako „nie błąd kodu”, zmienić zapis) i dla konfiguracji telemetrii: najpierw ustal najszybszą zmianę, którą chcesz widzieć, potem odstęp mniejszy niż połowa jej okresu.',
    formulas: () => [...rotationFormulas(DT_GOOD), limitFormula()],
    apply: (s, env) => ({ ...s, phase: 8, top: topOf(env) }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 5.13: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

/** Ziarno: szum czasu klatki (kroki 6–7). Zdania zależne od szumu są liczone z danych. */
export const DEFAULT_SEED_5_13 = 13;

const lesson: Lesson<State> = {
  id: '5.13',
  title: 'Dlaczego na odtworzeniu karuzela kręci się wstecz?',
  part: 5,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_5_13,
  question: `W Arenie stoi obrotowa karuzela: w grze kręci się w prawo, ${fHz(FREQ)} obrotu na sekundę. Odtworzenie sesji (replay) z telemetrii zapisywanej co ${fDt(DT_ASKED)} s pokazuje karuzelę, która kręci się zupełnie inaczej niż w grze. Zgłoszono błąd w kodzie odtwarzania. **Czy to błąd kodu? I jak rzadko wolno zapisywać kąt karuzeli, żeby odtworzenie było wierne?**`,
  params: [
    { id: 'odstep', label: 'Odstęp zapisu', help: 'Co ile sekund zapisujemy kąt karuzeli.', kind: 'slider', default: DT_SLIDER.default, min: DT_SLIDER.min, max: DT_SLIDER.max, step: DT_SLIDER.step, format: (v) => `${fDt(v)} s` },
    { id: 'gora', label: 'Widok z góry', help: 'Tak widzi karuzelę odtwarzacz: same punkty na okręgu.', kind: 'toggle', default: false },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
