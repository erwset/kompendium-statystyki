/** Lekcja 13.S6 — zadania: studium łupów, kolizje na innym serwerze, tłok na scenie, dobór testu, znajdź błąd. */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  EXP_RANDOM, FALSE_ALARM, K, MOD_Q, MOD_REST, SPAWNS, LOOT_EXP, LOOT_SD, MOD_BIAS_REL, MOD_BIAS_REST, MOD_LIMIT, OPENS, RARE_DEDUP, RARE_P, RARE_SEEN, SEED_BITS,
  SEED_SPACE, SESSIONS, STEP_CFG, TESTS, Z2_SESSIONS, Z3_EXP, Z3_LIN_BOTH, Z3_LIN_PLAYERS, Z3_RUSH, Z3_RUSH_MS, pairsExpected, rushVerdict,
  simulateDay, type Day,
} from './model';
import { CAM_TASK, fmtExp, rushActors } from './scene';

const pct = fmtNum(RARE_P * 100);
const sdShown = Math.round(LOOT_SD * 100) / 100;                       // 31,46
const z1 = (RARE_SEEN - LOOT_EXP) / LOOT_SD, z3 = (RARE_DEDUP - LOOT_EXP) / LOOT_SD;
const TWO32 = 2 ** 32, Q1000 = Math.floor(TWO32 / MOD_LIMIT);

