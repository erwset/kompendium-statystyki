/**
 * Lekcja 5.12 — Obciążenia doboru. Ten sam dzień Stacji, siedem mechanizmów decydujących, kto trafia do tabeli.
 */
import { ease, mixBlocks, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step, OverlaySpec } from '../../engine/types';
import { CRASH_CHANCE, HW_WEAK } from '../../world';
import {
  ARENA_MIN, BASE_CHANCE, BIN_MIN, LANDMARK_MIN, CRASHES, DEFAULTS, EXPORT_MIN, LOSS, N, PICKS, QA_CLASS, TRUE_CRASH, TRUE_MEAN,
  anchorConvenience, anchorCutoff, anchorInspection, anchorLogLoss, anchorSelf, anchorSurvivor, drawDay, lengthSums, outcome,
  DEFAULT_SEED, survivorVerdict, type Day, type MechId, type Outcome,
} from './model';
import { HW_NAME, MECH_NAME, sceneOf, shiftValue, type SceneOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; day: Day }
export type Tryb = 'obciecie' | 'cenzura';
const tryb = (env: Env): Tryb => (env.params.tryb === 'cenzura' ? 'cenzura' : 'obciecie');
const MECH_AT: MechId[] = ['brak', 'brak', 'logi', 'przezywalnosc', 'samodobor', 'obciecie', 'inspekcja', 'wygodna', 'brak'];
const mechAt = (ph: number, env: Env): MechId => (ph === 5 ? tryb(env) : MECH_AT[ph]);
const out = (s: State, env: Env, m: MechId = mechAt(s.phase, env)): Outcome => outcome(s.day, m, DEFAULTS, env);

// ───────── kotwice (bez losowania) ─────────
const A_SURV = anchorSurvivor(), A_SELF = anchorSelf(), A_CUT = anchorCutoff(), A_INSP = anchorInspection(), A_LOSS = anchorLogLoss();
const min0 = (v: number): string => `${fmtFixed(v, 0)} min`;
const min1 = (v: number): string => `${fmtFixed(v, 1)} min`;

// ───────── wzory ─────────
const T = (label: string, value: number, text: string, tag?: string): { label: string; value: number; text: string; tag?: string } => ({ label, value, text, tag });
function meanFormula(o: Outcome, label: string, sumLabel: string, countLabel: string): LiveFormula {
  return { result: T(label, o.seen, fmtFixed(o.seen, 1), 'obraz'), expr: [T(sumLabel, Math.round(o.num), fmtInt(Math.round(o.num))), '/', T(countLabel, o.den, fmtInt(o.den))] };
}
function shiftFormula(o: Outcome): LiveFormula {
  const k = o.crashMode ? 100 : 1, d = o.crashMode ? 2 : 1;
  const seen = Math.round(o.seen * k * 10 ** d) / 10 ** d, truth = Math.round(o.truth * k * 10 ** d) / 10 ** d, shift = shiftValue(o);
  return {
    result: T(o.crashMode ? 'przesunięcie [punkty procentowe]' : 'przesunięcie [min]', shift, fmtFixed(shift, d)),
    expr: [T('obraz', seen, fmtFixed(seen, d), 'obraz'), '−', T('prawda', truth, fmtFixed(truth, d), 'prawda')],
  };
}
function shareFormula(label: string, part: number, partLabel: string, whole: number, wholeLabel: string, digits = 1): LiveFormula {
  return { result: T(label, part / whole, fmtPct(part / whole, digits)), expr: [T(partLabel, part, fmtInt(part)), '/', T(wholeLabel, whole, fmtInt(whole))] };
}
function crashCounts(s: State, o: Outcome): { keptCrash: number; keptOk: number } {
  let keptCrash = 0, keptOk = 0;
  for (let i = 0; i < N; i++) if (o.kept[i]) { if (s.day.crash[i]) keptCrash++; else keptOk++; }
  return { keptCrash, keptOk };
}

