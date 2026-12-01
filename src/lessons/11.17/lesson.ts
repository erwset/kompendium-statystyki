import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A, AA_FIX, AA_NO_FIX, B, C, CHECKS, CRITERIA, DEFAULT_SEED_X, FINAL, LESSON_STAGES, PRIOR_WORK, TOTAL, WEAK_RANGE, critCount, guessVerdict, layoutOf, share, stepNo,
  type Stage,
} from './model';
import {
  CAM, SENT_A_NEW, SENT_A_OLD, SENT_B_NEW, SENT_B_OLD, SENT_C_NEW, SENT_C_OLD, counterText, criteriaActors, gridActors, ladderActors,
  partsOverlay, pct1, rewriteOverlay, shareFormula, type Marker,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; slots: readonly number[] }   // numer kroku + ułożenie klocków z ziarna
const setup = (env: Env): State => ({ phase: 0, slots: layoutOf(env) });
const dependent = (env: Env): boolean => env.params.zalezny === true;

const CAPTIONS: Record<number, string> = {
  0: `Lewo: ${fmtInt(TOTAL)} podobnych wdrożeń, pomarańczowe naprawdę działają. Prawo: jak mocno brzmią zdania raportu.`,
  1: 'Znaczniki A, B i C stoją na górnym szczeblu: tak brzmią zdania w raporcie.',
  2: 'Trzy szczeble skali pewności; pod każdym — jaki dowód go uzasadnia.',
  3: 'Kryteria dla zdania A: pole w kolorze akcentu = spełnione, szare = brak danych.',
  4: 'Po trzech sprawdzianach zostały tylko klocki, przy których wszystkie trzy wypadłyby tak jak u nas.',
  6: 'Znacznik A zszedł na „sugeruje”. U dołu: pięć części pełnego wniosku.',
  7: 'B zszedł na „zgodne z”; C zostaje na górze tylko dla zdania o granicy efektu.',
  8: 'Każde zdanie na swoim szczeblu.',
};
function markers(p: number): Marker[] {
  if (p < 1) return [];
  return [
    { key: 'A', text: 'A', rung: p >= 6 ? 'sugeruje' : 'wykazano' },
    { key: 'B', text: 'B', rung: p >= 7 ? 'zgodne' : 'wykazano' },
    { key: 'C', text: 'C', rung: 'wykazano' },
  ];
}
function sceneOf(s: State, env: Env, grid?: { stage: Stage; from: Stage; p: number; counter: string }): SceneSpec {
  const p = s.phase, panel = p === 6 || p === 7;
  const stage = p >= 4 ? FINAL : LESSON_STAGES[0];
  const caption = p === 5
    ? (dependent(env) ? 'Czwarty sprawdzian powtarza słabość pierwszego: żaden klocek nie gaśnie.' : 'Włącz przełącznik „drugi test fałszywej daty” i patrz na klocki i licznik.')
    : CAPTIONS[p];
  return {
    camera: CAM,
    actors: [
      ...gridActors(s.slots, grid?.stage ?? stage, grid?.counter ?? counterText(stage), { from: grid?.from, p: grid?.p, legend: panel ? 0 : 1, muted: p >= 4 || grid !== undefined }),
      ...ladderActors(markers(p), p >= 2 ? 'skala pewności (umowa kompendium)' : 'jak mocno brzmią zdania raportu', p >= 2 ? 1 : 0),
      ...criteriaActors(p >= 3 && !panel ? 1 : 0),
    ],
    overlays: p === 6 ? [partsOverlay()] : p === 7 ? [rewriteOverlay()] : undefined,
    caption,
  };
}
const view = (s: State, env: Env): SceneSpec => sceneOf(s, env);

// ── teksty z liczb ──
const nf = (x: number): string => fmtNum(x, 2);
/** Jeden sprawdzian: działające i niedziałające po nim, szansa. */
function checkLine(k: number): string {
  const c = CHECKS[k], a = LESSON_STAGES[k], b = LESSON_STAGES[k + 1];
  return `${fmtInt(a.work)} × ${nf(c.sens)} = ${fmtInt(b.work)} i ${fmtInt(a.not)} × ${nf(c.fa)} = ${fmtInt(b.not)}, czyli ${fmtInt(b.work)} / ${fmtInt(b.work + b.not)} = ${pct1(share(b))}`;
}
const ok = critCount('ok'), none = critCount('brak');
const PRIOR_TXT = pct1(PRIOR_WORK / TOTAL), FINAL_PCT = Math.round(share(FINAL) * 1000) / 10;

