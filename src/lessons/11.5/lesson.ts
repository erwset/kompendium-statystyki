/**
 * Lekcja 11.5 „Diagramy przyczynowe” — kroki. Stan = sama faza; trzy światy liczy `worldsOf(env)` (pamięć podręczna).
 */
import { ease, lerp, lerpCamera } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CFG3, DEFAULT_SEED_X, MEM_EFFECT, OFFLINE_CORR_OR, OFFLINE_SLOPE_OR, THR_FRAME, THR_LOAD, corrVerdict, r2, reportChance, worldsOf,
  type Worlds,
} from './model';
import { CAM_FRONT, CAM_OBLIQUE, LAYER_NAMES, Z_FRONT, Z_REP, diagram, warmPoints, worldScene, zMem, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza + streszczenie losowania (korelacja wśród zgłoszonych), żeby stan zależał od ziarna; dane świata daje worldsOf(env). */
export interface State { phase: number; corrRep: number }
const setup = (env: Env): State => { const d = worldsOf(env); warmPoints(d); return { phase: 0, corrRep: d.s3.rep.corr }; };

const LAYER_GEN = ['słabego', 'średniego', 'mocnego'];
const ms = (x: number): string => `${fmtFixed(x, 2)} ms`;
const sms = (x: number): string => `${fmtSigned(r2(x), 2)} ms`;
const corr = (x: number): string => fmtFixed(x, 2);

export const D1 = (ctrl?: string): OverlaySpec => diagram('Diagram: świat 1', [['sprzęt', 'cienie, klatka'], ['cienie', 'klatka']], ctrl);
export const D2 = (ctrl?: string): OverlaySpec => diagram('Diagram: świat 2', [['build', 'pamięć GPU'], ['pamięć GPU', 'klatka']], ctrl);
export const D3 = (ctrl?: string): OverlaySpec => diagram('Diagram: świat 3', [['ładowanie', 'zgłoszenie'], ['klatka', 'zgłoszenie']], ctrl);
const D_ALL: OverlaySpec = {
  kind: 'table', id: 'diagram', placement: 'corner-left', title: 'Trzy diagramy', columns: ['świat', 'strzałki'],
  rows: [
    { header: '1', cells: [{ text: 'sprzęt → cienie, sprzęt → klatka, cienie → klatka' }] },
    { header: '2', cells: [{ text: 'build → pamięć GPU → klatka' }] },
    { header: '3', cells: [{ text: 'ładowanie → zgłoszenie ← klatka' }] },
  ],
};
const RULES: OverlaySpec = {
  kind: 'table', id: 'tabela', placement: 'full', title: 'Trzy reguły kontroli', columns: ['rola trzeciej zmiennej', 'kształt', 'decyzja', 'dlaczego'],
  rows: [
    { header: 'zmienna zakłócająca', cells: [{ text: 'przyczyna ← Z → wynik' }, { text: 'kontroluj', strong: true }, { text: 'zamyka fałszywą drogę przez wspólną przyczynę' }] },
    { header: 'pośrednik', cells: [{ text: 'przyczyna → M → wynik' }, { text: 'nie kontroluj, gdy pytasz o efekt całkowity', strong: true }, { text: 'kontroluj tylko, gdy pytasz o drogi działania' }] },
    { header: 'zderzak', cells: [{ text: 'przyczyna → C ← wynik' }, { text: 'nie kontroluj i nie filtruj', strong: true }, { text: 'ani po nim, ani po niczym, co z niego wynika' }] },
  ],
};
const BEFORE_AFTER: OverlaySpec = {
  kind: 'table', id: 'tabela', placement: 'full', title: 'Przed/po jako strzałki', columns: ['strzałki', 'rola', 'co z tym zrobić'],
  rows: [
    { header: 'kalendarz → build → klatka', cells: [{ text: 'badana droga' }, { text: 'to chcemy zmierzyć' }] },
    { header: 'kalendarz → skład sprzętu → klatka', cells: [{ text: 'druga droga od wspólnej przyczyny (kalendarza)' }, { text: 'kontrola składu (lekcja 11.11)' }] },
    { header: 'kalendarz → sterowniki → klatka', cells: [{ text: 'druga droga spoza danych' }, { text: 'grupa porównawcza albo eksperyment' }] },
    { header: 'build → pamięć → klatka', cells: [{ text: 'pośrednik' }, { text: 'nie kontrolować' }] },
    { header: 'build → awaria → log ← sprzęt', cells: [{ text: 'zderzak' }, { text: 'nie wnioskować z samych sesji z logiem: policzyć awarie i braki logów przed/po (lekcje 11.4, 12.11)' }] },
  ],
};
function answerTable(d: Worlds): OverlaySpec {
  return { kind: 'table', id: 'tabela', placement: 'full', title: 'Odpowiedź: trzy dodatkowe kolumny', columns: ['analiza', 'trzecia zmienna', 'bez kontroli', 'z kontrolą', 'decyzja'],
    rows: [
      { header: 'cienie → klatka', cells: [{ text: 'sprzęt: zakłócająca' }, { text: sms(d.s1.naive) }, { text: sms(d.s1.adjusted), strong: true }, { text: 'kontrolować' }] },
      { header: 'build → klatka', cells: [{ text: 'pamięć: pośrednik' }, { text: sms(d.s2.total), strong: true }, { text: `${sms(d.s2.direct)} (model)` }, { text: 'nie kontrolować' }] },
      { header: 'ładowanie ~ klatka', cells: [{ text: 'zgłoszenie: zderzak' }, { text: `korelacja ${corr(d.s3.all.corr)}`, strong: true }, { text: `korelacja ${corr(d.s3.rep.corr)}` }, { text: 'nie filtrować' }] },
    ] };
}

// ───────────── wygląd w każdej fazie ─────────────
const BASE: Omit<Look, 'world' | 'overlays' | 'caption'> = { cam: CAM_FRONT, fade: 1, overall: 1, layers: 0, zAxis: 0, slice: 0, sliceZ: -3.5, dim: 0 };
function lookOf(phase: number, d: Worlds): Look {
  if (phase <= 1) return { ...BASE, world: 1, overlays: [phase === 0 ? D1() : D_ALL], caption: 'Z przodu warstwy sprzętu nakładają się w jedną chmurę. Niebieskie: niskie cienie, pomarańczowe: wysokie.' };
  if (phase <= 3) return { ...BASE, world: 1, cam: CAM_OBLIQUE, layers: 1, zAxis: 1, overlays: [D1('sprzęt')], caption: 'Na ukos: każda warstwa sprzętu ma własne kreski średnich i własną klamrę różnicy.' };
  if (phase === 4) return { ...BASE, world: 2, cam: CAM_OBLIQUE, layers: 1, zAxis: 1, slice: 1, sliceZ: zMem(d.s2.slice.lo + 0.1), dim: 1, overlays: [D2('pamięć GPU')],
    caption: 'Płyta wycina plaster pamięci GPU; sesje spoza plastra przygasają. Niebieskie: stary build, pomarańczowe: nowy.' };
  const over: OverlaySpec[] = [D3('zgłoszenie')];
  if (phase === 6) over.push(RULES);
  if (phase === 7) over.push(BEFORE_AFTER);
  if (phase >= 8) over.push(answerTable(d));
  return { ...BASE, world: 3, cam: CAM_OBLIQUE, layers: 1, zAxis: 1, slice: 1, sliceZ: Z_REP, dim: 1, overlays: over,
    caption: 'Oś w poprzek: czas ładowania. Szare punkty: sesje bez zgłoszenia (przygaszone), wyróżnione: zgłoszone. Linie: dopasowanie we wszystkich i wśród zgłoszonych.' };
}
const view = (s: State, env: Env): SceneSpec => { const d = worldsOf(env); return worldScene(d, lookOf(s.phase, d)); };

function mixLook(a: Look, b: Look, p: number): Look {
  return { ...b, cam: lerpCamera(a.cam, b.cam, p), fade: lerp(a.fade, b.fade, p), overall: lerp(a.overall, b.overall, p), layers: lerp(a.layers, b.layers, p),
    zAxis: lerp(a.zAxis, b.zAxis, p), slice: lerp(a.slice, b.slice, p), sliceZ: lerp(a.sliceZ, b.sliceZ, p), dim: lerp(a.dim, b.dim, p), overlays: p < 0.5 ? a.overlays : b.overlays };
}
/** Przejście: ten sam świat — płynne przenikanie; inny świat — wygaszenie starego, wejście nowego z przodu, potem obrót. */
function transition(prev: State, next: State, t: number, env: Env, start?: (b: Look) => Look): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const d = worldsOf(env), a = lookOf(prev.phase, d), b = lookOf(next.phase, d);
  if (a.world === b.world) return worldScene(d, mixLook(a, b, ease(t)));
  if (t < 0.3) return worldScene(d, { ...a, fade: 1 - ease(t / 0.3), overall: a.overall, layers: a.layers });
  const s0 = start ? start(b) : b, q = (t - 0.3) / 0.7;
  if (q < 0.25) return worldScene(d, { ...s0, fade: ease(q / 0.25) });
  return worldScene(d, mixLook(s0, b, ease((q - 0.25) / 0.75)));
}

