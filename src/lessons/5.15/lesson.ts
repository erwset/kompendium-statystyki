/** Lekcja 5.15 — Co klatkę czy co czas: zapis co klatkę jako ukryte nierówne szanse i średnia ważona czasem. */
import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARENA_MS, ARENA_S, BASE, DEFAULT_SEED_515, HW_MEAN_ROWS, HW_MEAN_TIME, HW_MS, HW_ROW_SHARE, HW_ROWS_PER_S, HW_ROWS_TOTAL, HW_TIME, type RealCheck,
  SESSION_MIN, SESSION_S, TARAS_MS, TARAS_ROW_MIN, TARAS_S, drawReal, minutesVerdict, rowsPerSecond, stepNo,
} from './model';
import { HW_NAMES, fMean, pct, stepScene, type Phase } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: Phase; real: RealCheck | null }
const setup = (_env: Env): State => ({ phase: 0, real: null });
const view = (s: State): SceneSpec => stepScene(s.phase);

const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const B = BASE;
const rowMin = B.rowShareA * SESSION_MIN; // 2,5 min
const K = fmtInt(1000);
const sec = (ms: number): string => fmtFixed(ms / 1000, 3);
const msTxt = (ms: number): string => fmtNum(ms, 2);
const hwRate = (i: number): string => fmtNum(HW_ROWS_PER_S[i], 2);

export const PREDICT_MIN = '5.15-p-minuty';
export const PREDICT_HW = '5.15-p-sprzet';

