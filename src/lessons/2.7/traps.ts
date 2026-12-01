/**
 * Lekcja 2.7 — pułapki („kiedy to kłamie"), każda z własnym pokazem (sceny płaskie, kamera ortograficzna):
 *   1. ignorowanie częstości bazowej — ten sam detektor, a wiarygodność alarmu zależy od częstości problemu,
 *   2. odwrócenie warunku           — „alarm pod warunkiem problemu" ≠ „problem pod warunkiem alarmu",
 *   3. wartość p to nie szansa, że zmiana nic nie dała (zapowiedź lekcji 7.2).
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, logScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, Demo, LabelItem, LineSeries, LiveFormula, Readout, Trap, Vec3 } from '../../engine/types';
import { FPR, RATE, SENS, SESSIONS, STREAM_MAIN, STREAM_TRAP_BASE, STREAM_TRAP_P, drawWorld, hitShare, posterior, tally, theory, type Counts } from './model';
import { BAR, FLAT, barLabels, krotnie, sesji, splitBar } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

// ───────────────────────────── 1. ignorowanie częstości bazowej ─────────────────────────────

/** Pokaz liczy na większym świecie, żeby zaokrąglanie do całych sesji prawie nie zmieniało wyniku. */
export const BASE_SESSIONS = 100_000;
const BASE_RATES = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];
/** Zakres osi częstości problemu (skala logarytmiczna). */
const BASE_DOMAIN: [number, number] = [BASE_RATES[0], BASE_RATES[BASE_RATES.length - 1]];

export interface BaseState {
  rate: number;
  problem: Uint8Array;
  alarm: Uint8Array;
}

/**
 * Obszar wykresu. Tytuł osi pionowej (ok. 240 px) stoi wyśrodkowany nad osią — przy x0 = −8,2 wychodził
 * w przeglądarce ok. 30 px za lewą krawędź sceny pułapki (ok. 667 px), stąd x0 = −7.
 */
const CH = { x0: -7, x1: 8.4, y0: -1.2, y1: 5.4 };
/** Kropka bliżej lewej osi niż tyle: podpis z prawej strony kropki, żeby nie wchodził na podpisy osi pionowej. */
const DOT_NEAR_AXIS = 1.6;
const chX = logScale(BASE_DOMAIN, [CH.x0, CH.x1]);
const chY = linearScale([0, 1], [CH.y0, CH.y1]);
const BASE_BAR_Y = -4.9;
/** Częstość problemu tak, jak pokazuje ją suwak („0,1%", „1%"). */
const ratePct = (v: number): string => fmtPct(v, v < 0.01 ? 1 : 0);
/** Szansa problemu pod warunkiem alarmu: małe wyniki z jednym miejscem („1,9%"), duże bez („95%") — wszędzie w pokazie tak samo. */
const postPct = (p: number): string => fmtPct(p, p < 0.1 ? 1 : 0);

function baseCurve(): Vec3[] {
  const out: Vec3[] = [];
  const k = 120;
  for (let j = 0; j <= k; j++) {
    const r = Math.exp(Math.log(BASE_DOMAIN[0]) + ((Math.log(BASE_DOMAIN[1]) - Math.log(BASE_DOMAIN[0])) * j) / k);
    out.push([chX(r), chY(theory(r).posterior), 0]);
  }
  return out;
}

const BASE_CURVE = baseCurve();

