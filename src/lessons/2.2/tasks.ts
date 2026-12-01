/**
 * Lekcja 2.2 — pięć zadań ze specyfikacji: 1 liczbowe (Hol z trzema punktami), 2 liczbowe (trzy awatary),
 * 3 manipulacja (najmniejsza liczba punktów w Holu, przy której szansa przekracza 1/3), 4 znajdź błąd,
 * 5 predykcja (punkt zajęty). Klucze i pomyłki liczone przez wypisanie wyników (model.ts), nie wpisane ręcznie.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtFraction, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, LiveFormula, Readout, Task } from '../../engine/types';
import {
  DIAG,
  GUESS_NEAR,
  HOL,
  HOL_N,
  HOL_SLIDER,
  N,
  OCC_SAME,
  OTHER_ZONES,
  POINTS,
  P_SAME,
  SAME,
  START_ZONES,
  Z1_HOL,
  Z2_AVATARS,
  Z3_LIMIT,
  countEvent,
  countTriples,
  pointsWithHol,
  zoneName,
} from './model';
import { sandboxGeo, variantScene } from './sandbox';

const H = zoneName(HOL);
const ZONE_N = START_ZONES.length;
const OTHERS = OTHER_ZONES.length;
const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

// ───────────────────────────── zadanie 1 ─────────────────────────────

const Z1_PTS = pointsWithHol(Z1_HOL);
const Z1 = countEvent(Z1_PTS, 'ta-sama');
const Z1_ANSWER = Z1.match / Z1.all;
const Z1_HOLxHOL = Z1_HOL * Z1_HOL;

// ───────────────────────────── zadanie 2 ─────────────────────────────

const Z2 = countTriples(POINTS);
const Z2_ANSWER = Z2.match / Z2.all;
const HOL_TRIPLES = HOL_N ** Z2_AVATARS;
const ZONE_TRIPLES = ZONE_N ** Z2_AVATARS;

// ───────────────────────────── zadanie 3 ─────────────────────────────

const Z3_SETTINGS: number[] = [];
for (let n = HOL_SLIDER.min; n <= HOL_SLIDER.max; n += HOL_SLIDER.step) Z3_SETTINGS.push(n);
/** Warunek na liczbach całkowitych: pasujące / wszystkie > num / den  ⇔  den × pasujące > num × wszystkie. */
const z3Count = (n: number) => countEvent(pointsWithHol(n), 'ta-sama');
const z3Over = (n: number): boolean => {
  const c = z3Count(n);
  return Z3_LIMIT.den * c.match > Z3_LIMIT.num * c.all;
};
export const Z3_ANSWER = Z3_SETTINGS.find(z3Over)!;
const Z3_PREV = Z3_ANSWER - HOL_SLIDER.step;
const LIMIT = fmtFraction(Z3_LIMIT.num, Z3_LIMIT.den);
const LIMIT_V = Z3_LIMIT.num / Z3_LIMIT.den;

export interface Z3State {
  n: number;
  /** Dla każdego ustawienia suwaka: czy szansa przekracza próg. */
  over: boolean[];
}

const z3Demo: Demo<Z3State> = {
  params: [
    {
      id: 'hol',
      label: `Punkty startowe w strefie ${H}`,
      kind: 'slider',
      default: HOL_N,
      min: HOL_SLIDER.min,
      max: HOL_SLIDER.max,
      step: HOL_SLIDER.step,
      format: (v) => fmtCount(v, 'punkt', 'punkty', 'punktów'),
    },
  ],
  intro: `Pozostałe strefy mają po jednym punkcie. Pomarańczowe klocki: oba awatary w tej samej strefie.`,
  init(env) {
    return { n: num(env.params.hol, HOL_N), over: Z3_SETTINGS.map(z3Over) };
  },
  view(s) {
    return variantScene(pointsWithHol(s.n), sandboxGeo(s.n, SCENE_AREA.zadania), false, 'ta-sama', { caption: `Punktów w strefie ${H}: ${fmtInt(s.n)}. Pomarańczowe klocki: ta sama strefa.` });
  },
  readouts(s): Readout[] {
    const c = z3Count(s.n);
    return [{ label: 'szansa tej samej strefy', text: fmtFixed(c.match / c.all, 3), value: c.match / c.all, tag: 'pasuje', strong: true }];
  },
  formulas(s): LiveFormula[] {
    const c = z3Count(s.n);
    return [
      {
        result: { label: 'szansa tej samej strefy', value: c.match / c.all, text: fmtFixed(c.match / c.all, 3), tag: 'pasuje' },
        expr: [{ label: 'pasujące wyniki', value: c.match, text: fmtInt(c.match), tag: 'pasuje' }, '/', { label: 'wszystkie wyniki', value: c.all, text: fmtInt(c.all), tag: 'wynik' }],
      },
    ];
  },
};

