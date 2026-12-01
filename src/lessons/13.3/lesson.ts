/** Lekcja 13.3 — Raportowanie. */
import { ease, phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { ActorSpec, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AXIS_DRAFT, CI_HI, LOOK_45, CI_LO, CI_ONE, DAY_16, DAYS, DEFAULT_SEED_X, DIFF, HALF, LOAD_DIFF, LOAD_HI, LOAD_LO, LOAD_MARGIN, N_GROUP, OVERLAP_EFFECT,
  PLACEBO, PLACEBO_HI, PLACEBO_LO, RATE_BEFORE, RATE_HOLD, RATE_TEST, REL, SD_HOLD, SE_DIFF, SE_ONE, SRM_A, SRM_B, SRM_CHI, SRM_P, TAIL_CUT, THRESHOLD,
  type Daily, type Whisker, Z_CI, barHeight, drawDaily, holdPlayers, jitter, lookShrink, overlapOf, shrinkVerdict, summarize, testPlayers, trueShrink,
} from './model';
import {
  LEFT, type PanelRow, type Rect, WHISKER_NAME, barsChart, dailyChart, effectChart, fade, fmtEff, fmtHalf, fmtQ, fmtRate, fmtSe, fmtShare, fmtWhisker,
  panelActors, reportActors, row, scene, stripChart, whiskChart,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Surowe losowania: rozsunięcie punktów graczy i szum dzienny. */
export interface State { phase: number; jit: readonly number[]; daily: Daily }
export const PREDICT_AXIS = '13.3-p-os';

const SUM_HOLD = summarize(holdPlayers()), SUM_TEST = summarize(testPlayers());
export const groupsOf = (): Parameters<typeof stripChart>[1] => [
  { key: 'g16', values: holdPlayers(), color: 'blue', name: 'build 1.6', sum: SUM_HOLD },
  { key: 'g17', values: testPlayers(), color: 'orange', name: 'build 1.7', sum: SUM_TEST },
];
const OV = overlapOf(OVERLAP_EFFECT);
const WEEKS_ALL = DAYS / 7;

const axisStart = (env: Env): number => { const v = Number(env.params.axisStart); return Number.isFinite(v) ? v : 0; };
const whiskerOf = (env: Env): Whisker => (env.params.whisker === 'sd' || env.params.whisker === 'se' ? env.params.whisker : 'ci');
const windowStart = (env: Env): number => (env.params.window === 'pelne' ? 0 : DAY_16);

// ── teksty z liczb ──
const R = fmtRate;
const lookPct = (start: number): string => fmtPct(lookShrink(RATE_TEST, RATE_HOLD, start), 1);
const TRUE_PCT = fmtPct(trueShrink(RATE_TEST, RATE_HOLD), 1);
const REPORT: readonly string[] = [
  `build 1.7 zmniejsza przycięcia — wydajemy`,
  `${fmtSigned(DIFF, 1)} na godzinę (95%: ${fmtSigned(CI_LO, 1)} … ${fmtSigned(CI_HI, 1)}), ok. ${fmtPct(REL, 0)}`,
  'losowy podział 50/50, dwa tygodnie, plan z góry',
  `słaby sprzęt, Arena, dwa tygodnie; ładowanie +${fmtNum(LOAD_DIFF)} s`,
  'sprawdziany, zapytania, plan z lekcji 13.2',
];

// ── prawa część: „co widzi czytelnik” ──
function panelRows(phase: number, env: Env): PanelRow[] {
  switch (phase) {
    case 0: return [row('wygląda na', 'label'), row('„prawie do zera”', 'value', 'orange', true), row('naprawdę', 'label'), row(`${R(RATE_HOLD)} → ${R(RATE_TEST)} na godzinę`, 'value', 'orange', true), row(`szkic 1: słupki, oś od ${fmtNum(AXIS_DRAFT, 1)}`)];
    case 1: return [row('decydent czyta', 'label'), row('części 1 i 2', 'value'), row('resztę czyta ten, kto sprawdza'), row('dwa zdania mają wystarczyć')];
    case 2: return [row('z części 2 wiadomo', 'label'), row(`ile: ${fmtEff(DIFF)} na godzinę`), row(`jak pewnie: od ${fmtEff(CI_LO)} do ${fmtEff(CI_HI)}`), row(`jak bardzo: ok. ${fmtPct(-REL, 0)} mniej`)];
    case 3: return [row('czytelnik sam oceni', 'label'), row('czy wynik dotyczy jego graczy'), row('czy dwa tygodnie wystarczą'), row(`koszt: ładowanie +${fmtNum(LOAD_DIFF)} s`)];
    case 4: return [row('przedział względem zera', 'label'), row(CI_HI < 0 ? 'cały poniżej zera' : 'obejmuje zero', 'value'), row(`dolna granica a próg −${fmtNum(THRESHOLD, 1)}`, 'label'),
      row(CI_LO < -THRESHOLD ? 'sięga poniżej progu' : 'nie sięga progu', 'value'), row('wygląda na to, co jest')];
    case 5: {
      const s = axisStart(env), differ = lookPct(s) !== TRUE_PCT;
      return [row('wygląda na', 'label'), row(`build 1.7 krótszy o ${lookPct(s)}`, 'value', differ ? 'orange' : undefined, differ), row('naprawdę', 'label'), row(`mniej o ${TRUE_PCT}`, 'value', differ ? 'orange' : undefined, differ),
        row('wysokości na rysunku', 'label'), row(`build 1.6: ${R(barHeight(RATE_HOLD, s))}`), row(`build 1.7: ${R(barHeight(RATE_TEST, s))}`)];
    }
    case 6: {
      const k = whiskerOf(env), boxed = OV.overlaps && OV.significant;
      return [row('wąsy na wykresie', 'label'), row(`${WHISKER_NAME[k]}: ±${fmtWhisker(k, k === 'sd' ? SD_HOLD : k === 'se' ? SE_ONE : CI_ONE)}`),
        row('wygląda na', 'label'), row(OV.overlaps ? 'przedziały zachodzą: remis?' : 'przedziały rozłączne', 'value', boxed ? 'orange' : undefined, boxed),
        row('naprawdę', 'label'), row(`różnica ${fmtEff(OV.effect)}, p = ${fmtP(OV.p)}`, 'value', boxed ? 'orange' : undefined, boxed), row(`przedział różnicy: ${fmtEff(OV.diffLo)} … ${fmtEff(OV.diffHi)}`)];
    }
    case 7: return [row('wygląda na (średnie)', 'label'), row(`${R(RATE_HOLD)} → ${R(RATE_TEST)} na godzinę`, 'value', 'orange', true), row('naprawdę (gracze)', 'label'),
      row(`mediana ${fmtQ(SUM_HOLD.median)} → ${fmtQ(SUM_TEST.median)}`, 'value', 'orange', true), row(`powyżej ${fmtNum(TAIL_CUT)}/h: ${fmtShare(SUM_HOLD.tail)} → ${fmtShare(SUM_TEST.tail)}`), row('typowy gracz ma mniej niż średnia')];
    case 8: {
      const cut = windowStart(env) > 0;
      return [row('wygląda na', 'label'), row(cut ? `sukces: ${R(RATE_HOLD)} → ${R(RATE_TEST)}` : `${R(RATE_BEFORE)} → ${R(RATE_HOLD)} → ${R(RATE_TEST)}`, 'value', cut ? 'orange' : undefined, cut),
        row('naprawdę: przed buildem 1.6', 'label'), row(`${R(RATE_BEFORE)} na godzinę`, 'value', cut ? 'orange' : undefined, cut),
        row('build 1.7 ma nadal', 'label'), row(`${krotnie(RATE_TEST / RATE_BEFORE, 2)} tyle co wtedy`)];
    }
    default: return [];
  }
}

const CAPTIONS: Record<number, string> = {
  0: `Szkic 1: słupki średnich z osią od ${fmtNum(AXIS_DRAFT, 1)} i podpisem autora.`,
  1: 'Pięć części raportu w kolejności, w jakiej czyta je decydent.',
  2: 'Część 2: liczba z jednostką i przedziałem.',
  3: 'Części 3 i 4: założenia i ograniczenia.',
  4: 'Wykres efektu: kropka, przedział, kreska zera i przerywany próg ważności.',
  5: 'Słupki średnich; szary zygzak oznacza uciętą część osi.',
  6: `Średnie z wąsami: grupa z buildem 1.6 i grupa o ${fmtFixed(-OVERLAP_EFFECT, 2)} niżej. Pomarańczowy pas (przy wąsach „przedział 95%”): część wspólna przedziałów.`,
  7: 'Każda kropka to gracz (rozsunięcie w poziomie przypadkowe). Pudełka: kwartyle i mediana; przerywana kreska: średnia.',
  8: 'Dzienne przycięcia na godzinę na słabym sprzęcie: niebieska linia — build 1.5, build 1.6 i grupa wstrzymana; pomarańczowa — build 1.7.',
  9: 'Raport na jedną stronę: trzy wykresy, a pod nimi skąd pochodzi każde zdanie.',
};

const MINI: Record<'e' | 's' | 'd', Rect> = { e: { x0: -9.2, x1: -4.6, y0: -1.9, y1: 7 }, s: { x0: -2.6, x1: 2.6, y0: -1.9, y1: 7 }, d: { x0: 4.6, x1: 10.6, y0: -1.9, y1: 7 } };

function chartActors(phase: number, s: State, env: Env, start: number = axisStart(env)): ActorSpec[] {
  if (phase === 0) return barsChart(LEFT, { start: AXIS_DRAFT, title: '„przycięcia spadły prawie do zera”' });
  if (phase <= 3) return reportActors(REPORT.map((t, i) => (phase >= 2 && i <= (phase === 2 ? 1 : 3) ? t : null)), phase === 1 ? [1, 2] : phase === 2 ? [2] : [3, 4]);
  if (phase === 4) return effectChart(LEFT, { est: DIFF, lo: CI_LO, hi: CI_HI });
  if (phase === 5) return barsChart(LEFT, { start });
  if (phase === 6) return whiskChart6(env);
  if (phase === 7) return stripChart(LEFT, groupsOf(), s.jit);
  if (phase === 8) return dailyChart(LEFT, s.daily, windowStart(env));
  return [...effectChart(MINI.e, { est: DIFF, lo: CI_LO, hi: CI_HI, mini: true }), ...stripChart(MINI.s, groupsOf(), s.jit, true), ...dailyChart(MINI.d, s.daily, 0, true)];
}
const whiskChart6 = (env: Env): ActorSpec[] => whiskChart(LEFT, { effect: OVERLAP_EFFECT, n: N_GROUP, kind: whiskerOf(env), names: ['build 1.6', `pokaz: ${fmtEff(OVERLAP_EFFECT)}`] });

function build(s: State, env: Env, start?: number): SceneSpec {
  const actors = chartActors(s.phase, s, env, start);
  if (s.phase < 9) return scene([...actors, ...panelActors(panelRows(s.phase, env))], CAPTIONS[s.phase]);
  return { ...scene(actors, CAPTIONS[9]), overlays: [{ kind: 'table', id: 'raport', placement: 'bottom', title: 'raport na jedną stronę', columns: ['zdanie', 'skąd'], rows: [
    { header: 'odpowiedź', cells: [{ text: `Build 1.7 zmniejsza przycięcia o ${fmtNum(-DIFF, 1)}/h; spełnia regułę wydania (próg ${fmtNum(THRESHOLD, 1)} w przedziale)`, strong: true }, { text: 'reguła decyzji z planu 13.2' }] },
    { header: 'liczba', cells: [{ text: `95%: ${fmtFixed(-CI_HI, 1)}–${fmtFixed(-CI_LO, 1)} mniej na godzinę; ok. ${fmtPct(-REL, 0)}` }, { text: `${fmtInt(N_GROUP)} + ${fmtInt(N_GROUP)} graczy, przedział różnicy` }] },
    { header: 'metoda', cells: [{ text: 'losowy podział 50/50, dwa tygodnie, plan z góry' }, { text: `proporcja ${fmtInt(SRM_A)} / ${fmtInt(SRM_B)}, p = ${fmtFixed(SRM_P, 2)}` }] },
    { header: 'ograniczenia', cells: [{ text: `słaby sprzęt w Arenie; ładowanie +${fmtNum(LOAD_DIFF)} s; 1/3 szkody z buildu 1.6` }, { text: 'zabezpieczenie, linia dzienna' }] },
    { header: 'dodatek', cells: [{ text: 'sprawdziany, zapytania SQL, plan' }, { text: `placebo ${fmtEff(PLACEBO)} (${fmtEff(PLACEBO_LO)} … ${fmtEff(PLACEBO_HI)})` }] },
  ] }] };
}

const setup = (env: Env): State => ({ phase: 0, jit: jitter(env), daily: drawDaily(env) });
const view = (s: State, env: Env): SceneSpec => build(s, env);
const go = (phase: number) => (s: State): State => ({ ...s, phase });

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const windowFormulas = (): LiveFormula[] => {
  const harm = RATE_HOLD - RATE_BEFORE, fixed = RATE_HOLD - RATE_TEST;
  return [
    { result: term('szkoda z buildu 1.6', harm, R(harm)), expr: [term('poziom z buildem 1.6', RATE_HOLD, R(RATE_HOLD)), '−', term('poziom przed buildem 1.6', RATE_BEFORE, R(RATE_BEFORE))] },
    { result: term('naprawiona część szkody', fixed / harm, fmtFixed(fixed / harm, 3)), expr: ['(', term('poziom z buildem 1.6', RATE_HOLD, R(RATE_HOLD)), '−', term('poziom z buildem 1.7', RATE_TEST, R(RATE_TEST)), ')', '/', term('szkoda', harm, R(harm))],
      note: `Czyli ${fmtPct(fixed / harm, 1)}: mniej więcej jedna trzecia szkody.` },
    { result: term('ile razy więcej niż przed buildem 1.6', RATE_TEST / RATE_BEFORE, fmtFixed(RATE_TEST / RATE_BEFORE, 2)), expr: [term('poziom z buildem 1.7', RATE_TEST, R(RATE_TEST)), '/', term('poziom przed buildem 1.6', RATE_BEFORE, R(RATE_BEFORE))] },
  ];
};
const effectFormulas = (): LiveFormula[] => [
  { result: term('efekt', DIFF, fmtEff(DIFF), 'efekt'), expr: [term('średnia buildu 1.7', RATE_TEST, R(RATE_TEST)), '−', term('średnia buildu 1.6', RATE_HOLD, R(RATE_HOLD))] },
  { result: term('błąd różnicy', SE_DIFF, fmtSe(SE_DIFF)), expr: [term('rozrzut między graczami', SD_HOLD, R(SD_HOLD)), '× √(2 /', term('gracze w grupie', N_GROUP, fmtInt(N_GROUP)), ')'] },
  { result: term('połowa przedziału', HALF, fmtHalf(HALF)), expr: [term('mnożnik 95%', Z_CI, fmtFixed(Z_CI, 2)), '×', term('błąd różnicy', SE_DIFF, fmtSe(SE_DIFF))] },
  { result: term('dolna granica', CI_LO, fmtEff(CI_LO), 'efekt'), expr: [term('efekt', DIFF, fmtEff(DIFF)), '−', term('połowa przedziału', HALF, fmtHalf(HALF))] },
  { result: term('górna granica', CI_HI, fmtEff(CI_HI), 'efekt'), expr: [term('efekt', DIFF, fmtEff(DIFF)), '+', term('połowa przedziału', HALF, fmtHalf(HALF))] },
  { result: term('zmiana względna', REL, fmtPct(REL, 1)), expr: [term('efekt', DIFF, fmtEff(DIFF)), '/', term('średnia buildu 1.6', RATE_HOLD, R(RATE_HOLD))] },
];
const lookFormula = (start: number): LiveFormula => ({
  result: term(`wygląda na (oś od ${fmtNum(start, 1)})`, lookShrink(RATE_TEST, RATE_HOLD, start), lookPct(start)),
  expr: ['1 − (', term('średnia buildu 1.7', RATE_TEST, R(RATE_TEST)), '−', term('początek osi', start, fmtNum(start, 1)), ') / (', term('średnia buildu 1.6', RATE_HOLD, R(RATE_HOLD)), '−', term('początek osi', start, fmtNum(start, 1)), ')'],
  note: 'Wysokość słupka na rysunku = wartość − początek osi.',
});
const trueFormula: LiveFormula = {
  result: term('naprawdę mniej o', trueShrink(RATE_TEST, RATE_HOLD), TRUE_PCT),
  expr: ['(', term('średnia buildu 1.6', RATE_HOLD, R(RATE_HOLD)), '−', term('średnia buildu 1.7', RATE_TEST, R(RATE_TEST)), ') /', term('średnia buildu 1.6', RATE_HOLD, R(RATE_HOLD))],
};
const whiskerFormulas = (): LiveFormula[] => [
  { result: term('błąd standardowy średniej', SE_ONE, fmtSe(SE_ONE)), expr: [term('rozrzut', SD_HOLD, R(SD_HOLD)), '/ √', term('gracze', N_GROUP, fmtInt(N_GROUP))] },
  { result: term('połowa przedziału 95% średniej', CI_ONE, fmtHalf(CI_ONE)), expr: [term('mnożnik 95%', Z_CI, fmtFixed(Z_CI, 2)), '×', term('błąd standardowy', SE_ONE, fmtSe(SE_ONE))] },
  { result: term('ile razy najdłuższy wąs', SD_HOLD / SE_ONE, fmtNum(SD_HOLD / SE_ONE, 0)), expr: [term('odchylenie', SD_HOLD, R(SD_HOLD)), '/', term('błąd standardowy', SE_ONE, fmtSe(SE_ONE))] },
  { result: term('przedział różnicy: dolna', OV.diffLo, fmtEff(OV.diffLo)), expr: [term('różnica w pokazie', OV.effect, fmtEff(OV.effect)), '−', term('połowa przedziału różnicy', HALF, fmtHalf(HALF))] },
  { result: term('przedział różnicy: górna', OV.diffHi, fmtEff(OV.diffHi)), expr: [term('różnica w pokazie', OV.effect, fmtEff(OV.effect)), '+', term('połowa przedziału różnicy', HALF, fmtHalf(HALF))] },
];

// ── predykcja przed obciętą osią ──
const predictAxis: PredictTask = {
  kind: 'predykcja', id: PREDICT_AXIS, title: 'jak wygląda obcięta oś',
  prompt: `Słupki pokazują średnie ${R(RATE_HOLD)} (build 1.6) i ${R(RATE_TEST)} (build 1.7), a oś zaczyna się od ${fmtNum(AXIS_DRAFT, 1)}. **O ile procent krótszy wygląda słupek buildu 1.7?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtNum(v)}%` },
  hints: [
    'Czytelnik patrzy na rysunek, nie na liczby nad słupkami.',
    `Na rysunku widać tylko część słupka nad początkiem osi: ${R(RATE_HOLD)} − ${fmtNum(AXIS_DRAFT, 1)} i ${R(RATE_TEST)} − ${fmtNum(AXIS_DRAFT, 1)}.`,
    `1 − (${R(RATE_TEST)} − ${fmtNum(AXIS_DRAFT, 1)}) / (${R(RATE_HOLD)} − ${fmtNum(AXIS_DRAFT, 1)}) = 1 − ${fmtNum(barHeight(RATE_TEST, AXIS_DRAFT), 1)} / ${fmtNum(barHeight(RATE_HOLD, AXIS_DRAFT), 1)} = ${fmtFixed(LOOK_45, 3)}, czyli ${lookPct(AXIS_DRAFT)}`,
  ],
  explanation: 'Oś zaczęta wyżej niż zero zostawia z każdego słupka tylko część nad początkiem osi, więc stosunek długości na rysunku nie jest stosunkiem wartości.',
  reveal: (answer) => {
    const verdict = shrinkVerdict(Number(answer));
    return { truthText: lookPct(AXIS_DRAFT), verdict,
      comment: verdict === 'trafione' ? `Tak. Prawdziwy spadek to tylko ${TRUE_PCT}, ale rysunek mówi co innego — i to rysunek czytelnik zapamiętuje.`
        : Math.abs(Number(answer) - trueShrink(RATE_TEST, RATE_HOLD) * 100) < 5 ? `To prawdziwy spadek, policzony z liczb. Pytanie było o rysunek: słupek buildu 1.7 ma na nim ${fmtNum(barHeight(RATE_TEST, AXIS_DRAFT), 1)} jednostki wysokości wobec ${fmtNum(barHeight(RATE_HOLD, AXIS_DRAFT), 1)}.`
          : 'Licz z wysokości widocznych na rysunku: wartość minus początek osi.' };
  },
  samples: { correct: 87, wrong: 22 },
};

const steps: Array<Step<State>> = [
  { id: 'odpowiedz', title: 'Raport zaczyna się od odpowiedzi',
    what: 'Czytelnik: producent. Decyzja: wydać build 1.7 wszystkim graczom na słabym sprzęcie albo nie. Raport ma pięć części w tej kolejności: (1) odpowiedź na pytanie decyzyjne, (2) liczba z przedziałem, (3) metoda i założenia, (4) ograniczenia, (5) dodatek ze sprawdzianami i zapytaniami. Na scenie szkic raportu z pustymi częściami.',
    why: 'Decydent przeczyta dwa pierwsze zdania. Muszą wystarczyć do decyzji i nie mogą mówić więcej, niż mówią dane. Części 3–5 są dla tego, kto chce wynik sprawdzić.',
    apply: go(1) },
  { id: 'liczba', title: 'Liczba z przedziałem',
    what: `Efekt = średnia grupy z buildem 1.7 − średnia grupy z buildem 1.6 = ${R(RATE_TEST)} − ${R(RATE_HOLD)} = ${fmtEff(DIFF)} przycięcia na godzinę gry. Błąd różnicy = rozrzut × √(2 / gracze w grupie) = ${R(SD_HOLD)} × √(2 / ${fmtInt(N_GROUP)}) = ${fmtSe(SE_DIFF)} (dla prostego rachunku bierzemy tu rozrzut ${fmtNum(SD_HOLD)} z planu dla obu grup; w prawdziwym raporcie błąd liczymy z rozrzutów zmierzonych w teście — przedział Welcha z planu 13.2; w grupie z buildem 1.7 rozrzut jest mniejszy, więc taki przedział byłby nieco węższy). Połowa przedziału = ${fmtFixed(Z_CI, 2)} × ${fmtSe(SE_DIFF)} = ${fmtHalf(HALF)}. [[przedział ufności|Przedział ufności]] 95% dla różnicy: dolna granica = ${fmtEff(DIFF)} − ${fmtHalf(HALF)} = ${fmtEff(CI_LO)}, górna = ${fmtEff(DIFF)} + ${fmtHalf(HALF)} = ${fmtEff(CI_HI)}. Względnie: ${fmtEff(DIFF)} / ${R(RATE_HOLD)} = ${fmtPct(REL, 1)}.

Pełny wniosek (lekcja 11.17): losowy przydział i plan zapisany z góry pozwalają napisać „wykazano” — dla słabego sprzętu w Arenie, w tych dwóch tygodniach. [[reguła decyzji|Reguła decyzji]] z lekcji 13.2: górna granica poniżej 0 i dolna poniżej −${fmtNum(THRESHOLD, 1)}, więc wydajemy.`,
    why: `Jednostka, przedział i stopień pewności to minimum, bez którego „${fmtNum(DIFF, 1)}” nic nie znaczy. W raporcie wystarczy jedno miejsce po przecinku (${fmtNum(DIFF, 1)}; od ${fmtFixed(CI_LO, 1)} do ${fmtFixed(CI_HI, 1)}), bo przedział ma szerokość ok. ${fmtFixed(2 * HALF, 1)} — dalsze cyfry to szum.`,
    formulas: () => effectFormulas(),
    apply: go(2) },
  { id: 'zalozenia', title: 'Założenia i ograniczenia',
    what: `Część 3, założenia: przydział skrótem identyfikatora był losowy względem przycięć — proporcja ${fmtInt(SRM_A)} / ${fmtInt(SRM_B)} (chi-kwadrat ${fmtFixed(SRM_CHI, 3)}, p = ${fmtFixed(SRM_P, 2)}) i tydzień A/A bez różnic; gracze nie wpływają na siebie nawzajem. Część 4, ograniczenia: tylko słaby sprzęt i Arena; tylko dwa tygodnie, więc skutki długoterminowe są nieznane; przycięcia to [[metryka zastępcza]] odczuwanej płynności (lekcja 13.1); [[metryka zabezpieczająca]]: ładowanie dłuższe o ${fmtNum(LOAD_DIFF)} s (95%: +${fmtNum(LOAD_LO)} … +${fmtNum(LOAD_HI)} s), w granicy ${fmtNum(LOAD_MARGIN)} s. Sprawdzian placebo (przycięcia na mocnym sprzęcie): ${fmtEff(PLACEBO)} (${fmtEff(PLACEBO_LO)} … ${fmtEff(PLACEBO_HI)}).`,
    why: 'Czytelnik sam oceni, czy wynik przenosi się na jego sytuację: inny sprzęt, inna strefa, dłuższy czas. Ograniczenie zapisane w raporcie nie wróci potem jako zarzut.',
    apply: go(3) },
  { id: 'efekt', title: 'Wykres efektu, nie dwóch słupków',
    what: `Rysujemy jedną kropkę: efekt ${fmtEff(DIFF)}, z odcinkiem przedziału od ${fmtEff(CI_LO)} do ${fmtEff(CI_HI)}. Kreska zero to brak zmiany, przerywana kreska −${fmtNum(THRESHOLD, 1)} to [[próg ważności]]. Cały odcinek leży poniżej zera, a jego dolny koniec sięga poniżej progu.`,
    why: 'Decyzja zależy od położenia przedziału względem zera i progu — ten wykres pokazuje dokładnie to. Dwa słupki średnich nie pokazują ani różnicy, ani jej niepewności: czytelnik musiałby odejmować w pamięci.',
    apply: go(4) },
  { id: 'os', title: 'Obcięta oś', predict: predictAxis, controls: ['axisStart'],
    what: (_s, env) => {
      const st = axisStart(env);
      return `${Math.abs(st - AXIS_DRAFT) > 1e-9 ? `Oś słupków schodzi z ${fmtNum(AXIS_DRAFT, 1)} do ${fmtNum(st, 1)}.` : `Oś słupków zaczyna się od ${fmtNum(AXIS_DRAFT, 1)}; suwak „początek osi słupków” przesuwa ją w stronę zera.`} [[obcięta oś|Obcięta oś]] (truncated axis) zaczyna się wyżej niż zero, więc ucina dolną część każdego słupka. Przy osi od ${fmtNum(AXIS_DRAFT, 1)}: wygląda na = 1 − (${R(RATE_TEST)} − ${fmtNum(AXIS_DRAFT, 1)}) / (${R(RATE_HOLD)} − ${fmtNum(AXIS_DRAFT, 1)}) = 1 − ${fmtNum(barHeight(RATE_TEST, AXIS_DRAFT), 1)} / ${fmtNum(barHeight(RATE_HOLD, AXIS_DRAFT), 1)} = ${fmtFixed(LOOK_45, 3)}, czyli ${lookPct(AXIS_DRAFT)}. Naprawdę: (${R(RATE_HOLD)} − ${R(RATE_TEST)}) / ${R(RATE_HOLD)}, czyli ${TRUE_PCT}.${Math.abs(st - AXIS_DRAFT) > 1e-9 ? ` Teraz oś od ${fmtNum(st, 1)} (suwak „początek osi słupków”): słupek buildu 1.7 wygląda na krótszy o ${lookPct(st)}.` : ''}`;
    },
    why: 'Długość słupka koduje wartość tylko wtedy, gdy słupek zaczyna się od zera. Czytelnik zapamiętuje rysunek, nie liczby nad słupkami. Linia i punkty mogą mieć oś obciętą (liczy się położenie, nie długość); słupki nie.',
    formulas: (_s, env) => [lookFormula(AXIS_DRAFT), trueFormula, ...(Math.abs(axisStart(env) - AXIS_DRAFT) > 1e-9 ? [lookFormula(axisStart(env))] : [])],
    apply: go(5),
    animate: { duration: 2, lead: 'Oś słupków schodzi w stronę zera.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const a = phaseOf(t, 0, 0.25), st = AXIS_DRAFT + (axisStart(env) - AXIS_DRAFT) * ease(phaseOf(t, 0.25, 1));
        return scene([...fade(chartActors(prev.phase, prev, env), 1 - a), ...fade(barsChart(LEFT, { start: st }), Math.max(a, 0.001)), ...panelActors(panelRows(5, { ...env, params: { ...env.params, axisStart: st } }))], CAPTIONS[5]);
      } } },
  { id: 'wasy', title: 'Słupki błędu: co pokazują?', controls: ['whisker'],
    what: (_s, env) => `[[słupek błędu|Słupek błędu]] (error bar) to odcinek wokół średniej. Dla grupy z buildem 1.6 może znaczyć trzy różne rzeczy: [[odchylenie standardowe]] graczy ±${R(SD_HOLD)}; [[błąd standardowy]] średniej ±${fmtSe(SE_ONE)} (rozrzut / √liczba graczy); przedział 95% średniej ±${fmtHalf(CI_ONE)} (${fmtFixed(Z_CI, 2)} × ${fmtSe(SE_ONE)} = ${fmtHalf(CI_ONE)}). Najdłuższy wąs jest ${R(SD_HOLD)} / ${fmtSe(SE_ONE)} = ${fmtNum(SD_HOLD / SE_ONE, 0)} razy dłuższy od najkrótszego. Teraz wąsy pokazują: ${WHISKER_NAME[whiskerOf(env)]} (przełącznik „co pokazują wąsy”).

Pokaz: druga grupa o ${fmtFixed(-OVERLAP_EFFECT, 2)} niżej. Przedział grupy z buildem 1.6 zaczyna się od ${fmtFixed(RATE_HOLD, 2)} − ${fmtHalf(CI_ONE)} = ${fmtFixed(OV.a[0], 2)}, przedział drugiej grupy kończy się na ${fmtFixed(RATE_HOLD + OVERLAP_EFFECT, 2)} + ${fmtHalf(CI_ONE)} = ${fmtFixed(OV.b[1], 2)} — zachodzą na siebie. Przedział różnicy: od ${fmtEff(OV.effect)} − ${fmtHalf(HALF)} = ${fmtEff(OV.diffLo)} do ${fmtEff(OV.effect)} + ${fmtHalf(HALF)} = ${fmtEff(OV.diffHi)}, bez zera ([[wartość p]] = ${fmtP(OV.p)}).`,
    why: `Bez podpisu czytelnik nie wie, czy patrzy na rozrzut graczy, czy na niepewność średniej. O różnicy rozstrzyga przedział różnicy, nie zachodzenie dwóch przedziałów (rachunek w lekcji 7.6): przy równych grupach przedziały zachodzą, gdy różnica jest mniejsza niż 2 × ${fmtHalf(CI_ONE)} = ${fmtHalf(2 * CI_ONE)}, a różnica jest istotna już od ${fmtFixed(Z_CI, 2)} × ${fmtSe(SE_DIFF)} = ${fmtHalf(HALF)}.`,
    formulas: () => whiskerFormulas(),
    apply: go(6) },
  { id: 'gracze', title: 'Średnia nie pokazuje graczy',
    what: `Każda kropka to jeden z ${fmtInt(N_GROUP)} graczy grupy; rozsunięcie w poziomie jest przypadkowe (zależy od ziarna) i nic nie znaczy. Pudełka to [[wykres pudełkowy]]: [[mediana]] spada z ${fmtQ(SUM_HOLD.median)} do ${fmtQ(SUM_TEST.median)} przycięcia na godzinę (${fmtQ(SUM_TEST.median)} − ${fmtQ(SUM_HOLD.median)} = ${fmtFixed(SUM_TEST.median - SUM_HOLD.median, 2)}), kwartyle z ${fmtQ(SUM_HOLD.q1)}–${fmtQ(SUM_HOLD.q3)} do ${fmtQ(SUM_TEST.q1)}–${fmtQ(SUM_TEST.q3)}. Graczy powyżej ${fmtNum(TAIL_CUT)} na godzinę: ${fmtShare(SUM_HOLD.tail)} → ${fmtShare(SUM_TEST.tail)}. Przerywana kreska przy pudełku to średnia: ${R(RATE_HOLD)} → ${R(RATE_TEST)}.`,
    why: 'Rozkład jest [[rozkład prawoskośny|prawoskośny]]: nieliczni gracze z dużą liczbą przycięć ciągną średnią w górę, więc typowy gracz ma mniej niż średnia. Decydenta może obchodzić właśnie ogon — gracze, dla których gra jest prawie niegrywalna (lekcje 1.3 i 1.6).',
    apply: go(7) },
  { id: 'okno', title: 'Okno czasu dobrane pod tezę', controls: ['window'],
    what: (_s, env) => `${windowStart(env) > 0 ? `Wykres zaczyna się w dniu wydania buildu 1.6 i pokazuje tylko spadek z ${R(RATE_HOLD)} do ${R(RATE_TEST)} — wygląda na pełny sukces. Przełącz „okno osi czasu” na ${fmtCount(WEEKS_ALL, 'tydzień', 'tygodnie', 'tygodni')}.` : `Pełne ${fmtCount(WEEKS_ALL, 'tydzień', 'tygodnie', 'tygodni')}: przed buildem 1.6 było ok. ${R(RATE_BEFORE)} przycięcia na godzinę.`} Build 1.6 dołożył ${R(RATE_HOLD)} − ${R(RATE_BEFORE)} = ${R(RATE_HOLD - RATE_BEFORE)}, a build 1.7 zabiera ${R(RATE_HOLD)} − ${R(RATE_TEST)} = ${R(RATE_HOLD - RATE_TEST)}, czyli ${R(RATE_HOLD - RATE_TEST)} / ${R(RATE_HOLD - RATE_BEFORE)} = ${fmtFixed((RATE_HOLD - RATE_TEST) / (RATE_HOLD - RATE_BEFORE), 3)} — mniej więcej jedną trzecią szkody. Grupa z buildem 1.7 ma nadal ${R(RATE_TEST)} / ${R(RATE_BEFORE)} = ${fmtFixed(RATE_TEST / RATE_BEFORE, 2)} raza tyle przycięć co przed buildem 1.6. Drugi sposób sterowania wrażeniem to [[podwójna oś]] (dual axis) — pułapka 2.`,
    formulas: () => windowFormulas(),
    why: 'Początek osi czasu decyduje, co wygląda na „normę”. Uczciwy wykres pokazuje okres sprzed problemu i daty wszystkich wdrożeń ([[okno porównania]], lekcja 10.8).',
    apply: go(8) },
  { id: 'raport', title: 'Odpowiedź: raport na jedną stronę',
    what: `„Build 1.7 zmniejsza przycięcia na słabym sprzęcie w Arenie o ${fmtNum(-DIFF, 1)} na godzinę gry (95%: ${fmtFixed(-CI_HI, 1)}–${fmtFixed(-CI_LO, 1)}; ok. ${fmtPct(-REL, 0)}) — losowy podział graczy 50/50, dwa tygodnie, plan zapisany z góry. Spełnia regułę wydania z planu: poprawa jest pewna, a próg ${fmtFixed(THRESHOLD, 1)} leży w przedziale, więc poprawa może być nieco mniejsza niż próg albo wyraźnie większa. Koszt: ładowanie dłuższe o ${fmtNum(LOAD_DIFF)} s (w granicy ${fmtNum(LOAD_MARGIN)} s). Ograniczenia: tylko słaby sprzęt; to jedna trzecia szkody z buildu 1.6 — poziom sprzed buildu 1.6 (${R(RATE_BEFORE)}) nieosiągnięty.” Pod spodem trzy wykresy: efekt z przedziałem i progiem, gracze z pudełkami, pełna linia dzienna.`,
    why: 'Każde zdanie da się sprawdzić w dodatku: tabela pod wykresami pokazuje, skąd pochodzi. Wykresy mówią to samo co liczby i nic ponadto.',
    apply: go(9) },
];