const e1: NumericTask = {
  kind: 'liczbowe', id: '13.S6-z1-e1', title: 'Ile odchyleń od oczekiwania',
  prompt: `Ile odchyleń standardowych od oczekiwania wynosi ${fmtInt(RARE_SEEN)}? Oczekiwanie ${fmtInt(LOOT_EXP)}, odchylenie = √(${fmtInt(OPENS)} × ${fmtNum(RARE_P)} × ${fmtNum(1 - RARE_P)}).`,
  answer: z1, tolerance: 0.03, answerText: fmtFixed(z1, 2),
  mistakes: [
    { value: RARE_SEEN - LOOT_EXP, tolerance: 1, message: 'To sama różnica. Trzeba ją jeszcze podzielić przez odchylenie standardowe.' },
    { value: (RARE_SEEN - LOOT_EXP) / LOOT_EXP, tolerance: 0.01, message: 'To różnica podzielona przez oczekiwanie — względna nadwyżka, a nie liczba odchyleń.' },
  ],
  hints: ['Najpierw policz odchylenie standardowe, potem porównaj z nim różnicę.', `Odchylenie = √(${fmtInt(OPENS)} × ${fmtNum(RARE_P)} × ${fmtNum(1 - RARE_P)}) = √${fmtInt(OPENS * RARE_P * (1 - RARE_P))} = ${fmtFixed(sdShown, 2)}.`,
    `(${fmtInt(RARE_SEEN)} − ${fmtInt(LOOT_EXP)}) / ${fmtFixed(sdShown, 2)} = ${fmtInt(RARE_SEEN - LOOT_EXP)} / ${fmtFixed(sdShown, 2)} = ${fmtFixed((RARE_SEEN - LOOT_EXP) / sdShown, 2)}`],
  solution: [`odchylenie = √(liczba otwarć × szansa × (1 − szansa)) = √${fmtInt(OPENS * RARE_P * (1 - RARE_P))} = ${fmtFixed(sdShown, 2)}`, `liczba odchyleń = (obserwowane − oczekiwane) / odchylenie = ${fmtInt(RARE_SEEN - LOOT_EXP)} / ${fmtFixed(sdShown, 2)} = ${fmtFixed((RARE_SEEN - LOOT_EXP) / sdShown, 2)}`],
  explanation: 'Ponad sześć odchyleń to nie przypadek. Coś się dzieje — ale jeszcze nie wiadomo, czy w generatorze, czy w danych.',
  samples: { correct: fmtFixed(z1, 2), wrong: fmtInt(RARE_SEEN - LOOT_EXP) },
};
const e2: ChoiceTask = {
  kind: 'wybor', id: '13.S6-z1-e2', title: 'Co sprawdzić najpierw',
  prompt: 'Nadwyżka jest daleko poza przypadkiem. **Co sprawdzić najpierw?**',
  options: [
    { id: 'dup', text: 'czy zdarzenia rzadkich łupów nie są zdublowane (ten sam `zdarzenie_id` więcej niż raz)', correct: true, why: 'Tak. Najpierw dane: co jest wierszem i jak trafiło do tabeli (rodziny A i B katalogu typowych błędów). Duplikat jest tani do sprawdzenia i częsty.' },
    { id: 'bateria', text: 'baterię testów generatora', correct: false, why: 'Kusi, bo podejrzany jest generator. Ale bateria bada generator, a nadwyżka może siedzieć w danych — najpierw sprawdza się, czy wiersze są tym, czym się wydają.' },
    { id: 'szansa', text: `czy ${pct}% to dobra szansa dla rzadkiego łupu`, correct: false, why: 'Kusi, bo to decyzja projektowa. Ale nie rozstrzyga, skąd nadwyżka nad zaprojektowaną szansą.' },
    { id: 'modulo', text: `obciążenie modulo przy \`% ${fmtInt(MOD_LIMIT)}\``, correct: false, why: `Kusi, bo to znana wada. Ale ${fmtInt(TWO32)} − ${fmtInt(MOD_LIMIT)} × ${fmtInt(Q1000)} = ${fmtInt(MOD_BIAS_REST)}: ${fmtInt(MOD_BIAS_REST)} wyników dostaje względnie ok. ${fmtExp(MOD_BIAS_REL)} więcej trafień — pomijalne wobec nadwyżki o ${fmtPct((RARE_SEEN - LOOT_EXP) / LOOT_EXP)}.` },
  ],
  hints: ['Zanim obwinisz generator, zapytaj, czy wiersze tabeli są tym, czym się wydają.', 'Ponowiona wysyłka zapisuje to samo zdarzenie dwa razy.', 'Sprawdź, czy któryś `zdarzenie_id` występuje więcej niż raz.'],
  explanation: 'Najpierw dane, potem generator: duplikaty z ponowionych wysyłek potrafią zrobić nadwyżkę rzadkich zdarzeń.',
  samples: { correct: ['dup'], wrong: ['bateria'] },
};
const e3: NumericTask = {
  kind: 'liczbowe', id: '13.S6-z1-e3', title: 'Po deduplikacji',
  prompt: `Po deduplikacji zostało ${fmtInt(RARE_DEDUP)} łupów (${fmtInt(RARE_SEEN - RARE_DEDUP)} to ponowione wysyłki dużego pakietu). Ile odchyleń od oczekiwania? Odchylenie jak w etapie 1.`,
  answer: z3, tolerance: 0.02, answerText: fmtFixed(z3, 2),
  mistakes: [
    { value: RARE_DEDUP - LOOT_EXP, tolerance: 0.5, message: 'To sama różnica. Podziel ją przez odchylenie standardowe.' },
    { value: (RARE_DEDUP - LOOT_EXP) / LOOT_EXP, tolerance: 0.005, message: 'To różnica podzielona przez oczekiwanie, a nie przez odchylenie.' },
  ],
  hints: ['Odchylenie się nie zmieniło — zmieniła się tylko liczba obserwowanych łupów.', `Różnica: ${fmtInt(RARE_DEDUP)} − ${fmtInt(LOOT_EXP)} = ${fmtInt(RARE_DEDUP - LOOT_EXP)}.`, `${fmtInt(RARE_DEDUP - LOOT_EXP)} / ${fmtFixed(sdShown, 2)} = ${fmtFixed((RARE_DEDUP - LOOT_EXP) / sdShown, 2)}`],
  solution: [`liczba odchyleń = (${fmtInt(RARE_DEDUP)} − ${fmtInt(LOOT_EXP)}) / ${fmtFixed(sdShown, 2)} = ${fmtFixed((RARE_DEDUP - LOOT_EXP) / sdShown, 2)}`],
  explanation: 'Po usunięciu duplikatów wynik leży głęboko w zakresie zwykłego przypadku.',
  samples: { correct: fmtFixed(z3, 2), wrong: fmtInt(RARE_DEDUP - LOOT_EXP) },
};
const e4: ChoiceTask = {
  kind: 'wybor', id: '13.S6-z1-e4', title: 'Wniosek',
  prompt: '**Jaki wniosek zapisać w raporcie?**',
  options: [
    { id: 'ok', text: 'ten test nie wskazuje problemu z generatorem; nadwyżkę zrobiły duplikaty — jeden test to jednak nie dowód, że generator jest dobry', correct: true, why: 'Tak: wyjaśniamy nadwyżkę i nie mówimy więcej, niż pokazał jeden test.' },
    { id: 'dobry', text: 'generator jest dobry', correct: false, why: 'Kusi, bo po deduplikacji wszystko się zgadza. Ale jeden test liczebności sprawdza jedną własność; o parach i seriach nic nie mówi.' },
    { id: 'zly', text: 'generator jest zły', correct: false, why: 'Kusi, bo zaczęło się od podejrzenia generatora. Ale dane po deduplikacji są zgodne z zaprojektowaną szansą.' },
    { id: 'szansa', text: 'trzeba podnieść szansę łupu', correct: false, why: 'Kusi, bo to coś, co można zmienić. Ale pytanie dotyczyło generatora i danych, a nie projektu gry.' },
  ],
  hints: ['Co dokładnie sprawdził ten jeden test?', 'Wniosek ma wyjaśnić nadwyżkę i nie mówić więcej, niż pokazały dane.', 'Nadwyżka znikła po deduplikacji; o innych wadach generatora ten test milczy.'],
  explanation: 'Uczciwy wniosek: przyczyną były duplikaty; generator nie jest tym oczyszczony do końca, bo jeden test nie bada wszystkich wad.',
  samples: { correct: ['ok'], wrong: ['dobry'] },
};
const study: CaseStudyTask = {
  kind: 'studium', id: '13.S6-z1', title: 'Za dużo rzadkich łupów',
  intro: `Rzadki łup ma wypadać w ${pct}% otwarć skrzyni. Telemetria tygodnia: ${fmtInt(OPENS)} otwarć, ${fmtInt(RARE_SEEN)} rzadkich łupów. Zespół podejrzewa generator.`,
  prompt: 'Przeprowadź tę samą analizę co w lekcji: najpierw kotwica, potem dane, na końcu ostrożny wniosek.',
  hints: ['Zacznij od tego, ile łupów dałby przypadek.', 'Zanim obwinisz generator, sprawdź dane.', 'Wniosek nie może mówić więcej niż test.'],
  explanation: 'Kotwica (liczba odchyleń), sprawdzenie danych (duplikaty), ponowny rachunek i wniosek o zasięgu jednego testu.',
  stages: [e1, e2, e3, e4],
};

