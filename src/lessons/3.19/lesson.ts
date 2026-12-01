/**
 * Lekcja 3.19 — Mapa pokrewieństw: graf związków między rozkładami części 3 i sprawdzanie przybliżeń
 * miarą „największa różnica dystrybuant”. Wszystko poza maszyną w kroku 2 jest rachunkiem.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie, plural, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { DISTRIBUTION_NODES, DISTRIBUTION_RELATIONS, type RelationKind } from '../../stats/dist';
import {
  ALARM_AT, ALARM_MEAN, AT_LEAST, CHECK_N, CRASH_P, DAY_N, DRAWS, EXACT_KINDS, GEN_N, MARKED_SHARE, NPQ_MIN, RARE_MEAN, RARE_P,
  SMALL_N, Z95, alarmTail, caseB, drawExpSample, hubs, kindCount, nRule, nodeOf, num, npq, pPois, pairDef, pairGap,
  relationOf, sampleGap, shownGap, stepNo, tFacts, type CdfGap, type StepId,
} from './model';
import { CAM, MAIN_BOX, fmtCdf, fmtGap, graphActors, pairPanel, panelActors, relLabel, rulesTable, samplePanel } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  rel: string | null;
  v: number;
  corr: boolean;
  /** Krok 2: liczby z generatora po przekształceniu −ln. */
  sample: number[];
}

export const PREDICT_HUB = 'p319-wezel';
export const PREDICT_TAIL = 'p319-ogon';

// ─────────────────────────── stałe tekstów ───────────────────────────

const g = (key: string, v: number, corr = false): string => fmtGap(shownGap(pairGap(key, v, corr)));
const B = caseB();
const TAIL = alarmTail();
export const TAIL30_AT = 30;
const TAIL30 = alarmTail(ALARM_MEAN, TAIL30_AT);
const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;
const r5 = (x: number): number => Math.round(x * 1e5) / 1e5;
const TAIL_SHOWN = { exact: r5(TAIL.exact), bell: r5(TAIL.bell) };
const T9 = tFacts(SMALL_N - 1);
const KIND_FORMS: Record<RelationKind, [string, string, string]> = {
  limit: ['granica', 'granice', 'granic'],
  'special-case': ['przypadek szczególny', 'przypadki szczególne', 'przypadków szczególnych'],
  transformation: ['przekształcenie', 'przekształcenia', 'przekształceń'],
  sum: ['suma', 'sumy', 'sum'],
  process: ['strzałka „ten sam proces”', 'strzałki „ten sam proces”', 'strzałek „ten sam proces”'],
  mixing: ['mieszanie', 'mieszania', 'mieszań'],
  conjugate: ['aktualizacja', 'aktualizacje', 'aktualizacji'],
};
const KINDS = (Object.keys(KIND_FORMS) as RelationKind[]).sort((a, b) => kindCount(b) - kindCount(a));
const qName = (id: string): string => `„${nodeOf(id).name}”`;

// ─────────────────────────── stan i widok ───────────────────────────

const setup = (_env: Env): State => ({ phase: 0, rel: null, v: 0, corr: false, sample: [] });

function gapOf(s: State): CdfGap | null {
  if (s.phase === 2) return sampleGap(s.sample);
  if (s.rel && s.phase >= 3 && s.phase <= 7) return pairGap(s.rel, s.v, s.corr);
  return null;
}

const TABLE_ROWS = (): Array<{ header: string; when: string; gap: string }> => [
  { header: 'dwumianowy → Poissona', when: 'szansa jednego zdarzenia ≤ 0,05', gap: `${g('binomial>poisson', RARE_MEAN / 0.05)} (n = ${fmtInt(RARE_MEAN / 0.05)})` },
  { header: 'dwumianowy → normalny', when: `n × p × (1 − p) ≥ ${fmtInt(NPQ_MIN)}, z poprawką`, gap: `${g('binomial>normal', nRule(), true)} (n = ${fmtInt(nRule())})` },
  { header: 'Poissona → normalny', when: 'średnia od ok. 20, z poprawką; ogon dokładnie', gap: `${g('poisson>normal', 20, true)} (średnia 20)` },
  { header: 't → normalny', when: 'od ok. 30 stopni swobody', gap: `${g('studentT>normal', 30)} (30 stopni)` },
  { header: 'hipergeometryczny → dwumianowy', when: 'próba ≤ 5–10% puli', gap: `${g('hypergeometric>binomial', DRAWS / 0.1)} (10% puli)` },
  { header: 'gamma → normalny', when: 'zbiega wolno', gap: `${g('gamma>normal', 100)} (kształt 100)` },
];

