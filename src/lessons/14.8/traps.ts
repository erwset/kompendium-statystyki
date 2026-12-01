import { makeEnv } from '../../engine/env';
import { fmtCount, fmtInt } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  ARPDAU, DEFAULT_SEED_X, HORIZON, PER_DAY, STEP_CFG, TODAY, YEAR, type World,
  defaultRun, ltvInterval, ltvOf, matureAverage, naiveAverage, truthLtv, worldFor,
} from './model';
import { LEG_DATA, LEG_EXP, LEG_POWER, LEG_TRUTH, barsScene, range2, sceneOf, zl } from './scene';

const FULL_WINDOW = 30;

// ───────────────────────────── pułapka 1: średnia do dziś ─────────────────────────────

interface WaitState { world: World; extra: number; truth: boolean }

const waitNumbers = (s: WaitState) => {
  const today = TODAY + s.extra;
  return { today, naive: naiveAverage(s.world, today, ARPDAU), mature: matureAverage(s.world, today, ARPDAU, FULL_WINDOW), truth30: truthLtv(STEP_CFG, FULL_WINDOW, ARPDAU) };
};

const waitDemo: Demo<WaitState> = {
  params: [
    { id: 'dodatkowe', label: 'Dodatkowe dni obserwacji', help: 'Ci sami gracze, tylko patrzymy na nich dłużej.', kind: 'slider', default: 0, min: 0, max: 60, step: 1, format: (v) => fmtInt(v) },
    { id: 'prawda', label: 'Pokaż prawdę', kind: 'toggle', default: false },
  ],
  init: (env) => ({ world: worldFor(env), extra: Math.round(Number(env.params.dodatkowe ?? 0)), truth: Boolean(env.params.prawda) }),
  view: (s) => {
    const n = waitNumbers(s);
    return barsScene({
      yMax: 1.2,
      bars: [
        { key: 'wszyscy', label: 'wszyscy do dziś', value: n.naive.mean, text: zl(n.naive.mean), color: 'blue' },
        { key: 'dojrzali', label: `tylko z ${fmtCount(FULL_WINDOW, 'pełnym dniem', 'pełnymi dniami', 'pełnymi dniami')}`, value: Number.isFinite(n.mature.mean) ? n.mature.mean : 0, text: zl(n.mature.mean), color: 'blue' },
      ],
      ref: s.truth ? { value: n.truth30, text: `prawda ${zl(n.truth30)}` } : null,
      lines: [`najstarsza kohorta: ${fmtCount(n.today - 1, 'dzień', 'dni', 'dni')}`],
      caption: 'Lewy słupek liczy każdemu wszystkie dni do dziś, więc rośnie z samego upływu czasu. Prawy liczy każdemu te same pierwsze dni.',
    });
  },
  readouts: (s): Readout[] => {
    const n = waitNumbers(s);
    return [
      { label: 'wszyscy do dziś', text: `${zl(n.naive.mean)} (${fmtCount(n.naive.players, 'gracz', 'graczy', 'graczy')})`, value: n.naive.mean, strong: true },
      { label: `tylko gracze widoczni co najmniej ${fmtCount(FULL_WINDOW, 'dzień', 'dni', 'dni')}`, text: `${zl(n.mature.mean)} (${fmtCount(n.mature.players, 'gracz', 'graczy', 'graczy')})`, value: n.mature.mean },
      ...(s.truth ? [{ label: `prawda: LTV ${fmtCount(FULL_WINDOW, 'dzień', 'dni', 'dni')}`, text: zl(n.truth30), value: n.truth30, tag: 'prawda' }] : []),
    ];
  },
  intro: `Zacznij od ustawienia 0: widać ${fmtInt(STEP_CFG.perDay * STEP_CFG.cohorts)} graczy z ostatnich ${TODAY} dni. Przesuwaj suwak „Dodatkowe dni obserwacji” w prawo. Lewy słupek rośnie, choć gracze się nie zmieniają. Włącz „Pokaż prawdę”, żeby zobaczyć, ile naprawdę wart jest gracz po ${fmtCount(FULL_WINDOW, 'dniu', 'dniach', 'dniach')}.`,
};

