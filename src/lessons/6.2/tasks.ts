/**
 * Lekcja 6.2 — zadania:
 *   1. studium (mocny sprzęt, próby po 16 sesji): (a) błąd ze wzoru, (b) ile średnich dalej niż dwa błędy
 *      od prawdy w 1 000 prób, (c) jak czytać różnicę 0,49 i 0,50,
 *   2. liczbowe: błąd standardowy odsetka awarii (30 z 200),
 *   3. predykcja: ile razy więcej sesji, żeby błąd spadł z 0,8 do 0,2 ms,
 *   4. znajdź błąd w raporcie (rozrzut podany jako niepewność),
 *   5. wybór: baza 2 mln czy 20 000 sesji.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Readout } from '../../engine/types';
import { normalCdf } from '../../stats/prob';
import { N_BASE, N_POP, REPORT, stepNo, T1, T2, T3, T5, TRIALS, countFar, fpc, sdNoise, seProp } from './model';
import { L_SMALL, f2, f3, maxBin, ms, pct, scene, sesjach, sesji, sesjiGen } from './scene';
import { sbLook, sbScene, sbState, type SbState } from './sandbox';

// ───────────────────────────── 1. studium ─────────────────────────────

const T1_SE = T1.sd / Math.sqrt(T1.n);
const T1_ROOT = Math.sqrt(T1.n);
/** Rachunek bez losowania: szansa, że średnia z dzwonu wypadnie dalej niż dwa błędy standardowe. */
const T1_FAR = 2 * (1 - normalCdf(T1.far / T1_SE));

const t1a: NumericTask = {
  kind: 'liczbowe',
  id: '6.2-z1a',
  title: 'Błąd ze wzoru',
  prompt: `Sesje Areny na mocnym sprzęcie mają odchylenie ${ms(T1.sd, 1)}. Losujemy próby po ${sesjiGen(T1.n)}.\n\n**Ile wynosi błąd standardowy średniej (w ms)?**`,
  hints: [
    `Weź wzór słowny z kroku ${fmtInt(stepNo('pierwiastek'))}: błąd standardowy średniej = odchylenie / pierwiastek z liczebności.`,
    `Pierwiastek z ${fmtInt(T1.n)} = ${fmtInt(T1_ROOT)}.`,
    `Błąd standardowy = ${fmtFixed(T1.sd, 1)} / pierwiastek z ${fmtInt(T1.n)} = ${fmtFixed(T1.sd, 1)} / ${fmtInt(T1_ROOT)} = ${f2(T1_SE)} ms.`,
  ],
  answer: T1_SE,
  tolerance: 0.01,
  answerText: `${f2(T1_SE)} ms`,
  unit: 'ms',
  mistakes: [
    { value: T1.sd / T1.n, message: 'Odchylenie podzielone przez samą liczebność. Liczebność stoi we wzorze pod pierwiastkiem.' },
    { value: T1.sd, tolerance: 0.05, message: 'To odchylenie sesji, czyli rozrzut pojedynczych sesji. Pytanie jest o rozrzut średnich z prób.' },
    { value: T1_ROOT, tolerance: 0.05, message: 'To sam pierwiastek z liczebności. Brakuje dzielenia odchylenia przez tę liczbę.' },
  ],
  solution: [
    'Błąd standardowy średniej = odchylenie / pierwiastek z liczebności.',
    `Pierwiastek z ${fmtInt(T1.n)} = ${fmtInt(T1_ROOT)}.`,
    `${fmtFixed(T1.sd, 1)} / ${fmtInt(T1_ROOT)} = ${f2(T1_SE)} ms.`,
  ],
  explanation: `Średnie z prób po ${sesjiGen(T1.n)} rozrzucają się ${krotnie(T1_ROOT, 0)} mniej niż pojedyncze sesje: ${fmtFixed(T1.sd, 1)} / ${fmtInt(T1_ROOT)} = ${f2(T1_SE)} ms.`,
  samples: { correct: fmtFixed(T1_SE, 2), wrong: fmtFixed(T1.sd / T1.n, 3) },
};

