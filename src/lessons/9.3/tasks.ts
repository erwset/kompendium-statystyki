/**
 * Zadania 9.3: przedział nachylenia z liczb (Hol), kolejność bootstrapu, szerszy zakres obiektów (predykcja na scenie),
 * znajdź błąd we wniosku o Tarasie.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import type { FindErrorTask, NumericTask, OrderTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import { tSf } from '../../stats/dist';
import { simpleRegression } from '../../stats/models';
import { BOOT_N, FIT, N, SHOWN, STREAM_TASK, X, X_PLAN, X_WIDE, Y, Y_WIDE, bootSummary, round, type Line } from './model';
import { f2, f3, sceneOf } from './scene';

// ───────────────────────────── zadanie 1: Hol ─────────────────────────────

export const Z1 = { n: 14, slope: 0.35, se: 0.21, t: 2.179, z: 1.96 } as const;
const z1Half = Z1.t * Z1.se, z1Lo = Z1.slope - z1Half, z1Hi = Z1.slope + z1Half, z1T = Z1.slope / Z1.se;
const z1P = 2 * tSf(z1T, Z1.n - 2);
const z1: NumericTask = {
  kind: 'liczbowe', id: '9.3-z1', title: 'Dolna granica przedziału nachylenia', unit: 'ms',
  prompt: `Hol, ${fmtInt(Z1.n)} sesji. Nachylenie czasu klatki względem liczby obiektów: ${fmtNum(Z1.slope)} ms na 100 obiektów, błąd standardowy ${fmtNum(Z1.se)}, mnożnik t dla ${fmtInt(Z1.n - 2)} stopni swobody ${fmtNum(Z1.t, 3)}. **Podaj dolną granicę przedziału 95% dla nachylenia** (dwa miejsca po przecinku). Potem rozstrzygnij: czy nachylenie różni się od zera?`,
  answer: z1Lo, tolerance: 0.01, answerText: `${fmtFixed(z1Lo, 2)} ms na 100 obiektów`,
  mistakes: [
    { value: Z1.slope - Z1.z * Z1.se, message: `Użyty mnożnik ${fmtNum(Z1.z)} z rozkładu normalnego. Przy ${fmtInt(Z1.n)} sesjach trzeba mnożnika t dla ${fmtInt(Z1.n - 2)} stopni swobody — różnica jest widoczna.` },
    { value: Z1.slope - Z1.se, message: 'Odjęty sam błąd standardowy, bez mnożnika. Przedział 95% sięga dalej niż jeden błąd standardowy.' },
  ],
  hints: [
    'Przedział = nachylenie ± mnożnik × błąd standardowy.',
    `Połowa przedziału: ${fmtNum(Z1.t, 3)} × ${fmtNum(Z1.se)} = ${fmtFixed(z1Half, 3)}.`,
    `Dolna granica: ${fmtNum(Z1.slope)} − ${fmtFixed(z1Half, 3)} = ${fmtFixed(z1Lo, 3)}, czyli ok. ${fmtFixed(z1Lo, 2)}. Zero leży w przedziale.`,
  ],
  solution: [
    `połowa przedziału = mnożnik t × błąd standardowy = ${fmtNum(Z1.t, 3)} × ${fmtNum(Z1.se)} = ${fmtFixed(z1Half, 3)}`,
    `dolna granica = ${fmtNum(Z1.slope)} − ${fmtFixed(z1Half, 3)} = ${fmtFixed(z1Lo, 3)}; górna = ${fmtNum(Z1.slope)} + ${fmtFixed(z1Half, 3)} = ${fmtFixed(z1Hi, 3)}`,
    `Zero leży wewnątrz przedziału (blisko jego dolnego końca), więc dane nie rozstrzygają. To samo mówi test: t = ${fmtNum(Z1.slope)} / ${fmtNum(Z1.se)} = ${fmtFixed(z1T, 2)}, [[wartość p]] = ${fmtFixed(z1P, 2)}.`,
  ],
  explanation: `Dolna granica jest ujemna, a górna to ${fmtFixed(z1Hi, 2)} ms na 100 obiektów. „Brak dowodu na nachylenie” to nie „dowód braku”: przedział mieści i zero, i spory wzrost (lekcja 7.12).`,
  samples: { correct: fmtFixed(z1Lo, 2), wrong: fmtFixed(Z1.slope - Z1.z * Z1.se, 2) },
};

// ───────────────────────────── zadanie 2: kolejność ─────────────────────────────

const z2: OrderTask = {
  kind: 'kolejnosc', id: '9.3-z2', title: 'Bootstrap dla nachylenia krok po kroku',
  prompt: `Ułóż kroki bootstrapu dla nachylenia prostej (Taras, ${N} sesji).`,
  items: [
    { id: 'losuj', text: `Wylosuj ${N} sesji ze zwracaniem, całe pary (obiekty, czas).`, why: 'Pary, nie osobno obiekty i czasy — inaczej zniszczysz związek, który mierzymy.' },
    { id: 'dopasuj', text: 'Dopasuj prostą do wylosowanych par.', why: 'Ta sama metoda co na prawdziwych danych, żeby zmierzyć jej rozrzut.' },
    { id: 'zapisz', text: 'Zapisz nachylenie tej prostej.', why: 'Interesuje nas niepewność nachylenia, więc to ono trafia do histogramu.' },
    { id: 'powtorz', text: `Powtórz ${fmtInt(BOOT_N)} razy.`, why: 'Jedna próba nic nie mówi o rozrzucie; wiele prób daje rozkład nachyleń.' },
    { id: 'percentyle', text: 'Weź 2,5. i 97,5. percentyl nachyleń.', why: 'Środkowe 95% nachyleń to przedział percentylowy.' },
    { id: 'zero', text: 'Sprawdź, czy przedział zawiera zero.', why: 'Zero w przedziale znaczy: dane nie wykluczają braku związku.' },
  ],
  hints: [
    'Zacznij od tego, co robi jedna próba bootstrapowa.',
    'Jedna próba: losowanie, dopasowanie, zapis. Potem dopiero powtarzanie.',
    'Losuj pary → dopasuj → zapisz nachylenie → powtórz → percentyle → zero.',
  ],
  explanation: 'Jedna próba to losowanie par, dopasowanie i zapis nachylenia. Dopiero wiele prób daje rozkład, z którego czytamy przedział, a z przedziału — odpowiedź o zerze.',
  samples: { correct: ['losuj', 'dopasuj', 'zapisz', 'powtorz', 'percentyle', 'zero'], wrong: ['dopasuj', 'losuj', 'zapisz', 'powtorz', 'percentyle', 'zero'] },
};

// ───────────────────────────── zadanie 3: szerszy zakres obiektów ─────────────────────────────

export const Z3_ID = '9.3-z3';
const Z3_BOOT = 1000, Z3_BUNDLE = 80;
const FIT_WIDE = simpleRegression(X_WIDE, Y_WIDE);
/** Przedział dla szerszego zakresu liczony tą samą drogą co kroki: z zaokrąglonego nachylenia i połowy szerokości. */
const WIDE_SHOWN = (() => {
  const s = round(FIT_WIDE.residualSd, 3), sqrtSxx = round(Math.sqrt(FIT_WIDE.sxx), 3), se = round(s / sqrtSxx, 3);
  const slope = round(FIT_WIDE.slope, 3), half = round(SHOWN.t * se, 3);
  return { lo: round(slope - half, 3), hi: round(slope + half, 3) };
})();
export const Z3_RATIO = round((SHOWN.hi - SHOWN.lo) / (WIDE_SHOWN.hi - WIDE_SHOWN.lo), 1);
interface Z3State { taras: Line[]; wide: Line[] }
const XD3: [number, number] = [0, 16], YD3: [number, number] = [2, 24];
const RANGE_T = `${fmtInt(Math.min(...X) * 100)}–${fmtInt(Math.max(...X) * 100)} obiektów`, RANGE_W = `${fmtInt(Math.min(...X_WIDE) * 100)}–${fmtInt(Math.max(...X_WIDE) * 100)}`;

