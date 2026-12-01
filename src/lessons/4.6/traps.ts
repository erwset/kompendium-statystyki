/**
 * Lekcja 4.6 — pułapki: „histogram równy, więc strefy są losowane dobrze” i „odetnę najniższy bit i po kłopocie”.
 *
 * Pokazy są płaskie (kadr CAM_SMALL, obszar pułapek ok. 667 × 450 px) i liczone na przebiegu z kroków:
 * norma C, ziarno 2026, 10 000 botów (`MAIN`, `RUN_MOD`) — te same liczby co w lekcji.
 */
import { fmtCount, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, LineSeries, Readout, SceneSpec, Trap } from '../../engine/types';
import { BOTS, K_MAX, PAIRS_ALL, RUN_MOD, ZONE_N, ZONE_NAMES, bitRun } from './model';
import { CAM_SMALL, bitRow, compose, legend, mergePieces, niceMax, pairGrid } from './scene';

// ───────────────────────────── pułapka 1: histogram kontra tabela par ─────────────────────────────

interface HistState {
  widok: 'histogram' | 'tabela';
}

const H0 = { x0: -7.5, pitch: 3, yBase: -4.6, height: 8.5 };

function histogramScene(): SceneSpec {
  const top = niceMax(Math.max(...RUN_MOD.hist));
  const blocks = RUN_MOD.hist.map((v, z) => {
    const h = Math.max(0.001, (v / top) * H0.height);
    return { key: `h-${z}`, pos: [H0.x0 + z * H0.pitch, H0.yBase + h / 2, 0] as [number, number, number], size: [1.7, h, 0.2] as [number, number, number], color: 'blue' as const, tags: ['hist'], info: `${ZONE_NAMES[z]}: ${fmtInt(v)}` };
  });
  const labels: LabelItem[] = [{ key: 'tytul', pos: [-10.5, 6.6, 0], text: `boty w strefach, ${fmtCount(BOTS, 'bot', 'boty', 'botów')}`, style: 'title', anchor: 'left', keepLit: true }];
  RUN_MOD.hist.forEach((v, z) => {
    const h = (v / top) * H0.height;
    labels.push({ key: `n-${z}`, pos: [H0.x0 + z * H0.pitch, H0.yBase - 0.55, 0], text: ZONE_NAMES[z], style: 'muted' });
    labels.push({ key: `v-${z}`, pos: [H0.x0 + z * H0.pitch, H0.yBase + h + 0.45, 0], text: fmtInt(v), style: 'normal', tags: ['hist'] });
  });
  const fair = BOTS / ZONE_N;
  const yFair = H0.yBase + (fair / top) * H0.height;
  const lines: LineSeries[] = [
    { key: 'os', points: [[-9.6, H0.yBase, 0.1], [9.6, H0.yBase, 0.1]], color: 'ink', width: 1.5 },
    { key: 'uczciwie', points: [[-9.6, yFair, 0.2], [9.6, yFair, 0.2]], color: 'accent', width: 2, dashed: true, tags: ['uczciwie'] },
  ];
  labels.push({ key: 'uczciwie', pos: [-10.5, -6.6, 0], text: `linia przerywana: równy podział, ${fmtInt(Math.round(fair))} botów na strefę`, style: 'normal', anchor: 'left', color: 'accent', tags: ['uczciwie'], keepLit: true });
  return {
    camera: CAM_SMALL,
    actors: [
      { kind: 'lines', id: 'linie', series: lines },
      { kind: 'blocks', id: 'klocki', shape: 'box', items: blocks },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: 'Każdy słupek to jedna strefa. Wszystkie leżą blisko linii równego podziału.',
  };
}

function tableScene(): SceneSpec {
  const piece = pairGrid({
      id: 'a',
      x0: -4.4,
      yTop: 4.4,
      pitch: 1.45,
      n: ZONE_N,
      pairs: RUN_MOD.pairs,
      pairMax: Math.max(...RUN_MOD.pairs),
      hist: RUN_MOD.hist,
      histMax: 1,
      histH: 0,
      title: `pary kolejnych botów, strefa = stan % ${ZONE_N}`,
      rowHeaders: true,
      withHist: false,
  });
  piece.labels.push(
    ...legend(
      [
        { text: `puste komórki: ${fmtInt(RUN_MOD.stats.empty)} z ${fmtInt(ZONE_N * ZONE_N)}`, color: 'orange' },
        { text: `parzysta → parzysta: ${fmtInt(RUN_MOD.stats.evenEven)} z ${fmtInt(RUN_MOD.stats.pairs)}`, color: 'orange' },
      ],
      -4.4,
      -5.4,
    ),
  );
  return compose(piece, 'Wiersz to strefa bota, kolumna — strefa następnego bota, słupek — liczba takich par. Pomarańczowy obrys: nie ma ani jednej pary.', CAM_SMALL);
}

const histDemo: Demo<HistState> = {
  params: [
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'histogram',
      options: [
        { value: 'histogram', label: 'histogram stref' },
        { value: 'tabela', label: 'tabela par kolejnych stref' },
      ],
    },
  ],
  intro: 'To te same boty, ta sama strefa = stan % 6. Przełączaj widok między histogramem a tabelą par.',
  init: (env) => ({ widok: env.params.widok === 'tabela' ? 'tabela' : 'histogram' }),
  view: (s) => (s.widok === 'tabela' ? tableScene() : histogramScene()),
  readouts(): Readout[] {
    const hi = Math.max(...RUN_MOD.hist);
    const lo = Math.min(...RUN_MOD.hist);
    return [
      { label: 'najmniej i najwięcej botów w strefie', text: `${fmtInt(lo)} i ${fmtInt(hi)}`, tag: 'hist' },
      { label: 'puste komórki w tabeli par', text: `${fmtInt(RUN_MOD.stats.empty)} z ${fmtInt(ZONE_N * ZONE_N)}`, tag: 'pusta', strong: true },
      { label: 'odchylenie histogramu od równego podziału', text: fmtPct(Math.max(hi - BOTS / ZONE_N, BOTS / ZONE_N - lo) / (BOTS / ZONE_N), 1), tag: 'hist' },
    ];
  },
};