const t1Demo: Demo<SbState> = {
  params: [],
  init: (env) => sbState(env, T1.n, 'mean', 'mocny', TRIALS),
  view: (s) => sbScene(s, L_SMALL),
  readouts(s): Readout[] {
    const k = countFar(s.trials.means, s.pop.mean, T1.far);
    return [
      { label: `średnie dalej niż ${ms(T1.far, 0)} od prawdy`, text: fmtInt(k), value: k, strong: true },
      { label: 'rachunek: dwa błędy standardowe na dzwonie', text: `${fmtFixed(T1_FAR * 100, 1)}%`, value: T1_FAR },
    ];
  },
};

const inRange = (v: number, [a, b]: [number, number]): boolean => v >= a && v <= b;
const srednich = (k: number): string => fmtCount(k, 'średnia', 'średnie', 'średnich');

const t1b: PredictTask = {
  kind: 'predykcja',
  id: '6.2-z1b',
  title: 'Dalej niż dwa błędy',
  prompt: `Uruchomimy ${fmtInt(TRIALS)} prób po ${sesjiGen(T1.n)} z tej samej Areny (mocny sprzęt).\n\n**Ile średnich wypadnie dalej niż ${ms(T1.far, 0)} (dwa błędy standardowe) od prawdziwej średniej?**`,
  input: { type: 'number', min: 0, max: TRIALS, step: 1, format: (v) => srednich(v) },
  hints: [
    `${ms(T1.far, 0)} to dwa błędy standardowe z etapu (a). Histogram średnich ma kształt dzwonu.`,
    'Na dzwonie poza pasem ± dwa odchylenia leży mała część wyników — mniej więcej jeden na dwadzieścia.',
    `Poza ± dwoma odchyleniami dzwonu leży ok. ${fmtFixed(T1_FAR * 100, 1)}% wyników, więc z ${probGen1000()} spodziewamy się ok. ${fmtFixed(T1_FAR, 4)} × ${fmtInt(TRIALS)} = ${fmtInt(Math.round(T1_FAR * TRIALS))} średnich.`,
  ],
  explanation: `Średnie z prób układają się w dzwon o szerokości jednego błędu standardowego (${f2(T1_SE)} ms). Poza ± dwoma błędami leży ok. ${fmtFixed(T1_FAR * 100, 1)}% wyników, czyli ok. ${fmtInt(Math.round(T1_FAR * TRIALS))} z ${fmtInt(TRIALS)}. Wynik symulacji waha się wokół tej liczby.`,
  demo: t1Demo,
  reveal(answer, state) {
    const s = state as SbState;
    const k = countFar(s.trials.means, s.pop.mean, T1.far);
    const a = Number(answer);
    const truthText = `${srednich(k)} w tym losowaniu; rachunek: ok. ${fmtInt(Math.round(T1_FAR * TRIALS))}`;
    const base = `Rachunek na dzwonie daje ${fmtFixed(T1_FAR * 100, 1)}%, czyli ok. ${fmtInt(Math.round(T1_FAR * TRIALS))} z ${fmtInt(TRIALS)}; w tym losowaniu wyszło ${fmtInt(k)}.`;
    if (inRange(a, T1.hit)) return { truthText, verdict: 'trafione', comment: `Tak. ${base}` };
    if (a > T1.near[1]) return { truthText, verdict: 'daleko', comment: `To za dużo. Dwa błędy standardowe od prawdy to już daleko na brzegu dzwonu. ${base}` };
    return { truthText, verdict: inRange(a, T1.near) ? 'blisko' : 'daleko', comment: `${a < T1.hit[0] ? 'Trochę za mało: na brzegach dzwonu leży więcej, niż się wydaje.' : 'Za dużo.'} ${base}` };
  },
  samples: { correct: Math.round(T1_FAR * TRIALS), wrong: 300 },
};

const NOISE = sdNoise(TRIALS);