// ───────────── wzory ─────────────
const T = (label: string, value: number, text: string, tag?: string): { label: string; value: number; text: string; tag?: string } => ({ label, value, text, tag });
export function naiveFormula(d: Worlds): LiveFormula {
  const mh = r2(d.s1.meanHigh), ml = r2(d.s1.meanLow);
  return { result: T('różnica bez kontroli', mh - ml, ms(mh - ml)), expr: [T('średnia przy wysokich cieniach', mh, ms(mh)), '−', T('średnia przy niskich cieniach', ml, ms(ml))] };
}
export function meanHighFormula(d: Worlds): LiveFormula {
  const s = Math.round(d.s1.sumHigh), m = s / d.s1.nHigh;
  return { result: T('średnia przy wysokich cieniach', m, ms(m)), expr: [T('suma czasów klatki', s, `${fmtInt(s)} ms`), '/', T('liczba sesji z wysokimi cieniami', d.s1.nHigh, fmtInt(d.s1.nHigh))] };
}
export function adjustedFormula(d: Worlds): LiveFormula {
  const expr: LiveFormula['expr'] = [];
  let total = 0;
  d.s1.layers.forEach((l, h) => {
    const sh = r2(l.share), df = r2(l.diff);
    total += sh * df;
    if (h > 0) expr.push('+');
    expr.push(T(`udział sprzętu ${LAYER_GEN[h]}`, sh, fmtFixed(sh, 2)), '×', T(`różnica u sprzętu ${LAYER_GEN[h]}`, df, fmtFixed(df, 2)));
  });
  return { result: T('efekt po kontroli', total, ms(total)), expr, note: 'Udział warstwy = jej część wszystkich sesji, a nie część sesji z wysokimi cieniami.' };
}
export function totalFormula(d: Worlds): LiveFormula {
  const mn = r2(d.s2.meanNew), mo = r2(d.s2.meanOld);
  return { result: T('efekt całkowity', mn - mo, ms(mn - mo)), expr: [T('średnia nowego buildu', mn, ms(mn)), '−', T('średnia starego buildu', mo, ms(mo))] };
}
export function mediatedFormula(d: Worlds): LiveFormula {
  const mn = r2(d.s2.memNew), mo = r2(d.s2.memOld), v = (mn - mo) * MEM_EFFECT;
  return { result: T('efekt przez pośrednika', v, ms(v)), expr: ['(', T('pamięć nowego buildu [GB]', mn, fmtFixed(mn, 2)), '−', T('pamięć starego buildu [GB]', mo, fmtFixed(mo, 2)), ')', '×', T('wpływ pamięci [ms na GB]', MEM_EFFECT, fmtNum(MEM_EFFECT))],
    note: 'Wpływ pamięci na klatkę jest znany tylko w symulacji (generator).' };
}
export function slopeFormula(d: Worlds): LiveFormula {
  const xs: number[] = [], ys: number[] = [];
  d.rep.forEach((r, i) => { if (r) { xs.push(d.w3.load[i]); ys.push(d.w3.ms[i]); } });
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0, sxx = 0;
  xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  const a = Math.round(sxy * 10) / 10, b = Math.round(sxx * 10) / 10;
  return { result: T('nachylenie wśród zgłoszonych [ms na s]', a / b, fmtFixed(a / b, 2), 'zgloszone'),
    expr: [T('suma iloczynów odchyleń ładowania i klatki', a, fmtNum(a, 1)), '/', T('suma kwadratów odchyleń ładowania', b, fmtNum(b, 1))] };
}

