/**
 * Lekcja 2.9 — pięć zadań ze specyfikacji: 1 liczbowe, 2 manipulacja, 3 predykcja, 4 wybór, 5 znajdź błąd.
 * Klucze i liczby w treściach są liczone z tabel w model.ts (wartość oczekiwana, wkłady, najczęstsza wartość).
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec, Task } from '../../engine/types';
import {
  DAY_SESSIONS,
  EXTREME_ALT,
  EXTREME_INDEX,
  TABLE,
  Z1,
  Z2,
  Z2_SLIDER,
  Z3_HIT,
  Z3_NEAR,
  Z4_SESSIONS,
  contributions,
  expected,
  guessVerdict,
  modeValues,
  plainMean,
  tiltDeg,
  withExtreme,
  type Table,
} from './model';
import { beamScene, bledow, contribFormula, ev, evLabel, flatCam, pr, probLabels, term, tiltText, xOf } from './scene';

const E = expected(TABLE);
const C = contributions(TABLE);
const X3 = TABLE.values[EXTREME_INDEX];
const P3 = TABLE.probs[EXTREME_INDEX];
const MODE = modeValues(TABLE)[0];
const MODE_P = TABLE.probs[TABLE.values.indexOf(MODE)];
const TASK_CAM = flatCam(19.6, 2.4);

/** „0 × 0,60 = 0,00; 1 × 0,25 = 0,25; …” — wkłady z rachunkiem. */
const contribList = (t: Table): string => t.values.map((v, k) => `${fmtInt(v)} × ${pr(t.probs[k])} = ${ev(v * t.probs[k])}`).join('; ');
/** „0,00 + 0,25 + 0,20 + 0,15 = 0,60”. */
const contribSum = (t: Table): string => `${contributions(t).map(ev).join(' + ')} = ${ev(expected(t))}`;
const tableText = (t: Table): string => t.values.map((v, k) => `${fmtInt(v)} → ${pr(t.probs[k])}`).join('; ');

// ───────────────────────────── zadanie 1: liczbowe ─────────────────────────────

const Z1_E = expected(Z1);
const Z1_ANY = 1 - Z1.probs[0];

// ───────────────────────────── zadanie 2: manipulacja ─────────────────────────────

const Z2_AXIS = Z2.values[Z2.values.length - 1];
const Z2_E = expected(Z2);
/** Położenie podpory w krokach suwaka (całkowite), żeby porównanie z punktem równowagi było dokładne. */
const stepsOf = (x: number): number => Math.round(x / Z2_SLIDER.step);
/** Moment w jednostkach całkowitych: suma (setne masy) × (wartość − podpora) w krokach suwaka. Zero = równowaga. */
function z2Moment(k: number): number {
  return Z2.values.reduce((a, v, j) => a + Math.round(Z2.probs[j] * 100) * (stepsOf(v) - k), 0);
}
const Z2_BALANCE = stepsOf(Z2_E);
const Z2_MODE_MID = (Z2.values[0] + Z2.values[1]) / 2;
const Z2_PLAIN = plainMean(Z2.values);

interface Z2State {
  support: number;
}

const z2Demo: Demo<Z2State> = {
  params: [{ id: 'podpora', label: 'Podpora', kind: 'slider', default: Z2_AXIS / 2, min: Z2_SLIDER.min, max: Z2_SLIDER.max, step: Z2_SLIDER.step, format: (v) => fmtNum(v, 2) }],
  intro: 'Wysokość bloku to jego masa. Przesuwaj podporę i patrz, w którą stronę opada belka.',
  init: (env) => ({ support: stepsOf(typeof env.params.podpora === 'number' ? env.params.podpora : Z2_AXIS / 2) * Z2_SLIDER.step }),
  view: (s): SceneSpec =>
    beamScene({
      table: Z2,
      axisMax: Z2_AXIS,
      support: s.support,
      masses: true,
      massInfo: (k) => `masa ${pr(Z2.probs[k])} przy ${fmtInt(Z2.values[k])}`,
      supportInfo: `podpora w punkcie ${fmtNum(s.support, 2)}`,
      labels: probLabels(Z2, s.support, tiltDeg(Z2, s.support), Z2_AXIS),
      camera: TASK_CAM,
      caption: `Podpora w punkcie ${fmtNum(s.support, 2)}: ${tiltText(tiltDeg(Z2, s.support))}.`,
    }),
  readouts: (s): Readout[] => [
    { label: 'podpora', text: fmtNum(s.support, 2), value: s.support, tag: 'podpora' },
    { label: 'stan belki', text: tiltText(tiltDeg(Z2, s.support)) },
  ],
};