// ───────────────────────────── pułapka 2: przedział i kształt ─────────────────────────────

interface ShapeState { run: ReturnType<typeof defaultRun>; horizon: number; truth: boolean }

const shapeNumbers = (s: ShapeState) => {
  const b = s.run.now, h = s.horizon, p = b.power!, e = b.exp!;
  const [pl, pu] = ltvInterval(b.boot.power, 'power', h, ARPDAU), [el, eu] = ltvInterval(b.boot.exp, 'exponential', h, ARPDAU);
  return { p: ltvOf(p, h, ARPDAU), e: ltvOf(e, h, ARPDAU), pl, pu, el, eu, truth: truthLtv(STEP_CFG, h, ARPDAU) };
};

const shapeScene = (s: ShapeState): SceneSpec => {
  const b = s.run.now, n = shapeNumbers(s), h = s.horizon;
  return sceneOf({
    w: null, today: TODAY, xMax: YEAR, compact: true, counts: b.counts,
    curves: [{ key: 'potegowa', fit: b.power!, color: 'orange', solidTo: TODAY - 1, to: YEAR - 1 }, { key: 'wykladnicza', fit: b.exp!, color: 'neutral', solidTo: TODAY - 1, to: YEAR - 1 }],
    bands: [{ key: 'pas', params: b.boot.power, model: 'power', color: 'orangeSoft', opacity: 0.8, to: YEAR - 1 }, { key: 'pas2', params: b.boot.exp, model: 'exponential', color: 'neutral', opacity: 0.3, to: YEAR - 1 }],
    truth: s.truth ? { cfg: STEP_CFG, to: YEAR - 1 } : null,
    vline: { day: Math.min(h, YEAR - 1), text: `dzień ${h}` },
    legend: [LEG_DATA, LEG_POWER, LEG_EXP, ...(s.truth ? [LEG_TRUTH] : [])],
    lines: [`LTV ${fmtCount(h, 'dzień', 'dni', 'dni')}`, `potęgowa ${zl(n.p)}`, `wykładnicza ${zl(n.e)}`],
    caption: 'Każda krzywa ma własny pas. Pasy mierzą tylko szum danych, a nie wybór kształtu.',
  });
};

