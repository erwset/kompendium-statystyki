/**
 * Lekcja 0.1 — pułapki, każda z pokazem na płaskim wykresie (kamera ortograficzna, obszar pułapek):
 *   1. „x₃ to trzecia najmniejsza” — przełącznik kolejności: z logu / posortowane,
 *   2. „daszek to prawda” — akcja: 20 razy inne 10 sesji, kropki rozsypują się wokół μ,
 *   3. „Σ od 1 do n to range(1, n)” — przełącznik pętli: poprawna / gubi pierwszą sesję.
 * Dane pokazów: log z kroków (ten sam strumień), więc przy tym samym ziarnie to te same słupki.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { INDEX_DEFAULT, MU, N, OTHER_SETS, SYM, band, logSessions, meanOf, orderStat, otherSets, rankOrder, total, typicalSpread, xOrd, xSub } from './model';
import { AREA_TRAP, BAND_TXT, LABEL_X, X_TITLE_SORTED, axesActors, barItems, barX, chartCam, clearOfAxis, dotItems, hLine, lineLabels, ms1, ms2, ms2f, ppuOf, sesjach, sesji, sesjiDop, valueLabels, YS } from './scene';

const CAM = chartCam(30, AREA_TRAP);
const PPU = ppuOf(CAM, AREA_TRAP);
const K = INDEX_DEFAULT;

function meanLineLabels(m: number, withMu: boolean, dots: boolean): LabelItem[] {
  return lineLabels(
    [
      { key: 'l-srednia', text: `${SYM.xbar} = ${ms2(m)} ms`, ms: m, color: 'accent', style: 'normal', tags: ['srednia'] },
      ...(withMu ? [{ key: 'l-mu', text: `μ = ${fmtNum(MU, 2)} ms`, ms: MU, color: 'ink' as const, style: 'muted' as const, tags: ['mu'] }] : []),
    ],
    dots ? LABEL_X.dots : LABEL_X.plain,
    PPU,
  );
}

const meanTerms = (x: number[]): LiveFormula => {
  const T = total(x);
  return {
    result: { label: `${SYM.xbar} (średnia)`, value: T / x.length, text: ms2(T / x.length), tag: 'srednia' },
    expr: [{ label: `Σ ${SYM.xi} (suma)`, value: T, text: ms1(T), tag: 'sesje' }, '/', { label: 'n (liczba sesji)', value: x.length, text: fmtInt(x.length), tag: 'n' }],
  };
};

// ───────────────────────────── 1. indeks to nie miejsce w szeregu ─────────────────────────────

export interface OrderState {
  x: number[];
  sorted: boolean;
}

const orderDemo: Demo<OrderState> = {
  params: [{ id: 'posortowane', label: 'Ułóż od najmniejszego', help: 'Wyłączone: kolejność z logu. Włączone: słupki posortowane od najmniejszego.', kind: 'toggle', default: false }],
  intro: `Ten sam log co w lekcji. Pomarańczowy słupek to ${xSub(K)} — sesja numer ${fmtInt(K)} w logu. Słupek w kolorze wyniku to ${xOrd(K)} — ${fmtInt(K)}. najmniejsza wartość.`,
  init(env) {
    return { x: logSessions(env), sorted: env.params.posortowane === true };
  },
  view(s) {
    const n = s.x.length;
    const order = rankOrder(s.x);
    const slot = (i: number): number => (s.sorted ? order.indexOf(i) + 1 : i);
    const ord = order[K - 1];
    const color = (i: number) => (i === K ? ('orange' as const) : i === ord ? ('accent' as const) : ('blue' as const));
    const bars = barItems(s.x, { color }).map((b, k) => ({ ...b, pos: [barX(slot(k + 1), n), b.pos[1], 0] as [number, number, number] }));
    const name = (i: number): string => (i === K && i === ord ? `${xSub(K)} = ${xOrd(K)}` : i === K ? xSub(K) : xOrd(K));
    const labels: LabelItem[] = valueLabels(s.x, (i) => i === K || i === ord, color).map((l) => {
      const i = Number(String(l.key).slice(1));
      return clearOfAxis({ ...l, pos: [barX(slot(i), n), l.pos[1], 0.3] as [number, number, number], text: `${name(i)}: ${l.text}` }, PPU);
    });
    const m = meanOf(s.x);
    return {
      camera: CAM,
      actors: [
        ...axesActors({ n, topMs: 30, tick: s.sorted ? (j) => xOrd(j) : xSub, ...(s.sorted ? { xTitle: X_TITLE_SORTED } : {}) }),
        { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
        { kind: 'lines', id: 'linie', series: [hLine('srednia', m, 'accent', { tags: ['srednia'] })] },
        { kind: 'labels', id: 'podpisy', items: [...labels, ...meanLineLabels(m, false, false)] },
      ],
      caption: s.sorted ? 'Słupki od najmniejszego. Pod słupkami miejsca w szeregu: x₍₁₎ … — z nawiasem.' : 'Słupki w kolejności z logu. Pod słupkami indeksy: x₁, x₂, …',
    };
  },
  readouts(s): Readout[] {
    const T = total(s.x);
    return [
      { label: `${xSub(K)} (sesja numer ${fmtInt(K)} w logu)`, text: `${ms1(s.x[K - 1])} ms`, value: s.x[K - 1], tag: `x${K}` },
      { label: `${xOrd(K)} (${fmtInt(K)}. najmniejsza)`, text: `${ms1(orderStat(s.x, K))} ms`, value: orderStat(s.x, K), tag: `x${rankOrder(s.x)[K - 1]}` },
      { label: `Σ ${SYM.xi} (w każdej kolejności)`, text: `${ms1(T)} ms`, value: T, tag: 'sesje' },
      { label: `${SYM.xbar} (w każdej kolejności)`, text: `${ms2(T / s.x.length)} ms`, value: T / s.x.length, tag: 'srednia', strong: true },
    ];
  },
  formulas: (s) => [meanTerms(s.x)],
};

// ───────────────────────────── 2. daszek to nie prawda ─────────────────────────────

export interface HatState {
  x: number[];
  sets: number[][];
}

const hatDemo: Demo<HatState> = {
  params: [],
  intro: `Nasze ${sesji(N)} i ich średnia. Przycisk losuje ${fmtInt(OTHER_SETS)} razy inne ${sesji(N)} z tej samej Areny; każda kropka to średnia jednego zestawu.`,
  init(env) {
    return { x: logSessions(env), sets: [] };
  },
  view(s) {
    const m = meanOf(s.x);
    const means = s.sets.map(meanOf);
    const top = Math.max(30, ...means.map((v) => Math.ceil((v + 2) / 10) * 10));
    const cam = chartCam(top, AREA_TRAP);
    return {
      camera: cam,
      actors: [
        ...axesActors({ n: s.x.length, topMs: top, tick: xSub }),
        { kind: 'blocks', id: 'slupki', shape: 'box', items: barItems(s.x, { color: () => 'blueSoft', opacity: () => 0.6 }) },
        { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dotItems(means, s.x.length) },
        { kind: 'lines', id: 'linie', series: [hLine('mu', MU, 'ink', { dashed: true, width: 1.8, tags: ['mu'] }), hLine('srednia', m, 'accent', { tags: ['srednia'] })] },
        { kind: 'labels', id: 'podpisy', items: meanLineLabels(m, true, true) },
      ],
      caption: means.length === 0 ? 'Linia ciągła: średnia z naszych sesji. Przerywana: μ, prawdziwa średnia całej Areny.' : `Kropki: średnie ${fmtInt(means.length)} innych zestawów po ${sesjiDop(s.x.length)}.`,
    };
  },
  readouts(s): Readout[] {
    const m = meanOf(s.x);
    const [b0, b1] = band(s.x.length);
    const out: Readout[] = [
      { label: `${SYM.muhat} = ${SYM.xbar} (nasze ${sesji(s.x.length)})`, text: `${ms2(m)} ms`, value: m, tag: 'srednia', strong: true },
      { label: 'μ (cała Arena, zna ją tylko generator)', text: `${fmtNum(MU, 2)} ms`, value: MU, tag: 'mu' },
      { label: `bez losowania: ${BAND_TXT} średnich`, text: `${fmtNum(b0, 1)}–${fmtNum(b1, 1)} ms` },
    ];
    if (s.sets.length > 0) {
      const means = s.sets.map(meanOf);
      out.push({ label: `inne zestawy: ${fmtInt(means.length)}`, text: `najmniejsza ${ms2f(Math.min(...means))} ms, największa ${ms2f(Math.max(...means))} ms`, tag: 'inne' });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const m = meanOf(s.x);
    return [
      {
        result: { label: `${SYM.muhat} (oszacowanie)`, value: m, text: ms2(m), tag: 'srednia' },
        expr: [
          { label: `suma czasów naszych ${sesjiDop(s.x.length)}`, value: total(s.x), text: ms1(total(s.x)), tag: 'sesje' },
          '/',
          { label: 'liczba sesji', value: s.x.length, text: fmtInt(s.x.length), tag: 'n' },
        ],
        note: `Typowy rozrzut średniej z ${sesjiDop(s.x.length)} to około ${fmtNum(typicalSpread(s.x.length), 1)} ms — tyle zwykle dzieli oszacowanie od μ.`,
      },
    ];
  },
  actions: [
    {
      id: 'losuj',
      label: `losuj inne ${sesji(N)} × ${fmtInt(OTHER_SETS)}`,
      *run(start, env) {
        const all = otherSets(env, start.x.length);
        for (let k = 1; k < all.length; k++) yield { ...start, sets: all.slice(0, k) };
        return { ...start, sets: all };
      },
      progress: (s) => s.sets.length / OTHER_SETS,
    },
  ],
};

// ───────────────────────────── 3. range(1, n) gubi pierwszą sesję ─────────────────────────────

export interface RangeState {
  x: number[];
  wrong: boolean;
}

/** Suma po pętli: poprawna — wszystkie sesje; `range(1, n)` — bez pierwszej (Python liczy od 0). */
export const loopSum = (x: number[], wrong: boolean): number => total(wrong ? x.slice(1) : x);

