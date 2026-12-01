/**
 * Lekcja 0.3 — piaskownica: wybór jednostki (próbka / zdarzenie / sesja / gracz / dzień), wybór pytania
 * (odsetek w Arenie, średnia liczba błędów, średni czas sesji) i odstęp zapisu próbek.
 * Świat ze strumienia kroków — przy ustawieniach domyślnych ten sam ruch co w krokach.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, FormulaTerm, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { DOTS_MIN_INTERVAL, INTERVAL, LEVELS, QUESTIONS, SANDBOX_INTERVALS, STREAM_WORLD, drawWorld, measure, rowsAt, totals, type Level, type Question, type World } from './model';
import {
  CAM,
  actors,
  barItems,
  dayBlockItems,
  dayInfoLabels,
  dayLabels,
  denseItems,
  dotItems,
  eventItems,
  everyText,
  gridLines,
  laneLabels,
  layoutOf,
  levelTable,
  scaleLabel,
  sessionBlockItems,
  titleLabels,
  userBlockItems,
} from './scene';

export interface SandboxState {
  world: World;
  level: Level;
  question: Question;
  interval: number;
}

const LEVEL_LABEL: Record<Level, string> = { probka: 'próbka', zdarzenie: 'zdarzenie z logu', sesja: 'sesja', uzytkownik: 'gracz', dzien: 'dzień' };
/** Mianownik słownie (dopełniacz liczby mnogiej) i liczba mnoga. */
const UNITS: Record<Level, { gen: string; nom: string; table: string }> = {
  probka: { gen: 'próbek', nom: 'próbki', table: 'próbek' },
  zdarzenie: { gen: 'zdarzeń', nom: 'zdarzenia', table: 'zdarzeń' },
  sesja: { gen: 'sesji', nom: 'sesje', table: 'sesji' },
  uzytkownik: { gen: 'graczy', nom: 'gracze', table: 'graczy' },
  dzien: { gen: 'dni', nom: 'dni', table: 'dni' },
};
const QUESTION_LABEL: Record<Question, string> = { arena: 'odsetek w Arenie', bledy: 'średnia liczba błędów', czas: 'średni czas sesji' };

/** Na jakie pytanie odpowiada miara policzona na danym poziomie. */
export function answers(level: Level, q: Question, interval: number): string {
  const table: Record<Question, Record<Level, string>> = {
    arena: {
      probka: 'jaką część czasu gry spędza się w Arenie',
      zdarzenie: 'jaka część zdarzeń z logu dzieje się w Arenie',
      sesja: 'jaka część sesji zagląda do Areny',
      uzytkownik: 'jaka część graczy była w Arenie choć raz',
      dzien: 'w jakiej części dni ktokolwiek był w Arenie',
    },
    bledy: {
      probka: `ile błędów przypada na jedną próbkę, czyli na ${fmtInt(interval)} s gry`,
      zdarzenie: 'jaka część zdarzeń z logu to błędy',
      sesja: 'ile błędów ma średnio jedna sesja',
      uzytkownik: 'ile błędów ma średnio jeden gracz przez trzy dni',
      dzien: 'ile błędów jest średnio jednego dnia',
    },
    czas: {
      probka: 'jak długa jest sesja, w której trwa losowo wybrana chwila gry — długie sesje ważą więcej',
      zdarzenie: 'jak długa jest sesja, z której pochodzi losowo wybrane zdarzenie z logu',
      sesja: 'jak długo trwa przeciętna sesja',
      uzytkownik: 'jak długie sesje ma przeciętny gracz — każdy gracz waży tyle samo',
      dzien: 'jak długie sesje są przeciętnego dnia — każdy dzień waży tyle samo',
    },
  };
  return table[q][level];
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback);

function view(s: SandboxState): SceneSpec {
  const w = s.world;
  const L = layoutOf(w);
  const t = totals(w, s.interval);
  const n = rowsAt(s.level, t);
  const title = `${QUESTION_LABEL[s.question]}, jednostka: ${LEVEL_LABEL[s.level]}`;
  const counter = `wierszy w tabeli ${UNITS[s.level].table}: ${fmtInt(n)}`;
  const overlays = [levelTable(w, s.level, s.interval, `tabela ${UNITS[s.level].table}: wiersz = ${LEVEL_LABEL[s.level]}`)];
  const head = [...titleLabels(title, counter), ...dayLabels()];
  if (s.level === 'probka' || s.level === 'zdarzenie') {
    const dense = s.level === 'probka' && s.interval < DOTS_MIN_INTERVAL;
    return {
      camera: CAM,
      actors: actors({
        bars: barItems(w, L),
        dots: s.level === 'probka' ? (dense ? denseItems(w, L) : dotItems(w, L, s.interval)) : [],
        events: s.level === 'zdarzenie' ? eventItems(w, L) : [],
        units: [],
        lines: gridLines(L),
        labels: [...head, ...laneLabels(), ...scaleLabel(L)],
      }),
      overlays,
      caption:
        s.level === 'zdarzenie'
          ? 'Kreski nad paskami: zdarzenia z logu (pomarańczowe to błędy).'
          : dense
            ? `Przy zapisie ${everyText(s.interval)} próbek jest ${fmtInt(t.samples)} — za dużo na osobne klocki. Pasek ma gęsty wzór: jaśniejszy pomarańczowy to czas w Arenie.`
            : 'Wąskie klocki na paskach to próbki: niebieskie poza Areną, pomarańczowe w Arenie.',
    };
  }
  if (s.level === 'sesja') {
    return {
      camera: CAM,
      actors: actors({ bars: sessionBlockItems(w, L, s.interval), dots: [], events: [], units: [], lines: gridLines(null), labels: [...head, ...laneLabels()] }),
      overlays,
      caption: 'Klocek = sesja. Pomarańczowy: choć jedna próbka sesji w Arenie.',
    };
  }
  if (s.level === 'uzytkownik') {
    return {
      camera: CAM,
      actors: actors({ bars: [], dots: [], events: [], units: userBlockItems(w, s.interval), lines: gridLines(null), labels: [...head, ...laneLabels()] }),
      overlays,
      caption: 'Klocek = gracz. Pomarańczowy: choć jedna sesja gracza w Arenie.',
    };
  }
  return {
    camera: CAM,
    actors: actors({ bars: [], dots: [], events: [], units: dayBlockItems(w, s.interval), lines: gridLines(null), labels: [...head, ...dayInfoLabels(w, s.interval)] }),
    overlays,
    caption: 'Klocek = dzień, w którym sesje się zaczęły. Pod klockiem: aktywni gracze i sesje.',
  };
}

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const r1 = (x: number): number => Math.round(x * 10) / 10;

