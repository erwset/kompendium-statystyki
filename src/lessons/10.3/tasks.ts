// Lekcja 10.3 — zadania.
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, FindErrorTask, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ALPHA, DEADLINE_90, N_MIN, TARGET_SD, W, W_MAX, alphaForWindow, calm, delayTo, meanLag, noiseSim, type Kind } from './model';
import { CAM_FLAT, FLAT_PANEL, fmtAlpha, fmtCalm, fmtLag, legend, stepPanel } from './scene';

// ───────────── zadanie 1: kompromis ─────────────
interface PickState { kind: Kind; param: number }
const pick = (s: PickState): { c: number; d90: number } => ({ c: calm(s.kind, s.param), d90: delayTo(s.kind, s.param, 0.9) });
/** Wszystkie okna (1–64) spełniające oba warunki — do wskazówek i testu. */
export const GOOD_WINDOWS = Array.from({ length: W_MAX }, (_, i) => i + 1).filter((w) => calm('ma', w) <= TARGET_SD + 1e-12 && delayTo('ma', w, 0.9) <= DEADLINE_90);
const pickDemo: Demo<PickState> = {
  params: [
    { id: 'metoda', label: 'metoda', kind: 'choice', default: 'ew', options: [{ value: 'ma', label: 'średnia krocząca' }, { value: 'ew', label: 'wykładnicze' }] },
    { id: 'okno', label: 'okno (minuty)', kind: 'slider', default: 8, min: 1, max: W_MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'alfa', label: 'α', kind: 'slider', default: 0.3, min: 0.01, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  ],
  init: (env) => {
    const kind: Kind = env.params.metoda === 'ma' ? 'ma' : 'ew';
    return { kind, param: kind === 'ma' ? Math.round(Number(env.params.okno ?? 8)) : Math.round(Number(env.params.alfa ?? 0.3) * 100) / 100 };
  },
  view: (s) => ({
    camera: CAM_FLAT,
    actors: [
      ...stepPanel([{ kind: s.kind, param: s.param, marks: [Math.min(30, pick(s).d90)] }], FLAT_PANEL, { deadline: DEADLINE_90 }),
      legend([{ text: s.kind === 'ma' ? `średnia krocząca ${fmtInt(s.param)}` : `wykładnicze α ${fmtFixed(s.param, 2)}`, color: s.kind === 'ma' ? 'blue' : 'orange' }, { text: `termin: ${fmtInt(DEADLINE_90)} min`, color: 'highlight' }], -8.6, 5.5),
    ],
    caption: 'Odpowiedź na skok wybranej metody. Kropka: pierwsza minuta z co najmniej 90% skoku; pionowa przerywana: termin raportu.',
  }),
  readouts: (s) => {
    const { c, d90 } = pick(s);
    return [
      { label: 'odchylenie linii (spokój)', text: `${fmtCalm(c)} ms`, value: c, strong: true },
      { label: '90% skoku', text: `po ${fmtInt(d90)} min`, value: d90 },
    ];
  },
};
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '10.3-z1', title: 'Spokojnie i na czas',
  prompt: `Raport ma pokazywać pełną zmianę poziomu szybko: odchylenie linii najwyżej ${fmtNum(TARGET_SD)} ms (przy odchyleniu surowym 1 ms) i co najmniej 90% skoku widoczne najpóźniej ${fmtInt(DEADLINE_90)} minut po zmianie. **Ustaw metodę i jej parametr.**`,
  demo: pickDemo,
  check: (state) => {
    const s = state as PickState, { c, d90 } = pick(s), okCalm = c <= TARGET_SD + 1e-12, okTime = d90 <= DEADLINE_90;
    const tail = s.kind === 'ew' && okCalm && !okTime ? ' Ta metoda ma długi ogon — 90% przychodzi za późno.' : '';
    return { ok: okCalm && okTime, status: `Spokój ${fmtCalm(c)} (wymagane ≤ ${fmtNum(TARGET_SD)}), 90% skoku po ${fmtInt(d90)} min (wymagane ≤ ${fmtInt(DEADLINE_90)}).${tail}` };
  },
  hints: [
    `Spokój ${fmtNum(TARGET_SD)} to w średniej kroczącej okno co najmniej ${fmtInt(GOOD_WINDOWS[0])}.`,
    'Średnia krocząca kończy odpowiedź po (okno − 1) minutach, a 90% pokazuje po ok. 0,9 × okno. Wykładnicze o tym samym spokoju ma długi ogon.',
    `Okna ${fmtInt(GOOD_WINDOWS[0])}–${fmtInt(GOOD_WINDOWS[GOOD_WINDOWS.length - 1])} spełniają oba warunki; okno ${fmtInt(GOOD_WINDOWS[GOOD_WINDOWS.length - 1] + 1)} już nie (90% po ${fmtInt(delayTo('ma', GOOD_WINDOWS[GOOD_WINDOWS.length - 1] + 1, 0.9))} minutach). Wykładnicze przy α ≤ ${fmtAlpha(ALPHA)} potrzebuje do 90% co najmniej ${fmtInt(delayTo('ew', ALPHA, 0.9))} minut.`,
  ],
  explanation: `Pasuje tylko średnia krocząca z ${fmtInt(GOOD_WINDOWS[0])}–${fmtInt(GOOD_WINDOWS[GOOD_WINDOWS.length - 1])} minut (np. ${fmtInt(W)}: spokój ${fmtCalm(calm('ma', W))}, 90% po ${fmtInt(delayTo('ma', W, 0.9))} minutach). Żadne α nie spełnia obu warunków: spokój ${fmtNum(TARGET_SD)} wymaga α ≤ ${fmtAlpha(ALPHA)}, a wtedy długi ogon odsuwa 90% skoku do ${fmtInt(delayTo('ew', ALPHA, 0.9))} minut lub dalej.`,
  samples: { correct: { metoda: 'ma', okno: W + 1, alfa: 0.3 }, wrong: { metoda: 'ew', okno: W, alfa: 0.11 } },
};