// ───────────── predykcje ─────────────
export const PREDICT_LAYERS = '11.5-p-warstwy', PREDICT_CORR = '11.5-p-korelacja';
const predictLayers: PredictTask = {
  kind: 'predykcja', id: PREDICT_LAYERS, title: 'co pokażą warstwy sprzętu',
  prompt: 'Z przodu wysokie cienie wyglądają na szybsze. Za chwilę obrócimy kamerę i każda warstwa sprzętu dostanie własne średnie. **Co pokażą warstwy?**',
  input: { type: 'choice', options: [
    { id: 'przyspieszaja', text: 'w każdej warstwie wysokie cienie przyspieszają klatkę' },
    { id: 'spowalniaja', text: 'w każdej warstwie wysokie cienie spowalniają klatkę' },
    { id: 'brak', text: 'w żadnej warstwie nie ma różnicy' },
    { id: 'nie-wiadomo', text: 'nie da się tego przewidzieć' },
  ] },
  hints: ['Pomyśl, kto częściej włącza wysokie cienie.', 'Wysokie cienie włącza głównie mocny sprzęt, a mocny sprzęt ma szybką klatkę.', 'Porównanie w jednej warstwie usuwa wpływ sprzętu. Zostaje sam koszt cieni, a cienie to dodatkowa praca dla karty.'],
  explanation: 'W każdej warstwie wysokie cienie spowalniają klatkę. Pozorne przyspieszenie bierze się ze składu: wśród wysokich cieni przeważa szybki sprzęt.',
  reveal: (answer, _state, env) => {
    const d = worldsOf(env), diffs = d.s1.layers.map((l) => l.diff);
    const truth = diffs.every((x) => x > 0) ? 'spowalniaja' : diffs.every((x) => x < 0) ? 'przyspieszaja' : 'brak';
    const ok = answer === truth;
    return { truthText: `różnice w warstwach: ${diffs.map((x) => sms(x)).join(', ')}`, verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Dobrze. Sprzęt zmieszał warstwy i odwrócił znak różnicy.'
        : answer === 'przyspieszaja' ? 'Wynik z przodu to mieszanka warstw o różnym składzie. W każdej warstwie osobno cienie kosztują czas.'
          : 'Da się: wystarczy porównać sesje z tym samym sprzętem. W każdej warstwie cienie kosztują czas.' };
  },
  samples: { correct: 'spowalniaja', wrong: 'przyspieszaja' },
};
const DEFAULT_CORR = worldsOf(makeEnv(DEFAULT_SEED_X, {})).s3.rep.corr;
const predictCorr: PredictTask = {
  kind: 'predykcja', id: PREDICT_CORR, title: 'korelacja wśród zgłoszonych',
  prompt: 'W świecie 3 czas ładowania i czas klatki są losowane niezależnie. Zgłoszenie wysyła sesja z ładowaniem powyżej progu **lub** z klatką powyżej progu. **Jaka będzie korelacja ładowania i klatki wśród zgłoszonych sesji?**',
  input: { type: 'slider', min: -1, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
  hints: ['Pomyśl, jak wygląda chmura sesji, które przeszły przez filtr.', 'Sesja z szybkim ładowaniem trafia do zgłoszeń tylko wtedy, gdy ma wolną klatkę.', 'Wycięty kształt to „L”: pas wolnego ładowania i pas wolnej klatki. Szybkie ładowanie idzie tam w parze z wolną klatką, więc związek jest wyraźnie ujemny.'],
  explanation: 'Wśród zgłoszonych pojawia się wyraźnie ujemna korelacja, choć w całości jej nie ma: filtr po wspólnym skutku obu zmiennych tworzy związek.',
  reveal: (answer, _state, env) => {
    const c = worldsOf(env).s3.rep.corr, g = Number(answer), v = corrVerdict(g, c);
    return { truthText: `korelacja ${corr(c)} (w tym losowaniu)`, verdict: v,
      comment: v === 'trafione' ? 'Dobrze. Filtr „lub” wycina kształt „L”, a w nim szybkie ładowanie wymaga wolnej klatki.'
        : Math.abs(g) <= 0.2 ? 'Brak związku w całości nie chroni przed związkiem w wybranej grupie. Filtr po wspólnym skutku obu zmiennych tworzy go z niczego.'
          : g > 0 ? 'Kierunek jest odwrotny: wśród zgłoszonych szybkie ładowanie idzie w parze z wolną klatką.' : 'Kierunek dobry, siła inna. Kształt „L” daje dość silny związek.' };
  },
  samples: { correct: Math.round(DEFAULT_CORR * 20) / 20, wrong: 0 },
};

// ───────────── kroki ─────────────
const steps: Array<Step<State>> = [
  { id: 'diagram', title: 'Diagram: strzałki zamiast kolumn',
    what: 'Na scenie świat 1 widziany z przodu, w rogu trzy rysunki. To [[diagram przyczynowy|diagramy przyczynowe]] (causal diagram): strzałka od A do B znaczy „A wpływa na B”, brak strzałki znaczy brak bezpośredniego wpływu (A może nadal działać na B przez inne zmienne, jak build przez pamięć GPU w świecie 2). W świecie 3 między ładowaniem a klatką strzałki nie ma.\n\nDodatkowa kolumna to w każdym świecie trzecia zmienna: sprzęt, pamięć GPU, zgłoszenie. [[kontrolowanie zmiennej|Kontrolowanie zmiennej]] (adjusting for a variable) to porównanie przy ustalonej wartości trzeciej zmiennej: w warstwach, w przekroju albo w modelu.',
    why: 'Decyzja „kontrolować czy nie” wynika ze strzałek, a nie z tego, jakie kolumny akurat są w tabeli. W kroku 2 sprawdzimy pierwszą trzecią zmienną: sprzęt.',
    apply: (s) => ({ ...s, phase: 1 }) },
  { id: 'zaklocajaca', title: 'Świat 1: sprzęt', predict: predictLayers,
    what: (_s, env) => {
      const s = worldsOf(env).s1;
      return `Z przodu warstwy sprzętu zlewają się w jedną chmurę ${fmtInt(s.n)} sesji. Średnia przy wysokich cieniach to ${ms(s.meanHigh)}, przy niskich ${ms(s.meanLow)}, różnica ${sms(s.naive)}: wygląda, jakby cienie przyspieszały. Na ukos każda warstwa ma własne kreski: ${s.layers.map((l, h) => `${LAYER_NAMES[h]} ${sms(l.diff)}`).join(', ')}. W każdej warstwie wysokie cienie spowalniają klatkę.\n\nSprzęt to [[zmienna zakłócająca]] (confounder): wpływa i na przyczynę (kto włącza wysokie cienie), i na wynik (czas klatki). To [[wspólna przyczyna]] z lekcji 11.1, od teraz pod tą nazwą.`;
    },
    why: (_s, env) => {
      const s = worldsOf(env).s1, strongHigh = s.layers[2].nHigh / s.nHigh, weakLow = s.layers[0].nLow / s.nLow;
      return `Bez kontroli porównanie jest przechylone: wśród sesji z wysokimi cieniami ${fmtPct(strongHigh)} to mocny sprzęt, wśród sesji z niskimi ${fmtPct(weakLow)} to słaby. Szybki sprzęt ciągnie w dół średnią „wysokich” i przykrywa koszt cieni.`;
    },
    formulas: (_s, env) => { const d = worldsOf(env); return [meanHighFormula(d), naiveFormula(d)]; },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 2.5, lead: 'Obracamy kamerę na ukos: każda warstwa sprzętu dostaje własne kreski średnich.', frame: (p, n, t, env) => transition(p, n, t, env) } },
  { id: 'rachunek', title: 'Rachunek kontroli',
    what: (_s, env) => {
      const s = worldsOf(env).s1, f = adjustedFormula(worldsOf(env));
      return `Każdą różnicę z warstwy mnożymy przez udział warstwy we wszystkich sesjach i dodajemy: ${s.layers.map((l) => `${fmtFixed(r2(l.share), 2)} × ${fmtFixed(r2(l.diff), 2)}`).join(' + ')} = ${fmtFixed(f.result.value, 2)} ms. To [[średnia ważona]] różnic z warstw, czyli efekt cieni po kontroli sprzętu.`;
    },
    why: 'Kontrola zmiennej zakłócającej to średnia ważona porównań wewnątrz warstw. To ten sam rachunek co „ten sam skład” przy [[efekt składu|efekcie składu]] w lekcji 1.14. Cztery techniki takiej kontroli pokaże lekcja 11.11.',
    formulas: (_s, env) => [adjustedFormula(worldsOf(env))],
    apply: (s) => ({ ...s, phase: 3 }) },
  { id: 'posrednik', title: 'Świat 2: pamięć GPU',
    what: (_s, env) => {
      const s = worldsOf(env).s2, n = s.slice.nOld + s.slice.nNew, nAll = worldsOf(env).w2.build.length;
      return `Build przydzielono skrótem identyfikatora: połowa sesji ma stary, połowa nowy. Bez kontroli nowy build ma średnio ${ms(s.meanNew)}, stary ${ms(s.meanOld)}, różnica ${sms(s.total)}. Płyta wycina plaster pamięci od ${fmtNum(s.slice.lo, 1)} do ${fmtNum(s.slice.hi, 1)} GB: ${fmtCount(s.slice.nOld, 'sesja', 'sesje', 'sesji')} ze starym buildem i ${fmtInt(s.slice.nNew)} z nowym. W plastrze różnica wynosi ${sms(s.slice.diff)} w tym losowaniu, a model z buildem i pamięcią daje ${sms(s.direct)}. Prawdziwa wartość w symulacji to 0. Odchylenia robi szum: w plastrze ${verbFor(n, 'jest', 'są', 'jest')} tylko ${fmtCount(n, 'sesja', 'sesje', 'sesji')}, a model liczy ze wszystkich ${fmtCountCase(nAll, 'sesji', 'sesji')}.\n\nPamięć jest [[pośrednik|pośrednikiem]] (mediator): build działa na klatkę przez pamięć. Różnica bez kontroli to [[efekt całkowity]] (total effect), różnica przy ustalonej pamięci to [[efekt bezpośredni]] (direct effect).`;
    },
    why: (_s, env) => `Build działa właśnie przez pamięć. Kontrola pośrednika odpowiada na pytanie „czy build działa jakąś inną drogą?” (nie), a nie na pytanie „czy build przyspieszył klatkę?” (tak, o ${fmtFixed(Math.abs(r2(worldsOf(env).s2.total)), 2)} ms).`,
    formulas: (_s, env) => { const d = worldsOf(env); return [totalFormula(d), mediatedFormula(d)]; },
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 3, lead: 'Przechodzimy do świata 2. Płyta przekroju wjedzie w plaster pamięci GPU.',
      frame: (p, n, t, env) => transition(p, n, t, env, (b) => ({ ...b, cam: CAM_FRONT, layers: 0, slice: 0, sliceZ: -Z_FRONT, dim: 0, zAxis: 0 })) } },
  { id: 'zderzak', title: 'Świat 3: zgłoszenie', predict: predictCorr,
    what: (_s, env) => {
      const d = worldsOf(env), s = d.s3;
      return `${fmtCount(d.w3.load.length, 'sesja', 'sesje', 'sesji')}: czas ładowania i czas klatki losowane niezależnie. [[korelacja|Korelacja]] we wszystkich sesjach wynosi ${corr(s.all.corr)} w tym losowaniu (bez losowania 0). Zgłoszenie wysyła sesja z ładowaniem powyżej ${fmtInt(THR_LOAD)} s lub klatką powyżej ${fmtInt(THR_FRAME)} ms: ${fmtCount(s.rep_n, 'sesja', 'sesje', 'sesji')} (z rozkładów spodziewamy się ${fmtPct(reportChance(CFG3), 1)} wszystkich sesji). Wśród zgłoszonych korelacja wynosi ${corr(s.rep.corr)}, a nachylenie ${fmtFixed(slopeFormula(d).result.value, 2)} ms na sekundę ładowania. Kotwica z 400 000 sesji: ${fmtFixed(OFFLINE_CORR_OR, 2)} i ${fmtFixed(OFFLINE_SLOPE_OR, 2)}.\n\nZgłoszenie to [[zderzak]] (collider): wpływają na nie obie badane zmienne, strzałki „zderzają się” w nim.`;
    },
    why: 'Zgłoszenie dostaje sesja z wolnym ładowaniem albo z wolną klatką. Wśród zgłoszonych szybkie ładowanie „wymaga” wolnej klatki, więc pojawia się ujemny związek, którego w Stacji nie ma. To [[paradoks Berksona]] z lekcji 2.15 narysowany jako diagram.',
    formulas: (_s, env) => [slopeFormula(worldsOf(env))],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: { duration: 3, lead: 'Przechodzimy do świata 3. Sesje bez zgłoszenia przygasną.',
      frame: (p, n, t, env) => transition(p, n, t, env, (b) => ({ ...b, cam: CAM_FRONT, layers: 0, slice: 0, dim: 0, zAxis: 0 })) } },
  { id: 'reguly', title: 'Trzy reguły',
    what: 'Tabela zbiera trzy role trzeciej zmiennej. Zmienna zakłócająca: kontroluj. Pośrednik: nie kontroluj, gdy pytasz o efekt całkowity. Zderzak: nie kontroluj, nie filtruj po nim i nie kontroluj niczego, co z niego wynika.',
    why: 'Rada „kontroluj wszystko” myli się w dwóch z trzech przypadków: zjada prawdziwy efekt buildu i tworzy związek ładowania z klatką.',
    apply: (s) => ({ ...s, phase: 6 }) },
  { id: 'przed-po', title: 'Przed/po w języku diagramów',
    what: 'Tabela rozpisuje porównanie przed/po z lekcji 11.4 na strzałki. Kalendarz zmienia build, ale też skład sprzętu i sterowniki. Skład nie wpływa na build: leży na drugiej drodze od kalendarza do klatki, która omija build (kalendarz → skład → klatka). Wspólną przyczyną buildu i klatki jest tu sam kalendarz, a tę drugą drogę zamyka kontrola składu (lekcja 11.11). Sterowniki tworzą taką samą drogę, ale zwykle nie ma ich w danych ([[zdarzenie współbieżne]]). Pamięć leży na drodze build → klatka, więc jest pośrednikiem. Wysłany log zależy od awarii i od sprzętu, więc jest zderzakiem: analiza samych sesji z logiem to [[przeżywalność]].',
    why: 'Zagrożenia z lekcji 11.4 to konkretne strzałki. Diagram mówi, które da się usunąć kontrolą (skład sprzętu), a które wymagają innej metody: grupy porównawczej albo eksperymentu (sterowniki).',
    apply: (s) => ({ ...s, phase: 7 }) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: (_s, env) => {
      const d = worldsOf(env);
      return `(1) Cienie: sprzęt jest zmienną zakłócającą, więc kontrolujemy. Prawdziwy efekt to ${sms(d.s1.adjusted)}, a nie pozorne ${sms(d.s1.naive)}. (2) Build: pamięć jest pośrednikiem. Do pytania „czy build pomógł” nie kontrolujemy: ${sms(d.s2.total)}. Kontrola pamięci dałaby fałszywe „build nic nie daje” (model z pamięcią: ${sms(d.s2.direct)}). (3) Ładowanie i klatka: zgłoszenie jest zderzakiem. Analiza samych zgłoszeń daje korelację ${corr(d.s3.rep.corr)} z niczego, wszystkie sesje dają ${corr(d.s3.all.corr)}.`;
    },
    why: 'O kontroli decydują strzałki, a nie liczba kolumn. Przed analizą narysuj diagram i dopiero z niego wybierz, co kontrolować.',
    apply: (s) => ({ ...s, phase: 8 }) },
];

const lesson: Lesson<State> = {
  id: '11.5', title: 'Dorzucić do porównania wszystkie kolumny — pomoże czy zaszkodzi?', part: 11, level: 'rdzeń', requires: ['11.1'], defaultSeed: DEFAULT_SEED_X,
  question: 'Trzy analizy w Stacji, w każdej jest jedna „dodatkowa kolumna”. (1) Czy wysokie cienie spowalniają klatkę? Mamy klasę sprzętu. (2) Czy build 1.6 przyspieszył klatkę? Mamy zużycie pamięci GPU. (3) Czy szybkie ładowanie idzie w parze z wolną klatką? Mamy wyłącznie sesje, które wysłały zgłoszenie. Kolega radzi: „zawsze kontroluj wszystko, co masz”. **W której analizie dodatkowa kolumna pomaga, w której zabiera prawdziwy efekt, a w której tworzy fałszywy?**',
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
