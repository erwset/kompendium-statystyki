/** Lekcja 12.11 — Jakość danych: lista kontrolna przed każdą analizą. */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ANCHOR_CRASH, ANCHOR_FRAME, ANCHOR_MISS, ANCHOR_SHARE, BOT_HOUR, BOT_MIN, COMPLETE_8AM, DEFAULT_CONFIG, DEFAULT_SEED_12_11, HW_NAMES, HW_SHARES, N,
  NO_FIXES, SKEW_LIMIT_MIN, SKEW_MAX_H, SRM_LEVEL, TESTER_MIN, TRUE_EFFECT, type Data, buildData, crashRateInDupRows, fixesAt, frameByHw, missingByHw,
  report, round2, shownShare, skewedSessions, truthOf,
} from './model';
import {
  LEGEND, R_LEFT, R_MAIN, R_RIGHT, adoptionActors, barsActors, checklistActors, dupTableActors, durationActors, fmtCrash, fmtHour, fmtHours, fmtMs, fmtSplit,
  frame, missingBars, profileActors, waterfallBars, waterfallMax,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; data: Data }
const setup = (env: Env): State => ({ phase: 0, data: buildData(env) });

// ───────────── liczby pomocnicze ─────────────
/** Zdanie o szczycie profilu według obu zegarów (zwykle ten sam; wariant, gdy się różnią). */
export const peakSentence = (client: readonly number[], server: readonly number[]): string =>
  fmtHours(client) === fmtHours(server)
    ? `Profil całego dnia prawie się nie zmienia: według obu zegarów szczyt wypada o ${fmtHours(server)}`
    : `Profil całego dnia zmienia się niewiele: szczyt według klienta wypada o ${fmtHours(client)}, według serwera o ${fmtHours(server)}`;
const raw = (d: Data) => report(d, NO_FIXES);
const dedupOnly = (d: Data) => report(d, { ...NO_FIXES, dedup: true });
const pp = (d: Data): number => Math.round((raw(d).crashRate - ANCHOR_CRASH) * 100);
const half = (d: Data): number => (d.control + d.treatment) / 2;
/** „Po co” kroku SRM: próg wstrzymania 0,001 (jak 14.18), między 0,001 a 0,05 — sygnał do sprawdzenia. */
export function srmWhy(p: number): string {
  const why005 = 'Próg jest ostrzejszy niż zwykłe 0,05, bo proporcje sprawdzamy w każdym teście: przy 0,05 co dwudziesty zdrowy test byłby wstrzymany.';
  if (p < SRM_LEVEL) return `Tak duży albo większy rozjazd od 50 / 50 zdarza się przypadkiem rzadziej niż raz na tysiąc przebiegów (wartość p poniżej 0,001 — próg wstrzymania testu, jak w lekcji 14.18). ${why005} Taki rozjazd to sygnał, że coś po drodze — sampler, zapis przydziału, wysyłka logów — gubi albo dubluje część sesji jednej grupy, a zgubione sesje nie są losowe. Wyniku testu A/B nie analizujemy, dopóki nie znajdziemy przyczyny.`;
  if (p < 0.05) return `Wartość p jest poniżej 0,05, ale nie poniżej 0,001: to sygnał do sprawdzenia samplera, nie powód do wstrzymania testu (lekcja 14.18). ${why005}`;
  return 'Tu podział mieści się w przypadku.';
}

