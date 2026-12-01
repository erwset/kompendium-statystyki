/**
 * Lekcja 1.10 — zadania:
 *   1. zgadnij korelację z chmury (liczbowe ze sceną — scena musi być widoczna PRZED odpowiedzią,
 *      a predykcja pokazuje scenę dopiero po niej; odpowiedź stała z ziarna domyślnego),
 *   2. korelacja ręcznie (Tunel, cztery pomiary),
 *   3. czwórka Anscombe’a (wybór),
 *   4. bot: najmniejsza liczba obiektów, przy której korelacja przekracza 0,5 (manipulacja),
 *   5. znajdź błąd w raporcie.
 */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, ManipulationTask, NumericTask, SceneSpec, Task } from '../../engine/types';
import {
  ANSCOMBE,
  ANSCOMBE_GOOD,
  BIG_N,
  BOT_BASE_N,
  BOT_DEFAULT,
  BOT_MS,
  BOT_R_LIMIT,
  BOT_SLIDER,
  BOT_TYPICAL,
  GUESS_REF,
  REPORT,
  STREAM_TASK1,
  TASK1_HIT,
  TASK1_LOW,
  TASK1_R,
  TUNNEL,
  TUNNEL_MIXED,
  TUNNEL_X,
  TUNNEL_Y,
  UNIT,
  drawTask1,
  pairStats,
  scanBot,
  stepNo,
  withoutFarthest,
  withoutOutlierY,
  type BotScan,
  type Pair,
} from './model';
import { FLAT, FLAT_CAM, Y_TITLE, axesActors, ballsActor, botScene, f2, f3, floorActor, meanLines, niceDomain, plotOf, pointItems, sesji } from './scene';
import { BOT_PARAM, botState } from './traps';

const numParam = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

// ───────────────────────────── 1. zgadnij korelację ─────────────────────────────

const guessDemo: Demo<Pair> = {
  params: [],
  init: (env) => drawTask1(env.rng(STREAM_TASK1)),
  view: (pair): SceneSpec => {
    const xs = Array.from(pair.x);
    const ys = Array.from(pair.y);
    const p = plotOf(niceDomain(Math.min(...xs), Math.max(...xs)), niceDomain(Math.min(...ys), Math.max(...ys)), 'obiekty w kadrze', Y_TITLE, FLAT);
    const st = pairStats(xs, ys);
    return {
      camera: FLAT_CAM,
      actors: [floorActor(p), ...axesActors(p, { xCount: 5, yCount: 4, xFmt: (v) => fmtInt(v) }), meanLines(p, st.mx, st.my), ballsActor(pointItems(p, xs, ys, 'g', { size: 0.26 }))],
      caption: `${sesji(xs.length)} z Areny. Przerywane linie: średnie obu kolumn.`,
    };
  },
};

const lowMid = (TASK1_LOW[0] + TASK1_LOW[1]) / 2;
const lowTol = (TASK1_LOW[1] - TASK1_LOW[0]) / 2;

