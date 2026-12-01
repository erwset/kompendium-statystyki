import { fmtFixed, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { CFG, CFG_HETERO, cfgMeans, effectVerdict, r2, results, truthOf, worldOf, type Cfg, type Result } from './model';
import { compactScene, methodValue, ms2 } from './scene';

// ───────────── zadanie 1: Galeria, przeliczenie na skład przed ─────────────
export const G = { shareB: [0.4, 0.6], msB: [26, 16], shareA: [0.2, 0.8], msA: [25, 15.5] } as const;
const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((s, v, i) => s + v * b[i], 0);
const gBefore = dot(G.shareB, G.msB), gAfterStd = dot(G.shareB, G.msA), gAfterRaw = dot(G.shareA, G.msA);
export const G_ANSWER = r2(gAfterStd - gBefore), G_RAW = r2(gAfterRaw - gBefore);
const gDiff = [G.msA[0] - G.msB[0], G.msA[1] - G.msB[1]];
const G_AFTER_W = r2(dot(G.shareA, gDiff)), G_PLAIN = r2((gDiff[0] + gDiff[1]) / 2);
const n1 = (x: number): string => fmtNum(x, 1);
const z1: NumericTask = {
  kind: 'liczbowe', id: '11.11-z1', title: 'Efekt w Galerii po wyrównaniu', unit: 'ms',
  prompt: `Galeria, przed zmianą tekstur: słaby sprzęt ${fmtPct(G.shareB[0])} sesji (${n1(G.msB[0])} ms), mocny ${fmtPct(G.shareB[1])} (${n1(G.msB[1])} ms). Po zmianie: słaby ${fmtPct(G.shareA[0])} (${n1(G.msA[0])} ms), mocny ${fmtPct(G.shareA[1])} (${n1(G.msA[1])} ms). **Ile wynosi efekt zmiany po przeliczeniu „po” na skład „przed”?**`,
  answer: G_ANSWER, tolerance: 0.01, answerText: `${fmtFixed(G_ANSWER, 2)} ms`,
  mistakes: [
    { value: G_RAW, message: 'To surowa różnica średnich: średnia „po” policzona w składzie „po”. Pytanie dotyczy składu „przed”.' },
    { value: G_AFTER_W, message: 'Tu różnice w klasach zważono udziałami z okresu „po” — to efekt dla składu „po”, a pytanie dotyczy składu „przed”.' },
    { value: G_PLAIN, message: 'To zwykła średnia różnic w klasach, jakby obie klasy miały po połowie sesji. Potrzebne są udziały z okresu „przed”.' },
  ],
  hints: [
    'Wagi bierzesz z okresu „przed”, średnie klas — z okresu „po”.',
    `Średnia po w składzie przed: ${fmtNum(G.shareB[0])} × ${n1(G.msA[0])} = ${n1(G.shareB[0] * G.msA[0])} i ${fmtNum(G.shareB[1])} × ${n1(G.msA[1])} = ${n1(G.shareB[1] * G.msA[1])} — teraz je dodaj.`,
    `średnia przed = ${fmtNum(G.shareB[0])} × ${n1(G.msB[0])} + ${fmtNum(G.shareB[1])} × ${n1(G.msB[1])} = ${n1(gBefore)}; efekt = ${n1(gAfterStd)} − ${n1(gBefore)} = ${fmtFixed(G_ANSWER, 2)} ms (surowo: ${fmtFixed(G_RAW, 2)} ms).`,
  ],
  solution: [
    `średnia przed = ${fmtNum(G.shareB[0])} × ${n1(G.msB[0])} + ${fmtNum(G.shareB[1])} × ${n1(G.msB[1])} = ${n1(gBefore)} ms`,
    `średnia po w składzie przed = ${fmtNum(G.shareB[0])} × ${n1(G.msA[0])} + ${fmtNum(G.shareB[1])} × ${n1(G.msA[1])} = ${n1(gAfterStd)} ms (składniki: ${n1(G.shareB[0] * G.msA[0])} i ${n1(G.shareB[1] * G.msA[1])})`,
    `efekt wyrównany = ${n1(gAfterStd)} − ${n1(gBefore)} = ${fmtFixed(G_ANSWER, 2)} ms`,
  ],
  explanation: `Surowa różnica (${fmtFixed(G_RAW, 2)} ms) jest kilka razy większa, bo po zmianie przybyło mocnego sprzętu. Po przeliczeniu na skład „przed” zostaje sama zmiana wewnątrz klas.`,
  samples: { correct: fmtNum(G_ANSWER), wrong: fmtNum(G_RAW) },
};

// ───────────── zadanie 2: predykcja na scenie ─────────────
export const Z2_CFG: Cfg = { ...CFG, after: [0.05, 0.25, 0.7] };
const z2Demo: Demo<{ res: Result }> = {
  params: [],
  init: (env) => ({ res: results(worldOf(Z2_CFG, env), Z2_CFG) }),
  view: (d) => compactScene(d.res, [], 'Skład tygodnia „po” zmienił się bardzo mocno. Słupki technik czekają na Twoją odpowiedź.'),
};
const z2: PredictTask = {
  kind: 'predykcja', id: '11.11-z2', title: 'Ogromna zmiana składu',
  prompt: `Build daje ${fmtNum(CFG.effect[0])} ms w każdej klasie sprzętu. Udział mocnego sprzętu rośnie z ${fmtPct(CFG.before[2])} do ${fmtPct(Z2_CFG.after[2])}, słabego spada z ${fmtPct(CFG.before[0])} do ${fmtPct(Z2_CFG.after[0])}. **Ile pokaże ważenie odwrotnością szansy przynależności?**`,
  input: { type: 'number', min: -4, max: 0, step: 0.05, unit: 'ms', format: (v) => `${fmtFixed(v, 2)} ms` },
  hints: [
    'Ważenie wyrównuje skład — co zostaje po wyrównaniu?',
    'W każdej klasie różnica „po − przed” jest taka sama. Średnia ważona jednakowych liczb to ta sama liczba, niezależnie od wag.',
    `Każda klasa: ${fmtNum(CFG.effect[0])} ms, więc ważenie (tak samo jak przeliczenie i warstwy) da ${fmtFixed(r2(CFG.effect[0]), 2)} ms. Surowa różnica byłaby inna.`,
  ],
  explanation: 'Zmiana składu, nawet ogromna, nie przesuwa wyniku wyrównanego, dopóki każda klasa jest obecna w obu okresach.',
  reveal: (answer, state) => {
    const r = (state as { res: Result }).res, truth = methodValue(r, 'ipw')!, raw = methodValue(r, 'raw')!;
    const verdict = effectVerdict(Number(answer), truth, raw);
    return {
      truthText: ms2(truth), verdict,
      comment: verdict === 'trafione' ? `Tak. Surowo wyszłoby ${ms2(raw)}, ale to prawie w całości zmiana składu.`
        : `Surowa różnica to ${ms2(raw)}, ale niemal całą robi zmiana składu. Zmiana składu, nawet ogromna, nie przesuwa wyniku wyrównanego, dopóki każda klasa jest obecna w obu okresach.`,
    };
  },
  demo: z2Demo,
  samples: { correct: r2(CFG.effect[0]), wrong: r2(cfgMeans(Z2_CFG).raw) },
};

// ───────────── zadanie 3: dobierz metodę ─────────────
const z3: MethodTask = {
  kind: 'dobierz-metode', id: '11.11-z3', title: 'Która technika wyrównania',
  prompt: 'Dobierz technikę do sytuacji.',
  options: [
    { id: 'przeliczenie', label: 'przeliczenie na wspólny skład' }, { id: 'wazenie', label: 'ważenie odwrotnością szansy' },
    { id: 'pary', label: 'dopasowywanie par' }, { id: 'zadna', label: 'żadna — tu wyrównanie nie pomoże' },
  ],
  scenarios: [
    { id: 'a', text: 'Jedna cecha (klasa sprzętu) z trzema wartościami. Chcę wynik dla składu graczy sprzed zmiany.', correct: 'przeliczenie', why: 'Mało warstw i znany skład odniesienia: wystarczy suma (udział klasy przed × średnia klasy po).' },
    { id: 'b', text: 'Dziesięć cech sprzed zmiany (sprzęt, region, staż, rozdzielczość…), część ciągłych.', correct: 'wazenie', why: 'Warstw byłoby za dużo, a cech ciągłych nie podzielisz na klasy bez straty. Szansę przynależności liczy model, a wagi 1 / szansa wyrównują wszystkie cechy naraz.' },
    { id: 'c', text: 'Chcę pokazać zespołowi pięćdziesiąt konkretnych sesji po zmianie, każdą obok najbardziej podobnej sesji sprzed.', correct: 'pary', why: 'Pary dają konkretnych „bliźniaków” do obejrzenia — najłatwiejsze do wyjaśnienia.' },
    { id: 'd', text: 'W tygodniu po zmianie zmienił się sposób zapisu czasu klatki.', correct: 'zadna', why: 'To zmiana pomiaru, nie składu graczy (lekcja 11.4). Żadne wyrównanie składu jej nie usunie.' },
  ],
  hints: [
    'Zapytaj: ile jest cech i czy są ciągłe? Czy chodzi o liczbę, czy o przykłady do pokazania? Czy problemem jest skład?',
    'Jedna cecha z kilkoma klasami — rachunek na udziałach; wiele cech — model szansy.',
    'a — przeliczenie, b — ważenie, c — pary, d — żadna (zmiana pomiaru).',
  ],
  explanation: 'Technika zależy od liczby i rodzaju cech oraz od celu. Żadna nie pomoże, gdy tygodnie różnią się czymś innym niż składem.',
  samples: { correct: { a: 'przeliczenie', b: 'wazenie', c: 'pary', d: 'zadna' }, wrong: { a: 'pary', b: 'przeliczenie', c: 'pary', d: 'wazenie' } },
};

// ───────────── zadanie 4: który wynik poprawny ─────────────
const T_PRZED = truthOf(CFG_HETERO, 'przed'), T_RAZEM = truthOf(CFG_HETERO, 'razem');
const z4: ChoiceTask = {
  kind: 'wybor', id: '11.11-z4', title: 'Dwa wyrównane wyniki',
  prompt: `Build pomaga słabemu sprzętowi bardziej niż mocnemu. Efekt wyrównany na skład przed: ${ms2(T_PRZED)}; ważeniem (skład obu tygodni): ${ms2(T_RAZEM)}. **Który jest poprawny?**`,
  options: [
    { id: 'oba', text: 'Oba — dotyczą innego składu graczy; im więcej słabych w składzie odniesienia, tym większy efekt.', correct: true, why: 'Tak. Skład przed ma więcej słabego sprzętu niż skład obu tygodni, a build pomaga słabym najbardziej.' },
    { id: 'przeliczenie', text: `${ms2(T_PRZED)}, bo przeliczenie jest dokładniejsze.`, correct: false, why: 'Kusi, bo przeliczenie to prosty, „dokładny” rachunek. Ale ważenie też jest dokładne — różnica bierze się z innego składu, nie z innej dokładności.' },
    { id: 'srednia', text: `Średnia z obu: ${ms2((T_PRZED + T_RAZEM) / 2)}.`, correct: false, why: 'Kusi jako kompromis. Ale taka liczba odpowiada składowi, którego nikt nie wybrał i nie opisał.' },
    { id: 'zaden', text: 'Żaden, bo się różnią.', correct: false, why: 'Kusi, bo rozbieżność wygląda na błąd. Ale ma wyjaśnienie: efekt różni się między klasami, więc zależy od składu.' },
  ],
  hints: [
    'Czy obie techniki liczą efekt dla tych samych graczy?',
    'Przeliczenie bierze udziały sprzed buildu, ważenie — obu tygodni razem. Gdzie jest więcej słabego sprzętu?',
    'Skład przed ma więcej słabych, a build pomaga im najbardziej — dlatego efekt w składzie przed jest większy. Oba wyniki są poprawne dla swoich składów.',
  ],
  explanation: 'Przy różnym efekcie w klasach wyrównany wynik zawsze trzeba podawać razem ze składem odniesienia.',
  samples: { correct: ['oba'], wrong: ['przeliczenie'] },
};

// ───────────── zadanie 5: znajdź błąd ─────────────
export const HOL_EFFECT = 1.2;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.11-z5', title: 'Samouczek w Holu',
  prompt: 'Wskaż błędne fragmenty wniosku.',
  context: 'Porównuję czas sesji w Holu przed i po nowym samouczku, wyrównując skład.',
  segments: [
    { id: 's1', text: 'Wyrównuję udział nowych graczy i klasę sprzętu — obie cechy znane przy starcie sesji.', isError: false, why: 'Dobrze: cechy sprzed zmiany, niezależne od samouczka.' },
    { id: 's2', text: 'Wyrównuję też to, czy gracz ukończył samouczek.', isError: true, why: 'Ukończenie samouczka powstało po zmianie i leży na drodze jej działania — to pośrednik. Jego wyrównanie zjada efekt.' },
    { id: 's3', text: `Po wyrównaniu efekt to ${fmtSigned(HOL_EFFECT, 1)} min, więc samouczek wydłuża sesje.`, isError: true, why: 'Wyrównanie usuwa zmianę składu, ale nie trend ani zdarzenia tego tygodnia — wniosek przyczynowy jest za mocny (lekcja 11.17).' },
    { id: 's4', text: 'Sesji z regionu, którego nie było przed zmianą, nie wyrównam — podaję wynik bez nich.', isError: false, why: 'Dobrze: brak nakładania się grup, więc uczciwie je pomija i mówi o tym.' },
  ],
  correctReasoning: 'Wyrównuję tylko cechy sprzed zmiany (nowi gracze, sprzęt), bez ukończenia samouczka. Wynik po wyrównaniu to efekt wolny od zmiany składu, ale nie od trendu i zdarzeń tygodnia — podaję go ostrożnie, z listą zagrożeń, i bez regionu, którego nie było przed zmianą.',
  hints: [
    'Kiedy powstała każda z wyrównywanych cech — przed zmianą czy po niej?',
    'Co jeszcze, poza składem graczy, różni tydzień przed i tydzień po?',
    'Błędne: s2 (pośrednik — cecha powstała po zmianie) i s3 (za mocny wniosek przyczynowy). s1 i s4 są poprawne.',
  ],
  explanation: 'Wyrównuje się tylko cechy sprzed zmiany, a wynik wyrównany nadal nie jest wolny od trendu i zdarzeń tygodnia.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
