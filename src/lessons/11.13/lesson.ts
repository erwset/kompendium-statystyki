import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { makeEnv } from '../../engine/env';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { tQuantile } from '../../stats/dist';
import {
  BASE, BETWEEN_SD, DEFAULT_SEED_X, EFFECT, EVENT, N_PLAYERS, PRE_SD, STREAM_WORLD, WEAK_SD, WEEK_SD, type World,
  covers, drawWorld, formulaTruth, numbers, round, stepNo, type Numbers, type Shown,
} from './model';
import { type Row, f2, f3, ivText, ladderActors, ladderDomain, leftActors, scene, STEP_LADDER } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { pairCoverFormula, traps } from './traps';

export interface State { phase: number; w: World | null }
const setup = (_env: Env): State => ({ phase: 0, w: null });
const N = (s: State): Numbers => numbers(s.w!);
const FT = formulaTruth();
const T_RAW = tQuantile(0.975, N_PLAYERS - 2);

function rowsFor(n: Numbers, phase: number): Row[] {
  const r: Row[] = [];
  if (phase >= 2) r.push({ key: 'A', label: 'A: przed/po, 2 grupy', s: n.sA, color: 'neutral', slot: 0 }, { key: 'B', label: 'B: przed/po, pary', s: n.sB, color: 'neutral', slot: 1 });
  if (phase >= 4) r.push({ key: 'C', label: 'C: z buildem − bez', s: n.sC, color: 'neutral', slot: 2 });
  if (phase >= 5) r.push({ key: 'D', label: 'D: C + korekta', s: n.sD, color: 'accent', slot: 3 });
  if (phase >= 6) r.push({ key: 'E', label: 'E: C + zmiana (θ = 1)', s: n.sE, color: 'neutral', slot: 4 }, { key: 'F', label: 'F: korekta, 2 dni', s: n.sFD, color: 'accent', slot: 5 });
  return r;
}
const domainOf = (s: State): [number, number] => {
  if (!s.w) return [-2.5, 1];
  const n = N(s);
  return ladderDomain([n.sA, n.sB, n.sC, n.sD, n.sE, n.sFD].flatMap((v) => [v.lo, v.hi]));
};
const CAPTIONS = [
  `Za chwilę: ${fmtInt(N_PLAYERS)} graczy, każdy zmierzony w dwóch tygodniach.`,
  'Kropka = gracz. Szara przekątna: tydzień 2 równy tygodniowi 1.',
  'Gracze z buildem: tygodnie osobno (szerokie) i różnice tydzień 2 − tydzień 1 (wąskie).',
  'Przerywana linia: prawdziwy efekt buildu, znany tylko w symulacji.',
  'Tydzień 2: gracze z buildem (pomarańczowe) kontra bez (niebieskie).',
  'Po korekcie chmura leży poziomo: tydzień 1 nie przewiduje już wyniku.',
  'E odejmuje cały tydzień 1, F to korekta słabszym pomiarem sprzed zmiany.',
  'Ten sam rachunek pasuje do stref, serwerów i poziomów.',
  'Wąsko i bez obciążenia: korekta po losowym przydziale (D).',
];
const LEFT = [[0, 0], [0, 0], [0, 2], [0, 2], [0, 0], [1, 0], [1, 0], [1, 0], [1, 0]] as const;
function viewAt(s: State, cloud: number, hist: number, rowsPhase: number): SceneSpec {
  const rows = s.w ? rowsFor(N(s), rowsPhase) : [];
  return scene(leftActors(s.w, cloud, hist), ladderActors(rows, STEP_LADDER(domainOf(s), rowsPhase >= 3)), CAPTIONS[s.phase]);
}
const view = (s: State): SceneSpec => viewAt(s, LEFT[s.phase][0], LEFT[s.phase][1], s.phase);

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const halfFormula = (name: string, s: Shown, tag?: string): LiveFormula => ({
  result: term(`połowa szerokości ${name}`, s.half, f2(s.half), tag),
  expr: [term('mnożnik t', s.t, fmtFixed(s.t, 2)), '×', term(`błąd ${name}`, s.se, f3(s.se))],
});
const sqrtFormula = (label: string, r: number, squared: boolean): LiveFormula => {
  const v = Math.sqrt(1 - (squared ? r * r : r));
  return { result: term(label, v, f3(v)), expr: ['√(1 −', term('korelacja', r, f3(r)), squared ? '²)' : ')'] };
};