function view(s: State): SceneSpec {
  const on = s.phase >= 1 ? 1 : 0;
  const actors = graphActors({ cols: [on, on, on, on], arrows: on, selected: s.rel });
  const gp = gapOf(s);
  let emphasize: string[] | undefined;
  if (gp && s.phase === 2) {
    actors.push(...panelActors(samplePanel(s.sample, gp, fmtGap(shownGap(gp))), MAIN_BOX));
    emphasize = [...EXACT_KINDS.map((k) => `kind:${k}`), 'panel', 'node:uniform', 'node:exponential'];
  } else if (gp && s.rel) {
    actors.push(...panelActors(pairPanel(pairDef(s.rel).build(s.v), gp, fmtGap(shownGap(gp))), MAIN_BOX));
    const r = relationOf(s.rel)!;
    emphasize = [`rel:${s.rel}`, `node:${r.from}`, `node:${r.to}`, 'panel'];
  } else if (s.phase === 8) emphasize = ['kind:limit'];
  const caption = s.phase === 0 ? 'Mapa rozkładów części 3 — za chwilę pojawi się kolumnami.'
    : s.phase === 1 ? 'Kolor i kreska strzałki mówią, jaki to związek (legenda po prawej).'
    : s.phase === 2 ? 'Panel: niebieskie — liczby z generatora po przekształceniu „minus logarytm naturalny”, linia — rozkład wykładniczy.'
    : s.phase === 8 ? 'Pomarańczowe przerywane strzałki to granice — przybliżenia z warunkiem.'
    : `${relLabel(s.rel!)}: niebieskie — skąd, linia — dokąd; pionowy odcinek — największa różnica.`;
  return { camera: CAM, actors, emphasize, caption, overlays: s.phase === 8 ? [rulesTable(TABLE_ROWS())] : undefined };
}

// ─────────────────────────── wzory ───────────────────────────

function gapFormula(gp: CdfGap, fromName: string, toName: string, note?: string): LiveFormula {
  const a = r5(gp.fromCdf), b = r5(gp.toCdf), d = shownGap(gp);
  const [hi, lo] = a >= b ? [[a, fromName], [b, toName]] as const : [[b, toName], [a, fromName]] as const;
  return {
    result: { label: 'największa różnica dystrybuant', value: d, text: fmtGap(d), tag: 'panel' },
    expr: [{ label: `dystrybuanta: ${hi[1]}`, value: hi[0], text: fmtCdf(hi[0]) }, '−', { label: `dystrybuanta: ${lo[1]}`, value: lo[0], text: fmtCdf(lo[0]) }],
    note,
  };
}
const relFormula = (s: State, note?: string): LiveFormula => {
  const r = relationOf(s.rel!)!;
  return gapFormula(pairGap(s.rel!, s.v, s.corr), nodeOf(r.from).name, nodeOf(r.to).name, note);
};

// ─────────────────────────── predykcje ───────────────────────────

const into = (id: string): string => fmtList(DISTRIBUTION_RELATIONS.filter((r) => r.to === id).map((r) => nodeOf(r.from).name));
const HUB_OPTIONS = ['poisson', 'normal', 'exponential', 'gamma'] as const;
const HUBS = hubs();
const predictHub: PredictTask = {
  kind: 'predykcja', id: PREDICT_HUB, title: 'Węzeł przesiadkowy',
  prompt: 'Policz strzałki, które **wchodzą** do rozkładu (grot przy nim). **Do którego rozkładu prowadzi najwięcej strzałek?**',
  input: { type: 'choice', options: HUB_OPTIONS.map((id) => ({ id, text: nodeOf(id).name })) },
  hints: [
    'Pomyśl, który rozkład jest „metą” wielu procesów: sum, średnich, długiego czekania.',
    `Do rozkładu Poissona prowadzą strzałki od: ${into('poisson')}. Sprawdź dzwon i wykładniczy.`,
    `Policz groty. Do rozkładu normalnego prowadzą strzałki od: ${into('normal')}. Do wykładniczego: ${into('exponential')}.`,
  ],
  explanation: 'Do dzwonu prowadzą sumy i granice (wiele drobnych wpływów), do wykładniczego — czekanie przy stałym tempie.',
  reveal: (answer) => {
    const a = String(answer), count = (id: string): number => DISTRIBUTION_RELATIONS.filter((r) => r.to === id).length;
    const verdict = (HUBS.top as string[]).includes(a) ? 'trafione' : a === 'poisson' ? 'daleko' : (HUBS.second as string[]).includes(a) ? 'blisko' : 'daleko';
    const truth = HUBS.top.map((id) => `${nodeOf(id).name} (${count(id)})`).join(', ');
    const comment = verdict === 'trafione' ? `Tak. Tuż za nim jest ${fmtList(HUBS.second.map((id) => `${nodeOf(id).name} (${count(id)})`))}.`
      : verdict === 'blisko' ? `Blisko: ${nodeOf(a).name} ma ${fmtCount(count(a), 'wchodzącą strzałkę', 'wchodzące strzałki', 'wchodzących strzałek')}, tylko trochę mniej niż zwycięzca.`
      : `${nodeOf(a).name} ma tylko ${fmtCount(count(a), 'wchodzącą strzałkę', 'wchodzące strzałki', 'wchodzących strzałek')}. Poisson jest ważny, ale sam częściej bywa „skąd” niż „dokąd”.`;
    return { truthText: truth, verdict, comment };
  },
  samples: { correct: HUBS.top[0], wrong: 'poisson' },
};

