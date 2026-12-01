/**
 * Lekcja 4.1 — pięć zadań ze specyfikacji:
 *   1 liczbowe (główne zadanie planu: trzecia liczba innego generatora), 2 predykcja (po ilu krokach wraca 42),
 *   3 wybór wielokrotny, 4 znajdź błąd (raport po nocnych testach), 5 kolejność (jedno losowanie punktu).
 * Klucze liczone tym samym przepisem co lekcja (model.ts), nic nie jest przepisane ręcznie.
 */
import { fmtCount, fmtInt, fmtList } from '../../engine/format';
import type { BlockItem, CameraSpec, Demo, LabelItem, LineSeries, LiveFormula, Task } from '../../engine/types';
import { HIST_BOTS, INC, MULT, PERIOD, PER_POINT, POINTS, SEED, SEED_NEXT, STATES, Z1, Z2, cycleOf, pointOf, rawOf, run, stateDiff, stepNo } from './model';
import { stateText } from './scene';

// ───────────────────────────── zadanie 1: liczbowe ─────────────────────────────

const Z1_RUN = run(Z1.seed, Z1.nth, Z1.mult, Z1.inc);
export const Z1_ANSWER = Z1_RUN[Z1.nth - 1];
/** Rachunek każdego kroku: [stan, mnożnik × stan + przyrost, nowy stan]. */
const Z1_STEPS = Z1_RUN.map((to, i) => {
  const from = i === 0 ? Z1.seed : Z1_RUN[i - 1];
  return { from, raw: rawOf(from, Z1.mult, Z1.inc), to };
});
/** Pomyłki: ziarno liczone jako pierwsza liczba, brak obcięcia w ostatnim kroku, brak obcięcia wcale, pierwsza liczba. */
const Z1_WITH_SEED = [Z1.seed, ...Z1_RUN][Z1.nth - 1];
const Z1_NO_CUT_LAST = Z1_STEPS[Z1.nth - 1].raw;
const Z1_NO_CUT = Array.from({ length: Z1.nth }).reduce<number>((x) => rawOf(x, Z1.mult, Z1.inc), Z1.seed);
const z1Rule = `nowy stan = dwie ostatnie cyfry (${fmtInt(Z1.mult)} × stan + ${fmtInt(Z1.inc)})`;
const z1Line = (k: number): string => {
  const st = Z1_STEPS[k];
  return `liczba ${fmtInt(k + 1)}: ${fmtInt(Z1.mult)} × ${fmtInt(st.from)} + ${fmtInt(Z1.inc)} = ${fmtInt(st.raw)} → ${stateText(st.to)}`;
};

// ───────────────────────────── zadanie 2: predykcja ─────────────────────────────

const Z2_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 21 };
const G = { x0: -6.2, pitch: 1.2, y0: 5.9, size: 0.95, rowTitleX: -7.0 };
const Z2_STATES = run(SEED, PERIOD);

const returnDemo: Demo<{ period: number }> = {
  params: [],
  intro: `Generator z lekcji, ziarno ${fmtInt(SEED)}: kolejne stany rzędami po ${fmtInt(POINTS)} kroków.`,
  init: () => ({ period: cycleOf(SEED).cycleLength ?? 0 }),
  view(s) {
    const blocks: BlockItem[] = [];
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [G.rowTitleX - 2.4, G.y0 + 1.3, 0], text: `ziarno ${fmtInt(SEED)}: kroki 1–${fmtInt(s.period)}`, style: 'title', anchor: 'left', keepLit: true },
    ];
    Z2_STATES.forEach((x, i) => {
      const pos: [number, number, number] = [G.x0 + (i % POINTS) * G.pitch, G.y0 - Math.floor(i / POINTS) * G.pitch, 0];
      const back = x === SEED;
      blocks.push({ key: `s-${i}`, pos, size: [G.size, G.size, 0.2], color: back ? 'orange' : 'blueSoft', tags: back ? ['powrot'] : ['tasma'], info: `krok ${fmtInt(i + 1)}: stan ${stateText(x)}` });
      labels.push({ key: `v-${i}`, pos: [pos[0], pos[1], 0.3], text: stateText(x), style: 'normal', tags: back ? ['powrot'] : ['tasma'] });
      if (i % POINTS === 0) labels.push({ key: `r-${i}`, pos: [G.rowTitleX, pos[1], 0], text: `${fmtInt(i + 1)}–${fmtInt(i + POINTS)}`, style: 'muted', anchor: 'right' });
    });
    const rows = Math.ceil(Z2_STATES.length / POINTS);
    const bx = G.x0 + (POINTS - 1) * G.pitch + G.size / 2 + 0.35;
    const y0 = G.y0 + G.size / 2;
    const y1 = G.y0 - (rows - 1) * G.pitch - G.size / 2;
    const lines: LineSeries[] = [{ key: 'klamra', points: [[bx - 0.25, y0, 0], [bx, y0, 0], [bx, y1, 0], [bx - 0.25, y1, 0]], color: 'orange', width: 3, tags: ['powrot'] }];
    labels.push({ key: 'powrot', pos: [bx, y1 - 0.75, 0], text: `krok ${fmtInt(s.period)}: znowu stan ${fmtInt(SEED)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['powrot'] });
    return {
      camera: Z2_CAM,
      actors: [
        { kind: 'blocks', id: 'tasma', shape: 'box', items: blocks },
        { kind: 'lines', id: 'linie', series: lines },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Pomarańczowy klocek: pierwszy powrót do stanu ${fmtInt(SEED)}. Klamra obejmuje cały okres.`,
    };
  },
  formulas(s): LiveFormula[] {
    return [
      {
        result: { label: 'pełne obiegi', value: HIST_BOTS / s.period, text: fmtInt(HIST_BOTS / s.period), tag: 'powrot' },
        expr: [{ label: `liczba botów z kroku ${fmtInt(stepNo('wyglad'))}`, value: HIST_BOTS, text: fmtInt(HIST_BOTS) }, '/', { label: 'okres', value: s.period, text: fmtInt(s.period), tag: 'powrot' }],
      },
    ];
  },
};

