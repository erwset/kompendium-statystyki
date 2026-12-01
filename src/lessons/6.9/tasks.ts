/**
 * Lekcja 6.9 — pięć zadań ze specyfikacji: 1 dobierz metodę (jednostka losowania w pięciu scenariuszach),
 * 2 liczbowe (ile razy szerszy prawdziwy przedział), 3 predykcja na scenie (ile ze 100 przedziałów po wierszach
 * obejmie prawdę), 4 wybór (długość bloku), 5 znajdź błąd (raport retencji). Liczby w treściach: stałe z model.ts
 * albo z bloku stałych poniżej.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Demo, PredictTask, Readout, SceneSpec, Task } from '../../engine/types';
import { normalQuantile, normalSf } from '../../stats/dist';
import {
  ANCHOR,
  CALC_A,
  CALC_B,
  G,
  LEVEL,
  M,
  TRIES,
  TRUE_MEAN,
  Z2,
  Z2_ANSWER,
  Z2_DEFF,
  Z3_B,
  Z3_HIT,
  Z4,
  Z5,
  coverA,
  hitsOf,
  stepNo,
  type Interval,
} from './model';
import { badan, minut, ms, sesji, smallScene, zLosowan } from './scene';

// ───────────────────────────── zadanie 1: dobierz metodę ─────────────────────────────

const Z1 = { samples: 200_000, users: 150, days: 3, loads: 400, testers: 30, frames: 100 } as const;

const METHODS = [
  { id: 'wiersze', label: 'bootstrap po wierszach' },
  { id: 'sesje', label: 'bootstrap grupowy po sesjach' },
  { id: 'uzytkownicy', label: 'bootstrap grupowy po użytkownikach' },
  { id: 'blokowy', label: 'bootstrap blokowy po czasie' },
  { id: 'brak', label: 'bootstrap tu nie wystarczy' },
];

// ───────────────────────────── zadanie 2: liczbowe ─────────────────────────────

const Z2_EFF = (Z2.g * Z2.m) / Z2_DEFF;

// ───────────────────────────── zadanie 3: predykcja na scenie ─────────────────────────────

const STREAM_Z3 = 61;
const Z3_DOMAIN: [number, number] = [16, 24];
const Z95 = shownZ(normalQuantile(1 - (100 - LEVEL) / 200));
/** Rachunek podpowiedzi 3: zasięg przedziału po wierszach w prawdziwych odchyleniach i szansa trafienia. */
const Z3_REACH = Math.round(((Z95 * CALC_A.rowSe) / CALC_A.trueSe) * 100) / 100;
const Z3_CHANCE = 1 - 2 * normalSf(Z3_REACH);
function shownZ(z: number): number {
  return Math.round(z * 100) / 100;
}
const krok = (id: Parameters<typeof stepNo>[0]): string => fmtInt(stepNo(id));

export interface CoverTaskState {
  intervals: Interval[];
}

const z3Demo: Demo<CoverTaskState> = {
  params: [],
  intro: `${badan(TRIES)} po ${sesji(G)} × ${fmtInt(M)} próbek; w każdym bootstrap po wierszach (${zLosowan(Z3_B)}) i przedział ${fmtInt(LEVEL)}%.`,
  init(env) {
    return { intervals: coverA(env.seed, STREAM_Z3, () => env.rng(STREAM_Z3), 'wiersz', TRIES, Z3_B) };
  },
  view(s): SceneSpec {
    return smallScene(
      s.intervals,
      TRUE_MEAN,
      `po wierszach: objęło prawdę ${fmtInt(hitsOf(s.intervals))} z ${fmtInt(s.intervals.length)}`,
      `prawda: ${ms(TRUE_MEAN)}`,
      'Każda pozioma kreska to przedział z jednego nowego badania. Cienkie objęły prawdziwą średnią, grube z lampką — chybiły.',
      Z3_DOMAIN,
      'średni czas klatki w badaniu (ms)',
    );
  },
  readouts(s): Readout[] {
    const h = hitsOf(s.intervals);
    return [{ label: 'przedziały, które objęły prawdę', text: `${fmtInt(h)} z ${fmtInt(s.intervals.length)}`, tag: 'trafienie', strong: true }];
  },
};

