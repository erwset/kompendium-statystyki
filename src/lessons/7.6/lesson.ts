/**
 * Lekcja 7.6 — test i przedział to to samo.
 * Kroki 1–6 są stałe (rachunek z dzwonu: wynik −1,8 ms, błąd standardowy różnicy 0,868 ms z pokazanego odchylenia 3,88 ms);
 * krok 7 dokłada sprawdzenie reguły na świeżym losowaniu 40 + 40 sesji (jedyna rzecz zależna od ziarna).
 */
import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import {
  ALPHA, BUILDS, type Check, DEFAULT_SEED_76, DIFF, H_MAX, H_MIN, H_STEP, LEVELS, MATERIAL, OTHER, OTHER_DIFF, OTHER_SE, PER_GROUP, SE, STREAM_CHECK,
  drawCheck, halfWidth, interval, pOf, stepNo, zExact, zOf, zStat,
} from './model';
import { sandbox } from './sandbox';
import { CAM_STEPS, type MainOpts, mainScene, ms2, range2 } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  check: Check | null;
}

const hParam: ParamDef = {
  id: 'h', label: 'Sprawdzana wartość h', kind: 'slider', default: 0, min: H_MIN, max: H_MAX, step: H_STEP,
  help: 'Wartość różnicy, którą sprawdza test: „czy zmiana = h?”.', format: (v) => `${fmtFixed(v, 1)} ms`,
};
const levelParam: ParamDef = {
  id: 'poziom', label: 'Poziom ufności', kind: 'choice', default: '95',
  options: LEVELS.map((l) => ({ value: String(Math.round(l * 100)), label: `${fmtInt(Math.round(l * 100))}%` })),
};
export const hOf = (env: Env): number => {
  const v = Number(env.params.h);
  return Number.isFinite(v) ? Math.round(Math.max(H_MIN, Math.min(H_MAX, v)) * 10) / 10 : 0;
};
export const levelOf = (env: Env): number => {
  const v = Number(env.params.poziom) / 100;
  return LEVELS.includes(v) ? v : 0.95;
};

const D = fmtNum(DIFF);
const SE_T = fmtNum(SE, 3);
const z95 = zOf(0.95);
const Z95 = fmtNum(z95, 3);
const ci95 = interval(0.95);
const pct = (l: number): string => `${fmtInt(Math.round(l * 100))}%`;
const p3 = (p: number): string => fmtFixed(p, 3);
const hText = (h: number): string => (h < 0 ? `(${fmtFixed(h, 1)})` : fmtFixed(h, 1));
const tail = (z: number): number => normalSf(Math.abs(z));

// ───────────────────────────── widok ─────────────────────────────

const BASE: Omit<MainOpts, 'caption'> = {
  cam: CAM_STEPS, upper: true, d: DIFF, se: SE, ci: ci95, ciLabel: `przedział 95%: ${range2(ci95.lo, ci95.hi)} ms`, dotLabel: `wynik ${D}`,
  bell: null, lower: false, curve: 'none', marker: null, alpha: ALPHA, band: false,
};

function optsOf(s: State, env: Env): MainOpts {
  const h = hOf(env);
  switch (s.phase) {
    case 0: return { ...BASE, caption: 'Przedział z raportu: pomarańczowy odcinek, kropka to wynik.' };
    case 1: return { ...BASE, bell: 0, caption: 'Niebieski dzwon: gdzie lądowałaby różnica, gdyby build nic nie zmienił. Kreski to granice odrzucenia.' };
    case 2: return { ...BASE, bell: h, lower: true, marker: h, caption: 'Dzwon stoi na sprawdzanej wartości h. Na dole: wartość p testu „czy zmiana = h?”.' };
    case 3: return { ...BASE, bell: h, lower: true, curve: 'split', marker: h, caption: 'Krzywa wartości p. Pomarańczowy kawałek leży nad progiem 0,05.' };
    case 4: {
      const ci = { lo: OTHER.lo, hi: OTHER.hi };
      return { ...BASE, d: OTHER_DIFF, se: OTHER_SE, ci, ciLabel: `inny build, 95%: ${range2(ci.lo, ci.hi)} ms`, dotLabel: `wynik ${fmtNum(OTHER_DIFF, 2)}`, lower: true, curve: 'split', marker: 0, caption: 'Inny build: przedział dotyka zera, a krzywa przecina próg dokładnie nad zerem.' };
    }
    case 5: {
      const l = levelOf(env);
      const ci = interval(l);
      return { ...BASE, ci, ciLabel: `przedział ${pct(l)}: ${range2(ci.lo, ci.hi)} ms`, lower: true, curve: 'split', alpha: Math.round((1 - l) * 100) / 100, caption: 'Wyższy poziom ufności = niższy próg na krzywej = szerszy przedział.' };
    }
    default: return { ...BASE, lower: true, curve: 'split', band: true, caption: 'Szary pas: zmiany mniejsze niż próg ważności.' };
  }
}
const view = (s: State, env: Env): SceneSpec => mainScene(optsOf(s, env));
const setup = (_env: Env): State => ({ phase: 0, check: null });

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, digits: number, tag?: string) => ({ label, value, text: fmtFixed(value, digits), tag });
const dTerm = { label: 'różnica', value: DIFF, text: D, tag: 'wynik' };
const seTerm = { label: 'błąd standardowy różnicy', value: SE, text: SE_T };

