import { fmtInt, fmtNum } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  DT_POINT, DT_SLIDER, DT_TASK, FREQ, PERIOD, TURN, aliasHz, apparentFreq, apparentRev, drawNoise, faithful, frameValues, hundredths,
  rarestFaithful, revPerSample, sampleTimes, sliderVerdicts,
} from './model';
import { chartScene, fDeg, fDt, fHz, fLim, fRev, fSpeed, turnsChart } from './scene';

// ───────────────────────────── 1. manipulacja: najrzadszy wierny zapis ─────────────────────────────

const RAREST = rarestFaithful();
interface Z1State { dt: number; verdicts: { dt100: number; ok: boolean }[] }
function z1Status(dt: number): string {
  const rev = revPerSample(FREQ, dt), v = apparentFreq(FREQ, dt);
  const how = faithful(FREQ, dt) ? 'wiernie' : v < 0 ? 'wstecz' : v === 0 ? 'stoi' : 'w prawo, ale za wolno';
  return `obrót między próbkami: ${fDeg(rev * TURN)}° — ${how}`;
}
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '5.13-z1', title: 'Najrzadszy wierny zapis',
  prompt: `Karuzela kręci się w prawo z częstotliwością ${fHz(FREQ)} Hz, odtwarzacz łączy próbki najkrótszą drogą. **Ustaw najrzadszy zapis (największy odstęp), przy którym odtworzenie kręci się w tę samą stronę i z tą samą prędkością co w grze.**`,
  demo: {
    params: [{ id: 'odstep', label: 'Odstęp zapisu', kind: 'slider', default: DT_SLIDER.default, min: DT_SLIDER.min, max: DT_SLIDER.max, step: DT_SLIDER.step, format: (v) => `${fDt(v)} s` }],
    init: (env) => ({ dt: hundredths(typeof env.params.odstep === 'number' ? env.params.odstep : DT_SLIDER.default) / 100, verdicts: sliderVerdicts() }),
    view: (s: Z1State) => turnsChart(FREQ, sampleTimes(s.dt), { replay: true, caption: `Przerywana: karuzela w grze. Pomarańczowa: odtworzenie z zapisu co ${fDt(s.dt)} s.` }),
    readouts: (s: Z1State) => [{ label: 'obrót między próbkami', text: `${fDeg(revPerSample(FREQ, s.dt) * TURN)}°` }],
  },
  check: (state) => {
    const s = state as Z1State;
    const best = Math.max(...s.verdicts.filter((v) => v.ok).map((v) => v.dt100));
    const d = hundredths(s.dt), ok = d === best;
    const tail = ok ? '' : faithful(FREQ, s.dt) ? '. Wiernie, ale da się rzadziej.' : '';
    return { ok, status: z1Status(s.dt) + tail };
  },
  hints: [
    'Odtwarzacz wybiera krótszą drogę po okręgu. Kiedy krótsza jest ta zła?',
    'Obrót między próbkami musi być mniejszy niż pół obrotu, czyli 180°.',
    `największy odstęp = 0,5 / ${fHz(FREQ)} = ${fLim(0.5 / FREQ)} s; najbliższa nastawa suwaka poniżej to ${fDt(RAREST)} s (${fHz(FREQ)} × ${fDt(RAREST)} × ${fmtInt(TURN)} = ${fDeg(FREQ * RAREST * TURN)}°).`,
  ],
  explanation: `Przy ${fDt(RAREST)} s obrót między próbkami to ${fDeg(FREQ * RAREST * TURN)}°, mniej niż pół obrotu — krótsza droga prowadzi w prawo. Już przy ${fDt(RAREST + 0.01)} s to ${fDeg(FREQ * (RAREST + 0.01) * TURN)}°: krótsza droga prowadzi w lewo i odtworzenie kręci się wstecz.`,
  samples: { correct: { odstep: RAREST }, wrong: { odstep: RAREST + 0.01 } },
};

// ───────────────────────────── 2. liczbowe: zapis co 0,8 s ─────────────────────────────