// ───────────── zadanie 2: α o tym samym spokoju ─────────────
export const W2 = 9;
const z2: NumericTask = {
  kind: 'liczbowe', id: '10.3-z2', title: 'Wykładnicze o tym samym spokoju',
  prompt: `Średnia krocząca z ${fmtInt(W2)} minut ma odchylenie 1 / ${fmtInt(Math.sqrt(W2))} surowego. **Jakie α wygładzania wykładniczego da taki sam spokój?**`,
  answer: alphaForWindow(W2), tolerance: 0.005, answerText: fmtNum(alphaForWindow(W2), 3),
  mistakes: [
    { value: 1 / W2, tolerance: 0.005, message: 'To waga jednej minuty w średniej kroczącej, a nie α o tym samym spokoju.' },
    { value: calm('ma', W2), tolerance: 0.005, message: 'To sam spokój (odchylenie linii). Spokój i α to różne liczby.' },
  ],
  hints: [
    `Przyrównaj α / (2 − α) do kwadratu spokoju średniej kroczącej, czyli do 1 / ${fmtInt(W2)}.`,
    `α / (2 − α) = 1 / ${fmtInt(W2)}, więc ${fmtInt(W2)} × α = 2 − α.`,
    `${fmtInt(W2 + 1)} × α = 2, czyli α = 2 / ${fmtInt(W2 + 1)} = ${fmtNum(alphaForWindow(W2), 3)}.`,
  ],
  solution: [
    `ten sam spokój: α = 2 / (okno + 1) = 2 / ${fmtInt(W2 + 1)} = ${fmtNum(alphaForWindow(W2), 3)}`,
    `sprawdzenie: √(${fmtNum(alphaForWindow(W2), 3)} / (2 − ${fmtNum(alphaForWindow(W2), 3)})) = ${fmtFixed(calm('ew', alphaForWindow(W2)), 3)}, tyle samo co 1 / √${fmtInt(W2)} = ${fmtFixed(calm('ma', W2), 3)}`,
  ],
  explanation: `Kwadrat spokoju wykładniczego to α / (2 − α), średniej kroczącej 1 / okno. Równe są przy α = 2 / (okno + 1) = ${fmtNum(alphaForWindow(W2), 3)}.`,
  samples: { correct: fmtNum(alphaForWindow(W2), 3), wrong: fmtNum(1 / W2, 3) },
};

