/**
 * Lekcja 7.14 — zadania: dwanaście scenariuszy (dobierz kartę), kolejność pytań drzewa, błąd w notatce, co dają pary.
 * Tytuły kart z rejestru (cardLabel), ścieżki z SCENARIOS — jedno źródło z regułą liścia w model.ts.
 */
import { fmtInt } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, MethodTask, OrderTask, Task } from '../../engine/types';
import { LEVEL_IDS, SCENARIOS, Z4_ZONES, cardLabel, optionLabel, relevant } from './model';

const pathText = (i: number): string => {
  const sc = SCENARIOS[i];
  const parts = LEVEL_IDS.filter((l) => relevant(l, sc.path)).map((l) => optionLabel(l, sc.path[l]));
  return `(${sc.id}) ${parts.join(' → ')} → ${sc.card}`;
};

/** Scenariusz (a) to przykład z kroku 7, gdzie 8.B1 jest „równie dobry”: zadanie mówi wprost, czemu tu 8.B3. */
export const Z1_A_EXTRA = 'Permutacja całych sesji (8.B1) też byłaby poprawna, ale tu wystarcza dzwon średnich. 8.B1 zostaw dla scenariusza (l), w którym po agregacji zostaje kilkanaście sesji z długim ogonem.';

export const z1: MethodTask = {
  kind: 'dobierz-metode', id: '7.14-z1', title: 'Dwanaście scenariuszy',
  prompt: 'Do każdego scenariusza dobierz kartę testu z części 8. Każdej karty użyj dokładnie raz: gdy pasują dwie, wybierz tę, bez której scenariusz się nie obejdzie. Dla każdego przejdź drzewo pięciu pytań.',
  options: SCENARIOS.map((s) => ({ id: s.card, label: cardLabel(s.card) })),
  scenarios: SCENARIOS.map((s) => ({ id: s.id, text: `(${s.id}) ${s.text(s.base)}`, correct: s.card, why: s.id === 'a' ? `${s.why} ${Z1_A_EXTRA}` : s.why })),
  hints: [
    'Dla każdego scenariusza odpowiedz po kolei: jaki typ danych, co chcemy wiedzieć, ile grup i czy pary, jaka miara i kształt, co jest jednostką.',
    'Najczęstsze pułapki: (c) to pary, (j) to małe liczby, a w (l) po agregacji próbek do sesji zostaje kilkanaście sesji z długim ogonem.',
    `Pełne ścieżki:\n\n${SCENARIOS.map((_, i) => pathText(i)).join('\n\n')}`,
  ],
  explanation: 'Każdy scenariusz rozstrzyga inne pytanie drzewa: typ danych odróżnia (b), (d), (h), (k) od liczb, cel odróżnia (i), grupy i pary odróżniają (c) i (g), miara odróżnia (a), (e), (f), a jednostka i wielkość próby — (l).',
  samples: {
    correct: Object.fromEntries(SCENARIOS.map((s) => [s.id, s.card])),
    wrong: Object.fromEntries(SCENARIOS.map((s, i) => [s.id, SCENARIOS[(i + 1) % SCENARIOS.length].card])),
  },
};

export const z2: OrderTask = {
  kind: 'kolejnosc', id: '7.14-z2', title: 'Kolejność pytań drzewa',
  prompt: 'Ułóż pytania drzewa wyboru testu w kolejności, w jakiej je zadajesz.',
  items: [
    { id: 'typ', text: 'Jaki typ danych?', why: 'Od typu zależy, jakie miary w ogóle mają sens: kategorii nie uśrednisz, tak–nie streszcza odsetek.' },
    { id: 'cel', text: 'Co chcemy wiedzieć?', why: 'Ten sam typ danych prowadzi do porównania, trendu albo zgodności z rozkładem; pytanie o grupy ma sens tylko przy porównaniu.' },
    { id: 'grupy', text: 'Ile grup i czy pary?', why: 'Liczba grup i pary wybierają rodzinę testów; dopiero w niej wybiera się miarę.' },
    { id: 'miara', text: 'Jaka miara i kształt?', why: 'Miara wynika z pytania; kształt decyduje tylko, czy przy niej wystarczy dzwon.' },
    { id: 'jednostka', text: 'Co jest niezależną jednostką?', why: 'Na końcu sprawdzamy, na czym liczyć wybrany test: sesje, gracze, a nie próbki czy minuty jednego szeregu.' },
  ],
  hints: [
    'Każde pytanie ma sens dopiero po poprzednim: zapytaj, co trzeba wiedzieć, żeby w ogóle móc je zadać.',
    'Typ danych jest pierwszy, bo od niego zależy, jakie miary istnieją. Kształt nie jest pierwszy: zależy od miary.',
    'Typ danych → co chcemy wiedzieć → ile grup i czy pary → miara i kształt → jednostka.',
  ],
  explanation: 'Typ danych → cel → grupy i pary → miara i kształt → jednostka. Typowa pomyłka to kształt na pierwszym miejscu: histogram nic nie mówi, póki nie wiadomo, o jaką miarę pytamy.',
  samples: { correct: ['typ', 'cel', 'grupy', 'miara', 'jednostka'], wrong: ['miara', 'typ', 'cel', 'grupy', 'jednostka'] },
};