const REV2 = revPerSample(FREQ, DT_TASK), APP2 = apparentRev(REV2), V2 = apparentFreq(FREQ, DT_TASK), WHOLE2 = Math.round(REV2 - APP2);
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.13-z2', title: 'Prędkość na odtworzeniu', unit: 'obrotu/s',
  prompt: `Karuzela kręci się w prawo z częstotliwością ${fHz(FREQ)} Hz. Kąt zapisujemy co ${fDt(DT_TASK)} s, odtwarzacz łączy próbki najkrótszą drogą. **Z jaką prędkością (obroty na sekundę, minus = w lewo) kręci się karuzela na odtworzeniu?**`,
  answer: V2, tolerance: 0.01, answerText: `${fSpeed(V2)} obrotu/s`,
  mistakes: [
    { value: FREQ, message: 'To prędkość karuzeli w grze. Odtwarzacz widzi tylko próbki i nie wie o pełnych obrotach między nimi.' },
    { value: APP2, message: 'To pozorny obrót na jedną próbkę. Prędkość to obrót na sekundę: brakuje dzielenia przez odstęp.' },
    { value: -V2, message: 'Dobra liczba, zły kierunek: najkrótsza droga prowadzi tu w lewo, więc wynik ma znak minus.' },
  ],
  hints: [
    'Najpierw policz, ile obrotu karuzela robi między dwiema próbkami.',
    `Między próbkami: ${fHz(FREQ)} × ${fDt(DT_TASK)} = ${fRev(REV2)} obrotu. Teraz odejmij najbliższą liczbę pełnych obrotów.`,
    `${fRev(REV2)} − ${fmtInt(WHOLE2)} = ${fRev(APP2)} obrotu na próbkę; ${fRev(APP2)} / ${fDt(DT_TASK)} = ${fSpeed(V2)} obrotu/s.`,
  ],
  solution: [
    `obrót między próbkami = częstotliwość × odstęp = ${fHz(FREQ)} × ${fDt(DT_TASK)} = ${fRev(REV2)} obrotu`,
    `najkrótsza droga = obrót − najbliższa liczba pełnych obrotów = ${fRev(REV2)} − ${fmtInt(WHOLE2)} = ${fRev(APP2)} obrotu`,
    `pozorna prędkość = najkrótsza droga / odstęp = ${fRev(APP2)} / ${fDt(DT_TASK)} = ${fSpeed(V2)} obrotu/s (w lewo)`,
  ],
  explanation: `${fRev(REV2)} obrotu to więcej niż pół, więc krótsza droga do tego samego miejsca prowadzi w lewo. Odtworzenie kręci się wstecz, wolniej niż karuzela w grze.`,
  demo: { params: [], init: () => ({}), view: () => turnsChart(FREQ, sampleTimes(DT_TASK), { caption: `Przerywana: karuzela w grze. Kulki: kąt zapisany co ${fDt(DT_TASK)} s.` }) },
  samples: { correct: fSpeed(V2), wrong: fSpeed(-V2) },
};

// ───────────────────────────── 3. predykcja: rytm na wykresie ─────────────────────────────