const lesson: Lesson<State> = {
  id: '13.3', title: 'Test poprawki z buildu 1.7 skończony — jak to pokazać, żeby nikt nie wyczytał więcej, niż jest?',
  part: 13, level: 'rdzeń', requires: ['13.2', '11.17'], defaultSeed: DEFAULT_SEED_X,
  question: `Test z lekcji 13.2 się skończył: gracze na słabym sprzęcie z buildem 1.7 mają ${R(RATE_TEST)} przycięcia na godzinę gry, grupa wstrzymana (build 1.6) — ${R(RATE_HOLD)}. Pierwszy szkic raportu ma wykres słupkowy z osią od ${fmtNum(AXIS_DRAFT, 1)} i podpisem „przycięcia spadły prawie do zera”, drugi — słupki z wąsami bez podpisu, trzeci — linię dzienną zaczętą w dniu wydania buildu 1.6. Producent ma na tej podstawie zdecydować o wydaniu buildu 1.7 wszystkim. **Co musi być w raporcie i jak narysować wynik, żeby wykres mówił to samo co liczby?**`,
  params: [
    { id: 'axisStart', label: 'początek osi słupków', help: 'Od jakiej wartości zaczyna się oś pionowa wykresu słupkowego.', kind: 'slider', default: 0, min: 0, max: 5.5, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'whisker', label: 'co pokazują wąsy', kind: 'choice', default: 'ci', options: [{ value: 'sd', label: 'odchylenie standardowe' }, { value: 'se', label: 'błąd standardowy' }, { value: 'ci', label: 'przedział 95%' }] },
    { id: 'window', label: 'okno osi czasu', kind: 'choice', default: 'od16', options: [{ value: 'od16', label: 'od wydania buildu 1.6' }, { value: 'pelne', label: `pełne ${fmtCount(WEEKS_ALL, 'tydzień', 'tygodnie', 'tygodni')}` }] },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
