/**
 * Lekcja 2.10 — zadania: predykcja (CPU + GPU w klatce), liczbowe (trzy etapy ładowania), wybór (różnica
 * „po − przed”), znajdź błąd (dzienna liczba błędów).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { pixelsPerUnit, SCENE_AREA } from '../../engine/pixels';
import type { Demo, Env, Task } from '../../engine/types';
import { DAY_SESSIONS, EV, STREAM_TASK, VAR, Z1, Z2, Z3, Z4_DAY, comboSd, comboVar, components, drawNoise, rootSumSq, sampleStats, sdSpread, sharedPart, verdictOf, type SampleStats } from './model';
import { CAM_TASK, histActors, ms, msFast, msn, num, scatterActors, term, type Frame } from './scene';

const PPU = pixelsPerUnit(CAM_TASK, SCENE_AREA.zadania);

// ───────────────────────────── zadanie 1: predykcja CPU + GPU ─────────────────────────────

interface Z1State {
  a: Float64Array;
  b: Float64Array;
  sum: Float64Array;
  st: SampleStats;
}

const Z1_SC: Frame = { x0: -9.0, x1: -1.4, y0: -5.4, y1: 5.6 };
const Z1_HG: Frame = { x0: 1.7, x1: 10.2, y0: -5.4, y1: 5.6 };
const Z1_TRUE = comboSd(Z1.cpu.sd, Z1.gpu.sd, Z1.k);
const Z1_INDEP = comboSd(Z1.cpu.sd, Z1.gpu.sd, 0);
const Z1_FULL = Z1.cpu.sd + Z1.gpu.sd;
const Z1_MEAN = Z1.cpu.mu + Z1.gpu.mu;

const z1Demo: Demo<Z1State> = {
  params: [],
  init: (env: Env) => {
    const { a, b } = components(drawNoise(env, STREAM_TASK, Z1.n), Z1.k, Z1.cpu, Z1.gpu);
    const sum = a.map((v, i) => v + b[i]);
    return { a, b, sum, st: sampleStats(a, b) };
  },
  view: (s) => ({
    camera: CAM_TASK,
    actors: [
      ...scatterActors(s.a, s.b, Z1_SC, [0, 25], [0, 35], {
        id: 'roz',
        titleX: 'CPU [ms]',
        titleY: 'GPU [ms]',
        maxDots: Z1.n,
        infoOf: (i) => `klatka ${fmtInt(i + 1)}: CPU ${msFast(s.a[i])}, GPU ${msFast(s.b[i])}`,
        brackets: { muX: Z1.cpu.mu, sdX: Z1.cpu.sd, muY: Z1.gpu.mu, sdY: Z1.gpu.sd },
      }),
      ...histActors(s.sum, Z1_HG, [0, 60], { id: 'hist', title: 'czas klatki [ms]', binW: 1, mean: Z1_MEAN, band: Z1_TRUE, label: `${fmtInt(Z1_MEAN)} ± ${num(Z1_TRUE)} ms`, ppu: PPU, forms: ['klatka', 'klatki', 'klatek'], yTitle: 'liczba klatek' }),
    ],
    caption: `${fmtInt(Z1.n)} klatek: z lewej czas CPU i GPU każdej klatki (chmura pochylona — oba rosną razem), z prawej czas klatki z pasem ± jedno odchylenie z rachunku.`,
  }),
  formulas: () => [
    {
      result: term('odchylenie czasu klatki', Z1_TRUE, num(Z1_TRUE), 'suma'),
      expr: ['pierwiastek z (', term('wariancja CPU', Z1.cpu.sd ** 2, fmtInt(Z1.cpu.sd ** 2)), '+', term('wariancja GPU', Z1.gpu.sd ** 2, fmtInt(Z1.gpu.sd ** 2)), '+', '2', '×', term('odchylenie CPU', Z1.cpu.sd, fmtInt(Z1.cpu.sd)), '×', term('odchylenie GPU', Z1.gpu.sd, fmtInt(Z1.gpu.sd)), '×', term('korelacja', Z1.k, num(Z1.k)), ')'],
    },
  ],
  readouts: (s) => [
    { label: 'odchylenie z rachunku', text: ms(Z1_TRUE), value: Number(Z1_TRUE.toFixed(1)), strong: true },
    { label: `odchylenie z ${fmtInt(Z1.n)} klatek (typowy rozrzut ±${fmtFixed(sdSpread(Z1_TRUE, Z1.n), 2)} ms)`, text: ms(s.st.sdC), value: Number(s.st.sdC.toFixed(1)) },
    { label: 'korelacja z danych', text: fmtFixed(s.st.corr, 2), value: Number(s.st.corr.toFixed(2)) },
  ],
};

function z1Comment(g: number): string {
  const base = `${msn(Z1_INDEP)} byłoby przy składnikach niezależnych, ${msn(Z1_FULL)} — przy korelacji 1. Korelacja ${num(Z1.k)} daje wynik pomiędzy.`;
  if (Math.abs(g - Z1_FULL) <= Z1.hit) return `To dodane odchylenia, ${fmtInt(Z1.cpu.sd)} + ${fmtInt(Z1.gpu.sd)}: tak wychodzi tylko przy składnikach idealnie zgodnych. ${base}`;
  if (Math.abs(g - Z1_INDEP) <= Z1.hit) return `To wynik dla składników niezależnych — zależność zginęła z rachunku. Wspólny wkład 2 × ${fmtInt(Z1.cpu.sd)} × ${fmtInt(Z1.gpu.sd)} × ${num(Z1.k)} = ${num(sharedPart(Z1.cpu.sd, Z1.gpu.sd, Z1.k))} podnosi wariancję. ${base}`;
  return base;
}

// ───────────────────────────── zadanie 2: trzy etapy ─────────────────────────────

const Z2_SQ = Z2.map((s) => s * s);
const Z2_VAR = Z2_SQ.reduce((a, b) => a + b, 0);
const Z2_ANS = rootSumSq(Z2);
const Z2_SUM = Z2.reduce((a, b) => a + b, 0);
const sqList = Z2_SQ.map((v) => fmtInt(v)).join(' + ');
const sdList = `${Z2.slice(0, -1).map((v) => fmtInt(v)).join(', ')} i ${fmtInt(Z2[Z2.length - 1])}`;

// ───────────────────────────── zadanie 3: różnica „po − przed” ─────────────────────────────

const Z3_ANS = comboSd(Z3, Z3, 0, -1);

// ───────────────────────────── zadanie 4: dzienna liczba błędów ─────────────────────────────

const Z4_EV = DAY_SESSIONS * EV;
const SD1 = Math.sqrt(VAR);
const SD1_SHOWN = Number(SD1.toFixed(2));
const Z4_WRONG = DAY_SESSIONS * SD1_SHOWN;
const Z4_VAR = DAY_SESSIONS * VAR;
const Z4_SD = Math.sqrt(Z4_VAR);
const Z4_Z = (Z4_DAY - Z4_EV) / Z4_SD;

export const tasks: Task[] = [
  {
    kind: 'predykcja',
    id: '2.10-z-klatka',
    title: 'Odchylenie czasu klatki',
    prompt: `Czas klatki = czas CPU + czas GPU. Odchylenia: CPU ${msn(Z1.cpu.sd)}, GPU ${msn(Z1.gpu.sd)}. W ciężkich miejscach Stacji oba rosną razem: korelacja wynosi ${num(Z1.k)}. **Jakie będzie odchylenie standardowe czasu klatki?** Po odpowiedzi zobaczysz ${fmtInt(Z1.n)} klatek z symulacji.`,
    input: { type: 'number', min: 0, max: Z1.max, step: 0.1, unit: 'ms', format: (v) => msn(v) },
    hints: [
      'Wyznacz dwie granice: wynik dla składników niezależnych i dla idealnie zgodnych. Korelacja dodatnia, ale mniejsza od 1, daje coś pomiędzy.',
      `Wariancja sumy = ${fmtInt(Z1.cpu.sd)} × ${fmtInt(Z1.cpu.sd)} + ${fmtInt(Z1.gpu.sd)} × ${fmtInt(Z1.gpu.sd)} + 2 × ${fmtInt(Z1.cpu.sd)} × ${fmtInt(Z1.gpu.sd)} × korelacja. Odchylenie to pierwiastek z wariancji.`,
      `Wariancje: ${fmtInt(Z1.cpu.sd)} × ${fmtInt(Z1.cpu.sd)} = ${fmtInt(Z1.cpu.sd ** 2)} i ${fmtInt(Z1.gpu.sd)} × ${fmtInt(Z1.gpu.sd)} = ${fmtInt(Z1.gpu.sd ** 2)}. Wkład wspólny: 2 × ${fmtInt(Z1.cpu.sd)} × ${fmtInt(Z1.gpu.sd)} × ${num(Z1.k)} = ${num(sharedPart(Z1.cpu.sd, Z1.gpu.sd, Z1.k))}. Razem: ${fmtInt(Z1.cpu.sd ** 2)} + ${fmtInt(Z1.gpu.sd ** 2)} + ${num(sharedPart(Z1.cpu.sd, Z1.gpu.sd, Z1.k))} = ${num(comboVar(Z1.cpu.sd, Z1.gpu.sd, Z1.k))}. Odchylenie = √${num(comboVar(Z1.cpu.sd, Z1.gpu.sd, Z1.k))} ≈ ${msn(Z1_TRUE)}.`,
    ],
    explanation: `Wariancje się dodają, a zależność dokłada wkład wspólny: ${num(comboVar(Z1.cpu.sd, Z1.gpu.sd, Z1.k))}, odchylenie ok. ${msn(Z1_TRUE)}. Wynik leży między ${msn(Z1_INDEP)} (niezależne) a ${msn(Z1_FULL)} (idealnie zgodne).`,
    demo: z1Demo,
    reveal(answer, state) {
      const s = state as Z1State;
      const g = Number(answer);
      return { truthText: `${ms(Z1_TRUE)} z rachunku (z symulacji ${ms(s.st.sdC)})`, verdict: verdictOf(g, Z1_TRUE, Z1.hit, Z1.near), comment: z1Comment(g) };
    },
    samples: { correct: Number(Z1_TRUE.toFixed(1)), wrong: Z1_FULL },
  },
  {
    kind: 'liczbowe',
    id: '2.10-z-etapy',
    title: 'Trzy etapy ładowania',
    prompt: `Ładowanie strefy ma trzy niezależne etapy o odchyleniach standardowych ${sdList} ms. **Jakie jest odchylenie standardowe całego ładowania?**`,
    answer: Z2_ANS,
    tolerance: 0.1,
    unit: 'ms',
    answerText: msn(Z2_ANS),
    mistakes: [
      { value: Z2_SUM, message: 'To suma odchyleń. Tak wychodzi tylko wtedy, gdy wszystkie etapy zawsze zwalniają razem; tu są niezależne, więc dodają się kwadraty.' },
      { value: Z2_VAR, message: 'To wariancja całości, w milisekundach do kwadratu. Odchylenie wraca do milisekund — brakuje jednego kroku.' },
      { value: Math.max(...Z2), message: 'To odchylenie najbardziej rozrzuconego etapu. Pozostałe etapy dokładają własne wahania, więc całość ma ich więcej.' },
    ],
    hints: [
      'Etapy są niezależne: dodawaj kwadraty odchyleń, nie same odchylenia.',
      `Kwadraty odchyleń: ${sqList}.`,
      `${sqList} = ${fmtInt(Z2_VAR)}; odchylenie = √${fmtInt(Z2_VAR)} = ${msn(Z2_ANS)}.`,
    ],
    solution: [
      'wariancja całości = suma wariancji etapów (etapy niezależne)',
      `kwadraty odchyleń: ${Z2.map((s) => `${fmtInt(s)} × ${fmtInt(s)} = ${fmtInt(s * s)}`).join('; ')}`,
      `wariancja całości: ${sqList} = ${fmtInt(Z2_VAR)}`,
      `odchylenie = pierwiastek z wariancji = √${fmtInt(Z2_VAR)} = ${msn(Z2_ANS)}`,
    ],
    explanation: `Dla niezależnych etapów dodają się wariancje: ${sqList} = ${fmtInt(Z2_VAR)}, a odchylenie to pierwiastek: ${msn(Z2_ANS)} — wyraźnie mniej niż ${fmtInt(Z2_SUM)} ms z dodania odchyleń.`,
    samples: { correct: fmtInt(Z2_ANS), wrong: fmtInt(Z2_SUM) },
  },
  {
    kind: 'wybor',
    id: '2.10-z-roznica',
    title: 'Rozrzut różnicy „po − przed”',
    prompt: `Średni czas klatki mierzysz w dwóch niezależnych próbach — przed zmianą i po niej. Każdy wynik ma odchylenie standardowe ${msn(Z3)}. **Jakie jest odchylenie różnicy „po − przed”?**`,
    options: [
      { id: 'a', text: `ok. ${msn(Z3_ANS)}`, correct: true, why: `Wariancje niezależnych pomiarów dodają się także przy odejmowaniu: √(${fmtInt(Z3 * Z3)} + ${fmtInt(Z3 * Z3)}) = √${fmtInt(2 * Z3 * Z3)} ≈ ${msn(Z3_ANS)}.` },
      { id: 'b', text: msn(0), correct: false, why: 'Kusi, bo te same rozrzuty wyglądają, jakby się znosiły. Ale próby są niezależne: wahanie jednej nic nie wie o wahaniu drugiej, więc nic się nie znosi — do różnicy wchodzą wahania obu.' },
      { id: 'c', text: msn(Z3), correct: false, why: 'Kusi, bo różnica wygląda jak jeden wynik. Ale składa się z dwóch pomiarów i każdy wnosi własne wahania.' },
      { id: 'd', text: msn(2 * Z3), correct: false, why: 'Kusi, bo dodanie odchyleń wygląda naturalnie. Ale wprost dodają się odchylenia tylko przy idealnie przeciwnym ruchu obu pomiarów; dla niezależnych dodają się wariancje.' },
    ],
    hints: [
      'Odejmowanie niezależnych pomiarów składa ich wahania tak samo jak dodawanie.',
      `Wariancja różnicy = ${fmtInt(Z3)} × ${fmtInt(Z3)} + ${fmtInt(Z3)} × ${fmtInt(Z3)}.`,
      `${fmtInt(Z3 * Z3)} + ${fmtInt(Z3 * Z3)} = ${fmtInt(2 * Z3 * Z3)}; odchylenie = √${fmtInt(2 * Z3 * Z3)} ≈ ${msn(Z3_ANS)}.`,
    ],
    explanation: `Różnica niezależnych pomiarów ma większy rozrzut niż każdy z nich: ${msn(Z3_ANS)}. Mniejszy dałaby dopiero dodatnia korelacja, czyli pomiar tych samych sesji przed i po (pułapka „Różnica jest spokojniejsza”).`,
    samples: { correct: ['a'], wrong: ['b'] },
  },
  {
    kind: 'znajdz-blad',
    id: '2.10-z-dzien',
    title: 'Dzień z wieloma błędami',
    prompt: 'Wskaż zdania, w których rozumowanie analityka jest błędne.',
    context: `Błędy na sesję jak w lekcji 2.9: wartość oczekiwana ${num(EV)}, wariancja ${num(VAR, 4)}, odchylenie ${num(SD1_SHOWN, 2)}. Dziennie jest ${fmtInt(DAY_SESSIONS)} niezależnych sesji. Analityk pisze:`,
    segments: [
      { id: 's1', text: `Oczekiwana liczba błędów dziennie to ${fmtInt(Z4_EV)}.`, isError: false, why: `Dobrze: wartości oczekiwane się dodają, ${fmtInt(DAY_SESSIONS)} × ${num(EV)} = ${fmtInt(Z4_EV)}.` },
      {
        id: 's2',
        text: `Odchylenie dziennej liczby to ${fmtInt(DAY_SESSIONS)} × ${num(SD1_SHOWN, 2)} = ${fmtInt(Z4_WRONG)},`,
        isError: true,
        why: `To dodane odchylenia, jakby wszystkie sesje psuły się naraz. Dla niezależnych sesji dodają się wariancje: ${fmtInt(DAY_SESSIONS)} × ${num(VAR, 4)} = ${fmtInt(Z4_VAR)}, odchylenie ≈ ${fmtInt(Z4_SD)}.`,
      },
      {
        id: 's3',
        text: `więc dzień z ${fmtInt(Z4_DAY)} błędów jest zupełnie normalny.`,
        isError: true,
        why: `${fmtInt(Z4_DAY)} to o ${fmtInt(Z4_DAY - Z4_EV)} więcej niż oczekiwane, czyli ok. ${fmtInt(Z4_Z)} odchyleń (po ${fmtInt(Z4_SD)}) — sygnał alarmowy, o ile sesje są niezależne.`,
      },
    ],
    correctReasoning: `Oczekiwanie: ${fmtInt(DAY_SESSIONS)} × ${num(EV)} = ${fmtInt(Z4_EV)}. Wariancja dziennej sumy: ${fmtInt(DAY_SESSIONS)} × ${num(VAR, 4)} = ${fmtInt(Z4_VAR)}, odchylenie ≈ ${fmtInt(Z4_SD)}. Dzień z ${fmtInt(Z4_DAY)} błędów leży ok. ${fmtInt(Z4_Z)} odchyleń nad oczekiwaniem — trzeba szukać przyczyny (np. awaria, przez którą sesje przestały być niezależne).`,
    hints: [
      'Sprawdź każde zdanie: które liczby dodają się wprost, a które dopiero po podniesieniu do kwadratu?',
      `Wartości oczekiwane się dodają. Odchylenia — nie: najpierw wariancja jednej sesji, ${num(VAR, 4)}, razy liczba sesji.`,
      `Wariancja dnia = ${fmtInt(DAY_SESSIONS)} × ${num(VAR, 4)} = ${fmtInt(Z4_VAR)}; odchylenie = √${fmtInt(Z4_VAR)} ≈ ${fmtInt(Z4_SD)}. Odległość ${fmtInt(Z4_DAY)} od ${fmtInt(Z4_EV)} to ${fmtInt(Z4_DAY - Z4_EV)}, czyli ok. ${fmtInt(Z4_Z)} odchyleń. Błędne są zdania drugie i trzecie.`,
    ],
    explanation: `Średnie (wartości oczekiwane) dodają się zawsze, a odchylenia niezależnych składników — przez wariancje. Odchylenie dnia rośnie jak pierwiastek z liczby sesji: ok. ${fmtInt(Z4_SD)}, nie ${fmtInt(Z4_WRONG)}.`,
    samples: { correct: ['s2', 's3'], wrong: ['s1'] },
  },
];