function view(s: State): SceneSpec {
  const d = s.data, f = fixesAt(s.phase);
  switch (s.phase) {
    case 0: return frame(d, f, [], 'Poranny raport z wczoraj: sześć liczb.', false);
    case 1: return frame(d, f, [], `Obok każdej liczby prawda — znana tylko w symulacji. ${LEGEND}`);
    case 2: return frame(d, f, barsActors('kompletnosc', [
      { key: 'rano', label: 'o 8:00', value: COMPLETE_8AM, text: fmtPct(COMPLETE_8AM, 0), color: 'orange' },
      { key: 'pelny', label: 'dzień domknięty', value: 1, text: fmtPct(1, 0), color: 'accent' },
    ], 1, R_MAIN), 'Odsetek wczorajszych zdarzeń, które już są w bazie.');
    case 3: case 4: {
      const bars = waterfallBars(d, s.phase === 3 ? 1 : 2);
      return frame(d, f, [...barsActors('wodospad', bars, waterfallMax(bars), R_LEFT), ...(s.phase === 3 ? dupTableActors(d) : durationActors(d, R_RIGHT))],
        s.phase === 3 ? 'Lewo: odsetek awarii po kolejnych poprawkach. Prawo: wiersze o tym samym sesja_id — kopie przygaszone.'
          : 'Usunięcie ruchu testowego podnosi odsetek awarii: boty nie mają awarii. Prawo: długość sesji, ruch testowy na pomarańczowo.');
    }
    case 5: return frame(d, f, profileActors(d, R_MAIN), 'Profil godzinowy prawdziwych sesji według dwóch zegarów.');
    case 6: {
      const m = missingBars(d);
      return frame(d, f, barsActors('braki', m.bars, Math.max(0.35, ...m.bars.map((b) => b.value)) * 1.1, R_MAIN,
        { value: m.overall, text: `cała tabela ${fmtPct(m.overall, 1)}`, color: 'accent' }), 'Odsetek pustych sredni_czas_klatki_ms w każdej klasie sprzętu.');
    }
    case 7: return frame(d, f, adoptionActors(d.dayShare, R_MAIN), 'Udział sesji na wersji 1.7 w kolejnych dniach po wdrożeniu.');
    case 8: return frame(d, f, barsActors('podzial', [
      { key: 'k', label: 'grupa kontrolna', value: d.control, text: fmtInt(d.control), color: 'blue' },
      { key: 't', label: 'grupa testowa', value: d.treatment, text: fmtInt(d.treatment), color: 'blue' },
    ], Math.max(d.control, d.treatment) * 1.15, R_MAIN, { value: half(d), text: `oczekiwane ${fmtInt(half(d))}`, color: 'accent' }), 'Podział sesji przez sampler testu A/B i oczekiwane 50 / 50.');
    default: return frame(d, f, checklistActors(R_MAIN), 'Lista kontrolna w kolejności, w jakiej ją puszczamy.');
  }
}

// ───────────── wzory ─────────────
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });

function dupFormulas(s: State): LiveFormula[] {
  const d = s.data, r = raw(d), dd = dedupOnly(d);
  return [
    { result: term('duplikaty', r.sessions - dd.sessions, fmtInt(r.sessions - dd.sessions), 'kopia'), expr: [term('wiersze', r.sessions, fmtInt(r.sessions)), '−', term('różne klucze', dd.sessions, fmtInt(dd.sessions))] },
    { result: term('odsetek awarii', dd.crashRate, fmtCrash(dd.crashRate), 'awarie'),
      expr: [term('sesje z awarią', dd.crashes, fmtInt(dd.crashes)), '/', term('sesje po usunięciu kopii', dd.sessions, fmtInt(dd.sessions))] },
  ];
}

function crashFormula(s: State): LiveFormula {
  const t = truthOf(s.data);
  return { result: term('odsetek awarii', t.crashRate, fmtCrash(t.crashRate), 'awarie'), expr: [term('sesje z awarią', s.data.crashCount, fmtInt(s.data.crashCount)), '/', term('prawdziwe sesje', N, fmtInt(N))] };
}

function strataFormula(s: State): LiveFormula {
  const m = frameByHw(s.data), r = report(s.data, fixesAt(6));
  const expr: LiveFormula['expr'] = [];
  m.forEach((v, k) => {
    if (k > 0) expr.push('+');
    expr.push(term(`udział: ${HW_NAMES[k]}`, HW_SHARES[k], fmtFixed(HW_SHARES[k], 2)), '×', term(`średnia: ${HW_NAMES[k]}`, round2(v), fmtFixed(v, 2)));
  });
  return { result: term('średnia w warstwach', r.frameMean, fmtFixed(r.frameMean, 2), 'klatka'), expr, note: 'Średnia z niepustych w każdej klasie, ważona udziałem klasy w całej tabeli (razem z pustymi).' };
}

