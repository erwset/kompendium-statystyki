import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CHANGE_DAY, CHANGE_HOUR, CRASHES, DAILY, DAYS, DEFAULT_CFG, DEFAULT_SEED_511, HOURLY, HOURLY_LIMIT, KEEP_OTHERS, NIGHT_HOUR, OTHERS, PCT_DIGITS,
  PEAK_HOUR, RATE_AFTER, RATE_BEFORE, SESSIONS, STREAM_SERIES, STREAM_SESSIONS, type Kept, type Series, buildSeries, drawNoise, drawSessionNoise,
  hourText, keptSessions, sessionShares, spanMean, spreadSaved, wordOf,
} from './model';
import { axisMaxFor, dailyScene, hourlyScene, lanesScene, pct } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** phase = numer ostatniego wykonanego kroku (0 = wykres z tabeli przed jakimkolwiek krokiem). */
export interface State { phase: number; series: Series; kept: Kept }

const FACTOR = Math.round(RATE_BEFORE / RATE_AFTER);
const SAVED_NOMINAL = 6_000;
const RESTORED_NOMINAL = 60_000;
export const rateText = (r: number): string => `${fmtNum(r * 100, 1)}%`;
const MARK = { at: CHANGE_DAY - 1 + CHANGE_HOUR / 24, text: `${rateText(RATE_AFTER)} od ${CHANGE_DAY} listopada, ${hourText(CHANGE_HOUR)}` };
const W_BEFORE = 1 / RATE_BEFORE;
const W_AFTER = 1 / RATE_AFTER;
const D_BEFORE = CHANGE_DAY - 1;
const D_AFTER = CHANGE_DAY + 1;

const setup = (env: Env): State => ({
  phase: 0,
  series: buildSeries(drawNoise(env.rng(STREAM_SERIES)), DEFAULT_CFG),
  kept: keptSessions(drawSessionNoise(env.rng(STREAM_SESSIONS)), KEEP_OTHERS, 'koniec'),
});

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const savedAxis = (s: Series): number => axisMaxFor(s.saved, SAVED_NOMINAL);
const restoredAxis = (s: Series): number => axisMaxFor([...s.restored, ...s.truth], RESTORED_NOMINAL);
const stutters = (n: number): string => fmtCount(n, 'przycięcie', 'przycięcia', 'przycięć');
const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const NAMES = { saved: 'zapisane w tabeli', restored: 'odtworzone z wag', truth: `prawda: ${fmtInt(DAILY)}` };

/** Średnie dzienne zapisanych przed zmianą (dni 1–13) i po niej (dni 15–28) oraz iloraz z pokazanych liczb całkowitych. */
function savedLevels(s: Series): { before: number; after: number; ratio: number } {
  const before = Math.round(spanMean(s.saved, 1, D_BEFORE));
  const after = Math.round(spanMean(s.saved, D_AFTER, DAYS));
  return { before, after, ratio: after / before };
}