// ───────── widok ─────────
const setup = (env: Env): State => ({ phase: 0, day: drawDay(env) });
function sceneAt(s: State, env: Env, opts: SceneOpts = {}): SceneSpec {
  const o = out(s, env);
  return sceneOf(s.day, o, DEFAULTS, s.phase === 0 ? { grow: 0, reveal: 0, ...opts } : opts);
}
function view(s: State, env: Env): SceneSpec {
  const sc = sceneAt(s, env);
  return s.phase === 8 ? { ...sc, overlays: [summaryTable(s, env)] } : sc;
}
const items = (sc: SceneSpec, id: string): BlockItem[] => (sc.actors.find((a) => a.id === id) as Extract<ActorSpec, { kind: 'blocks' }>).items;
const withItems = (sc: SceneSpec, id: string, its: BlockItem[]): SceneSpec => ({ ...sc, actors: sc.actors.map((a) => (a.id === id && a.kind === 'blocks' ? { ...a, items: its } : a)) });
/** Klocki przechodzą przez lejek: stary obraz gaśnie, odrzucone szarzeją, prawy wykres rośnie. */
function frame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const p3 = phase(t, 0.6, 1);
  let sc = sceneAt(next, env, { grow: p3, muted: t >= 0.45, reveal: p3 });
  if (t < 0.3) {
    const before = view(prev, env), p1 = ease(t / 0.3);
    sc = withItems(withItems(sc, 'prawda', mixBlocks(items(before, 'prawda'), items(sc, 'prawda'), p1)), 'tabela', mixBlocks(items(before, 'tabela'), [], p1));
  }
  return sc;
}
const animate = (lead: string): Step<State>['animate'] => ({ duration: 2, lead, frame });

// ───────── tabela odpowiedzi ─────────
function summaryTable(s: State, env: Env): OverlaySpec {
  const v = (m: MechId): string => {
    const o = out(s, env, m);
    return o.crashMode ? `awarie ${fmtPct(o.seen, 2)}` : `średnio ${min1(o.seen)}`;
  };
  const row = (m: MechId, who: string, dir: string, fix: string): { header: string; cells: Array<{ text: string; strong?: boolean }> } => ({ header: MECH_NAME[m], cells: [{ text: who }, { text: dir }, { text: v(m), strong: true }, { text: fix }] });
  const truth = out(s, env, 'brak');
  return {
    kind: 'table', id: 'odpowiedz', placement: 'full',
    title: `Prawda w tym losowaniu: średnio ${min1(truth.truth)}, awarie ${fmtPct(TRUE_CRASH, 2)}`,
    columns: ['kto wypada', 'kierunek', 'w tabeli (to losowanie)', 'naprawa z samych danych?'],
    rows: [
      row('logi', 'sesje z awarią (ich logi)', 'awarie w dół', 'nie: potrzebne drugie źródło (serwer)'),
      row('przezywalnosc', `sesje krótsze niż ${fmtInt(ARENA_MIN)} min`, 'długość w górę', 'nie: potrzebne sesje spoza Areny'),
      row('samodobor', 'niechętni ankiecie, częściej krótkie sesje', 'długość w górę', 'nie: długości niepytanych nie znamy'),
      row('obciecie', 'sesje trwające w chwili eksportu', 'długość w dół', 'nie: tych rekordów nie ma'),
      row('cenzura', 'nikt; długie sesje mają długość uciętą', 'długość w dół', 'częściowo: wiemy, które są ucięte'),
      row('inspekcja', 'krótkie sesje (rzadziej trafiane)', 'długość w górę', 'tak: waga 1 / długość'),
      row('wygodna', `sprzęt ${HW_NAME[0]} i ${HW_NAME[1]}`, 'awarie w dół', 'nie: słabego sprzętu nie ma w nagraniach'),
    ],
  };
}

