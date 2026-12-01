/**
 * Lekcja 7.14 — Drzewo wyboru testu. Lekcja nie liczy testów: prowadzi przez pięć decyzji
 * (typ danych → co chcemy wiedzieć → grupy i pary → miara i kształt → jednostka) do karty części 8.
 * Stan = faza + rysunki danych wylosowane raz w setup (zależne od ziarna, bez liczb w tekstach).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, BROKEN_UNIT_ALARMS, CARD_COUNT, LESSON_PATH, PAIR_SECTORS, Q, Q_SESSIONS, SECOND, SECOND_PATH, SMALL_EXPECTED,
  cardLabel, cardQuestion, drawDrawing, expectedCrashes, type Drawing,
} from './model';
import { sandbox } from './sandbox';
import { stepScene, treeOverlay, type DrawKind } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  draw: Drawing;
}
export const STEP_ORDER = ['mapa', 'typ', 'cel', 'grupy', 'miara', 'jednostka', 'lisc', 'drugi', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;

const setup = (env: Env): State => ({ phase: 0, draw: drawDrawing(env) });

const ms = (v: number): string => `${fmtNum(v, 1)} ms`;
const exampleTable: OverlaySpec = {
  kind: 'table', id: 'przyklad', title: 'Przykład z pytania lekcji', placement: 'full', columns: ['', 'co wiemy'],
  rows: [
    { header: 'dane', cells: [{ text: 'średni czas klatki w Arenie' }] },
    { header: 'grupy', cells: [{ text: `${fmtInt(Q.before)} sesji przed, ${fmtInt(Q.after)} po` }] },
    { header: 'rozrzut', cells: [{ text: `${ms(Q.sdBefore)} przed, ${ms(Q.sdAfter)} po` }] },
    { header: 'w tabeli', cells: [{ text: `${fmtInt(Q.samples)} próbek czasu klatki` }] },
    { header: 'propozycje', cells: [{ text: 't Studenta na sesjach, Mann–Whitney, permutacja próbek' }] },
  ],
};
const answerTable: OverlaySpec = {
  kind: 'table', id: 'odpowiedz', title: 'Trzy propozycje kolegów', placement: 'full', columns: ['', 'werdykt'],
  rows: [
    { header: cardLabel('8.B4'), cells: [{ text: 'nie: zakłada równe rozrzuty' }] },
    { header: cardLabel('8.B5'), cells: [{ text: 'nie: odpowiada na inne pytanie' }] },
    { header: 'permutacja próbek', cells: [{ text: 'nie: zła jednostka' }] },
    { header: `${cardLabel('8.B3')} / 8.B1 po sesjach`, cells: [{ text: 'tak, po agregacji do sesji', strong: true }] },
  ],
};

const PLAN: Record<number, { kind: DrawKind; caption: string }> = {
  2: { kind: 'typ', caption: 'Trzy kolumny tabeli sesji to trzy typy danych.' },
  3: { kind: 'grupy', caption: 'Przykładowe sesje: każda kropka to średni czas klatki jednej sesji, przed (niebieskie) i po (pomarańczowe).' },
  4: { kind: 'pary', caption: 'Każda nitka łączy ten sam sektor przed i po wdrożeniu.' },
  5: { kind: 'ogon', caption: 'Długości sesji: większość krótka, nieliczne bardzo długie. Ostatni słupek zbiera też dłuższe sesje.' },
  6: { kind: 'probki', caption: 'Kolumna kropek to próbki jednej sesji, kreska to średnia sesji. Próbki jednej sesji trzymają się razem.' },
  7: { kind: 'grupy', caption: 'Po agregacji: jedna kropka na sesję. Na takich wartościach liczy się test.' },
  8: { kind: 'awarie', caption: 'Sesje testerów: pomarańczowe miały awarię.' },
};

function view(s: State): SceneSpec {
  if (s.phase <= 1) {
    const ov = [treeOverlay(LESSON_PATH, { placement: 'full', lit: 0, overview: true }), ...(s.phase === 1 ? [exampleTable] : [])];
    return stepScene('pusty', s.draw, ov, 'Pięć pytań, na końcu karta testu z części 8.');
  }
  if (s.phase >= 9) {
    return stepScene('pusty', s.draw, [treeOverlay(LESSON_PATH, { placement: 'full', lit: 5, leaf: true, title: 'Pytanie lekcji' }), answerTable], 'Ścieżka pytania lekcji i werdykty dla trzech propozycji.');
  }
  const plan = PLAN[s.phase];
  const second = s.phase === 8;
  const tree = treeOverlay(second ? SECOND_PATH : LESSON_PATH, {
    placement: 'corner-left', lit: second ? 5 : s.phase - 1, leaf: s.phase >= 7, accent: s.phase === 3 ? 'grupy' : undefined,
    title: second ? 'Drugi przejazd' : 'Pytanie lekcji',
  });
  return stepScene(plan.kind, s.draw, [tree], plan.caption);
}

function secondFrame(prev: State, next: State, t: number): SceneSpec {
  const lit = Math.min(5, Math.floor(t * 6));
  const tree = treeOverlay(SECOND_PATH, { placement: 'corner-left', lit, leaf: t >= 0.9, title: 'Drugi przejazd' });
  return t < 0.25 ? stepScene(PLAN[7].kind, prev.draw, [tree], PLAN[8].caption) : stepScene(PLAN[8].kind, next.draw, [tree], PLAN[8].caption);
}

export function samplesFormula(): LiveFormula {
  const v = Q.samples / Q_SESSIONS;
  return {
    result: { label: 'próbek na sesję', value: v, text: fmtFixed(v, 1) },
    expr: [{ label: 'próbki w tabeli', value: Q.samples, text: fmtInt(Q.samples) }, '/', { label: 'sesje', value: Q_SESSIONS, text: fmtInt(Q_SESSIONS) }],
    note: 'Setki próbek z jednej sesji to wciąż jedna sesja.',
  };
}
export function spreadFormula(): LiveFormula {
  const v = Q.sdAfter / Q.sdBefore;
  return {
    result: { label: 'stosunek odchyleń', value: v, text: fmtFixed(v, 2) },
    expr: [{ label: 'odchylenie po [ms]', value: Q.sdAfter, text: fmtNum(Q.sdAfter, 1) }, '/', { label: 'odchylenie przed [ms]', value: Q.sdBefore, text: fmtNum(Q.sdBefore, 1) }],
  };
}
const ALL_SECOND = 2 * SECOND.perGroup, CRASHES = SECOND.crashesBefore + SECOND.crashesAfter;
const EXPECTED = expectedCrashes(CRASHES, SECOND.perGroup, ALL_SECOND);
export function expectedFormula(): LiveFormula {
  return {
    result: { label: 'oczekiwane awarie w grupie', value: EXPECTED, text: fmtNum(EXPECTED, 1) },
    expr: [
      { label: 'wszystkie awarie', value: CRASHES, text: fmtInt(CRASHES) }, '×', { label: 'sesje w grupie', value: SECOND.perGroup, text: fmtInt(SECOND.perGroup) },
      '/', { label: 'wszystkie sesje', value: ALL_SECOND, text: fmtInt(ALL_SECOND) },
    ],
    note: `Gdyby wdrożenie nic nie zmieniło, tyle awarii przypadłoby na grupę. Mniej niż ${fmtInt(SMALL_EXPECTED)} to małe liczby.`,
  };
}

export const PREDICT_PAIRS = '7.14-p-pary';
const predictPairs: PredictTask = {
  kind: 'predykcja', id: PREDICT_PAIRS, title: 'Grupy czy pary',
  prompt: `Te same ${fmtInt(PAIR_SECTORS)} sektorów Stacji zmierzono przed i po wdrożeniu. **Grupy niezależne czy pary?**`,
  input: { type: 'choice', options: [{ id: 'niezalezne', text: 'dwie niezależne grupy (dwa okresy)' }, { id: 'pary', text: 'pary (każdy sektor przed i po)' }] },
  hints: [
    'Zapytaj, czy wartość przed i wartość po da się połączyć w parę należącą do jednej jednostki.',
    'Każdy sektor ma swoją wartość przed i swoją po; sektory różnią się między sobą niezależnie od wdrożenia.',
    'Ta sama jednostka zmierzona dwa razy to para: liczy się zmiana w obrębie sektora, a różnice między sektorami znikają z porównania.',
  ],
  explanation: 'Pary: każdy sektor ma wartość przed i po. Test na różnicach w parach usuwa różnice między sektorami (8.C0).',
  reveal: (answer) => {
    const ok = answer === 'pary';
    return {
      truthText: 'pary',
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? 'Tak: dwa okresy, ale te same sektory. Różnica liczona w każdym sektorze osobno nie niesie różnic między sektorami.'
        : '„Dwa okresy = dwie grupy” myli czas z jednostką. Te same sektory przed i po tworzą pary, a test grup zostawiłby różnice między sektorami w szumie.',
    };
  },
  samples: { correct: 'pary', wrong: 'niezalezne' },
};

const W = cardLabel('8.B3'), PERM = cardLabel('8.B1');
const steps: Array<Step<State>> = [
  {
    id: 'mapa', title: 'Testy to odpowiedzi na pytania',
    what: 'Na scenie drzewo pięciu pytań: jaki typ danych, co chcemy wiedzieć, ile grup i czy pary, jaka miara i kształt, co jest niezależną jednostką. Każde pytanie odcina gałęzie, a na końcu zostaje jedna karta testu z części 8. Pod drzewem przykład z pytania lekcji.',
    why: `Zamiast pamiętać ${fmtCount(CARD_COUNT, 'kartę', 'karty', 'kart')} części 8, wystarczy pięć pytań. Kolejność nie jest przypadkowa: każde pytanie ma sens dopiero po poprzednim, więc w kroku ${stepNo('typ')} zaczynamy od typu danych.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'typ', title: 'Typ danych',
    what: 'Pierwsze pytanie: co jest w kolumnie? Czas klatki sesji to [[zmienna ciągła|liczba ciągła]], awaria to [[zmienna tak/nie|tak–nie]], a błędy na godzinę to [[zliczenie]] w czasie obserwacji (lekcja 0.2). W pytaniu lekcji porównujemy średni czas klatki, więc idziemy gałęzią „liczba ciągła”.',
    why: 'Typ danych odcina większość katalogu: kategorii się nie uśrednia, a dla tak–nie przy małych liczbach nie liczy się testu z dzwonu. Dalsze pytania wybierają już tylko wśród testów dla liczb.',
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'cel', title: 'Co chcemy wiedzieć',
    what: 'Drugie pytanie: co chcemy wiedzieć? Mamy dwa okresy, przed i po wdrożeniu, i pytamy, czy średni czas klatki się zmienił. Wybieramy gałąź „porównać grupy”.',
    why: `Ten sam czas klatki prowadzi do innych kart przy innym pytaniu: trend w szeregu to ${cardLabel('8.G4')}, zgodność z rozkładem to ${cardLabel('8.E2')}. Dopiero gdy wiemy, że porównujemy grupy, ma sens pytanie, ile ich jest.`,
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'grupy', title: 'Ile grup i czy pary', predict: predictPairs,
    what: `Trzecie pytanie: ile grup i czy tworzą pary. Para to dwa pomiary tej samej jednostki: na scenie ${fmtInt(PAIR_SECTORS)} sektorów, a nitka łączy wartość przed i po tego samego sektora. W pytaniu lekcji sesje przed i po to inne sesje, więc mamy dwie niezależne grupy.`,
    why: 'Pary to najczęściej przegapiona szansa na większą moc: test na różnicach w parach usuwa różnice między sektorami, które w grupach niezależnych zostają w szumie (8.C0).',
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'miara', title: 'Miara i kształt',
    what: `Czwarte pytanie: jaką miarę porównujemy i co wiemy o kształcie. Pytanie lekcji brzmi „czy średnia się zmieniła”, a grupy mają ${fmtInt(Q.before)} i ${fmtInt(Q.after)} sesji. Pojedyncze sesje mają często [[długi ogon]], jak długości sesji na scenie, ale średnia z setek sesji ma rozkład bliski dzwonowi ([[centralne twierdzenie graniczne]], lekcje 6.3 i 7.11). Wybieramy więc [[test parametryczny]] (parametric test): liczy z założonego kształtu, tu z dzwonu średnich.

Gdyby pytanie brzmiało „czy sesje po są zwykle szybsze”, właściwy byłby [[test nieparametryczny]] (nonparametric test): ${cardLabel('8.B5')} pracuje na [[ranga|rangach]] (lekcja 1.11) i pyta o kolejność wartości, nie o średnią. Pytanie „czy zmienił się p95” prowadzi do ${cardLabel('8.B9')}.`,
    why: 'Miara wynika z pytania, nie z histogramu. Kształt decyduje tylko, czy przy tej mierze wystarczy dzwon, czy potrzebny jest test bez założeń o kształcie, na przykład permutacyjny z lekcji 7.1.',
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'jednostka', title: 'Jednostka',
    what: `Piąte pytanie: co jest niezależną jednostką? W tabeli jest ${fmtInt(Q.samples)} próbek, ale pochodzą z ${fmtInt(Q_SESSIONS)} sesji: ${fmtInt(Q.samples)} / ${fmtInt(Q_SESSIONS)} = ${fmtFixed(Q.samples / Q_SESSIONS, 1)} próbki na sesję. Próbki jednej sesji są do siebie podobne, więc [[jednostka analizy]] to sesja: agregujemy (\`AVG\` po \`sesja_id\`). Zostają grupy ${fmtInt(Q.before)} i ${fmtInt(Q.after)} sesji o odchyleniach ${ms(Q.sdBefore)} i ${ms(Q.sdAfter)}. Różne rozrzuty i nierówne grupy: test z osobnymi błędami standardowymi (lekcja 7.11).`,
    why: `To pytanie jest najgroźniejsze, bo jednostki nie widać w nazwie testu: złamana niezależność daje od ${fmtPct(BROKEN_UNIT_ALARMS[0])} do ${fmtPct(BROKEN_UNIT_ALARMS[1])} fałszywych alarmów zamiast ${fmtPct(ALPHA)} (lekcja 7.11). Dopiero po nim drzewo może wskazać kartę.`,
    formulas: () => [samplesFormula(), spreadFormula()],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'lisc', title: 'Liść: karta testu',
    what: `Ścieżka kończy się na karcie ${W}: „${cardQuestion('8.B3')}”. Równie dobry jest ${PERM} po sesjach, z osobnymi błędami standardowymi w mierze (lekcja 7.11). Przy liściu stoi uwaga: to porównanie przed/po, a test nie wyklucza trendu, dnia tygodnia ani zmiany składu sprzętu (lekcje 7.1 i 11.4).`,
    why: 'Drzewo wybiera narzędzie, które odróżnia efekt od losowości. Nie gwarantuje wniosku przyczynowego: to osobne pytanie o projekt badania.',
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'drugi', title: 'Drugi przejazd',
    what: `Szybko, inne dane: odsetek awarii, ${fmtInt(SECOND.perGroup)} sesji testerów przed (${fmtCount(SECOND.crashesBefore, 'awaria', 'awarie', 'awarii')}) i ${fmtInt(SECOND.perGroup)} po (${fmtCount(SECOND.crashesAfter, 'awaria', 'awarie', 'awarii')}). Tak–nie → porównać grupy → dwie niezależne → małe liczby → sesja → ${cardLabel('8.B12')}. Małe liczby, bo gdyby wdrożenie nic nie zmieniło, na grupę przypadłoby ${fmtInt(CRASHES)} × ${fmtInt(SECOND.perGroup)} / ${fmtInt(ALL_SECOND)} = ${fmtNum(EXPECTED, 1)} awarii, mniej niż ${fmtInt(SMALL_EXPECTED)}.`,
    why: 'To samo drzewo, inna gałąź. Te same pięć pytań w tej samej kolejności doprowadziło do innej karty, więc kolejność pytań działa dla dowolnych danych.',
    formulas: () => [expectedFormula()],
    apply: (s) => ({ ...s, phase: 8 }),
    animate: { duration: 2.5, lead: 'Ścieżka zapala się węzeł po węźle.', frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : secondFrame(prev, next, t)) },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Odpowiedź na pytanie lekcji: zagreguj próbki do sesji i użyj ${W} albo permutacji całych sesji (${PERM}). Nie ${cardLabel('8.B4')}: zakłada równe rozrzuty, a tu ${ms(Q.sdAfter)} wobec ${ms(Q.sdBefore)}. Nie ${cardLabel('8.B5')}: odpowiada na inne pytanie, czy sesje po są zwykle szybsze. Nie permutacja ${fmtInt(Q.samples)} próbek: zła jednostka.`,
    why: 'Drzewo jest narzędziem przekrojowym: wraca w każdej lekcji, w której trzeba wybrać test. W piaskownicy przejdziesz je dla własnych danych.',
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

const lesson: Lesson<State> = {
  id: '7.14', title: 'Który test do moich danych?', part: 7, level: 'rdzeń', requires: ['7.11'], defaultSeed: 7,
  question: `Porównujesz średni czas klatki w Arenie: ${fmtInt(Q.before)} sesji przed wdrożeniem, ${fmtInt(Q.after)} po; po wdrożeniu rozrzut wyraźnie większy (${ms(Q.sdAfter)} wobec ${ms(Q.sdBefore)}). W tabeli masz też ${fmtInt(Q.samples)} próbek czasu klatki z tych sesji. Trzech kolegów proponuje trzy testy: t Studenta na sesjach, Manna–Whitneya i permutacyjny na próbkach. **Który wybrać** i jak dojść do odpowiedzi samemu, dla dowolnych danych telemetrii?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