const ALIAS_PERIOD = 1 / aliasHz(PERIOD, DT_POINT);
const z3: PredictTask = {
  kind: 'predykcja', id: '5.13-z3', title: 'Rytm na wykresie',
  prompt: `Doczyt zasobów podnosi czas klatki co ${fmtInt(PERIOD)} s. Zapisujemy czas klatki punktowo co ${fmtNum(DT_POINT)} s (kulki na osi pokazują chwile zapisu). **Co ile sekund będzie się powtarzał rytm na wykresie z zapisu?**`,
  input: { type: 'number', min: 0, max: 30, step: 0.5, unit: 's' },
  hints: [
    'Sprawdź, w którym miejscu rytmu wypada kolejna próbka: każda przesuwa się o tyle samo.',
    `Częstotliwość rytmu: 1 / ${fmtInt(PERIOD)} = ${fHz(1 / PERIOD)} Hz. Częstość próbkowania: 1 / ${fmtNum(DT_POINT)} = ${fRev(1 / DT_POINT)} Hz. Pozorna częstotliwość to ich różnica.`,
    `${fRev(1 / DT_POINT)} − ${fHz(1 / PERIOD)} = ${fRev(aliasHz(PERIOD, DT_POINT))} Hz; okres = 1 / ${fRev(aliasHz(PERIOD, DT_POINT))} = ${fmtNum(ALIAS_PERIOD, 1)} s.`,
  ],
  explanation: `Każda próbka wypada ${fmtNum(DT_POINT)} s później, czyli o ${fmtNum(PERIOD - DT_POINT)} s wcześniej w rytmie niż poprzednia. Po ${fmtNum(ALIAS_PERIOD, 1)} s (${fmtInt(ALIAS_PERIOD / DT_POINT)} próbkach) wraca do tej samej fazy.`,
  reveal: (answer) => {
    const g = Number(answer), truthText = `${fmtNum(ALIAS_PERIOD, 1)} s`;
    if (Math.abs(g - ALIAS_PERIOD) <= 0.25) return { truthText, verdict: 'trafione', comment: 'Tak: fałszywa fala ma okres dłuższy niż prawdziwy rytm i niż odstęp zapisu.' };
    if (Math.abs(g - PERIOD) <= 0.25) return { truthText, verdict: 'daleko', comment: `To prawdziwy rytm w grze. Zapis co ${fmtNum(DT_POINT)} s go nie widzi, tylko jego przesunięty cień.` };
    if (Math.abs(g - DT_POINT) <= 0.25) return { truthText, verdict: 'daleko', comment: 'To odstęp zapisu, nie rytm na wykresie. Rytm wynika z tego, jak próbki przesuwają się względem doczytu.' };
    if (Math.abs(g - ALIAS_PERIOD) <= 1.5) return { truthText, verdict: 'blisko', comment: 'Blisko: dobry kierunek, rachunek niedokładny. Policz różnicę częstotliwości i odwróć ją.' };
    return { truthText, verdict: 'daleko', comment: 'Pozorna częstotliwość to różnica częstości próbkowania i częstotliwości rytmu; okres to 1 przez nią.' };
  },
  demo: {
    params: [],
    init: (env) => ({ values: frameValues(drawNoise(env)) }),
    view: (s: { values: Float64Array }) => chartScene({
      x: [0, 24], y: [14, 28], xTicks: 6, yTicks: 7, yFmt: (v) => fmtInt(v), yTitle: 'czas klatki [ms]',
      lines: [{ key: 'gra', pts: Array.from(s.values, (v, i) => [i * 0.02, v] as [number, number]), color: 'ink', width: 1, opacity: 0.6, tags: ['prawda'] }],
      dots: [{ key: 'c', pts: Array.from({ length: Math.floor(24 / DT_POINT) }, (_, k) => [(k + 1) * DT_POINT, 14] as [number, number]), color: 'orange', tags: ['chwile'] }],
      legend: [{ key: 'gra', text: 'czas klatki w grze', color: 'ink' }, { key: 'chwile', text: `chwile zapisu co ${fmtNum(DT_POINT)} s`, color: 'orange' }],
      caption: 'Kulki na dole to tylko chwile zapisu, bez wartości.',
    }),
  },
  samples: { correct: ALIAS_PERIOD, wrong: PERIOD },
};

// ───────────────────────────── 4. wybór: przycięcia na wykresie minutowym ─────────────────────────────