const baseDemo: Demo<BaseState> = {
  params: [{ id: 'rate', label: 'Częstość problemu', kind: 'slider', default: RATE, values: BASE_RATES, scale: 'log', format: ratePct }],
  intro: `Detektor jest cały czas ten sam: czułość ${fmtPct(SENS)}, fałszywe alarmy ${fmtPct(FPR)}. Zmieniasz tylko częstość problemu. Krzywa to rachunek dla każdej częstości, kropka — wynik policzony na ${fmtInt(BASE_SESSIONS)} sesjach z generatora.`,
  init(env) {
    const rate = num(env.params.rate, RATE);
    const w = drawWorld(env, { n: BASE_SESSIONS, rate, sens: SENS, fpr: FPR }, STREAM_TRAP_BASE);
    return { rate, problem: w.problem, alarm: w.alarms[0] };
  },
  view(s) {
    const c = tally(s.problem, s.alarm);
    const p = posterior(c);
    const dot: Vec3 = [chX(s.rate), chY(p), 0.2];
    const ySens = chY(SENS);
    const series: LineSeries[] = [
      { key: 'krzywa', points: BASE_CURVE, color: 'orange', width: 2.5, tags: ['krzywa'] },
      {
        key: 'czulosc',
        points: [
          [CH.x0, ySens, 0.05],
          [CH.x1, ySens, 0.05],
        ],
        color: 'ink',
        width: 1.5,
        dashed: true,
        tags: ['czulosc'],
      },
    ];
    const labels: LabelItem[] = [
      // pod linią i z lewej: tam krzywa leży nisko, a nad osią stoi jej tytuł
      { key: 'czulosc', pos: [CH.x0 + 0.2, ySens - 0.4, 0.1], text: `czułość ${fmtPct(SENS)} — to nie jest odpowiedź`, style: 'muted', anchor: 'left', tags: ['czulosc'] },
      // przy lewej osi krzywa jest prawie płaska — podpis nad kropką i w prawo; dalej nad kropką, wyśrodkowany
      dot[0] - CH.x0 < DOT_NEAR_AXIS
        ? { key: 'kropka', pos: [dot[0] + 0.15, dot[1] + 0.5, 0.2], text: postPct(p), style: 'value', color: 'accent', anchor: 'left', tags: ['wynik'] }
        : { key: 'kropka', pos: [dot[0], dot[1] + 0.35, 0.2], text: postPct(p), style: 'value', color: 'accent', anchor: 'bottom', tags: ['wynik'] },
      ...barLabels('alarmy', BASE_BAR_Y, `wszystkie alarmy: ${fmtInt(c.alarms)}`, `prawdziwe: ${fmtInt(c.tp)} (${postPct(p)})`, ['alarm']),
    ];
    const actors: ActorSpec[] = [
      { kind: 'plane', id: 'tlo', center: [(CH.x0 + CH.x1) / 2, (CH.y0 + CH.y1) / 2, -0.1], size: [CH.x1 - CH.x0, CH.y1 - CH.y0], normal: 'z', color: 'floor', opacity: 0.55 },
      {
        kind: 'axis',
        id: 'os-x',
        from: [CH.x0, CH.y0, 0],
        to: [CH.x1, CH.y0, 0],
        ticks: axisTicks(BASE_DOMAIN, 4, ratePct, 'log'),
        title: 'częstość problemu (skala logarytmiczna)',
      },
      {
        kind: 'axis',
        id: 'os-y',
        from: [CH.x0, CH.y0, 0],
        to: [CH.x0, CH.y1, 0],
        ticks: axisTicks([0, 1], 5, (v) => fmtPct(v)),
        title: 'szansa problemu pod warunkiem alarmu',
        tickDir: [-1, 0, 0],
        grid: { dir: [1, 0, 0], length: CH.x1 - CH.x0 },
      },
      { kind: 'lines', id: 'linie', series },
      { kind: 'blocks', id: 'kropka', shape: 'sphere', items: [{ key: 'kropka', pos: dot, size: 0.38, color: 'accent', tags: ['wynik'], info: `częstość problemu ${ratePct(s.rate)}: prawdziwych jest ${fmtInt(c.tp)} z ${fmtInt(c.alarms)} alarmów` }] },
      {
        kind: 'blocks',
        id: 'pasek',
        shape: 'box',
        items: splitBar('alarmy', BASE_BAR_Y, c.tp, c.fp, 'orange', 'blue', ['alarm-prawdziwy'], ['alarm-falszywy'], `${fmtInt(c.tp)} prawdziwych alarmów`, `${fmtInt(c.fp)} fałszywych alarmów`),
      },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return {
      camera: FLAT,
      actors,
      caption: 'Krzywa: szansa problemu pod warunkiem alarmu dla każdej częstości problemu. Pasek na dole: alarmy przy ustawionej częstości — pomarańczowe prawdziwe, niebieskie fałszywe.',
    };
  },
  readouts(s): Readout[] {
    const c = tally(s.problem, s.alarm);
    const p = posterior(c);
    return [
      { label: 'szansa problemu pod warunkiem alarmu', text: postPct(p), value: p, tag: 'wynik', strong: true },
      { label: 'czułość (nie zmienia się)', text: fmtPct(SENS), value: SENS, tag: 'czulosc' },
      { label: 'prawdziwe / fałszywe alarmy', text: `${fmtInt(c.tp)} / ${fmtInt(c.fp)}`, tag: 'alarm' },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = tally(s.problem, s.alarm);
    const p = posterior(c);
    return [
      {
        result: { label: 'szansa problemu pod warunkiem alarmu', value: p, text: postPct(p), tag: 'wynik' },
        expr: [
          { label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
          '/',
          { label: 'wszystkie alarmy', value: c.alarms, text: fmtInt(c.alarms), tag: 'alarm' },
        ],
        note: `Rachunek bez losowania (wzór Bayesa) dla częstości ${ratePct(s.rate)}: ${postPct(theory(s.rate).posterior)}.`,
      },
    ];
  },
};

// ───────────────────────────── 2. odwrócenie warunku ─────────────────────────────

const FLIP_RATES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5];

export interface FlipState {
  rate: number;
  problem: Uint8Array;
  alarm: Uint8Array;
}

const FLIP_Y = { a: 3.2, b: -1.8 };

const flipDemo: Demo<FlipState> = {
  params: [{ id: 'rate', label: 'Częstość problemu', kind: 'slider', default: RATE, values: FLIP_RATES, format: (v) => fmtPct(v) }],
  intro: `${sesji(SESSIONS)} z lekcji. Górny pasek zawęża świat do sesji z problemem, dolny — do sesji z alarmem. Pomarańczowa część obu pasków to te same sesje: problem i alarm naraz.`,
  init(env) {
    const rate = num(env.params.rate, RATE);
    const w = drawWorld(env, { n: SESSIONS, rate, sens: SENS, fpr: FPR }, STREAM_MAIN);
    return { rate, problem: w.problem, alarm: w.alarms[0] };
  },
  view(s) {
    const c = tally(s.problem, s.alarm);
    const labels: LabelItem[] = [
      ...barLabels('a', FLIP_Y.a, `wśród ${fmtInt(c.sick)} sesji z problemem`, `alarm: ${fmtInt(c.tp)} z ${fmtInt(c.sick)} = ${fmtPct(hitShare(c))}`, ['problem']),
      ...barLabels('b', FLIP_Y.b, `wśród ${fmtInt(c.alarms)} sesji z alarmem`, `problem: ${fmtInt(c.tp)} z ${fmtInt(c.alarms)} = ${fmtPct(posterior(c))}`, ['alarm']),
      {
        key: 'wspolne',
        pos: [BAR.x0 - 0.1, (FLIP_Y.a + FLIP_Y.b) / 2 + 0.1, 0],
        text:
          c.sick === c.alarms
            ? `ten sam licznik: ${fmtInt(c.tp)} sesji z problemem i alarmem — i ten sam mianownik`
            : `ten sam licznik: ${fmtInt(c.tp)} sesji z problemem i alarmem — inny mianownik`,
        style: 'muted',
        anchor: 'left',
        tags: ['alarm-prawdziwy'],
      },
    ];
    const items: BlockItem[] = [
      ...splitBar('a', FLIP_Y.a, c.tp, c.fn, 'orange', 'neutral', ['alarm-prawdziwy'], ['przeoczony'], `${fmtInt(c.tp)} sesji z problemem i alarmem`, `${fmtInt(c.fn)} sesji z problemem bez alarmu`),
      ...splitBar('b', FLIP_Y.b, c.tp, c.fp, 'orange', 'blue', ['alarm-prawdziwy'], ['alarm-falszywy'], `${fmtInt(c.tp)} sesji z problemem i alarmem`, `${fmtInt(c.fp)} fałszywych alarmów`),
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'paski', shape: 'box', items },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Częstość problemu ${fmtPct(s.rate)}. Paski mają tę samą długość, bo pokazują udziały. Górny dzieli przez sesje z problemem, dolny — przez sesje z alarmem.`,
    };
  },
  readouts(s): Readout[] {
    const c = tally(s.problem, s.alarm);
    return [
      { label: 'szansa alarmu pod warunkiem problemu', text: fmtPct(hitShare(c)), value: hitShare(c), tag: 'problem' },
      { label: 'szansa problemu pod warunkiem alarmu', text: fmtPct(posterior(c)), value: posterior(c), tag: 'alarm', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = tally(s.problem, s.alarm);
    return [
      {
        result: { label: 'szansa alarmu pod warunkiem problemu', value: hitShare(c), text: fmtPct(hitShare(c)), tag: 'problem' },
        expr: [
          { label: 'sesje z problemem i alarmem', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
          '/',
          { label: 'sesje z problemem', value: c.sick, text: fmtInt(c.sick), tag: 'problem' },
        ],
      },
      {
        result: { label: 'szansa problemu pod warunkiem alarmu', value: posterior(c), text: fmtPct(posterior(c)), tag: 'alarm' },
        expr: [
          { label: 'sesje z problemem i alarmem', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
          '/',
          { label: 'sesje z alarmem', value: c.alarms, text: fmtInt(c.alarms), tag: 'alarm' },
        ],
        note:
          c.sick === c.alarms
            ? 'Licznik ten sam i wyjątkowo mianownik też: sesji z problemem jest tyle samo co sesji z alarmem, więc obie szanse są równe. Przesuń suwak niżej, a się rozjadą.'
            : 'Licznik ten sam, mianownik inny. Zmień częstość problemu: pierwsza liczba stoi w miejscu, druga się przesuwa.',
      },
    ];
  },
};

// ───────────────────────────── 3. wartość p ─────────────────────────────

/** Model pokazu (stałe lekcji, nie prawda o Stacji): zmiany w buildach sprawdzane testem przed/po. */
export const P_MODEL = {
  /** Liczba przetestowanych zmian. */
  changes: 1000,
  /** Jaka część zmian naprawdę działa (wartość domyślna suwaka). */
  share: 0.1,
  /** Szansa, że test wykryje zmianę, która działa (w lekcji 7.3: moc). */
  power: 0.8,
  /** Próg istotności: przy zmianie bez efektu test daje „istotny" wynik w 5% przypadków. */
  alpha: 0.05,
  /** Wartość p z kuszącej myśli. */
  claimP: 0.03,
};
const P_SHARES = [0.01, 0.05, 0.1, 0.2, 0.5];

export interface PState {
  share: number;
  /** 1 = zmiana naprawdę działa. */
  works: Uint8Array;
  /** 1 = test dał wynik istotny (p poniżej progu). */
  significant: Uint8Array;
}

const P_GRID = { cols: 50, pitch: 0.34, y0: 5.6 };
const P_BAR_Y = -3.6;

/** Tabela 2×2 pokazu: „problem" = zmiana działa, „alarm" = wynik istotny. */
export const pCounts = (s: PState): Counts => tally(s.works, s.significant);

const pDemo: Demo<PState> = {
  params: [{ id: 'share', label: 'Jaka część zmian naprawdę działa', kind: 'slider', default: P_MODEL.share, values: P_SHARES, format: (v) => fmtPct(v) }],
  intro: `${fmtInt(P_MODEL.changes)} zmian w buildach Stacji, każda sprawdzona testem przed/po z progiem ${fmtNum(P_MODEL.alpha)}. Zmianę, która działa, test wykrywa w ${fmtPct(P_MODEL.power)} przypadków; zmiana bez efektu wychodzi „istotna” w ${fmtPct(P_MODEL.alpha)}. Pomarańczowe kwadraty: zmiany, które działają. Lampka: wynik istotny.`,
  init(env) {
    const share = num(env.params.share, P_MODEL.share);
    const w = drawWorld(env, { n: P_MODEL.changes, rate: share, sens: P_MODEL.power, fpr: P_MODEL.alpha }, STREAM_TRAP_P);
    return { share, works: w.problem, significant: w.alarms[0] };
  },
  view(s) {
    const c = pCounts(s);
    const x0 = -((P_GRID.cols - 1) / 2) * P_GRID.pitch;
    const squares: BlockItem[] = [];
    for (let i = 0; i < s.works.length; i++) {
      const works = s.works[i] === 1;
      const sig = s.significant[i] === 1;
      const tags = [works ? 'dziala' : 'nie-dziala', ...(sig ? ['istotne', works ? 'istotne-dziala' : 'istotne-nie-dziala'] : [])];
      squares.push({
        key: i,
        pos: [x0 + (i % P_GRID.cols) * P_GRID.pitch, P_GRID.y0 - Math.floor(i / P_GRID.cols) * P_GRID.pitch, 0],
        size: P_GRID.pitch * 0.8,
        color: works ? 'orange' : 'blueSoft',
        glow: sig,
        tags,
        info: `zmiana ${fmtInt(i + 1)}: ${works ? 'działa' : 'nic nie daje'}, wynik ${sig ? 'istotny' : 'nieistotny'}`,
      });
    }
    const falseShare = c.alarms > 0 ? c.fp / c.alarms : NaN;
    const labels: LabelItem[] = [
      {
        key: 'siatka',
        pos: [x0 - 0.1, P_GRID.y0 + 0.55, 0],
        text: `${fmtInt(c.all)} zmian: działa ${fmtInt(c.sick)}, nic nie daje ${fmtInt(c.healthy)}`,
        style: 'muted',
        anchor: 'left',
      },
      ...barLabels(
        'istotne',
        P_BAR_Y,
        `wyniki istotne: ${fmtInt(c.alarms)}`,
        c.alarms > 0 ? `bez efektu: ${fmtInt(c.fp)} z ${fmtInt(c.alarms)} = ${fmtPct(falseShare)}` : 'brak',
        ['istotne'],
        'blue',
      ),
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'zmiany', shape: 'box', items: squares },
        {
          kind: 'blocks',
          id: 'pasek',
          shape: 'box',
          items: splitBar('istotne', P_BAR_Y, c.tp, c.fp, 'orange', 'blue', ['istotne-dziala'], ['istotne-nie-dziala'], `${fmtInt(c.tp)} istotnych zmian, które działają`, `${fmtInt(c.fp)} istotnych zmian bez efektu`),
        },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Pasek na dole zbiera tylko wyniki istotne: pomarańczowe — zmiana naprawdę działa, niebieskie — przypadek.',
    };
  },
  readouts(s): Readout[] {
    const c = pCounts(s);
    if (c.alarms === 0) return [{ label: 'wyniki istotne', text: 'brak', strong: true }];
    const f = c.fp / c.alarms;
    return [
      { label: 'wyniki istotne', text: fmtInt(c.alarms), value: c.alarms, tag: 'istotne' },
      { label: 'wśród istotnych: zmiana nic nie dała', text: fmtPct(f), value: f, tag: 'istotne-nie-dziala', strong: true },
      { label: 'próg istotności (to nie jest ta szansa)', text: fmtNum(P_MODEL.alpha), value: P_MODEL.alpha },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = pCounts(s);
    if (c.alarms === 0) return [];
    const f = c.fp / c.alarms;
    return [
      {
        result: { label: 'szansa, że zmiana nic nie dała, pod warunkiem wyniku istotnego', value: f, text: fmtPct(f), tag: 'istotne-nie-dziala' },
        expr: [
          { label: 'istotne wyniki zmian bez efektu', value: c.fp, text: fmtInt(c.fp), tag: 'istotne-nie-dziala' },
          '/',
          { label: 'wszystkie istotne wyniki', value: c.alarms, text: fmtInt(c.alarms), tag: 'istotne' },
        ],
        note: `Próg ${fmtNum(P_MODEL.alpha)} to szansa wyniku istotnego pod warunkiem, że zmiana nic nie daje — warunek w drugą stronę. Ta liczba jest stała, a wynik wzoru zależy od tego, jak często zmiany w ogóle działają.`,
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const BASE_LOW = theory(BASE_RATES[0]).posterior;
const BASE_HIGH = theory(BASE_RATES[BASE_RATES.length - 1]).posterior;
const P_DEFAULT = theory(P_MODEL.share, P_MODEL.power, P_MODEL.alpha);
/** Pokaz z wartością p: jaka część istotnych wyników jest fałszywa przy domyślnym udziale działających zmian. */
const P_FALSE_SHARE = P_DEFAULT.pFalseAlarm / P_DEFAULT.pAlarm;
/** Częstość problemu, przy której szansa alarmu pod warunkiem problemu i problemu pod warunkiem alarmu są równe (fałszywych alarmów tyle co przeoczeń). */
export const FLIP_EQUAL = FPR / (FPR + 1 - SENS);

export const traps: Trap[] = [
  {
    id: 'czestosc-bazowa',
    title: 'Ignorowanie częstości bazowej',
    claim: `„Detektor jest dobry: łapie ${fmtPct(SENS)} problemów i myli się tylko przy ${fmtPct(FPR)} zdrowych sesji. Skoro alarm zadzwonił, problem prawie na pewno jest.”`,
    body: `Jakość detektora to dwie liczby: czułość i odsetek fałszywych alarmów. Do odpowiedzi potrzebna jest trzecia: [[częstość bazowa]] (base rate) — jak często problem w ogóle występuje. Bez niej nie da się powiedzieć, ile alarmów jest prawdziwych.\n\nPrzy częstości problemu ${ratePct(BASE_RATES[0])} prawdziwych jest tylko ${postPct(BASE_LOW)} alarmów tego samego detektora, a przy ${ratePct(BASE_RATES[BASE_RATES.length - 1])} — ${postPct(BASE_HIGH)}. Gdy problem jest rzadki, fałszywe alarmy z ogromnej grupy zdrowych sesji zagłuszają prawdziwe.\n\nTen błąd ma nazwę: ignorowanie częstości bazowej (base rate fallacy).`,
    watch: `Przesuwaj suwak częstości problemu. Kropka jedzie po krzywej, a przerywana linia czułości stoi w miejscu — detektor się nie zmienia. Kropka zbliża się do linii dopiero przy bardzo częstym problemie. Pasek na dole pokazuje, ile alarmów jest prawdziwych, a ile fałszywych.`,
    demo: baseDemo,
    fix: { lessonId: '6.12', text: 'przekonanie wstępne i dane: jak częstość bazowa wchodzi do każdego wniosku' },
  },
  {
    id: 'odwrocony-warunek',
    title: 'Odwrócenie warunku',
    claim: `„Przy prawdziwym problemie alarm dzwoni w ${fmtPct(SENS)} przypadków. Czyli jak alarm dzwoni, to w ${fmtPct(SENS)} przypadków problem jest.”`,
    body: `To dwie różne szanse. ${fmtPct(SENS)} to szansa alarmu *pod warunkiem* problemu: dzielimy przez sesje z problemem. Pytanie dotyczy szansy problemu *pod warunkiem* alarmu: dzielimy przez sesje z alarmem. Licznik jest ten sam — sesje z problemem i alarmem — ale mianowniki są różne, więc i wyniki.\n\nZamiana warunku miejscami to jeden z najczęstszych błędów w raportach. Ta sama pomyłka stoi za czytaniem wartości p jako „szansy, że zmiana nic nie dała” (następna pułapka) i za zdaniem „${fmtPct(SENS)} skuteczności, więc ${fmtPct(SENS)} alarmów jest prawdziwych”.`,
    watch: `Porównaj liczby po prawej stronie obu pasków. Pomarańczowa część to te same sesje: przy rzadkim problemie wypełnia prawie cały górny pasek i mały kawałek dolnego. Zwiększaj częstość problemu: górny wynik stoi w miejscu, dolny rośnie. Zrównują się dopiero przy częstości ${fmtPct(FLIP_EQUAL)}: wtedy fałszywych alarmów jest tyle samo co przeoczeń, więc sesji z alarmem jest tyle, ile sesji z problemem.`,
    demo: flipDemo,
    fix: { lessonId: '2.4', text: 'prawdopodobieństwo warunkowe: dlaczego „A pod warunkiem B” i „B pod warunkiem A” to dwie liczby' },
  },
  {
    id: 'wartosc-p',
    title: 'Wartość p to nie szansa, że zmiana nic nie dała',
    claim: `„Test przed/po dał p = ${fmtNum(P_MODEL.claimP)}. Czyli jest tylko ${fmtPct(P_MODEL.claimP)} szans, że zmiana w buildzie nic nie dała.”`,
    body: `[[wartość p|Wartość p]] (p-value) mówi: *gdyby* zmiana nic nie dawała, wynik co najmniej tak skrajny jak ten wychodziłby w ${fmtPct(P_MODEL.claimP)} przypadków. To szansa wyniku pod warunkiem braku efektu. Kusząca myśl odwraca warunek: pyta o szansę braku efektu pod warunkiem wyniku. To ten sam błąd co z alarmem.\n\nIstotny wynik testu działa jak alarm. Zmiana, która naprawdę działa, to „problem”. Szansa, że test wykryje działającą zmianę — moc testu (power) — gra rolę czułości, a próg ${fmtNum(P_MODEL.alpha)} to odsetek fałszywych alarmów. Ile istotnych wyników jest fałszywych, zależy więc od częstości bazowej: jak często zmiany w ogóle działają. Przy ${fmtPct(P_MODEL.share)} działających zmian aż ${fmtPct(P_FALSE_SHARE)} istotnych wyników jest fałszywych — ${krotnie(P_FALSE_SHARE / P_MODEL.alpha)} więcej niż ${fmtPct(P_MODEL.alpha)}.\n\nPokaz nie patrzy na jedną wartość p, tylko na wszystkie wyniki poniżej progu ${fmtNum(P_MODEL.alpha)}. Pełna historia wartości p jest w lekcji 7.2.`,
    watch: `Lampki świecą nad zmianami z wynikiem istotnym — także nad niebieskimi, które nic nie dają. Pasek na dole liczy tylko wyniki istotne. Przy ${fmtPct(P_MODEL.share)} działających zmian ${fmtPct(P_FALSE_SHARE)} istotnych wyników to przypadek, choć próg to ${fmtNum(P_MODEL.alpha)}. Zmniejsz udział działających zmian: przypadków robi się więcej niż odkryć.`,
    demo: pDemo,
    fix: { lessonId: '7.2', text: 'jak czytać wartość p, nie odwracając warunku' },
  },
];