const z3: PredictTask = {
  kind: 'predykcja',
  id: '6.9-z3',
  title: 'Ile przedziałów trafi',
  prompt: `Generator robi ${badan(TRIES)} Areny: w każdym ${sesji(G)} po ${fmtInt(M)} próbek czasu klatki. W każdym badaniu analityk liczy bootstrap po wierszach i ${fmtInt(LEVEL)}% przedział percentylowy.\n\n**Ile ze ${fmtInt(TRIES)} przedziałów obejmie prawdziwą średnią Areny?**`,
  input: { type: 'number', min: 0, max: TRIES, step: 1, format: (v) => `${fmtInt(v)} z ${fmtInt(TRIES)}` },
  hints: [
    `Metoda obiecuje ${fmtInt(LEVEL)} na ${fmtInt(TRIES)} tylko wtedy, gdy przedział ma właściwą szerokość. Jaką szerokość ma przedział po wierszach w porównaniu z prawdziwym rozrzutem?`,
    `Z kroku ${krok('dlaczego')}: bootstrap po wierszach zaniża odchylenie ok. ${krotnie(CALC_A.sqrtDeff, 0)}. Przedział jest więc tyle razy za krótki — obejmie prawdę tylko wtedy, gdy średnia badania wypadnie bardzo blisko niej.`,
    `Prawdziwe odchylenie średniej to ${ms(CALC_A.trueSe, 3)}, a przedział po wierszach sięga w każdą stronę ok. ${fmtFixed(Z95, 2)} × ${fmtFixed(CALC_A.rowSe, 3)} = ${ms(Z95 * CALC_A.rowSe, 3)}, czyli ${fmtFixed(Z3_REACH, 2)} prawdziwego odchylenia. Średnia z dzwonu wypada bliżej prawdy niż ${fmtFixed(Z3_REACH, 2)} odchylenia z szansą ok. ${fmtPct(Z3_CHANCE)}: tyle przedziałów na ${fmtInt(TRIES)} obejmie prawdę.`,
  ],
  explanation: `Trafia mniej więcej co trzeci przedział (średnio ok. ${fmtInt(ANCHOR.rowsCover)} na ${fmtInt(TRIES)}), bo jest kilka razy za wąski. ${fmtInt(LEVEL)} obiecuje metoda tylko wtedy, gdy losujemy tak, jak powstały dane.`,
  reveal(answer, state) {
    const s = state as CoverTaskState;
    const h = hitsOf(s.intervals);
    const v = Number(answer);
    const verdict = v >= Z3_HIT[0] && v <= Z3_HIT[1] ? 'trafione' : v >= Z3_HIT[0] - 8 && v <= Z3_HIT[1] + 15 ? 'blisko' : 'daleko';
    const note =
      v >= LEVEL - 10
        ? ` ${fmtInt(LEVEL)} obiecuje metoda tylko wtedy, gdy losujemy tak, jak powstały dane — a tu losowano sesje, nie wiersze.`
        : verdict === 'trafione' && (h < Z3_HIT[0] || h > Z3_HIT[1])
          ? ' Typ zgodny z rachunkiem; w tym pokazie los wypadł dalej od średniej.'
          : '';
    return {
      truthText: `${fmtInt(h)} z ${fmtInt(TRIES)}`,
      verdict,
      comment: `W tym pokazie prawdę ${verbFor(h, 'objął', 'objęły', 'objęło')} ${fmtCount(h, 'przedział', 'przedziały', 'przedziałów')} ze ${fmtInt(TRIES)}; średnio przy tym schemacie ok. ${fmtInt(ANCHOR.rowsCover)}, a przy bootstrapie po sesjach ok. ${fmtInt(ANCHOR.sessCover)}.${note}`,
    };
  },
  demo: z3Demo,
  samples: { correct: ANCHOR.rowsCover, wrong: LEVEL },
};

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'dobierz-metode',
    id: '6.9-z1',
    title: 'Jednostka losowania w pięciu raportach',
    prompt: 'Do każdego raportu dobierz sposób liczenia przedziału. **Zapytaj najpierw: co w tych danych było losowane niezależnie?**',
    options: METHODS,
    scenarios: [
      {
        id: 'a',
        text: `Średnia prędkość ruchu z ${fmtInt(Z1.samples)} próbek pozycji od ${fmtInt(Z1.users)} użytkowników; każdy użytkownik ma kilka sesji.`,
        correct: 'uzytkownicy',
        why: 'Sesje jednego użytkownika też są do siebie podobne (ten sam sprzęt, ten sam styl gry). Losujemy najwyższy poziom, na którym dane są niezależne: użytkowników, każdego ze wszystkimi sesjami i próbkami.',
      },
      {
        id: 'b',
        text: `Średni czas klatki serwera minuta po minucie przez ${fmtInt(Z1.days)} dni — jeden ciąg pomiarów.`,
        correct: 'blokowy',
        why: 'Nie ma tu grup, jest jeden szereg, w którym sąsiednie minuty są podobne. Losujemy kawałki czasu, dużo dłuższe niż czas tego podobieństwa.',
      },
      {
        id: 'c',
        text: `Mediana czasu ładowania: jedno ładowanie z każdej z ${fmtInt(Z1.loads)} losowych sesji różnych użytkowników.`,
        correct: 'wiersze',
        why: 'Tu wiersz = sesja = użytkownik: każdy wiersz pochodzi z innej, niezależnie wylosowanej jednostki. Zwykły bootstrap z lekcji 6.8 jest uczciwy.',
      },
      {
        id: 'd',
        text: `Średni czas klatki z ${fmtInt(Z1.testers)} sesji testerów, po ${fmtInt(Z1.frames)} klatek z każdej; każdy tester ma jedną sesję.`,
        correct: 'sesje',
        why: 'Klatki jednej sesji są podobne, a sesje różnych testerów — niezależne. Jeden tester = jedna sesja, więc losowanie sesji to to samo co losowanie testerów.',
      },
      {
        id: 'e',
        text: 'Przedział dla najdłuższej sesji tygodnia.',
        correct: 'brak',
        why: `Maksimum: losowanie z próby nie wyjdzie ponad największy pomiar, a większość losowań zawiera dokładnie ten sam (krok ${krok('porazki')}). Żadna jednostka tego nie naprawi.`,
      },
    ],
    hints: [
      'Przy każdym raporcie znajdź „paczki” wierszy, które są do siebie podobne: próbki jednej sesji, sesje jednego użytkownika, sąsiednie minuty. Losować trzeba całe paczki.',
      'Gdy paczki są zagnieżdżone (próbki w sesjach, sesje w użytkownikach), losuj najwyższy poziom. Gdy paczek nie ma, bo każdy wiersz to inny użytkownik, wystarczą wiersze. Jedna miara z tej listy nie nadaje się do bootstrapu w ogóle.',
      'a — użytkownicy (sesje jednego użytkownika są podobne); b — bloki czasu (jeden szereg minut); c — wiersze (wiersz = sesja = użytkownik); d — sesje (jedna sesja na testera); e — bootstrap nie wystarczy (maksimum).',
    ],
    explanation: 'Jedno pytanie rozstrzyga każdy przypadek: co w badaniu było losowane niezależnie? To samo trzeba losować w bootstrapie. Wyjątek to miary skrajne, jak maksimum — tam zawodzi każda jednostka.',
    samples: {
      correct: { a: 'uzytkownicy', b: 'blokowy', c: 'wiersze', d: 'sesje', e: 'brak' },
      wrong: { a: 'sesje', b: 'blokowy', c: 'wiersze', d: 'sesje', e: 'brak' },
    },
  },
  {
    kind: 'liczbowe',
    id: '6.9-z2',
    title: 'Ile razy szerszy',
    prompt: `${sesji(Z2.g)} po ${fmtInt(Z2.m)} próbek czasu klatki. Połowa wariancji czasu klatki przypada na różnice między sesjami (korelacja wewnątrzgrupowa ${fmtFixed(Z2.icc, 1)}).\n\n**Ile razy szerszy jest prawdziwy przedział niż przedział z bootstrapu po próbkach?**`,
    answer: Z2_ANSWER,
    tolerance: 0.1,
    answerText: `ok. ${fmtFixed(Z2_ANSWER, 2)} raza`,
    mistakes: [
      { value: Z2_DEFF, tolerance: 0.5, message: 'To iloraz wariancji (efekt schematu). Szerokość przedziału idzie za odchyleniem, a odchylenie to pierwiastek z wariancji.' },
      { value: Z2.m, tolerance: 1, message: 'To liczba próbek w sesji. Do efektu schematu wchodzi ona razem z korelacją wewnątrzgrupową, a nie wprost.' },
      { value: Z2_EFF, tolerance: 1, message: 'To efektywna liczebność: ile niezależnych pomiarów są warte wszystkie próbki. Pytanie jest o iloraz szerokości.' },
    ],
    solution: [
      `efekt schematu = 1 + (próbki w sesji − 1) × korelacja wewnątrzgrupowa = 1 + (${fmtInt(Z2.m)} − 1) × ${fmtFixed(Z2.icc, 1)} = ${fmtFixed(Z2_DEFF, 1)}`,
      `Efekt schematu mówi, ile razy większa jest wariancja średniej niż przy niezależnych próbkach.`,
      `ile razy szerszy przedział = pierwiastek z efektu schematu = pierwiastek z ${fmtFixed(Z2_DEFF, 1)} ≈ ${fmtFixed(Z2_ANSWER, 2)}`,
    ],
    hints: [
      'Wzór na efekt schematu z lekcji 5.8: ile razy rośnie wariancja średniej, gdy próbki przychodzą w grupach.',
      `Efekt schematu = 1 + (${fmtInt(Z2.m)} − 1) × ${fmtFixed(Z2.icc, 1)}. Przedział zależy od odchylenia, a nie od wariancji.`,
      `1 + ${fmtInt(Z2.m - 1)} × ${fmtFixed(Z2.icc, 1)} = ${fmtFixed(Z2_DEFF, 1)}; odchylenie to pierwiastek z wariancji, więc pierwiastek z ${fmtFixed(Z2_DEFF, 1)} ≈ ${fmtFixed(Z2_ANSWER, 2)}. Prawdziwy przedział jest ok. ${krotnie(Z2_ANSWER, 2)} szerszy.`,
    ],
    explanation: `Przy połowie wariancji między sesjami ${fmtInt(Z2.g * Z2.m)} próbek jest wartych ok. ${fmtFixed(Z2_EFF, 1)} niezależnych pomiarów, a przedział z bootstrapu po próbkach jest ok. ${krotnie(Z2_ANSWER, 2)} za wąski. Liczba sesji nie wchodzi do tego ilorazu — liczą się próbki w sesji i korelacja.`,
    samples: { correct: fmtFixed(Z2_ANSWER, 2), wrong: fmtFixed(Z2_DEFF, 1) },
  },
  z3,
  {
    kind: 'wybor',
    id: '6.9-z4',
    title: 'Jaki blok',
    prompt: `Średni czas klatki minuta po minucie, ${minut(Z4.minutes)}. Sąsiednie minuty są do siebie podobne przez ok. ${fmtInt(Z4.memory[0])}–${fmtInt(Z4.memory[1])} minut. **Jaki blok wybrać do bootstrapu blokowego?**`,
    options: [
      {
        id: 'a',
        text: `${fmtInt(1)} minuta`,
        correct: false,
        why: `Kusi, bo z najkrótszych bloków da się skleić najwięcej różnych szeregów. Ale blok jednej minuty to zwykły bootstrap po minutach: rozcina każde podobieństwo sąsiadów i daje odchylenie ok. ${krotnie(CALC_B.trueSe / ANCHOR.minuteSd, 1)} za małe.`,
      },
      {
        id: 'b',
        text: `${fmtInt(Z4.good[0])}–${fmtInt(Z4.good[1])} minut`,
        correct: true,
        why: `Kilka razy dłużej niż czas podobieństwa minut, a wciąż ${fmtInt(Z4.minutes / Z4.good[1])}–${fmtInt(Z4.minutes / Z4.good[0])} bloków na szereg, więc sklejenia się różnią.`,
      },
      {
        id: 'c',
        text: `${fmtInt(Z4.long)} minut`,
        correct: false,
        why: `Kusi, bo „im dłuższy blok, tym bezpieczniej”. Ale przy ${fmtInt(Z4.minutes / Z4.long)} blokach na szereg każde sklejenie to prawie kopia oryginału: bloki tej długości mocno na siebie zachodzą, więc średnie sklejeń różnią się mało. Bootstrap wyraźnie zaniża odchylenie, a wynik silnie zależy od tego, jaki szereg akurat mamy. Ponowne uruchomienie na tych samych danych prawie nic nie zmienia, więc winne nie jest losowanie, tylko za mała liczba bloków.`,
      },
      {
        id: 'd',
        text: 'Długość nie ma znaczenia',
        correct: false,
        why: `Kusi, bo każdy blok i tak trafia do średniej. Ale suwak w kroku ${krok('blokowy')} pokazuje co innego: odchylenie rośnie od ok. ${fmtFixed(ANCHOR.minuteSd, 3)} ms przy blokach po minucie do ok. ${fmtFixed(ANCHOR.block30Sd, 3)} ms przy dłuższych.`,
      },
    ],
    hints: [
      'Blok ma zachować to, co w szeregu jest zależne. Jak długo trwa ta zależność?',
      'Za krótki blok rozcina podobne minuty; za długi zostawia za mało bloków, więc sklejenia są prawie kopiami oryginału i zaniżają rozrzut średniej. Szukaj długości kilka razy większej niż czas podobieństwa, ale małej wobec całego szeregu.',
      `Podobieństwo trwa ${fmtInt(Z4.memory[0])}–${fmtInt(Z4.memory[1])} min, więc blok ma mieć kilkadziesiąt minut: ${fmtInt(Z4.good[0])}–${fmtInt(Z4.good[1])} min daje ${fmtInt(Z4.minutes / Z4.good[1])}–${fmtInt(Z4.minutes / Z4.good[0])} bloków. Blok ${fmtInt(1)} min to bootstrap po minutach, blok ${fmtInt(Z4.long)} min to tylko ${fmtInt(Z4.minutes / Z4.long)} bloki.`,
    ],
    explanation: `Dobry blok jest kilka razy dłuższy niż czas, przez który minuty są do siebie podobne, i wciąż krótki wobec całości: ${fmtInt(Z4.good[0])}–${fmtInt(Z4.good[1])} minut przy szeregu ${minut(Z4.minutes)}. Nawet wtedy przedział bywa trochę za wąski (ok. ${fmtInt(ANCHOR.block30Cover)} trafień na ${fmtInt(TRIES)}).`,
    samples: { correct: ['b'], wrong: ['a'] },
  },
  {
    kind: 'znajdz-blad',
    id: '6.9-z5',
    title: 'Raport retencji',
    prompt: 'Analityk napisał fragment raportu. **Zaznacz zdania, w których rozumowanie się psuje** (może być więcej niż jedno).',
    context: `Dane: ${fmtInt(Z5.sessions)} sesji od ${fmtInt(Z5.users)} użytkowników z ostatniego miesiąca; pytanie: jaki odsetek sesji kończy się wykonaniem zadania.`,
    segments: [
      { id: 's1', text: `Odsetek sesji zakończonych zadaniem: ${fmtInt(Z5.share)}%.`, isError: false, why: 'Dobrze: to po prostu odsetek wierszy-sesji, policzony na wszystkich danych.' },
      {
        id: 's2',
        text: `Przedział bootstrapowy liczę, losując ${fmtInt(Z5.sessions)} sesji ze zwracaniem.`,
        isError: true,
        why: `Sesje jednego użytkownika są do siebie podobne: ten sam gracz zwykle kończy albo porzuca zadania. Niezależnie losowano ${fmtInt(Z5.users)} użytkowników, więc to ich trzeba losować, każdego ze wszystkimi sesjami.`,
      },
      {
        id: 's3',
        text: `Przedział wyszedł ${fmtFixed(Z5.lo, 1)}–${fmtFixed(Z5.hi, 1)}%, więc mamy precyzję ±${fmtFixed((Z5.hi - Z5.lo) / 2, 1)} punktu procentowego.`,
        isError: true,
        why: 'Wniosek zbudowany na za wąskim przedziale z poprzedniego zdania. Po użytkownikach przedział będzie szerszy, a deklarowana precyzja — gorsza.',
      },
      {
        id: 's4',
        text: 'Bootstrap nie zakłada kształtu rozkładu, więc wynik jest bez założeń.',
        isError: true,
        why: 'Nie zakłada dzwonu, ale zakłada, że losowane jednostki są niezależne i że próba dobrze udaje populację. Tu pierwsze założenie jest złamane.',
      },
      {
        id: 's5',
        text: `Gdy użytkownik ma ${fmtInt(Z5.heavy)} sesji, waży w odsetku sesji ${krotnie(Z5.heavy)} więcej niż użytkownik z jedną.`,
        isError: false,
        why: 'Dobrze: to cecha miary „po sesjach” (lekcja 1.13). Jeśli raport ma mówić o użytkownikach, trzeba policzyć inną miarę — ale zdanie jest prawdziwe.',
      },
    ],
    correctReasoning: `Odsetek ${fmtInt(Z5.share)}% liczymy po sesjach. Do przedziału losujemy ze zwracaniem ${fmtInt(Z5.users)} użytkowników, każdego ze wszystkimi sesjami, i w każdym losowaniu liczymy odsetek sesji z zadaniem. Taki przedział będzie szerszy niż ${fmtFixed(Z5.lo, 1)}–${fmtFixed(Z5.hi, 1)}%, a w raporcie zapisujemy, że jednostką losowania był użytkownik.`,
    hints: [
      'Przy każdym zdaniu zapytaj: co w tych danych było losowane niezależnie — sesje czy użytkownicy?',
      'Jedno zdanie wybiera złą jednostkę losowania, a jedno z następnych buduje na niej wniosek. Sprawdź też zdanie o „braku założeń”.',
      `Błędne są zdania drugie, trzecie i czwarte. Drugie losuje ${fmtInt(Z5.sessions)} sesji, choć niezależni są użytkownicy. Trzecie wyciąga precyzję z tego za wąskiego przedziału. Czwarte zapomina, że bootstrap zakłada niezależność losowanych jednostek. Pierwsze i piąte są poprawne.`,
    ],
    explanation: 'Bootstrap po sesjach przy wielu sesjach na użytkownika to ta sama pułapka co losowanie wierszy w lekcji: przedział wychodzi za wąski. „Bez założeń” znaczy tylko „bez założenia o kształcie rozkładu”.',
    samples: { correct: ['s2', 's3', 's4'], wrong: ['s2'] },
  },
];

/** Do testów. */
export const _z3 = { demo: z3Demo };