const TAIL_OPTIONS = [{ id: 'wcale', x: 1, text: 'prawie wcale — różnica dystrybuant jest mała' }, { id: 'x1.5', x: 1.5, text: 'ok. 1,5 raza' }, { id: 'x2.5', x: 2.5, text: 'ok. 2,5 raza' }, { id: 'x10', x: 10, text: 'ok. 10 razy' }];
const TAIL_BEST = TAIL_OPTIONS.reduce((b, o) => (Math.abs(Math.log(o.x / TAIL.ratio)) < Math.abs(Math.log(b.x / TAIL.ratio)) ? o : b));
const predictTail: PredictTask = {
  kind: 'predykcja', id: PREDICT_TAIL, title: 'Ogon przy średniej 20',
  prompt: `Serwer ma średnio ${fmtInt(ALARM_MEAN)} błędów na godzinę, próg alarmu to ${fmtInt(ALARM_AT)}. Szansę „co najmniej ${fmtInt(ALARM_AT)}” liczymy dzwonem zamiast rozkładu Poissona. **Ile razy dzwon pomyli się w tej szansie?**`,
  input: { type: 'choice', options: TAIL_OPTIONS.map(({ id, text }) => ({ id, text })) },
  hints: [
    'Próg leży daleko od średniej — w ogonie. Ogon Poissona po prawej jest grubszy niż ogon dzwonu.',
    'Mała różnica dystrybuant mówi, że krzywe są blisko w liczbach bezwzględnych. Przy szansach rzędu tysięcznych nawet mała różnica zmienia iloraz.',
    `Policz obie szanse: dokładnie ${fmtCdf(TAIL_SHOWN.exact)}, z dzwonu od ${fmtNum(ALARM_AT - 0.5)}: ${fmtCdf(TAIL_SHOWN.bell)}. Iloraz = ${fmtCdf(TAIL_SHOWN.exact)} / ${fmtCdf(TAIL_SHOWN.bell)} = ${fmtNum(TAIL_SHOWN.exact / TAIL_SHOWN.bell, 1)}.`,
  ],
  explanation: 'Największa różnica dystrybuant patrzy na środek rozkładu. W ogonie trzeba porównywać iloraz szans.',
  reveal: (answer) => {
    const o = TAIL_OPTIONS.find((t) => t.id === answer) ?? TAIL_OPTIONS[0];
    const verdict = o.id === TAIL_BEST.id ? 'trafione' : o.id === 'wcale' ? 'daleko' : Math.abs(Math.log(o.x / TAIL.ratio)) < Math.log(2) ? 'blisko' : 'daleko';
    const truth = `${fmtCdf(TAIL_SHOWN.exact)} dokładnie, ${fmtCdf(TAIL_SHOWN.bell)} z dzwonu: ${krotnie(TAIL.ratio)} za mało`;
    const comment = verdict === 'trafione' ? 'Tak: w środku dzwon pasuje dobrze, a w ogonie zaniża szansę ponad dwa razy.'
      : o.id === 'wcale' ? 'To typowa myśl: „różnica dystrybuant jest mała, więc wszędzie jest dobrze”. W ogonie liczy się iloraz, a tu dzwon zaniża szansę ponad dwa razy.'
      : 'Kierunek dobry (dzwon zaniża ogon), ale skala inna — policz iloraz obu szans.';
    return { truthText: truth, verdict, comment };
  },
  samples: { correct: TAIL_BEST.id, wrong: 'wcale' },
};

// ─────────────────────────── kroki ───────────────────────────

const forPair = (step: StepId, rel: string, param: string, def: number, corr = false) => (s: State, env: Env): State =>
  ({ ...s, phase: stepNo(step), rel, v: num(env.params[param], def), corr });