// ── predykcje ──
export const PREDICT_COVER = '11.13-p-pary', PREDICT_RATIO = '11.13-p-razy';
const predictCover: PredictTask = {
  kind: 'predykcja', id: PREDICT_COVER, title: 'Czy wąski znaczy trafny',
  prompt: 'Przedział z par (wiersz B) jest bardzo wąski. W symulacji znamy prawdziwy efekt buildu. **Czy przedział B go obejmuje?**',
  input: { type: 'choice', options: [{ id: 'tak', text: 'Tak — jest wąski, więc dokładny' }, { id: 'nie', text: 'Nie' }, { id: 'nie-wiadomo', text: 'Nie da się powiedzieć' }] },
  hints: [
    'Pomyśl, co jeszcze zmieniło się między tygodniem 1 a tygodniem 2.',
    'Różnica w parze zawiera wszystko, co zmieniło się między tygodniami: build i wszystko inne naraz.',
    `W tygodniu 2 wszystkim graczom spadło o ${fmtNum(-EVENT)} ms przez nowe sterowniki. Środek B to więc około ${fmtNum(EFFECT)} − ${fmtNum(-EVENT)} = ${fmtNum(EFFECT + EVENT)} ms, a przedział ma tylko ok. ± ${fmtNum(T_RAW * Math.sqrt(2 * WEEK_SD ** 2 / (N_PLAYERS / 2)), 1)} ms.`,
  ],
  explanation: `Pary usuwają różnice między graczami, ale nie zmiany w czasie. Środek B to efekt buildu razem ze sterownikami, około ${fmtNum(EFFECT + EVENT)} ms zamiast ${fmtNum(EFFECT)} ms.`,
  reveal: (answer, state) => {
    const n = N(state as State), hit = covers(n.sB, EFFECT);
    const truthText = hit ? `w tym losowaniu wyjątkowo tak: ${ivText(n.sB)} obejmuje ${fmtNum(EFFECT)}` : `nie: ${ivText(n.sB)} nie obejmuje ${fmtNum(EFFECT)}`;
    if (answer === 'nie') return { truthText, verdict: 'trafione', comment: hit ? `Rozumowanie dobre. Tym razem szum przesunął wynik w stronę prawdy, ale zwykle (ok. ${fmtPct(1 - pairCoverFormula().share, 0)} losowań) przedział B jej nie obejmuje, bo stoi wokół złej liczby.` : 'Tak. Przedział jest wąski, ale wokół efektu buildu razem ze sterownikami.' };
    if (answer === 'tak') return { truthText, verdict: 'daleko', comment: 'Wąski przedział mówi tylko, że szumu jest mało. Nie mówi, że środek stoi w dobrym miejscu: pary nie odróżniają buildu od sterowników.' };
    return { truthText, verdict: 'blisko', comment: 'W prawdziwych danych nie znalibyśmy prawdy. W symulacji ją znamy i widać, że środek B przesunęło zdarzenie współbieżne.' };
  },
  samples: { correct: 'nie', wrong: 'tak' },
};

