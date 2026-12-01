/**
 * Zadania 14.3: wybór (które raporty kroją szum), liczbowe (indeks Randa ręcznie), predykcja (zestaw A, k = 5),
 * znajdź błąd (segment po wyniku i przyczynowość).
 */
import { makeEnv } from '../../engine/env';
import { fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  DEFAULT_SEED_143, FOUR_FULL, FOUR_SAMPLE, k5Verdict, pairCount, pairStatuses, positionMatch, randOf, setWithK, K5_MISTAKE,
} from './model';
import { ari2, partitionScene, stabilityScene } from './scene';

// ───────────────────────────── 1. wybór ─────────────────────────────

const z1: ChoiceTask = {
  kind: 'wybor', id: '14.3-z1', title: 'Które segmentacje kroją szum', multiple: true,
  prompt: 'Trzy raporty o segmentach graczy:\n\n(a) „5 segmentów z 4 cech; średni indeks z bootstrapu 0,92, najmniejszy 0,85; sylwetka 0,58.”\n\n(b) „3 segmenty z jednej cechy, czasu gry; histogram tej cechy ma jeden garb; średni indeks 0,61, od 0,30 do 0,88.”\n\n(c) „Segment wieloryby to 1% graczy o najwyższych wydatkach w kwartale; wydają 40% przychodu kwartału. To trwały typ graczy: w następnym kwartale ten segment znów przyniesie 40% przychodu.”\n\n**Które raporty opisują segmentację, która kroi szum albo jest pusta?** Zaznacz wszystkie takie.',
  options: [
    { id: 'a', text: 'Raport (a): pięć segmentów z czterech cech', correct: false, why: 'Kusi, bo pięć segmentów to dużo szczegółu, a pięć skupisk w jednym zbiorze łatwo wziąć za przesadę. Ale średni indeks 0,92 i najmniejszy 0,85 mówią, że podział wraca przy każdym przelosowaniu graczy, a sylwetka jest wyraźnie dodatnia. To nie jest cięcie szumu.' },
    { id: 'b', text: 'Raport (b): trzy segmenty z jednej cechy', correct: true, why: 'Jeden garb i granice, które pływają (indeks od 0,30 do 0,88, średnio 0,61), to jedna chmura pocięta na kawałki. Można z niej zrobić przedziały „mało / średnio / dużo”, ale nie typy graczy.' },
    { id: 'c', text: 'Raport (c): segment „wieloryby”', correct: true, why: 'Pierwsze zdanie jest w porządku: „1% graczy daje 40% przychodu” to prawdziwy opis koncentracji przychodu (u graczy o jednakowych zwyczajach górny 1% dałby dużo mniej). Pusty jest drugi wniosek. Segment wycięto z wydatków tego kwartału, więc z definicji wydaje w nim najwięcej, także dzięki przypadkowo dobremu kwartałowi. Czy to trwały typ graczy, pokaże dopiero pomiar wydatków tych samych graczy w następnym kwartale.' },
  ],
  hints: [
    'Wróć do trzech sprawdzianów z pierwszego kroku: czy segment wraca, czy między grupami jest przerwa i czy nie zdefiniowano go przez wynik.',
    'Który raport ma jeden garb, a który wyciąga wniosek z segmentu zdefiniowanego przez sam wynik?',
    'Szum kroją albo są puste raporty (b) i (c). Raport (a) przechodzi sprawdzian powtarzalności.',
  ],
  explanation: 'Raport (a) przechodzi pierwszy sprawdzian: podział wraca. Raport (b) ma jeden garb i pływające granice, więc to przedziały, nie typy. Raport (c) poprawnie opisuje koncentrację przychodu, ale wniosek „trwały typ graczy” stoi na segmencie zdefiniowanym przez ten sam wynik, który ma wyjaśniać — sprawdzi go dopiero następny kwartał tych samych graczy.',
  samples: { correct: ['b', 'c'], wrong: ['a'] },
};

// ───────────────────────────── 2. liczbowe ─────────────────────────────