const DEF = { nPois: DAY_N, nNorm: CHECK_N, mean: ALARM_MEAN, df: SMALL_N - 1, pool: 200 };

const kindsList = (): string => fmtList(KINDS.map((k) => fmtCount(kindCount(k), ...KIND_FORMS[k])));
const kindsSum = (): string => `${KINDS.map((k) => fmtInt(kindCount(k))).join(' + ')} = ${fmtInt(DISTRIBUTION_RELATIONS.length)}`;

const steps: Array<Step<State>> = [
  {
    id: 'mapa', title: 'Mapa całej części',
    what: () => `Na scenie ${verbFor(DISTRIBUTION_NODES.length, 'pojawia się', 'pojawiają się', 'pojawia się')} ${fmtCount(DISTRIBUTION_NODES.length, 'rozkład', 'rozkłady', 'rozkładów')} części 3 w czterech kolumnach: zliczenia, czasy i wielkości dodatnie, dzwon i jego rodzina, wartości od 0 do 1. Przy każdej nazwie stoi numer lekcji, w której ten rozkład poznałeś.\n\nStrzałka biegnie od rozkładu „skąd” do rozkładu „dokąd”. Rodzajów jest siedem: ${kindsList()}. Razem: ${kindsSum()} strzałek.\n\n**Granica**: „skąd” zbliża się do „dokąd”, gdy jego parametr rośnie albo maleje. **Przypadek szczególny**: przy jednej wartości parametru oba rozkłady są tym samym. **Suma**: suma niezależnych wartości „skąd” ma rozkład „dokąd”. **Przekształcenie**: każdą wartość przeliczamy (logarytm, potęga, iloraz).`,
    formulas: () => [{
      result: { label: 'liczba strzałek', value: DISTRIBUTION_RELATIONS.length, text: fmtInt(DISTRIBUTION_RELATIONS.length) },
      expr: KINDS.flatMap((k, i) => [...(i ? ['+'] : []), { label: KIND_FORMS[k][1], value: kindCount(k), text: fmtInt(kindCount(k)), tag: `kind:${k}` }]),
    }],
    why: 'Zamiast osobnych kart widać, skąd który rozkład się bierze. Zanim zaczniemy mierzyć przybliżenia, policz groty: do których rozkładów prowadzi najwięcej strzałek?',
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 3, lead: 'Kolumny pojawiają się po kolei, potem strzałki.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const cols = [0, 1, 2, 3].map((i) => ease(phase(t, i * 0.17, i * 0.17 + 0.25)));
        return { camera: CAM, actors: graphActors({ cols, arrows: ease(phase(t, 0.72, 1)), selected: null }), caption: 'Kolumny rozkładów, potem strzałki.' };
      },
    },
  },
  {
    id: 'dokladne', title: 'Strzałki dokładne', predict: predictHub,
    what: (s) => {
      const gp = sampleGap(s.sample), exact = pairGap('gamma>exponential', 1);
      const cnt = (id: string): number => DISTRIBUTION_RELATIONS.filter((r) => r.to === id).length;
      return `Najwięcej strzałek wchodzi do węzła ${fmtList(HUBS.top.map(qName))} (${fmtInt(HUBS.topCount)}), tuż za nim jest węzeł ${fmtList(HUBS.second.map(qName))} (${fmtInt(HUBS.secondCount)}). To dwa węzły przesiadkowe: dzwon zbiera sumy i średnie, wykładniczy — czekanie przy stałym tempie. (Do węzła ${qName('poisson')} wchodzą ${fmtCount(cnt('poisson'), 'strzałka', 'strzałki', 'strzałek')}.)\n\n`
        + 'Wyróżnione są strzałki **dokładne**, bez żadnego błędu. Przypadek szczególny: gamma o [[parametr kształtu|kształcie]] 1 to wykładniczy; Weibull o kształcie 1 to wykładniczy; beta(1, 1) to jednostajny; dwumianowy z jedną próbą to zero-jedynkowy. Suma: zero-jedynkowe dają dwumianowy, wykładnicze — Erlanga, kwadraty [[wynik z|wyników z]] — chi-kwadrat. Przekształcenie: e do potęgi wartości normalnej daje logarytmiczno-normalny; logarytm naturalny z (Pareto / minimum) daje wykładniczy; minus logarytm naturalny z liczby losowej z przedziału od 0 do 1 też daje wykładniczy (logarytm naturalny: lekcja 3.12).\n\n'
        + `Miara porównania: **największa różnica dystrybuant** = największa pionowa odległość między krzywymi „szansa poniżej x” obu rozkładów ([[dystrybuanta|dystrybuanty]], lekcja 3.8). Dla gammy o kształcie 1 i wykładniczego wynosi ${fmtGap(shownGap(exact))}. Na panelu jest ${fmtCount(GEN_N, 'liczba', 'liczby', 'liczb')} z generatora (liczb losowych od 0 do 1) po przekształceniu „minus logarytm naturalny”: ich schodki odstają od krzywej wykładniczego najwyżej o ${fmtGap(shownGap(gp))} w tym losowaniu. To sam los skończonej próby, nie błąd przekształcenia — z inną próbą (pole „Ziarno”) odstęp będzie inny, zwykle rzędu kilku setnych.`;
    },
    why: 'Od tej chwili jedna liczba mówi, jak bardzo dwa rozkłady się różnią: 0 znaczy „ten sam rozkład”. W następnych krokach zmierzymy nią strzałki-granice, które są tylko przybliżeniem.',
    formulas: (s) => {
      const gp = sampleGap(s.sample);
      return [
        gapFormula(pairGap('gamma>exponential', 1), 'gamma o kształcie 1', 'wykładniczy', 'Przypadek szczególny: krzywe się pokrywają.'),
        gapFormula(gp, 'schodki próby', 'wykładniczy', `Próba ${fmtCount(GEN_N, 'liczby', 'liczb', 'liczb')} z generatora — odstęp to los, nie błąd wzoru.`),
      ];
    },
    apply: (s, env) => ({ ...s, phase: 2, rel: 'uniform>exponential', v: 0, corr: false, sample: drawExpSample(env) }),
  },
  {
    id: 'poisson', title: 'Rzadkie zdarzenia: dwumianowy → Poissona', controls: ['n_poisson'],
    what: (s) => `Strzałka dwumianowy → Poissona. Suwak „liczba sesji n” zmienia n, a szansa błędu w jednej sesji p = ${fmtNum(RARE_MEAN)} / n pilnuje stałej średniej n × p = ${fmtNum(RARE_MEAN)}. Teraz n = ${fmtInt(s.v)}: największa różnica dystrybuant wynosi ${fmtGap(shownGap(pairGap(s.rel!, s.v)))}.\n\nDla porównania: n = 10 → ${g(s.rel!, 10)}; n = 20 → ${g(s.rel!, 20)}; n = 100 → ${g(s.rel!, 100)}; n = ${fmtInt(DAY_N)} → ${g(s.rel!, DAY_N)}. Poissona jest tu [[rozkład graniczny|rozkładem granicznym]] (limiting distribution): dwumianowy zbliża się do niego, gdy n rośnie przy stałej średniej.\n\nReguła: gdy szansa pojedynczego zdarzenia wynosi 5% i mniej, różnica jest poniżej ok. 0,01 (przy p = 0,05, czyli n = ${fmtInt(RARE_MEAN / 0.05)}: ${g(s.rel!, RARE_MEAN / 0.05)}). Liczy się małe p, nie samo duże n: Poisson bierze się z „plasterków” okna, w których zdarzenie trafia się najwyżej raz (lekcja 3.5).`,
    why: `Skrót (a) przechodzi: ${fmtInt(DAY_N)} sesji i szansa ${fmtNum(RARE_P, 4)} to dokładnie ten przypadek, a różnica ${g('binomial>poisson', DAY_N)} nie zmieni żadnej liczby w raporcie. Poissona zostawiamy.`,
    formulas: (s) => [
      { result: { label: 'szansa błędu w sesji p', value: pPois(s.v), text: fmtNum(pPois(s.v), 6) }, expr: [{ label: 'średnia', value: RARE_MEAN, text: fmtNum(RARE_MEAN) }, '/', { label: 'liczba sesji n', value: s.v, text: fmtInt(s.v) }] },
      relFormula(s),
    ],
    apply: forPair('poisson', 'binomial>poisson', 'n_poisson', DEF.nPois),
  },
  {
    id: 'dzwon', title: 'Dwumianowy → dzwon i poprawka na ciągłość', controls: ['n_dzwon'],
    what: (s) => `Strzałka dwumianowy → normalny przy szansie awarii ${fmtNum(CRASH_P)}. Bez żadnej poprawki przy n = ${fmtInt(CHECK_N)} różnica wynosi ${g(s.rel!, CHECK_N)}. Słupek nad liczbą k zajmuje odcinek od k − 0,5 do k + 0,5, więc dzwon powinien liczyć „co najmniej ${fmtInt(AT_LEAST)}” od ${fmtNum(AT_LEAST - 0.5)}. To [[poprawka na ciągłość]] (continuity correction). Na prawym wykresie poprawka przenosi porównanie ze skoku schodka na środek stopnia.\n\n`
      + `Skrót (b): średnia = ${fmtInt(CHECK_N)} × ${fmtNum(CRASH_P)} = ${fmtNum(B.mean)}; odchylenie = √(${fmtInt(CHECK_N)} × ${fmtNum(CRASH_P)} × ${fmtNum(1 - CRASH_P)}) = √${fmtNum(B.variance)} = ${fmtFixed(B.sd3, 3)}. Z poprawką: ${fmtNum(AT_LEAST - 0.5)} − ${fmtNum(B.mean)} = ${fmtNum(AT_LEAST - 0.5 - B.mean)}, [[wynik z]] = ${fmtNum(AT_LEAST - 0.5 - B.mean)} / ${fmtFixed(B.sd3, 3)} = ${fmtFixed(B.zCorr, 2)}, a dzwon daje szansę ${fmtFixed(B.bellCorr, 3)}. Bez poprawki: ${fmtInt(AT_LEAST)} − ${fmtNum(B.mean)} = ${fmtNum(AT_LEAST - B.mean)}, wynik z = ${fmtNum(AT_LEAST - B.mean)} / ${fmtFixed(B.sd3, 3)} = ${fmtFixed(B.zPlain, 2)}, szansa ${fmtFixed(B.bellPlain, 3)}. Dokładnie (rozkład dwumianowy): ${fmtFixed(B.exact, 3)}.\n\n`
      + `Teraz n = ${fmtInt(s.v)}: różnica z poprawką ${fmtGap(shownGap(pairGap(s.rel!, s.v, true)))}, bez poprawki ${fmtGap(shownGap(pairGap(s.rel!, s.v, false)))}. Reguła: dzwon z poprawką, gdy n × p × (1 − p) ≥ ${fmtInt(NPQ_MIN)}; przy p = ${fmtNum(CRASH_P)} to n ≥ ${fmtInt(nRule())} (różnica ${g(s.rel!, nRule(), true)}).`,
    why: `Skrót (b) nie przechodzi: ${fmtInt(CHECK_N)} × ${fmtNum(CRASH_P)} × ${fmtNum(1 - CRASH_P)} = ${fmtNum(B.variance)}, daleko od ${fmtInt(NPQ_MIN)}. Nawet z poprawką dzwon daje ${fmtFixed(B.bellCorr, 3)} zamiast ${fmtFixed(B.exact, 3)}. Szansę liczymy dokładnie rozkładem dwumianowym (test dokładny: lekcja 8.A).`,
    formulas: (s) => [
      { result: { label: 'n × p × (1 − p)', value: npq(s.v), text: fmtNum(npq(s.v), 4) }, expr: [{ label: 'liczba sesji n', value: s.v, text: fmtInt(s.v) }, '×', { label: 'szansa awarii p', value: CRASH_P, text: fmtNum(CRASH_P) }, '×', { label: '(1 − p)', value: 1 - CRASH_P, text: fmtNum(1 - CRASH_P) }], note: `Reguła: co najmniej ${fmtInt(NPQ_MIN)}.` },
      relFormula(s, 'Z poprawką na ciągłość.'),
      relFormula({ ...s, corr: false }, 'Bez poprawki.'),
    ],
    apply: forPair('dzwon', 'binomial>normal', 'n_dzwon', DEF.nNorm, true),
  },
  {
    id: 'poisson-dzwon', title: 'Poissona → dzwon: środek i ogon', controls: ['srednia'], predict: predictTail,
    what: (s) => `Strzałka Poissona → normalny, z poprawką na ciągłość. Teraz średnia ${fmtNum(s.v, 1)}: różnica ${fmtGap(shownGap(pairGap(s.rel!, s.v, true)))}. Dla porównania: średnia 2,5 → ${g(s.rel!, 2.5, true)}; 20 → ${g(s.rel!, 20, true)}; 100 → ${g(s.rel!, 100, true)}. Środek dopasowuje się szybko.\n\n`
      + `Ogon przy średniej ${fmtInt(ALARM_MEAN)} błędów na godzinę: szansa co najmniej ${fmtInt(ALARM_AT)} wynosi dokładnie ${fmtCdf(TAIL_SHOWN.exact)}, z dzwonu (pole od ${fmtNum(ALARM_AT - 0.5)}) ${fmtCdf(TAIL_SHOWN.bell)}. Iloraz: ${fmtCdf(TAIL_SHOWN.exact)} / ${fmtCdf(TAIL_SHOWN.bell)} = ${fmtNum(TAIL_SHOWN.exact / TAIL_SHOWN.bell, 1)} — dzwon zaniża ogon ${krotnie(TAIL.ratio)}. Bliżej środka, przy progu ${fmtInt(TAIL30_AT)}, dzwon myli się względnie mniej: ${fmtFixed(TAIL30.exact, 4)} kontra ${fmtFixed(TAIL30.bell, 4)}, czyli ${krotnie(r4(TAIL30.exact) / r4(TAIL30.bell))}, choć w liczbach bezwzględnych różnica (${fmtFixed(TAIL30.exact - TAIL30.bell, 4)}) jest tu większa niż przy ${fmtInt(ALARM_AT)} (${fmtFixed(TAIL.exact - TAIL.bell, 4)}).`,
    why: `Mała największa różnica mówi o środku rozkładu. W dalekim ogonie liczy się iloraz szans, a tam dzwon myli się ${krotnie(TAIL.ratio)}. Progi alarmów licz dokładnie (pułapka 2).`,
    formulas: (s) => [
      relFormula(s, 'Z poprawką na ciągłość.'),
      { result: { label: 'ile razy dzwon zaniża ogon', value: TAIL_SHOWN.exact / TAIL_SHOWN.bell, text: fmtNum(TAIL_SHOWN.exact / TAIL_SHOWN.bell, 1) },
        expr: [{ label: `szansa ≥ ${fmtInt(ALARM_AT)} dokładnie`, value: TAIL_SHOWN.exact, text: fmtCdf(TAIL_SHOWN.exact) }, '/', { label: `szansa ≥ ${fmtInt(ALARM_AT)} z dzwonu`, value: TAIL_SHOWN.bell, text: fmtCdf(TAIL_SHOWN.bell) }],
        note: `Stałe: średnia ${fmtInt(ALARM_MEAN)}, próg ${fmtInt(ALARM_AT)}.` },
    ],
    apply: forPair('poisson-dzwon', 'poisson>normal', 'srednia', DEF.mean, true),
  },
  {
    id: 't', title: 't → dzwon', controls: ['df'],
    what: (s) => {
      const f = tFacts(s.v), deg = (d: number): string => fmtCount(d, 'stopień', 'stopnie', 'stopni');
      const row = (d: number): string => `${deg(d)} → ${g(s.rel!, d)} (granica ${fmtFixed(tFacts(d).limit, 3)})`;
      return `Strzałka t → normalny. Teraz ${fmtCount(s.v, 'stopień', 'stopnie', 'stopni')} [[stopnie swobody|swobody]]: różnica ${fmtGap(shownGap(pairGap(s.rel!, s.v)))}. Granica, za którą leży 5% (po 2,5% z każdej strony), to ${fmtFixed(f.limit, 3)} zamiast ${fmtFixed(Z95, 2)}.\n\nDla porównania: ${[4, 9, 29, 99].map(row).join('; ')}. Od ok. 30 stopni dzwon jest w porządku.`;
    },
    why: `Skrót (c): ${fmtInt(SMALL_N)} sesji to ${fmtCount(SMALL_N - 1, 'stopień', 'stopnie', 'stopni')} swobody. Granica ${fmtFixed(Z95, 2)} zamiast ${fmtFixed(T9.limit, 3)} daje ${fmtPct(T9.falseAlarm, 1)} [[fałszywy alarm|fałszywych alarmów]] zamiast 5% (lekcja 3.16). Granicę bierzemy z rozkładu t.`,
    formulas: (s) => {
      const tail = Math.round(tFacts(s.v).falseAlarm / 2 * 1e4) / 1e4;
      return [
        relFormula(s),
        { result: { label: `fałszywe alarmy przy granicy ${fmtFixed(Z95, 2)}`, value: 2 * tail, text: fmtPct(2 * tail, 1) },
          expr: ['2', '×', { label: `szansa powyżej ${fmtFixed(Z95, 2)} w rozkładzie t`, value: tail, text: fmtFixed(tail, 4) }], note: 'Dla dzwonu byłoby 5%.' },
      ];
    },
    apply: forPair('t', 'studentT>normal', 'df', DEF.df),
  },
  {
    id: 'pula', title: 'Bez zwracania → ze zwracaniem', controls: ['pula'],
    what: (s) => `Strzałka hipergeometryczny → dwumianowy: próba ${fmtInt(DRAWS)} sesji bez zwracania z puli, w której ${fmtPct(MARKED_SHARE)} sesji jest wyróżnionych. Teraz pula ${fmtInt(s.v)}: próba to ${fmtPct(DRAWS / s.v, 1)} puli, różnica ${fmtGap(shownGap(pairGap(s.rel!, s.v)))}.\n\nDla porównania: pula 60 (⅓) → ${g(s.rel!, 60)}; 200 (10%) → ${g(s.rel!, 200)}; 600 → ${g(s.rel!, 600)}; ${fmtInt(2000)} → ${g(s.rel!, 2000)}. Reguła: dwumianowy zamiast hipergeometrycznego, gdy bierzemy najwyżej ok. 5–10% puli (to „czynnik części puli” z lekcji 3.4).`,
    why: 'Rodzina zliczeń jest domknięta: wiadomo, kiedy wolno zapomnieć, że sesji nie zwracamy do puli.',
    formulas: (s) => [
      { result: { label: 'część puli w próbie', value: DRAWS / s.v, text: fmtPct(DRAWS / s.v, 1) }, expr: [{ label: 'próba', value: DRAWS, text: fmtInt(DRAWS) }, '/', { label: 'pula', value: s.v, text: fmtInt(s.v) }] },
      relFormula(s),
    ],
    apply: forPair('pula', 'hypergeometric>binomial', 'pula', DEF.pool),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź i ściąga przybliżeń',
    what: `Tabela zbiera przejścia z kroków ${stepNo('poisson')}–${stepNo('pula')}: kiedy wolno przybliżać i ile wynosi różnica na granicy reguły. Gamma → dzwon zbiega wolno: kształt 10 → ${g('gamma>normal', 10)}, kształt 100 → ${g('gamma>normal', 100)} (zapowiedź lekcji 6.3). Logarytmiczno-normalny o dużym rozrzucie, jak długości sesji, nie staje się dzwonem na skali sekund: dzwonem jest dopiero jego logarytm (lekcje 3.12 i 3.20).\n\n`
      + `**Odpowiedź.** (a) Poissona przy ${fmtInt(DAY_N)} sesjach zostawić. (b) Szansę „co najmniej ${fmtInt(AT_LEAST)} z ${fmtInt(CHECK_N)}” liczyć dokładnie rozkładem dwumianowym. (c) Granicę wziąć z rozkładu t (${fmtFixed(T9.limit, 3)} przy ${fmtInt(SMALL_N - 1)} ${plural(SMALL_N - 1, 'stopniu', 'stopniach', 'stopniach')} swobody).`,
    why: 'Każde przybliżenie ma warunek, a warunek da się sprawdzić suwakiem: w piaskownicy tej lekcji wybierasz strzałkę i patrzysz na największą różnicę oraz na ogon.',
    apply: (s) => ({ ...s, phase: 8, rel: null, v: 0, corr: false }),
  },
];