function zFormula(h: number): LiveFormula {
  const z = zStat(DIFF, SE, h);
  if (h === 0) return { result: term('miara testowa', z, 2), expr: [dTerm, '/', seTerm] };
  return { result: term('miara testowa', z, 2), expr: ['(', dTerm, '−', { label: 'sprawdzana wartość h', value: h, text: hText(h), tag: 'h' }, ')', '/', seTerm] };
}
function pFormula(h: number): LiveFormula {
  const t = tail(zStat(DIFF, SE, h));
  const shownTail = Math.round(t * 1000) / 1000;
  return {
    result: { label: 'wartość p', value: 2 * shownTail, text: p3(2 * shownTail), tag: 'h' },
    expr: ['2', '×', { label: 'szansa dzwonu dalej niż miara testowa', value: shownTail, text: p3(shownTail) }],
    note: 'Dwustronnie: tyle samo dzwonu leży za miarą po drugiej stronie.',
  };
}
function endFormulas(level: number): LiveFormula[] {
  const z = zOf(level);
  const ci = interval(level);
  const zt = { label: 'mnożnik przedziału', value: z, text: fmtNum(z, 3) };
  return [
    { result: { label: 'dolny koniec', value: ci.lo, text: ms2(ci.lo), tag: 'przedzial' }, expr: [dTerm, '−', zt, '×', seTerm] },
    { result: { label: 'górny koniec', value: ci.hi, text: ms2(ci.hi), tag: 'przedzial' }, expr: [dTerm, '+', zt, '×', seTerm] },
  ];
}

// ───────────────────────────── predykcja kroku 4 ─────────────────────────────

export const PREDICT_EDGE = '7.6-p-granica';
const predictEdge: PredictTask = {
  kind: 'predykcja', id: PREDICT_EDGE, title: 'przedział na granicy',
  prompt: `Inny build: 95% przedział kończy się dokładnie na zerze (${fmtFixed(OTHER.lo, 1)} … ${fmtFixed(OTHER.hi, 1)} ms). **Ile wynosi p dla „brak zmiany”?**`,
  input: { type: 'choice', options: [
    { id: 'a', text: fmtNum(ALPHA, 3) },
    { id: 'b', text: fmtNum(ALPHA / 2, 3) },
    { id: 'c', text: fmtNum(0.5) },
    { id: 'd', text: 'nie da się powiedzieć bez danych' },
  ] },
  hints: ['Przypomnij sobie, czym jest kawałek krzywej nad progiem.', 'Końce 95% przedziału leżą tam, gdzie krzywa wartości p przecina próg.', 'Zero jest końcem przedziału, więc p(0) równa się progowi dwustronnego testu na poziomie 0,05.'],
  explanation: 'Końce 95% przedziału to wartości, dla których dwustronny test ma p równe dokładnie 0,05. Zero jest końcem, więc p = 0,05.',
  reveal: (answer) => {
    const a = String(answer);
    const truthText = `p = ${fmtNum(ALPHA, 3)}`;
    if (a === 'a') return { truthText, verdict: 'trafione', comment: 'Tak. Koniec przedziału to wartość na samej granicy: p równe progowi, więc test jest o włos od odrzucenia.' };
    if (a === 'b') return { truthText, verdict: 'blisko', comment: `Dobry trop, ale to połowa: ${fmtNum(ALPHA / 2, 3)} dzwonu leży za zerem po jednej stronie. Test dwustronny liczy obie strony.` };
    if (a === 'c') return { truthText, verdict: 'daleko', comment: 'p = 0,5 miałaby wartość leżąca blisko środka przedziału, a nie na jego końcu.' };
    return { truthText, verdict: 'daleko', comment: 'Da się: przedział i test liczą się z tych samych dwóch liczb, więc koniec przedziału wyznacza p bez danych.' };
  },
  samples: { correct: 'a', wrong: 'd' },
};