// ───────────────────────────── zadanie 5 ─────────────────────────────

const P_OCC = OCC_SAME.match / OCC_SAME.all;
/** Zadanie 5: typ trafiony, gdy leży najwyżej 2 punkty procentowe od prawdy (specyfikacja). */
const Z5_HIT = 2;

const z5Demo: Demo<{ occupied: boolean }> = {
  params: [{ id: 'zajety', label: 'Drugi awatar nie może zająć punktu pierwszego', kind: 'toggle', default: true }],
  intro: 'Przełącznik pokazuje siatkę bez zajętości i z zajętością.',
  init(env) {
    return { occupied: env.params.zajety !== false };
  },
  view(s) {
    return variantScene(POINTS, sandboxGeo(HOL_N, SCENE_AREA.zadania), s.occupied, 'ta-sama');
  },
  formulas(s): LiveFormula[] {
    const c = s.occupied ? OCC_SAME : SAME;
    return [
      {
        result: { label: 'szansa tej samej strefy', value: c.match / c.all, text: fmtFixed(c.match / c.all, 3), tag: 'pasuje' },
        expr: [{ label: 'pasujące wyniki', value: c.match, text: fmtInt(c.match), tag: 'pasuje' }, '/', { label: 'wszystkie wyniki', value: c.all, text: fmtInt(c.all), tag: 'wynik' }],
      },
    ];
  },
};

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '2.2-z1',
    title: 'Hol po aktualizacji',
    prompt: `Po aktualizacji strefa ${H} ma ${fmtCount(Z1_HOL, 'punkt startowy', 'punkty startowe', 'punktów startowych')}, a pozostałe ${fmtInt(OTHERS)} strefy — po jednym (razem ${fmtInt(Z1_PTS.length)}). Dwa awatary startują niezależnie, każdy w losowym punkcie. **Jaka jest szansa, że wylądują w tej samej strefie?** Wpisz ułamek, dzielenie albo procent.`,
    answer: Z1_ANSWER,
    tolerance: 0.005,
    answerText: `${fmtFraction(Z1.match, Z1.all)} ≈ ${fmtFixed(Z1_ANSWER, 3)}`,
    mistakes: [
      { value: 1 / ZONE_N, message: `To ${fmtFraction(1, ZONE_N)} — strefy potraktowane jak równie możliwe wyniki. Ale strefa ${H} ma więcej punktów niż pozostałe, więc trafia się do niej częściej.` },
      { value: Z1_HOL / Z1_PTS.length, message: `To szansa, że jeden awatar trafi do strefy ${H} — jedna strefa i jeden awatar. Pytanie dotyczy obu awatarów i każdej strefy: policz pary.` },
      { value: Z1_PTS.length / Z1.all, message: 'Policzona sama przekątna: oba awatary w tym samym punkcie. Brakuje par różnych punktów tej samej strefy.' },
    ],
    solution: [
      `wszystkie wyniki = punkty A × punkty B = ${fmtInt(Z1_PTS.length)} × ${fmtInt(Z1_PTS.length)} = ${fmtInt(Z1.all)}`,
      `pary w strefie ${H} = ${fmtInt(Z1_HOL)} × ${fmtInt(Z1_HOL)} = ${fmtInt(Z1_HOLxHOL)}; każda z pozostałych ${fmtInt(OTHERS)} stref daje jedną parę`,
      `pasujące wyniki = ${fmtInt(Z1_HOLxHOL)} + ${fmtInt(OTHERS)} = ${fmtInt(Z1.match)}`,
      `szansa = pasujące / wszystkie = ${fmtInt(Z1.match)} / ${fmtInt(Z1.all)} ≈ ${fmtFixed(Z1_ANSWER, 3)}`,
    ],
    hints: [
      `Narysuj w myślach siatkę ${fmtInt(Z1_PTS.length)} × ${fmtInt(Z1_PTS.length)}: wiersz to punkt A, kolumna punkt B. Zaznacz klocki, w których obie strefy są takie same.`,
      `W strefie ${H} jest ${fmtInt(Z1_HOL)} × ${fmtInt(Z1_HOL)} par, w każdej innej strefie — jedna.`,
      `wszystkie = ${fmtInt(Z1_PTS.length)} × ${fmtInt(Z1_PTS.length)} = ${fmtInt(Z1.all)}; pasujące = ${fmtInt(Z1_HOLxHOL)} + ${fmtInt(OTHERS)} = ${fmtInt(Z1.match)}; szansa = ${fmtInt(Z1.match)} / ${fmtInt(Z1.all)} ≈ ${fmtFixed(Z1_ANSWER, 3)}.`,
    ],
    explanation: `Dodatkowy punkt w strefie ${H} podnosi szansę z ${fmtFixed(P_SAME, 3)} do ${fmtFixed(Z1_ANSWER, 3)}: blok ${H} × ${H} rośnie z ${fmtInt(HOL_N * HOL_N)} do ${fmtInt(Z1_HOLxHOL)} klocków, a cała siatka tylko z ${fmtInt(SAME.all)} do ${fmtInt(Z1.all)}.`,
    samples: { correct: fmtFraction(Z1.match, Z1.all).replace(/ /g, ''), wrong: fmtFraction(1, ZONE_N).replace(/ /g, '') },
  },
  {
    kind: 'liczbowe',
    id: '2.2-z2',
    title: 'Trzy awatary',
    prompt: `${fmtInt(Z2_AVATARS)} awatary logują się w tej samej sekundzie. Punkty startowe jak w lekcji: ${fmtInt(N)}, z czego ${fmtInt(HOL_N)} w strefie ${H}. **Jaka jest szansa, że wszystkie ${fmtInt(Z2_AVATARS)} wylądują w tej samej strefie?**`,
    answer: Z2_ANSWER,
    tolerance: 0.005,
    answerText: `${fmtFraction(Z2.match, Z2.all)} ≈ ${fmtFixed(Z2_ANSWER, 3)}`,
    mistakes: [
      { value: N / Z2.all, message: 'Policzone tylko trójki, w których wszyscy trafiają w ten sam punkt. Brakuje trójek z różnymi punktami tej samej strefy.' },
      { value: P_SAME, message: 'To wynik dla dwóch awatarów. Trzeci też musi trafić do tej samej strefy — wynikiem jest trójka punktów.' },
      { value: ZONE_N / ZONE_TRIPLES, message: 'Strefy potraktowane jak równie możliwe wyniki. Liczyć trzeba trójki punktów, bo tylko one są jednakowo prawdopodobne.' },
    ],
    solution: [
      `wszystkie wyniki = ${fmtInt(N)} × ${fmtInt(N)} × ${fmtInt(N)} = ${fmtInt(Z2.all)} (trójki punktów)`,
      `trójki w strefie ${H} = ${fmtInt(HOL_N)} × ${fmtInt(HOL_N)} × ${fmtInt(HOL_N)} = ${fmtInt(HOL_TRIPLES)}; każda z pozostałych ${fmtInt(OTHERS)} stref daje jedną trójkę`,
      `pasujące wyniki = ${fmtInt(HOL_TRIPLES)} + ${fmtInt(OTHERS)} = ${fmtInt(Z2.match)}`,
      `szansa = ${fmtInt(Z2.match)} / ${fmtInt(Z2.all)} ≈ ${fmtFixed(Z2_ANSWER, 3)}`,
    ],
    hints: [
      'Wynik to teraz trójka: punkt pierwszego, drugiego i trzeciego awatara. Ile jest takich trójek?',
      `Policz osobno trójki, w których wszyscy są w strefie ${H} (każdy ma ${fmtInt(HOL_N)} punkty do wyboru), i osobno trójki w strefach z jednym punktem.`,
      `wszystkie = ${fmtInt(N)} × ${fmtInt(N)} × ${fmtInt(N)} = ${fmtInt(Z2.all)}; pasujące = ${fmtInt(HOL_N)} × ${fmtInt(HOL_N)} × ${fmtInt(HOL_N)} + ${fmtInt(OTHERS)} = ${fmtInt(Z2.match)}; szansa = ${fmtInt(Z2.match)} / ${fmtInt(Z2.all)} ≈ ${fmtFixed(Z2_ANSWER, 3)}.`,
    ],
    explanation: `Przestrzeń wyników rośnie z każdym awatarem: ${fmtInt(N)} → ${fmtInt(SAME.all)} → ${fmtInt(Z2.all)}. Metoda zostaje ta sama: wypisać wyniki jednakowo prawdopodobne, zaznaczyć pasujące, podzielić. Szansa spada z ${fmtFixed(P_SAME, 3)} do ${fmtFixed(Z2_ANSWER, 3)}, bo trzeci awatar też musi trafić.`,
    samples: { correct: fmtFraction(Z2.match, Z2.all).replace(/ /g, ''), wrong: fmtFraction(N, Z2.all).replace(/ /g, '') },
  },
  {
    kind: 'manipulacja',
    id: '2.2-z3',
    title: `Kiedy więcej niż ${LIMIT}`,
    prompt: `Projektant chce, żeby awatary częściej startowały razem, i dopisuje punkty w strefie ${H}. Pozostałe strefy mają po jednym punkcie. **Ustaw najmniejszą liczbę punktów w strefie ${H}, przy której szansa, że dwa awatary wylądują w tej samej strefie, przekracza ${LIMIT}.**`,
    demo: z3Demo,
    hints: [
      `Przy każdym ustawieniu policz pasujące klocki (blok strefy ${H} plus po jednym klocku na każdą inną strefę) i wszystkie klocki. Porównaj ułamek z progiem dokładnie, bez zaokrąglania.`,
      `Przy ${fmtCountCase(Z3_PREV, 'punkcie', 'punktach')}: ${fmtInt(z3Count(Z3_PREV).match)} / ${fmtInt(z3Count(Z3_PREV).all)}; przy ${fmtCountCase(Z3_ANSWER, 'punkcie', 'punktach')}: ${fmtInt(z3Count(Z3_ANSWER).match)} / ${fmtInt(z3Count(Z3_ANSWER).all)}.`,
      `${fmtInt(z3Count(Z3_PREV).match)} / ${fmtInt(z3Count(Z3_PREV).all)} = ${fmtFixed(z3Count(Z3_PREV).match / z3Count(Z3_PREV).all, 4)}, czyli mniej niż ${LIMIT} ≈ ${fmtFixed(LIMIT_V, 4)}; ${fmtInt(z3Count(Z3_ANSWER).match)} / ${fmtInt(z3Count(Z3_ANSWER).all)} ≈ ${fmtFixed(z3Count(Z3_ANSWER).match / z3Count(Z3_ANSWER).all, 4)}, czyli więcej. Odpowiedź: ${fmtCount(Z3_ANSWER, 'punkt', 'punkty', 'punktów')}.`,
    ],
    explanation: `Przy ${fmtCountCase(Z3_ANSWER, 'punkcie', 'punktach')} w strefie ${H} szansa wynosi ${fmtFraction(z3Count(Z3_ANSWER).match, z3Count(Z3_ANSWER).all)} ≈ ${fmtFixed(z3Count(Z3_ANSWER).match / z3Count(Z3_ANSWER).all, 3)}, a o jeden punkt mniej — ${fmtFraction(z3Count(Z3_PREV).match, z3Count(Z3_PREV).all)} = ${fmtFixed(z3Count(Z3_PREV).match / z3Count(Z3_PREV).all, 4)}, tuż pod progiem ${fmtFixed(LIMIT_V, 4)}. Zaokrąglenie „${fmtFixed(z3Count(Z3_PREV).match / z3Count(Z3_PREV).all, 2)} to prawie ${LIMIT}” daje złą odpowiedź — przy progach porównuje się dokładnie.`,
    check(state) {
      const s = state as Z3State;
      const c = z3Count(s.n);
      const k = Z3_SETTINGS.indexOf(s.n);
      const head = `Teraz: pasujące / wszystkie = **${fmtInt(c.match)} / ${fmtInt(c.all)} ≈ ${fmtFixed(c.match / c.all, 3)}**`;
      if (!s.over[k]) return { ok: false, status: `${head} — nie przekracza ${LIMIT} (${fmtFixed(LIMIT_V, 3)}). Dopisz punkty w strefie ${H}.` };
      if (s.over.slice(0, k).some(Boolean)) return { ok: false, status: `${head} — przekracza ${LIMIT}, ale przy mniejszej liczbie punktów też by przekroczyła. Szukaj niżej.` };
      return { ok: true, status: `${head} — przekracza ${LIMIT}, a przy jednym punkcie mniej jeszcze nie. To najmniejsza taka liczba.` };
    },
    samples: { correct: { hol: Z3_ANSWER }, wrong: { hol: Z3_ANSWER + HOL_SLIDER.step } },
  },
  {
    kind: 'znajdz-blad',
    id: '2.2-z4',
    title: 'Pół na pół?',
    prompt: 'Analityk odpowiada projektantowi na pytanie z lekcji. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Punkty startowe jak w lekcji: ${fmtInt(N)}, z czego ${fmtInt(HOL_N)} w strefie ${H}, po jednym w strefach ${fmtList(OTHER_ZONES.map(zoneName))}. Dwa awatary startują niezależnie.`,
    segments: [
      {
        id: 's1',
        text: 'Możliwe są dwa wyniki: spotkają się w tej samej strefie albo nie',
        isError: true,
        why: `To dwa *zdarzenia*, a nie dwa jednakowo prawdopodobne wyniki. Zdarzenie „ta sama strefa” to ${fmtInt(SAME.match)} klocków siatki, a „różne strefy” — ${fmtInt(SAME.all - SAME.match)}.`,
      },
      {
        id: 's2',
        text: `— więc szansa wynosi ${fmtPct(1 / 2)}.`,
        isError: true,
        why: 'Wzór „pasujące / wszystkie” wolno stosować tylko do wyników jednakowo prawdopodobnych. Dwa zdarzenia o różnej liczbie klocków to nie są takie wyniki.',
      },
      {
        id: 's3',
        text: `Ewentualnie: stref ze startami jest ${fmtInt(ZONE_N)}, więc ${fmtFraction(1, ZONE_N)}.`,
        isError: true,
        why: `Strefy nie są równie prawdopodobne: w strefie ${H} są ${fmtInt(HOL_N)} punkty. Prostokąt ${H} × ${H} ma ${fmtInt(HOL_N * HOL_N)} klocki, a pozostałe pary tej samej strefy — po jednym.`,
      },
      {
        id: 's4',
        text: `Szansa, że A wystartuje w strefie ${H}, to ${fmtFraction(HOL_N, N)}.`,
        isError: false,
        why: `To się zgadza: ${fmtInt(HOL_N)} z ${fmtInt(N)} jednakowo prawdopodobnych punktów leży w strefie ${H}.`,
      },
    ],
    correctReasoning: `Wyniki jednakowo prawdopodobne to pary punktów: ${fmtInt(N)} × ${fmtInt(N)} = ${fmtInt(SAME.all)}. Ta sama strefa: ${fmtInt(DIAG)} klocków na przekątnej i ${fmtInt(SAME.match - DIAG)} pary różnych punktów strefy ${H}, razem ${fmtInt(SAME.match)}. Szansa = ${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} ≈ ${fmtFixed(P_SAME, 2)}.`,
    hints: [
      'Przy każdym fragmencie zapytaj: czy to, co jest dzielone, to wyniki jednakowo prawdopodobne?',
      `„Spotkają się albo nie” i „${fmtInt(ZONE_N)} stref” to podziały na grupy wyników. Sprawdź, czy grupy mają tyle samo klocków.`,
      `Błędne są fragmenty pierwszy, drugi i trzeci; czwarty jest dobry. Poprawnie: ${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} ≈ ${fmtFixed(P_SAME, 2)}.`,
    ],
    explanation: 'Dwa przebrania tego samego błędu: liczenie grup wyników (zdarzeń, stref) tak, jakby były równie możliwe. Liczyć wolno tylko wyniki, które naprawdę mają tę samą szansę — tu pary punktów.',
    samples: { correct: ['s1', 's2', 's3'], wrong: ['s2'] },
  },
  {
    kind: 'predykcja',
    id: '2.2-z5',
    title: 'Punkt zajęty',
    prompt: `Serwer nie pozwala dwóm awatarom wylądować w tym samym punkcie: drugi wybiera losowo spośród wolnych. Punkty jak w lekcji (${fmtInt(HOL_N)} w strefie ${H}, pozostałe strefy po jednym). **Jaka jest teraz szansa, że oba awatary będą w tej samej strefie?**`,
    input: { type: 'slider', min: 0, max: 50, step: 1, format: (v) => fmtPct(v / 100) },
    demo: z5Demo,
    hints: [
      'Które klocki siatki znikają, gdy punkt jest zajęty? Ile zostaje wszystkich?',
      `Znika przekątna: zostaje ${fmtInt(N)} × ${fmtInt(N - 1)} wyników. Które pasujące klocki nie leżały na przekątnej?`,
      `wszystkie = ${fmtInt(N)} × ${fmtInt(N - 1)} = ${fmtInt(OCC_SAME.all)}; pasujące = ${fmtInt(OCC_SAME.match)} (różne punkty strefy ${H}); szansa = ${fmtInt(OCC_SAME.match)} / ${fmtInt(OCC_SAME.all)} ≈ ${fmtFixed(P_OCC, 3)}.`,
    ],
    explanation: 'Reguła serwera zmienia przestrzeń wyników, więc szansę trzeba policzyć od nowa na nowej liście.',
    reveal(answer) {
      const g = Math.round(Number(answer));
      const miss = Math.abs(g - P_OCC * 100);
      const verdict = miss <= Z5_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
      const comment =
        g === Math.round(P_SAME * 100)
          ? `${fmtPct(P_SAME)} to wynik bez zajętości — „nic się nie zmieni”. Ale zniknęła cała przekątna (${fmtCount(DIAG, 'pasujący wynik', 'pasujące wyniki', 'pasujących wyników')}), a zostały tylko pary różnych punktów strefy ${H}.`
          : `Zostały tylko ${fmtCount(OCC_SAME.match, 'pasujący wynik', 'pasujące wyniki', 'pasujących wyników')}: pary różnych punktów strefy ${H}. Przekątna (${fmtCount(DIAG, 'wynik', 'wyniki', 'wyników')}) zniknęła, więc wszystkich jest ${fmtInt(OCC_SAME.all)}.`;
      return { truthText: `${fmtPct(P_OCC, 1)} (${fmtInt(OCC_SAME.match)} z ${fmtInt(OCC_SAME.all)} wyników)`, verdict, comment };
    },
    samples: { correct: Math.round(P_OCC * 100), wrong: Math.round(P_SAME * 100) },
  },
];