const FPS = 60, WIN_AVG = 2, EVERY = 30;
const z4: ChoiceTask = {
  kind: 'wybor', id: '5.13-z4', title: 'Jak zapisać przycięcia',
  prompt: `Gra działa w ok. ${fmtInt(FPS)} klatkach na sekundę. Chcemy widzieć na wykresie minutowym przycięcia czasu klatki: szczyty trwające 1–3 klatki. **Jaki zapis wybrać?**`,
  options: [
    { id: 'agregat', text: 'co sekundę maksimum i średnia z całej sekundy', correct: true, why: 'Maksimum z okna łapie każdy szczyt, choćby trwał jedną klatkę. Średnia z tego samego okna daje ogólny poziom i mocno tłumi fałszywe rytmy.' },
    { id: 'jedna', text: 'co sekundę czas jednej klatki', correct: false, why: `Kusi, bo zapis co sekundę wystarczy dla wykresu minutowego. Ale szczyt trwa 1–3 klatki z ${fmtInt(FPS)} w sekundzie — jedna zapisana klatka trafi w niego rzadko.` },
    { id: 'co30', text: `co ${fmtInt(EVERY)}. klatkę`, correct: false, why: `Kusi, bo to ${fmtInt(FPS / EVERY)} zapisy na sekundę. Ale to nadal pojedyncze klatki: krótkie szczyty zwykle przepadają, a rytm silnika zgodny z krokiem daje zawsze tę samą fazę (lekcja 5.4).` },
    { id: 'avg2', text: `co ${fmtInt(WIN_AVG)} s średnia z okna`, correct: false, why: `Kusi, bo to zapis zagregowany. Ale średnia z ${fmtInt(FPS * WIN_AVG)} klatek rozmywa szczyt: jedna przycięta klatka zmienia ją o 1 / ${fmtInt(FPS * WIN_AVG)} swojego nadmiaru.` },
  ],
  hints: [
    'Szczyt trwa 1–3 klatki. Który zapis w ogóle ma szansę go zobaczyć?',
    'Pojedyncza klatka co jakiś czas trafia w szczyt rzadko. Średnia z wielu klatek go rozmywa.',
    'Potrzebna jest wielkość z całego okna, która nie maleje od krótkiego szczytu: maksimum. Średnia obok daje ogólny poziom.',
  ],
  explanation: 'Zapis zagregowany z maksimum widzi każdy krótki szczyt, a średnia z tego samego okna mówi, jak wyglądała typowa klatka.',
  samples: { correct: ['agregat'], wrong: ['jedna'] },
};

// ───────────────────────────── 5. znajdź błąd: kołysanie kamery ─────────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.13-z5', title: 'Rytm rozglądania się',
  context: 'Analityk przegląda wykres prędkości obrotu kamery graczy w Arenie.',
  prompt: 'Które fragmenty rozumowania są błędne?',
  segments: [
    { id: 's1', text: 'Zapisujemy prędkość obrotu kamery gracza co 1 s,', isError: false, why: 'To opis zapisu — fakt.' },
    { id: 's2', text: 'na wykresie widać wolne kołysanie co 8 s,', isError: false, why: 'To opis wykresu — fakt.' },
    { id: 's3', text: 'więc gracze rytmicznie rozglądają się co 8 s', isError: true, why: 'Prędkość obrotu kamery zmienia się wiele razy na sekundę. Przy zapisie co 1 s tak szybkie zmiany mogą wytworzyć pozorny, wolny rytm (aliasing). Trzeba sprawdzić na gęstszym zapisie albo zapisać średnią z okna.' },
    { id: 's4', text: 'i warto dodać w Arenie bodziec co 8 s.', isError: true, why: 'Decyzja oparta na rytmie, który może nie istnieć. Najpierw trzeba potwierdzić, że kołysanie jest w grze, a nie w sposobie zapisu.' },
  ],
  correctReasoning: 'Zapis co 1 s pokazuje kołysanie co 8 s. Ruchy kamery bywają dużo szybsze niż 0,5 Hz, więc to może być aliasing. Zanim uznamy rytm za prawdziwy, sprawdzamy go na gęstszym zapisie (np. co klatkę na kilku sesjach) albo na średniej z okna 1 s.',
  hints: [
    'Które fragmenty opisują dane, a które z nich wnioskują?',
    'Jak szybko gracz może obracać kamerę? Czy zapis co 1 s nadąża za taką zmianą?',
    'Błędne są fragmenty 3 i 4: rytm co 8 s może być pozorny (aliasing), a decyzja stoi na tym wniosku.',
  ],
  explanation: 'Wolny rytm w rzadkim zapisie szybkiej wielkości to klasyczny objaw aliasingu. Najpierw gęstszy zapis albo zapis zagregowany, potem wnioski.',
  samples: { correct: ['s3', 's4'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