function view(s: State): SceneSpec {
  const sr = s.series;
  if (s.phase === 3) return hourlyScene();
  if (s.phase === 4) {
    const sh = sessionShares(s.kept);
    return lanesScene(s.kept, false, `odsetek awarii w tabeli: ${pct(sh.naive)}`, 'Niebieski pas to wszystkie sesje, pomarańczowy to sesje, które zostały w tabeli.');
  }
  if (s.phase <= 1) {
    return dailyScene({
      axisMax: savedAxis(sr), axisTitle: 'zapisane przycięcia na dzień', saved: sr.saved, names: { saved: NAMES.saved },
      marker: s.phase === 1 ? MARK : undefined,
      caption: s.phase === 0 ? 'Wykres z tabeli: punkt to liczba przycięć zapisanych w jednym dniu.' : 'Pionowa kreska to chwila zmiany częstości zapisu.',
    });
  }
  return dailyScene({
    axisMax: restoredAxis(sr), axisTitle: 'przycięcia na dzień', saved: sr.saved, restored: sr.restored, truth: sr.truth, names: NAMES, marker: MARK,
    overlays: s.phase === 5 ? [{
      kind: 'table', id: 'rekord', title: 'co zapisać przy każdym rekordzie', placement: 'bottom', columns: ['po co', 'przykład'],
      rows: [
        { header: 'szansa wylosowania', cells: [{ text: 'odwraca próbkowanie' }, { text: `${fmtNum(RATE_AFTER, 2)}, nie „profil oszczędny”` }] },
        { header: 'wersja samplera', cells: [{ text: 'pokazuje, którą zmianę przeszedł rekord' }, { text: 'sampler-2' }] },
        { header: 'liczba zdarzeń w oknie', cells: [{ text: 'daje szansę przy limicie' }, { text: `${fmtInt(HOURLY[PEAK_HOUR].traffic)} w godzinie ${hourText(PEAK_HOUR)}` }] },
      ],
    }] : undefined,
    caption: s.phase === 2 ? 'Pomarańczowa seria jest płaska: zmiana częstości przestała udawać zmianę w Stacji.' : 'Odtworzone przycięcia dzienne leżą przy prawdzie przez cały okres.',
  });
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_CAUSE = '5.11-p-przyczyna';
export const PREDICT_SHARE = '5.11-p-odsetek';

const CAUSE_OPTIONS = [
  { id: 'poprawka', text: `poprawka buildu zmniejszyła przycięcia ${wordOf(FACTOR)} razy` },
  { id: 'sampler', text: 'zmieniono częstość zapisu danych' },
  { id: 'klienci', text: 'część klientów przestała wysyłać dane' },
];

const predictCause: PredictTask = {
  kind: 'predykcja', id: PREDICT_CAUSE, title: 'co się stało z wykresem',
  prompt: `Wykres stał na ok. ${fmtInt(DAILY * RATE_BEFORE)} przycięć dziennie, a po ${CHANGE_DAY} listopada stoi na ok. ${fmtInt(DAILY * RATE_AFTER)}. **Co najpewniej się stało ${CHANGE_DAY} listopada?** Wybierz jedną odpowiedź.`,
  input: { type: 'choice', options: CAUSE_OPTIONS },
  hints: [
    'Porównaj, jak wygląda spadek po poprawce, która dociera do graczy stopniowo, a jak po zmianie ustawienia, które działa w jednej chwili.',
    'Poprawka buildu działa tylko tam, gdzie gracze ją mają. Zmiana sposobu zapisu działa na wszystkich naraz i o ten sam ułamek.',
    `Spadek na wykresie jest skokiem w jednej chwili i to o stały ułamek, czyli ${fmtNum(RATE_AFTER / RATE_BEFORE)} wcześniejszego poziomu. Tak wygląda zmiana pomiaru, a nie zmiana w Stacji.`,
  ],
  explanation: 'Spadek jest skokiem w jednej chwili o stały ułamek, w całej Stacji naraz. To podpis zmiany pomiaru. Dowód daje dopiero seria odtworzona z szans zapisanych przy rekordach: jeśli po przeliczeniu wykres jest płaski, Stacja się nie zmieniła.',
  reveal: (answer) => {
    const ok = answer === 'sampler';
    const comment = ok
      ? 'Najpewniej tak, ale dowód dopiero w następnym kroku: seria odtworzona z szans zapisanych przy rekordach. Spadek w jednej chwili, o stały ułamek, we wszystkich strefach naraz to podpis zmiany pomiaru.'
      : answer === 'poprawka'
        ? 'Poprawka zmienia Stację w tempie wdrożenia, a nie w jednej chwili i nie dokładnie o stały ułamek. Skok o stały ułamek to raczej zmiana sposobu zapisu.'
        : 'Gdyby część klientów milkła, ubytek zależałby od tego, którzy klienci to są, i rzadko wypadłby dokładnie o stały ułamek. Stały ułamek w jednej chwili pasuje do zmiany częstości zapisu.';
    return { truthText: 'najpewniej zmieniono częstość zapisu', verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'sampler', wrong: 'poprawka' },
};

/** Ocena odsetka awarii bez wag: trafione do 2 punktów procentowych, blisko do 6; „15%” (odsetek wśród wszystkich sesji) zawsze daleko. */
export function shareVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - truth);
  if (Math.abs(guess - 100 * (CRASHES / SESSIONS)) <= d) return 'daleko';
  return d <= 2 ? 'trafione' : d <= 6 ? 'blisko' : 'daleko';
}

