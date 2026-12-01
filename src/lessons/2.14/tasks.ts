/**
 * Lekcja 2.14 — zadania: dobierz metodę (który wskaźnik może skakać — główne), predykcja „ile światów zaniży”,
 * udział największego przestoju w sumie (liczbowe), znajdź błąd w raporcie o długości sesji.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Demo, FindErrorTask, LiveFormula, MethodTask, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import { ALPHA, N_TASK, REF, STALL_MEAN, STREAM_TASKS, WORLDS, countBelow } from './model';
import { initSandbox, sandboxScene, type SandboxState } from './sandbox';
import { CAM_TASK, TASK, bandLabel, ofWorlds, przestojow, swiatow } from './scene';

// ───────────────────────────── 1. dobierz metodę ─────────────────────────────

/** Minuty w tygodniu (sesja zapomniana na tydzień). */
const WEEK_MIN = 7 * 24 * 60;

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '2.14-z1-wskazniki',
  title: 'Który wskaźnik może skakać?',
  prompt: 'Który wskaźnik telemetrii może zachowywać się jak czas przestoju — średnia nie chce się uspokoić nawet przy dużej próbie? Do każdego scenariusza dobierz opis.',
  options: [
    { id: 'szybko', label: 'średnia uspokoi się szybko' },
    { id: 'ogon', label: 'średnia może skakać długo (ciężki ogon)' },
  ],
  scenarios: [
    { id: 'klatka', text: 'Średni czas klatki w Holu.', correct: 'szybko', why: 'Czas klatki jest ograniczony z góry: silnik nie pozwoli klatce trwać godzinę, a najdłuższe klatki są tylko kilka razy dłuższe od typowej. Żadna pojedyncza klatka nie przewyższy tysięcy typowych.' },
    { id: 'sesje', text: 'Średnia długość sesji, gdy boty i zapomniane okna potrafią wisieć otwarte tygodniami.', correct: 'ogon', why: `Górnej granicy praktycznie nie ma: jedna sesja zapomniana na tydzień to ${fmtInt(WEEK_MIN)} minut, czyli tyle co setki typowych sesji razem. Średnia zależy od tego, ile takich sesji akurat wpadło.` },
    { id: 'awarie', text: 'Odsetek sesji z awarią.', correct: 'szybko', why: 'To średnia z zer i jedynek: każda sesja wnosi 0 albo 1, więc żadna nie przeważy reszty. Tak działa prawo wielkich liczb z lekcji 2.1.' },
    { id: 'zdarzenia', text: 'Średnia liczba zdarzeń na użytkownika, gdy garstka użytkowników generuje po kilka tysięcy zdarzeń.', correct: 'ogon', why: 'Kilku bardzo aktywnych użytkowników niesie dużą część sumy. Gdy w próbie trafi się jeden więcej albo mniej, średnia skacze.' },
    { id: 'awatary', text: 'Średnia liczba awatarów w Holu.', correct: 'szybko', why: 'Pojemność strefy ogranicza liczbę awatarów z góry, więc pojedynczy pomiar nie może przewyższyć tysięcy typowych.' },
    { id: 'latka', text: 'Średni czas pobierania łatki, gdy część połączeń utyka na godziny.', correct: 'ogon', why: 'Typowe pobranie trwa minuty, a utknięte — godziny. Jedno takie połączenie waży tyle co dziesiątki albo setki zwykłych, więc średnia długo się nie uspokoi.' },
  ],
  hints: [
    'Przy każdym scenariuszu zadaj dwa pytania: czy wartość ma górną granicę? Czy jedna wartość może przewyższyć tysiące typowych?',
    'Trzy wskaźniki mają twardą górną granicę: jedną narzuca silnik, drugą pojemność strefy, a trzeci to średnia z zer i jedynek. W pozostałych trzech pojedyncza wartość może być setki razy większa od typowej.',
    'Szybko: czas klatki (granica silnika), odsetek awarii (zera i jedynki), liczba awatarów (pojemność strefy). Ciężki ogon: długość sesji z botami, zdarzenia na użytkownika przy garstce bardzo aktywnych, czas pobierania z utkniętymi połączeniami.',
  ],
  explanation: 'Ciężki ogon rozpoznasz po tym, że wartość nie ma praktycznej górnej granicy, a pojedyncza wartość potrafi przewyższyć tysiące typowych. Wtedy obok średniej podawaj udział największych wartości w sumie albo raportuj medianę i percentyle.',
  samples: {
    correct: { klatka: 'szybko', sesje: 'ogon', awarie: 'szybko', zdarzenia: 'ogon', awatary: 'szybko', latka: 'ogon' },
    wrong: { klatka: 'szybko', sesje: 'szybko', awarie: 'szybko', zdarzenia: 'szybko', awatary: 'szybko', latka: 'szybko' },
  },
};