const rangeDemo: Demo<RangeState> = {
  params: [{ id: 'range', label: 'Pętla z błędem: range(1, n)', help: 'Wyłączone: poprawna pętla po wszystkich sesjach. Włączone: zakres przepisany wprost z wzoru.', kind: 'toggle', default: false }],
  intro: `Ten sam log. Przełącznik zamienia poprawną pętlę na \`for i in range(1, n)\`, przepisaną wprost z „od 1 do n”. Dzielimy dalej przez n = ${fmtInt(N)}.`,
  init(env) {
    return { x: logSessions(env), wrong: env.params.range === true };
  },
  view(s) {
    const n = s.x.length;
    const S = loopSum(s.x, s.wrong);
    const m = S / n;
    const lost: LabelItem[] = s.wrong
      ? [clearOfAxis({ key: 'pominieta', pos: [barX(1, n), s.x[0] * YS, 0.3], text: `${xSub(1)} pominięte`, style: 'normal', anchor: 'bottom', color: 'orange', tags: ['x1'] }, PPU)]
      : [];
    const actors: ActorSpec[] = [
      ...axesActors({ n, topMs: 30, tick: xSub }),
      { kind: 'blocks', id: 'slupki', shape: 'box', items: barItems(s.x, { color: (i) => (i === 1 && s.wrong ? 'orange' : 'blue'), opacity: (i) => (i === 1 && s.wrong ? 0.25 : 1) }) },
      { kind: 'lines', id: 'linie', series: [hLine('srednia', m, 'accent', { tags: ['srednia'] })] },
      { kind: 'labels', id: 'podpisy', items: [...lost, ...meanLineLabels(m, false, false)] },
    ];
    return {
      camera: CAM,
      actors,
      caption: s.wrong ? `Pętla range(1, n) zaczyna od x[1], czyli od drugiej sesji: ${xSub(1)} gaśnie, a dzielimy dalej przez ${fmtInt(n)}.` : 'Poprawna pętla: wszystkie sesje od pierwszej do ostatniej.',
    };
  },
  readouts(s): Readout[] {
    const n = s.x.length;
    const S = loopSum(s.x, s.wrong);
    return [
      { label: 'suma z pętli', text: `${ms1(S)} ms`, value: S, tag: 'sesje' },
      { label: 'średnia z pętli (suma / n)', text: `${ms2(S / n)} ms`, value: S / n, tag: 'srednia', strong: true },
      { label: 'poprawna średnia', text: `${ms2(meanOf(s.x))} ms`, value: meanOf(s.x) },
    ];
  },
  formulas(s): LiveFormula[] {
    const n = s.x.length;
    if (!s.wrong) return [meanTerms(s.x)];
    const T = total(s.x);
    const S = loopSum(s.x, true);
    return [
      {
        result: { label: 'suma z pętli range(1, n)', value: S, text: ms1(S), tag: 'sesje' },
        expr: [{ label: 'suma wszystkich', value: T, text: ms1(T), tag: 'sesje' }, '−', { label: `${xSub(1)} (pominięta pierwsza sesja)`, value: s.x[0], text: ms1(s.x[0]), tag: 'x1' }],
      },
      {
        result: { label: 'średnia z błędem', value: S / n, text: ms2(S / n), tag: 'srednia' },
        expr: [{ label: 'suma z pętli', value: S, text: ms1(S), tag: 'sesje' }, '/', { label: 'n (dalej liczba wszystkich sesji)', value: n, text: fmtInt(n), tag: 'n' }],
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const [B0, B1] = band(N);

export const traps: Trap[] = [
  {
    id: 'indeks-miejsce',
    title: 'Indeks to nie miejsce w szeregu',
    claim: `„${xSub(K)} to ${fmtInt(K)}. najmniejsza wartość — indeks mówi, które miejsce zajmuje sesja.”`,
    body: `[[indeks|Indeks]] to numer w kolejności zapisu: ${xSub(K)} to sesja, która w logu stoi na ${fmtInt(K)}. miejscu, niezależnie od tego, czy jest szybka, czy wolna. Wartość, która stoi na ${fmtInt(K)}. miejscu po ułożeniu od najmniejszej, zapisuje się z nawiasem: ${xOrd(K)}. Ten zapis wraca przy medianie i percentylach.\n\nDla sumy i średniej kolejność nie ma znaczenia: dodawanie daje ten sam wynik w każdej kolejności. Ma znaczenie wszędzie tam, gdzie liczy się miejsce w szeregu.`,
    watch: `Włącz i wyłącz sortowanie. Pomarańczowy słupek ${xSub(K)} i słupek ${xOrd(K)} świecą w różnych miejscach, chyba że losowanie akurat ustawi je w tym samym. Odczyty Σ i ${SYM.xbar} się nie zmieniają.`,
    demo: orderDemo,
    fix: { lessonId: '1.2', text: `${xOrd(K)}, mediana i percentyle: kiedy liczy się miejsce w szeregu` },
  },
  {
    id: 'daszek-prawda',
    title: 'Daszek to nie prawda',
    claim: `„Policzyłem ${SYM.muhat} z wczorajszego logu. Czyli dokładnie tyle wynosi czas klatki w Arenie.”`,
    body: `${SYM.muhat} to średnia z ${sesjiDop(N)}, które akurat trafiły do logu. Inne ${sesji(N)} z tej samej Areny dadzą inną liczbę, a prawdziwa średnia całej Areny (μ) jest jedna i w prawdziwych danych jej nie znamy. Daszek mówi właśnie to: „oszacowanie z naszych danych”.\n\nJak daleko oszacowanie może uciec od prawdy, liczy się bez losowania: przy ${sesjach(N)} mniej więcej ${BAND_TXT} średnich wypada między ${fmtNum(B0, 1)} a ${fmtNum(B1, 1)} ms. Jak ten rozrzut maleje z liczbą sesji — w lekcji 6.1.`,
    watch: `Kliknij akcję losowania. Kropki rozsypują się wokół przerywanej linii μ — prawdy, której w prawdziwych danych nie znamy. Nasza średnia to tylko jedna taka kropka. Porównaj najmniejszą i największą z odczytu z przedziałem z rachunku.`,
    demo: hatDemo,
    fix: { lessonId: '6.1', text: 'jak rozkładają się średnie z wielu zestawów sesji i jak ich rozrzut zależy od liczby sesji' },
  },
  {
    id: 'range-1-n',
    title: 'Σ od 1 do n to nie range(1, n)',
    claim: '„Wzór mówi: od i = 1 do n. Piszę więc `for i in range(1, n)`.”',
    body: `We wzorach numerujemy od 1 do n włącznie. Python numeruje od 0 do n − 1, a \`range(1, n)\` daje liczby od 1 do n − 1. Pętla zaczyna więc od \`x[1]\`, czyli od drugiej sesji, i gubi pierwszą. Suma spada o ${xSub(1)}, a średnia — bo dzielimy dalej przez n — wychodzi za mała.\n\nPoprawnie: \`for i in range(n)\` (od 0 do n − 1) albo po prostu \`sum(x)\`.`,
    watch: `Włącz pętlę z błędem. Słupek ${xSub(1)} gaśnie, suma spada dokładnie o jego wartość, a linia średniej opada, choć żadna sesja się nie zmieniła.`,
    demo: rangeDemo,
    fix: { lessonId: '4.14', text: 'błędy o jeden w pętlach tasowania' },
  },
];