const SAMPLE_SHARE = Math.round(sessionShares(setup(makeEnv(DEFAULT_SEED_511, {})).kept).naive * 100);   // samples liczone, nie wpisane
const predictShare: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHARE, title: 'odsetek awarii bez wag',
  prompt: `Z ${fmtInt(SESSIONS)} sesji dnia ${fmtInt(CRASHES)} skończyło się awarią. Sampler po zakończeniu każdej sesji zostawia w tabeli wszystkie sesje z awarią i ${fmtPct(KEEP_OTHERS)} pozostałych. **Jaki odsetek sesji z awarią pokaże ta tabela, jeśli policzymy go bez wag?**`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Zastanów się, które sesje sampler zostawia wszystkie, a które tylko w małej części.',
    `Sesji z awarią w tabeli jest tyle, ile było w dniu. Pozostałych jest ${fmtPct(KEEP_OTHERS)} z ich liczby.`,
    `Z ${fmtInt(OTHERS)} sesji bez awarii zostaje ok. ${fmtInt(OTHERS * KEEP_OTHERS)}. Odsetek = ${fmtInt(CRASHES)} / (${fmtInt(CRASHES)} + ok. ${fmtInt(OTHERS * KEEP_OTHERS)}).`,
  ],
  explanation: 'Awarie zostają wszystkie, a reszta tylko w małej części, więc w tabeli awarii jest zdecydowanie więcej niż naprawdę.',
  reveal: (answer, state) => {
    const k = (state as State).kept, sh = sessionShares(k), truth = sh.naive * 100, v = shareVerdict(Number(answer), truth);
    const comment = v === 'trafione'
      ? 'Dobrze. Sampler zostawia wszystkie awarie, więc w tabeli stanowią większość.'
      : Math.abs(Number(answer) - 100 * sh.truth) <= Math.abs(Number(answer) - truth)
        ? 'To prawie prawdziwy odsetek awarii wśród wszystkich sesji. Tu sampler patrzy na wynik sesji i zostawia awarie wszystkie, więc tabela pokazuje ich znacznie więcej.'
        : 'Sampler zostawia wszystkie sesje z awarią i tylko małą część pozostałych, więc awarii w tabeli jest zdecydowanie więcej niż naprawdę.';
    return { truthText: `${fmtFixed(truth, PCT_DIGITS)}% (w tym losowaniu)`, verdict: v, comment };
  },
  samples: { correct: SAMPLE_SHARE, wrong: 15 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'wykres', title: 'Wykres spadł', predict: predictCause,
    what: (s) => {
      const lv = savedLevels(s.series), d14 = s.series.saved[CHANGE_DAY - 1];
      return `Zaznaczamy chwilę skoku. Do ${D_BEFORE} listopada tabela notowała średnio ${stutters(lv.before)} dziennie, od ${D_AFTER} listopada średnio ${stutters(lv.after)}: ${fmtInt(lv.after)} / ${fmtInt(lv.before)} = ${fmtFixed(lv.ratio, 2)}. To bliskie stosunkowi częstości zapisu: ${fmtNum(RATE_AFTER, 2)} / ${fmtNum(RATE_BEFORE, 1)} = ${fmtNum(RATE_AFTER / RATE_BEFORE, 1)}. Dzień ${CHANGE_DAY} leży pośrodku (${fmtInt(d14)}), bo zmiana wypadła w jego trakcie. Rejestr zmian zespołu infrastruktury potwierdza: ${CHANGE_DAY} listopada o ${hourText(CHANGE_HOUR)} częstość zapisu spadła z ${rateText(RATE_BEFORE)} do ${rateText(RATE_AFTER)}.`;
    },
    why: 'Skok w jednej chwili, o stały ułamek i we wszystkich strefach naraz to podpis zmiany pomiaru, a nie zmiany w Stacji (w prawdziwej tabeli sprawdź jeszcze podział na strefy i klasy sprzętu). To tylko mocna poszlaka. Dowód da dopiero seria odtworzona z szans zapisanych przy rekordach, w następnym kroku.',
    formulas: (s) => {
      const lv = savedLevels(s.series);
      return [{
        result: term('iloraz średnich', lv.ratio, fmtFixed(lv.ratio, 2)),
        expr: [term(`zapisane dziennie od ${D_AFTER} listopada`, lv.after, fmtInt(lv.after), 'zapisane'), '/', term(`zapisane dziennie do ${D_BEFORE} listopada`, lv.before, fmtInt(lv.before), 'zapisane')],
        note: 'Średnia z dni sprzed zmiany i z dni po niej.',
      }];
    },
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'wagi', title: 'Wagi z rekordu',
    what: (s) => {
      const sr = s.series, s13 = sr.saved[D_BEFORE - 1], s15 = sr.saved[D_AFTER - 1];
      return `Każdy wiersz tabeli ma kolumnę z szansą zapisu: ${fmtNum(RATE_BEFORE, 1)} przed zmianą i ${fmtNum(RATE_AFTER, 2)} po niej. To [[szansa wylosowania]] wiersza, a jego [[waga]] to 1 / szansa, czyli ${fmtNum(W_BEFORE)} i ${fmtNum(W_AFTER)}. Taki schemat, w którym szansa zapisu zmienia się w czasie, to [[próbkowanie adaptacyjne]] (adaptive sampling). Dzień ${D_BEFORE}: ${fmtInt(s13)} × ${fmtNum(W_BEFORE)} = ${fmtInt(Math.round(s13 * W_BEFORE))} przycięć, dzień ${D_AFTER}: ${fmtInt(s15)} × ${fmtNum(W_AFTER)} = ${fmtInt(Math.round(s15 * W_AFTER))}. Pomarańczowa seria jest płaska, a przerywana linia to prawda znana generatorowi: ${fmtInt(DAILY)} dziennie.`;
    },
    why: () => {
      const r = spreadFormulas();
      return `Zmiana częstości przestała udawać zmianę w Stacji. Cena: po zmianie zostaje mniej rekordów, a każdy zastępuje ${fmtNum(W_AFTER)} przycięć, więc dzień skacze ${krotnie(r.after / r.before)} mocniej (typowy rozrzut dnia ${fmtInt(r.before)} przed zmianą, ${fmtInt(r.after)} po niej). Mniej danych to większy szum dnia.`;
    },
    formulas: (s) => {
      const sr = s.series, s13 = sr.saved[D_BEFORE - 1], s15 = sr.saved[D_AFTER - 1], r = spreadFormulas();
      return [
        {
          result: term(`odtworzone, dzień ${D_BEFORE}`, s13 * W_BEFORE, fmtInt(Math.round(s13 * W_BEFORE)), 'odtworzone'),
          expr: [term(`zapisane, dzień ${D_BEFORE}`, s13, fmtInt(s13), 'zapisane'), '×', term('waga (1 / szansa przed zmianą)', W_BEFORE, fmtNum(W_BEFORE))],
        },
        {
          result: term(`odtworzone, dzień ${D_AFTER}`, s15 * W_AFTER, fmtInt(Math.round(s15 * W_AFTER)), 'odtworzone'),
          expr: [term(`zapisane, dzień ${D_AFTER}`, s15, fmtInt(s15), 'zapisane'), '×', term('waga (1 / szansa po zmianie)', W_AFTER, fmtNum(W_AFTER))],
        },
        {
          result: term('typowy rozrzut odtworzonego dnia przed zmianą', r.before, fmtInt(r.before)),
          expr: [term('typowy rozrzut zapisanych przed zmianą', r.savedBefore, fmtFixed(r.savedBefore, 2)), '×', term('waga przed zmianą', W_BEFORE, fmtNum(W_BEFORE))],
          note: 'Typowy rozrzut zapisanych w ciągu doby to pierwiastek z (przycięcia dnia × szansa × (1 − szansa)).',
        },
        {
          result: term('typowy rozrzut odtworzonego dnia po zmianie', r.after, fmtInt(r.after)),
          expr: [term('typowy rozrzut zapisanych po zmianie', r.savedAfter, fmtFixed(r.savedAfter, 2)), '×', term('waga po zmianie', W_AFTER, fmtNum(W_AFTER))],
        },
      ];
    },
    animate: {
      duration: 2.5, lead: 'Zmieniamy skalę wykresu i dopisujemy serię policzoną z szans zapisanych przy rekordach.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const e = ease(t), a = savedAxis(next.series), b = restoredAxis(next.series), sr = next.series;
        return dailyScene({
          axisMax: a * (b / a) ** e, axisTitle: 'przycięcia na dzień', saved: sr.saved, restored: sr.saved.map((v, i) => v + (sr.restored[i] - v) * e),
          truth: sr.truth, truthOpacity: e, names: NAMES, marker: MARK, caption: 'Skala wykresu rośnie, a pomarańczowa seria rośnie do wartości z wag.',
        });
      },
    },
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'limit', title: 'Limit przy dużym ruchu',
    what: () => {
      const peak = HOURLY[PEAK_HOUR], night = HOURLY[NIGHT_HOUR];
      return `Przełączamy wykres na godziny jednego dnia, w którym obowiązuje [[limit zapisu]] (rate limiting): najwyżej ${fmtInt(HOURLY_LIMIT)} przycięć na godzinę. Gdy przycięć jest więcej, sampler zostawia z nich losowe ${fmtInt(HOURLY_LIMIT)} (zbiornik z lekcji 4.15), więc każde przycięcie tej godziny ma tę samą szansę zapisu. O ${hourText(PEAK_HOUR)} przyszło ${fmtInt(peak.traffic)}, więc szansa tej godziny = ${fmtInt(peak.saved)} / ${fmtInt(peak.traffic)} = ${fmtNum(1 / peak.weight, 2)}, a waga = ${fmtInt(peak.traffic)} / ${fmtInt(peak.saved)} = ${fmtNum(peak.weight)}. O ${hourText(NIGHT_HOUR)} przyszło tylko ${fmtInt(night.traffic)} i zapisano wszystkie: waga ${fmtNum(night.weight)}.`;
    },
    why: () => {
      const peak = HOURLY[PEAK_HOUR], night = HOURLY[NIGHT_HOUR];
      return `Bez wag szczyt wygląda na ${krotnie(peak.saved / night.saved)} wyższy od nocy (${fmtInt(peak.saved)} / ${fmtInt(night.saved)} = ${fmtNum(peak.saved / night.saved)}), z wagami na ${krotnie(peak.restored / night.restored)} (${fmtInt(peak.restored)} / ${fmtInt(night.restored)} = ${fmtNum(peak.restored / night.restored)}). Limit spłaszcza dokładnie te godziny, które najbardziej nas obchodzą. Szansę znamy dopiero po zamknięciu godziny (zbiornik zostawia dokładnie tyle rekordów, ile wynosi limit), więc sampler musi dopisać ją do rekordów. Losowanie jest tu konieczne: gdyby sampler zapisywał po prostu pierwsze ${fmtInt(HOURLY_LIMIT)} przycięć godziny, późniejsze miałyby szansę zero, a waga naprawiłaby tylko liczbę przycięć w godzinie. Strefy, czasy klatki i rozkład w obrębie godziny byłyby przesunięte w stronę jej początku.`;
    },
    formulas: () => {
      const peak = HOURLY[PEAK_HOUR], night = HOURLY[NIGHT_HOUR];
      return [
        { result: term(`szansa godziny ${hourText(PEAK_HOUR)}`, peak.saved / peak.traffic, fmtNum(peak.saved / peak.traffic, 2)), expr: [term('zapisane w godzinie', peak.saved, fmtInt(peak.saved), 'zapisane'), '/', term('przyszłe w godzinie', peak.traffic, fmtInt(peak.traffic))] },
        { result: term(`odtworzone o ${hourText(PEAK_HOUR)}`, peak.restored, fmtInt(peak.restored), 'odtworzone'), expr: [term('zapisane w godzinie', peak.saved, fmtInt(peak.saved), 'zapisane'), '×', term('waga godziny', peak.weight, fmtNum(peak.weight))] },
        { result: term('szczyt do nocy bez wag', peak.saved / night.saved, fmtNum(peak.saved / night.saved)), expr: [term(`zapisane o ${hourText(PEAK_HOUR)}`, peak.saved, fmtInt(peak.saved), 'zapisane'), '/', term(`zapisane o ${hourText(NIGHT_HOUR)}`, night.saved, fmtInt(night.saved), 'zapisane')] },
        { result: term('szczyt do nocy z wagami', peak.restored / night.restored, fmtNum(peak.restored / night.restored)), expr: [term(`odtworzone o ${hourText(PEAK_HOUR)}`, peak.restored, fmtInt(peak.restored), 'odtworzone'), '/', term(`odtworzone o ${hourText(NIGHT_HOUR)}`, night.restored, fmtInt(night.restored), 'odtworzone')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'slad', title: 'Decyzja na początku czy na końcu śladu', predict: predictShare,
    what: (s) => {
      const k = s.kept, rows = k.crash + k.others, sh = sessionShares(k);
      return `[[ślad]] (trace) to wszystkie rekordy jednej sesji. Gdy sampler decyduje [[decyzja na początku śladu|na początku śladu]] (head-based sampling), losuje sesję w chwili startu, np. przez [[próbkowanie przez skrót]] z lekcji 5.5. Nie zna wtedy wyniku, więc każda sesja ma tę samą szansę, a odsetek awarii w tabeli wychodzi bliski prawdziwemu (${pct(sh.truth)}). Gdy decyduje [[decyzja na końcu śladu|na końcu śladu]] (tail-based sampling), zna wynik i zostawia wszystkie ${fmtInt(CRASHES)} sesji z awarią oraz ${fmtPct(KEEP_OTHERS)} pozostałych. W tym losowaniu z ${fmtInt(OTHERS)} sesji bez awarii ${verbFor(k.others, 'została', 'zostały', 'zostało')} ${fmtInt(k.others)}:${fmtInt(k.crash)} + ${fmtInt(k.others)} = ${sessions(rows)} w tabeli, a odsetek awarii bez wag wynosi ${fmtInt(k.crash)} / ${fmtInt(rows)} = ${pct(sh.naive)}.`;
    },
    why: (s) => {
      const k = s.kept, sh = sessionShares(k), est = Math.round(k.others * k.wOthers), total = k.crash + est;
      return `Decyzja zależna od wyniku to nadpróbkowanie z lekcji 5.10: bezpieczne tylko z zapisaną szansą. Sesje z awarią ważą ${fmtNum(k.wCrash)}, pozostałe ${fmtNum(k.wOthers)} (= 1 / ${fmtNum(KEEP_OTHERS, 2)}), więc pozostałych jest w przeliczeniu ${fmtInt(k.others)} × ${fmtNum(k.wOthers)} = ${fmtInt(est)}. Razem ${fmtInt(k.crash)} + ${fmtInt(est)} = ${sessions(total)}, a odsetek awarii z wagami: ${fmtInt(k.crash)} / ${fmtInt(total)} = ${pct(sh.weighted)}. Prawdziwy odsetek to ${pct(sh.truth)}; różnica to zwykły błąd próby sesji bez awarii.`;
    },
    formulas: (s) => {
      const k = s.kept, sh = sessionShares(k), rows = k.crash + k.others, est = Math.round(k.others * k.wOthers), total = k.crash + est;
      return [
        { result: term('odsetek awarii bez wag', sh.naive, pct(sh.naive), 'tabela'), expr: [term('sesje z awarią w tabeli', k.crash, fmtInt(k.crash)), '/', term('wszystkie sesje w tabeli', rows, fmtInt(rows))] },
        { result: term('odsetek awarii z wagami', sh.weighted, pct(sh.weighted), 'tabela'), expr: [term('sesje z awarią z wag', k.crash, fmtInt(k.crash)), '/', term('wszystkie sesje z wag', total, fmtInt(total))], note: 'Sesje z awarią ważą 1, pozostałe 1 / szansa zachowania.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'zapis', title: 'Jak zapisywać',
    what: 'Wracamy do wykresu dni i patrzymy, co musi być zapisane przy każdym rekordzie (tabela u dołu): szansa wylosowania jako liczba, wersja samplera i przy limicie liczba zdarzeń w oknie.',
    why: 'Każda przyszła zmiana będzie odwracalna jednym zapytaniem z sumą 1 / szansa. Nazwa konfiguracji nie wystarczy: dokumentacja nie powie, ile wynosiła szansa rekordu z godziny zmiany, a przy limicie szansę zna się dopiero po zamknięciu okna.',
    formulas: (s) => {
      const sr = s.series, before = sr.splitBefore * W_BEFORE, after = sr.splitAfter * W_AFTER;
      return [{
        result: term(`odtworzone, dzień ${CHANGE_DAY}`, before + after, fmtInt(Math.round(before + after)), 'odtworzone'),
        expr: [
          term(`zapisane w dniu ${CHANGE_DAY} przed zmianą`, sr.splitBefore, fmtInt(sr.splitBefore), 'zapisane'), '×', term('waga przed zmianą', W_BEFORE, fmtNum(W_BEFORE)), '+',
          term(`zapisane w dniu ${CHANGE_DAY} po zmianie`, sr.splitAfter, fmtInt(sr.splitAfter), 'zapisane'), '×', term('waga po zmianie', W_AFTER, fmtNum(W_AFTER)),
        ],
        note: 'Szansa pochodzi z rekordu, więc dzień zmiany liczy się poprawnie bez znajomości ustawień.',
      }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const total = Math.round(s.series.restored.reduce((a, b) => a + b, 0)), mean = Math.round(total / DAYS);
      return `Naprawiamy wykres, sumując wagi z rekordów: ${fmtInt(total)} / ${fmtInt(DAYS)} = ${stutters(mean)} dziennie w całym okresie, bez skoku ${CHANGE_DAY} listopada. Prawda to ${fmtInt(DAILY)}.`;
    },
    why: `Wniosek dla zespołu silnika: poprawki w danych nie widać, przycięć jest tyle samo co przed ${CHANGE_DAY} listopada. Reguła dla infrastruktury: każda zmiana częstości zapisu wymaga szansy zapisanej przy rekordzie, wtedy nie udaje zmiany w Stacji. To samo dotyczy zmian prawdziwych (lekcja 11.7): tylko seria z wag je pokaże.`,
    formulas: (s) => {
      const total = Math.round(s.series.restored.reduce((a, b) => a + b, 0)), mean = Math.round(total / DAYS);
      return [{ result: term('odtworzone dziennie', mean, fmtInt(mean), 'odtworzone'), expr: [term(`odtworzone w ${DAYS} dniach`, total, fmtInt(total), 'odtworzone'), '/', term('liczba dni', DAYS, fmtInt(DAYS))] }];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

/** Typowy rozrzut dnia (z pokazanych setnych): zapisanych i odtworzonej liczby, przed zmianą i po niej. */
function spreadFormulas(): { savedBefore: number; savedAfter: number; before: number; after: number } {
  const r2 = (x: number): number => Math.round(x * 100) / 100;
  const savedBefore = r2(spreadSaved(DAILY, RATE_BEFORE)), savedAfter = r2(spreadSaved(DAILY, RATE_AFTER));
  return { savedBefore, savedAfter, before: savedBefore * W_BEFORE, after: savedAfter * W_AFTER };
}

const lesson: Lesson<State> = {
  id: '5.11', title: `Przycięć ubyło ${wordOf(FACTOR)} razy — poprawka czy sampler?`, part: 5, level: 'pogłębienie', requires: ['5.9'], defaultSeed: DEFAULT_SEED_511,
  question: `Wykres „przycięcia na dzień” z tabeli próbkowanej stał do ${D_BEFORE} listopada na ok. ${fmtInt(DAILY * RATE_BEFORE)}, a od ${D_AFTER} listopada stoi na ok. ${fmtInt(DAILY * RATE_AFTER)}. Zespół silnika już ogłasza sukces. Jak sprawdzić, czy przycięć naprawdę ubyło — i jak zapisywać dane, żeby taka zmiana nigdy więcej nie udawała zmiany w Stacji?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
