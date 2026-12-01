import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { mean, sd, sum } from '../../stats/describe';
import { tQuantile } from '../../stats/dist';
import { PAIR_R, STREAM_TASK, TASK2, type World, ZONES_POST, ZONES_PRE, analysis, drawWorld, formulaTruth, round, welchInterval } from './model';
import { CAM, leftActors } from './scene';

// ── zadanie 1: o ile zawęził się przedział ──
const R2 = PAIR_R * PAIR_R, KEEP = Math.sqrt(1 - R2);
const z1: NumericTask = {
  kind: 'liczbowe', id: '11.13-z1', title: 'O ile węższy przedział', unit: '%',
  prompt: `Korelacja tygodnia przed i tygodnia po dla tych samych graczy wynosi ${fmtNum(PAIR_R)}. **O ile procent węższy będzie przedział po korekcie pomiarem sprzed zmiany (CUPED) niż bez niej?**`,
  answer: (1 - KEEP) * 100, tolerance: 0.5, answerText: `${fmtNum((1 - KEEP) * 100, 1)}%`,
  mistakes: [
    { value: R2 * 100, message: 'To ubytek wariancji (korelacja²), a pytanie dotyczy szerokości przedziału, która zależy od pierwiastka.' },
    { value: (1 - Math.sqrt(1 - PAIR_R)) * 100, message: 'To wzór par przed/po, √(1 − korelacja). Korekta zostawia √(1 − korelacja²) szerokości.' },
    { value: KEEP * 100, message: 'To szerokość po korekcie jako część szerokości bez korekty. Pytanie jest o to, ile ubyło.' },
  ],
  hints: [
    'Szerokość po korekcie to szerokość bez korekty pomnożona przez √(1 − korelacja²).',
    `1 − ${fmtNum(PAIR_R)}² = 1 − ${fmtNum(R2, 2)} = ${fmtNum(1 - R2, 2)}; zostaje pierwiastek z tego.`,
    `√${fmtNum(1 - R2, 2)} = ${fmtNum(KEEP, 2)}, więc zawężenie = 1 − ${fmtNum(KEEP, 2)} = ${fmtNum(1 - KEEP, 2)}, czyli ${fmtNum((1 - KEEP) * 100, 1)}%.`,
  ],
  solution: [
    `szerokość po / szerokość przed = √(1 − korelacja²) = √(1 − ${fmtNum(R2, 2)}) = √${fmtNum(1 - R2, 2)} = ${fmtNum(KEEP, 2)}`,
    `zawężenie = 1 − ${fmtNum(KEEP, 2)} = ${fmtNum(1 - KEEP, 2)} = ${fmtNum((1 - KEEP) * 100, 1)}%`,
  ],
  explanation: `Korekta usuwa ${fmtNum(R2 * 100)}% wariancji, ale szerokość przedziału zależy od pierwiastka z wariancji, więc maleje tylko o ${fmtNum((1 - KEEP) * 100, 1)}%.`,
  samples: { correct: '40', wrong: '64' },
};