const exp2 = pairsExpected(Z2_SESSIONS, SEED_SPACE);
const z2: NumericTask = {
  kind: 'liczbowe', id: '13.S6-z2', title: 'Kolizje na dużym serwerze',
  prompt: `Inny serwer: ${fmtInt(Z2_SESSIONS)} sesji dziennie, ziarna naprawdę losowe, ${SEED_BITS}-bitowe (${fmtInt(SEED_SPACE)} możliwości). Ile par sesji z tym samym ziarnem oczekujemy dziennie?`,
  answer: exp2, tolerance: 0.01, answerText: fmtFixed(exp2, 2),
  mistakes: [
    { value: Z2_SESSIONS / SEED_SPACE, tolerance: 0.00001, message: 'To liczba sesji podzielona przez liczbę ziaren. Liczy się liczba par sesji.' },
    { value: 2 * exp2, tolerance: 0.01, message: 'Bez dzielenia przez 2 każda para jest liczona dwa razy.' },
  ],
  hints: ['Liczy się liczba par sesji, nie liczba sesji.', `Par jest ${fmtInt(Z2_SESSIONS)} × ${fmtInt(Z2_SESSIONS - 1)} / 2.`, `${fmtInt(Z2_SESSIONS)} × ${fmtInt(Z2_SESSIONS - 1)} / 2 / ${fmtInt(SEED_SPACE)} = ${fmtFixed(exp2, 2)}`],
  solution: [`oczekiwane pary = liczba sesji × (liczba sesji − 1) / 2 / liczba możliwych ziaren = ${fmtInt(Z2_SESSIONS)} × ${fmtInt(Z2_SESSIONS - 1)} / 2 / ${fmtInt(SEED_SPACE)} = ${fmtFixed(exp2, 2)}`],
  explanation: `${krotnie(Z2_SESSIONS / SESSIONS)} więcej sesji niż w Stacji daje ok. ${krotnie(exp2 / EXP_RANDOM, 0)} więcej kolizji (${fmtFixed(exp2, 2)} wobec ${fmtFixed(EXP_RANDOM, 3)}): liczba par rośnie z kwadratem liczby sesji.`,
  samples: { correct: fmtFixed(exp2, 2), wrong: fmtFixed(2 * exp2, 2) },
};