// ───────────── zadanie 3: połowa skoku przy oknie 30 ─────────────
export const W3 = 30;
export const HALF_30 = delayTo('ma', W3, 0.5);
export function halfVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g >= HALF_30 && g <= HALF_30 + 1) return 'trafione';
  if (Math.abs(g - W3) < 0.5 || Math.abs(g - 1) < 0.5) return 'daleko';   // „całe okno”, „od razu”
  return g >= HALF_30 - 4 && g <= HALF_30 + 6 ? 'blisko' : 'daleko';
}
const z3: PredictTask = {
  kind: 'predykcja', id: '10.3-z3', title: 'Połowa skoku',
  prompt: `Średnia krocząca z ${fmtInt(W3)} minut. **Po ilu minutach od skoku linia pokaże połowę zmiany?** (Minuta skoku to 0, następna to 1.)`,
  input: { type: 'number', min: 0, max: 60, step: 1, unit: 'min', format: (v) => `${fmtInt(v)} min` },
  hints: [
    'Każda minuta po skoku wymienia w oknie jedną starą minutę na nową.',
    `Po j minutach w oknie jest j + 1 nowych minut z ${fmtInt(W3)}, więc linia pokazuje (j + 1) / ${fmtInt(W3)} skoku.`,
    `(j + 1) / ${fmtInt(W3)} ≥ 0,5, czyli j + 1 ≥ ${fmtInt(W3 / 2)}, więc j = ${fmtInt(HALF_30)}.`,
  ],
  explanation: `Po j minutach średnia krocząca pokazuje (j + 1) / okno skoku; połowa wypada przy j + 1 = ${fmtInt(W3 / 2)}, czyli ${fmtInt(HALF_30)} minut po minucie skoku — mniej więcej pół okna, nie całe okno.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = halfVerdict(g);
    const comment = verdict === 'trafione' ? 'Tak: połowa skoku to mniej więcej pół okna.'
      : Math.abs(g - W3) < 0.5 ? 'Po całym oknie linia pokazuje już cały skok, a nie połowę.'
      : Math.abs(g - 1) < 0.5 ? `Wygładzanie nie reaguje od razu: minuta po skoku to dopiero 2 nowe minuty z ${fmtInt(W3)}.`
      : 'Licz, ile nowych minut jest w oknie po j minutach: j + 1.';
    return { truthText: `${fmtInt(HALF_30)} min`, verdict, comment };
  },
  demo: {
    params: [],
    init: () => ({}),
    view: () => ({ camera: CAM_FLAT, actors: [...stepPanel([{ kind: 'ma', param: W3, marks: [HALF_30] }], FLAT_PANEL), legend([{ text: `średnia krocząca ${fmtInt(W3)}`, color: 'blue' }], -8.6, 5.5)], caption: `Odpowiedź średniej kroczącej z ${fmtInt(W3)} minut na skok; kropka na kresce 50%.` }),
  },
  samples: { correct: HALF_30, wrong: W3 },
};

// ───────────── zadanie 4: dobierz metodę ─────────────
const W60 = 60, ALPHA_R = Math.round(ALPHA * 100) / 100;
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '10.3-z4', title: 'Która linia do czego',
  prompt: 'Dobierz linię do każdego zadania. Surowe minuty mają odchylenie 1 ms.',
  options: [
    { id: 'ew', label: `wykładnicze, α ok. ${fmtNum(ALPHA_R)}` },
    { id: 'ma16', label: `średnia krocząca ${fmtInt(W)} minut` },
    { id: 'surowe', label: 'surowe minuty' },
    { id: 'ma60', label: `średnia krocząca ${fmtInt(W60)} minut` },
  ],
  scenarios: [
    { id: 'alarm', text: `Alarm dyżurny: zauważyć pogorszenie jak najszybciej przy wahaniach ±${fmtNum(2 * TARGET_SD)} ms.`, correct: 'ew', why: `Przy spokoju ${fmtNum(TARGET_SD)} wykładnicze pokazuje połowę skoku po ${fmtInt(delayTo('ew', ALPHA, 0.5))} minutach, średnia krocząca ${fmtInt(W)} po ${fmtInt(delayTo('ma', W, 0.5))}.` },
    { id: 'raport', text: 'Raport po incydencie: o ile i kiedy w pełni zmienił się poziom.', correct: 'ma16', why: `Średnia krocząca ${fmtInt(W)} pokazuje całą zmianę po ${fmtInt(W - 1)} minutach i potem jest „czysta”: nie zawiera już ani jednej minuty sprzed zmiany. Wykładnicze dochodzi do 90% dopiero po ${fmtInt(delayTo('ew', ALPHA, 0.9))} minutach.` },
    { id: 'poczatek', text: 'Ustalenie minuty, w której zaczęło się pogorszenie.', correct: 'surowe', why: `Każde wygładzenie przesuwa obraz zmiany w czasie — średnio o ${fmtLag(meanLag('ma', W))} minuty przy spokoju ${fmtNum(TARGET_SD)}. Początek czytaj z surowych minut (albo metodą punktu zmiany, lekcja 10.7).` },
    { id: 'zarzad', text: 'Wykres tygodniowy dla zarządu, gdzie liczy się tylko ogólny poziom.', correct: 'ma60', why: `Okno ${fmtInt(W60)} daje spokój ${fmtCalm(calm('ma', W60))}; średnie opóźnienie ${fmtLag(meanLag('ma', W60))} minuty nie ma znaczenia na wykresie tygodniowym.` },
  ],
  hints: [
    'Najpierw zapytaj: liczy się początek zmiany, jej koniec czy tylko ogólny poziom?',
    'Wykładnicze szybciej startuje, średnia krocząca szybciej kończy, a każde wygładzenie spóźnia moment zmiany.',
    `Alarm — wykładnicze (połowa po ${fmtInt(delayTo('ew', ALPHA, 0.5))} min); raport — średnia krocząca ${fmtInt(W)}; początek — surowe minuty; zarząd — średnia krocząca ${fmtInt(W60)}.`,
  ],
  explanation: 'Linię dobiera się do pytania: do szybkiego zauważenia — szybki start, do pełnego obrazu zmiany — krótki ogon, do daty zmiany — bez wygładzania, do ogólnego poziomu — największy spokój.',
  samples: { correct: { alarm: 'ew', raport: 'ma16', poczatek: 'surowe', zarzad: 'ma60' }, wrong: { alarm: 'ma60', raport: 'ew', poczatek: 'ma16', zarzad: 'surowe' } },
};

// ───────────── zadanie 5: znajdź błąd ─────────────
const W5 = 30, W5B = 28, WAVE5 = 0.6;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '10.3-z5', title: 'Notatka dyżurnego',
  prompt: 'Wskaż zdania z błędem.',
  context: 'Minuty Areny mają odchylenie ok. 1 ms i są niezależne.',
  segments: [
    { id: 's1', text: `Wygładziłem minuty średnią kroczącą z ${fmtInt(W5)} minut, linia ma odchylenie ok. ${fmtFixed(calm('ma', W5), 2)} ms.`, isError: false, why: `Dobrze: 1 / √${fmtInt(W5)} = ${fmtFixed(calm('ma', W5), 3)} przy niezależnych minutach.` },
    { id: 's2', text: `Między 13:10 a 13:40 linia wzrosła o ${fmtNum(WAVE5)} ms i spadła — był krótki incydent.`, isError: true, why: `Fale tej wielkości i długości tworzy samo wygładzanie szumu: przy oknie ${fmtInt(W5)} linia z czystego szumu ma przez ${fmtInt(N_MIN)} minut rozstęp zwykle od ${fmtFixed(noiseSim(W5).lo, 2)} do ${fmtFixed(noiseSim(W5).hi, 2)} ms i płynie łukami długości okna (pułapka 1).` },
    { id: 's3', text: 'Linia przekroczyła próg o 14:07, więc problem zaczął się o 14:07.', isError: true, why: `Linia średniej ${fmtInt(W5)} minut spóźnia się średnio o ${fmtLag(meanLag('ma', W5))} minuty; początek trzeba czytać z surowych minut.` },
    { id: 's4', text: `Na noc przełączam na wykładnicze z α = ${fmtNum(Math.round(alphaForWindow(W5B) * 100) / 100)}, bo ma ten sam spokój co średnia z ${fmtInt(W5B)} minut.`, isError: false, why: `Dobrze: 2 / ${fmtInt(W5B + 1)} = ${fmtFixed(alphaForWindow(W5B), 3)}, w zaokrągleniu ${fmtNum(Math.round(alphaForWindow(W5B) * 100) / 100)}.` },
  ],
  correctReasoning: `Spokój linii (${fmtFixed(calm('ma', W5), 2)} ms) i dobór α są policzone dobrze. Fala ${fmtNum(WAVE5)} ms przez pół godziny to typowy ślad wygładzonego szumu, a nie incydent — trzeba ją sprawdzić na surowych minutach. Moment przekroczenia progu przez linię jest spóźniony średnio o ${fmtLag(meanLag('ma', W5))} minuty, więc początku problemu szuka się w surowych danych.`,
  hints: [
    'Jakie fale daje sam szum po wygładzeniu?',
    `Ile średnio spóźnia się linia średniej kroczącej z ${fmtInt(W5)} minut?`,
    `Błędne są zdanie o incydencie (fala z szumu) i zdanie o początku problemu (opóźnienie ${fmtLag(meanLag('ma', W5))} minuty).`,
  ],
  explanation: `Fala ${fmtNum(WAVE5)} ms przy oknie ${fmtInt(W5)} mieści się w zwykłym rozstępie wygładzonego szumu, a przekroczenie progu przez linię jest spóźnione o średnio ${fmtLag(meanLag('ma', W5))} minuty.`,
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