const list = (xs: readonly number[]): string => xs.join(', ');
const FOUR_PAIRS = pairStatuses(FOUR_FULL, FOUR_SAMPLE);
const FOUR_AGREE = FOUR_PAIRS.filter((p) => p.agree);
const pairName = (p: { i: number; j: number }): string => `(${p.i + 1}, ${p.j + 1})`;
const RAND_FOUR = randOf(FOUR_FULL, FOUR_SAMPLE);
const fourDemo: Demo<Record<string, never>> = {
  params: [], init: () => ({}),
  view: () => partitionScene(FOUR_FULL, FOUR_SAMPLE, { pairs: false, caption: 'Dwa podziały czterech graczy: kolor to numer skupiska.' }),
};

const z2: NumericTask = {
  kind: 'liczbowe', id: '14.3-z2', title: 'Indeks Randa czterech graczy',
  prompt: `Czterech graczy ma numery 1, 2, 3 i 4. Podział pełny przydziela ich do skupisk ${list(FOUR_FULL)}, a podział z próby ${list(FOUR_SAMPLE)} (numer skupiska każdego gracza po kolei). Ile wynosi indeks Randa, czyli odsetek zgodnych par (bez korekty)?`,
  answer: RAND_FOUR, tolerance: 0.01, answerText: fmtNum(RAND_FOUR),
  mistakes: [{ value: positionMatch(FOUR_FULL, FOUR_SAMPLE), message: 'To zgodność numerów gracz po graczu. Indeks Randa liczy pary graczy: czy oba podziały wkładają parę razem albo oba rozdzielają.' }],
  hints: [
    'Porównuj pary graczy, a nie numery skupisk gracz po graczu.',
    `Wypisz wszystkie pary: jest ich ${pairCount(FOUR_FULL.length)}. Dla każdej sprawdź, czy oba podziały wkładają ją razem albo oba rozdzielają.`,
    `Zgodne pary: ${FOUR_AGREE.map(pairName).join(', ')}. Indeks Randa = ${FOUR_AGREE.length} / ${FOUR_PAIRS.length} = ${fmtNum(RAND_FOUR)}.`,
  ],
  solution: [
    `Par jest ${FOUR_FULL.length} × ${FOUR_FULL.length - 1} / 2 = ${FOUR_PAIRS.length}.`,
    ...FOUR_PAIRS.map((p) => `Para ${pairName(p)}: w podziale pełnym ${p.together[0] ? 'razem' : 'osobno'}, w podziale z próby ${p.together[1] ? 'razem' : 'osobno'}, więc ${p.agree ? 'zgodna' : 'niezgodna'}.`),
    `indeks Randa = pary zgodne / wszystkie pary = ${FOUR_AGREE.length} / ${FOUR_PAIRS.length} = ${fmtNum(RAND_FOUR)}`,
  ],
  explanation: `Numery skupisk są umowne, więc porównujemy pary. Z ${FOUR_PAIRS.length} par zgodne są ${FOUR_AGREE.length}, czyli indeks Randa wynosi ${fmtNum(RAND_FOUR)}.`,
  demo: fourDemo,
  samples: { correct: fmtNum(RAND_FOUR), wrong: fmtNum(positionMatch(FOUR_FULL, FOUR_SAMPLE)) },
};

// ───────────────────────────── 3. predykcja ─────────────────────────────

export const K5 = 5;
interface K5State { mean: number; min: number; max: number }
const k5Demo: Demo<K5State> = {
  params: [],
  init: (env) => { const s = setWithK(env, K5).stats; return { mean: s.mean, min: s.min, max: s.max }; },
  view: (_d, env) => {
    const w = setWithK(env, K5);
    return stabilityScene({ players: w.players, boot: w.boot, shown: w.boot.draws.length, caption: 'Zestaw A podzielony na pięć skupisk. Klocki: kolejne próby bootstrapowe.' });
  },
};
const K5_TRUTH = setWithK(makeEnv(DEFAULT_SEED_143, {}), K5).stats.mean;