// ───────────────────────────── zadanie 3: wybór ─────────────────────────────

const NEIGHBOR = [SEED, SEED_NEXT].map((s) => run(s, 3));
const DIFFS = (() => {
  const a = [SEED, ...run(SEED, POINTS)];
  const b = [SEED_NEXT, ...run(SEED_NEXT, POINTS)];
  const d = a.map((x, k) => stateDiff(x, b[k]));
  const rep = d.findIndex((v, k) => k > 0 && v === d[0]);
  return d.slice(0, rep > 0 ? rep : d.length);
})();

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '4.1-z1',
    title: 'Trzecia liczba',
    prompt: `Generator: \`${z1Rule}\`, wyjściem jest sam stan. Ziarno ${fmtInt(Z1.seed)}.\n\n**Jaka jest ${Z1.nth === 3 ? 'trzecia' : `${fmtInt(Z1.nth)}.`} liczba wydana przez generator?** Ziarna nie liczymy: to stan startowy, a nie wydana liczba.`,
    answer: Z1_ANSWER,
    tolerance: 0,
    answerText: fmtInt(Z1_ANSWER),
    mistakes: [
      { value: Z1_WITH_SEED, message: 'Wygląda na to, że policzyłeś ziarno jako pierwszą wydaną liczbę. Ziarno to stan startowy: pierwsza liczba powstaje dopiero po jednym kroku przepisu.' },
      { value: Z1_NO_CUT_LAST, message: 'Rachunek ostatniego kroku jest dobry, ale zabrakło obcięcia: stan ma tylko dwie ostatnie cyfry.' },
      { value: Z1_NO_CUT, message: 'Nie obcinałeś wyniku w żadnym kroku. Po każdym kroku zostają tylko dwie ostatnie cyfry, i dopiero z nich liczy się następny.' },
      { value: Z1_RUN[0], message: 'To pierwsza wydana liczba. Pytanie jest o trzecią: zrób jeszcze dwa kroki tym samym przepisem.' },
    ],
    solution: [
      `Przepis: ${z1Rule}. Startujemy ze stanu ${fmtInt(Z1.seed)} (ziarno).`,
      ...Z1_STEPS.map((_, k) => z1Line(k)),
      `Trzecia wydana liczba: ${fmtInt(Z1_ANSWER)}.`,
    ],
    hints: [
      `Każdy krok: pomnóż przez ${fmtInt(Z1.mult)}, dodaj ${fmtInt(Z1.inc)}, zostaw dwie ostatnie cyfry. Następny krok liczysz z tego, co zostało.`,
      `Pierwsza wydana liczba to ${fmtInt(Z1_RUN[0])}, druga ${fmtInt(Z1_RUN[1])}. Zostaje jeden krok.`,
      `${Z1_STEPS.map((_, k) => z1Line(k)).join('. ')}. Odpowiedź: ${fmtInt(Z1_ANSWER)}.`,
    ],
    explanation: `Ciąg ${[Z1.seed, ...Z1_RUN].map(fmtInt).join(' → ')} jest wyznaczony przez ziarno i przepis. Wystarczy powtarzać ten sam rachunek: nic tu nie trzeba zgadywać, a dwie osoby z tą samą kartką dostaną ten sam wynik.`,
    samples: { correct: fmtInt(Z1_ANSWER), wrong: fmtInt(Z1_NO_CUT_LAST) },
  },
  {
    kind: 'predykcja',
    id: '4.1-z2',
    title: 'Powrót do ziarna',
    prompt: `Generator z lekcji: \`nowy stan = dwie ostatnie cyfry (${fmtInt(MULT)} × stan + ${fmtInt(INC)})\`, ziarno ${fmtInt(SEED)}.\n\n**Po ilu krokach stan pierwszy raz wróci do ${fmtInt(SEED)}?** Wpisz liczbę od ${fmtInt(Z2.min)} do ${fmtInt(Z2.max)}.`,
    input: { type: 'number', min: Z2.min, max: Z2.max, step: 1, format: (v) => fmtCount(v, 'krok', 'kroki', 'kroków') },
    demo: returnDemo,
    hints: [
      'Ile różnych wartości może mieć stan? Dłużej niż tyle kroków bez powtórki się nie da.',
      `Stanów jest ${fmtInt(STATES)}. Przypomnij sobie histogram z lekcji: każdy punkt wypadł w ${fmtInt(HIST_BOTS)} botach równo. Co to mówi o tym, ile stanów odwiedza ten przepis?`,
      `Równe słupki w ${fmtInt(HIST_BOTS)} botach (po ${fmtInt(HIST_BOTS / POINTS)}) wychodzą wtedy, gdy przepis przechodzi przez wszystkie ${fmtInt(STATES)} stanów, a każda cyfra dziesiątek ma ich ${fmtInt(PER_POINT)}. Przejście przez wszystkie stany trwa ${fmtInt(STATES)} kroków; dopiero wtedy wraca ${fmtInt(SEED)}. Odpowiedź: ${fmtInt(PERIOD)}.`,
    ],
    explanation: `Stanów jest ${fmtInt(STATES)}, a ten przepis przechodzi przez wszystkie, zanim wróci do ${fmtInt(SEED)}. Dlatego w ${fmtInt(HIST_BOTS)} botach każdy punkt wypadł równo ${fmtCount(HIST_BOTS / POINTS, 'raz', 'razy', 'razy')}: to ${fmtInt(HIST_BOTS / PERIOD)} pełnych obiegów.`,
    reveal(answer, state) {
      const period = (state as { period: number }).period;
      const a = Math.round(Number(answer));
      const truth = fmtCount(period, 'krok', 'kroki', 'kroków');
      if (a === period) return { truthText: truth, verdict: 'trafione', comment: `Tak. Stanów jest ${fmtInt(STATES)}, a ten przepis przechodzi przez wszystkie — dlatego każdy punkt wypadł równo ${fmtCount(HIST_BOTS / POINTS, 'raz', 'razy', 'razy')} na ${fmtInt(HIST_BOTS)} botów.` };
      if (a === POINTS) return { truthText: truth, verdict: 'daleko', comment: `${fmtInt(POINTS)} to liczba punktów, a nie stanów. Punkt powtarza się szybko, ale stan ma ${fmtInt(STATES)} możliwych wartości i wraca dopiero po przejściu przez wszystkie.` };
      if (Math.abs(a - period) <= Z2.near) return { truthText: truth, verdict: 'blisko', comment: `Blisko. Stanów jest dokładnie ${fmtInt(STATES)}, więc dłużej niż ${fmtInt(STATES)} kroków bez powtórki się nie da — a ten przepis wykorzystuje każdy stan.` };
      if (a > STATES) return { truthText: truth, verdict: 'daleko', comment: `Za dużo: stanów jest tylko ${fmtInt(STATES)}, więc po ${fmtInt(STATES)} krokach któryś musiał już wrócić. Ten przepis wraca do ${fmtInt(SEED)} dokładnie po przejściu przez wszystkie.` };
      return { truthText: truth, verdict: 'daleko', comment: `Gdyby stan wracał wcześniej, przepis omijałby część stanów i punkty w ${fmtInt(HIST_BOTS)} botach nie wypadłyby równo. Ten przepis odwiedza wszystkie ${fmtInt(STATES)} stanów.` };
    },
    samples: { correct: PERIOD, wrong: POINTS },
  },
  {
    kind: 'wybor',
    id: '4.1-z3',
    title: 'Co wiemy o generatorze',
    prompt: `Generator z lekcji: stan 0–${fmtInt(STATES - 1)}, przepis \`dwie ostatnie cyfry (${fmtInt(MULT)} × stan + ${fmtInt(INC)})\`, punkt = cyfra dziesiątek.\n\n**Które zdania są prawdziwe?** Zaznacz wszystkie.`,
    multiple: true,
    options: [
      { id: 'a', text: 'Znając bieżący stan, znasz wszystkie przyszłe liczby.', correct: true, why: 'Tak: każdy następny stan to przepis zastosowany do poprzedniego, a liczby na wyjściu wynikają ze stanów.' },
      { id: 'b', text: 'To samo ziarno daje ten sam ciąg.', correct: true, why: 'Tak: ziarno to pierwszy stan, a resztę wyznacza przepis. Dlatego dwa nocne przebiegi dały to samo.' },
      {
        id: 'c',
        text: 'Generator pamięta, które punkty już padły, i wyrównuje ich liczby.',
        correct: false,
        why: `Kusi, bo w ${fmtInt(HIST_BOTS)} botach słupki wyszły idealnie równe. Ale generator pamięta tylko jedną liczbę — bieżący stan. Równość bierze się z pełnego obiegu: przepis przechodzi przez wszystkie ${fmtInt(STATES)} stanów, a na każdą cyfrę dziesiątek przypada ich ${fmtInt(PER_POINT)}.`,
      },
      { id: 'd', text: 'Każdy taki generator — o skończonej liczbie stanów — kiedyś się powtarza.', correct: true, why: 'Tak: gdy skończą się nowe stany, któryś musi wrócić, a od niego przepis powtarza wszystko.' },
      {
        id: 'e',
        text: `Ziarna ${fmtInt(SEED)} i ${fmtInt(SEED_NEXT)} dają niezwiązane ciągi.`,
        correct: false,
        why: `Kusi, bo ciągi wyglądają zupełnie inaczej (${NEIGHBOR[0].map(stateText).join(', ')}… i ${NEIGHBOR[1].map(stateText).join(', ')}…). Ale różnica ich stanów powtarza wzór ${fmtList(DIFFS.map(fmtInt))} — znając jeden ciąg, znasz drugi.`,
      },
    ],
    hints: [
      'Przy każdym zdaniu zapytaj: co generator pamięta między krokami i czego nie może pamiętać?',
      `Generator pamięta jedną liczbę od 0 do ${fmtInt(STATES - 1)}. Zdanie o wyrównywaniu wymagałoby pamięci o wszystkich punktach. O dwóch sąsiednich ziarnach mówi druga pułapka lekcji.`,
      `Prawdziwe: pierwsze (przyszłość wynika ze stanu), drugie (ziarno to pierwszy stan) i czwarte (skończenie wiele stanów). Fałszywe: trzecie (równe słupki to pełny obieg, nie pamięć) i piąte (różnica stanów obu ciągów idzie ${fmtList(DIFFS.map(fmtInt))} i się powtarza).`,
    ],
    explanation: 'Generator to stan i przepis — nic więcej. Wszystko, co robi, wynika z jednej pamiętanej liczby: przewidywalność, powtarzalność z ziarna, nieunikniona powtórka i zależność ciągów z sąsiednich ziaren.',
    samples: { correct: ['a', 'b', 'd'], wrong: ['a', 'b', 'c'] },
  },
  {
    kind: 'znajdz-blad',
    id: '4.1-z4',
    title: 'Raport po nocnych testach',
    prompt: 'Zespół napisał raport po nocnych testach symulatora obciążenia. **Zaznacz każdy fragment, w którym rozumowanie się psuje.**',
    context: `Symulator wypuszcza boty testowe; każdy dostaje punkt odrodzenia z generatora pseudolosowego. Dwa przebiegi uruchomiono z tą samą konfiguracją, w tym z tym samym ziarnem ${fmtInt(SEED)}.`,
    segments: [
      { id: 's1', text: 'Przebiegi 1 i 2 dały identyczne rozmieszczenie botów, więc generator jest zepsuty.', isError: true, why: 'Ta sama konfiguracja to to samo ziarno, a to samo ziarno daje ten sam ciąg. Identyczny wynik jest oczekiwany — generator działa poprawnie.' },
      {
        id: 's2',
        text: 'Naprawiliśmy to: każdy bot bierze ziarno równe swojemu numerowi (1, 2, 3…).',
        isError: true,
        why: 'Dwa błędy naraz. Numery botów są takie same w każdym przebiegu, więc kolejne przebiegi nadal będą identyczne. A sąsiednie ziarna dają powiązane ciągi: różnica stanów sąsiednich botów powtarza stały wzór.',
      },
      { id: 's3', text: 'Ziarno przebiegu zapisujemy w logu.', isError: false, why: 'Dobrze: z ziarna w logu da się odtworzyć przebieg, w którym coś poszło nie tak.' },
    ],
    correctReasoning: 'Identyczne przebiegi to skutek tego samego ziarna, nie awaria. Poprawnie: każdy przebieg dostaje nowe ziarno, zapisane w logu przebiegu; osobne ciągi dla botów wyprowadza się z tego jednego ziarna przez mieszanie (lekcje 4.11 i 4.20), a nie przez kolejne numery.',
    hints: [
      'Przy każdym fragmencie zapytaj: czy wniosek wynika z tego, jak działa ziarno?',
      'Pierwszy fragment myli oczekiwany skutek z awarią. Przy drugim sprawdź dwie rzeczy: czy kolejne przebiegi będą się różnić i czy ziarna 1, 2, 3 dają niezależne ciągi.',
      'Błędne są fragmenty pierwszy i drugi. Pierwszy: to samo ziarno musi dać to samo. Drugi: numery botów nie zmieniają się między przebiegami (więc przebiegi dalej są identyczne), a sąsiednie ziarna dają powiązane ciągi. Trzeci jest poprawny: ziarno w logu pozwala odtworzyć przebieg.',
    ],
    explanation: 'Powtarzalność z ziarna to narzędzie, a nie usterka. Różne przebiegi wymagają różnych ziaren, a ziarna trzeba zapisywać — wtedy każdy przebieg da się odtworzyć.',
    samples: { correct: ['s1', 's2'], wrong: ['s1'] },
  },
  {
    kind: 'kolejnosc',
    id: '4.1-z5',
    title: 'Jedno losowanie punktu',
    prompt: '**Ułóż kroki jednego losowania punktu odrodzenia w kolejności, w jakiej wykonuje je generator.**',
    items: [
      { id: 'stan', text: 'Weź bieżący stan.', why: 'Generator pracuje na jednej pamiętanej liczbie — od niej zaczyna się każde losowanie.' },
      { id: 'rachunek', text: `Policz ${fmtInt(MULT)} × stan + ${fmtInt(INC)}.`, why: 'To rachunek przepisu przejścia; wynik może mieć więcej niż dwie cyfry.' },
      { id: 'obciecie', text: 'Zostaw dwie ostatnie cyfry.', why: `Stan musi zostać liczbą od 0 do ${fmtInt(STATES - 1)}, więc odcinamy resztę.` },
      { id: 'zapis', text: 'Zapisz to jako nowy stan.', why: 'Następne losowanie zacznie od tej liczby — bez zapisu generator stałby w miejscu.' },
      { id: 'dziesiatki', text: 'Odczytaj cyfrę dziesiątek zapisanego stanu.', why: 'To wyjście generatora: z nowego stanu robimy liczbę, której potrzebuje symulator.' },
      { id: 'punkt', text: 'Przypisz punkt botowi.', why: `Cyfra dziesiątek to numer punktu od 0 do ${fmtInt(POINTS - 1)}.` },
    ],
    hints: [
      'Zacznij od tego, co generator pamięta. Wyjście liczy się na końcu.',
      'Najpierw przepis (rachunek, obcięcie, zapis), potem wyjście (odczyt i przypisanie).',
      'Kolejność: weź bieżący stan → policz rachunek przepisu → zostaw dwie ostatnie cyfry → zapisz jako nowy stan → odczytaj cyfrę dziesiątek → przypisz punkt botowi.',
    ],
    explanation: `Jedno losowanie to krok przepisu (stan → nowy stan) i odczyt wyjścia (nowy stan → punkt). Na przykład ze stanu ${fmtInt(SEED)}: ${fmtInt(MULT)} × ${fmtInt(SEED)} + ${fmtInt(INC)} = ${fmtInt(rawOf(SEED))}, zostaje ${stateText(run(SEED, 1)[0])}, punkt ${fmtInt(pointOf(run(SEED, 1)[0]))}.`,
    samples: { correct: ['stan', 'rachunek', 'obciecie', 'zapis', 'dziesiatki', 'punkt'], wrong: ['stan', 'dziesiatki', 'rachunek', 'obciecie', 'zapis', 'punkt'] },
  },
];