const guessTask: NumericTask = {
  kind: 'liczbowe',
  id: '1.10-z1',
  title: 'Zgadnij korelację z chmury',
  prompt: `Na scenie ${sesji(BIG_N)} z Areny: obiekty w kadrze i czas klatki. Bez liczenia, tylko z wyglądu chmury: **ile wynosi korelacja?** Wpisz liczbę od −1 do 1.`,
  answer: TASK1_R,
  tolerance: TASK1_HIT,
  answerText: f2(TASK1_R),
  demo: guessDemo,
  mistakes: [
    {
      value: lowMid,
      tolerance: lowTol,
      message: `Za nisko — to najczęstszy błąd. Ludzie zaniżają średnie korelacje: przy umiarkowanym związku chmura wygląda prawie okrągło, a wyraźną smugę widać dopiero przy korelacji około ${fmtNum(GUESS_REF.smear, 1)}.`,
    },
    { value: -TASK1_R, tolerance: TASK1_HIT, message: 'Zły znak. Chmura idzie w górę w prawo: więcej obiektów zwykle idzie z dłuższą klatką, więc korelacja jest dodatnia.' },
  ],
  hints: [
    'Wyobraź sobie pochyłą linię przez środek chmury. Jak szeroka jest smuga wokół niej w porównaniu z jej długością?',
    `Przy korelacji 0 chmura jest okrągła, przy ${fmtNum(GUESS_REF.narrow, 1)} to wąska smuga. Przy ${fmtNum(GUESS_REF.mid, 1)} wciąż wygląda jak dość pulchna elipsa.`,
    `Komputer liczy tak jak w kroku ${fmtInt(stepNo('korelacja'))}: korelacja = suma iloczynów wyników z / liczba sesji = ${fmtFixed(TASK1_R * BIG_N, 2)} / ${fmtInt(BIG_N)} = ${f2(TASK1_R)}.`,
  ],
  solution: [
    'Korelacja = średni iloczyn wyników z obu kolumn.',
    `Dla tej chmury: suma iloczynów wyników z = ${fmtFixed(TASK1_R * BIG_N, 2)}, liczba sesji = ${fmtInt(BIG_N)}.`,
    `${fmtFixed(TASK1_R * BIG_N, 2)} / ${fmtInt(BIG_N)} = ${f2(TASK1_R)}.`,
  ],
  explanation: `Korelacja tej chmury wynosi ${f2(TASK1_R)}. Na oko wygląda słabiej: przy takiej korelacji chmura jest jeszcze szeroką elipsą. Ludzie systematycznie zaniżają średnie korelacje, dlatego liczbę zawsze licz, a wykres oglądaj, żeby sprawdzić kształt.`,
  samples: { correct: f2(TASK1_R), wrong: fmtNum(lowMid, 2) },
};

// ───────────────────────────── 2. korelacja ręcznie ─────────────────────────────

const T = TUNNEL;
const list = (xs: readonly number[]): string => xs.map((v) => fmtNum(v)).join(', ');
const sxT = fmtFixed(T.sx, 3);
const syT = fmtFixed(T.sy, 3);
const prodT = fmtFixed(Number(sxT.replace(',', '.')) * Number(syT.replace(',', '.')), 3);