// ───────────────────────────── 2. predykcja: ile światów zaniży ─────────────────────────────

const REF_BELOW = Math.round(REF.below10k * WORLDS);
/** Tolerancja „trafione” (światy). */
const NEAR = 3;
/** Odpowiedź „połowa” i jej otoczenie: 8–12 z 20 to typowa intuicja z rozkładu symetrycznego. */
const HALF = WORLDS / 2;
const HALF_ZONE = 2;
const belowOf = (s: SandboxState): number => countBelow(s.stalls!, N_TASK, STALL_MEAN);

const belowDemo: Demo<SandboxState> = {
  params: [],
  init: (env) => initSandbox(env, { metric: 'przestoj', alpha: ALPHA, n: N_TASK, worlds: WORLDS, stat: 'srednia' }, [STREAM_TASKS, STREAM_TASKS]),
  view(s): SceneSpec {
    const spec = sandboxScene(s, TASK, CAM_TASK, `${swiatow(WORLDS)} po ${przestojow(N_TASK)}. Linie, które kończą pod linią wartości oczekiwanej, zaniżają średnią.`);
    return {
      ...spec,
      actors: spec.actors.map((a) =>
        a.kind === 'labels' ? { ...a, items: a.items.map((l) => (l.key === 'wynik' ? bandLabel(TASK, 'wynik', 'right', 2, `poniżej prawdy: ${ofWorlds(belowOf(s), WORLDS)}`, { color: 'orange' }) : l)) } : a,
      ),
    };
  },
  formulas(s): LiveFormula[] {
    const k = belowOf(s);
    return [
      {
        result: { label: 'odsetek światów poniżej wartości oczekiwanej', value: k / WORLDS, text: fmtPct(k / WORLDS) },
        expr: [{ label: 'światy poniżej', value: k, text: fmtInt(k) }, '/', { label: 'wszystkie światy', value: WORLDS, text: fmtInt(WORLDS) }],
        note: `Rachunek na ${fmtInt(REF.worlds10k)} światach: ok. ${fmtPct(REF.below10k)}.`,
      },
    ];
  },
};

const predict: PredictTask = {
  kind: 'predykcja',
  id: '2.14-z2-zanizenie',
  title: 'Ile światów zaniży',
  prompt: `${swiatow(WORLDS)} po ${przestojow(N_TASK)}, wykładnik ogona ${fmtNum(ALPHA)}. **W ilu z ${fmtInt(WORLDS)} światów średnia wyjdzie poniżej prawdziwej wartości ${fmtNum(STALL_MEAN)} s?**`,
  input: { type: 'number', min: 0, max: WORLDS, step: 1, unit: 'światów', format: (v) => swiatow(v) },
  demo: belowDemo,
  hints: [
    'Średnia z próby nie musi wypadać po równo nad i pod prawdą. Pomyśl, co musi się trafić w próbie, żeby średnia wyszła duża.',
    'Wartość oczekiwana zawiera wkład rzadkich olbrzymów. Większość prób nie trafia na olbrzymy odpowiedniej wielkości.',
    `Rachunek referencyjny (${fmtInt(REF.worlds10k)} światów w numpy): poniżej prawdy kończy ok. ${fmtPct(REF.below10k)} światów. Na ${fmtInt(WORLDS)} światów: ${fmtNum(REF.below10k)} × ${fmtInt(WORLDS)} = ${fmtNum(REF.below10k * WORLDS, 1)}, czyli ok. ${fmtInt(REF_BELOW)}.`,
  ],
  explanation: 'Przy ciężkim ogonie większość prób nie zawiera olbrzymów, więc średnia z próby zwykle zaniża prawdę; rzadkie próby z olbrzymem zawyżają ją za to mocno.',
  reveal(answer, state) {
    const k = belowOf(state as SandboxState);
    const a = Number(answer);
    const truthText = `${ofWorlds(k, WORLDS)} (zwykle ok. ${fmtInt(REF_BELOW)})`;
    const why = 'Większość prób nie trafia na olbrzymy, więc średnia z próby przy ciężkim ogonie zwykle zaniża.';
    const rare = Math.abs(a - k) <= NEAR && Math.abs(a - REF_BELOW) > NEAR ? ` W tym losowaniu wyszło ${ofWorlds(k, WORLDS)}, ale to rzadki przypadek: zwykle poniżej prawdy kończy ok. ${ofWorlds(REF_BELOW, WORLDS)}.` : '';
    // 1. zgodność z rachunkiem — zawsze trafione
    if (Math.abs(a - REF_BELOW) <= NEAR) return { truthText, verdict: 'trafione', comment: `Dobrze. ${why}${Math.abs(a - k) > NEAR ? ` W tym losowaniu wyszło ${ofWorlds(k, WORLDS)}, ale Twoja liczba zgadza się z rachunkiem.` : ''}` };
    // 2. typowa pomyłka „połowa” — daleko, nawet gdy los akurat dał mało światów poniżej
    if (Math.abs(a - HALF) <= HALF_ZONE)
      return { truthText, verdict: 'daleko', comment: `To typowa odpowiedź „połowa powyżej, połowa poniżej” — tak byłoby przy rozkładzie symetrycznym. ${why}${rare}` };
    // 3. blisko wyniku losowania: trafione tylko, gdy liczba wyraźnie przekracza połowę
    if (Math.abs(a - k) <= NEAR) return a > HALF + HALF_ZONE ? { truthText, verdict: 'trafione', comment: `Dobrze. ${why}` } : { truthText, verdict: 'blisko', comment: `Blisko wyniku losowania.${rare} ${why}` };
    const near = Math.min(Math.abs(a - k), Math.abs(a - REF_BELOW));
    const verdict = near <= 2 * NEAR ? 'blisko' : 'daleko';
    return { truthText, verdict, comment: a < k ? `Za mało. ${why}` : `Za dużo: część światów trafia na olbrzyma i kończy powyżej prawdy. ${why}` };
  },
  samples: { correct: REF_BELOW, wrong: WORLDS / 2 },
};