// ───────────── predykcja ─────────────
export const PREDICT_SUSPECT = '12.11-p-podejrzane';
const predictSuspect: PredictTask = {
  kind: 'predykcja', id: PREDICT_SUSPECT, title: 'które liczby raportu są podejrzane',
  prompt: 'Raport ma sześć liczb: sesje, awarie, czas klatki w Arenie, profil godzinowy, efekt buildu i podział testu A/B. **Które z nich podejrzewasz?**',
  input: { type: 'choice', options: [
    { id: 'awarie', text: 'Tylko awarie — wzrost od zwykłego poziomu wygląda podejrzanie.' },
    { id: 'dwie', text: 'Awarie i liczba sesji — obie urosły.' },
    { id: 'wszystkie', text: 'Każda z sześciu może mieć własną usterkę.' },
    { id: 'zadna', text: 'Żadna — to dane z produkcji, wystarczy SELECT.' },
  ] },
  hints: [
    'Zastanów się, skąd pochodzi każda liczba: z ilu wierszy, z którego zegara, z której kolumny.',
    'Czas klatki liczy się z kolumny, w której bywają puste miejsca. Efekt buildu zależy od tego, jak podzielono okresy.',
    `Sesje i awarie psują kopie i boty, czas klatki — braki, profil — boty o ${fmtHour(BOT_HOUR)} i zegary klienta, efekt — podział po dacie, podział A/B — sampler. Każda z sześciu.`,
  ],
  explanation: `Każdy kafelek ma swoją usterkę: kopie oraz boty i testerzy (sesje, awarie), braki (czas klatki), boty o ${fmtHour(BOT_HOUR)} i zegary klienta (profil), mieszanie wersji (efekt), sampler (podział).`,
  reveal: (answer) => {
    const a = String(answer);
    const verdict = a === 'wszystkie' ? 'trafione' : a === 'dwie' ? 'blisko' : 'daleko';
    const comment = a === 'wszystkie' ? 'Tak. Lista kontrolna przejdzie po kolei przez każdą usterkę.'
      : a === 'dwie' ? 'Dwie pierwsze to prawda, ale czas klatki, profil, efekt i podział też mają swoje usterki.'
        : a === 'awarie' ? 'Awarie to tylko jeden kafelek. Pozostałe liczby wyglądają zwyczajnie, a też są przesunięte.'
          : 'Dane z produkcji mają kopie, boty, przesunięte zegary i puste miejsca. Sam SELECT ich nie usuwa.';
    return { truthText: 'każda z sześciu liczb ma swoją usterkę', verdict, comment };
  },
  samples: { correct: 'wszystkie', wrong: 'awarie' },
};