const tunnelTask: NumericTask = {
  kind: 'liczbowe',
  id: '1.10-z2',
  title: 'Korelacja w Tunelu',
  prompt: `Cztery pomiary z Tunelu. Awatary w kadrze: ${list(TUNNEL_X)}. Czas klatki (ms): ${list(TUNNEL_Y)} (w tej samej kolejności).\n\n**Ile wynosi korelacja liczby awatarów z czasem klatki?** Odchylenia licz przez liczbę pomiarów, jak w lekcji. Podaj dwa miejsca po przecinku.`,
  answer: T.r,
  tolerance: 0.01,
  answerText: f2(T.r),
  mistakes: [
    { value: T.cov, tolerance: 0.01, message: 'To kowariancja. Ma jednostkę (awatary × ms). Żeby dostać korelację, podziel ją przez oba odchylenia standardowe.' },
    { value: TUNNEL_MIXED, tolerance: 0.01, message: 'Kowariancja podzielona przez liczbę − 1, a odchylenia standardowe przez liczbę. Korelacja nie może przekroczyć 1 — licz wszystko tak samo.' },
  ],
  hints: [
    'Najpierw średnie obu kolumn. Potem dla każdego pomiaru: odchylenie od średniej w obu kolumnach i pole = iloczyn odchyleń.',
    `Kowariancja = suma pól / liczba = ${fmtNum(T.sumAreas)} / ${fmtInt(T.n)} = ${fmtNum(T.cov)}. Odchylenia standardowe: pierwiastek z (${fmtNum(T.ssx)} / ${fmtInt(T.n)}) = ${sxT} i pierwiastek z (${fmtNum(T.ssy)} / ${fmtInt(T.n)}) = ${syT}.`,
    `Średnie ${fmtNum(T.mx)} i ${fmtNum(T.my)}. Odchylenia od średnich — x: ${list(T.dx)}; y: ${list(T.dy)}. Pola: ${list(T.areas)}, suma ${fmtNum(T.sumAreas)}. Kowariancja = ${fmtNum(T.sumAreas)} / ${fmtInt(T.n)} = ${fmtNum(T.cov)}. Odchylenia standardowe: ${sxT} i ${syT}. Korelacja = ${fmtNum(T.cov)} / (${sxT} × ${syT}) = ${fmtNum(T.cov)} / ${prodT} = ${f2(T.r)}.`,
  ],
  solution: [
    `Średnie: awatary ${fmtNum(T.mx)}, czas klatki ${fmtNum(T.my)} ms.`,
    `Odchylenia od średnich — awatary: ${list(T.dx)}; czas klatki: ${list(T.dy)}. Pola (odchylenie od średniej x × odchylenie od średniej y): ${list(T.areas)}; kowariancja = ${fmtNum(T.sumAreas)} / ${fmtInt(T.n)} = ${fmtNum(T.cov)}.`,
    `Odchylenia standardowe: ${sxT} i ${syT}.`,
    `Korelacja = ${fmtNum(T.cov)} / (${sxT} × ${syT}) = ${fmtNum(T.cov)} / ${prodT} = ${f2(T.r)}.`,
  ],
  explanation: `Korelacja wynosi ${f2(T.r)}: wyraźny związek, choć tylko z czterech pomiarów. Kowariancja ${fmtNum(T.cov)} sama nie mówi o sile — dopiero po podzieleniu przez oba odchylenia standardowe dostajemy liczbę bez jednostki.`,
  samples: { correct: f2(T.r), wrong: fmtNum(T.cov) },
};

// ───────────────────────────── 3. czwórka Anscombe’a ─────────────────────────────

const ANS_R = f2(ANSCOMBE[0].r);
const N_ANS = ANSCOMBE[0].x.length;

const anscombeTask: ChoiceTask = {
  kind: 'wybor',
  id: '1.10-z3',
  title: 'Która korelacja mówi prawdę?',
  prompt: `Przypomnij sobie cztery wykresy z kroku ${fmtInt(stepNo('anscombe'))}. W każdym korelacja wynosi ${ANS_R}.\n\n**W którym zbiorze ta liczba dobrze opisuje związek obiektów z czasem klatki?**`,
  options: [
    {
      id: 'I',
      text: 'I: punkty rozrzucone wokół jednej pochyłej linii, bez wyraźnego wzoru',
      correct: true,
      why: `Tak. Rozrzut wokół jednej prostej, bez łuku i bez punktu, który sam ciągnie wynik. Tu korelacja ${ANS_R} dobrze streszcza związek.`,
    },
    {
      id: 'II',
      text: 'II: punkty leżą bardzo równo, ale na łuku',
      correct: false,
      why: 'Kusi, bo punkty leżą bardzo równo. Ale na łuku: korelacja mierzy dopasowanie do prostej, a tu zależność jest wygięta. Prosta źle ją streszcza.',
    },
    {
      id: 'III',
      text: `III: ${fmtInt(N_ANS - 1)} punktów idealnie na prostej i jeden wysoko nad nią`,
      correct: false,
      why: `Kusi, bo ${fmtInt(N_ANS - 1)} punktów leży idealnie na prostej. Ale jeden odstający obniża korelację: bez niego wynosi ${fmtFixed(withoutOutlierY(ANSCOMBE[2]), 3)}. Liczba ${ANS_R} nie opisuje ani prostej, ani odstającego.`,
    },
    {
      id: 'IV',
      text: `IV: ${fmtInt(N_ANS - 1)} sesji z tą samą liczbą obiektów i jedna daleko w prawo`,
      correct: false,
      why: `Kusi, bo korelacja jest wysoka. Ale tworzy ją jeden punkt${Number.isFinite(withoutFarthest(ANSCOMBE[3])) ? '' : ': bez niego nie da się jej nawet policzyć, bo pozostałe sesje mają tę samą liczbę obiektów'}.`,
    },
  ],
  hints: [
    'Przy każdym wykresie zapytaj: co by się stało z korelacją po usunięciu jednego punktu?',
    'A potem: czy punkty układają się wokół prostej, czy wokół czegoś innego?',
    'Łuk (II) to zależność wygięta; w III i IV wynik zależy od jednego punktu. Zostaje tylko I.',
  ],
  explanation: `Dobrze opisuje tylko zbiór ${ANSCOMBE[ANSCOMBE_GOOD].name}. Ta sama korelacja ${ANS_R} pasuje do czterech zupełnie różnych światów, dlatego przed liczbą zawsze patrz na wykres.`,
  samples: { correct: [ANSCOMBE[ANSCOMBE_GOOD].name], wrong: ['III'] },
};