export function ratioVerdict(g: number, truth: number, mistake: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= 0.2) return 'trafione';
  if (Math.abs(g - mistake) < d) return 'daleko';  // wzór par √(1 − korelacja) zamiast √(1 − korelacja²)
  return d <= 0.6 ? 'blisko' : 'daleko';
}
export const ratioTruth = (n: Numbers): number => n.sC.se / n.sD.se;
export const ratioMistake = (n: Numbers): number => 1 / Math.sqrt(1 - n.r3);
const DEFAULT_N = numbers(drawWorld(makeEnv(DEFAULT_SEED_X, {}).rng(STREAM_WORLD), BASE));
const predictRatio: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATIO, title: 'Ile razy węższy',
  prompt: 'Przedział C jest szeroki, bo porównuje różnych graczy. Teraz od wyniku każdego gracza w tygodniu 2 odejmiemy tę część, którą przewiduje jego tydzień 1. Korelacja tygodni jest wysoka (krok 1). **Ile razy węższy będzie przedział po takiej korekcie niż w wierszu C?**',
  input: { type: 'number', min: 1, max: 20, step: 0.1, unit: 'razy', format: (v) => krotnie(v) },
  hints: [
    'Korekta usuwa z rozrzutu tę część, którą przewiduje tydzień 1. Im wyższa korelacja, tym więcej usuwa.',
    'Po korekcie zostaje ułamek (1 − korelacja²) wariancji, więc szerokość mnoży się przez pierwiastek z tego ułamka.',
    `Przy korelacji ${fmtNum(FT.r, 3)}: szerokość × √(1 − ${fmtNum(FT.r, 3)}²) = szerokość × ${fmtNum(FT.cupedRatio, 3)}, czyli przedział ok. ${krotnie(1 / FT.cupedRatio)} węższy.`,
  ],
  explanation: 'Przy korekcie szerokość mnoży się przez √(1 − korelacja²), nie przez √(1 − korelacja) jak w parach.',
  reveal: (answer, state) => {
    const n = N(state as State), truth = ratioTruth(n), v = ratioVerdict(Number(answer), truth, ratioMistake(n));
    const comment = v === 'trafione' ? 'Dobrze: zostaje √(1 − korelacja²) szerokości.'
      : Math.abs(Number(answer) - ratioMistake(n)) < Math.abs(Number(answer) - truth) ? `To wynik wzoru par, 1 / √(1 − korelacja) = ${krotnie(ratioMistake(n))}. Korekta zostawia √(1 − korelacja²) szerokości, a to więcej niż √(1 − korelacja).`
        : 'Szerokość mnoży się przez √(1 − korelacja²). Przy korelacji bliskiej 1 to mała liczba, ale nie tak mała jak w parach.';
    return { truthText: `${krotnie(truth)} (± ${f2(n.sC.half)} → ± ${f2(n.sD.half)})`, verdict: v, comment };
  },
  samples: { correct: round(ratioTruth(DEFAULT_N), 1), wrong: round(ratioMistake(DEFAULT_N), 1) },
};