const t1c: ChoiceTask = {
  kind: 'wybor',
  id: '6.2-z1c',
  title: 'Symulacja a wzór',
  prompt: `Symulacja ${probGen1000()} dała odchylenie średnich ${ms(T1.simText)}, wzór ${ms(T1.formulaText)}.\n\n**Co z tego wynika?**`,
  options: [
    { id: 'szum', text: `zgodne: różnica to szum ${probGen1000()} (ok. ±${fmtInt(Math.round(NOISE * 100))}%)`, correct: true, why: `Dobrze. Odchylenie policzone z ${fmtInt(TRIALS)} wyników samo ma niepewność ok. 1 / pierwiastek z (2 × ${fmtInt(TRIALS - 1)}) = ${pct(Math.round(NOISE * 1000) / 1000)}. Różnica ${fmtPct((T1.formulaText - T1.simText) / T1.formulaText)} jest mniejsza niż ten szum, więc wzór i symulacja są zgodne.` },
    { id: 'wzor-zly', text: 'wzór jest tylko przybliżeniem, w raporcie trzeba podać wynik symulacji', correct: false, why: 'Kusi, bo symulacja „widziała” prawdziwe dane. Ale symulacja z tysiąca prób też jest pomiarem z szumem. Zastanów się, jak duży jest ten szum w porównaniu z różnicą.' },
    { id: 'symulacja-zla', text: 'symulacja ma błąd w kodzie, bo powinna dać dokładnie tyle co wzór', correct: false, why: 'Kusi, bo wzór daje jedną pewną liczbę. Ale symulacja to skończona liczba losowań, więc nigdy nie trafi co do setnej. Pytanie, czy różnica jest większa od tego, czego można się spodziewać.' },
    { id: 'obciazenie', text: `wzór systematycznie zawyża błąd, trzeba go poprawić o ${fmtPct((T1.formulaText - T1.simText) / T1.formulaText)}`, correct: false, why: 'Kusi, bo różnica ma kierunek. Ale z jednej symulacji nie widać kierunku: następna mogłaby dać więcej niż wzór. O obciążeniu mówi średnia z wielu powtórzeń, nie jedna para liczb.' },
  ],
  hints: [
    `Wynik symulacji to odchylenie policzone z ${fmtInt(TRIALS)} liczb. Czy ono samo jest dokładne co do setnej?`,
    `Odchylenie z ${fmtInt(TRIALS)} wyników ma względny szum ok. 1 / pierwiastek z (2 × liczba wyników).`,
    `1 / pierwiastek z (2 × ${fmtInt(TRIALS - 1)}) ≈ ${fmtFixed(NOISE, 3)}, czyli ok. ${fmtInt(Math.round(NOISE * 100))}%. Różnica (${f2(T1.formulaText)} − ${f2(T1.simText)}) / ${f2(T1.formulaText)} = ${fmtPct((T1.formulaText - T1.simText) / T1.formulaText)}. Mieści się w szumie, więc wzór i symulacja są zgodne.`,
  ],
  explanation: `Zgodne. Symulacja ${probGen1000()} mierzy szerokość histogramu z szumem ok. ±${fmtInt(Math.round(NOISE * 100))}%, a różnica wynosi ${fmtPct((T1.formulaText - T1.simText) / T1.formulaText)}. Losowanie bez zwracania z ${fmtInt(N_POP)} sesji zwęża histogram jeszcze o ok. ${fmtFixed((1 - fpc(T1.n)) * 100, 1)}% (lekcja 5.3).`,
  samples: { correct: ['szum'], wrong: ['wzor-zly'] },
};

function probGen1000(): string {
  return `${fmtInt(TRIALS)} prób`;
}

const task1: CaseStudyTask = {
  kind: 'studium',
  id: '6.2-z1',
  title: 'Policz i porównaj z symulacją',
  intro: `Arena, tylko mocny sprzęt: sesje różnią się czasem klatki z odchyleniem ok. ${ms(T1.sd, 1)}. Analityk bierze próby po ${sesjiGen(T1.n)}. Najpierw rachunek, potem symulacja, na koniec porównanie.`,
  prompt: 'Trzy etapy: wzór, przewidywanie wyniku symulacji, odczytanie różnicy.',
  hints: [`Zacznij od wzoru z kroku ${fmtInt(stepNo('pierwiastek'))}.`, 'Etap (b) korzysta z wyniku etapu (a).', 'Etap (c): każda symulacja ma własny szum.'],
  explanation: 'Wzór i symulacja opisują tę samą szerokość histogramu średnich; różnią się tylko o szum symulacji.',
  stages: [t1a, t1b, t1c],
};