// ───────────────────────────── zadanie 3: predykcja ─────────────────────────────

const Z3_TABLE = withExtreme(TABLE, EXTREME_ALT);
const Z3_E = expected(Z3_TABLE);
const Z3_DOUBLE = 2 * E;

interface Z3State {
  table: Table;
}

const z3Demo: Demo<Z3State> = {
  params: [],
  intro: `Tabela z lekcji, ale seria przy awarii ma ${bledow(EXTREME_ALT)}. Szansa serii bez zmian.`,
  init: () => ({ table: Z3_TABLE }),
  view: (s): SceneSpec => {
    const e = expected(s.table);
    return beamScene({
      table: s.table,
      axisMax: EXTREME_ALT,
      support: e,
      masses: true,
      contrib: true,
      massInfo: (k) => `${bledow(s.table.values[k])} w sesji: szansa ${pr(s.table.probs[k])}`,
      axisTitle: 'liczba błędów w sesji',
      supportInfo: `podpora w punkcie ${ev(e)}`,
      labels: [evLabel(xOf(e, EXTREME_ALT), `wartość oczekiwana: ${ev(e)}`)],
      camera: TASK_CAM,
      caption: 'Słupki przed belką: wkłady. Urósł tylko wkład serii.',
    });
  },
  formulas: (s): LiveFormula[] => [
    {
      result: term('wkład serii', s.table.values[EXTREME_INDEX] * P3, ev(s.table.values[EXTREME_INDEX] * P3), `c${EXTREME_INDEX}`),
      expr: [term('błędy w serii', s.table.values[EXTREME_INDEX], fmtInt(s.table.values[EXTREME_INDEX])), '×', term('szansa serii', P3, pr(P3))],
    },
    contribFormula(s.table),
  ],
};

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '2.9-z1',
    title: 'Nowy build',
    prompt: `Tabela szans liczby błędów na sesję po nowym buildzie: **${tableText(Z1)}**.\n\n**Ile błędów przypada średnio na sesję?** Podaj wartość oczekiwaną.`,
    answer: Z1_E,
    tolerance: 0.005,
    answerText: ev(Z1_E),
    mistakes: [
      { value: plainMean(Z1.values), message: 'To średnia z samych wartości: każda dostała tę samą masę, a szanse są różne.' },
      { value: modeValues(Z1)[0], message: 'To najczęstsza wartość, a pytanie jest o średnią liczbę błędów na sesję.' },
      { value: Z1_ANY, message: 'To odsetek sesji z co najmniej jednym błędem. Sesja z dwoma albo trzema błędami wnosi więcej niż jeden błąd.' },
      { value: Z1.probs[1], message: 'To sama szansa jednego błędu. Do wyniku dochodzą jeszcze sesje z dwoma i trzema błędami.' },
    ],
    solution: [`wkłady (wartość × szansa): ${contribList(Z1)}`, `wartość oczekiwana = suma wkładów = ${contribSum(Z1)}`],
    hints: [
      'Każdą wartość pomnóż przez jej szansę, a potem dodaj wyniki.',
      `Wkłady to ${contributions(Z1).map(ev).join('; ')}.`,
      `Wkłady: ${contribList(Z1)}. Suma: ${contribSum(Z1)}.`,
    ],
    explanation: `Średnio ${ev(Z1_E)} błędu na sesję, choć ${fmtPct(Z1.probs[0])} sesji nie ma żadnego. Największy wkład daje jeden błąd (${ev(contributions(Z1)[1])}), ale rzadkie sesje z trzema błędami (${fmtPct(Z1.probs[3])}) dokładają ${ev(contributions(Z1)[3])}.`,
    samples: { correct: ev(Z1_E), wrong: fmtNum(plainMean(Z1.values), 2) },
  },
  {
    kind: 'manipulacja',
    id: '2.9-z2',
    title: 'Ustaw belkę poziomo',
    prompt: `Na belce stoją masy: **${Z2.values.map((v, k) => `${pr(Z2.probs[k])} przy ${fmtInt(v)}`).join(', ')}**.\n\n**Ustaw podporę tak, żeby belka stała poziomo.** Suwak przesuwa podporę co ${fmtNum(Z2_SLIDER.step, 2)}.`,
    demo: z2Demo,
    hints: [
      'Wkład każdej masy = położenie × masa. Punkt równowagi to suma wkładów.',
      `Wkłady: ${contribList(Z2)}.`,
      `punkt równowagi = ${contribSum(Z2)}. Ustaw podporę w punkcie ${fmtNum(Z2_E, 2)}.`,
    ],
    explanation: `Masa przy ${fmtInt(Z2.values[3])} to tylko ${pr(Z2.probs[3])}, a daje największy wkład: ${ev(contributions(Z2)[3])}. Dlatego punkt równowagi (${fmtNum(Z2_E, 2)}) leży na prawo od dwóch najcięższych mas (przy ${fmtInt(Z2.values[0])} i ${fmtInt(Z2.values[1])}), ale daleko na lewo od środka podziałki (${fmtNum(Z2_AXIS / 2, 2)}).`,
    check(state) {
      const s = state as Z2State;
      const k = stepsOf(s.support);
      const m = z2Moment(k);
      if (m === 0) return { ok: true, status: `Belka stoi poziomo: podpora w punkcie ${fmtNum(s.support, 2)} to punkt równowagi.` };
      const where = `Podpora w punkcie ${fmtNum(s.support, 2)}: ${tiltText(tiltDeg(Z2, s.support))}`;
      const dir = m > 0 ? 'Cięższa jest prawa strona — przesuń podporę w prawo.' : 'Cięższa jest lewa strona — przesuń podporę w lewo.';
      const note =
        k === stepsOf(Z2_MODE_MID) || k === stepsOf(Z2.values[1])
          ? ' Najcięższe masy są blisko, ale lekka masa daleko po prawej ciągnie mocno.'
          : k === stepsOf(Z2_PLAIN)
            ? ' Tu stałaby podpora, gdyby wszystkie masy ważyły tyle samo.'
            : '';
      return { ok: false, status: `${where}. ${dir}${note}` };
    },
    samples: { correct: { podpora: Z2_BALANCE * Z2_SLIDER.step }, wrong: { podpora: Z2.values[1] } },
  },
  {
    kind: 'predykcja',
    id: '2.9-z3',
    title: 'Dłuższa seria',
    prompt: `Tabela z lekcji: ${tableText(TABLE)}. Seria przy awarii modułu sieci wydłuża się z ${bledow(X3)} do ${bledow(EXTREME_ALT)}; szansa serii dalej wynosi ${pr(P3)}.\n\n**Gdzie przesunie się punkt równowagi?**`,
    input: { type: 'slider', min: 0, max: X3, step: 0.05, format: (v) => fmtFixed(v, 2) },
    hints: [
      'Zmienia się tylko jedna wartość w tabeli. Który wkład się zmieni, a które zostaną?',
      `Wkład serii był ${fmtInt(X3)} × ${pr(P3)} = ${ev(C[EXTREME_INDEX])}. Pozostałe wkłady: ${C.slice(0, EXTREME_INDEX).map(ev).join('; ')}.`,
      `Nowy wkład serii = ${fmtInt(EXTREME_ALT)} × ${pr(P3)} = ${ev(EXTREME_ALT * P3)}. Wartość oczekiwana = ${contribSum(Z3_TABLE)}.`,
    ],
    explanation: `Wkład serii rośnie z ${ev(C[EXTREME_INDEX])} do ${ev(EXTREME_ALT * P3)}, pozostałe zostają, więc punkt równowagi przesuwa się z ${ev(E)} do ${ev(Z3_E)}.`,
    demo: z3Demo,
    reveal(answer, state) {
      const s = state as Z3State;
      const truth = expected(s.table);
      const g = Number(answer);
      const verdict = guessVerdict(g, truth, Z3_HIT, Z3_NEAR);
      const grow = `Wkład serii rośnie z ${ev(C[EXTREME_INDEX])} do ${ev(contributions(s.table)[EXTREME_INDEX])}, reszta bez zmian: ${contribSum(s.table)}.`;
      let comment = grow;
      if (verdict === 'trafione') comment = `Trafione. ${grow}`;
      else if (Math.abs(g - Z3_DOUBLE) <= Z3_HIT) comment = `${fmtFixed(Z3_DOUBLE, 2)} to „dwa razy więcej”: tak byłoby, gdyby podwoiły się wszystkie wartości. Podwoiła się tylko seria. ${grow}`;
      else if (g > truth) comment = `Za daleko. ${grow}`;
      else comment = `Za blisko. Seria jest rzadka, ale jej wkład rośnie razem z liczbą błędów. ${grow}`;
      return { truthText: ev(truth), verdict, comment };
    },
    samples: { correct: Math.round(Z3_E / 0.05) * 0.05, wrong: Z3_DOUBLE },
  },
  {
    kind: 'wybor',
    id: '2.9-z4',
    title: 'Co znaczy wartość oczekiwana',
    prompt: `Oczekiwana liczba błędów na sesję wynosi **${ev(E)}** (tabela z lekcji: ${tableText(TABLE)}).\n\n**Które zdanie jest prawdziwe?**`,
    options: [
      {
        id: 'suma',
        text: `W ${fmtInt(Z4_SESSIONS)} sesjach spodziewamy się około ${fmtInt(Z4_SESSIONS * E)} błędów.`,
        correct: true,
        why: `oczekiwana liczba błędów = liczba sesji × wartość oczekiwana = ${fmtInt(Z4_SESSIONS)} × ${ev(E)} = ${fmtInt(Z4_SESSIONS * E)}. Wartości oczekiwane się sumują.`,
      },
      {
        id: 'odsetek',
        text: `${fmtPct(E)} sesji ma co najmniej jeden błąd.`,
        correct: false,
        why: `Kusi, bo ${ev(E)} wygląda jak odsetek. Ale to średnia liczba błędów, a nie szansa. Sesji z co najmniej jednym błędem jest ${fmtPct(1 - TABLE.probs[0])}: tyle razem dają sesje z ${fmtList(TABLE.values.slice(1).map((v) => fmtInt(v)))} błędami.`,
      },
      {
        id: 'typowa',
        text: 'Typowa sesja ma jeden błąd.',
        correct: false,
        why: `Kusi, bo ${ev(E)} po zaokrągleniu daje 1. Ale najczęstsza wartość to ${fmtInt(MODE)}: tyle błędów ma ${fmtPct(MODE_P)} sesji. Wartość oczekiwana to średnia na dłuższą metę, a nie opis pojedynczej sesji.`,
      },
      {
        id: 'granica',
        text: `Żadna sesja nie ma więcej niż ${ev(E)} błędu.`,
        correct: false,
        why: `Kusi, bo słowo „oczekiwana” brzmi jak górna granica. Ale ${fmtPct(P3)} sesji ma serię ${bledow(X3)} — i to one mocno podnoszą średnią.`,
      },
    ],
    hints: [
      'Wartość oczekiwana to średnia liczba błędów na sesję. Co mówi o sumie z wielu sesji, a co o jednej sesji?',
      `Sprawdź każde zdanie na tabeli: ile sesji ma jakikolwiek błąd, jaka wartość jest najczęstsza i jaka największa.`,
      `${fmtInt(Z4_SESSIONS)} × ${ev(E)} = ${fmtInt(Z4_SESSIONS * E)} — pierwsze zdanie jest prawdziwe. Sesji z błędem jest ${fmtPct(1 - TABLE.probs[0])}, a nie ${fmtPct(E)}; najczęstsza wartość to ${fmtInt(MODE)}; ${fmtPct(P3)} sesji ma ${bledow(X3)}.`,
    ],
    explanation: `Wartość oczekiwana odpowiada na pytanie „ile w sumie”: w ${fmtInt(DAY_SESSIONS)} sesjach to ${fmtInt(DAY_SESSIONS * E)} błędów, w ${fmtInt(Z4_SESSIONS)} — ${fmtInt(Z4_SESSIONS * E)}. Nie jest ani odsetkiem, ani opisem typowej sesji, ani górną granicą.`,
    samples: { correct: ['suma'], wrong: ['odsetek'] },
  },
  {
    kind: 'znajdz-blad',
    id: '2.9-z5',
    title: 'Raport o błędach',
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Tabela szans liczby błędów na sesję: ${tableText(TABLE)}.`,
    segments: [
      { id: 's1', text: `Wartość oczekiwana to ${ev(E)} błędu na sesję,`, isError: false, why: `Zgadza się: ${contribSum(TABLE)}.` },
      {
        id: 's2',
        text: 'czyli prawie każda sesja ma jakiś błąd.',
        isError: true,
        why: `${fmtPct(TABLE.probs[0])} sesji nie ma żadnego błędu. Wartość oczekiwana bliska 1 nie mówi, ile sesji ma błąd — średnią podnoszą rzadkie sesje z wieloma błędami.`,
      },
      { id: 's3', text: `Przy ${fmtInt(DAY_SESSIONS)} sesjach spodziewamy się około ${fmtInt(DAY_SESSIONS * E)} błędów.`, isError: false, why: `Zgadza się: ${fmtInt(DAY_SESSIONS)} × ${ev(E)} = ${fmtInt(DAY_SESSIONS * E)}.` },
      {
        id: 's4',
        text: `Serie po ${bledow(X3)} to tylko ${fmtPct(P3)} sesji, więc bez nich obraz się nie zmieni.`,
        isError: true,
        why: `Ich wkład to ${fmtInt(X3)} × ${pr(P3)} = ${ev(C[EXTREME_INDEX])}, czyli ${fmtPct(C[EXTREME_INDEX] / E)} wartości oczekiwanej. Rzadkie, ale duże wartości mocno przesuwają średnią.`,
      },
    ],
    correctReasoning: `Wkłady: ${contribList(TABLE)}; razem ${contribSum(TABLE)}. Najczęstsza wartość to ${fmtInt(MODE)} (${fmtPct(MODE_P)} sesji). Przy ${fmtInt(DAY_SESSIONS)} sesjach oczekujemy ${fmtInt(DAY_SESSIONS * E)} błędów, z czego ${fmtInt(DAY_SESSIONS * C[EXTREME_INDEX])} pochodzi z sesji z serią.`,
    hints: [
      'Liczby z tabeli są policzone dobrze. Szukaj wniosków, które z tych liczb nie wynikają.',
      `Sprawdź, jaka część sesji nie ma żadnego błędu, i ile wnoszą do wartości oczekiwanej sesje z serią.`,
      `Błędne są fragmenty drugi i czwarty. ${fmtPct(TABLE.probs[0])} sesji nie ma błędu, więc „prawie każda sesja ma błąd” jest fałszem. Seria wnosi ${ev(C[EXTREME_INDEX])} z ${ev(E)}, czyli ${fmtPct(C[EXTREME_INDEX] / E)}.`,
    ],
    explanation: 'Dwa błędy z pułapek tej lekcji: wartość oczekiwana wzięta za opis typowej sesji i rzadka skrajność uznana za nieważną.',
    samples: { correct: ['s2', 's4'], wrong: ['s2'] },
  },
];