const shapeDemo: Demo<ShapeState> = {
  params: [
    { id: 'horyzont', label: 'Horyzont [dni]', kind: 'slider', default: HORIZON, min: 30, max: YEAR, step: 5, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
    { id: 'prawda', label: 'Pokaż prawdę', kind: 'toggle', default: false },
  ],
  init: (env) => ({ run: defaultRun(env), horizon: Math.round(Number(env.params.horyzont ?? HORIZON)), truth: Boolean(env.params.prawda) }),
  view: shapeScene,
  readouts: (s): Readout[] => {
    const n = shapeNumbers(s), apart = n.eu < n.pl || n.pu < n.el;
    return [
      { label: 'potęgowa: LTV i przedział', text: `${zl(n.p)} ${range2(n.pl, n.pu)}`, value: n.p, strong: true },
      { label: 'wykładnicza: LTV i przedział', text: `${zl(n.e)} ${range2(n.el, n.eu)}`, value: n.e, strong: true },
      { label: 'przedziały obu krzywych', text: apart ? 'nie mają punktu wspólnego' : 'zachodzą na siebie' },
      ...(s.truth ? [{ label: `prawda: LTV ${fmtCount(s.horizon, 'dzień', 'dni', 'dni')}`, text: zl(n.truth), value: n.truth, tag: 'prawda' }] : []),
    ];
  },
  intro: `Zacznij od horyzontu ${fmtCount(HORIZON, 'dnia', 'dni', 'dni')} i przesuń go do ${fmtCount(30, 'dni', 'dni', 'dni')}: przy krótkim horyzoncie obie krzywe jeszcze się zgadzają. Potem przesuń do ${YEAR}: pasy i LTV rozchodzą się. Włącz „Pokaż prawdę”, żeby zobaczyć, gdzie leży prawdziwa krzywa.`,
};

// ───────────────────────────── teksty ─────────────────────────────

const REF = defaultRun(makeEnv(DEFAULT_SEED_X, {}));
const REF_INT = ltvInterval(REF.now.boot.power, 'power', HORIZON, ARPDAU);
const REF_EXP = ltvOf(REF.now.exp!, HORIZON, ARPDAU);
const REF_NAIVE = naiveAverage(worldFor(makeEnv(DEFAULT_SEED_X, {})), TODAY, ARPDAU).mean;

export const traps: Trap[] = [
  {
    id: '14.8-t-do-dzis', title: 'Średni przychód do dziś jako wartość gracza',
    claim: `„Średni przychód naszych graczy do dziś to ${zl(REF_NAIVE)}. Tyle wart jest gracz.”`,
    body: `Ta średnia dzieli przychód z dni, które już minęły, przez wszystkich graczy, także tych, którzy zaczęli wczoraj. Młody gracz ma od startu najwyżej kilka dni, więc wnosi mało, ale nie dlatego, że jest mało wart: jego dni jeszcze nie nastąpiły. To [[cenzurowanie]]: o młodych kohortach wiemy tylko „co najmniej tyle”. Wartość gracza liczy się dla ustalonego horyzontu, na graczach, których widać cały horyzont ([[dojrzałość kohorty]]), albo z krzywej retencji, która uczciwie wykorzystuje także młodych.

Średnia do dziś nie opisuje więc gracza, tylko długość obserwacji. Za miesiąc wzrośnie bez żadnej zmiany w graczach i nie da się jej z niczym rzetelnie porównać. Liczby z cytatu pochodzą z ziarna domyślnego.`,
    watch: `Przesuwaj „Dodatkowe dni obserwacji”: lewy słupek rośnie i w końcu przekracza wartość gracza po ${fmtCount(FULL_WINDOW, 'dniu', 'dniach', 'dniach')}, choć gracze są ci sami. Prawy słupek każdemu bierze te same pierwsze ${fmtCount(FULL_WINDOW, 'dni', 'dni', 'dni')}, więc nie rośnie z upływem czasu. Na początku opiera się na garstce graczy (jedna kohorta, ${fmtCount(PER_DAY, 'gracz', 'graczy', 'graczy')}), dlatego jest mniej pewny.`,
    demo: waitDemo,
    fix: { lessonId: '12.10', text: 'cenzurowanie i dojrzałość kohorty' },
  },
  {
    id: '14.8-t-przedzial', title: 'Przedział bootstrapowy jako cała niepewność',
    claim: `„Przedział bootstrapowy LTV ${fmtCount(HORIZON, 'dzień', 'dni', 'dni')} to ${range2(REF_INT[0], REF_INT[1])} zł. Na pewno mieścimy się w tych widełkach.”`,
    body: `Bootstrap losuje graczy z własnych danych i za każdym razem dopasowuje tę samą krzywą. Pokazuje więc, jak bardzo wynik zmieniłby się przez szum danych. Nie sprawdza, czy kształt krzywej jest dobry. Druga krzywa, wykładnicza, dopasowana do tych samych dni 1–${TODAY - 1}, też przechodzi blisko kropek i daje w tym losowaniu ${zl(REF_EXP)}, czyli poza przedziałem pierwszej.

Rzetelna niepewność składa się z dwóch części: szumu danych (bootstrap) i wyboru kształtu (kilka sensownych modeli obok siebie). Im dalej poza dane, tym bardziej rozchodzą się kształty. Liczby z cytatu pochodzą z ziarna domyślnego.`,
    watch: `Zacznij od ${fmtCount(30, 'dni', 'dni', 'dni')}: pasy jeszcze się pokrywają. Przesuwaj horyzont w prawo i patrz na odczyt „przedziały obu krzywych”: od pewnego horyzontu nie mają punktu wspólnego. Przy ${fmtCount(YEAR, 'dniu', 'dniach', 'dniach')} włącz „Pokaż prawdę”: pas krzywej wykładniczej leży daleko pod prawdziwą krzywą, a bootstrap o tym nie ostrzegał.`,
    demo: shapeDemo,
    fix: { lessonId: '6.14', text: 'przedział predykcji i niepewność prognozy' },
  },
];
