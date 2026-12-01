import { ease, lerp } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { binomialAtLeast, binomialExactly } from '../../stats/prob';
import { ZONES } from '../../world';
import {
  ALPHA, DEFAULT_SEED_78, EFFECT_COUNT, EFFECT_MS, EFFECT_TRUTH, M, PER_GROUP, PER_ZONE, QUICK_RESAMPLES, RESAMPLES, SD_MS, SECTORS, WORLDS,
  adjust, alarms, atLeastOne, bhMaxK, bonferroniThreshold, expectedAlarms, holmStop, nullWorlds, powerBell, seDiff, stepNo, tally, worldP,
} from './model';
import { binomTable, boardScene, decisionTable, fmtPv, pTable } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Świat bez efektu (60 wartości p, test permutacyjny). */
  p0: readonly number[];
  /** Świat z efektem — od kroku 6. */
  p1: readonly number[] | null;
  /** Liczba alarmów w każdym ze 100 światów bez efektu — od kroku 2. */
  worldAlarms: readonly number[] | null;
}

const NAMES = SECTORS.map((s) => s.id);
const BONF = bonferroniThreshold(M, ALPHA);
const EXPECTED = expectedAlarms(M, ALPHA);
const AT_LEAST = atLeastOne(M, ALPHA);
const SE = seDiff(PER_GROUP);
const POWER_RAW = powerBell(EFFECT_MS, SE, ALPHA);
const POWER_BONF = powerBell(EFFECT_MS, SE, BONF);

const a = fmtNum(ALPHA);
const glowIds = (ps: readonly number[], th: number): string[] => NAMES.filter((_, i) => ps[i] <= th);
const sectors = (n: number): string => fmtCount(n, 'sektor', 'sektory', 'sektorów');
const alarmsWord = (n: number): string => fmtCount(n, 'alarm', 'alarmy', 'alarmów');
const worldsWithAlarm = (s: State): number => (s.worldAlarms ?? []).filter((k) => k > 0).length;
const orangeBlue = (t: { trueD: number; falseD: number }): string =>
  `${fmtCount(t.trueD, 'pomarańczowy', 'pomarańczowe', 'pomarańczowych')} i ${fmtCount(t.falseD, 'niebieski', 'niebieskie', 'niebieskich')}`;

function glowOf(s: State): boolean[] {
  const ps = s.phase >= 6 && s.phase <= 8 ? s.p1! : s.p0;
  if (s.phase === 0) return ps.map(() => false);
  if (s.phase <= 3) return ps.map((p) => p <= ALPHA);
  if (s.phase === 4) return ps.map((p) => p <= BONF);
  if (s.phase === 7 || s.phase === 8) return adjust(ps, 'bh').rejected;
  return adjust(ps, 'holm').rejected;
}

const CAPTIONS = [
  `Plan Stacji: sześć stref, każda pocięta na sektory. Szara płaszczyzna to próg p = ${fmtNum(ALPHA)}.`,
  'Im mniejsze p, tym wyższy słupek. Słupek, który przebija płaszczyznę, świeci — to alarm.',
  'Licznik w rogu: ile ze stu nowych światów bez efektu miało choć jeden alarm.',
  'Tabela: rozkład liczby alarmów, gdy build nic nie zmienia.',
  'Fioletowa płaszczyzna to próg Bonferroniego.',
  'Tabela: dziesięć najmniejszych p i progi Holma.',
  'Pomarańczowe słupki: sektory, które build naprawdę spowolnił. Niebieskie: bez zmiany.',
  'Świecą odkrycia według Benjaminiego–Hochberga.',
  'Tabela decyzji: poprawka zależy od kosztu pomyłki.',
  'Świat bez efektu po poprawce Holma.',
];

function view(s: State, env: Env): SceneSpec {
  const ps = s.phase >= 6 && s.phase <= 8 ? s.p1! : s.p0;
  const showTruth = s.phase >= 6 && env.params.prawda !== false;
  let overlays: OverlaySpec[] | undefined;
  if (s.phase === 3) overlays = [binomTable(BINOM, BINOM_TAIL, `Ile alarmów przy ${fmtInt(M)} testach bez efektu`)];
  if (s.phase === 5 || s.phase === 6 || s.phase === 9) overlays = [pTable(adjust(ps, 'holm'), null, 'holm', NAMES)];
  if (s.phase === 7) overlays = [pTable(adjust(ps, 'holm'), adjust(ps, 'bh'), 'bh', NAMES)];
  if (s.phase === 8) overlays = [decisionTable()];
  return boardScene({
    ps, grow: s.phase === 0 ? 0 : 1, glow: glowOf(s), rawPlane: ALPHA, bonfPlane: s.phase >= 4 ? BONF : null,
    truth: showTruth ? (s.phase === 9 ? ps.map(() => false) : EFFECT_TRUTH) : null,
    counter: s.phase === 2 || s.phase === 3 ? `światy z alarmem: ${fmtInt(worldsWithAlarm(s))} / ${fmtInt(WORLDS)}` : null,
    overlays, caption: CAPTIONS[s.phase],
  });
}