// ───────────────────────────── pułapka 2: odcięcie kilku niskich bitów ─────────────────────────────

interface CutState {
  k: number;
}

const ROW = { shown: 20, x0: -9.0, pitch: 0.95, y: 5.0 };

function cutScene(s: CutState): SceneSpec {
  const r = bitRun(s.k);
  const bits = bitRow(r.bits.slice(0, ROW.shown), ROW.x0, ROW.y, ROW.pitch);
  bits.labels.push({ key: 'bity-tytul', pos: [-10.5, 6.4, 0], text: `wartość bitu po odcięciu ${fmtInt(s.k)}, pierwsze ${fmtCount(ROW.shown, 'bot', 'boty', 'botów')}`, style: 'title', anchor: 'left', keepLit: true });
  const table = pairGrid({
    id: 't',
    x0: -4.6,
    yTop: 2.4,
    pitch: 2.2,
    n: 2,
    pairs: r.pairs,
    pairMax: Math.max(1, ...r.pairs),
    hist: [0, 0],
    histMax: 1,
    histH: 0,
    title: 'pary kolejnych wartości bitu',
    rowHeaders: true,
    withHist: false,
  });
  const piece = mergePieces(bits, table);
  piece.labels.push(
    ...legend(
      [
        { text: 'niebieski klocek: bit równy 1, szary: równy 0', color: 'blue' },
        { text: 'wiersz tabeli: bit bota, kolumna: bit następnego bota', color: 'muted' },
      ],
      -9.2,
      -3.4,
    ),
  );
  return compose(piece, `Bit po odcięciu ${fmtInt(s.k)} niskich bitów to (stan / 2^${fmtInt(s.k)}) % 2. Pomarańczowy obrys w tabeli: komórka bez ani jednej pary.`, CAM_SMALL);
}