const lesson: Lesson<State> = {
  id: '3.19', title: 'Którym rozkładem wolno zastąpić który?', part: 3, level: 'rdzeń', requires: [],
  question: `Raport tygodniowy Stacji używa trzech skrótów. (a) Liczbę sesji z rzadkim błędem (1 na ${fmtInt(1 / RARE_P)} sesji) wśród ${fmtInt(DAY_N)} sesji dziennie liczy rozkładem Poissona ze średnią ${fmtNum(RARE_MEAN)}. (b) Szansę dnia z co najmniej ${fmtInt(AT_LEAST)} awariami na ${fmtInt(CHECK_N)} sprawdzonych sesji (szansa awarii ${fmtPct(CRASH_P)}) liczy z dzwonu. (c) Przy ${fmtInt(SMALL_N)} sesjach używa granicy ${fmtFixed(Z95, 2)} zamiast tablicy t.\n\nKtóre skróty wolno zostawić, a które psują wynik? I jak to sprawdzić jednym suwakiem?`,
  params: [
    { id: 'n_poisson', label: 'Liczba sesji n (średnia n × p = 2)', kind: 'slider', default: DEF.nPois, values: [5, 10, 20, 50, 100, 200, 500, 1000, 2000], min: 5, max: 2000, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'n_dzwon', label: 'Liczba sesji n (szansa awarii 0,15)', kind: 'slider', default: DEF.nNorm, min: 5, max: 500, step: 1, format: (v) => fmtInt(v) },
    { id: 'srednia', label: 'Średnia liczba zdarzeń', kind: 'slider', default: DEF.mean, min: 1, max: 200, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'df', label: 'Stopnie swobody', kind: 'slider', default: DEF.df, min: 1, max: 100, step: 1, format: (v) => fmtInt(v) },
    { id: 'pula', label: 'Wielkość puli (próba 20)', kind: 'slider', default: DEF.pool, values: [20, 30, 60, 100, 200, 400, 600, 1000, 2000, 5000], min: 20, max: 5000, scale: 'log', format: (v) => fmtInt(v) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