const rushDemo: Demo<{ day: Day }> = {
  params: [],
  init: (env) => ({ day: simulateDay(env, { ...STEP_CFG, rush: Z3_RUSH, rushMs: Z3_RUSH_MS, spawns: false }) }),
  view: (s) => ({ camera: CAM_TASK, actors: rushActors('tlok', s.day, -7, -2.5, 14, 4.5), caption: `Tłok po restarcie: ${fmtInt(Z3_RUSH)} startów w ${fmtInt(Z3_RUSH_MS)} ms, ziarno z zegara (ms). Kreski jedna na drugiej to ta sama milisekunda.` }),
};
const z3task: PredictTask = {
  kind: 'predykcja', id: '13.S6-z3', title: 'Większy tłok',
  prompt: `Piaskownica: źródło „zegar ms”, tłok ${fmtInt(Z3_RUSH)} graczy w ${fmtInt(Z3_RUSH_MS / 1000)} s. **Ile par z tym samym ziarnem powstanie w tłoku?**`,
  input: { type: 'number', min: 0, max: 1000, step: 1, unit: 'par', format: (v) => `${fmtInt(v)} ${plural(v, 'para', 'pary', 'par', 'pary')}` },
  hints: ['Liczba par graczy rośnie z kwadratem liczby graczy, a dłuższy tłok daje więcej możliwych milisekund.', `Par graczy jest ${fmtInt(Z3_RUSH)} × ${fmtInt(Z3_RUSH - 1)} / 2.`, `${fmtInt(Z3_RUSH)} × ${fmtInt(Z3_RUSH - 1)} / 2 / ${fmtInt(Z3_RUSH_MS)} = ${fmtFixed(Z3_EXP, 1)}`],
  explanation: `Dwa razy więcej graczy to cztery razy więcej par, a półtora raza dłuższy tłok dzieli to przez 1,5: ${fmtInt(Z3_RUSH)} × ${fmtInt(Z3_RUSH - 1)} / 2 / ${fmtInt(Z3_RUSH_MS)} = ${fmtFixed(Z3_EXP, 1)}.`,
  demo: rushDemo,
  reveal: (answer, state) => {
    const g = Number(answer), verdict = rushVerdict(g), obs = (state as { day: Day }).day.rushPairs;
    const comment = verdict === 'trafione' ? 'Dobrze: kwadrat liczby graczy przez liczbę milisekund.'
      : Math.abs(g - Z3_LIN_PLAYERS) <= 15 || Math.abs(g - Z3_LIN_BOTH) <= 15 ? `Liczba par nie rośnie liniowo z liczbą graczy, tylko z kwadratem: dwa razy więcej graczy daje cztery razy więcej par.`
        : 'Policz pary graczy i podziel przez liczbę milisekund tłoku.';
    return { truthText: `${fmtFixed(Z3_EXP, 1)} oczekiwane; na tej scenie ${fmtInt(obs)}`, verdict, comment };
  },
  samples: { correct: Math.round(Z3_EXP), wrong: Math.round(Z3_LIN_BOTH) },
};

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '13.S6-z4', title: 'Który test do której wady',
  prompt: 'Do każdego zgłoszenia dobierz test, który je sprawdzi.',
  options: [
    { id: 'kolizje', label: 'test kolizji (paradoks urodzin)' },
    { id: 'chi', label: 'chi-kwadrat zgodności liczebności' },
    { id: 'pary', label: 'test par kolejnych wyników' },
    { id: 'serie', label: 'test serii' },
  ],
  scenarios: [
    { id: 'a', text: 'Różne sesje dostają identyczne ziarna.', correct: 'kolizje', why: 'Liczymy pary z tym samym ziarnem i porównujemy z kotwicą liczba par / liczba ziaren.' },
    { id: 'b', text: 'Punkt startowy 3 wypada częściej niż inne.', correct: 'chi', why: 'To pytanie o liczebności poszczególnych punktów — histogram i chi-kwadrat zgodności.' },
    { id: 'c', text: 'Po parzystym punkcie zawsze przychodzi nieparzysty.', correct: 'pary', why: 'Zależność następnego wyniku od poprzedniego widać w tablicy par, nie w histogramie.' },
    { id: 'd', text: 'Gracz odradza się w tej samej strefie kilka razy z rzędu częściej, niż powinien.', correct: 'serie', why: 'Za długie ciągi tego samego wyniku to za mało serii — wykrywa je test serii.' },
  ],
  hints: ['Każdy test patrzy na inną własność: powtórzenia ziaren, liczebności, kolejność, długość ciągów.', 'Histogram nie widzi kolejności; tablica par i serie — widzą.', 'a — kolizje, b — chi-kwadrat; c i d to dwie różne zależności od poprzedniego wyniku.'],
  explanation: 'Jeden test sprawdza jedną własność: kolizje — ziarna, chi-kwadrat — liczebności, tablica par — następny po poprzednim, serie — długość ciągów.',
  samples: { correct: { a: 'kolizje', b: 'chi', c: 'pary', d: 'serie' }, wrong: { a: 'chi', b: 'kolizje', c: 'pary', d: 'serie' } },
};

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.S6-z5', title: 'Raport o generatorze odrodzeń',
  prompt: 'Wskaż błędne fragmenty raportu.',
  context: 'Raport zespołu silnika o generatorze odrodzeń.',
  segments: [
    { id: 's1', text: `Histogram ${fmtInt(SPAWNS)} odrodzeń: chi-kwadrat 3,1, p = 0,68 — generator działa poprawnie.`, isError: true, why: 'Jeden test równomierności nie wyklucza zależności par: ten sam generator miał połowę tablicy par pustą.' },
    { id: 's2', text: `90 kolizji ziaren dziennie to normalne przy ${fmtInt(SESSIONS)} sesji.`, isError: true, why: `Dobry generator daje ${fmtFixed(EXP_RANDOM, 3)} pary dziennie; 90 to mechanizm — ziarno z zegara w tłoku po restarcie.` },
    { id: 's3', text: 'Obciążenie modulo przy `% 6` jest pomijalne.', isError: false, why: `${fmtInt(SEED_SPACE)} − ${K} × ${fmtInt(MOD_Q)} = ${MOD_REST}: ${MOD_REST} punkty dostają jedno trafienie więcej na ok. ${fmtInt(MOD_Q / 1e6)} mln — naprawdę pomijalne.` },
    { id: 's4', text: `Po zmianie na SplitMix64 jeden z ${TESTS} testów dał p = 0,03, więc nowy generator też jest zły.`, isError: true, why: `Przy ${TESTS} testach jedno p < 0,05 zdarza się w ${fmtPct(FALSE_ALARM)} baterii; po poprawce Holma 0,03 × ${TESTS} = ${fmtNum(0.03 * TESTS)}.` },
    { id: 's5', text: 'Ziarno liczymy teraz ze skrótu identyfikatora gracza i sesji.', isError: false, why: 'Tak: różne sesje dostają różne ziarna niezależnie od chwili startu.' },
  ],
  correctReasoning: `Kolizje: ${fmtFixed(EXP_RANDOM, 3)} oczekiwane wobec ok. 90 — przyczyną jest zegar. Histogram przechodzi, ale tablica par oblewa (niski bit LCG). Modulo pomijalne. Po naprawie jeden p < 0,05 na ${TESTS} testów to oczekiwany fałszywy alarm.`,
  hints: ['Ile kolizji daje dobry generator przy tej liczbie sesji?', 'Co sprawdza każdy test — i czego nie sprawdza?', `Jak czytać ${TESTS} testów naraz?`],
  explanation: 'Błędne są s1 (jeden test to nie dowód), s2 (90 kolizji to nie norma) i s4 (bateria sama daje fałszywe alarmy).',
  samples: { correct: ['s1', 's2', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [study, z2, z3task, z4, z5];