// ───────────────────────────── 2. odsetek ─────────────────────────────

const P2 = T2.k / T2.n;
const SD2 = Math.sqrt(P2 * (1 - P2));
const SE2 = seProp(P2, T2.n);
const ROOT2 = Math.sqrt(T2.n);

const task2: NumericTask = {
  kind: 'liczbowe',
  id: '6.2-z2',
  title: 'Błąd standardowy odsetka',
  prompt: `W próbie ${sesjiGen(T2.n)} ${fmtInt(T2.k)} skończyło się awarią.\n\n**Jaki jest błąd standardowy odsetka awarii (w punktach procentowych)?**`,
  hints: [
    `Najpierw odsetek: ${fmtInt(T2.k)} / ${fmtInt(T2.n)}. Potem odchylenie kolumny tak/nie.`,
    `Odsetek = ${fmtInt(T2.k)} / ${fmtInt(T2.n)} = ${f2(P2)}. Odchylenie kolumny tak/nie = pierwiastek z (${f2(P2)} × ${f2(1 - P2)}) = ${f3(SD2)}.`,
    `Błąd standardowy = ${f3(SD2)} / pierwiastek z ${fmtInt(T2.n)} = ${f3(SD2)} / ${f2(ROOT2)} = ${fmtFixed(SE2, 4)}, czyli ${f2(SE2 * 100)} punktu procentowego.`,
  ],
  answer: SE2 * 100,
  tolerance: 0.05,
  answerText: `${f2(SE2 * 100)} punktu procentowego (${fmtFixed(SE2, 4)})`,
  unit: '%',
  mistakes: [
    { value: (P2 / ROOT2) * 100, message: 'Odsetek podzielony przez pierwiastek z liczebności. We wzorze w liczniku stoi odchylenie kolumny tak/nie, a nie sam odsetek.' },
    { value: SD2 * 100, tolerance: 0.5, message: 'To odchylenie pojedynczej sesji (kolumny tak/nie). Brakuje dzielenia przez pierwiastek z liczebności.' },
    { value: ((P2 * (1 - P2)) / T2.n) * 100, tolerance: 0.01, message: 'Brakuje pierwiastka: to wariancja odsetka, a nie jego odchylenie.' },
    { value: P2 * 100, tolerance: 0.5, message: 'To sam odsetek awarii. Pytanie jest o to, jak bardzo ten odsetek waha się między próbami.' },
  ],
  solution: [
    `Odsetek = ${fmtInt(T2.k)} / ${fmtInt(T2.n)} = ${f2(P2)}.`,
    `Odchylenie kolumny tak/nie = pierwiastek z (${f2(P2)} × ${f2(1 - P2)}) = ${f3(SD2)}.`,
    `Błąd standardowy = ${f3(SD2)} / ${f2(ROOT2)} = ${fmtFixed(SE2, 4)}, czyli ok. ${f2(SE2 * 100)} punktu procentowego.`,
  ],
  explanation: `Odsetek ${pct(P2)} z ${sesjiGen(T2.n)} jest niepewny typowo o ok. ${fmtFixed(SE2 * 100, 1)} punktu procentowego. Wzór na odsetek to wzór na średnią dla kolumny 0/1.`,
  samples: { correct: fmtFixed(SE2 * 100, 2), wrong: fmtFixed((P2 / ROOT2) * 100, 2) },
};

// ───────────────────────────── 3. predykcja ─────────────────────────────

const T3_ANS = (T3.now / T3.target) ** 2;
const T3_RATIO = T3.now / T3.target;
const razy = (v: number): string => fmtCount(v, 'raz', 'razy', 'razy');

interface T3State {
  small: SbState;
  big: SbState;
}