// ── kroki ──
const steps: Array<Step<State>> = [
  {
    id: 'gracz', title: 'Ten sam gracz dwa razy',
    what: (s) => `Każda kropka to jeden z ${fmtInt(s.w!.x.length)} graczy: w poziomie jego średni czas klatki w tygodniu 1, w pionie w tygodniu 2. Chmura leży wąsko wzdłuż przekątnej: [[korelacja]] tygodni wynosi w tym losowaniu ${f3(N(s).a.r)}. To [[dane sparowane]]: każdy gracz ma parę pomiarów.`,
    why: 'Gracze różnią się o kilka milisekund (sprzęt, ustawienia) i te różnice są w obu tygodniach te same. To [[zmienność między jednostkami]]: większość różnic między wynikami to różnice między graczami, a nie między tygodniami.',
    formulas: (s) => [{
      result: term('korelacja ze wzoru', FT.r, fmtNum(FT.r, 3)),
      expr: [term('rozrzut między graczami do kwadratu', BETWEEN_SD ** 2, fmtNum(BETWEEN_SD ** 2, 2)), '/', term('wariancja tygodnia gracza', BETWEEN_SD ** 2 + WEEK_SD ** 2, fmtNum(BETWEEN_SD ** 2 + WEEK_SD ** 2, 2))],
      note: `Wariancja tygodnia gracza = ${fmtNum(BETWEEN_SD)}² + ${fmtNum(WEEK_SD)}² (rozrzut graczy i szum tygodnia). Z danych w tym losowaniu: ${f3(N(s).a.r)}.`,
    }],
    apply: (s, env) => ({ ...s, phase: 1, w: drawWorld(env.rng(STREAM_WORLD), BASE) }),
  },
  {
    id: 'pary', title: 'Pary przed i po',
    what: (s) => { const n = N(s); return `Bierzemy ${fmtInt(n.a.nB)} graczy z buildem. Wiersz A traktuje ich tydzień 1 i tydzień 2 jak dwie niezależne grupy: wynik ${f2(n.sA.est)} ms, przedział ${ivText(n.sA)}. Wiersz B liczy dla każdego gracza [[różnica w parze|różnicę w parze]] (tydzień 2 − tydzień 1) i dopiero ją uśrednia: ten sam wynik, przedział ${ivText(n.sB)}. Na scenie histogram różnic jest dużo węższy niż histogramy tygodni.`; },
    why: (s) => `Odejmując wynik gracza od niego samego, usuwamy jego stały poziom — zostaje tylko szum tygodni. Dlatego przedział B jest ${krotnie(N(s).sA.se / N(s).sB.se)} węższy niż A. Wzór na ten stosunek to √(1 − korelacja): im silniej tydzień 1 przewiduje tydzień 2, tym więcej szumu znika.`,
    formulas: (s) => {
      const n = N(s);
      return [
        { result: term('błąd par', n.sB.se, f3(n.sB.se), 'B'), expr: [term('odchylenie różnic', n.sd3, f3(n.sd3)), '/', term('pierwiastek z liczby par', n.sqrt3, f3(n.sqrt3))] },
        halfFormula('B', n.sB, 'B'),
        { result: term('błąd jak dla dwóch grup', n.sA.se, f3(n.sA.se), 'A'), expr: ['√(', term('wariancja tygodnia 1', n.vxB2, f2(n.vxB2)), '/', term('liczba graczy', n.a.nB, fmtInt(n.a.nB)), '+', term('wariancja tygodnia 2', n.vyB2, f2(n.vyB2)), '/', term('liczba graczy', n.a.nB, fmtInt(n.a.nB)), ')'] },
        halfFormula('A', n.sA, 'A'),
        { result: term('stosunek szerokości z danych', n.ratioPair, f3(n.ratioPair)), expr: [term('błąd par', n.sB.se, f3(n.sB.se)), '/', term('błąd jak dla dwóch grup', n.sA.se, f3(n.sA.se))] },
        { ...sqrtFormula('stosunek ze wzoru', n.r3, false), note: 'Wzór zakłada ten sam rozrzut w obu tygodniach, więc z danymi zgadza się w przybliżeniu.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 3, lead: 'Kropki graczy z buildem spadają na dwa histogramy tygodni, potem na histogram różnic.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next)
        : viewAt(next, 0, t < 0.5 ? ease(t / 0.5) : 1 + ease((t - 0.5) / 0.5), t < 0.5 ? prev.phase : next.phase)),
    },
  },
  {
    id: 'prawda', title: 'Wąsko, ale wokół czego?', predict: predictCover,
    what: (s) => { const n = N(s), hit = covers(n.sB, EFFECT); return `Na drabinie pojawia się przerywana linia prawdy: build zmienia czas klatki o ${fmtNum(EFFECT)} ms. W tygodniu 2 wszystkim graczom spadło też ${fmtNum(-EVENT)} ms przez nowe sterowniki — to [[zdarzenie współbieżne]]. Przedział B ${ivText(n.sB)} ${hit ? 'w tym losowaniu wyjątkowo sięga prawdy, ale jego środek' : 'nie obejmuje prawdy: jego środek'} ${f2(n.sB.est)} ms to build razem ze sterownikami (${fmtNum(EFFECT)} − ${fmtNum(-EVENT)} = ${fmtNum(EFFECT + EVENT)} ms).`; },
    why: 'Pary zmniejszają szum, ale nie [[obciążenie]]: porównanie przed/po tych samych graczy dalej miesza efekt buildu z tym, co zdarzyło się „i tak”. Wąski przedział wokół złej liczby daje fałszywą pewność.',
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'losowa', title: 'Losowa połowa w tym samym tygodniu',
    what: (s) => { const n = N(s), zero = covers(n.sC, 0); return `Porównujemy w tygodniu 2 graczy z buildem i bez (wiersz C): ${f2(n.sC.est)} ms, przedział ${ivText(n.sC)}${zero ? ' — obejmuje 0, więc nie odróżniamy efektu od jego braku' : ' — w tym losowaniu nie obejmuje 0, ale jest szeroki'}. Sterowniki dotknęły obu grup, więc w różnicy się znoszą.`; },
    why: (s) => `[[losowy przydział|Losowy przydział]] usuwa obciążenie: grupy różnią się tylko buildem. Ale wrócił rozrzut między graczami, bo porównujemy różnych graczy — przedział C jest ${krotnie(N(s).sC.se / N(s).sB.se)} szerszy niż B. Teraz trzeba odzyskać precyzję bez porównania „przed/po”.`,
    formulas: (s) => {
      const n = N(s);
      return [
        { result: term('błąd C', n.sC.se, f3(n.sC.se), 'C'), expr: ['√(', term('wariancja z buildem', n.vyB2, f2(n.vyB2)), '/', term('liczba z buildem', n.a.nB, fmtInt(n.a.nB)), '+', term('wariancja bez buildu', n.vyA2, f2(n.vyA2)), '/', term('liczba bez buildu', n.a.nA, fmtInt(n.a.nA)), ')'] },
        halfFormula('C', n.sC, 'C'),
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'cuped', title: 'Korekta pomiarem sprzed zmiany', predict: predictRatio,
    what: (s) => { const n = N(s); return `Od wyniku gracza w tygodniu 2 odejmujemy tę część, którą przewiduje jego tydzień 1. To [[korekta pomiarem sprzed zmiany]] (CUPED, regression adjustment). [[współczynnik korekty|Współczynnik korekty]] θ (adjustment coefficient, theta) mówi, ile milisekund tygodnia 2 przypada na milisekundę tygodnia 1: tu ${f3(n.theta3)}. Wynik skorygowany = wynik w tygodniu 2 − θ × (wynik w tygodniu 1 − średnia tygodnia 1 wszystkich graczy). Na scenie kropki przesunęły się w pionie i chmura leży poziomo. Wiersz D: ${f2(n.sD.est)} ms, przedział ${ivText(n.sD)}, ${krotnie(ratioTruth(n))} węższy niż C.`; },
    why: (s) => { const n = N(s); return `Korekta odjęła od różnicy grup θ × (średnia tygodnia 1 z buildem − średnia bez buildu) = ${f3(n.theta3)} × ${n.dx3 < 0 ? `(${f3(n.dx3)})` : f3(n.dx3)} = ${f2(n.shift)} ms, czyli przypadkową nierównowagę, z którą grupy wystartowały. Przy losowym przydziale ta nierównowaga jest przeciętnie zerowa, więc korekta nie przesuwa wyniku w żadną stronę systematycznie. Usuwa tylko tę część rozrzutu, którą przewiduje tydzień 1.`; },
    formulas: (s) => {
      const n = N(s);
      return [
        { result: term('θ', n.theta3, f3(n.theta3)), expr: [term('kowariancja tygodnia 2 z tygodniem 1', n.cov2, f2(n.cov2)), '/', term('wariancja tygodnia 1', n.var2, f2(n.var2))], note: `Ze wzoru: ${fmtNum(BETWEEN_SD ** 2, 2)} / ${fmtNum(BETWEEN_SD ** 2 + PRE_SD ** 2, 2)} = ${fmtNum(BETWEEN_SD ** 2 / (BETWEEN_SD ** 2 + PRE_SD ** 2), 3)}.` },
        halfFormula('D', n.sD, 'D'),
        { result: term('stosunek szerokości z danych', n.ratioCuped, f3(n.ratioCuped)), expr: [term('błąd D', n.sD.se, f3(n.sD.se)), '/', term('błąd C', n.sC.se, f3(n.sC.se))] },
        { ...sqrtFormula('stosunek ze wzoru', n.r3, true), note: 'Korelacja z danych; wzór zakłada ten sam rozrzut w obu grupach.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 5 }),
    animate: {
      duration: 2.5, lead: 'Każda kropka przesuwa się w pionie o tę część wyniku, którą przewiduje tydzień 1.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : viewAt(next, ease(t), 0, t < 0.5 ? prev.phase : next.phase)),
    },
  },
  {
    id: 'zmiana', title: 'Korekta a „zmiana na graczu”',
    what: (s) => {
      const n = N(s), dE = n.sE.half - n.sD.half, dF = n.sFE.half - n.sFD.half;
      const rel = (d: number): string => (d > 0 ? 'szerszy niż' : d < 0 ? 'w tym losowaniu węższy niż' : 'taki sam jak');
      return `Wiersz E odejmuje od tygodnia 2 cały tydzień 1 (θ = 1, „zmiana na graczu”): ± ${f2(n.sE.half)} ms, ${Math.abs(dE) <= 0.02 ? 'prawie tyle samo co' : rel(dE)} korekta (± ${f2(n.sD.half)}). Wiersz F: pomiar sprzed zmiany to tylko 2 dni tygodnia 1 (szum ${fmtNum(WEAK_SD)} ms zamiast ${fmtNum(PRE_SD)} ms). Korelacja spada do ${f3(n.rw3)}, θ do ${f3(n.thetaW3)}; korekta daje ± ${f2(n.sFD.half)} ms, a zmiana na graczu ± ${f2(n.sFE.half)} ms — ${rel(dF)} korekta.`;
    },
    why: 'Korekta dobiera θ z danych tak, żeby rozrzut po korekcie był najmniejszy. Dlatego (poza drobnym szumem oszacowania θ) nie jest gorsza od porównania surowego (θ = 0) ani od zmiany na graczu (θ = 1). Wygrywa wyraźnie, gdy pomiar sprzed zmiany jest słabszy niż wynik: wtedy odjęcie całego tygodnia 1 dokłada jego szum.',
    formulas: (s) => { const n = N(s); return [halfFormula('E', n.sE, 'E'), halfFormula('F (korekta)', n.sFD, 'F'), halfFormula('F (zmiana na graczu)', n.sFE)]; },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'warunek', title: 'Te same strefy, te same serwery',
    what: 'Ten sam rachunek działa dla każdej jednostki mierzonej dwa razy: strefy, serwera, poziomu (zadanie 3). Warunki: pomiar sprzed zmiany pochodzi sprzed wdrożenia, więc nie zawiera efektu, a metryka ma tę samą definicję w obu okresach.',
    why: 'Korekta jest bezpieczna tylko wtedy, gdy zmienna korygująca nie mogła zostać zmieniona przez build. Zmienna zmierzona po zmianie może być [[pośrednik|pośrednikiem]]: niesie część efektu, a korekta ją zjada (pułapka 2).',
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => { const n = N(s), narrower = n.sB.half < n.sD.half; return `Porównanie tygodnia 2 „z buildem kontra bez” skorygowane wynikiem z tygodnia 1 daje ${f2(n.sD.est)} ms z przedziałem ${ivText(n.sD)} — o ${fmtInt(n.pct)}% węższym niż bez korekty. Same pary przed/po dałyby przedział ${narrower ? 'jeszcze węższy' : 'podobnie wąski'} (${ivText(n.sB)}), ale wokół ${f2(n.sB.est)} ms: wliczyłyby sterowniki.`; },
    why: `Precyzję daje pomiar sprzed zmiany, brak obciążenia daje losowy przydział — potrzebne są oba. Kroki ${stepNo('pary')}–${stepNo('prawda')} pokazały precyzję bez trafności, krok ${stepNo('losowa')} trafność bez precyzji.`,
    formulas: (s) => { const n = N(s); return [{ result: term('zawężenie przedziału', n.pct / 100, `${fmtInt(n.pct)}%`), expr: ['1', '−', term('stosunek szerokości D / C', n.ratioCuped, f3(n.ratioCuped))] }]; },
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.13', title: 'Gracze różnią się o kilka ms, build zmienia pół — jak to zobaczyć?', part: 11, level: 'rdzeń', requires: ['8.C0'], defaultSeed: DEFAULT_SEED_X,
  question: `${fmtInt(N_PLAYERS)} stałych graczy Areny grało w obu tygodniach. W tygodniu 2 połowa z nich (wybrana [[skrót|skrótem]] identyfikatora) dostała build 1.6, połowa została na 1.5. Gracze bardzo różnią się między sobą (sprzęt, ustawienia: rozrzut średniego czasu klatki gracza ok. ${fmtNum(BETWEEN_SD)} ms), a build zmienia czas klatki o ułamek milisekundy. Porównanie tygodnia 2 „z buildem kontra bez” daje przedział o połowie szerokości ok. ${fmtNum(round(T_RAW * FT.seRaw, 1))} ms — szerszy niż sam efekt. **Jak wykorzystać to, że znamy wynik każdego gracza z tygodnia 1, żeby przedział zwęził się o ponad połowę?**`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