// ───────────── kroki ─────────────
const steps: Array<Step<State>> = [
  {
    id: 'raport', title: 'Raport surowy', predict: predictSuspect,
    what: 'Na tablicy sześć kafelków z liczbami raportu. Obok każdej kładziemy prawdę: znamy ją tylko dlatego, że dane pochodzą z symulacji. W prawdziwej pracy widać wyłącznie niebieskie liczby.',
    why: 'Każdy kafelek ma swoją usterkę. Przejdziemy listę kontrolną punkt po punkcie i przy każdym zobaczymy, którą liczbę psuje i o ile.',
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'kompletnosc', title: 'Kompletność',
    what: (s) => `Zanim cokolwiek policzymy: czy dzień jest pełny? O 8:00 w bazie było ok. ${fmtPct(COMPLETE_8AM, 0)} wczorajszych zdarzeń, reszta to [[dane spóźnione]], które dochodzą później. Ten raport policzono dopiero po domknięciu dnia, gdy spóźnione zdarzenia już doszły (później niż o 8:00), więc [[kompletność danych]] wynosi ${fmtPct(1, 0)}. Gdyby policzono go o 8:00, pokazałby ok. ${fmtInt(raw(s.data).sessions)} × ${fmtNum(COMPLETE_8AM)} = ${fmtInt(raw(s.data).sessions * COMPLETE_8AM)} sesji.`,
    why: 'Raport z niepełnego dnia zaniża wszystkie liczebności, a odsetki psuje, gdy część zdarzeń spóźnia się częściej (np. logi po awarii). Ten punkt tylko sprawdzamy; szczegóły są w lekcji 10.8.',
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'duplikaty', title: 'Duplikaty',
    what: (s) => {
      const d = s.data, r = raw(d), dd = dedupOnly(d), copies = r.sessions - dd.sessions;
      return `Liczymy wiersze i różne identyfikatory sesji: wierszy jest ${fmtInt(r.sessions)}, różnych \`sesja_id\` ${fmtInt(dd.sessions)}, więc ${fmtCount(copies, 'wiersz', 'wiersze', 'wierszy')} to kopie. To [[duplikat|duplikaty]] (duplicate record): klient po zerwaniu połączenia ponawia wysyłkę, a po awarii połączenie zrywa się częściej. Dlatego w wierszach z kopiami (bez botów i testerów) odsetek awarii wynosi ${fmtCrash(crashRateInDupRows(d))}. Kopie usuwamy po [[klucz deduplikacji|kluczu deduplikacji]] (deduplication key) — kolumnie, która ma jedną wartość dla jednego prawdziwego zdarzenia: tu \`sesja_id\`, dla zdarzeń \`zdarzenie_id\`. Odsetek awarii spada do ${fmtCrash(dd.crashRate)}.`;
    },
    why: 'Duplikaty nie są szumem: trafiają nierówno, częściej w sesje z awarią, więc przesuwają odsetek w jedną stronę. Usuwamy je przed liczeniem czegokolwiek innego.',
    formulas: (s) => dupFormulas(s),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'testowy', title: 'Ruch testowy',
    what: (s) => {
      const d = s.data;
      return `Histogram długości sesji ma wąski pik przy ${fmtInt(BOT_MIN)} min: ${fmtCount(d.botDur.length, 'sesja', 'sesje', 'sesji')} startujących o ${fmtHour(BOT_HOUR)}, bez awarii — to bot obciążeniowy. Do tego ${fmtCount(d.testerDur.length, 'krótka sesja', 'krótkie sesje', 'krótkich sesji')} kont testerów (ok. ${fmtInt(TESTER_MIN)} min), które w histogramie giną wśród krótkich sesji graczy. To [[ruch testowy]] (bot and tester traffic). Odfiltrowujemy go po fladze \`czy_test\` i liście kont testowych; długość i pora służą tylko do przejrzenia, nie do filtra. Zostaje ${fmtCount(N, 'sesja', 'sesje', 'sesji')}, a odsetek awarii rośnie z ${fmtCrash(dedupOnly(d).crashRate)} do ${fmtCrash(truthOf(d).crashRate)}.`;
    },
    why: (s) => `Boty i testerzy nie są graczami, z których chcemy uogólniać. Ich usunięcie podnosi odsetek awarii, bo boty awarii nie mają. Razem z kopiami usunęliśmy ${fmtCount(raw(s.data).sessions - N, 'wiersz', 'wiersze', 'wierszy')}; dopiero teraz liczba sesji i odsetek awarii zgadzają się z prawdą.`,
    formulas: (s) => [crashFormula(s)],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'zegary', title: 'Zegary',
    what: (s) => {
      const d = s.data, k = skewedSessions(d), cl = report(d, { ...fixesAt(4), server: false }), sv = report(d, fixesAt(5));
      return `Każde zdarzenie ma dwie chwile: [[czas klienta]] (client timestamp), zapisany przez urządzenie gracza, i [[czas serwera]] (server timestamp), chwilę odebrania zapisu przez serwer. Liczymy rozjazd zegara = czas klienta − czas serwera. W ${fmtInt(k)} z ${fmtCountCase(N, 'sesji', 'sesji')} rozjazd przekracza ${fmtInt(SKEW_LIMIT_MIN)} min, i to o pełne godziny: urządzenie ma złą strefę czasową. ${peakSentence(cl.peakHours, sv.peakHours)}, a w godzinie ${fmtHour(sv.peakHours[0])} zaczyna się ${fmtPct(cl.hourly[sv.peakHours[0]], 1)} sesji według klienta i ${fmtPct(sv.hourly[sv.peakHours[0]], 1)} według serwera. Zły zegar psuje co innego: godzinę i dzień pojedynczych sesji. Sesje tych graczy lądują 1–${SKEW_MAX_H} h obok, a te blisko północy mogą trafić do złego dnia, czyli także do złego okresu przed albo po wdrożeniu.`;
    },
    why: 'Do kolejności zdarzeń w jednej sesji wystarczy czas klienta: przesunięcie jest stałe w całej sesji, więc różnice się zgadzają. Do kalendarza — godzin, dni, okresów przed i po — bierzemy czas serwera: jeden zegar dla wszystkich.',
    formulas: (s) => {
      const k = skewedSessions(s.data);
      return [{ result: term('odsetek sesji z rozjazdem', k / N, fmtPct(k / N, 1)), expr: [term(`sesje z rozjazdem powyżej ${SKEW_LIMIT_MIN} min`, k, fmtInt(k)), '/', term('sesje', N, fmtInt(N))] }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'braki', title: 'Braki',
    what: (s) => {
      const d = s.data, m = missingByHw(d), nonEmpty = report(d, fixesAt(5)).frameMean, t = truthOf(d);
      const parts = m.rows.map((r, k) => `${HW_NAMES[k]} ${fmtPct(m.empty[k] / r, 1)}`);
      return `Kolumna \`sredni_czas_klatki_ms\` ma puste miejsca — to [[brak danych|braki danych]] (missing value). Odsetek pustych w całej tabeli to ${fmtPct(m.totalEmpty / N, 1)} (bez losowania: ${fmtFixed(DEFAULT_CONFIG.miss[0], 2)} × ${fmtFixed(HW_SHARES[0], 2)} + ${fmtFixed(DEFAULT_CONFIG.miss[1], 2)} × ${fmtFixed(HW_SHARES[1], 2)} + ${fmtFixed(DEFAULT_CONFIG.miss[2], 2)} × ${fmtFixed(HW_SHARES[2], 2)} = ${fmtPct(ANCHOR_MISS, 1)}), ale w klasach sprzętu: ${fmtList(parts)}. Średnia z niepustych wynosi ${fmtMs(nonEmpty)}, a prawdziwa średnia wszystkich sesji ${fmtMs(t.frameMean)}: wypadają głównie wolne sesje słabego sprzętu.`;
    },
    why: (s) => `Braki licz zawsze w grupach. Gdy zależą od grupy, średnia z niepustych jest obciążona. Najprostsza poprawka: średnia osobno w każdej klasie sprzętu, ważona udziałem klasy w całej tabeli — ${fmtMs(report(s.data, fixesAt(6)).frameMean)} (bez losowania prawda to ${fmtMs(ANCHOR_FRAME)}). Pomaga tylko wtedy, gdy w obrębie klasy braki są przypadkowe; trudniejsze przypadki: lekcje 14.4–14.5.`,
    formulas: (s) => {
      const m = missingByHw(s.data);
      return [{ result: term('odsetek pustych', m.totalEmpty / N, fmtPct(m.totalEmpty / N, 1)), expr: [term('puste w kolumnie', m.totalEmpty, fmtInt(m.totalEmpty)), '/', term('wszystkie wiersze', N, fmtInt(N))] }, strataFormula(s)];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'wersje', title: 'Mieszanie wersji',
    what: (s) => {
      const d = s.data, m = shownShare(report(d, NO_FIXES).meanShare);
      return `Porównanie „po dacie wdrożenia” zakłada, że od tego dnia każda sesja działa na wersji 1.7. Tymczasem aktualizacje docierają stopniowo: w kolejnych siedmiu dniach nowa wersja ma ${fmtList(d.dayShare.map((v) => fmtPct(v, 0)))} sesji, średnio ${fmtPct(m, 1)} (bez losowania ${fmtPct(ANCHOR_SHARE, 1)}). To [[mieszanie wersji klienta]] (client version mixing), odmiana [[niepełne przyjęcie|niepełnego przyjęcia]]. Efekt widoczny = efekt prawdziwy × średni udział nowej wersji = ${fmtFixed(TRUE_EFFECT, 2)} × ${fmtFixed(m, 3)} = ${fmtMs(TRUE_EFFECT * m)}. Poprawnie: wersja z kolumny \`build\` w rekordzie, nie z kalendarza.`;
    },
    why: (s) => `Etykieta z kalendarza rozcieńcza efekt: w okresie „po” ok. ${fmtPct(1 - shownShare(report(s.data, NO_FIXES).meanShare), 0)} sesji działa jeszcze na starej wersji, która niczego nie zmieniła. Wersja zapisana w rekordzie usuwa to rozcieńczenie — w symulacji, gdzie aktualizacja jest losowa, wraca pełny efekt ${fmtMs(TRUE_EFFECT)}. W prawdziwych danych gracze sami wybierają moment aktualizacji: szybciej aktualizują się aktywniejsi gracze i mocniejszy sprzęt, a czas klatki zależy od sprzętu. Porównanie „sesje na wersji 1.7 kontra sesje na starej wersji” miesza wtedy efekt buildu ze składem grup, więc porównuj w warstwach sprzętu i w tych samych dniach albo sprawdź skład grup (lekcje 11.4 i 11.11).`,
    formulas: (s) => {
      const m = shownShare(report(s.data, NO_FIXES).meanShare);
      return [{ result: term('efekt widoczny po dacie', TRUE_EFFECT * m, fmtMs(TRUE_EFFECT * m), 'efekt'), expr: [term('efekt prawdziwy', TRUE_EFFECT, fmtMs(TRUE_EFFECT)), '×', term('średni udział nowej wersji', m, fmtFixed(m, 3), 'srednia')] }];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'srm', title: 'Proporcje próby',
    what: (s) => {
      const d = s.data, e = half(d), r = report(d, NO_FIXES);
      return `Sampler testu A/B miał dzielić sesje 50 / 50, a podzielił je ${fmtSplit(d.control, d.treatment)}. Sprawdzamy [[niezgodność proporcji próby]]: oczekiwane = ${fmtInt(e)} w każdej grupie, chi-kwadrat = ${fmtInt(Math.abs(d.control - e))} × ${fmtInt(Math.abs(d.control - e))} / ${fmtInt(e)} + ${fmtInt(Math.abs(d.treatment - e))} × ${fmtInt(Math.abs(d.treatment - e))} / ${fmtInt(e)} = ${fmtFixed(r.chi2, 2)}, wartość p = ${fmtP(r.p)}.`;
    },
    why: (s) => srmWhy(report(s.data, NO_FIXES).p),
    formulas: (s) => {
      const d = s.data, e = half(d), r = report(d, NO_FIXES), dc = d.control - e, dt = d.treatment - e;
      return [{ result: term('chi-kwadrat', r.chi2, fmtFixed(r.chi2, 2), 'podzial'), expr: [
        term('różnica w kontrolnej', Math.abs(dc), fmtInt(Math.abs(dc))), '×', term('różnica w kontrolnej', Math.abs(dc), fmtInt(Math.abs(dc))), '/', term('oczekiwane', e, fmtInt(e)), '+',
        term('różnica w testowej', Math.abs(dt), fmtInt(Math.abs(dt))), '×', term('różnica w testowej', Math.abs(dt), fmtInt(Math.abs(dt))), '/', term('oczekiwane', e, fmtInt(e)),
      ] }];
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
  {
    id: 'lista', title: 'Odpowiedź: lista kontrolna',
    what: (s) => {
      const d = s.data, t = truthOf(d), r = report(d, fixesAt(9));
      return `Po poprawkach: ${fmtCount(N, 'sesja', 'sesje', 'sesji')}, awarie ${fmtCrash(t.crashRate)} — build 1.7 nie zwiększył awaryjności, wzrost robiły kopie ponowionych wysyłek. Czas klatki ${fmtMs(r.frameMean)}, liczony w warstwach sprzętu z uwagą o brakach. Efekt buildu ${fmtMs(TRUE_EFFECT)} według wersji z rekordu (w prawdziwych danych — w warstwach sprzętu i tych samych dniach). Test A/B wstrzymany do wyjaśnienia podziału. Lista w tej kolejności: kompletność → duplikaty → ruch testowy → wersja z rekordu → czas serwera → braki w grupach → proporcje próby → wartości niemożliwe i [[wartość odstająca|odstające]].`;
    },
    why: 'Jedna lista do każdej analizy. Najpierw to, co zmienia liczbę wierszy (kompletność, kopie, testy), potem etykiety wierszy (wersja, czas), na końcu to, co liczymy już na czystych wierszach (braki, proporcje, wartości odstające).',
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

const lesson: Lesson<State> = {
  id: '12.11', title: 'Zanim cokolwiek policzysz: co jest nie tak z tą tabelą?', part: 12, level: 'rdzeń', requires: ['5.23', '10.8'], defaultSeed: DEFAULT_SEED_12_11,
  question: (s) => {
    const d = s.data, r = raw(d), p = pp(d);
    return `Poranny raport z wczoraj (siódmy dzień po wdrożeniu buildu 1.7, w trakcie testu A/B) mówi: **${fmtCount(r.sessions, 'sesja', 'sesje', 'sesji')}**, **awarie ${fmtCrash(r.crashRate)}** (zwykle ok. ${fmtPct(ANCHOR_CRASH, 0)}), **średni czas klatki w Arenie ${fmtMs(r.frameMean)}**, szczyt ruchu o ${fmtHours(r.peakHours)} i dziwny pik o ${fmtHour(BOT_HOUR)}, efekt buildu na czas klatki (tydzień po wdrożeniu wobec tygodnia przed) **${fmtMs(r.effect)}**, a sampler testu A/B podzielił sesje **${fmtSplit(d.control, d.treatment)}** przy zamierzonych 50 / 50. Zespół już pisze, że „build 1.7 zwiększył awaryjność o ${fmtCount(p, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}”.

Które z tych liczb są prawdziwe, a które zrobiła jakość danych? I jaką listę sprawdzeń puszczać przed każdą analizą?`;
  },
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