function z3Scene(s: Z3State, answered: boolean): SceneSpec {
  const part = (x: readonly number[], y: readonly number[], fit: Line, lines: Line[], panel: { x0: number; x1: number; y0: number; y1: number }, prefix: string, top: string): SceneSpec =>
    sceneOf({
      x, y, xd: XD3, yd: YD3, fit, panel, prefix, bundle: lines, bundleShown: answered ? Z3_BUNDLE : 0, bundleOpacity: 0.15, ball: 0.3,
      titles: { x: 'obiekty [setki]', y: 'czas klatki [ms]', top }, caption: '',
    });
  const a = part(X, Y, { a: FIT.intercept, b: FIT.slope }, s.taras, { x0: -6.6, x1: 9.6, y0: 3, y1: 7.8 }, 'a-', `Taras: ${RANGE_T}`);
  const b = part(X_WIDE, Y_WIDE, { a: FIT_WIDE.intercept, b: FIT_WIDE.slope }, s.wide, { x0: -6.6, x1: 9.6, y0: -6.8, y1: -2 }, 'b-', `te same reszty: ${RANGE_W}`);
  return {
    camera: a.camera, actors: [...a.actors, ...b.actors],
    caption: answered ? `Wiązki z ${fmtInt(Z3_BOOT)} prób bootstrapowych (pokazane ${fmtInt(Z3_BUNDLE)} prostych).` : 'Te same reszty, dwa zakresy obiektów.',
  };
}

