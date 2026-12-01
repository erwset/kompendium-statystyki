/**
 * Lekcja 3.19 — piaskownica: wybór strzałki z listy, suwak parametru „skąd”, poprawka na ciągłość,
 * próg ogona i oś logarytmiczna. Odczyty: największa różnica dystrybuant, szanse ogona i ich iloraz.
 */
import { fmtFixed, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import { num, pairDef, pairGap, relationOf, shownGap, PAIRS, type Pair } from './model';
import { CAM, MAIN_BOX, fmtGap, graphActors, pairPanel, pairParams, panelActors, relLabel } from './scene';

export interface SandboxState { key: string; v: number; corr: boolean; q: number; logY: boolean }

export const SANDBOX_DEFAULT = 'binomial>poisson';
export const TAIL_LEVELS = [0.5, 0.9, 0.95, 0.99, 0.999, 0.9999];

/** Próg i szanse „co najmniej próg” w obu rozkładach (dla dyskretnego „skąd” próg jest liczbą całkowitą). */
export function tailOf(p: Pair, q: number, corr: boolean): { x: number; from: number; to: number } {
  const x = p.from.quantile(q);
  if (p.from.kind === 'discrete') {
    const from = p.from.sf(x - 1);
    const to = p.to.kind === 'discrete' ? p.to.sf(p.offset + p.scale * x - 1) : p.to.sf(p.offset + p.scale * (corr ? x - 0.5 : x));
    return { x, from, to };
  }
  return { x, from: p.from.sf(x), to: p.to.sf(p.offset + p.scale * x) };
}
/** Najmniejsza szansa pokazywana liczbą; mniejsze jako „< 0,000001” (jak fmtP). */
export const TAIL_FLOOR = 1e-6;
/** Szansa ogona: od 0,01 — 4 miejsca, od 0,001 — 5 miejsc (0,00149), niżej dwie cyfry znaczące, poniżej 0,000001 — „< 0,000001”. */
export const fmtTail = (x: number): string =>
  x >= 0.01 ? fmtFixed(x, 4) : x >= 0.001 ? fmtFixed(x, 5) : x >= TAIL_FLOOR ? fmtFixed(x, 1 - Math.floor(Math.log10(x))) : x > 0 ? `< ${fmtFixed(TAIL_FLOOR, 6)}` : '0';
/** Odczyt szansy ogona: przy „< 0,000001” bez wartości liczbowej (napis nie jest zaokrągleniem). */
export const tailReadout = (label: string, x: number): Readout => (x > 0 && x < TAIL_FLOOR ? { label, text: fmtTail(x) } : { label, text: fmtTail(x), value: x });

/** Ile razy przybliżenie się myli: przypadek szczególny na swojej wartości — bez błędu; iloraz 0,95–1,05 — prawie bez błędu. */
export function ratioText(from: number, to: number, exactCase: boolean): string {
  if (exactCase) return 'bez błędu (te same rozkłady)';
  if (!(to > 0 && from > 0)) return 'jedna z szans jest zerem';
  const r = from / to;
  if (r >= 0.95 && r <= 1.05) return `prawie bez błędu (iloraz ${fmtFixed(r, 2)})`;
  return r > 1 ? `zaniża ${krotnie(r)}` : `zawyża ${krotnie(1 / r)}`;
}

/** Podpisy sceny po kluczu strzałki: słowami, bez liter i symboli (zamiast opisów ze wspólnego dist.ts). */
export const CAPTIONS: Record<string, string> = {
  'binomial>bernoulli': 'Dwumianowy z jedną próbą to zero-jedynkowy: jedna sesja, awaria albo jej brak.',
  'negativeBinomial>geometric': 'Ujemny dwumianowy, w którym czekamy na jeden sukces, to geometryczny: liczba porażek przed pierwszym sukcesem.',
  'binomial>poisson': 'Wiele sesji, każda z małą szansą błędu, przy stałej średniej liczbie błędów (liczba sesji × szansa): liczba błędów zbliża się do rozkładu Poissona.',
  'binomial>normal': 'Przy wielu próbach słupki dwumianowego układają się w dzwon o średniej liczba prób × szansa i odchyleniu pierwiastek z (liczba prób × szansa × (1 − szansa)); przesunięcie o pół słupka to „poprawka na ciągłość”.',
  'hypergeometric>binomial': 'Losowanie bez zwracania z ogromnej puli prawie nie zmienia jej składu, więc działa jak losowanie ze zwracaniem (przy stałym odsetku oznaczonych).',
  'poisson>normal': 'Przy dużej średniej słupki Poissona układają się w dzwon o tej samej średniej i odchyleniu równym pierwiastkowi ze średniej.',
  'negativeBinomial>poisson': 'Gdy różnice w skłonności do błędów między graczami znikają (przy stałej średniej), ujemny dwumianowy przechodzi w zwykły rozkład Poissona.',
  'discreteUniform>uniform': 'Coraz więcej równo rozstawionych wartości na tym samym odcinku daje jednostajny ciągły.',
  'beta>uniform': 'Beta o obu parametrach równych 1 to jednostajny na odcinku od 0 do 1: „nic jeszcze nie wiemy o odsetku”.',
  'gamma>exponential': 'Gamma o kształcie 1 to wykładniczy.',
  'gamma>erlang': 'Gamma, której kształt jest liczbą całkowitą, to rozkład Erlanga: czas do tylu zdarzeń, ile wynosi kształt.',
  'gamma>chiSquared': 'Chi-kwadrat to gamma o kształcie równym połowie liczby stopni swobody i skali 2.',
  'gamma>normal': 'Przy rosnącym kształcie gamma traci skośność i zbliża się do dzwonu (średnia = kształt × skala, odchylenie = pierwiastek z kształtu × skala).',
  'chiSquared>normal': 'Przy wielu stopniach swobody chi-kwadrat zbliża się do dzwonu o średniej równej liczbie stopni swobody i odchyleniu pierwiastek z (2 × stopnie swobody).',
  'studentT>normal': 'Przy rosnącej liczbie stopni swobody ogony rozkładu t chudną i rozkład przechodzi w normalny standardowy.',
  'fisherF>chiSquared': 'Gdy druga grupa ma ogromnie dużo stopni swobody, jej wariancja przestaje się wahać, a F razy stopnie swobody pierwszej grupy ma rozkład chi-kwadrat.',
  'beta>normal': 'Po wielu obserwacjach (oba parametry bety duże) niepewność co do odsetka ma kształt dzwonu.',
  'weibull>exponential': 'Weibull o kształcie 1 to wykładniczy: ryzyko odejścia nie zależy od tego, jak długo już trwa sesja.',
  'geometric>exponential': 'Gdy szansa sukcesu w jednej próbie maleje, a próby są coraz gęstsze, czas czekania na sukces staje się wykładniczy.',
};

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'strzalka', label: 'Strzałka', kind: 'choice', default: SANDBOX_DEFAULT, options: PAIRS.map((p) => ({ value: p.key, label: relLabel(p.key) })) },
    { id: 'pozycja', label: 'Parametr „skąd” (w prawo — bliżej przejścia; wartość w odczycie)', kind: 'slider', default: 100, min: 0, max: 100, step: 1, format: (v) => `${fmtNum(v)}%` },
    { id: 'poprawka', label: 'Poprawka na ciągłość', kind: 'toggle', default: true },
    { id: 'prog', label: 'Próg ogona: jaka część rozkładu „skąd” leży poniżej', kind: 'slider', default: 0.99, values: TAIL_LEVELS, min: 0.5, max: 0.9999, format: (v) => fmtPct(v, v >= 0.999 ? 2 : 0) },
    { id: 'logY', label: 'Oś pionowa logarytmiczna (ogony)', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const key = PAIRS.some((p) => p.key === env.params.strzalka) ? String(env.params.strzalka) : SANDBOX_DEFAULT;
    const vals = pairDef(key).values, pos = Math.min(100, Math.max(0, num(env.params.pozycja, 100)));
    return { key, v: vals[Math.round((pos / 100) * (vals.length - 1))], corr: env.params.poprawka !== false, q: num(env.params.prog, 0.99), logY: env.params.logY === true };
  },
  view: (s) => {
    const def = pairDef(s.key), corr = !!def.corr && s.corr, p = def.build(s.v), gp = pairGap(s.key, s.v, corr);
    const tail = tailOf(p, s.q, corr);
    return {
      camera: CAM,
      actors: [...graphActors({ cols: [1, 1, 1, 1], arrows: 1, selected: s.key }),
        ...panelActors(pairPanel(p, gp, fmtGap(shownGap(gp)), { threshold: tail.x, logY: s.logY }), MAIN_BOX)],
      emphasize: [`rel:${s.key}`, `node:${relationOf(s.key)!.from}`, `node:${relationOf(s.key)!.to}`, 'panel'],
      caption: CAPTIONS[s.key] ?? relLabel(s.key),
    };
  },
  readouts: (s) => {
    const def = pairDef(s.key), corr = !!def.corr && s.corr, p = def.build(s.v), gp = pairGap(s.key, s.v, corr), t = tailOf(p, s.q, corr);
    const out: Readout[] = [
      { label: 'parametry „skąd”', text: pairParams(s.key, s.v) },
      { label: 'największa różnica dystrybuant', text: `${fmtGap(shownGap(gp))} (przy x = ${fmtNum(gp.x, 3)})`, value: shownGap(gp), tag: 'panel', strong: true },
      { label: 'poprawka na ciągłość', text: def.corr ? (corr ? 'włączona' : 'wyłączona') : 'nie dotyczy tej strzałki' },
      { label: 'próg ogona x', text: fmtNum(t.x, 3), value: t.x },
      tailReadout('szansa ≥ x: skąd (dokładnie)', t.from),
      tailReadout('szansa ≥ x: dokąd (przybliżenie)', t.to),
      { label: 'ile razy przybliżenie się myli', text: ratioText(t.from, t.to, relationOf(s.key)!.kind === 'special-case' && s.v === def.values[def.values.length - 1]) },
    ];
    return out;
  },
  intro: 'Wybierz strzałkę z listy i przesuwaj parametr „skąd” w prawo, ku przejściu: odcinek największej różnicy maleje. Potem podnieś próg ogona do 99,99% i włącz oś logarytmiczną — ogon przybliżenia często myli się dużo bardziej niż środek.',
};
