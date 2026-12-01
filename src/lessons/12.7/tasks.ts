/** Lekcja 12.7 — zadania. Liczby studium i zadania 2 stałe (treść), zdania o Arenie z ziarna domyślnego. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { poissonSf } from '../../stats/dist';
import { poissonRatioTest } from '../../stats/htest-two';
import { boxVolume, zoneBox } from '../../world';
import { BASE, DEFAULT_SEED_127, makeWorld, rowOf, voxelOnStairs, type World } from './model';
import { CAM_FLAT_ARENA, allOnStairs, ciText, radiiText, sceneOf, volText, wokseli } from './scene';

// ───────────────────────────── studium ─────────────────────────────

export const ST = { tunel: { k: 30, h: 12 }, galeria: { k: 20, h: 10 }, arena: { k: 60, h: 30 }, prev: { k: 10, h: 5 } } as const;
const TUNNEL_VOL = boxVolume(zoneBox('tunel'));
export const RATE1 = ST.tunel.k / ST.tunel.h, RATE0 = ST.prev.k / ST.prev.h, RATIO = RATE1 / RATE0;
export const RATIO_TEST = poissonRatioTest(ST.prev.k, ST.prev.h, ST.tunel.k, ST.tunel.h);

const s1: NumericTask = {
  kind: 'liczbowe', id: '12.7-z1a', title: 'Tempo w Tunelu',
  prompt: 'Ile błędów na godzinę obecności miał Tunel w tym tygodniu?',
  answer: RATE1, tolerance: 0.01, answerText: `${fmtNum(RATE1)} na godzinę`,
  mistakes: [
    { value: 1 / RATE1, tolerance: 0.005, message: 'Odwrócony iloraz: to godziny na jeden błąd. Tempo to błędy na godzinę.' },
    { value: ST.tunel.k / TUNNEL_VOL, tolerance: 0.005, message: 'To błędy na metr sześcienny (objętość Tunelu). Pytanie dotyczy godzin obecności.' },
  ],
  hints: ['Tempo to liczba zdarzeń na jednostkę czasu obserwacji.', `W liczniku błędy w Tunelu (${fmtInt(ST.tunel.k)}), w mianowniku — godziny obecności graczy w Tunelu.`, `tempo = ${fmtInt(ST.tunel.k)} / ${fmtInt(ST.tunel.h)} = ${fmtNum(RATE1)} na godzinę`],
  solution: [`tempo = błędy w Tunelu / godziny obecności = ${fmtInt(ST.tunel.k)} / ${fmtInt(ST.tunel.h)} = ${fmtNum(RATE1)} na godzinę`],
  explanation: 'Gracz w Tunelu trafia średnio na tyle błędów w ciągu godziny. Objętość nie gra roli.',
  samples: { correct: fmtNum(RATE1), wrong: fmtNum(ST.tunel.k / TUNNEL_VOL) },
};
const s2: NumericTask = {
  kind: 'liczbowe', id: '12.7-z1b', title: 'Iloraz temp tydzień do tygodnia',
  prompt: 'Ile wynosi iloraz temp Tunelu: ten tydzień do poprzedniego?',
  answer: RATIO, tolerance: 0.01, answerText: fmtNum(RATIO),
  mistakes: [{ value: ST.tunel.k / ST.prev.k, tolerance: 0.005, message: 'To iloraz liczby błędów. Tydzień wcześniej gracze spędzili w Tunelu mniej czasu — porównaj tempa.' }],
  hints: ['Najpierw tempo w każdym tygodniu osobno, potem ich iloraz.', `Tempo tydzień wcześniej: ${fmtInt(ST.prev.k)} / ${fmtInt(ST.prev.h)} = ${fmtNum(RATE0)} na godzinę.`, `iloraz temp = ${fmtNum(RATE1)} / ${fmtNum(RATE0)} = ${fmtNum(RATIO)}`],
  solution: [`tempo teraz = ${fmtInt(ST.tunel.k)} / ${fmtInt(ST.tunel.h)} = ${fmtNum(RATE1)}`, `tempo wcześniej = ${fmtInt(ST.prev.k)} / ${fmtInt(ST.prev.h)} = ${fmtNum(RATE0)}`, `iloraz temp = ${fmtNum(RATE1)} / ${fmtNum(RATE0)} = ${fmtNum(RATIO)}`],
  explanation: `Tempo wzrosło o ${fmtPct(RATIO - 1)}, ale przedział 95% ilorazu (warunkowo na ${fmtInt(ST.prev.k + ST.tunel.k)} błędach) to ${ciText(RATIO_TEST.ci!.lower, RATIO_TEST.ci!.upper)} — obejmuje 1.`,
  samples: { correct: fmtNum(RATIO), wrong: fmtNum(ST.tunel.k / ST.prev.k) },
};
const s3: ChoiceTask = {
  kind: 'wybor', id: '12.7-z1c', title: 'Co napisać w raporcie',
  prompt: 'Co napisać w raporcie o Tunelu?',
  options: [
    { id: 'ruch', correct: true, text: `Błędów w Tunelu przybyło głównie dlatego, że gracze spędzają w nim więcej czasu; tempo na godzinę wzrosło o ok. ${fmtPct(RATIO - 1)}, co przy tych liczbach mieści się w przypadku (przedział ilorazu obejmuje 1).`, why: 'Tak: rozdziela ruch od tempa i podaje niepewność.' },
    { id: 'trzy', correct: false, text: `Tunel jest ${fmtInt(ST.tunel.k / ST.prev.k)} razy bardziej awaryjny niż tydzień temu.`, why: 'Kusi, bo tyle razy wzrosła liczba błędów. Ale czas w Tunelu też wzrósł — na godzinę obecności zmiana jest dużo mniejsza.' },
    { id: 'zero', correct: false, text: 'Tunel bez zmian, sprawa zamknięta.', why: 'Kusi, bo „to ruch”. Ale tempo też mogło trochę wzrosnąć — przedział sięga wysoko ponad 1. Raport podaje przedział, a nie zero.' },
  ],
  hints: ['Dobre zdanie oddziela wpływ ruchu od zmiany tempa.', 'Liczba błędów wzrosła bardziej niż tempo na godzinę.', 'Tempo wzrosło trochę, a przedział ilorazu obejmuje 1: to wynik niepewny, nie zero i nie „trzy razy”.'],
  explanation: 'Raport mówi, skąd wzięły się dodatkowe błędy (czas obecności), ile zmieniło się tempo i jak niepewna jest ta zmiana.',
  samples: { correct: ['ruch'], wrong: ['trzy'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '12.7-z1', title: 'Czy błędy skupiają się w Tunelu, czy jest tam więcej ruchu',
  prompt: 'Raport z innego tygodnia. Rozdziel ruch od tempa.',
  intro: `Tydzień po buildzie: Tunel — ${fmtInt(ST.tunel.k)} błędów w ${fmtInt(ST.tunel.h)} h obecności graczy, Galeria — ${fmtInt(ST.galeria.k)} w ${fmtInt(ST.galeria.h)} h, Arena — ${fmtInt(ST.arena.k)} w ${fmtInt(ST.arena.h)} h. Tydzień wcześniej Tunel miał ${fmtInt(ST.prev.k)} błędów w ${fmtInt(ST.prev.h)} h. Objętość Tunelu: ${fmtInt(TUNNEL_VOL)} m³.`,
  stages: [s1, s2, s3],
  hints: ['Licz tempa na godzinę obecności.', 'Porównuj tempa, nie liczby błędów.', 'Na końcu oceń, czy zmiana tempa wychodzi poza przypadek.'],
  explanation: 'Najpierw tempo, potem iloraz temp z przedziałem, na końcu zdanie, które oddziela ruch od awaryjności.',
};

// ───────────────────────────── zadanie 2 ─────────────────────────────

export const Z2 = { n: 86, share: 0.04, obs: 6, volume: boxVolume(zoneBox('arena')) } as const;
export const Z2_EXP = Z2.n * Z2.share, Z2_P = poissonSf(Z2.obs - 1, Z2_EXP);
const z2: NumericTask = {
  kind: 'liczbowe', id: '12.7-z2', title: 'Oczekiwane błędy w wokselu',
  prompt: `W Arenie padło ${fmtInt(Z2.n)} błędów. Woksel przy tablicy ma ${fmtPct(Z2.share)} czasu obecności graczy w Arenie i ${fmtInt(Z2.obs)} błędów. Ile błędów oczekujemy w nim w świecie bez skupiania (błędy idą za ruchem)?`,
  answer: Z2_EXP, tolerance: 0.01, answerText: fmtNum(Z2_EXP),
  mistakes: [
    { value: Z2.n / Z2.volume, tolerance: 0.005, message: 'To oczekiwanie przy rozsianiu równomiernym (na metr sześcienny). Błędy idą za ruchem, nie za objętością.' },
    { value: Z2.obs, tolerance: 0.005, message: 'To liczba zaobserwowana. Pytanie dotyczy oczekiwanej w świecie bez skupiania.' },
  ],
  hints: ['Błędy rozdzielamy tak, jak rozkłada się czas obecności.', `Woksel ma udział ${fmtPct(Z2.share)}, czyli ${fmtNum(Z2.share)} czasu obecności.`, `oczekiwane = ${fmtInt(Z2.n)} × ${fmtNum(Z2.share)} = ${fmtNum(Z2_EXP)}`],
  solution: [`oczekiwane = wszystkie błędy × udział czasu obecności = ${fmtInt(Z2.n)} × ${fmtNum(Z2.share)} = ${fmtNum(Z2_EXP)}`],
  explanation: `${fmtInt(Z2.obs)} błędów przy oczekiwanych ${fmtNum(Z2_EXP)}: szansa ${fmtInt(Z2.obs)} lub więcej (rozkład Poissona) to ${fmtFixed(Z2_P, 3)} — nic nadzwyczajnego w tłumie.`,
  samples: { correct: fmtNum(Z2_EXP), wrong: fmtNum(Z2.n / Z2.volume) },
};

// ───────────────────────────── zadanie 3: predykcja na scenie ─────────────────────────────

const noCluster: Demo<{ w: World }> = {
  params: [],
  init: (env) => ({ w: makeWorld(env, { ...BASE, clusterN: 0 }) }),
  view: (s) => sceneOf({ w: s.w, mode: 'arena', controls: 1, camera: CAM_FLAT_ARENA, caption: 'Arena z góry bez skupiska: pomarańczowe błędy, niebieskie punkty kontrolne.' }),
};
const z3: PredictTask = {
  kind: 'predykcja', id: '12.7-z3', title: 'Bez skupiska',
  prompt: 'Usuwamy skupisko na schodach — zostają tylko błędy tła, które padają tam, gdzie są gracze. **Przy jakich promieniach L(r) − r błędów wyjdzie ponad kopertę z ruchu?**',
  input: { type: 'choice', options: [{ id: 'zaden', text: 'przy żadnym (zwykle)' }, { id: 'male', text: 'przy małych' }, { id: 'wszystkie', text: 'przy wszystkich' }] },
  hints: ['Koperta z ruchu losuje punkty z chwil obecności graczy.', 'Tłum przy tablicy jest już w kopercie z ruchu.', 'Bez skupiska błędy wyglądają jak punkty kontrolne; ponad kopertę wychodzą najwyżej przypadkiem, przy pojedynczym promieniu.'],
  explanation: 'Koperta z ruchu zawiera tłum. Bez skupiska błędy niczym się od punktów kontrolnych nie różnią, więc ponad kopertę wychodzą tylko przypadkiem.',
  demo: noCluster,
  reveal: (answer, state) => {
    const m = (state as { w: World }).w.ripley.aboveMot, truthText = `ponad kopertą z ruchu: ${radiiText(m)}`;
    if (answer === 'zaden') return { truthText, verdict: 'trafione', comment: m.length === 0 ? 'Tak: koperta z ruchu zawiera już tłum.' : 'Tak, zwykle przy żadnym. W tym świecie jeden promień wyszedł przypadkiem — tyle fałszywych alarmów dopuszcza koperta.' };
    if (answer === 'male') return { truthText, verdict: m.length > 0 && m.every((r) => r <= 1) ? 'blisko' : 'daleko', comment: 'Małe skale ponad ruch dawało skupisko na schodach. Po jego usunięciu nadwyżki już nie ma.' };
    return { truthText, verdict: 'daleko', comment: 'Kusi, bo tłum przy tablicy wygląda jak skupienie. Ale koperta z ruchu ma ten tłum w sobie.' };
  },
  samples: { correct: 'zaden', wrong: 'wszystkie' },
};

// ───────────────────────────── zadanie 4: dobierz metodę ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '12.7-z4', title: 'Która miara do którego pytania',
  prompt: 'Do każdego pytania dobierz metodę.',
  options: [{ id: 'tempo', label: 'tempo na godzinę obecności w strefach' }, { id: 'objetosc', label: 'intensywność na objętość' }, { id: 'k', label: 'K Ripleya z kopertą z ruchu' }, { id: 'woksele', label: 'test Poissona w wokselach z poprawką BH' }],
  scenarios: [
    { id: 'a', text: 'Czy w Tunelu gracz częściej trafia na błąd niż w Holu?', correct: 'tempo', why: 'Pytanie o gracza, który już jest w strefie: błędy na jego czas obecności.' },
    { id: 'b', text: 'W którym miejscu postawić rejestrator, żeby w jego zasięgu (kula 1 m) padło najwięcej błędów?', correct: 'objetosc', why: 'Liczy się, gdzie jest gęsto w przestrzeni, bez względu na przyczynę. Objętość bywa właściwą miarą — gdy pytanie dotyczy gęstości.' },
    { id: 'c', text: 'Czy błędy fizyki w Arenie tworzą małe skupiska ponad to, czego wymaga tłum?', correct: 'k', why: 'Skala skupiania względem świata, w którym błędy idą za ruchem.' },
    { id: 'd', text: 'Które konkretne miejsca Areny zgłosić programiście kolizji?', correct: 'woksele', why: 'Adres: test w każdym wokselu i poprawka na setki testów naraz.' },
  ],
  hints: ['Zapytaj: chodzi o gracza w strefie, o przestrzeń, o skalę czy o adres?', 'Rejestrator mierzy błędy w kuli, nie na gracza.', 'a — tempo, c — K z kopertą z ruchu; zostają objętość i woksele.'],
  explanation: 'Tempo — dla gracza w strefie; objętość — dla gęstości w przestrzeni; K z kopertą z ruchu — dla skali skupiania; woksele z poprawką — dla adresu.',
  samples: { correct: { a: 'tempo', b: 'objetosc', c: 'k', d: 'woksele' }, wrong: { a: 'tempo', b: 'tempo', c: 'k', d: 'woksele' } },
};

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const W0 = makeWorld(makeEnv(DEFAULT_SEED_127, {}));
const T0 = rowOf(W0.week, 'tunel'), BH0 = W0.vox.hot.bh, BH0_STAIRS = BH0.filter((c) => voxelOnStairs(W0.vox.grid, c)).length;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '12.7-z5', title: 'Raport o błędach fizyki',
  prompt: 'Zaznacz zdania z błędem w rozumowaniu.',
  context: 'Raport analityka po tygodniu z buildem 1.7 (dane z kroków lekcji).',
  segments: [
    { id: 's1', isError: true, text: `Tunel ma ${volText(T0.perVolume)} błędu na m³, najwięcej w Stacji, więc jest najbardziej awaryjny.`, why: 'To gęstość, nie tempo. Mała, zatłoczona strefa świeci na mapie na m³ bez względu na awaryjność.' },
    { id: 's2', isError: false, text: `Tempo w Tunelu na godzinę obecności: ${fmtFixed(W0.prev.rateShown, 2)} przed i ${fmtFixed(T0.rateShown, 2)} po.`, why: 'Dobrze: błędy podzielone przez czas obecności w obu tygodniach.' },
    { id: 's3', isError: true, text: 'K Ripleya dla błędów w Arenie jest ponad kopertą z rozsiania równomiernego od 0,5 m wzwyż, więc błędy skupiają się w wielu miejscach.', why: 'Koperta równomierna nie uwzględnia ruchu: tłum przy tablicy daje nadwyżkę w każdej skali. Trzeba koperty z punktów kontrolnych.' },
    { id: 's4', isError: false, text: `Po poprawce Benjaminiego–Hochberga zostały ${wokseli(BH0.length)}${BH0.length > 0 && BH0_STAIRS === BH0.length ? allOnStairs(BH0.length) : ''}.`, why: 'Dobrze: test w wokselach z oczekiwaniem z ruchu i poprawką na wiele testów.' },
  ],
  correctReasoning: 'Tempo na godzinę obecności rozdziela ruch od awaryjności, a skupienie sprawdzamy względem świata, w którym błędy idą za ruchem (punkty kontrolne).',
  hints: ['Dwa zdania mylą „gęsto” z „ryzykownie” albo „tłum” ze „skupiskiem”.', 'Sprawdź, względem czego liczona jest każda nadwyżka.', 'Błędne: zdanie o metrach sześciennych i zdanie o kopercie równomiernej.'],
  explanation: 'Gęstość na m³ i koperta równomierna mierzą ruch graczy razem z błędami; tempo i koperta z ruchu odejmują ruch.',
  samples: { correct: ['s1', 's3'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