const cutDemo: Demo<CutState> = {
  params: [{ id: 'k', label: 'Odcięte niskie bity k', kind: 'slider', default: 0, min: 0, max: K_MAX, step: 1, format: (v) => fmtInt(v) }],
  intro: 'Zwiększaj k od 0: bierzemy coraz wyższy bit stanu, (stan / 2^k) % 2. Obserwuj rząd klocków, tabelę par i okres bitu.',
  init: (env) => ({ k: typeof env.params.k === 'number' ? Math.min(K_MAX, Math.max(0, Math.round(env.params.k))) : 0 }),
  view: (s) => cutScene(s),
  readouts(s): Readout[] {
    const r = bitRun(s.k);
    return [
      { label: `okres bitu po odcięciu ${fmtInt(s.k)}`, text: fmtInt(r.period), tag: 'okres', strong: true },
      { label: 'czy okres mieści się dwa razy w próbie', text: 2 * r.period <= BOTS ? `tak (próba ma ${fmtInt(BOTS)} botów)` : `nie (próba ma tylko ${fmtInt(BOTS)} botów)`, tag: 'okres' },
      { label: 'puste komórki w tabeli par', text: `${fmtInt(r.empty)} z 4`, tag: 'pusta' },
      { label: 'serie w ciągu bitu', text: `${fmtInt(r.runs)} (uczciwie ok. ${fmtInt(BOTS / 2)})`, tag: 'serie' },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: '4.6-t-histogram',
    title: 'Równy histogram znaczy, że strefy są losowane dobrze',
    claim: `„Sprawdziłem ${fmtInt(BOTS)} botów: każda strefa ma ok. ${fmtInt(Math.round(BOTS / ZONE_N))}. Rozkład jest równy, więc losowanie jest w porządku.”`,
    body: `Histogram liczy każdą strefę osobno, więc nie widzi kolejności. Wada siedzi w tym, co następuje po czym: tu po strefie parzystej zawsze przychodzi nieparzysta. Równy histogram znaczy tylko, że każda strefa pada tak samo często. Zwykły licznik 0, 1, 2, 3, 4, 5, 0, 1… też daje idealnie równy histogram, a rytm ma najgorszy z możliwych. Żeby wychwycić taką wadę, trzeba patrzeć na pary kolejnych wyników: puste komórki w tabeli par są sygnałem alarmowym. Tę samą lekcję w trzech wymiarach pokazują płaszczyzny z lekcji 4.5.`,
    watch: `Przełączaj widok między histogramem a tabelą par. Słupki histogramu leżą blisko linii równego podziału (${fmtInt(Math.min(...RUN_MOD.hist))}–${fmtInt(Math.max(...RUN_MOD.hist))} botów na strefę), a w tabeli par ${fmtInt(RUN_MOD.stats.empty)} z ${fmtInt(ZONE_N * ZONE_N)} komórek jest pustych, w szachownicę. Wśród ${fmtInt(PAIRS_ALL)} par nie ma ani jednej łączącej dwie strefy parzyste.`,
    demo: histDemo,
    fix: { lessonId: '4.19', text: 'jak się bada generator: test serii i test par kolejnych wyników' },
  },
  {
    id: '4.6-t-ciecie',
    title: 'Odetnę najniższy bit i po kłopocie',
    claim: '„Psuje się parzystość? Wezmę następny bit, (stan / 2) % 2, i będzie dobrze.”',
    body: `Następny bit ma okres 4 (1, 0, 0, 1, 1, 0, 0, 1…), kolejny 8: **bit numer k od dołu (licząc od 0) ma okres 2^(k+1)**. Odcięcie jednego bitu zamienia rytm co 2 na rytm co 4, odcięcie trzech wydłuża go do 16. Rytm słabnie, ale nie znika, dopóki bierzemy bity z dołu. Tabela par bywa tu zdradliwa: od k około 6 wygląda uczciwie, choć bit powtarza się co ${fmtInt(bitRun(6).period)} botów. Okres widać w odczycie obok sceny, nie w tabeli. Bezpieczna jest dopiero liczba z górnej części stanu. PCG (lekcja 4.11) bierze bity z góry i dodatkowo je obraca.`,
    watch: `Zwiększaj k od 0. Przy k = 0 dwie komórki tabeli są puste, przy k = 1 wszystkie cztery są niemal identyczne (zbyt równo, a ciąg to 1, 0, 0, 1 co cztery kroki), przy k = 2, 3 i 4 tabela jest przechylona w stronę par z tym samym bitem. Dalej tabela wygląda uczciwie, ale odczyt „okres bitu” rośnie tylko dwukrotnie na każdy odcięty bit: ${fmtInt(bitRun(0).period)}, ${fmtInt(bitRun(1).period)}, ${fmtInt(bitRun(2).period)}, …, ${fmtInt(bitRun(K_MAX).period)} przy k = ${fmtInt(K_MAX)}.`,
    demo: cutDemo,
    fix: { lessonId: '4.11', text: 'PCG: LCG z mieszaniem wyjścia' },
  },
];