// ───────────────────────────── 3. liczbowe: udział największego ─────────────────────────────

const T3 = { n: 10_000, total: 12_400, max: 3_100 };
const T3_SHARE = T3.max / T3.total;
const T3_MEAN = T3.total / T3.n;
const T3_WITHOUT = (T3.total - T3.max) / (T3.n - 1);

const numeric: NumericTask = {
  kind: 'liczbowe',
  id: '2.14-z3-udzial',
  title: 'Jeden przestój a cała suma',
  prompt: `${przestojow(T3.n)} trwało razem ${fmtInt(T3.total)} s, najdłuższy ${fmtInt(T3.max)} s. **Jaką część całego czasu przestojów daje ten jeden?**`,
  answer: T3_SHARE,
  tolerance: 0.005,
  answerText: `${fmtFixed(T3_SHARE, 2)} (czyli ${fmtPct(T3_SHARE)} całego czasu przestojów)`,
  mistakes: [
    { value: 1 / T3.n, tolerance: 0.00005, message: 'To udział tego przestoju w LICZBIE przestojów (jeden z wielu). Pytanie jest o udział w sumie czasu.' },
    { value: T3.total / T3.max, tolerance: 0.05, message: 'Dzielenie jest odwrócone: wynik większy niż 1 nie może być częścią sumy.' },
    { value: 1 - T3_SHARE, tolerance: 0.005, message: 'To część, którą dają wszystkie POZOSTAŁE przestoje. Pytanie jest o ten jeden.' },
    { value: T3_SHARE * 100, tolerance: 0.5, message: 'To procent zapisany bez znaku %. Dopisz % albo podaj ułamek.' },
  ],
  solution: [
    'Udział największego = największy przestój / suma wszystkich przestojów.',
    `Podstawiamy: ${fmtInt(T3.max)} / ${fmtInt(T3.total)} = ${fmtFixed(T3_SHARE, 2)}.`,
    `Jeden z ${fmtInt(T3.n)} pomiarów to ${fmtPct(T3_SHARE)} sumy. Średnia ze wszystkich: ${fmtInt(T3.total)} / ${fmtInt(T3.n)} = ${fmtFixed(T3_MEAN, 2)} s; bez tego jednego: (${fmtInt(T3.total)} − ${fmtInt(T3.max)}) / ${fmtInt(T3.n - 1)} ≈ ${fmtFixed(T3_WITHOUT, 2)} s.`,
  ],
  hints: [
    'Podziel największy przestój przez sumę wszystkich przestojów.',
    `Największy to ${fmtInt(T3.max)} s, suma ${fmtInt(T3.total)} s: policz ${fmtInt(T3.max)} / ${fmtInt(T3.total)}.`,
    `${fmtInt(T3.max)} / ${fmtInt(T3.total)} = ${fmtFixed(T3_SHARE, 2)}: jeden z ${fmtInt(T3.n)} pomiarów to ${fmtPct(T3_SHARE)} sumy. Gdyby go nie było, średnia spadłaby z ${fmtFixed(T3_MEAN, 2)} s do ok. ${fmtFixed(T3_WITHOUT, 2)} s.`,
  ],
  explanation: `Udział ${fmtFixed(T3_SHARE, 2)} to sygnał alarmowy: jeden przestój robi ${fmtPct(T3_SHARE)} średniej. Bez niego średnia spada z ${fmtFixed(T3_MEAN, 2)} s do ok. ${fmtFixed(T3_WITHOUT, 2)} s, więc następny olbrzym (albo jego brak) przesunie ją równie mocno. Przy czasie klatki taki udział to ułamek promila.`,
  samples: { correct: fmtFixed(T3_SHARE, 2), wrong: fmtNum(1 / T3.n, 4) },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const T4 = { sessions: 50_000, before: 31, median: 18, bots: 40, days: 10, minPerDay: 1440 };
const T4_BOT_MIN = T4.days * T4.minPerDay;
const T4_ADDED = T4.bots * T4_BOT_MIN;
const T4_RISE = T4_ADDED / T4.sessions;
const T4_AFTER = T4.before + T4_RISE;

const findError: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '2.14-z4-boty',
  title: 'Wzrost po wdrożeniu',
  context: `Po wdrożeniu nowej wersji średnia długość sesji wzrosła z ${fmtInt(T4.before)} do ${fmtNum(T4_AFTER, 1)} min (${fmtInt(T4.sessions)} sesji w tygodniu). Mediana się nie zmieniła: ${fmtInt(T4.median)} min. W danych ${verbFor(T4.bots, 'jest', 'są', 'jest')} ${fmtCount(T4.bots, 'sesja', 'sesje', 'sesji')} botów testowych, otwartych przez ${fmtInt(T4.days)} dni. Kolega napisał raport.`,
  prompt: 'Które fragmenty raportu są błędne? Zaznacz wszystkie.',
  segments: [
    { id: 's1', text: `Próba ma ${fmtInt(T4.sessions)} sesji, więc średnia jest stabilna.`, isError: true, why: `Długość sesji ma ciężki ogon: ${fmtInt(T4.bots)} sesji × ${fmtInt(T4_BOT_MIN)} min = ${fmtInt(T4_ADDED)} min, co podnosi średnią o ok. ${fmtNum(T4_RISE, 1)} min. Duża próba nie chroni przed kilkoma olbrzymami.` },
    { id: 's2', text: `Wzrost średniej o ${fmtNum(T4_RISE, 1)} min to efekt wdrożenia.`, isError: true, why: `Cały wzrost tłumaczą sesje botów: ${fmtInt(T4_ADDED)} / ${fmtInt(T4.sessions)} = ${fmtNum(T4_RISE, 2)} min. Na wdrożenie nie zostaje nic.` },
    { id: 's3', text: 'Mediana się nie zmieniła.', isError: false, why: 'Dobrze: to fakt z danych i ważna wskazówka — typowa sesja jest taka sama jak przed wdrożeniem, zmienił się tylko ogon.' },
  ],
  correctReasoning: `Średnia urosła o ${fmtNum(T4_RISE, 1)} min, a mediana stoi. To znak, że zmienił się ogon, nie typowa sesja. ${fmtInt(T4.bots)} sesji botów po ${fmtInt(T4_BOT_MIN)} min wnosi ${fmtInt(T4_ADDED)} min, czyli ${fmtNum(T4_RISE, 1)} min na każdą z ${fmtInt(T4.sessions)} sesji — cały wzrost. Wniosek: usuń boty (to nie są gracze) albo raportuj medianę i udział najdłuższych sesji w sumie.`,
  hints: [
    'Sprawdź każde zdanie: czy pasuje do tego, że średnia urosła, a mediana stoi w miejscu?',
    `Policz, ile minut wnoszą sesje botów: ${fmtInt(T4.days)} dni to ${fmtInt(T4_BOT_MIN)} min, a takich sesji jest ${fmtInt(T4.bots)}.`,
    `${fmtInt(T4.days)} × ${fmtInt(T4.minPerDay)} = ${fmtInt(T4_BOT_MIN)} min na sesję bota; ${fmtInt(T4.bots)} × ${fmtInt(T4_BOT_MIN)} = ${fmtInt(T4_ADDED)} min; ${fmtInt(T4_ADDED)} / ${fmtInt(T4.sessions)} = ${fmtNum(T4_RISE, 2)} min — prawie dokładnie wzrost ${fmtNum(T4_AFTER, 1)} − ${fmtInt(T4.before)} = ${fmtNum(T4_RISE, 1)} min. s1 i s2 są błędne, s3 jest dobre.`,
  ],
  explanation: 'Dwa błędy to dwie pułapki lekcji: „duża próba = stabilna średnia” i przypisanie zmiany średniej przyczynie, zanim sprawdzi się ogon. Mediana, która stoi w miejscu, to najprostszy sygnał, że ruszył tylko ogon.',
  samples: { correct: ['s1', 's2'], wrong: ['s3'] },
};

export const tasks: Task[] = [method, predict, numeric, findError];