// ───────────────────────────── kroki ─────────────────────────────

function checkText(c: Check): string {
  const ci = interval(0.95, c.diff, c.se);
  const p = pOf(0, c.diff, c.se);
  const zeroIn = ci.lo <= 0 && ci.hi >= 0;
  const edge = ci.lo === 0 || ci.hi === 0 || p3(p) === p3(ALPHA) || zeroIn !== p >= ALPHA;
  const verdict = edge
    ? `przedział kończy się tuż przy zerze, a p leży tuż przy ${fmtNum(ALPHA, 2)}: oba rachunki mówią „na samym progu”`
    : zeroIn
      ? `zero w przedziale i p ≥ ${fmtNum(ALPHA, 2)}: oba rachunki nie odrzucają braku zmiany`
      : `zero poza przedziałem i p < ${fmtNum(ALPHA, 2)}: oba rachunki odrzucają brak zmiany`;
  return `Sprawdzenie na nowym losowaniu ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji z Areny (w tym losowaniu): różnica ${ms2(c.diff)} ms, błąd standardowy różnicy ${fmtFixed(c.se, 3)} ms, przedział ${range2(ci.lo, ci.hi)} ms, p = ${p3(p)} — ${verdict}.`;
}

const steps: Array<Step<State>> = [
  {
    id: 'dwa-razy', title: 'Ten sam wynik dwa razy',
    what: () => {
      const z = zStat(DIFF, SE);
      const t = Math.round(tail(z) * 1000) / 1000;
      const hw = halfWidth(0.95);
      return `Raport podaje [[przedział ufności]] dla różnicy. Z tych samych liczb liczymy test. [[miara testowa|Miara testowa]] = różnica / [[błąd standardowy różnicy]] = ${D} / ${SE_T} = ${fmtFixed(z, 2)}. Niebieski dzwon pokazuje, gdzie lądowałaby różnica, gdyby build nic nie zmienił. Przerywane kreski to [[granica odrzucenia|granice odrzucenia]]: ${Z95} × ${SE_T} = ${fmtFixed(hw, 2)} ms od zera w każdą stronę. Wynik leży za lewą kreską, a [[wartość p]] = 2 × ${p3(t)} = ${p3(2 * t)}.\n\nPrzedział liczy się tak: różnica ± [[mnożnik przedziału]] × błąd standardowy różnicy. Połowa szerokości = ${Z95} × ${SE_T} = ${fmtFixed(hw, 2)}, więc przedział biegnie od ${D} − ${fmtFixed(hw, 2)} = ${ms2(ci95.lo)} do ${D} + ${fmtFixed(hw, 2)} = ${ms2(ci95.hi)} ms.`;
    },
    why: `W obu rachunkach stoi to samo ${Z95} i ten sam błąd standardowy ${SE_T}: granica odrzucenia testu i połowa szerokości przedziału to ta sama liczba ${fmtFixed(halfWidth(0.95), 2)} ms. Zanim zobaczymy wspólny wynik, widać wspólny materiał.`,
    formulas: () => [zFormula(0), pFormula(0), ...endFormulas(0.95)],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'dowolne-h', title: 'Test dla dowolnej wartości', controls: ['h'],
    what: (_s, env) => {
      const h = hOf(env);
      const z = zStat(DIFF, SE, h);
      const p = pOf(h);
      const verdict = p3(p) === p3(ALPHA)
        ? 'To sam brzeg: p wynosi prawie dokładnie 0,05.'
        : p < ALPHA ? `Test na poziomie ${fmtNum(ALPHA, 2)} odrzuca tę wartość h.` : `Test na poziomie ${fmtNum(ALPHA, 2)} nie odrzuca tej wartości h.`;
      return `Zamiast „czy zmiana = 0?” pytamy „czy zmiana = h?”. Dzwon przesuwa się środkiem na h, a znacznik w dolnym pasie pokazuje wartość p tego testu. Teraz h = ${fmtFixed(h, 1)} ms: miara testowa = (różnica − h) / błąd standardowy różnicy = (${D} − ${hText(h)}) / ${SE_T} = ${fmtFixed(z, 2)}, a p(h) = ${p3(p)}. ${verdict} Przesuwaj suwak „Sprawdzana wartość h”.`;
    },
    why: 'Test zera to tylko jeden z wielu testów: każda wartość h ma własny, z tym samym dzwonem przesuniętym na h. Za chwilę zrobimy je wszystkie naraz.',
    formulas: (_s, env) => [zFormula(hOf(env)), pFormula(hOf(env))],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'krzywa', title: 'Krzywa wartości p',
    what: () => {
      const lo = DIFF - zExact(0.95) * SE;
      const hi = DIFF + zExact(0.95) * SE;
      return `Znacznik przejechał całą oś od ${fmtNum(H_MIN)} do ${fmtSigned1(H_MAX)} ms i zostawił ślad: to [[krzywa wartości p]] (p-value function). Wierzchołek p = 1 stoi nad ${D}: wartość równa wynikowi pasuje do danych najlepiej. Kawałek krzywej nad linią ${fmtNum(ALPHA, 2)} (pomarańczowy) zaczyna się w ${ms2(lo)} i kończy w ${ms2(hi)} — dokładnie tam, gdzie przedział z kroku ${stepNo('dwa-razy')}.`;
    },
    why: `Przedział 95% to zbiór wszystkich wartości różnicy, których test na poziomie ${fmtNum(ALPHA, 2)} nie odrzuca. Dlatego oba rachunki z kroku ${stepNo('dwa-razy')} musiały się zgodzić: zero leży poza przedziałem wtedy i tylko wtedy, gdy test zera odrzuca.`,
    apply: (s) => ({ ...s, phase: 3 }),
    animate: {
      duration: 4,
      lead: 'Znacznik przejeżdża całą oś i zostawia ślad.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const h0 = hOf(env);
        const a = ease(phase(t, 0, 0.15));
        const b = ease(phase(t, 0.15, 0.85));
        const c = ease(phase(t, 0.85, 1));
        const pos = t < 0.15 ? h0 + (H_MIN - h0) * a : t < 0.85 ? H_MIN + (H_MAX - H_MIN) * b : H_MAX + (h0 - H_MAX) * c;
        const trace = t < 0.15 ? H_MIN : t < 0.85 ? pos : H_MAX;
        return mainScene({ ...optsOf(next, env), bell: pos, marker: pos, trace });
      },
    },
  },
  {
    id: 'granica', title: 'Przedział na granicy', predict: predictEdge,
    what: () => {
      const half = (OTHER.hi - OTHER.lo) / 2;
      const t = Math.round(tail(OTHER_DIFF / OTHER_SE) * 1000) / 1000;
      return `Inny build: przedział ${range2(OTHER.lo, OTHER.hi)} ms. Wynik to jego środek, ${fmtFixed(OTHER_DIFF, 2)} ms, a połowa szerokości ${fmtFixed(half, 2)} = ${Z95} × błąd standardowy, więc błąd standardowy = ${fmtFixed(half, 2)} / ${Z95} = ${fmtNum(OTHER_SE, 3)}. Zero leży ${fmtFixed(half, 2)} ms od wyniku, czyli dokładnie ${Z95} błędu standardowego: p(0) = 2 × ${p3(t)} = ${p3(2 * t)}. Krzywa tego buildu przecina linię progu dokładnie nad zerem.`;
    },
    why: `Reguła działa w obie strony: końce 95% przedziału to dokładnie te wartości h, dla których p = ${fmtNum(ALPHA, 2)}. Przedział, który dotyka zera, to test na samym progu.`,
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'poziomy', title: 'Reguła i poziomy', controls: ['poziom'],
    what: (_s, env) => {
      const l = levelOf(env);
      const ci = interval(l);
      const a = Math.round((1 - l) * 100) / 100;
      const zeroIn = ci.lo <= 0 && ci.hi >= 0;
      const list = LEVELS.map((x) => `${pct(x)}: ${range2(interval(x).lo, interval(x).hi)}`).join('; ');
      return `Przełącznik „Poziom ufności” zmienia przedział i linię progu na krzywej. Teraz ${pct(l)}: połowa szerokości = ${fmtNum(zOf(l), 3)} × ${SE_T} = ${fmtFixed(halfWidth(l), 2)}, przedział ${range2(ci.lo, ci.hi)} ms, próg ${fmtNum(a, 2)}; zero leży ${zeroIn ? 'w przedziale' : 'poza przedziałem'}, więc p ${zeroIn ? '≥' : '<'} ${fmtNum(a, 2)}. Wszystkie trzy: ${list} ms.\n\nZero poza 95%, więc p < 0,05. Zero w środku 99%, więc p > 0,01. Razem: p leży między 0,01 a 0,05 (dokładnie ${p3(pOf(0))}). Przedział 90% zostawia po 5% dzwonu z każdej strony, więc odpowiada [[test jednostronny|testowi jednostronnemu]] na poziomie 0,05 w stronę wyniku (zob. 7.4).`;
    },
    why: 'Z dwóch przedziałów da się zawęzić p bez liczenia testu. Każdy poziom ufności to inny próg: przedział na poziomie (1 − próg) zawiera dokładnie te h, dla których p(h) ≥ próg.',
    formulas: (_s, env) => endFormulas(levelOf(env)),
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'wiecej', title: 'Co przedział mówi więcej',
    what: () => `Szary pas to zmiany mniejsze niż próg ważności ${fmtNum(MATERIAL)} ms (zob. 7.5). Przedział ${range2(ci95.lo, ci95.hi)} ms sięga od zmiany ogromnej (${ms2(ci95.lo)} ms, ${krotnie(Math.abs(ci95.lo) / MATERIAL)} więcej niż próg) do znikomej (${ms2(ci95.hi)} ms, wewnątrz pasa). Test mówi tylko: „zero mało zgodne z danymi”. Przedział mówi: „z danymi zgodne jest wszystko od ${ms2(ci95.lo)} do ${ms2(ci95.hi)} ms” — także zmiana za mała, żeby się liczyła.`,
    why: 'Wartość p mówi, czy zero pasuje do danych. Przedział mówi, ile może wynosić zmiana i czy to dość, żeby się liczyła — a tego potrzeba do decyzji o buildzie. Dlatego raport podaje przedział, a wartość p najwyżej obok (zob. 7.5).',
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => `Z przedziału ${fmtFixed(ci95.lo, 1)} … ${fmtFixed(ci95.hi, 1)} ms odpowiedź przychodzi bez liczenia testu: zero leży poza przedziałem, więc p < ${fmtNum(ALPHA, 2)} i zmiana jest istotna. Z samego 95% przedziału nie wiemy, czy p < 0,01 — do tego potrzebny byłby przedział 99%. Reguła jest dokładna, gdy test i przedział korzystają z tego samego przybliżenia (tu: dzwon i ten sam błąd standardowy). Dla innych par metod, na przykład tasowania i bootstrapu, zgadza się prawie zawsze (pułapka 2).${s.check ? `\n\n${checkText(s.check)}` : ''}`,
    why: `Odpowiedź dla szefa: „istotne, p < ${fmtNum(ALPHA, 2)}; z danymi zgodne jest przyspieszenie od ${fmtFixed(-ci95.hi, 1)} do ${fmtFixed(-ci95.lo, 1)} ms, więc nie wiadomo, czy dość duże, żeby się liczyło”. Tego drugiego zdania sama wartość p nie da.`,
    apply: (s, env) => ({ ...s, phase: 7, check: drawCheck(env.rng(STREAM_CHECK)) }),
  },
];

function fmtSigned1(v: number): string {
  return v > 0 ? `+${fmtNum(v)}` : fmtNum(v);
}

const lesson: Lesson<State> = {
  id: '7.6',
  title: 'Czy z samego przedziału da się odczytać wynik testu?',
  part: 7,
  level: 'rdzeń',
  requires: ['6.5', '7.1'],
  defaultSeed: DEFAULT_SEED_76,
  question: `Raport z wdrożenia buildu ${BUILDS[1]} podaje tylko: „zmiana czasu klatki w Arenie: ${D} ms, 95% przedział ufności ${fmtFixed(ci95.lo, 1)} … ${fmtFixed(ci95.hi, 1)} ms”. Szef pyta: „a jaka wartość p? istotne czy nie?”. Da się odpowiedzieć bez liczenia testu? I co jeszcze ten przedział mówi, czego sama wartość p nie powie?`,
  params: [hParam, levelParam],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