/** Zdanie o odczycie sceny: histogram przy dużej liczebności jest węższy niż wynika z samej reguły pierwiastka (poprawka z 5.3). */
function t3SceneNote(state: unknown): string {
  const s = state as T3State | undefined;
  if (!s?.small || !s?.big) return 'Scena pokazuje oba histogramy.';
  const ratio = sdOf(s.small.trials.means) / sdOf(s.big.trials.means);
  const nBig = N_BASE * T3_ANS;
  const shownRatio = Math.round(ratio * 10) / 10;
  const vs = shownRatio === T3_RATIO ? '' : `, a nie równo ${razy(T3_RATIO)}`;
  return `Na scenie histogram przy ${sesjach(nBig)} wychodzi ${krotnie(ratio, 1)} węższy${vs}: ${sesji(nBig)} to już ${fmtPct(nBig / N_POP)} bazy ${fmtInt(N_POP)}, więc poprawka z lekcji 5.3 (pierwiastek z (${fmtInt(N_POP - nBig)} / ${fmtInt(N_POP - 1)}) = ${fmtFixed(fpc(nBig), 2)}) dodatkowo go zwęża.`;
}

const t3Demo: Demo<T3State> = {
  params: [],
  init: (env) => ({ small: sbState(env, N_BASE, 'mean', 'arena', TRIALS), big: sbState(env, N_BASE * T3_ANS, 'mean', 'arena', TRIALS) }),
  view(s) {
    const scale = maxBin('mean', s.big.trials.means);
    const look = { ...sbLook(s.big), hist2: { values: s.small.trials.means, color: 'orangeSoft' as const, scaleMax: scale, tag: 'wyniki-25', opacity: 0.45 } };
    return scene(L_SMALL, { ...look, caption: `Półprzezroczyste słupki: średnie z prób po ${sesjiGen(N_BASE)}; pomarańczowe: po ${sesjiGen(N_BASE * T3_ANS)}.` });
  },
  readouts(s): Readout[] {
    const a = s.small.trials.means;
    const b = s.big.trials.means;
    const sa = sdOf(a);
    const sb = sdOf(b);
    return [
      { label: `odchylenie średnich, ${sesji(N_BASE)} (ms)`, text: f3(sa), value: sa },
      { label: `odchylenie średnich, ${sesji(N_BASE * T3_ANS)} (ms)`, text: f3(sb), value: sb },
      { label: 'ile razy węższy', text: fmtFixed(sa / sb, 1), value: sa / sb, strong: true },
    ];
  },
};

function sdOf(xs: Float64Array): number {
  let m = 0;
  for (const v of xs) m += v;
  m /= xs.length;
  let q = 0;
  for (const v of xs) q += (v - m) ** 2;
  return Math.sqrt(q / xs.length);
}