// ── zadanie 2: czy korekta mocno zawęzi przedział (słaba korelacja) ──
const T2F = formulaTruth(TASK2), T2_FORMULA = (1 - T2F.cupedRatio) * 100;
const t2demo: Demo<{ w: World }> = {
  params: [],
  init: (env) => ({ w: drawWorld(env.rng(STREAM_TASK), TASK2) }),
  view: (s) => ({ camera: CAM, actors: leftActors(s.w, 0, 0), caption: `Rozrzut między graczami ${fmtNum(TASK2.between)} ms, szum tygodnia ${fmtNum(TASK2.week)} ms.` }),
};
export const t2Truth = (w: World): number => { const a = analysis(w); return (1 - (a.D.hi - a.D.lo) / (a.C.hi - a.C.lo)) * 100; };
export function t2Verdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  return d <= 5 ? 'trafione' : d <= 12 ? 'blisko' : 'daleko';
}
const z2: PredictTask = {
  kind: 'predykcja', id: '11.13-z2', title: 'Korekta przy słabej korelacji',
  prompt: `Piaskownica: przydział losowy, rozrzut między graczami ${fmtNum(TASK2.between)} ms, szum tygodnia ${fmtNum(TASK2.week)} ms i szum pomiaru sprzed zmiany ${fmtNum(TASK2.pre)} ms, ${fmtInt(TASK2.n)} graczy. **Czy korekta pomiarem sprzed zmiany mocno zawęzi przedział?** Ustaw, o ile procent będzie węższy.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    `Pomyśl: gracze różnią się tylko o ok. ${fmtNum(TASK2.between)} ms, a każdy tydzień dokłada szum ok. ${fmtNum(TASK2.week)} ms. Czy tydzień 1 może wtedy dobrze przewidywać tydzień 2?`,
    'Gdy oba tygodnie mają ten sam szum: korelacja = rozrzut graczy² / (rozrzut graczy² + szum²).',
    `korelacja = ${fmtNum(TASK2.between ** 2)} / (${fmtNum(TASK2.between ** 2)} + ${fmtNum(TASK2.week ** 2)}) = ${fmtNum(T2F.r, 2)}; zawężenie = 1 − √(1 − ${fmtNum(T2F.r, 2)}²) = ok. ${fmtNum(T2_FORMULA, 1)}%.`,
  ],
  explanation: 'Korekta pomaga tylko tyle, ile tydzień przed przewiduje tydzień po. Gdy gracze różnią się mało, a tygodnie są głośne, korelacja jest mała i przedział prawie się nie zmienia.',
  demo: t2demo,
  reveal: (answer, state) => {
    const truth = t2Truth((state as { w: World }).w), v = t2Verdict(Number(answer), truth);
    const comment = v === 'trafione' ? 'Tak: chmura jest okrągła, więc tydzień 1 prawie nic nie mówi o tygodniu 2.'
      : Number(answer) >= 40 ? `Tak jak w lekcji? Tam korelacja wynosiła ok. ${fmtNum(formulaTruth().r, 1)}. Tu chmura jest okrągła: korekta pomaga tylko tyle, ile tydzień przed przewiduje tydzień po.`
        : 'Blisko kierunku, ale korelacja jest tu tak mała, że zawężenie jest prawie zerowe.';
    return { truthText: `${fmtNum(truth, 1)}% w tym losowaniu (ze wzoru ${fmtNum(T2_FORMULA, 1)}%)`, verdict: v, comment };
  },
  samples: { correct: 1, wrong: 55 },
};

// ── zadanie 3: strefy przed / po ──
const DIFFS = ZONES_POST.map((v, i) => round(v - ZONES_PRE[i], 1)), D_MEAN = mean(DIFFS), D_SUM = sum(DIFFS);
const D_SE4 = round(sd(DIFFS, 1) / Math.sqrt(DIFFS.length), 4), T5 = round(tQuantile(0.975, DIFFS.length - 1), 2), D_HALF = round(T5 * D_SE4, 2);
const RAW3 = welchInterval([...ZONES_PRE], [...ZONES_POST]);
const chain = (xs: number[]): string => xs.map((v, i) => (i === 0 ? fmtNum(v) : `${v < 0 ? '−' : '+'} ${fmtNum(Math.abs(v))}`)).join(' ');
const pairsText = ZONES_PRE.map((v, i) => `${fmtFixed(v, 1)} / ${fmtFixed(ZONES_POST[i], 1)}`).join('; ');
const z3: NumericTask = {
  kind: 'liczbowe', id: '11.13-z3', title: 'Średnia zmiana na strefie', unit: 'ms',
  prompt: `${fmtInt(DIFFS.length)} stref, czas klatki przed / po nowym sterowniku (ms): ${pairsText}. **Ile wynosi średnia różnica po − przed (ms)?**`,
  answer: D_MEAN, tolerance: 0.005, answerText: `${fmtFixed(D_MEAN, 2)} ms`,
  mistakes: [
    { value: -D_MEAN, message: 'Znak jest odwrócony: to przed − po. Pytanie dotyczy po − przed.' },
    { value: D_SUM, message: 'To suma różnic. Brakuje dzielenia przez liczbę stref.' },
  ],
  hints: [
    'Policz różnicę po − przed dla każdej strefy osobno.',
    `Różnice: ${DIFFS.map((d) => fmtNum(d)).join('; ')}.`,
    `suma różnic = ${chain(DIFFS)} = ${fmtNum(D_SUM, 1)}; średnia = ${fmtNum(D_SUM, 1)} / ${DIFFS.length} = ${fmtFixed(D_MEAN, 2)} ms`,
  ],
  solution: [
    `różnice po − przed: ${DIFFS.map((d) => fmtNum(d)).join('; ')}`,
    `średnia różnica = ${fmtNum(D_SUM, 1)} / ${DIFFS.length} = ${fmtFixed(D_MEAN, 2)} ms`,
  ],
  explanation: `Odchylenie różnic wynosi ${fmtNum(sd(DIFFS, 1), 3)} ms, więc błąd = ${fmtNum(sd(DIFFS, 1), 3)} / √${DIFFS.length} = ${fmtNum(D_SE4, 4)} ms, a połowa szerokości = ${fmtNum(T5, 2)} × ${fmtNum(D_SE4, 4)} = ${fmtFixed(D_HALF, 2)} ms, więc przedział to [${fmtFixed(D_MEAN - D_HALF, 2)}; ${fmtFixed(D_MEAN + D_HALF, 2)}] ms. Gdyby potraktować okresy jak dwie grupy (strefy różnią się o kilka ms), przedział miałby ok. ± ${fmtNum(RAW3.hi - RAW3.est, 1)} ms. Uwaga: to dalej porównanie przed/po — sterownik mógł zbiec się z czymś innym.`,
  samples: { correct: fmtNum(D_MEAN, 2), wrong: fmtNum(-D_MEAN, 2) },
};

// ── zadanie 4: dobierz metodę ──
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '11.13-z4', title: 'Pary, korekta czy coś innego',
  prompt: 'Do każdej sytuacji dobierz metodę.',
  options: [
    { id: 'pary', label: 'pary tych samych jednostek przed/po' },
    { id: 'cuped', label: 'losowy przydział + korekta pomiarem sprzed zmiany' },
    { id: 'did', label: 'różnica w różnicach' },
    { id: 'zakaz', label: 'korekta niedozwolona' },
  ],
  scenarios: [
    { id: 'a', text: 'Build można dać połowie graczy wybranej skrótem identyfikatora; mamy tydzień danych sprzed wdrożenia.', correct: 'cuped', why: 'Losowy przydział usuwa obciążenie, a tydzień sprzed wdrożenia zawęża przedział.' },
    { id: 'b', text: 'Zmiana trafia do wszystkich, ale mamy strefę, której nie dotyczy, i chcemy węższego przedziału.', correct: 'did', why: 'Zmiany na strefach to pary przed/po; strefa bez zmiany pokazuje, co zdarzyło się „i tak”, i to odejmujemy.' },
    { id: 'c', text: 'Chcemy skorygować wynik liczbą przycięć z tygodnia po wdrożeniu.', correct: 'zakaz', why: 'Zmienna zmierzona po wdrożeniu może nieść efekt; korekta by go zjadła albo przesunęła.' },
    { id: 'd', text: 'Te same 6 serwerów przed i po wymianie dysków; według dziennika zmian nic innego się nie zmieniło.', correct: 'pary', why: 'Różnice między serwerami znikają w różnicy w parze, a dziennik zmian wyklucza znane zdarzenia współbieżne.' },
  ],
  hints: [
    'Najpierw zapytaj: czy da się wylosować, kto dostaje zmianę?',
    'Zmienna korygująca musi pochodzić sprzed zmiany. Pary bez grupy porównawczej mają sens tylko wtedy, gdy nic innego się nie zmieniło.',
    'Połowa graczy skrótem → losowy przydział + korekta; strefa bez zmiany → różnica w różnicach; przycięcia po wdrożeniu → korekta niedozwolona; serwery bez innych zmian → pary.',
  ],
  explanation: 'Pary dają precyzję, losowy przydział lub grupa porównawcza usuwają obciążenie, a zmienną do korekty bierzemy tylko sprzed zmiany.',
  samples: { correct: { a: 'cuped', b: 'did', c: 'zakaz', d: 'pary' }, wrong: { a: 'pary', b: 'did', c: 'cuped', d: 'pary' } },
};

// ── zadanie 5: znajdź błąd ──
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.13-z5', title: 'Korekta w teście samouczka',
  prompt: 'Zaznacz błędne fragmenty wniosku.',
  context: 'Test nowego samouczka: losowo 50/50 nowych graczy, metryka: minuty gry w pierwszym tygodniu, korekta pomiarem sprzed zmiany (CUPED).',
  segments: [
    { id: 's1', text: 'Nowi gracze nie mają tygodnia przed, więc korygujemy czasem pierwszej sesji, która częściowo przebiegła już z samouczkiem.', isError: true, why: 'Pierwsza sesja z samouczkiem zawiera efekt. Zmienna korygująca musi pochodzić sprzed zmiany, inaczej korekta zjada efekt.' },
    { id: 's2', text: 'θ liczę z obu grup razem.', isError: false, why: 'Tak się robi: jedno θ dla wszystkich, korekta wokół wspólnej średniej.' },
    { id: 's3', text: 'Po korekcie różnica średnich zmieniła się z +1,8 na +1,7 min, więc korekta manipuluje wynikiem.', isError: true, why: 'Przy losowym przydziale korekta zmienia wynik tylko o przypadkową nierównowagę grup na starcie; zmienia się głównie szerokość przedziału.' },
    { id: 's4', text: 'Gdyby nie było dobrej zmiennej sprzed zmiany, zostałbym przy porównaniu surowym.', isError: false, why: 'Porównanie surowe przy losowym przydziale jest bez obciążenia; tylko przedział jest szerszy.' },
  ],
  correctReasoning: 'Do korekty potrzebna jest zmienna sprzed pokazania samouczka, np. dane z rejestracji (sprzęt, region, źródło pozyskania gracza). θ liczymy z obu grup razem. Przesunięcie o 0,1 min to przypadkowa nierównowaga grup, nie manipulacja; korekta służy węższemu przedziałowi.',
  hints: [
    'Sprawdź, kiedy zmierzono zmienną korygującą.',
    'Co korekta robi ze średnią przy losowym przydziale?',
    'Błędne są: korekta pierwszą sesją z samouczkiem (zawiera efekt) i wniosek o manipulacji (zmiana o 0,1 min to szum nierównowagi).',
  ],
  explanation: 'Korekta jest uczciwa, gdy zmienna pochodzi sprzed zmiany; wtedy przy losowym przydziale prawie nie rusza wyniku, a zawęża przedział.',
  samples: { correct: ['s1', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