// ───────────────────────────── 4. bot ─────────────────────────────

interface BotTaskState {
  botX: number;
  r: number;
  r0: number;
  scan: BotScan;
}

const botTaskDemo: Demo<BotTaskState & { pair: Pair }> = {
  intro: `${sesji(BOT_BASE_N)} bez związku i bot z czasem klatki ${fmtInt(BOT_MS)} ms.`,
  params: [BOT_PARAM],
  init: (env) => {
    const s = botState(env, numParam(env, 'botX', BOT_SLIDER.min));
    return { botX: s.botX, r: s.st.r, r0: s.r0, scan: scanBot(s.base), pair: s.pair };
  },
  view: (s) => botScene(s.pair, s.r, 'Wyróżniona kulka to bot. Prostokąty od środka chmury do każdej sesji.'),
};

const LIM = fmtNum(BOT_R_LIMIT, 1);

const botTask: ManipulationTask = {
  kind: 'manipulacja',
  id: '1.10-z4',
  title: 'Ile obiektów potrzebuje bot',
  prompt: `Sesje na scenie nie mają ze sobą żadnego związku. Do tego jeden bot z czasem klatki ${fmtInt(BOT_MS)} ms.\n\n**Ustaw najmniejszą liczbę obiektów bota, przy której korelacja przekracza ${LIM}.**`,
  demo: botTaskDemo,
  check(state) {
    const s = state as BotTaskState;
    const x = Math.round(s.botX);
    const head = `Korelacja teraz ${f3(s.r)}; bez bota ${f3(s.r0)}.`;
    if (s.r > BOT_R_LIMIT) {
      if (s.scan.threshold !== null && x === s.scan.threshold) return { ok: true, status: `${head} Przekracza ${LIM}, a przy mniejszej liczbie obiektów jeszcze nie.` };
      return { ok: false, status: `${head} Przekracza ${LIM}, ale da się to osiągnąć mniejszą liczbą obiektów.` };
    }
    return { ok: false, status: `${head} Nie przekracza ${LIM}.` };
  },
  hints: [
    'Zacznij od najmniejszej liczby obiektów i przesuwaj suwak w prawo, patrząc na korelację.',
    `Prostokąt bota rośnie z każdym krokiem: jego pole = (obiekty bota − średnia obiektów) × (${fmtInt(BOT_MS)} − średni czas klatki). Szukasz pierwszego ustawienia, przy którym korelacja jest większa niż ${LIM}.`,
    `Krok po kroku: (1) ustaw ${fmtInt(BOT_SLIDER.min)} i odczytaj korelację; (2) przesuwaj o ${fmtInt(BOT_SLIDER.step)} w prawo i za każdym razem porównaj korelację z ${LIM}; (3) zatrzymaj się przy pierwszym ustawieniu, przy którym korelacja jest większa niż ${LIM} — poprzednie musi dawać najwyżej ${LIM}. Przy tych ustawieniach odpowiedź wypada zwykle między ${fmtInt(BOT_TYPICAL[0])} a ${fmtInt(BOT_TYPICAL[1])} obiektów.`,
  ],
  explanation: 'Jedna sesja — bot albo błąd zapisu — może zrobić „silną korelację” z danych bez żadnego związku, bo daje prostokąt większy niż wszystkie pozostałe razem. Dlatego przed korelacją oglądaj wykres, a przy podejrzanych punktach sprawdź korelację rangową (lekcja 1.11).',
  samples: { correct: { botX: BOT_DEFAULT.threshold ?? BOT_SLIDER.max }, wrong: { botX: BOT_SLIDER.max } },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const findError: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '1.10-z5',
  title: 'Raport o obiektach i klatce',
  prompt: 'Zaznacz fragmenty raportu, w których jest błąd.',
  context: `Raport po analizie ${sesji(BIG_N)} z Areny: średnia liczba obiektów w kadrze i średni czas klatki każdej sesji.`,
  segments: [
    { id: 's1', text: `Korelacja obiektów z czasem klatki wynosi ${fmtNum(REPORT.r, 1)}.`, isError: false, why: 'To zwykły opis: kierunek i siła związku liniowego w tych danych.' },
    {
      id: 's2',
      text: `Kowariancja ${fmtInt(REPORT.cov)} jest dużo większa od ${fmtNum(REPORT.r, 1)}, więc to bardzo silny związek.`,
      isError: true,
      why: `Kowariancja ma jednostkę (obiekty × ms) i zależy od skali: w setkach obiektów wyszłaby ${krotnie(UNIT)} mniejsza. Jej wielkości nie da się porównać z korelacją ani odczytać z niej siły.`,
    },
    { id: 's3', text: `Korelacja FPS z obiektami wynosi −${fmtNum(REPORT.r, 1)} — związek jest słabszy, bo ujemny.`, isError: true, why: 'Znak mówi o kierunku: więcej obiektów, mniej klatek na sekundę. Siła to wartość bez znaku — tak samo silny związek jak przy czasie klatki.' },
    { id: 's4', text: 'Ograniczenie liczby obiektów na pewno przyspieszy klatkę.', isError: true, why: 'Korelacja nie wskazuje przyczyny. Obie kolumny mogą zależeć od trzeciej, na przykład od ustawień grafiki (pierwsza pułapka).' },
    { id: 's5', text: 'Przed wnioskiem obejrzałem wykres punktowy.', isError: false, why: 'Dobry odruch: wykres pokazuje łuk, odstające punkty i grupy, których jedna liczba nie widzi.' },
  ],
  correctReasoning: `Siłę związku liniowego mierzy korelacja bez znaku: ${fmtNum(REPORT.r, 1)} i −${fmtNum(REPORT.r, 1)} to ten sam związek, tylko w przeciwnych kierunkach. Kowariancja zależy od jednostek, więc nie mówi o sile. Żadna z tych liczb nie mówi, co jest przyczyną: do tego potrzebny jest eksperyment albo staranne porównanie (część 11).`,
  hints: [
    'Która liczba w raporcie ma jednostkę, a która nie?',
    'Co znaczy znak korelacji: siłę czy kierunek?',
    'Pełne rozumowanie: siła = korelacja bez znaku; kowariancja zależy od jednostek; przyczyny nie widać w jednej liczbie. Błędne są trzy fragmenty: o kowariancji, o znaku i o przyspieszeniu klatki.',
  ],
  explanation: `Błędne są fragmenty o kowariancji, o ujemnej korelacji FPS i o pewnym przyspieszeniu. Korelacja ${fmtNum(REPORT.r, 1)} i obejrzany wykres to poprawne elementy raportu.`,
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s2'] },
};

export const tasks: Task[] = [guessTask, tunnelTask, anscombeTask, botTask, findError];