// ───────── predykcja kroku 3 ─────────
export const PREDICT_ARENA = '5.12-p-arena';
const SAMPLE_ARENA = (() => {
  const env = makeEnv(DEFAULT_SEED, {});
  return outcome(drawDay(env), 'przezywalnosc', DEFAULTS, env).seen;
})();
const predictArena: PredictTask = {
  kind: 'predykcja', id: PREDICT_ARENA, title: 'średnia sesji z Areny',
  prompt: `Do Areny dociera się dopiero po ${fmtInt(ARENA_MIN)} min gry. **Jaką średnią długość sesji pokaże tabela zbudowana z sesji, które dotarły do Areny?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 60, step: 0.5, format: (v) => `${fmtNum(v, 1)} min` },
  hints: [
    'Pomyśl, których sesji w tej tabeli na pewno nie ma.',
    `Wszystkie sesje krótsze niż ${fmtInt(ARENA_MIN)} min odpadają, a to ponad połowa dnia.`,
    `Zostają tylko sesje od ${fmtInt(ARENA_MIN)} min w górę, więc ich średnia musi być wyraźnie powyżej ${fmtInt(ARENA_MIN)} min, a nie przy średniej całego dnia.`,
  ],
  explanation: 'Średnia z tabeli liczy tylko sesje, które przeżyły do Areny, czyli same dłuższe.',
  reveal: (answer, state, env) => {
    const o = outcome((state as State).day, 'przezywalnosc', DEFAULTS, env);
    const verdict = survivorVerdict(Number(answer), o.seen, o.truth);
    return {
      truthText: min1(o.seen), verdict,
      comment: verdict === 'trafione' ? 'Dobrze: tabela z Areny widzi tylko długie sesje.'
        : `Tabela z Areny to nie losowa próba dnia: krótkie sesje nie dożyły ${fmtInt(ARENA_MIN)}. minuty. Średnia całego dnia to ${min1(o.truth)}.`,
    };
  },
  samples: { correct: Math.round(SAMPLE_ARENA * 2) / 2, wrong: Math.round(TRUE_MEAN) },
};

// ───────── kroki ─────────
const steps: Array<Step<State>> = [
  {
    id: 'prawda', title: 'Prawda obok obrazu',
    what: (s, env) => {
      const o = out(s, env);
      return `Generator zna cały dzień: ${fmtInt(N)} sesji. W tym losowaniu sesja trwa średnio ${min1(o.truth)}, a awaria zdarzyła się w ${fmtInt(CRASHES)} sesjach, czyli w ${fmtPct(TRUE_CRASH, 2)} sesji. Z prawej na razie ta sama tabela, bo nic jeszcze nie odsiewa sesji.\n\nKażdy następny krok włącza jeden mechanizm, który decyduje, kto trafia do tabeli. Gdy ta decyzja zależy od tego, co mierzymy, mamy [[obciążenie doboru]].`;
    },
    why: `Prawda zostaje z lewej w każdym kroku, więc każde przesunięcie widać od razu. Średnia z rozkładu długości to ${min1(TRUE_MEAN)}; ta z losowania różni się o ułamek minuty.`,
    formulas: (s, env) => {
      const o = out(s, env);
      return [meanFormula(o, 'średnia długość [min]', 'suma długości [min]', 'liczba sesji'), shareFormula('odsetek awarii', CRASHES, 'sesje z awarią', N, 'wszystkie sesje', 2)];
    },
    apply: (s) => ({ ...s, phase: 1 }),
    animate: animate('Wszystkie sesje dnia przechodzą do tabeli bez żadnego sita.'),
  },
  {
    id: 'logi', title: 'Utrata logów przy awarii',
    what: (s, env) => {
      const o = out(s, env), c = crashCounts(s, o);
      return `Klient, który pada, w ${fmtPct(LOSS)} przypadków nie zdąży wysłać raportu. To [[utrata logów przy awarii]] (crash log loss). W tym losowaniu z ${fmtInt(CRASHES)} awarii do tabeli trafiło ${fmtInt(c.keptCrash)}, a ${fmtCount(c.keptOk, 'sesja', 'sesje', 'sesji')} bez awarii ${verbFor(c.keptOk, 'jest', 'są', 'jest')} w komplecie. Odsetek awarii w tabeli = ${fmtInt(c.keptCrash)} / ${fmtInt(c.keptCrash + c.keptOk)} = ${fmtPct(o.seen, 2)}.`;
    },
    why: `Na papierze: widoczne awarie = ${fmtInt(CRASHES)} × ${fmtNum(1 - LOSS)} = ${fmtInt(CRASHES * (1 - LOSS))}, odsetek = ${fmtInt(CRASHES * (1 - LOSS))} / (${fmtInt(N - CRASHES)} + ${fmtInt(CRASHES * (1 - LOSS))}) = ${fmtPct(A_LOSS, 2)}, ${krotnie(TRUE_CRASH / A_LOSS)} mniej niż naprawdę. W telemetrii to najgroźniejsze: znika dokładnie to, czego szukamy. Naprawa: licznik awarii z innego źródła (serwer, raport wysłany po ponownym uruchomieniu).`,
    formulas: (s, env) => {
      const o = out(s, env), c = crashCounts(s, o);
      return [
        { result: T('sesje w tabeli', c.keptOk + c.keptCrash, fmtInt(c.keptOk + c.keptCrash)), expr: [T('sesje bez awarii', c.keptOk, fmtInt(c.keptOk)), '+', T('awarie zachowane', c.keptCrash, fmtInt(c.keptCrash))] },
        shareFormula('odsetek awarii w tabeli', c.keptCrash, 'awarie zachowane', c.keptCrash + c.keptOk, 'sesje w tabeli', 2),
        shiftFormula(o),
      ];
    },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: animate('Sesje z awarią przechodzą przez lejek i większość z nich traci log.'),
  },
  {
    id: 'przezywalnosc', title: 'Przeżywalność', predict: predictArena,
    what: (s, env) => {
      const o = out(s, env);
      return `Do Areny dociera się dopiero po ${fmtInt(ARENA_MIN)} min, więc w danych z Areny są tylko sesje trwające co najmniej tyle: w tym losowaniu ${fmtInt(o.den)} z ${fmtInt(N)}. Średnia w tabeli = ${fmtInt(Math.round(o.num))} / ${fmtInt(o.den)} = ${min1(o.seen)}. To [[przeżywalność]] (survivorship bias): krótkie sesje w ogóle Areny nie widzą.`;
    },
    why: `„Gracze Areny grają dużo dłużej” to nie skutek Areny, tylko warunek wejścia. Z rozkładu: do Areny dociera ${fmtPct(A_SURV.share, 1)} sesji, średnio ${min1(A_SURV.mean)}. Naprawa: wybrać chwilę odniesienia, np. ${fmtInt(LANDMARK_MIN)}. minutę, wziąć tylko sesje, które wtedy wciąż trwały, i podzielić je według stanu w tej chwili: „była w Arenie do ${fmtInt(LANDMARK_MIN)}. minuty” albo „nie była” (sesja, która wejdzie później, zostaje w drugiej grupie). Obie grupy przeżyły wtedy tyle samo, więc przeżywalność znika. Samodobór zostaje: do Areny idą inni gracze niż reszta (zapowiedź: część 11 i lekcja 12.10).`,
    formulas: (s, env) => {
      const o = out(s, env);
      return [shareFormula('odsetek sesji w Arenie', o.den, 'sesje w Arenie', N, 'wszystkie sesje'), meanFormula(o, 'średnia w tabeli [min]', 'suma długości sesji w Arenie [min]', 'sesje w Arenie'), shiftFormula(o)];
    },
    apply: (s) => ({ ...s, phase: 3 }),
    animate: animate(`Przed Areną stoi brama: przechodzą tylko sesje, które trwają dość długo.`),
  },
  {
    id: 'samodobor', title: 'Samodobór',
    what: (s, env) => {
      const o = out(s, env);
      return `Ankietę wypełnia, kto chce. Przy przeciętnej długości sesji odpowiada ${fmtPct(BASE_CHANCE)} graczy, a im dłuższa sesja, tym chętniej. W tym losowaniu odpowiedziało ${fmtInt(o.den)} z ${fmtInt(N)}; średnia w tabeli = ${fmtInt(Math.round(o.num))} / ${fmtInt(o.den)} = ${min1(o.seen)}. To [[samodobór]] (self-selection).`;
    },
    why: `O tym, kto jest w danych, decyduje sam gracz, a jego decyzja zależy od mierzonej cechy. Z rozkładu: odpowiada ${fmtPct(A_SELF.share, 1)}, średnio ${min1(A_SELF.mean)}. Naprawa: wagi z cech znanych dla wszystkich, np. sprzętu (lekcje 5.9 i 11.11) — tylko częściowa, bo długości tych, którzy nie odpowiedzieli, nie znamy.`,
    formulas: (s, env) => {
      const o = out(s, env);
      return [shareFormula('odsetek odpowiedzi', o.den, 'odpowiedzi', N, 'wszystkie sesje'), meanFormula(o, 'średnia w tabeli [min]', 'suma długości odpowiadających [min]', 'odpowiedzi'), shiftFormula(o)];
    },
    apply: (s) => ({ ...s, phase: 4 }),
    animate: animate('Ankieta trafia do wszystkich, ale odpowiada tylko część.'),
  },
  {
    id: 'obciecie', title: 'Obcięcie i cenzurowanie', controls: ['tryb'],
    what: (s, env) => {
      const tr = out(s, env, 'obciecie'), ce = out(s, env, 'cenzura');
      return `Build wydano ${fmtInt(EXPORT_MIN)} min przed eksportem, a sesje startują równomiernie w tym oknie. W chwili eksportu ${fmtCount(ce.cutCount, 'sesja', 'sesje', 'sesji')} z ${fmtInt(N)} jeszcze ${verbFor(ce.cutCount, 'trwa', 'trwają', 'trwa')}. Przełącznik „Co trafia do tabeli” wybiera, co z nimi zrobić.\n\n[[obcięcie]] (truncation): trwających sesji w ogóle nie ma w tabeli; średnia ${min1(tr.seen)}. [[cenzurowanie]] (censoring): są wszystkie, ale trwające mają długość tylko do chwili eksportu, czyli „co najmniej tyle”; średnia ${min1(ce.seen)}.`;
    },
    why: `Obie wersje zaniżają długość, bo ucinają akurat długie sesje. Z rozkładu: trwa ${fmtPct(1 - A_CUT.keptShare, 1)} sesji; obcięcie daje średnio ${min1(A_CUT.truncMean)}, cenzurowanie ${min1(A_CUT.censMean)}. Cenzurowanie przynajmniej mówi, które wartości są niepełne — z tego skorzystają narzędzia części 12 (analiza przeżycia).`,
    formulas: (s, env) => {
      const o = out(s, env);
      return o.mech === 'obciecie'
        ? [shareFormula('odsetek sesji w tabeli', o.den, 'sesje zakończone', N, 'wszystkie sesje'), meanFormula(o, 'średnia w tabeli [min]', 'suma długości zakończonych [min]', 'sesje zakończone'), shiftFormula(o)]
        : [shareFormula('odsetek uciętych', o.cutCount, 'sesje ucięte', N, 'wszystkie sesje'), meanFormula(o, 'średnia w tabeli [min]', 'suma długości z tabeli [min]', 'wszystkie sesje'), shiftFormula(o)];
    },
    apply: (s) => ({ ...s, phase: 5 }),
    animate: animate('Zegar eksportu zatrzymuje dane w jednej chwili; sesje trwające w tej chwili tracą koniec.'),
  },
  {
    id: 'inspekcja', title: 'Paradoks inspekcji',
    what: (s, env) => {
      const o = out(s, env), L = lengthSums(s.day);
      return `Losujemy chwile na osi dnia, tyle, ile minut ma doba: ${fmtCount(PICKS, 'chwila', 'chwile', 'chwil')}. W każdej bierzemy sesję, która akurat trwa, i odczytujemy z tabeli jej pełną długość (od startu do końca). Gracza nie pytamy: w tej chwili zna tylko czas, który już minął. W tym losowaniu średnia długość trafionych sesji wynosi ${min1(o.seen)}. To [[paradoks inspekcji]].\n\nŚrednia widziana przez losową chwilę = suma kwadratów długości / suma długości = ${fmtInt(Math.round(L.squares))} / ${fmtInt(Math.round(L.sum))} = ${min1(L.ratio)}.`;
    },
    why: `Losowanie chwil zamiast sesji daje każdej sesji szansę proporcjonalną do jej długości: sesja ${fmtInt(10 * BIN_MIN)}-minutowa jest trafiana ${krotnie(10)} częściej niż ${fmtInt(BIN_MIN)}-minutowa. To też obciążenie doboru. Z rozkładu: ${min1(A_INSP)}. Naprawa: każdą trafioną sesję liczyć z [[waga|wagą]] 1 / długość (lekcja 5.9) — długość znamy, więc tu naprawa działa.`,
    formulas: (s, env) => {
      const o = out(s, env), L = lengthSums(s.day);
      return [
        { result: T('średnia z losowej chwili [min]', L.ratio, fmtFixed(L.ratio, 1)), expr: [T('suma kwadratów długości', Math.round(L.squares), fmtInt(Math.round(L.squares))), '/', T('suma długości [min]', Math.round(L.sum), fmtInt(Math.round(L.sum)))] },
        meanFormula(o, 'średnia długość trafionych sesji [min]', 'suma długości trafionych sesji [min]', 'liczba chwil'),
        shiftFormula(o),
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
    animate: animate('Losowe chwile spadają na oś dnia; każda trafia w tę sesję, która akurat trwa.'),
  },
  {
    id: 'wygodna', title: 'Próba wygodna',
    what: (s, env) => {
      const o = out(s, env);
      return `QA ogląda nagrania z komputerów w biurze — wszystkie na sprzęcie klasy „${HW_NAME[QA_CLASS]}”. W nagraniach jest ${fmtCount(o.den, 'sesja', 'sesje', 'sesji')}, awaria w ${fmtInt(o.num)}: odsetek awarii w nagraniach = ${fmtInt(o.num)} / ${fmtInt(o.den)} = ${fmtPct(o.seen, 2)}. To [[próba wygodna]] (convenience sample).`;
    },
    why: `„Co mamy pod ręką” zwykle różni się od reszty w czymś ważnym: mocny sprzęt pada w ${fmtPct(anchorConvenience())} sesji, słaby w ${fmtPct(CRASH_CHANCE[HW_WEAK])}. Naprawa: losowanie z [[operat|operatu]] (lekcja 5.3) albo warstwy (lekcja 5.7). Samymi nagraniami nic nie naprawimy, bo słabego sprzętu w nich nie ma.`,
    formulas: (s, env) => {
      const o = out(s, env);
      return [shareFormula('odsetek awarii w nagraniach', o.num, 'awarie w nagraniach', o.den, 'nagrania', 2), shiftFormula(o)];
    },
    apply: (s) => ({ ...s, phase: 7 }),
    animate: animate('Do nagrań przechodzą tylko sesje z biurowych komputerów.'),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Tabela zbiera siedem mechanizmów. Liczby z raportu: „wyraźnie dłużej” w Arenie (z rozkładu ${min1(A_SURV.mean)}) — przeżywalność; ${min0(A_SELF.mean)} — samodobór; ${min0(A_INSP)} — paradoks inspekcji; ${min0(A_CUT.truncMean)} — obcięcie (cenzurowanie dałoby ${min1(A_CUT.censMean)}); ${fmtPct(A_LOSS, 2)} — utrata logów; ${fmtPct(anchorConvenience())} — próba wygodna.`,
    why: `Zanim cokolwiek policzysz, zapytaj, jak rekord trafił do tabeli. Większa próba nie pomoże: każdy z tych mechanizmów przesuwa wynik tak samo przy stu i przy milionie sesji (lekcja 5.2).`,
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.12', title: 'Pięć źródeł, pięć różnych średnich — które kłamie?', part: 5, level: 'rdzeń', requires: ['5.2'], defaultSeed: DEFAULT_SEED,
  question: `W piątkowym raporcie o tej samej Stacji stoi: „sesje w Arenie trwają wyraźnie dłużej niż przeciętne”, „ankietowani grają średnio ${min0(A_SELF.mean)}”, „sesje graczy obecnych w Stacji w południe trwają średnio ${min0(A_INSP)}”, „w nowym buildzie sesje trwają ${min0(A_CUT.truncMean)}”, a w innym miejscu „odsetek awarii ${fmtPct(A_LOSS, 2)}” i „w nagraniach QA awarie w ${fmtPct(anchorConvenience())} sesji”. Z pełnych danych serwera wiadomo, że sesja trwa średnio ${min0(TRUE_MEAN)}, a awaria zdarza się w ${fmtPct(TRUE_CRASH, 2)} sesji. Skąd te liczby i jak rozpoznać, który mechanizm je wytworzył?`,
  params: [{
    id: 'tryb', label: 'Co trafia do tabeli', kind: 'choice', default: 'obciecie',
    options: [{ value: 'obciecie', label: 'tylko zakończone' }, { value: 'cenzura', label: 'także trwające, z długością do eksportu' }],
  }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