const task3: PredictTask = {
  kind: 'predykcja',
  id: '6.2-z3',
  title: 'Cztery razy mniejszy błąd',
  prompt: `Błąd standardowy średniego czasu klatki wynosi ${ms(T3.now, 1)}.\n\n**Ile razy więcej sesji trzeba, żeby spadł do ${ms(T3.target, 1)}?**`,
  input: { type: 'number', min: 1, max: 100, step: 1, format: razy },
  hints: [
    'Błąd standardowy = odchylenie / pierwiastek z liczebności. Co trzeba zrobić z liczebnością, żeby pierwiastek urósł zadaną liczbę razy?',
    `Błąd ma spaść ${fmtFixed(T3.now, 1)} / ${fmtFixed(T3.target, 1)} = ${fmtInt(T3_RATIO)} razy, więc pierwiastek z liczebności musi urosnąć ${fmtInt(T3_RATIO)} razy.`,
    `Pierwiastek rośnie ${fmtInt(T3_RATIO)} razy, gdy liczba pod nim rośnie ${fmtInt(T3_RATIO)} × ${fmtInt(T3_RATIO)} = ${fmtInt(T3_ANS)} razy.`,
  ],
  explanation: `${krotnie(T3_RATIO, 0)} mniejszy błąd wymaga ${krotnie(T3_ANS, 0)} więcej sesji: (${fmtFixed(T3.now, 1)} / ${fmtFixed(T3.target, 1)})² = ${fmtInt(T3_ANS)}.`,
  demo: t3Demo,
  reveal(answer, state) {
    const a = Number(answer);
    const truthText = `${razy(T3_ANS)} więcej sesji`;
    const note = t3SceneNote(state);
    if (a === T3_ANS) return { truthText, verdict: 'trafione', comment: `Tak: błąd ma spaść ${krotnie(T3_RATIO, 0)}, a liczebność stoi pod pierwiastkiem, więc ${fmtInt(T3_RATIO)} × ${fmtInt(T3_RATIO)} = ${fmtInt(T3_ANS)}. ${note}` };
    if (a === T3_RATIO) return { truthText, verdict: 'daleko', comment: `To reguła dla spadku wprost proporcjonalnego. Tu błąd maleje jak pierwiastek z liczebności: ${krotnie(T3_RATIO, 0)} więcej sesji daje tylko ${krotnie(Math.sqrt(T3_RATIO), 0)} mniejszy błąd. ${note}` };
    return { truthText, verdict: Math.abs(a - T3_ANS) <= 4 ? 'blisko' : 'daleko', comment: `Rachunek: (obecny błąd / docelowy błąd)² = (${fmtFixed(T3.now, 1)} / ${fmtFixed(T3.target, 1)})² = ${fmtInt(T3_ANS)}. ${note}` };
  },
  samples: { correct: T3_ANS, wrong: T3_RATIO },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const REP_SE = REPORT.sd / Math.sqrt(REPORT.n);
const REP_RATIO = Math.sqrt(REPORT.n / REPORT.nSmall);

const task4: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '6.2-z4',
  title: 'Raport z nowego buildu',
  context: `Analityk porównuje średni czas klatki w Arenie przed nowym buildem i po nim. Przeczytaj jego raport.`,
  prompt: 'Wskaż zdania z błędem.',
  segments: [
    { id: 's1', text: `„Średni czas klatki w Arenie: ${fmtFixed(REPORT.mean, 1)} ms, odchylenie ${fmtFixed(REPORT.sd, 1)} ms, ${sesji(REPORT.n)}.”`, isError: false, why: 'Dobrze: opis danych, odchylenie nazwane odchyleniem.' },
    { id: 's2', text: `„Niepewność średniej wynosi więc ±${fmtFixed(REPORT.sd, 1)} ms.”`, isError: true, why: `Błąd: ${fmtFixed(REPORT.sd, 1)} ms to rozrzut sesji. Niepewność średniej to błąd standardowy: ${fmtFixed(REPORT.sd, 1)} / ${fmtInt(Math.sqrt(REPORT.n))} = ${fmtFixed(REP_SE, 3)} ms.` },
    { id: 's3', text: `„Nowy build dał ${fmtFixed(REPORT.newMean, 1)} ms; różnica ${fmtFixed(REPORT.mean - REPORT.newMean, 1)} ms mieści się w niepewności, więc to szum.”`, isError: true, why: `Błąd: wniosek stoi na złej niepewności z poprzedniego zdania. Różnicę dwóch średnich ocenia się błędem standardowym różnicy (lekcja 6.6). Przy ok. ${fmtFixed(REP_SE, 2)} ms na każdą średnią jest on ok. ${krotnie(REPORT.sd / (REP_SE * Math.SQRT2), 0)} mniejszy niż ${fmtFixed(REPORT.sd, 1)} ms, więc „mieści się w niepewności” niczego tu nie dowodzi. Czy ${fmtFixed(REPORT.mean - REPORT.newMean, 1)} ms to szum, rozstrzygnie dopiero rachunek z lekcji 6.6.` },
    { id: 's4', text: `„Z ${sesjiGen(REPORT.n)} błąd standardowy jest ${krotnie(REP_RATIO, 0)} mniejszy niż ze ${fmtInt(REPORT.nSmall)}.”`, isError: false, why: `Dobrze: ${fmtInt(REPORT.n)} / ${fmtInt(REPORT.nSmall)} = ${fmtInt(REPORT.n / REPORT.nSmall)} razy więcej sesji, a pierwiastek z ${fmtInt(REPORT.n / REPORT.nSmall)} = ${fmtInt(REP_RATIO)}.` },
  ],
  correctReasoning: `Odchylenie ${fmtFixed(REPORT.sd, 1)} ms opisuje sesje, nie średnią. Niepewność średniej z ${sesjiGen(REPORT.n)} to ${fmtFixed(REPORT.sd, 1)} / ${fmtInt(Math.sqrt(REPORT.n))} = ${fmtFixed(REP_SE, 3)} ms. Różnicę ${fmtFixed(REPORT.mean - REPORT.newMean, 1)} ms trzeba porównać z błędem standardowym różnicy (lekcja 6.6), a nie z rozrzutem sesji. Wniosek „to szum” jest nieuzasadniony.`,
  hints: [
    'Sprawdź każdą liczbę z „±”: co ona naprawdę mierzy — sesje czy średnią?',
    `Odchylenie sesji to nie błąd standardowy. Błąd standardowy średniej z ${sesjiGen(REPORT.n)} = odchylenie / pierwiastek z ${fmtInt(REPORT.n)}.`,
    `${fmtFixed(REPORT.sd, 1)} / ${fmtInt(Math.sqrt(REPORT.n))} = ${fmtFixed(REP_SE, 3)} ms. Drugie zdanie myli rozrzut z niepewnością, a trzecie buduje na nim wniosek. Pierwsze i czwarte są dobre.`,
  ],
  explanation: `Błędne są drugie i trzecie zdanie: rozrzut sesji podano jako niepewność średniej, a potem użyto go do oceny różnicy. Prawdziwa niepewność średniej to ${fmtFixed(REP_SE, 3)} ms.`,
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

// ───────────────────────────── 5. wybór ─────────────────────────────

const FPC_B = fpc(T5.n, T5.bigB);

const task5: ChoiceTask = {
  kind: 'wybor',
  id: '6.2-z5',
  title: 'Duża baza, mała baza',
  prompt: `Baza A ma ${sesji(T5.bigA)}, baza B — ${sesji(T5.bigB)}. Z każdej losujemy ${sesji(T5.n)}; rozrzut sesji jest w obu taki sam.\n\n**Gdzie błąd standardowy średniej jest większy?**`,
  options: [
    { id: 'same', text: 'praktycznie taki sam', correct: true, why: `Dobrze. Wzór zawiera liczebność próby i rozrzut sesji, a nie wielkość bazy. Poprawka z lekcji 5.3 dla bazy B to pierwiastek z (${fmtInt(T5.bigB - T5.n)} / ${fmtInt(T5.bigB - 1)}) = ${f3(FPC_B)}: błąd w B jest o ok. ${fmtFixed((1 - FPC_B) * 100, 1)}% mniejszy.` },
    { id: 'A', text: 'w A, bo próba to mniejszy procent bazy', correct: false, why: `Kusi, bo ${fmtInt(T5.n)} z ${fmtInt(T5.bigA)} wygląda na kroplę w morzu. Ale o niepewności średniej decyduje, ile niezależnych sesji widzisz, a nie jaką część bazy stanowią.` },
    { id: 'B', text: 'w B, bo mała baza jest mniej reprezentatywna', correct: false, why: 'Kusi, bo „mniejsza baza” brzmi jak „gorsze dane”. Ale obie bazy mają ten sam rozrzut sesji, a losowa próba z każdej jest tak samo reprezentatywna.' },
  ],
  hints: [
    'Spójrz na wzór słowny błędu standardowego. Które liczby w nim stoją?',
    'Wielkość bazy wchodzi tylko przez poprawkę na losowanie bez zwracania (lekcja 5.3): pierwiastek z ((baza − próba) / (baza − 1)).',
    `Dla A poprawka ≈ 1, dla B: pierwiastek z (${fmtInt(T5.bigB - T5.n)} / ${fmtInt(T5.bigB - 1)}) = ${f3(FPC_B)}. Błędy różnią się o ok. ${fmtFixed((1 - FPC_B) * 100, 1)}% — praktycznie tyle samo.`,
  ],
  explanation: `Praktycznie taki sam: błąd standardowy zależy od liczebności próby (${fmtInt(T5.n)}), nie od wielkości bazy. W B jest nawet o ok. ${fmtFixed((1 - FPC_B) * 100, 1)}% mniejszy, bo próba to tam ${fmtPct(T5.n / T5.bigB)} bazy.`,
  samples: { correct: ['same'], wrong: ['A'] },
};

export const tasks = [task1, task2, task3, task4, task5];
