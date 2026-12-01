/**
 * 14.20 — zadania: studium „który z dwunastu wygranych jest prawdziwy” (cztery etapy), przedział różnicy efektów,
 * predykcja na scenie (jeden segment istotny, drugi nie) i znajdź błąd w raporcie.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import {
  ALPHA, BH_ROWS, CHANCE_WINS, IDX, MULT_HW, SECTIONS, STEP, STEP_STRONG, WINNERS, WINNER_P, WEAK_NEW_N, WEAK_OLD_N, Z95,
  contrast, exactlyOneChance, truthOf, weakPower,
} from './model';
import { SMALL, f1, f2, f3, f5, fThr, forestScene, rowLabel, type ForestRow } from './scene';
import { makeWeakDemo, type WeakState } from './traps';

const R = STEP.rows, O = STEP.overall;
const z95 = fmtNum(Z95), a05 = fmtNum(ALPHA), half = fmtNum(ALPHA / 2, 3);
const gracze = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');

// ───────────────────────────── studium: dwanaście „wygranych” ─────────────────────────────

const WIN_LIST = WINNERS.map((w, i) => `(${fmtInt(i + 1)}) ${w.name}: nadwyżka +${f1(w.excess)}, błąd ${f2(w.se)}, p ${f5(WINNER_P[i])}`).join('; ');
const T_BH = (k: number): number => (k * ALPHA) / SECTIONS;

const sA: NumericTask = {
  kind: 'liczbowe', id: '14.20-z1a', title: 'Ilu wygranych z samego przypadku',
  prompt: `Pulpit sprawdził **${fmtInt(SECTIONS)} przekrojów**. „Wygrany” to przekrój, w którym efekt jest większy niż ogólny, z wartością p poniżej ${a05} (liczy się tylko strona „lepiej”). **Ilu wygranych spodziewasz się z samego przypadku, gdyby żaden przekrój nie był prawdziwy?**`,
  answer: Math.round(CHANCE_WINS), tolerance: 1, answerText: fmtInt(Math.round(CHANCE_WINS)),
  mistakes: [
    { value: SECTIONS * ALPHA, tolerance: 0.4, message: `To szansa ${fmtPct(ALPHA)} dla obu stron naraz. Wygrany liczy się tylko po stronie „lepiej”.` },
    { value: WINNERS.length, tolerance: 0.4, message: 'To liczba wygranych z listy, a pytanie dotyczy tego, ile dałby sam przypadek.' },
    { value: 0, tolerance: 0.4, message: 'Nawet gdy nic nie działa, każdy przekrój ma szansę wygrać. Przy wielu przekrojach to się sumuje.' },
  ],
  hints: [
    'Policz, ile przekrojów sprawdzono, a nie ile z nich wygrało.',
    `Przekrój bez prawdziwego efektu ma szansę ${a05} na p poniżej ${a05}, ale tylko połowa tych przypadków to strona „lepiej”.`,
    `liczba przekrojów × szansa wygranej = ${fmtInt(SECTIONS)} × ${half} = ${fmtNum(CHANCE_WINS)}`,
  ],
  solution: [`szansa wygranej z przypadku = ${a05} / 2 = ${half}`, `spodziewanych wygranych = liczba przekrojów × szansa wygranej = ${fmtInt(SECTIONS)} × ${half} = ${fmtNum(CHANCE_WINS)}`],
  explanation: `Lista ma ${fmtInt(WINNERS.length)} wygranych, a sam los daje średnio ${fmtNum(CHANCE_WINS)}. Sama liczba wygranych nie mówi więc, że któryś przekrój działa.`,
  samples: { correct: fmtInt(Math.round(CHANCE_WINS)), wrong: '0' },
};

const sB: NumericTask = {
  kind: 'liczbowe', id: '14.20-z1b', title: 'Próg dla drugiego p',
  prompt: `Wygrane z listy posortowano po wartości p: ${WIN_LIST}. Procedura Benjaminiego–Hochberga porównuje k-te najmniejsze p z progiem k × ${a05} / liczba przekrojów. **Ile wynosi próg dla drugiego najmniejszego p (przekrój 2)?**`,
  answer: T_BH(2), tolerance: 0.000005, answerText: fThr(T_BH(2)),
  mistakes: [
    { value: T_BH(1), tolerance: 0.000002, message: 'To próg dla pierwszego p. Drugie ma numer miejsca 2.' },
    { value: (2 * ALPHA) / WINNERS.length, tolerance: 0.0001, message: 'Dzielisz przez liczbę wygranych. Próg dzieli się przez liczbę wszystkich sprawdzonych przekrojów.' },
    { value: ALPHA / WINNERS.length, tolerance: 0.00005, message: 'Dzielisz przez liczbę wygranych i pomijasz numer miejsca. Próg dzieli się przez liczbę wszystkich sprawdzonych przekrojów i mnoży przez numer miejsca.' },
    { value: ALPHA, tolerance: 0.0005, message: 'To sam poziom istotności. Brakuje numeru miejsca i dzielenia przez liczbę przekrojów.' },
  ],
  hints: [
    'Policz, ile przekrojów sprawdzono, nie ile wygrało.',
    `Próg rośnie z numerem miejsca: dla pierwszego p to ${fThr(T_BH(1))}.`,
    `próg = k × ${a05} / liczba przekrojów = 2 × ${a05} / ${fmtInt(SECTIONS)} = ${fThr(T_BH(2))}`,
  ],
  solution: [`próg dla k-tego p = k × poziom istotności / liczba przekrojów = 2 × ${a05} / ${fmtInt(SECTIONS)} = ${fThr(T_BH(2))}`],
  explanation: `Próg dzieli się przez liczbę sprawdzonych przekrojów (${fmtInt(SECTIONS)}), bo tyle razy los mógł dać fałszywy alarm. Drugie p to ${f5(WINNER_P[1])}, czyli leży powyżej progu ${fThr(T_BH(2))}.`,
  samples: { correct: fThr(T_BH(2)), wrong: fThr(T_BH(1)) },
};

const passCount = BH_ROWS.filter((r) => r.pass).length;
const sC: ChoiceTask = {
  kind: 'wybor', id: '14.20-z1c', title: 'Które przekroje przechodzą poprawkę',
  prompt: `Porównaj wszystkie wartości p z listy z ich progami (k × ${a05} / ${fmtInt(SECTIONS)}). Zostawiamy wszystko do największego k, którego p mieści się w progu. **Które wygrane przechodzą poprawkę?**`,
  options: [
    { id: 'pierwszy', correct: passCount === 1, text: `Tylko (1) ${WINNERS[0].name}`, why: `Tak: p = ${f5(BH_ROWS[0].p)} jest poniżej progu ${fThr(BH_ROWS[0].threshold)}, a już drugie p (${f5(BH_ROWS[1].p)}) leży powyżej progu ${fThr(BH_ROWS[1].threshold)}, i tak jest dalej do końca listy.` },
    { id: 'wszystkie', correct: false, text: `Wszystkie ${fmtInt(WINNERS.length)}, bo każdy ma p poniżej ${a05}`, why: `Kusi, bo ${a05} to zwykły próg istotności. Ale przy ${fmtInt(SECTIONS)} przekrojach próg ${a05} przepuszcza średnio ${fmtNum(CHANCE_WINS)} wygranych z samego przypadku.` },
    { id: 'zaden', correct: false, text: 'Żaden, bo wszystkie wyłowiono po fakcie', why: `Kusi, bo przekroje po fakcie budzą nieufność. Ale poprawka nie odrzuca wszystkiego: p pierwszego przekroju jest tak małe, że mieści się w progu przeznaczonym dla ${fmtInt(SECTIONS)} przekrojów.` },
    { id: 'dwa', correct: false, text: `(1) i (2), bo oba mają p poniżej ${fmtNum(0.005, 3)}`, why: `Kusi, bo ${f5(WINNER_P[1])} wygląda na bardzo małe. Ale próg dla drugiego p to ${fThr(BH_ROWS[1].threshold)}, a ${f5(WINNER_P[1])} jest od niego większe.` },
  ],
  hints: ['Porównuj każde p z jego własnym progiem, nie z jednym wspólnym progiem.', `Progi to ${fThr(BH_ROWS[0].threshold)}, ${fThr(BH_ROWS[1].threshold)}, ${fThr(BH_ROWS[2].threshold)} i tak dalej, każdy o ${fThr(BH_ROWS[0].threshold)} większy.`,
    `p(1) = ${f5(BH_ROWS[0].p)} ≤ ${fThr(BH_ROWS[0].threshold)}: zostaje. p(2) = ${f5(BH_ROWS[1].p)} > ${fThr(BH_ROWS[1].threshold)}: odpada. Dalsze p są jeszcze większe niż ich progi, więc nic więcej nie przechodzi.`],
  explanation: `Przechodzi tylko przekrój (1). Reszta mieści się w tym, co daje sam los przy ${fmtInt(SECTIONS)} przekrojach.`,
  samples: { correct: ['pierwszy'], wrong: ['wszystkie'] },
};

const sD: ChoiceTask = {
  kind: 'wybor', id: '14.20-z1d', title: 'Co zrobić z przekrojem (1)',
  prompt: `Przekrój (1) ${WINNERS[0].name} przeszedł poprawkę. Zmierzona nadwyżka to +${f1(WINNERS[0].excess)} min. **Co z nim zrobić?**`,
  options: [
    { id: 'test', correct: true, text: 'Zaplanować osobny test nastawiony na ten jeden segment', why: 'Tak: przekrój został wyłowiony po fakcie, więc zmierzona nadwyżka jest raczej zawyżona (najlepszy z wielu wyników zwykle jest). Osobny test z planem ustalonym przed startem da uczciwy efekt.' },
    { id: 'wdroz', correct: false, text: 'Wdrożyć zmianę tylko w tym segmencie, bo przeszedł poprawkę', why: 'Kusi, bo poprawka go potwierdziła. Ale potwierdziła tylko, że to raczej nie przypadek. Wielkość efektu jest zawyżona przez wybór najlepszego z wielu, więc nie wiemy, czy wdrożenie się opłaci.' },
    { id: 'szum', correct: false, text: 'Uznać za szum i zapomnieć', why: `Kusi, bo przekroje po fakcie zwykle są szumem. Ale ten przekrój ma p tak małe, że przy ${fmtInt(SECTIONS)} przekrojach to mało prawdopodobne jako szum, więc warto go sprawdzić.` },
  ],
  hints: ['Zastanów się, co poprawka sprawdziła, a czego nie sprawdziła.', 'Poprawka mówi, że przekrój raczej nie jest przypadkiem. Nie mówi, ile naprawdę zyskują gracze w tym segmencie.', 'Segment wyłowiony po fakcie jest hipotezą: sprawdza się ją osobnym testem.'],
  explanation: 'Segmenty wybrane przed testem to pytania. Przekroje wyłowione po teście to hipotezy do osobnego sprawdzenia.',
  samples: { correct: ['test'], wrong: ['wdroz'] },
};

const study: Task = {
  kind: 'studium', id: '14.20-z1', title: 'Który z dwunastu „wygranych” jest prawdziwy',
  intro: `Analityk z innego zespołu przysłał listę ${fmtInt(WINNERS.length)} „wygranych” przekrojów wyłowionych z ${fmtInt(SECTIONS)} przekrojów pulpitu (ulubiona strefa, pora gry, dzień tygodnia, długość sesji i ich kombinacje). „Wygrany” = efekt w przekroju większy niż ogólny (nadwyżka) z p poniżej ${a05}. Lista posortowana po p: ${WIN_LIST}.`,
  prompt: 'Przejdź cztery etapy: ile wygranych daje przypadek, jaki jest próg poprawki, które przekroje go przechodzą i co zrobić z tym, który przeszedł.',
  hints: ['Zacznij od liczby sprawdzonych przekrojów.', `Progi Benjaminiego–Hochberga rosną z numerem miejsca: ${[1, 2, 3].map((k) => fThr(T_BH(k))).join('; ')}… Porównaj każde p z jego progiem.`, 'Wynik: sam przypadek daje około dziesięciu wygranych, poprawka zostawia tylko pierwszy przekrój, a ten wymaga osobnego testu.'],
  explanation: `Lista ${fmtInt(WINNERS.length)} wygranych z ${fmtInt(SECTIONS)} przekrojów to prawie tyle, ile daje sam los. Poprawka zostawia jeden przekrój, a i jego efekt trzeba sprawdzić osobnym testem.`,
  stages: [sA, sB, sC, sD],
};

// ───────────────────────────── zadanie 2: dolny koniec przedziału różnicy ─────────────────────────────

const Z2 = { old: { effect: R[IDX.sredniDawni].effect, se: 0.24 }, nu: { effect: R[IDX.sredniNowi].effect, se: 0.47 } };
const c2 = contrast(Z2.nu, Z2.old);
const SUM2 = Z2.old.se ** 2 + Z2.nu.se ** 2;
const z2Scene = (): SceneSpec => {
  const mk = (r: (typeof R)[number], slot: number, se: number): ForestRow => ({ key: r.id, slot, label: rowLabel(r), effect: r.effect, lower: r.effect - Z95 * se, upper: r.effect + Z95 * se, color: 'blue', info: `${r.label}: ${f1(r.effect)} min` });
  return forestScene({ layout: SMALL, rows: [mk(R[IDX.sredniDawni], 0, Z2.old.se), mk(R[IDX.sredniNowi], 1, Z2.nu.se)], caption: 'Dwa segmenty średniego sprzętu z przedziałami 95%.' });
};
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.20-z2', title: 'Przedział różnicy efektów', unit: 'min',
  prompt: `Średni sprzęt: dawni zyskali +${f1(Z2.old.effect)} min (błąd ${f2(Z2.old.se)}), nowi +${f1(Z2.nu.effect)} min (błąd ${f2(Z2.nu.se)}). **Podaj dolny koniec przedziału 95% dla różnicy nowi − dawni** (mnożnik ${z95}, dwa miejsca po przecinku).`,
  answer: c2.lower, tolerance: 0.03, answerText: `${f2(c2.lower)} min`,
  mistakes: [
    { value: c2.diff - Z95 * (Z2.old.se + Z2.nu.se), tolerance: 0.02, message: 'Błędy dodajesz zwykłym dodawaniem. Błąd różnicy to pierwiastek z sumy ich kwadratów.' },
    { value: c2.diff - Z95 * Z2.nu.se, tolerance: 0.02, message: 'Bierzesz tylko większy z dwóch błędów. Różnica ma w sobie błąd obu segmentów.' },
    { value: Z2.nu.effect - Z95 * Z2.nu.se, tolerance: 0.02, message: 'To dolny koniec przedziału samych nowych. Pytanie dotyczy różnicy dwóch efektów.' },
  ],
  hints: ['Pytanie dotyczy przedziału dla różnicy dwóch efektów, a nie dla żadnego z nich osobno.', `Błąd różnicy liczysz jak w lekcji 6.6: z kwadratów obu błędów. Wychodzi około ${f2(c2.se)}.`,
    `różnica = ${f1(Z2.nu.effect)} − ${f1(Z2.old.effect)} = ${f2(c2.diff)}; dolny koniec = ${f2(c2.diff)} − ${z95} × ${f3(c2.se)} = ${f2(c2.diff)} − ${f2(Z95 * c2.se)} = ${f2(c2.lower)}`],
  solution: [
    `różnica efektów = efekt nowych − efekt dawnych = ${f1(Z2.nu.effect)} − ${f1(Z2.old.effect)} = ${f2(c2.diff)}`,
    `błąd różnicy = pierwiastek z (błąd 1² + błąd 2²) = pierwiastek z (${fmtFixed(Z2.old.se ** 2, 4)} + ${fmtFixed(Z2.nu.se ** 2, 4)}) = pierwiastek z ${fmtFixed(SUM2, 4)} = ${f3(c2.se)}`,
    `dolny koniec = różnica − ${z95} × błąd różnicy = ${f2(c2.diff)} − ${z95} × ${f3(c2.se)} = ${f2(c2.lower)}`,
  ],
  explanation: `Przedział różnicy to od ${f2(c2.lower)} do ${f2(c2.upper)} min, czyli nie obejmuje zera: dane wskazują, że nowi na średnim sprzęcie zyskali więcej niż dawni. Na słabym sprzęcie przedział różnicy obejmował zero.`,
  demo: { params: [], init: () => ({}), view: z2Scene },
  samples: { correct: f2(c2.lower), wrong: f2(c2.diff - Z95 * (Z2.old.se + Z2.nu.se)) },
};

// ───────────────────────────── zadanie 3: predykcja jeden segment istotny ─────────────────────────────

const PW = weakPower(1), P_ONE = exactlyOneChance(1), TRUTH_WEAK = truthOf(0, false, MULT_HW, 1);
const weakTaskDemo = makeWeakDemo(100);
const z3: PredictTask = {
  kind: 'predykcja', id: '14.20-z3', title: 'Jeden segment istotny, drugi nie',
  prompt: `Na słabym sprzęcie są dwa segmenty: dawni (${gracze(WEAK_OLD_N)} w grupie) i nowi (${gracze(WEAK_NEW_N)}). Załóż, że oba mają ten sam prawdziwy efekt ${f2(TRUTH_WEAK)} min (nowi nie reagują mocniej). Każdy test mierzy oba segmenty od nowa. **W ilu testach na 100 dokładnie jeden z dwóch segmentów wyjdzie istotny (p poniżej ${a05}), a drugi nie?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)} na 100` },
  hints: ['Każdy z dwóch segmentów ma własną szansę, że jego wynik wyjdzie istotny, i te szanse są różne.', 'Ta szansa to moc segmentu: szansa, że efekt / błąd przekroczy ' + z95 + '. Mały segment ma mniejszą moc.',
    `szansa = moc dawnych × (1 − moc nowych) + (1 − moc dawnych) × moc nowych = ${fmtFixed(PW[0], 3)} × ${fmtFixed(1 - PW[1], 3)} + ${fmtFixed(1 - PW[0], 3)} × ${fmtFixed(PW[1], 3)} = ${fmtFixed(P_ONE, 3)}`],
  explanation: `Szansa, że dokładnie jeden segment wyjdzie istotny, to około ${fmtPct(P_ONE)}, mimo że prawda jest taka sama w obu. Powód: segmenty mają różną moc (${fmtPct(PW[0])} dla dawnych i ${fmtPct(PW[1])} dla nowych).`,
  reveal(answer, state) {
    const g = Number(answer), t = Math.round(P_ONE * 100), s = state as WeakState;
    const truthText = `około ${fmtInt(t)} na 100 (rachunek z mocy ${fmtPct(PW[0])} i ${fmtPct(PW[1])}: ${fmtFixed(PW[0], 3)} × ${fmtFixed(1 - PW[1], 3)} + ${fmtFixed(1 - PW[0], 3)} × ${fmtFixed(PW[1], 3)} = ${fmtFixed(P_ONE, 3)})`
      + (s && s.tests > 0 ? `; w pokazie ${fmtInt(Math.round((100 * s.exactlyOne) / s.tests))} na 100` : '');
    if (g <= 10) return { truthText, verdict: 'daleko', comment: 'Bez prawdziwej różnicy nie znaczy, że nic nie wychodzi. Segmenty mają różną moc, więc często jeden wychodzi istotny, a drugi nie.' };
    if (g >= 47 && g <= 53) return { truthText, verdict: 'daleko', comment: 'Połowa byłaby przy równej mocy obu segmentów. Tu mały segment rzadko wychodzi istotny, więc zdarzeń „dokładnie jeden” jest mniej.' };
    if (Math.abs(g - t) <= 12) return { truthText, verdict: 'trafione', comment: `Tak. To szansa, a nie dokładna liczba: w pokazie po 100 testach wyjdzie zwykle kilka mniej albo więcej niż ${fmtInt(t)}.` };
    if (Math.abs(g - t) <= 20) return { truthText, verdict: 'blisko', comment: 'Dobry kierunek, ale rachunek z mocy daje inną liczbę: osobno liczysz szansę dla każdego segmentu i łączysz je.' };
    return { truthText, verdict: 'daleko', comment: 'Rachunek z mocy daje inną liczbę: szansa, że wynik dawnych jest istotny, a nowych nie, plus szansa odwrotna.' };
  },
  demo: weakTaskDemo,
  samples: { correct: Math.round(P_ONE * 100), wrong: 5 },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const WD = R[IDX.slabyDawni];
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.20-z4', title: 'Znajdź błąd w raporcie o segmentach',
  prompt: 'W raporcie po teście nowej Areny są cztery wnioski o segmentach. **Zaznacz zdania, które mówią więcej, niż pozwala dowód.**',
  context: `Test: ${gracze(O.n)} w grupie, efekt ogólny +${f1(O.effect)} min. Segmenty sprzętu i stażu są zapisane w karcie testu. Segment ${WD.label} ma efekt +${f1(WD.effect)} min, p = ${fmtP(WD.p)}.`,
  segments: [
    { id: 's1', text: `Efekt ogólny to +${f1(O.effect)} min (przedział od ${f2(O.lower)} do ${f2(O.upper)}).`, isError: false, why: 'To wynik całego testu z jego przedziałem.' },
    { id: 's2', text: `W segmencie ${WD.label} efekt jest nieistotny (przedział od ${f2(WD.lower)} do ${f2(WD.upper)}), więc zmiana tam nie działa.`, isError: true, why: `Brak istotności to brak dowodu efektu, a nie dowód jego braku. Przedział obejmuje zero, ale też wartości bliskie ${fmtNum(Math.round(WD.upper))}.` },
    { id: 's3', text: `Wśród dawnych graczy efekt na mocnym sprzęcie jest większy niż na słabym o ${f1(STEP_STRONG.diff)} min (przedział od ${f2(STEP_STRONG.lower)} do ${f2(STEP_STRONG.upper)}).`, isError: false, why: 'Wniosek o różnicy opiera się na przedziale różnicy, a ten nie obejmuje zera.' },
    { id: 's4', text: `Najlepszy z ${fmtInt(SECTIONS)} przekrojów (+${f1(WINNERS[0].excess)} min) pokazuje, ile zmiana da w tym segmencie.`, isError: true, why: 'To klątwa zwycięzcy: wynik wybrany jako najlepszy z wielu jest średnio zawyżony. Jego prawdziwą wielkość da dopiero osobny test.' },
    { id: 's5', text: 'Segmenty sprzętu i stażu wybraliśmy w karcie testu przed startem.', isError: false, why: 'Segmenty zaplanowane przed testem to pytania. Dlatego ich wyniki mają inną wagę niż przekroje wyłowione po fakcie.' },
  ],
  correctReasoning: `Efekt ogólny i różnica mocny − słaby mają przedziały, które to uzasadniają. Nieistotny wynik w jednym segmencie nie dowodzi braku efektu (przedział ${f2(WD.lower)} do ${f2(WD.upper)} jest szeroki). Najlepszy przekrój z ${fmtInt(SECTIONS)} jest zawyżony, więc jego liczba nie jest prognozą.`,
  hints: ['Szukaj zdań, które z wyniku wyciągają wniosek mocniejszy, niż dane pozwalają.', 'Przyjrzyj się zdaniu o segmencie, w którym wynik nie był istotny: czym różni się brak dowodu efektu od dowodu braku efektu?',
    'Błędne są dwa zdania: o słabym sprzęcie (brak istotności nie dowodzi braku efektu) i o najlepszym przekroju (klątwa zwycięzcy).'],
  explanation: 'Dwa wnioski są nadinterpretacją: jeden bierze brak istotności za dowód braku efektu, drugi bierze wynik najlepszego z wielu za jego prawdziwy efekt.',
  samples: { correct: ['s2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [study, z2, z3, z4];