export const Z3_N = 400;
export const z3: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.14-z3', title: 'Notatka z wyboru testu',
  prompt: 'Analityk zapisał, jak wybrał test do porównania przed/po. Wskaż błędne fragmenty.',
  context: `Pytanie: czy po wdrożeniu zmienił się średni czas klatki w Arenie? Po ${fmtInt(Z3_N)} sesji w każdym okresie.`,
  segments: [
    { id: 's1', text: `Dane: średni czas klatki sesji, ${fmtInt(Z3_N)} przed, ${fmtInt(Z3_N)} po.`, isError: false, why: 'Dobrze: liczba ciągła, jednostką jest sesja.' },
    { id: 's2', text: 'Shapiro–Wilk: p < 0,001, więc rozkład nienormalny i używamy Manna–Whitneya, żeby sprawdzić, czy średnia się zmieniła.', isError: true, why: 'Dwa błędy naraz: test wybrany po teście normalności, a Mann–Whitney nie testuje średniej, tylko czy wartości z jednej grupy są zwykle większe.' },
    { id: 's3', text: 'Każda sesja to inny gracz, więc sesje są niezależne.', isError: false, why: 'Dobrze: sprawdzona jednostka, nie ma wielu sesji tego samego gracza.' },
    { id: 's4', text: `Przy ${fmtInt(Z3_N)} sesjach w grupie dzwon średnich działa mimo skośności.`, isError: false, why: 'Dobrze: przy setkach sesji rozkład średniej jest bliski dzwonowi (lekcje 6.3 i 7.11).' },
  ],
  correctReasoning: `Liczba ciągła, dwie niezależne grupy po ${fmtInt(Z3_N)} sesji, pytanie o średnią: dzwon średnich działa mimo skośności, więc ${cardLabel('8.B3')}. Test normalności nie wybiera testu, a Mann–Whitney odpowiada na inne pytanie.`,
  hints: [
    'Sprawdź każdy fragment: czy wybór wynika z pytania, czy z wyniku innego testu?',
    'Jeden fragment wybiera test po teście normalności i każe mu odpowiadać na pytanie o średnią.',
    'Błędny jest fragment o Shapiro–Wilku: wybór po teście normalności, a Mann–Whitney pyta o kolejność, nie o średnią.',
  ],
  explanation: 'Błąd jest w drugim fragmencie. Przy setkach sesji test normalności odrzuca prawie zawsze, a zamiana testu zmienia pytanie ze średniej na „zwykle większe”.',
  samples: { correct: ['s2'], wrong: ['s4'] },
};

export const z4: ChoiceTask = {
  kind: 'wybor', id: '7.14-z4', title: 'Co dają pary',
  prompt: `Te same ${fmtInt(Z4_ZONES)} stref testowych zmierzono przed i po wdrożeniu. Co zyskujemy, traktując dane jako pary?`,
  options: [
    { id: 'a', text: 'Usuwamy różnice między strefami z szumu, więc test ma większą moc.', correct: true, why: 'Dobrze: liczymy zmianę w każdej strefie, więc stałe różnice między strefami znikają z porównania.' },
    { id: 'b', text: 'Mamy dwa razy więcej obserwacji.', correct: false, why: `Kusi, bo pomiarów jest dwa razy więcej niż stref. Ale par jest ${fmtInt(Z4_ZONES)}, nie ${fmtInt(2 * Z4_ZONES)}: test liczy jedną różnicę na strefę.` },
    { id: 'c', text: 'Test par nie ma żadnych założeń.', correct: false, why: 'Kusi, bo różnice wyglądają prościej niż dwie grupy. Ale nadal zakładamy niezależność między strefami, a przy małej liczbie par — kształt różnic.' },
    { id: 'd', text: 'Wynik staje się przyczynowy.', correct: false, why: 'Kusi, bo każda strefa jest „swoją kontrolą”. Ale porównanie przed/po nadal ma zagrożenia: trend, dzień tygodnia, skład (lekcja 11.4).' },
  ],
  hints: [
    'Pomyśl, co znika z porównania, gdy odejmujesz wartość przed od wartości po w tej samej strefie.',
    'Strefy różnią się między sobą niezależnie od wdrożenia. W grupach niezależnych te różnice są szumem.',
    'Różnica w każdej strefie usuwa jej stały poziom, więc zostaje mniej szumu i rośnie moc. Liczba par i założenia o niezależności się nie zmieniają.',
  ],
  explanation: 'Pary usuwają różnice między jednostkami: zostaje sama zmiana, mniej szumu, większa moc (8.C0). Nie podwajają liczby obserwacji, nie znoszą założeń i nie czynią wyniku przyczynowym.',
  samples: { correct: ['a'], wrong: ['b'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