export const PREDICT_COMBINE = '11.17-p-laczenie';
const predictCombine: PredictTask = {
  kind: 'predykcja', id: PREDICT_COMBINE, title: 'Trzy słabe sprawdziany razem',
  prompt: `Przekonanie przed danymi: ${PRIOR_TXT} wdrożeń naprawdę działa. Trzy sprawdziany, każdy z osobna słaby ([[czułość]] i [[odsetek fałszywych alarmów|fałszywe alarmy]]:${CHECKS.map((c) => `${nf(c.sens)} i ${nf(c.fa)}`).join('; ')}), i wszystkie trzy przeszły. **Jaka będzie szansa, że build działa, po wszystkich trzech?** Wpisz liczbę od 0 do 100.`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Każdy sprawdzian zaczyna od tego, co zostawił poprzedni, i odsiewa niedziałające wdrożenia mocniej niż działające.',
    `Po pierwszym sprawdzianie: ${checkLine(0)}.`,
    `Dalej: ${checkLine(1)}; potem ${checkLine(2)}.`,
  ],
  explanation: `Trzy niezależne sprawdziany razem: ${pct1(share(FINAL))}. Każdy mnoży przewagę działających klocków.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = guessVerdict(g, FINAL_PCT);
    const weak = g >= WEAK_RANGE[0] && g <= WEAK_RANGE[1];
    return {
      truthText: pct1(share(FINAL)), verdict,
      comment: verdict === 'trafione' ? 'Dobrze: kilka niezależnych sprawdzianów, każdy z osobna słaby, razem daje mocny wniosek.'
        : weak ? '„Słabe dowody dają słaby wynik” to typowa intuicja. Ale sprawdziany się nie uśredniają: każdy zaczyna od wyniku poprzedniego i znów odsiewa niedziałające klocki mocniej niż działające.'
          : 'Policz klocki po kolei: każdy sprawdzian mnoży działające przez czułość, a niedziałające przez odsetek fałszywych alarmów.',
    };
  },
  samples: { correct: FINAL_PCT, wrong: 70 },
};

const steps: Array<Step<State>> = [
  {
    id: 'zdania', title: 'Trzy zdania, trzy rodzaje dowodu',
    what: `Raport ma trzy zdania. **A:** „${SENT_A_OLD}” Za nim stoi [[przerwany szereg czasowy]] (interrupted time series) z lekcji 11.7: skok ${fmtFixed(A.effect, 2)} ms, przedział od ${fmtFixed(A.lo, 2)} do ${fmtFixed(A.hi, 2)} ms, i ${fmtCount(A.checks, 'sprawdzian', 'sprawdziany', 'sprawdzianów')} z lekcji 11.14, które przeszły. **B:** „${SENT_B_OLD}” Za nim stoi porównanie graczy, którzy sami włączyli wysokie cienie, z resztą: grają o ${fmtNum(B.diffMin, 1)} min dłużej. **C:** „${SENT_C_OLD}” Za nim stoi test z [[losowy przydział|losowym przydziałem]] (random assignment) 50/50: różnica ${fmtSigned(C.diff, 2)} ms, przedział od ${fmtSigned(C.lo, 2)} do ${fmtSigned(C.hi, 2)} ms. Na drabinie po prawej wszystkie trzy znaczniki stoją na górze, bo tak brzmią.`,
    why: 'Zdania brzmią równie pewnie, a stoją za nimi dowody o zupełnie innej sile. Czytelnik raportu widzi tylko zdanie, więc to ono musi powiedzieć, ile wiemy.',
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'skala', title: 'Skala pewności',
    what: 'W tym kompendium umawiamy się na [[skala pewności|skalę pewności]] (strength-of-evidence scale) z trzema szczeblami. **„Zgodne z”**: dane nie przeczą wnioskowi, ale nie wykluczają innych wyjaśnień (porównanie obserwacyjne, naiwne przed/po). **„Sugeruje”**: metoda z zastępstwem [[świat bez zmiany|świata bez zmiany]] (od lekcji 11.7 do lekcji 11.13; tu należy też [[zmienna instrumentalna]] z lekcji 11.16, bo opiera się na założeniach, których nie widać w danych) i [[sprawdzian wiarygodności|sprawdziany wiarygodności]], które przeszły, ale bez losowego przydziału. **„Wykazano”**: [[eksperyment z losowym przydziałem]] z planem ustalonym z góry albo zbieżność kilku niezależnych linii dowodu powtórzona na innych danych. To umowa kompendium, nie norma statystyczna.',
    why: 'Czytelnik nie widzi analizy. Słowo w zdaniu jest jedyną informacją o tym, ile ona jest warta, więc to samo słowo musi zawsze znaczyć to samo.',
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'kryteria', title: 'Kryteria Bradforda Hilla',
    what: `Pod drabiną pojawia się lista ${fmtInt(CRITERIA.length)} pytań pomocniczych: [[kryteria Bradforda Hilla]] (Bradford Hill criteria). Przełożone na telemetrię brzmią tak: siła (czy efekt jest duży na tle szumu), spójność (czy widać go też gdzie indziej), swoistość (czy jest tylko tam, gdzie zmiana działa), kolejność w czasie (czy przyszedł po wdrożeniu), gradient (czy więcej zmiany daje większy efekt), mechanizm (czy wiemy, jak zmiana działa), zgodność z inną wiedzą (np. z testami przed wydaniem), eksperyment (czy był losowy przydział), analogia (czy podobne zmiany dawały podobny efekt). Dla zdania A: ${fmtCount(ok, 'spełnione', 'spełnione', 'spełnionych')}, ${fmtInt(none)} bez danych (gradient i eksperyment), ${critCount('przeczy') === 0 ? 'żadne nie przeczy' : `${fmtInt(critCount('przeczy'))} przeczy`}.`,
    why: 'To nie test z progiem, tylko lista miejsc, w których wniosek może pęknąć. Im więcej niezależnych pól „spełnione”, tym trudniej o inne wyjaśnienie. Konieczne jest tylko jedno: kolejność w czasie, bo skutek nie może wyprzedzić przyczyny.',
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'laczenie', title: 'Łączenie słabych dowodów', predict: predictCombine,
    what: `Mamy ${fmtInt(TOTAL)} podobnych wdrożeń z obiecaną poprawą wydajności. Z historii zespołu zakładamy, że naprawdę działa ${fmtInt(PRIOR_WORK)} (przekonanie przed danymi ${PRIOR_TXT}). Każdy sprawdzian zostawia tylko klocki, przy których wypadłby tak jak u nas. Sprawdzian 1, przerwany szereg istotny ([[czułość]] ${nf(CHECKS[0].sens)} i [[odsetek fałszywych alarmów]] ${nf(CHECKS[0].fa)}, oba to założenie; dla porównania: w symulacji A/A z lekcji 11.7 przedział bez poprawki mylił się w ${fmtPct(AA_NO_FIX)} szeregów, a z poprawką w ${fmtPct(AA_FIX)}, więc ${nf(CHECKS[0].fa)} to ostrożna ocena): ${checkLine(0)}. Sprawdzian 2, grupa placebo bez skoku (${nf(CHECKS[1].sens)} i ${nf(CHECKS[1].fa)}, założenie): ${checkLine(1)}. Sprawdzian 3, [[test fałszywej daty]] (placebo-in-time test) przeszedł (${nf(CHECKS[2].sens)} i ${nf(CHECKS[2].fa)}, założenie): ${checkLine(2)}. To [[aktualizacja przekonania]] z lekcji 2.7.`,
    why: `Każdy sprawdzian z osobna jest słaby, ale każdy odsiewa inne fałszywe wyjaśnienia. Razem dają mocny wniosek, pod warunkiem że mylą się niezależnie. Ten warunek sprawdzimy w kroku ${stepNo('zalezne')}.`,
    formulas: () => CHECKS.map((_, k) => shareFormula(LESSON_STAGES[k + 1], `szansa po sprawdzianie ${k + 1}`)),
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 4.5, lead: 'Klocki gasną po każdym sprawdzianie: najpierw przerwany szereg, potem grupa placebo, na końcu test fałszywej daty.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const k = Math.min(CHECKS.length - 1, Math.floor(t * CHECKS.length));
        const p = ease(phase(t, k / CHECKS.length, (k + 1) / CHECKS.length));
        const from = LESSON_STAGES[k], to = LESSON_STAGES[k + 1];
        return sceneOf(next, env, { stage: to, from, p, counter: counterText(p >= 1 ? to : from) });
      },
    },
  },
  {
    id: 'zalezne', title: 'Dowody zależne się nie sumują', controls: ['zalezny'],
    what: `Dokładamy drugi test fałszywej daty na tym samym okresie przed wdrożeniem. Przechodzi zawsze, gdy przeszedł pierwszy (sprawdzian ${CHECKS.length}), i to zarówno przy działającym, jak i niedziałającym buildzie: działające ${fmtInt(FINAL.work)} × 1 = ${fmtInt(FINAL.work)}, niedziałające ${fmtInt(FINAL.not)} × 1 = ${fmtInt(FINAL.not)}. Klocki się nie zmieniają: ${fmtInt(FINAL.work)} / ${fmtInt(FINAL.work + FINAL.not)} = ${pct1(share(FINAL))}.`,
    why: 'Warunek z lekcji 2.7: kolejne sprawdzenie musi mylić się niezależnie od poprzednich. Dwa sprawdziany tej samej słabości to jeden dowód, więc liczy się go raz.',
    formulas: (_s, env) => [{ ...shareFormula(FINAL, dependent(env) ? 'szansa po czwartym, zależnym sprawdzianie' : 'szansa po trzech sprawdzianach'),
      note: 'Zależny sprawdzian mnoży oba rodzaje klocków przez 1.' }],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'piec-czesci', title: 'Pięć części wniosku',
    what: `Przepisujemy zdanie A na [[pełny wniosek]] (complete conclusion statement). Ma on pięć części: (1) efekt w jednostkach, (2) przedział, (3) metodę, czyli czym zastąpiliśmy świat bez zmiany, (4) założenie, którego nie da się sprawdzić, (5) ograniczenie, czyli czego analiza nie obejmuje. Wynik: „${SENT_A_NEW}” Szczebel to „sugeruje”: bez losowego przydziału nie piszemy „wykazano”. Znacznik A schodzi szczebel niżej.`,
    why: 'Czytelnik dostaje wszystko, czego potrzebuje, żeby sam ocenić, czy założenie mu wystarcza. Kto wie, że trend w Arenie i tak spadał, od razu widzi, gdzie wniosek może pęknąć.',
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'przepisanie', title: 'Przepisanie zdań B i C',
    what: `Zdanie B: [[wartość p]] ${fmtNum(B.p)} nie zmienia rodzaju dowodu. To wciąż porównanie obserwacyjne, w którym gracze sami wybrali cienie, więc znacznik B schodzi na „zgodne z”: „${SENT_B_NEW}” Zdanie C: test miał losowy przydział, ale „nie wykryto” to nie „nie ma” (lekcja 7.12). Przedział mówi, jak duży efekt mógł się schować: „${SENT_C_NEW}” Znacznik C zostaje na górze tylko dla tego węższego zdania i tylko wtedy, gdy plan testu ustalono z góry.`,
    why: 'Wartość p mówi tylko, że sam przypadek słabo tłumaczy różnicę. [[zmienna zakłócająca|Zmienne zakłócające]], selekcja i odwrócona przyczyna zostają. A brak istotnej różnicy nie dowodzi braku wpływu: przedział pokazuje, jakie wpływy dane jeszcze dopuszczają.',
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `(A) „Sugeruje”: metoda z przedłużoną linią, ${fmtCount(A.checks, 'sprawdzian', 'sprawdziany', 'sprawdzianów')}, ${fmtInt(ok)} z ${fmtInt(CRITERIA.length)} kryteriów spełnionych. (B) Najwyżej „zgodne z”, i to z dwoma wyjaśnieniami: cienie wydłużają sesje albo ci, którzy i tak grają dłużej, częściej włączają cienie. (C) Wynik eksperymentu, ale o braku efektu wolno mówić tylko w granicach przedziału, czyli „nie więcej niż ok. ${fmtFixed(C.hi, 2)} ms”. Każde zdanie ma mieć efekt w jednostkach, przedział (jeśli analiza go daje), metodę, założenie (przy porównaniu obserwacyjnym: drugie wyjaśnienie) i ograniczenie. Łącz tylko dowody niezależne.`,
    why: 'Ta sama procedura działa na każdym raporcie: rodzaj dowodu wyznacza szczebel, a pięć części mówi czytelnikowi, ile wiemy i czego nie wiemy.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.17', title: '„Build 1.6 przyspieszył Arenę” — wykazano, sugeruje czy tylko zgadza się z danymi?', part: 11, level: 'rdzeń', requires: ['11.14'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Raport kwartalny zespołu wydajności zawiera trzy zdania: „${SENT_A_OLD.slice(0, -1)}”, „${SENT_B_OLD.slice(0, -1)}”, „${SENT_C_OLD.slice(0, -1)}”. Za każdym stoi inna analiza: przerwany szereg z ${fmtInt(A.checks)} sprawdzianami, porównanie graczy, którzy sami włączyli cienie, i przedział od ${fmtSigned(C.lo, 2)} do ${fmtSigned(C.hi, 2)} ms. **Jak mocno wolno pisać każde z tych zdań i jak je przepisać, żeby czytelnik wiedział, ile wiemy?**`,
  params: [{ id: 'zalezny', label: 'drugi test fałszywej daty', help: 'Dokłada sprawdzian, który powtarza słabość pierwszego.', kind: 'toggle', default: false }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