const z3: PredictTask = {
  kind: 'predykcja', id: Z3_ID, title: 'Szerszy zakres obiektów',
  prompt: `Tyle samo sesji (${N}) i ten sam szum, ale obiekty rozłożone równo od ${fmtInt(Math.min(...X_WIDE) * 100)} do ${fmtInt(Math.max(...X_WIDE) * 100)} zamiast od ${fmtInt(Math.min(...X) * 100)} do ${fmtInt(Math.max(...X) * 100)}. **Jak zmieni się szerokość przedziału nachylenia?**`,
  input: { type: 'choice', options: [{ id: 'szerszy', text: 'będzie szerszy' }, { id: 'wezszy', text: 'będzie węższy' }, { id: 'bez', text: 'bez zmian' }] },
  hints: [
    'Pomyśl, co jest w mianowniku błędu standardowego nachylenia.',
    'Suma kwadratów odchyleń obiektów rośnie, gdy obiekty są bardziej rozrzucone.',
    `Suma kwadratów odchyleń obiektów: ok. ${fmtInt(Math.round(FIT_WIDE.sxx))} zamiast ${fmtNum(FIT.sxx, 2)}. Pierwiastek z ich stosunku: przedział zwęża się ok. ${krotnie(Math.sqrt(FIT_WIDE.sxx / FIT.sxx))}.`,
  ],
  explanation: 'Błąd standardowy nachylenia = odchylenie reszt / √(suma kwadratów odchyleń obiektów). Szerszy rozrzut obiektów zwiększa mianownik, więc przedział się zwęża — prostą łatwiej ustawić, gdy punkty są daleko od siebie.',
  demo: {
    params: [],
    init: (env) => {
      const r = env.rng(STREAM_TASK);
      return { taras: bootSummary(X, Y, r.fork(1), Z3_BOOT, Z3_BUNDLE).lines, wide: bootSummary(X_WIDE, Y_WIDE, r.fork(2), Z3_BOOT, Z3_BUNDLE).lines };
    },
    view: (s: Z3State, env) => z3Scene(s, env.answers[Z3_ID] !== undefined),
  },
  reveal: (answer) => {
    const ok = answer === 'wezszy';
    return {
      truthText: `węższy, ${krotnie(Z3_RATIO)}: od ${f3(WIDE_SHOWN.lo)} do ${f3(WIDE_SHOWN.hi)} zamiast od ${f3(SHOWN.lo)} do ${f3(SHOWN.hi)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Na scenie wiązka po prawej jest wyraźnie węższa.'
        : answer === 'bez' ? 'Liczba sesji ta sama, ale prostą łatwiej ustawić, gdy punkty są daleko od siebie — jak deskę opartą na dwóch odległych podporach.'
          : 'Dalekie punkty nie dodają niepewności: odchylenie reszt jest to samo, a większy rozrzut obiektów zwiększa mianownik błędu standardowego.',
    };
  },
  samples: { correct: 'wezszy', wrong: 'bez' },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const X_FAR = 20;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.3-z4', title: 'Wniosek o Tarasie',
  prompt: 'Analityk napisał wniosek z regresji na Tarasie. Wskaż błędne fragmenty.',
  context: `Taras, ${N} sesji, nachylenie ${f3(SHOWN.slope)} ms na 100 obiektów, przedział od ${f3(SHOWN.lo)} do ${f3(SHOWN.hi)}, wartość p ${fmtP(SHOWN.p)}.`,
  segments: [
    { id: 's1', text: `Nachylenie jest dodatnie, z przedziałem od ${f3(SHOWN.lo)} do ${f3(SHOWN.hi)} ms na 100 obiektów.`, isError: false, why: 'Dobrze: zero leży poza przedziałem, a przedział pokazuje, jak słabo znamy wielkość związku.' },
    { id: 's2', text: `Na ${fmtPct(1 - SHOWN.p, 1)} obiekty spowalniają klatkę.`, isError: true, why: 'Wartość p to nie szansa hipotezy (lekcja 7.2), a regresja nie wskazuje przyczyny (lekcja 9.4).' },
    { id: 's3', text: `Scena z ${fmtInt(X_PLAN * 100)} obiektami będzie miała klatkę od ${f2(SHOWN.meanLo)} do ${f2(SHOWN.meanHi)} ms.`, isError: true, why: `To przedział dla średniego czasu wielu sesji. Pojedyncza sesja: od ${f2(SHOWN.predLo)} do ${f2(SHOWN.predHi)} ms (pułapka 1).` },
    { id: 's4', text: `Przy ${fmtInt(X_FAR * 100)} obiektach przewidujemy ${fmtFixed(FIT.intercept + FIT.slope * X_FAR, 1)} ms, z przedziałem z tego samego wzoru.`, isError: true, why: `Dane sięgają ${fmtInt(Math.max(...X) * 100)} obiektów. Dalej wzór zakłada, że związek nadal jest prostą — tego dane nie pokazują (lekcja 9.1).` },
    { id: 's5', text: `Żeby zawęzić przedział o połowę, zbierzemy ok. ${fmtInt(N * 4)} sesji o podobnym rozkładzie obiektów.`, isError: false, why: 'Dobrze: błąd standardowy maleje jak 1 / √(liczba sesji), więc połowa szerokości wymaga czterech razy więcej sesji.' },
  ],
  correctReasoning: `Nachylenie ${f3(SHOWN.slope)} ms na 100 obiektów, przedział od ${f3(SHOWN.lo)} do ${f3(SHOWN.hi)}: związek prawdopodobnie jest, ale jego wielkość znamy słabo, a o przyczynie regresja nie mówi. Średni czas przy ${fmtInt(X_PLAN * 100)} obiektach: od ${f2(SHOWN.meanLo)} do ${f2(SHOWN.meanHi)} ms; pojedyncza sesja: od ${f2(SHOWN.predLo)} do ${f2(SHOWN.predHi)} ms. Poza zakresem danych nie przewidujemy. Cztery razy więcej sesji zawęzi przedział o połowę.`,
  hints: [
    'Która liczba dotyczy średniej wielu sesji, a która pojedynczej sesji?',
    'Co naprawdę znaczy wartość p? Czy jest szansą, że hipoteza jest prawdziwa?',
    'Błędne: s2 (wartość p to nie szansa hipotezy, regresja nie mówi o przyczynie), s3 (przedział dla średniej zamiast dla jednej sesji), s4 (przewidywanie poza zakresem danych).',
  ],
  explanation: 'Trzy pomyłki: wartość p czytana jak szansa hipotezy, przedział dla średniej podany jak dla jednej sesji i przewidywanie poza zakresem danych.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s2', 's3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