/** Wzór słowny miary na bieżącym poziomie (z podstawieniem). Licznik ułamkowy zaokrąglony do 0,1 przed dzieleniem — pokazane liczby dają pokazany wynik. */
export function measureFormula(s: SandboxState): LiveFormula {
  const m = measure(s.world, s.level, s.question, s.interval);
  const u = UNITS[s.level];
  const denLabel = s.question === 'czas' && s.level === 'dzien' ? 'dni z sesjami' : `${s.level === 'uzytkownik' ? 'wszyscy' : 'wszystkie'} ${u.nom}`;
  const den = term(denLabel, m.den, fmtInt(m.den));
  const note = `Odpowiada na pytanie: ${answers(s.level, s.question, s.interval)}.`;
  if (s.question === 'arena') {
    const what = s.level === 'probka' || s.level === 'zdarzenie' ? `${u.nom} w Arenie` : `${u.nom} z Areną`;
    const v = m.num / m.den;
    return { result: term(`odsetek ${u.gen} w Arenie`, v, fmtPct(v), 'arena'), expr: [term(what, m.num, fmtInt(m.num), 'arena'), '/', den], note };
  }
  if (s.question === 'bledy') {
    const v = m.num / m.den;
    const name = { probka: 'błędy na próbkę', zdarzenie: 'część zdarzeń, które są błędami', sesja: 'błędy na sesję', uzytkownik: 'błędy na gracza', dzien: 'błędy na dzień' }[s.level];
    const text = s.level === 'zdarzenie' ? fmtPct(v, 1) : fmtNum(v, s.level === 'probka' ? 4 : 2);
    return { result: term(name, v, text, 'bledy'), expr: [term('wszystkie błędy', m.num, fmtInt(m.num), 'bledy'), '/', den], note };
  }
  const numShown = r1(m.num);
  const v = numShown / m.den;
  const numLabel =
    s.level === 'sesja'
      ? 'suma długości sesji (min)'
      : s.level === 'probka' || s.level === 'zdarzenie'
        ? `suma długości sesji przy każdym wierszu (min)`
        : `suma średnich długości sesji ${u.gen} (min)`;
  return { result: term('średni czas sesji (min)', v, fmtNum(v, 1)), expr: [term(numLabel, numShown, fmtNum(numShown, 1)), '/', den], note };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'jednostka',
      label: 'Jednostka (co jest jednym wierszem)',
      kind: 'choice',
      default: 'probka',
      options: LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] })),
    },
    {
      id: 'pytanie',
      label: 'Pytanie',
      kind: 'choice',
      default: 'arena',
      options: QUESTIONS.map((q) => ({ value: q, label: QUESTION_LABEL[q] })),
    },
    { id: 'odstep', label: 'Odstęp zapisu próbek', kind: 'slider', default: INTERVAL, values: [...SANDBOX_INTERVALS], format: (v) => `${fmtInt(v)} s` },
  ],
  intro: `Ten sam ruch co w krokach. Wybierz pytanie i jednostkę: scena zwija się do wybranego poziomu, a wzór liczy miarę na tej tabeli. Sprawdź, jak „odsetek w Arenie” zmienia znaczenie od próbki do gracza i dlaczego „średni czas sesji” liczony po próbkach wychodzi dłuższy niż po sesjach. Suwak odstępu zapisu zmienia tylko liczbę próbek.`,
  init(env) {
    const v = env.params.odstep;
    return {
      world: drawWorld(env.rng(STREAM_WORLD)),
      level: pick(env.params.jednostka, LEVELS, 'probka'),
      question: pick(env.params.pytanie, QUESTIONS, 'arena'),
      interval: typeof v === 'number' && SANDBOX_INTERVALS.includes(v) ? v : INTERVAL,
    };
  },
  view,
  formulas(s) {
    return [measureFormula(s)];
  },
  readouts(s): Readout[] {
    const t = totals(s.world, s.interval);
    const n = rowsAt(s.level, t);
    const f = measureFormula(s);
    return [
      { label: `wierszy w tabeli próbek (zapis ${everyText(s.interval)})`, text: fmtInt(t.samples), value: t.samples, tag: 'probki' },
      { label: `wierszy na bieżącym poziomie (n, ${UNITS[s.level].gen})`, text: fmtInt(n), value: n, strong: true },
      { label: f.result.label, text: f.result.text, value: f.result.value, strong: true },
      { label: 'odpowiada na pytanie', text: answers(s.level, s.question, s.interval) },
    ];
  },
};