const predictMin: PredictTask = {
  kind: 'predykcja', id: PREDICT_MIN, title: 'minuty z udziału wierszy',
  prompt: `Tabela pokazuje numery wierszy: ostatni wiersz Areny i ostatni wiersz sesji. **Ile minut gracz spędził na Tarasie, jeśli policzyć udział wierszy Tarasu × ${fmtInt(SESSION_MIN)} min?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: SESSION_MIN, step: 0.25, format: (v) => `${fmtNum(v, 2)} min` },
  hints: [
    'Potrzebne są dwie liczby z tabeli: ile wierszy ma Taras i ile cała sesja.',
    `Taras zaczyna się na wierszu ${fmtInt(B.rowsA + 1)} i kończy na ${fmtInt(B.rows)}: ma ${fmtInt(B.rowsT)} wierszy.`,
    `udział wierszy × długość sesji = ${fmtInt(B.rowsT)} / ${fmtInt(B.rows)} × ${fmtInt(SESSION_MIN)} = ${fmtNum(TARAS_ROW_MIN, 2)} min`,
  ],
  explanation: 'Liczymy, jaką część wierszy stanowi Taras, i tę część przykładamy do długości sesji.',
  reveal: (answer) => {
    const v = minutesVerdict(Number(answer));
    return {
      truthText: `${fmtNum(TARAS_ROW_MIN, 2)} min`, verdict: v,
      comment: v === 'trafione' ? `Tak liczy analityk: Taras ${fmtNum(TARAS_ROW_MIN, 2)} min, Arena ${fmtNum(rowMin, 2)} min. Liczenie wierszy przesuwa ${fmtNum(TARAS_ROW_MIN - TARAS_S / 60, 2)} min z wolnej Areny na szybki Taras.`
        : Math.abs(Number(answer) - TARAS_S / 60) <= 0.5 ? 'To czas z nagrania. Liczenie wierszy daje więcej, bo na Tarasie jest więcej wierszy na sekundę gry.' : 'Udział wierszy Tarasu to ich liczba podzielona przez liczbę wszystkich wierszy.',
    };
  },
  samples: { correct: TARAS_ROW_MIN, wrong: TARAS_S / 60 },
};

const predictHw: PredictTask = {
  kind: 'predykcja', id: PREDICT_HW, title: 'udział mocnego sprzętu w wierszach',
  prompt: `W Arenie ${fmtList3(HW_TIME.map(pct))} czasu gry przypada na słaby / średni / mocny sprzęt; klatka trwa tam ${fmtList3(HW_MS.map(msTxt))} ms. **Jaki udział wierszy z Areny pochodzi z mocnego sprzętu?**`,
  input: { type: 'choice', options: [
    { id: 'rowny', text: `${pct(HW_TIME[2])}, tyle co udział czasu` },
    { id: 'mniej', text: `mniej niż ${pct(HW_TIME[2])}` },
    { id: 'wiecej', text: `więcej niż ${pct(HW_TIME[2])}` },
  ] },
  hints: ['Pomyśl, który sprzęt robi najwięcej klatek na sekundę.', `Wierszy na sekundę = ${K} / czas klatki; mocny sprzęt ma najkrótszą klatkę.`, `Mocny: ${fmtNum(HW_TIME[2])} × ${K} / ${msTxt(HW_MS[2])} = ${hwRate(2)} wierszy na sekundę gry w Arenie, razem ${fmtNum(HW_ROWS_TOTAL, 2)}; ${hwRate(2)} / ${fmtNum(HW_ROWS_TOTAL, 2)} = ${pct(HW_ROW_SHARE[2])}.`],
  explanation: 'Mocny sprzęt rysuje najwięcej klatek na sekundę, więc każda jego sekunda zostawia najwięcej wierszy.',
  reveal: (answer) => {
    const ok = answer === 'wiecej';
    return { truthText: pct(HW_ROW_SHARE[2]), verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Krótsza klatka to więcej wierszy na sekundę gry.' : `Czas gry to ${pct(HW_TIME[2])}, ale wierszy jest więcej, bo klatka mocnego sprzętu jest najkrótsza (${msTxt(HW_MS[2])} ms).` };
  },
  samples: { correct: 'wiecej', wrong: 'rowny' },
};
function fmtList3(xs: string[]): string { return xs.join(' / '); }

const minutesFormula = (): LiveFormula => ({
  result: T('czas Areny po wierszach [min]', rowMin, fmtNum(rowMin, 2), 'wiersze'),
  expr: [T('wiersze Areny', B.rowsA, fmtInt(B.rowsA), 'arena'), '/', T('wszystkie wiersze', B.rows, fmtInt(B.rows)), '×', T('długość sesji [min]', SESSION_MIN, fmtInt(SESSION_MIN))],
});
const weightedFormula = (): LiveFormula => ({
  result: T('czas w Arenie [s]', B.wTimeA, fmtInt(B.wTimeA), 'czas'),
  expr: [T('wiersze Areny', B.rowsA, fmtInt(B.rowsA), 'arena'), '×', T('czas klatki [s]', ARENA_MS / 1000, sec(ARENA_MS))],
});

const steps: Array<Step<State>> = [
  {
    id: 'tabela', title: 'Tabela co klatkę',
    what: `Tabela \`klatki\` z jednej sesji ma ${fmtInt(B.rows)} wierszy. Kolumny: \`czas\` (chwila klatki; na scenie w sekundach od startu), \`strefa\`, \`czas_klatki_ms\` (czas klatki w ms) i \`fps\` ([[fps|liczba klatek na sekundę]], frames per second, czyli ${K} / czas klatki). To [[zapis co klatkę]] (per-frame logging): wiersz powstaje razem z każdą klatką. Najpierw gracz jest w Arenie, potem przechodzi na Taras.`,
    why: `Tak zapisuje większość silników gier: klatka i tak powstaje, więc wiersz nic nie kosztuje. Wygląda to na pełne dane, bo każda klatka jest w tabeli. W kroku ${stepNo('szansa')} sprawdzimy, czy „każda klatka” znaczy też „każda chwila gry po równo”.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'wiersze', title: 'Liczymy wiersze', predict: predictMin,
    what: `Liczymy wiersze z \`strefa = 'arena'\`: ${fmtInt(B.rowsA)} z ${fmtInt(B.rows)}, czyli ${pct(B.rowShareA)}. Rachunek: udział wierszy × długość sesji = ${fmtInt(B.rowsA)} / ${fmtInt(B.rows)} × ${fmtInt(SESSION_MIN)} = ${fmtNum(rowMin, 2)} min.`,
    why: `To odpowiedź analityka. Rachunek jest poprawny, więc zła może być tylko jego podstawa: założenie, że każdy wiersz to tyle samo czasu gry. Sprawdzimy je w kroku ${stepNo('szansa')}.`,
    formulas: () => [minutesFormula()],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 1.2, lead: 'Liczymy wiersze z Areny.', frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : stepScene(2, ease(t))) },
  },
  {
    id: 'szansa', title: 'Szansa zapisu zależy od miejsca',
    what: `Grzebień pokazuje, ile wierszy powstaje w sekundzie gry. Rachunek: wierszy na sekundę = ${K} / czas klatki: w Arenie ${K} / ${msTxt(ARENA_MS)} = ${fmtNum(rowsPerSecond(ARENA_MS))}, na Tarasie ${K} / ${msTxt(TARAS_MS)} = ${fmtNum(rowsPerSecond(TARAS_MS))}. Sekunda na Tarasie zostawia w tabeli ${krotnie(rowsPerSecond(TARAS_MS) / rowsPerSecond(ARENA_MS))} więcej wierszy niż sekunda w Arenie.`,
    why: `Zapis co klatkę to próbkowanie chwil gry, w którym [[częstość próbkowania]] równa się liczbie klatek na sekundę. Szansa, że dana chwila trafi do tabeli, jest więc proporcjonalna do FPS. Wolne miejsca (ciężkie strefy, słaby sprzęt) mają mniej wierszy, niż wynikałoby z czasu, więc udział wierszy zaniża ich czas.`,
    formulas: () => [
      { result: T('wierszy na sekundę w Arenie', rowsPerSecond(ARENA_MS), fmtNum(rowsPerSecond(ARENA_MS)), 'arena'), expr: [T('ms w sekundzie', 1000, fmtInt(1000)), '/', T('czas klatki w Arenie [ms]', ARENA_MS, msTxt(ARENA_MS))] },
      { result: T('wierszy na sekundę na Tarasie', rowsPerSecond(TARAS_MS), fmtNum(rowsPerSecond(TARAS_MS)), 'taras'), expr: [T('ms w sekundzie', 1000, fmtInt(1000)), '/', T('czas klatki na Tarasie [ms]', TARAS_MS, msTxt(TARAS_MS))] },
    ],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'waga', title: 'Waga = czas trwania klatki',
    what: `Z lekcji 5.9: [[waga]] = 1 / szansa. Szansa zapisu jest proporcjonalna do 1 / czas klatki, więc waga wiersza = jego czas klatki. Rachunek: czas w Arenie = suma czasów klatek w Arenie = ${fmtInt(B.rowsA)} × ${sec(ARENA_MS)} = ${fmtInt(B.wTimeA)} s, czyli ${fmtNum(B.wTimeA / 60, 2)} min. To [[średnia ważona czasem]] (time-weighted average): udział Areny = ${fmtInt(B.wTimeA)} / ${fmtInt(SESSION_S)} = ${pct(B.timeShareA)}.`,
    why: `Projektant ma rację: ${fmtNum(B.wTimeA / 60, 2)} min. Pomarańczowy słupek trafia w kreskę prawdy, bo każdy wiersz wnosi dokładnie tyle czasu, ile trwała jego klatka. Nic nie trzeba szacować: czas klatki jest zapisany w każdym wierszu.`,
    formulas: () => [weightedFormula(), {
      result: T('udział Areny ważony czasem', B.timeShareA, pct(B.timeShareA), 'czas'),
      expr: [T('czas w Arenie [s]', B.wTimeA, fmtInt(B.wTimeA)), '/', T('czas sesji [s]', SESSION_S, fmtInt(SESSION_S))],
    }],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 1.2, lead: 'Każdy wiersz dostaje wagę równą czasowi swojej klatki.', frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : stepScene(4, ease(t))) },
  },
  {
    id: 'srednie', title: 'Dwie średnie czasu klatki',
    what: `Po wierszach: suma czasów / liczba klatek = ${fmtInt(SESSION_S * 1000)} / ${fmtInt(B.rows)} = ${fmtFixed(B.meanMsRows, 2)} ms, czyli „przeciętna klatka”. Ważona czasem: suma (czas klatki × czas klatki) / suma czasów = (${fmtInt(B.rowsA)} × ${msTxt(ARENA_MS)} × ${msTxt(ARENA_MS)} + ${fmtInt(B.rowsT)} × ${msTxt(TARAS_MS)} × ${msTxt(TARAS_MS)}) / ${fmtInt(SESSION_S * 1000)} = ${fmtInt(B.meanMsTime * SESSION_S * 1000)} / ${fmtInt(SESSION_S * 1000)} = ${fmtFixed(B.meanMsTime, 2)} ms, czyli „przeciętna chwila gry”.`,
    why: `Obie średnie są poprawne, ale odpowiadają na inne pytania. „Jak płynnie było w przeciętnej chwili gry?” — ${fMean(B.meanMsTime)}. „Ile klatek na sekundę?” — ${K} / ${fmtFixed(B.meanMsRows, 2)} = ${fmtNum(B.fpsSession, 1)}. Długie klatki zajmują więcej czasu, więc w średniej ważonej czasem liczą się bardziej niż w liczbie wierszy.`,
    formulas: () => [
      { result: T('średni czas klatki po wierszach [ms]', B.meanMsRows, fmtFixed(B.meanMsRows, 2), 'wiersze'), expr: [T('suma czasów klatek [ms]', SESSION_S * 1000, fmtInt(SESSION_S * 1000)), '/', T('liczba klatek', B.rows, fmtInt(B.rows))] },
      { result: T('średni czas klatki ważony czasem [ms]', B.meanMsTime, fmtFixed(B.meanMsTime, 2), 'czas'), expr: [T('suma (czas klatki × czas klatki)', B.meanMsTime * SESSION_S * 1000, fmtInt(B.meanMsTime * SESSION_S * 1000)), '/', T('suma czasów klatek [ms]', SESSION_S * 1000, fmtInt(SESSION_S * 1000))] },
    ],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'sprzet', title: 'Szybkie maszyny mają więcej wierszy', predict: predictHw,
    what: () => {
      const parts = HW_TIME.map((s, i) => `${HW_NAMES[i]} ${fmtNum(s)} × ${K} / ${msTxt(HW_MS[i])} = ${hwRate(i)}`);
      return `Cała Arena, wszyscy gracze: ${fmtList3(HW_TIME.map(pct))} czasu gry na słabym / średnim / mocnym sprzęcie. Wierszy na sekundę gry w Arenie: ${parts.join('; ')}. Razem ${HW_ROWS_PER_S.map((_, i) => hwRate(i)).join(' + ')} = ${fmtNum(HW_ROWS_TOTAL, 2)}. Udział wierszy mocnego = ${hwRate(2)} / ${fmtNum(HW_ROWS_TOTAL, 2)} = ${pct(HW_ROW_SHARE[2])}, słabego tylko ${hwRate(0)} / ${fmtNum(HW_ROWS_TOTAL, 2)} = ${pct(HW_ROW_SHARE[0])}. Średni czas klatki po wierszach: ${K} / ${fmtNum(HW_ROWS_TOTAL, 2)} = ${fmtFixed(HW_MEAN_ROWS, 2)} ms, a ważony czasem: ${fMean(HW_MEAN_TIME)}.`;
    },
    why: (s) => {
      const r = s.real!;
      return `W rachunku powyżej nic nie jest losowane, a udziały i tak się przesuwają: obciążenie siedzi w samym schemacie zapisu. Tabela „przechyla się” ku mocnemu sprzętowi, a średnie po wierszach wychodzą lepsze, niż gracze czują. Na realistycznych trajektoriach (w tym losowaniu ${r.sessions} sesji po ${fmtInt(SESSION_MIN)} min, średni sprzęt, klatki z szumem) Arena ma ${pct(r.rowShare)} wierszy, a ważony czasem udział to ${pct(r.timeShare)} (prawdziwy udział czasu ${pct(r.truthShare)}).`;
    },
    formulas: () => [{
      result: T('udział wierszy mocnego sprzętu', HW_ROW_SHARE[2], pct(HW_ROW_SHARE[2]), 'wiersze'),
      expr: [T('wiersze mocnego na sekundę', HW_ROWS_PER_S[2], hwRate(2)), '/', T('wszystkie wiersze na sekundę', HW_ROWS_TOTAL, fmtNum(HW_ROWS_TOTAL, 2))],
    }],
    apply: (s, env) => ({ ...s, phase: 6, real: drawReal(env) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Gracz był w Arenie ${fmtNum(B.wTimeA / 60, 2)} min (suma czasów klatek), a nie ${fmtNum(rowMin, 2)} min (udział wierszy). Średni czas klatki ${fMean(B.meanMsRows)} to „przeciętna klatka” i daje ${K} / ${fmtFixed(B.meanMsRows, 2)} = ${fmtNum(B.fpsSession, 1)} FPS. Średnia z kolumny \`fps\` (${fmtNum(B.meanFpsRows, 1)}) to jeszcze inna liczba: szybkie klatki są i liczne, i mają wysoki FPS.`,
    why: `Przepis do zapytań na tabeli \`klatki\`: czas w strefach, średnie „na chwilę” i udziały sprzętu liczymy z wagą \`czas_klatki_ms\`, czyli \`SUM(czas_klatki_ms)\` zamiast \`COUNT(*)\`. Druga droga to zapis co czas (np. co 0,1 s): wtedy każdy wiersz to ta sama porcja czasu, a zwykłe liczenie wierszy znów działa (lekcja 5.16).`,
    formulas: () => [minutesFormula(), weightedFormula()],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.15', title: `${fmtNum(rowMin, 2)} minuty czy ${fmtNum(ARENA_S / 60, 2)} minuty w Arenie?`, part: 5, level: 'rdzeń', requires: ['1.13'], defaultSeed: DEFAULT_SEED_515,
  question: `Tabela \`klatki\` ma jeden wiersz na każdą klatkę. Analityk liczy czas gracza w Arenie w ${fmtInt(SESSION_MIN)}-minutowej sesji testowej: udział wierszy Areny × ${fmtInt(SESSION_MIN)} min. Projektant, który oglądał nagranie, upiera się, że ${fmtNum(ARENA_S / 60, 2)} min. Na tej samej tabeli średni [[czas klatki]] (frame time) wychodzi ${fMean(B.meanMsRows)}, a średnia z kolumny \`fps\` — ${fmtNum(B.meanFpsRows, 1)}, choć ${K} / ${fmtFixed(B.meanMsRows, 2)} = ${fmtNum(B.fpsSession, 1)}. **Kto ma rację i skąd te rozjazdy?**`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