const BINOM = [0, 1, 2, 3, 4].map((k) => binomialExactly(k, M, ALPHA));
const BINOM_TAIL = binomialAtLeast(5, M, ALPHA);
// ───────────────────────────── wzory ─────────────────────────────

const T = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const expectedFormula = (): LiveFormula => ({
  result: T('oczekiwane fałszywe alarmy', EXPECTED, fmtNum(EXPECTED)),
  expr: [T('liczba testów', M, fmtInt(M), 'sektor'), '×', T('poziom istotności', ALPHA, a, 'prog')],
});
const atLeastFormula = (): LiveFormula => ({
  result: T('szansa choć jednego fałszywego alarmu', AT_LEAST, fmtFixed(AT_LEAST, 3)),
  expr: ['1', '−', T('szansa spokoju w jednym sektorze', 1 - ALPHA, fmtNum(1 - ALPHA)), '^', T('liczba testów', M, fmtInt(M), 'sektor')],
});
const bonfFormula = (): LiveFormula => ({
  result: T('próg Bonferroniego', BONF, fmtPv(BONF), 'bonferroni'),
  expr: [T('poziom istotności', ALPHA, a), '/', T('liczba testów', M, fmtInt(M), 'sektor')],
});

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_ANY = '7.8-p-choc-jeden';
const truthPct = AT_LEAST * 100;
export function anyVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 10) return 'daleko'; // „5%, jak każdy test osobno”
  const d = Math.abs(g - truthPct);
  return d <= 4 ? 'trafione' : d <= 15 ? 'blisko' : 'daleko';
}
const predictAny: PredictTask = {
  kind: 'predykcja', id: PREDICT_ANY, title: 'Choć jeden alarm',
  prompt: `Build nic nie zmienia. Jaka jest szansa, że zaświeci *co najmniej jeden* z ${fmtInt(M)} sektorów? Każdy test osobno daje fałszywy alarm z szansą ${fmtPct(ALPHA)}.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Łatwiej policzyć szansę zdarzenia przeciwnego: żaden sektor nie świeci.',
    `Jeden sektor zostaje spokojny z szansą ${fmtNum(1 - ALPHA)}. Sektory są niezależne.`,
    `szansa choć jednego = 1 − ${fmtNum(1 - ALPHA)}^${fmtInt(M)} = 1 − ${fmtFixed(1 - AT_LEAST, 3)} = ${fmtFixed(AT_LEAST, 3)}`,
  ],
  explanation: `Szansa, że wszystkie ${fmtInt(M)} sektorów zostaną spokojne, to ${fmtNum(1 - ALPHA)}^${fmtInt(M)} = ${fmtFixed(1 - AT_LEAST, 3)}. Reszta to szansa choć jednego alarmu.`,
  reveal: (answer) => {
    const v = anyVerdict(Number(answer));
    return {
      truthText: fmtPct(AT_LEAST, 1),
      verdict: v,
      comment: v === 'trafione'
        ? `Tak: 1 − ${fmtNum(1 - ALPHA)}^${fmtInt(M)} = ${fmtFixed(AT_LEAST, 3)}. Fałszywy alarm gdzieś na planszy jest prawie pewny.`
        : Number(answer) <= 10
          ? `${fmtPct(ALPHA)} to szansa pomyłki JEDNEGO testu. Testów jest ${fmtInt(M)}, a wszystkie zostają spokojne tylko z szansą ${fmtNum(1 - ALPHA)}^${fmtInt(M)} = ${fmtFixed(1 - AT_LEAST, 3)}.`
          : `Wszystkie ${fmtInt(M)} sektorów zostają spokojne z szansą ${fmtNum(1 - ALPHA)}^${fmtInt(M)} = ${fmtFixed(1 - AT_LEAST, 3)}, więc choć jeden alarm ma szansę ${fmtPct(AT_LEAST, 1)}.`,
    };
  },
  samples: { correct: Math.round(truthPct), wrong: 5 },
};

// ───────────────────────────── kroki ─────────────────────────────

function holmResultText(ps: readonly number[], where: string): string {
  const stop = holmStop(ps);
  const rows = adjust(ps, 'holm').rows;
  if (stop === null) return `${where} przechodzą wszystkie miejsca.`;
  const r = rows[stop - 1];
  const head = stop === 1 ? `${where} już najmniejsze p = ${fmtPv(r.pValue)} jest większe od progu ${fmtPv(r.threshold)}` : `${where} przechodzą miejsca od 1 do ${fmtInt(stop - 1)}, a na miejscu ${fmtInt(stop)} p = ${fmtPv(r.pValue)} jest większe od progu ${fmtPv(r.threshold)}`;
  return `${head}, więc stop: ${stop === 1 ? 'żaden sektor nie świeci' : `świeci ${sectors(stop - 1)}`}.`;
}

function holmStopFormula(ps: readonly number[]): LiveFormula {
  const k = holmStop(ps) ?? 1, th = ALPHA / (M - k + 1);
  return {
    result: T(`próg Holma dla miejsca ${fmtInt(k)}`, th, fmtPv(th), 'prog'),
    expr: [T('poziom istotności', ALPHA, a), '/', '(', T('liczba testów', M, fmtInt(M)), '−', T('miejsce k', k, fmtInt(k)), '+', '1', ')'],
  };
}

const setup = (env: Env): State => ({ phase: 0, p0: worldP(env, false), p1: null, worldAlarms: null });

const steps: Array<Step<State>> = [
  {
    id: 'dane', title: `${fmtInt(M)} testów bez efektu`,
    what: (s) => {
      const g = glowIds(s.p0, ALPHA);
      return `W każdym z ${fmtInt(M)} sektorów robimy [[test permutacyjny]] różnicy średnich: najpierw ${fmtInt(QUICK_RESAMPLES)} tasowań, a gdy p wychodzi ≤ ${a} — od nowa ${fmtInt(RESAMPLES)}. Build w tym świecie nic nie zmienia. Im mniejsza [[wartość p]], tym wyższy słupek. ${g.length === 0 ? 'W tym losowaniu żaden słupek nie przebija szarej płaszczyzny p = ' + a + '.' : `W tym losowaniu przez szarą płaszczyznę p = ${a} ${verbFor(g.length, 'przebija', 'przebijają', 'przebija')} i ${verbFor(g.length, 'świeci', 'świecą', 'świeci')} ${sectors(g.length)}: ${fmtList(g)}.`}`;
    },
    why: `Tyle alarmów daje sam przypadek: przy [[poziom istotności|poziomie istotności]] ${a} każdy test bez efektu świeci z szansą ${fmtPct(ALPHA)}, więc ${fmtInt(M)} testów daje średnio ${alarmsWord(EXPECTED)}. Raport z pytania mógł więc opisać czysty szum.`,
    formulas: () => [expectedFormula()],
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 1.6, lead: 'Słupki rosną we wszystkich sektorach naraz.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env)
        : boardScene({ ps: next.p0, grow: ease(t), glow: [], rawPlane: ALPHA, caption: CAPTIONS[1] })),
    },
  },
  {
    id: 'choc-jeden', title: 'Choć jeden alarm', predict: predictAny,
    what: (s) => `Przepuszczamy przez planszę ${fmtInt(WORLDS)} nowych światów bez efektu i liczymy te, w których świeci choć jeden sektor. Skrót: gdy build nic nie zmienia, p jest równie prawdopodobne w całym zakresie od 0 do 1 ([[rozkład wartości p]]), więc losujemy je wprost, bez tasowania. W tym losowaniu alarm był w ${fmtCountCase(worldsWithAlarm(s), 'świecie', 'światach')} na ${fmtInt(WORLDS)}.`,
    why: `Każdy sektor osobno myli się rzadko, ale okazji do pomyłki jest ${fmtInt(M)}. Szansa, że [[co najmniej raz]] coś zaświeci, liczy się jak w lekcji 2.6: jeden minus szansa, że wszystkie zostaną spokojne. Przy ${fmtInt(M)} testach fałszywy alarm jest prawie pewny.`,
    formulas: (s) => [atLeastFormula(), {
      result: T('odsetek światów z alarmem w tym losowaniu', worldsWithAlarm(s) / WORLDS, fmtPct(worldsWithAlarm(s) / WORLDS)),
      expr: [T('światy z alarmem', worldsWithAlarm(s), fmtInt(worldsWithAlarm(s)), 'alarm'), '/', T('wszystkie światy', WORLDS, fmtInt(WORLDS))],
    }],
    apply: (s, env) => ({ ...s, phase: 2, worldAlarms: nullWorlds(env).map((ps) => alarms(ps, ALPHA)) }),
    animate: {
      duration: 5, lead: 'Sto nowych światów bez efektu, jeden po drugim. Licznik zbiera światy z alarmem.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 0.92) return view(next, env);
        const worlds = nullWorlds(env), j = Math.min(WORLDS - 1, Math.floor((t / 0.92) * WORLDS));
        const seen = next.worldAlarms!.slice(0, j + 1).filter((k) => k > 0).length;
        return boardScene({ ps: worlds[j], glow: worlds[j].map((p) => p <= ALPHA), rawPlane: ALPHA, counter: `światy z alarmem: ${fmtInt(seen)} / ${fmtInt(j + 1)}`, caption: CAPTIONS[2] });
      },
    },
  },
  {
    id: 'rodzina', title: 'Rodzinny odsetek błędów',
    what: `Zjawisko ma nazwę: [[problem wielokrotnych porównań]] (multiple comparisons problem) — im więcej testów naraz, tym więcej fałszywych alarmów w sumie. Szansę co najmniej jednego fałszywego alarmu w całej rodzinie testów nazywamy [[rodzinny odsetek błędów|rodzinnym odsetkiem błędów]] (family-wise error rate). Tabela pokazuje [[rozkład dwumianowy]] liczby alarmów przy ${fmtInt(M)} testach bez efektu: zero alarmów ma tylko ${fmtPct(BINOM[0], 1)} szans, a trzy — ${fmtPct(BINOM[3], 1)}.`,
    why: `Bez poprawki rodzinny odsetek błędów wynosi ${fmtPct(AT_LEAST, 1)}, choć każdy test osobno trzyma ${fmtPct(ALPHA)}. Poprawki z dalszych kroków pilnują właśnie tej liczby albo jej bliskiego kuzyna.`,
    formulas: () => {
      const none = 1 - AT_LEAST, noneShown = Number(fmtFixed(none, 3).replace(',', '.'));
      return [
        { result: T('szansa zera alarmów', none, fmtFixed(none, 3)), expr: [T('szansa spokoju w jednym sektorze', 1 - ALPHA, fmtNum(1 - ALPHA)), '^', T('liczba testów', M, fmtInt(M), 'sektor')] },
        { result: T('rodzinny odsetek błędów', 1 - noneShown, fmtFixed(1 - noneShown, 3)), expr: ['1', '−', T('szansa zera alarmów', noneShown, fmtFixed(none, 3))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'bonferroni', title: 'Bonferroni',
    what: (s) => {
      const n = alarms(s.p0, BONF);
      return `Podnosimy fioletową płaszczyznę do progu: próg = poziom istotności / liczba testów. To [[poprawka Bonferroniego]] (Bonferroni correction). ${n === 0 ? 'Żaden słupek jej nie przebija.' : `W tym losowaniu ${verbFor(n, 'przebija', 'przebijają', 'przebija')} ją ${sectors(n)}.`}`;
    },
    why: `Każdy z ${fmtInt(M)} testów ma teraz szansę fałszywego alarmu ${fmtPv(BONF)}, więc szansa choć jednego w całej rodzinie nie przekroczy ${fmtNum(M)} × ${fmtPv(BONF)} = ${a}; dokładnie: 1 − (1 − ${fmtPv(BONF)})^${fmtInt(M)} = ${fmtFixed(atLeastOne(M, BONF), 3)}. Najprostsza ochrona — i bardzo surowa: małe, prawdziwe pogorszenie też jej nie przebije.`,
    formulas: () => [bonfFormula(), {
      result: T('górna granica szansy choć jednego fałszywego', M * BONF, a),
      expr: [T('liczba testów', M, fmtInt(M), 'sektor'), '×', T('próg Bonferroniego', BONF, fmtPv(BONF), 'bonferroni')],
    }],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 2, lead: `Fioletowa płaszczyzna rusza w górę od progu ${fmtNum(ALPHA)}.`,
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const p = 10 ** lerp(Math.log10(ALPHA), Math.log10(BONF), ease(t));
        return boardScene({ ps: next.p0, glow: next.p0.map((q) => q <= p), rawPlane: ALPHA, bonfPlane: p, bonfLabel: `p = ${fmtPv(p)}`, caption: CAPTIONS[4] });
      },
    },
  },
  {
    id: 'holm', title: 'Holm krok po kroku',
    what: (s) => `Ustawiamy p od najmniejszego (tabela). Najmniejsze porównujemy z ${a} / ${fmtInt(M)}, drugie z ${a} / ${fmtInt(M - 1)}, k-te z ${a} / (${fmtInt(M)} − k + 1). Zatrzymujemy się na pierwszym, które nie przechodzi — ono i wszystkie dalsze zostają bez alarmu. To [[procedura Holma]] (Holm procedure). ${holmResultText(s.p0, 'Tu')}`,
    why: (s) => `Ta sama ochrona co Bonferroni, ale nigdy mniej odkryć: po każdym odkryciu zostaje mniej testów do pilnowania, więc próg dla następnego miejsca łagodnieje. ${adjust(s.p0, 'holm').discoveries === 0 ? 'W świecie bez efektu nic nie przechodzi — i tak powinno być.' : `W tym losowaniu coś przeszło mimo braku efektu: to zdarza się w nie więcej niż ${fmtPct(ALPHA)} światów bez efektu.`} W kroku ${stepNo('efekt')} sprawdzimy, co poprawka robi z prawdziwym pogorszeniem.`,
    formulas: (s) => [holmStopFormula(s.p0)],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'efekt', title: 'Świat z efektem', controls: ['prawda'],
    what: (s) => {
      const raw = tally(s.p1!.map((p) => p <= ALPHA), EFFECT_TRUTH), holm = tally(adjust(s.p1!, 'holm').rejected, EFFECT_TRUTH);
      return `Nowy świat: build naprawdę spowalnia ${sectors(EFFECT_COUNT)} Tunelu o ${fmtNum(EFFECT_MS)} ms (pomarańczowe; przełącznik „pokaż prawdę”). W tym losowaniu bez poprawki przez szarą płaszczyznę przebijają: ${orangeBlue(raw)}. Po poprawce Holma świecą: ${orangeBlue(holm)}.`;
    },
    why: `Surowy próg chroni przed szumem, ale gubi prawdziwe pogorszenia. [[moc testu|Moc]] pojedynczego testu (rachunek z dzwonu) spada z ${fmtPct(POWER_RAW)} przy progu ${a} do ${fmtPct(POWER_BONF)} przy progu ${fmtPv(BONF)}. Następny krok zadaje inne pytanie i gubi mniej.`,
    formulas: (s) => {
      const holm = tally(adjust(s.p1!, 'holm').rejected, EFFECT_TRUTH);
      return [
        { result: T('błąd standardowy różnicy', SE, `${fmtFixed(SE, 2)} ms`), expr: [T('odchylenie sesji', SD_MS, `${fmtFixed(SD_MS, 2)} ms`), '×', '√(', '2', '/', T('sesje w grupie', PER_GROUP, fmtInt(PER_GROUP)), ')'] },
        { result: T('prawdziwe odkrycia po Holmie', holm.trueD, fmtInt(holm.trueD), 'efekt'), expr: [T('sektory z efektem', EFFECT_COUNT, fmtInt(EFFECT_COUNT), 'efekt'), '−', T('przeoczone', EFFECT_COUNT - holm.trueD, fmtInt(EFFECT_COUNT - holm.trueD))] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 6, p1: worldP(env, true) }),
  },
  {
    id: 'bh', title: 'Benjamini–Hochberg', controls: ['prawda'],
    what: (s) => {
      const K = bhMaxK(s.p1!), bh = tally(adjust(s.p1!, 'bh').rejected, EFFECT_TRUTH);
      return `Inne pytanie: nie „czy choć jeden alarm jest fałszywy”, tylko „jaka część ogłoszonych odkryć jest fałszywa”. Tę część nazywamy [[odsetek fałszywych odkryć|odsetkiem fałszywych odkryć]] (false discovery rate). Przepis to [[procedura Benjaminiego–Hochberga]] (Benjamini–Hochberg procedure): posortuj p; k-te porównaj z k / ${fmtInt(M)} × ${a}; znajdź **największe** k, które przechodzi; ogłoś odkrycia od 1 do k. ${K === 0 ? 'Tu nie przechodzi żadne miejsce.' : `Tu największe takie k to ${fmtInt(K)}; świecą: ${orangeBlue(bh)}.`}`;
    },
    why: 'Przy przeglądzie wielu kandydatów, których znaleziska ktoś i tak sprawdzi osobno, BH znajduje więcej niż Holm. W zamian nie obiecuje, że żaden alarm nie jest fałszywy. Pilnuje tylko, żeby średni odsetek pomyłek wśród znalezisk nie przekroczył poziomu istotności.',
    formulas: (s) => {
      const k = Math.max(1, bhMaxK(s.p1!)), th = (k / M) * ALPHA;
      return [{ result: T(`próg BH dla miejsca ${fmtInt(k)}`, th, fmtPv(th), 'prog'), expr: [T('miejsce k', k, fmtInt(k)), '/', T('liczba testów', M, fmtInt(M)), '×', T('poziom istotności', ALPHA, a)] }];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'wybor', title: 'Którą wybrać', controls: ['prawda'],
    what: 'Tabela decyzji. Każdy fałszywy alarm kosztuje (blokada wydania, ogłoszenie „build psuje Tunel”) → Holm; Bonferroni, gdy liczy się prostota rachunku. Przegląd wielu miejsc, a znaleziska i tak sprawdzamy osobno → Benjamini–Hochberg. Jedno pytanie zapisane przed badaniem → bez poprawki.',
    why: 'Poprawka wynika z kosztu pomyłki, nie z gustu. Wybierz ją przed spojrzeniem na wyniki: wybór po fakcie to jeszcze jedno porównanie.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const n = alarms(s.p0, ALPHA), h = adjust(s.p0, 'holm').discoveries;
      return `Wracamy do świata bez efektu. ${n === 0 ? 'Żaden sektor nie świecił' : `${sectors(n)} ${verbFor(n, 'świecił', 'świeciły', 'świeciło')}`} przy progu ${a}, a sam przypadek daje przy ${fmtInt(M)} testach średnio ${alarmsWord(EXPECTED)} i alarm z szansą ${fmtPct(AT_LEAST)}. ${h === 0 ? (n === 0 ? 'Po poprawce Holma tym bardziej nic nie świeci.' : `Po poprawce Holma nie zostaje żaden — raport „build pogorszył ${fmtList(glowIds(s.p0, ALPHA))}” nie ma podstaw.`) : `Po poprawce Holma ${verbFor(h, 'zostaje', 'zostają', 'zostaje')} ${sectors(h)} — tylko ${h === 1 ? 'on wchodzi' : 'one wchodzą'} do raportu.`}`;
    },
    why: 'Uczciwy raport podaje liczbę testów, użytą poprawkę i listę sektorów po poprawce. Brak alarmów po poprawce nie dowodzi, że build nic nie zmienił: przy niskiej mocy małe pogorszenie łatwo przeoczyć.',
    formulas: () => [expectedFormula(), atLeastFormula()],
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

const lesson: Lesson<State> = {
  id: '7.8', title: 'Trzy sektory świecą — sygnał czy szum sześćdziesięciu testów?', part: 7, level: 'rdzeń', requires: ['7.2'],
  defaultSeed: DEFAULT_SEED_78,
  question: (s) => {
    const g = glowIds(s.p0, ALPHA);
    const found = g.length === 0
      ? `W tym losowaniu żaden sektor nie świeci z p < ${a}.`
      : `W tym losowaniu ${sectors(g.length)} „${verbFor(g.length, 'świeci', 'świecą', 'świeci')}” z p < ${a}: ${fmtList(g)}. Raport: „build pogorszył wydajność w ${g.length === 1 ? 'sektorze' : 'sektorach'} ${fmtList(g)}”.`;
    return `Po wdrożeniu buildu 1.5 zespół porównał czas klatki przed i po osobno w każdym z ${fmtInt(M)} sektorów Stacji (${fmtCount(ZONES.length, 'strefa', 'strefy', 'stref')} × ${fmtInt(PER_ZONE)} sektorów, po ${fmtInt(PER_GROUP)} sesji przed i ${fmtInt(PER_GROUP)} po w sektorze). ${found} Ile świecących sektorów dałby sam przypadek, gdyby build nic nie zmieniał? Jak poprawić progi, żeby raport był wiarygodny?`;
  },
  params: [{ id: 'prawda', label: 'pokaż prawdę', kind: 'toggle', default: true, help: 'Kolor słupka: pomarańczowy — build naprawdę spowolnił sektor, niebieski — bez zmiany.' }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