const z3: PredictTask = {
  kind: 'predykcja', id: '14.3-z3', title: 'zestaw A z pięcioma skupiskami',
  prompt: 'Zestaw A ma trzy prawdziwe typy, ale każemy algorytmowi dzielić graczy na **pięć** skupisk. Powtarzamy bootstrap tyle samo razy co w lekcji. **Jaki będzie średni skorygowany indeks z prób?** Ustaw suwak.',
  input: { type: 'slider', min: 0, max: 1, step: 0.01, format: (v) => ari2(v) },
  hints: [
    'Zastanów się, co dzieje się z prawdziwym typem, gdy każemy algorytmowi dzielić na więcej skupisk, niż jest typów.',
    'Dwa dodatkowe skupiska muszą powstać wewnątrz któregoś z prawdziwych typów, a granica w środku jednego garbu przesuwa się przy każdej próbie.',
    'Granice między prawdziwymi typami wracają za każdym razem, ale granice wewnątrz typów pływają jak w jednej chmurze. Indeks spadnie więc poniżej 1, ale zostanie wyraźnie wyższy niż dla jednej chmury bez typów.',
  ],
  explanation: 'Za dużo skupisk dzieli prawdziwy typ na kawałki, a granica wewnątrz typu pływa jak w jednym garbie. Typy są prawdziwe, ale ich podział na pięć już nie.',
  reveal: (answer, state) => {
    const s = state as K5State, g = Number(answer), verdict = k5Verdict(g, s.mean);
    return {
      truthText: `średni indeks ${ari2(s.mean)}, od ${ari2(s.min)} do ${ari2(s.max)}`, verdict,
      comment: g >= K5_MISTAKE
        ? 'Typy są prawdziwe, ale pięć skupisk to nie trzy typy. Dwa dodatkowe skupiska powstają wewnątrz typów, a ich granice pływają, więc indeks spada poniżej 1.'
        : verdict === 'daleko' ? 'Indeks nie jest ani równy 1, ani tak niski jak dla jednej chmury: prawdziwe granice między typami wracają, a granice wewnątrz typów pływają.' : 'Dobrze: prawdziwe granice wracają, a granice wewnątrz typów pływają. Dokładna liczba zależy od losowania.',
    };
  },
  demo: k5Demo,
  samples: { correct: Math.round(K5_TRUTH * 100) / 100, wrong: 1 },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.3-z4', title: 'Segment aktywnych na starcie',
  prompt: 'Analityk opisał segment graczy i wyciągnął wnioski. **Które zdania zawierają błąd w rozumowaniu?** Zaznacz wszystkie takie.',
  context: 'Segment „aktywni na starcie” (co najmniej 3 sesje w dniu 1) ma retencję 30-dniową 62% wobec 35% w reszcie graczy.',
  segments: [
    { id: 's1', text: 'Segment wyznaczono z zachowania w dniu 1, a retencję mierzymy w dniach 2–30.', isError: false, why: 'Dobrze: definicja leży przed okresem pomiaru, więc retencja nie wchodzi do definicji segmentu.' },
    { id: 's2', text: 'Indeks z bootstrapu podziału k-średnich na tym samym zbiorze wyniósł 0,95.', isError: false, why: 'Dobrze: wysoki indeks mówi, że podział wraca przy przelosowaniu graczy.' },
    { id: 's3', text: 'Wniosek: zwiększmy liczbę sesji w dniu 1, a retencja wzrośnie do 62%.', isError: true, why: 'Segment opisuje graczy, nie mechanizm. Aktywni na starcie różnią się od reszty wieloma cechami, więc ich retencji nie dostaniemy, zmuszając innych do grania w dniu 1. Przyczynowość wymaga eksperymentu.' },
    { id: 's4', text: 'Segment „retencja 30-dniowa co najmniej 50%” wyjaśnia 80% zmienności retencji.', isError: true, why: 'Segment zdefiniowano przez wynik, który ma wyjaśniać, więc jego „wyjaśnienie” wychodzi z definicji.' },
  ],
  correctReasoning: 'Segment aktywnych na starcie opisuje graczy, a nie przyczynę retencji: różnica 62% wobec 35% mówi, kim są ci gracze. Czy zwiększenie sesji w dniu 1 podniesie retencję, rozstrzygnie dopiero eksperyment. Segment zdefiniowany przez retencję nie może jej wyjaśniać, bo jego „wyjaśnienie” wychodzi z definicji.',
  hints: [
    'Szukaj wniosków, które nie wynikają z tego, co pokazano o segmencie.',
    'Zastanów się, czy któryś segment jest zdefiniowany przez to samo, co ma wyjaśniać.',
    'Błędne są zdania trzecie i czwarte: trzecie wyciąga wniosek przyczynowy z opisu graczy, a czwarte opisuje segment wycięty po wyniku.',
  ],
  explanation: 'Zdania pierwsze i drugie są w porządku. Trzecie myli opis graczy z przyczyną, a czwarte „wyjaśnia” wynik segmentem zdefiniowanym przez ten wynik.',
  samples: { correct: ['s3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
