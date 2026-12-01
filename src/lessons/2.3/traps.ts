/**
 * Lekcja 2.3 — pułapki („kiedy to kłamie”), każda z pokazem na tym samym kwadracie (sceny płaskie):
 *   1. dodaję odsetki        — część wspólna policzona dwa razy,
 *   2. mnożę odsetki         — iloczyn działa tylko dla zdarzeń niezależnych (zapowiedź lekcji 2.4),
 *   3. odsetki z różnych światów — 30% wejść do Tunelu to nie 30% sesji (lekcja 1.12).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { COLS, C_DATA, C_MAX, DATA_LAYOUT, DAY, ROWS, blockIndex, bounds, layoutAt, layoutCounts, type Counts } from './model';
import { BAR, BAR_LABEL_X, CAM_TRAP, LEGEND, barTop, buildScene, sesji, sz } from './scene';

const share = (n: number): number => n / DAY.sessions;
const DATA = layoutCounts(DATA_LAYOUT);

// ───────────────────────────── 1. dodaję odsetki ─────────────────────────────

export interface AddState {
  mode: 'dodaj' | 'odejmij';
  counts: Counts;
}

const addDemo: Demo<AddState> = {
  params: [
    {
      id: 'tryb',
      label: 'Jak liczymy',
      kind: 'choice',
      default: 'dodaj',
      options: [
        { value: 'dodaj', label: 'dodaj' },
        { value: 'odejmij', label: 'dodaj i odejmij część wspólną' },
      ],
    },
  ],
  intro: 'Dane z raportu: przycięcia, błędy i część wspólna. Przełącz sposób liczenia i porównaj pasek z wyróżnionymi klockami.',
  init(env) {
    return { mode: env.params.tryb === 'odejmij' ? 'odejmij' : 'dodaj', counts: DATA };
  },
  view(s) {
    const c = s.counts;
    const add = s.mode === 'dodaj';
    return buildScene({
      L: DATA_LAYOUT,
      reveal: 'oba',
      camera: CAM_TRAP,
      ...(add ? { color: (k: string) => (k === 'oba' ? ('accent' as const) : undefined) } : {}),
      emphasize: ['lub'],
      segments: [
        { key: 'pasek-a', n: c.clip, color: 'orange', tags: ['lub'] },
        { key: 'pasek-b', n: c.err - c.both, color: 'blue', tags: ['lub'] },
        { key: 'pasek-granica', n: add ? c.both : 0, color: 'accent', opacity: 0.6, tags: ['lub', 'oba'], info: `${sesji(c.both)} policzone drugi raz` },
      ],
      barN: add ? c.clip + c.err : c.union,
      barTags: ['lub'],
      title: add ? `dodaj: ${fmtInt(c.clip)} + ${fmtInt(c.err)} = ${sesji(c.clip + c.err)}` : `${fmtInt(c.clip)} + ${fmtInt(c.err)} − ${fmtInt(c.both)} = ${sesji(c.union)}`,
      legend: add ? `na pasku ${fmtInt(c.clip + c.err)}, a różnych klocków ${fmtInt(c.union)}` : LEGEND.oba,
      caption: add
        ? 'Tryb „dodaj”: część wspólna jest na kwadracie raz, a na pasku dwa razy (przezroczysty kawałek na szczycie).'
        : 'Tryb „dodaj i odejmij”: każda sesja liczona raz, pasek zgadza się z wyróżnionymi klockami.',
    });
  },
  readouts(s): Readout[] {
    const c = s.counts;
    const bar = s.mode === 'dodaj' ? c.clip + c.err : c.union;
    return [
      { label: 'długość paska (sesje)', text: fmtInt(bar), value: bar, tag: 'lub', strong: true },
      { label: 'różne sesje z problemem (klocki)', text: fmtInt(c.union), value: c.union, tag: 'lub' },
      { label: 'sesje policzone dwa razy', text: fmtInt(s.mode === 'dodaj' ? c.both : 0), value: s.mode === 'dodaj' ? c.both : 0, tag: 'oba' },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = s.counts;
    const t = (label: string, n: number, tag: string) => ({ label, value: share(n), text: sz(share(n)), tag });
    if (s.mode === 'dodaj') {
      return [
        {
          result: t('suma szans', c.clip + c.err, 'lub'),
          expr: [t('szansa przycięcia', c.clip, 'przyciecie'), '+', t('szansa błędu', c.err, 'blad')],
          note: `Pole wyróżnionych klocków to ${sz(share(c.union))}. Suma jest większa o szansę obu (${sz(share(c.both))}).`,
        },
      ];
    }
    return [{ result: t('szansa (przycięcie lub błąd)', c.union, 'lub'), expr: [t('szansa przycięcia', c.clip, 'przyciecie'), '+', t('szansa błędu', c.err, 'blad'), '−', t('szansa obu', c.both, 'oba')] }];
  },
};

// ───────────────────────────── 2. mnożę odsetki ─────────────────────────────

export interface MulState {
  c: number;
  counts: Counts;
}

/** Iloczyn szans i liczba sesji „gdyby niezależne”. */
export const PRODUCT = share(DAY.clips) * share(DAY.errors);
export const PRODUCT_SESSIONS = PRODUCT * DAY.sessions;

const mulDemo: Demo<MulState> = {
  params: [{ id: 'c', label: 'Położenie prostokąta błędu', kind: 'slider', default: C_DATA, min: 0, max: C_MAX, step: 1, format: (v) => `kolumna ${fmtInt(v)}` }],
  intro: `Przycięć zawsze jest ${fmtInt(DAY.clips)}, błędów ${fmtInt(DAY.errors)}. Suwak przesuwa prostokąt błędów, więc zmienia tylko część wspólną. Pasek z prawej ma tu własną skalę: pełna długość to wszystkie błędy.`,
  init(env) {
    const v = env.params.c;
    const c = typeof v === 'number' ? Math.min(C_MAX, Math.max(0, Math.round(v))) : C_DATA;
    return { c, counts: layoutCounts(layoutAt(c)) };
  },
  view(s) {
    const k = s.counts;
    const all = k.err;
    const zProd = barTop(PRODUCT_SESSIONS, all);
    const zData = barTop(DAY.both, all);
    const x0 = BAR.x0 - 0.15;
    const x1 = BAR.x0 + BAR.w + 0.1;
    const markers: ActorSpec = {
      kind: 'lines',
      id: 'znaczniki',
      series: [
        { key: 'iloczyn', points: [[x0, 0.15, zProd], [x1, 0.15, zProd]], color: 'accent', width: 3, dashed: true, tags: ['iloczyn'] },
        { key: 'raport', points: [[x0, 0.15, zData], [x1, 0.15, zData]], color: 'ink', width: 2, tags: ['raport'] },
      ],
    };
    const labels: LabelItem[] = [
      { key: 'iloczyn', pos: [BAR_LABEL_X, 0.1, zProd], text: `iloczyn: ${fmtInt(PRODUCT_SESSIONS)}`, style: 'normal', color: 'accent', anchor: 'left', tags: ['iloczyn'], keepLit: true },
      { key: 'raport', pos: [BAR_LABEL_X, 0.1, zData], text: `raport: ${fmtInt(DAY.both)}`, style: 'normal', anchor: 'left', tags: ['raport'], keepLit: true },
      { key: 'gora', pos: [BAR_LABEL_X, 0.1, barTop(all, all)], text: `najwyżej ${fmtInt(all)}`, style: 'muted', anchor: 'left', keepLit: true },
    ];
    return buildScene({
      L: layoutAt(s.c),
      reveal: 'oba',
      camera: CAM_TRAP,
      emphasize: ['oba'],
      segments: [
        { key: 'pasek-a', n: k.both, color: 'orange', tags: ['oba'], info: `${sesji(k.both)} z oboma problemami` },
        { key: 'pasek-b', n: 0, color: 'blue', tags: ['oba'] },
        { key: 'pasek-granica', n: 0, color: 'accent', tags: ['oba'] },
      ],
      barAll: all,
      barHeader: `część wspólna, 0–${fmtInt(all)}`,
      barN: null,
      barTags: ['oba'],
      title: `część wspólna teraz: ${sesji(k.both)}`,
      extraLabels: labels,
      extraActors: [markers],
      caption: 'Pasek: część wspólna przy tym położeniu prostokąta. Przerywana kreska: iloczyn szans. Ciągła kreska: liczba z raportu.',
    });
  },
  readouts(s): Readout[] {
    const k = s.counts;
    const bd = bounds(share(k.clip), share(k.err));
    return [
      { label: 'część wspólna teraz', text: sesji(k.both), tag: 'oba', strong: true },
      { label: 'szansa obu teraz', text: sz(share(k.both)), value: share(k.both), tag: 'oba' },
      { label: 'iloczyn szans (gdyby niezależne)', text: fmtFixed(PRODUCT, 3), value: PRODUCT, tag: 'iloczyn' },
      { label: 'możliwy zakres szansy obu', text: `od ${sz(bd.andLo)} do ${sz(bd.andHi)}` },
    ];
  },
  formulas(s): LiveFormula[] {
    const k = s.counts;
    return [
      {
        result: { label: 'szansa obu', value: share(k.both), text: sz(share(k.both)), tag: 'oba' },
        expr: [
          { label: 'sesje z oboma problemami', value: k.both, text: fmtInt(k.both), tag: 'oba' },
          '/',
          { label: 'wszystkie sesje', value: k.all, text: fmtInt(k.all), tag: 'sesje' },
        ],
        note: `Iloczyn ${sz(share(k.clip))} × ${sz(share(k.err))} = ${fmtFixed(PRODUCT, 3)} nie zależy od położenia prostokąta — dane zależą.`,
      },
    ];
  },
};

// ───────────────────────────── 3. odsetki z różnych światów ─────────────────────────────

/** Sesje, które weszły do Tunelu (reszta nie mogła mieć przycięcia), i przycięcia: 30% z wejść. */
export const TUNNEL = { entered: 1500 };
export const ENTRY_SHARE = DAY.clips / DAY.sessions;
export const TUNNEL_CLIPS = Math.round(ENTRY_SHARE * TUNNEL.entered);

export interface DenomState {
  mode: 'wejscia' | 'sesje';
  clip: number;
}

const denomDemo: Demo<DenomState> = {
  params: [
    {
      id: 'mianownik',
      label: 'Mianownik',
      kind: 'choice',
      default: 'wejscia',
      options: [
        { value: 'wejscia', label: 'wejścia do Tunelu' },
        { value: 'sesje', label: 'wszystkie sesje' },
      ],
    },
  ],
  intro: `${sesji(DAY.sessions)}, z czego do Tunelu weszło ${fmtInt(TUNNEL.entered)}. Przycięcie ma ${fmtPct(ENTRY_SHARE)} wejść. Przełącz mianownik i zobacz, ile kwadratu zajmuje pas przycięcia.`,
  init(env) {
    const mode = env.params.mianownik === 'sesje' ? 'sesje' : 'wejscia';
    return { mode, clip: mode === 'sesje' ? TUNNEL_CLIPS : Math.round(ENTRY_SHARE * DAY.sessions) };
  },
  view(s) {
    const L = { clip: s.clip, c: 0, w: 0 };
    return buildScene({
      L,
      reveal: 'przyciecie',
      camera: CAM_TRAP,
      color: (_k, col, row) => (blockIndex(col, row) >= TUNNEL.entered ? 'neutral' : undefined),
      emphasize: ['przyciecie'],
      segments: [
        { key: 'pasek-a', n: s.clip, color: 'orange', tags: ['przyciecie'] },
        { key: 'pasek-b', n: 0, color: 'blue', tags: ['przyciecie'] },
        { key: 'pasek-granica', n: 0, color: 'accent', tags: ['przyciecie'] },
      ],
      barN: s.clip,
      barTags: ['przyciecie'],
      barDigits: 3,
      title: s.mode === 'wejscia' ? `${fmtPct(ENTRY_SHARE)} przyłożone do całego dnia: ${fmtInt(s.clip)} klocków` : `${fmtInt(s.clip)} przycięć z ${sesji(DAY.sessions)}`,
      legend: 'pomarańczowy: przycięcie · szary: sesja bez wejścia do Tunelu',
      caption:
        s.mode === 'wejscia'
          ? `Odsetek liczony od ${fmtInt(TUNNEL.entered)} wejść, a namalowany na ${fmtInt(DAY.sessions)} sesjach: pas jest za szeroki.`
          : `Te same przycięcia, liczone od wszystkich ${fmtInt(DAY.sessions)} sesji: pas jest węższy.`,
    });
  },
  readouts(s): Readout[] {
    return [
      { label: 'przycięcia w logu', text: fmtInt(TUNNEL_CLIPS), value: TUNNEL_CLIPS, tag: 'przyciecie' },
      { label: 'klocki w pasie na kwadracie', text: fmtInt(s.clip), value: s.clip, tag: 'przyciecie', strong: true },
      { label: 'szansa przycięcia wśród wejść do Tunelu', text: fmtFixed(TUNNEL_CLIPS / TUNNEL.entered, 3), value: TUNNEL_CLIPS / TUNNEL.entered },
      { label: 'szansa przycięcia wśród wszystkich sesji', text: fmtFixed(TUNNEL_CLIPS / DAY.sessions, 3), value: TUNNEL_CLIPS / DAY.sessions },
    ];
  },
  formulas(): LiveFormula[] {
    const term = (label: string, n: number, tag?: string) => ({ label, value: n, text: fmtInt(n), ...(tag ? { tag } : {}) });
    return [
      {
        result: { label: 'szansa przycięcia wśród wejść', value: TUNNEL_CLIPS / TUNNEL.entered, text: fmtFixed(TUNNEL_CLIPS / TUNNEL.entered, 3) },
        expr: [term('przycięcia', TUNNEL_CLIPS, 'przyciecie'), '/', term('wejścia do Tunelu', TUNNEL.entered)],
      },
      {
        result: { label: 'szansa przycięcia wśród sesji', value: TUNNEL_CLIPS / DAY.sessions, text: fmtFixed(TUNNEL_CLIPS / DAY.sessions, 3) },
        expr: [term('przycięcia', TUNNEL_CLIPS, 'przyciecie'), '/', term('wszystkie sesje', DAY.sessions, 'sesje')],
        note: 'Ten sam licznik, inny mianownik. Dodawać wolno tylko szanse liczone od tej samej całości.',
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const A = share(DAY.clips);
const B = share(DAY.errors);
if (COLS * ROWS !== DAY.sessions) throw new Error('Lekcja 2.3: kwadrat nie ma tylu klocków, ile sesji.');

export const traps: Trap[] = [
  {
    id: 'dodaje-odsetki',
    title: 'Dodaję odsetki',
    claim: `„${fmtPct(A)} przycięć i ${fmtPct(B)} błędów, więc ${fmtPct(A + B)} sesji miało jakiś problem.”`,
    body: `Dodawanie liczy każdą sesję z oboma problemami dwa razy: raz wśród przycięć, raz wśród błędów. W raporcie takich sesji było ${fmtInt(DATA.both)}, więc suma ${fmtInt(DATA.clip)} + ${fmtInt(DATA.err)} = ${fmtInt(DATA.clip + DATA.err)} jest o ${fmtInt(DATA.both)} za duża: różnych sesji z problemem jest ${fmtInt(DATA.union)}.\n\nSamo dodawanie jest uczciwe tylko dla zdarzeń rozłącznych. A przy wielu zdarzeniach naraz psuje się jeszcze bardziej: suma szans potrafi przekroczyć 1, choć żadna szansa nie może.`,
    watch: `Przełączaj tryb liczenia. W trybie „dodaj” część wspólna ma kolor obwódki, a na szczycie paska stoi drugi raz (przezroczysty kawałek): pasek pokazuje ${sesji(DATA.clip + DATA.err)}, choć wyróżnionych klocków jest ${fmtInt(DATA.union)}. W trybie „dodaj i odejmij” kawałek znika i pasek zgadza się z klockami.`,
    demo: addDemo,
    fix: { lessonId: '2.6', text: 'co najmniej raz: dlaczego dodawanie szans zawodzi przy wielu powtórzeniach' },
  },
  {
    id: 'mnozy-odsetki',
    title: 'Mnożę odsetki',
    claim: `„Oba problemy miało ${sz(A)} × ${sz(B)} = ${fmtFixed(PRODUCT, 3)}, czyli ${fmtPct(PRODUCT, 1)} sesji.”`,
    body: `Iloczyn szans działa tylko dla zdarzeń niezależnych, czyli takich, w których jedno nic nie mówi o drugim ([[niezależność]]). Tu oba problemy miało ${fmtPct(share(DATA.both))} sesji, a nie ${fmtPct(PRODUCT, 1)}. Błędy częściej trafiają sesje z przycięciem: wśród nich błąd ma ${fmtPct(DATA.both / DATA.clip, 1)} sesji, a wśród wszystkich ${fmtPct(B)}.\n\nZ samych dwóch odsetków wynika tylko przedział: część wspólna ma od 0 do ${sesji(Math.min(DATA.clip, DATA.err))}. Iloczyn to jeden punkt tego przedziału. Gdzie naprawdę leży część wspólna, mówią dopiero dane.`,
    watch: `Przesuwaj prostokąt. Pasek z prawej ma tu własną skalę: pełna długość to ${sesji(DATA.err)}, czyli wszystkie błędy. Część wspólna jeździ od 0 do ${fmtInt(DATA.err)}. Przerywana kreska iloczynu (${fmtInt(PRODUCT_SESSIONS)}) stoi w miejscu, a raport mówi ${fmtInt(DATA.both)}.`,
    demo: mulDemo,
    fix: { lessonId: '2.4', text: 'niezależność: kiedy wolno mnożyć szanse' },
  },
  {
    id: 'rozne-mianowniki',
    title: 'Odsetki z różnych światów',
    claim: `„Przycięcie ma ${fmtPct(ENTRY_SHARE)} wejść do Tunelu, błąd ${fmtPct(B)} sesji — dodam.”`,
    body: `Te dwa odsetki liczono od różnych całości. ${fmtPct(ENTRY_SHARE)} przycięć to ${fmtInt(TUNNEL_CLIPS)} z ${fmtInt(TUNNEL.entered)} sesji, które weszły do Tunelu; pozostałe ${fmtInt(DAY.sessions - TUNNEL.entered)} w ogóle do niego nie weszły. Wśród wszystkich sesji przycięcie ma ${fmtInt(TUNNEL_CLIPS)} / ${fmtInt(DAY.sessions)} = ${fmtFixed(TUNNEL_CLIPS / DAY.sessions, 3)}, czyli ${fmtPct(TUNNEL_CLIPS / DAY.sessions, 1)}.\n\nZanim dodasz albo odejmiesz szanse, sprowadź je do tej samej całości — do tego samego kwadratu.`,
    watch: `Przełączaj mianownik. W trybie „wejścia do Tunelu” pas zajmuje ${fmtPct(ENTRY_SHARE)} kwadratu, czyli ${fmtInt(Math.round(ENTRY_SHARE * DAY.sessions))} klocków — tak wygląda odsetek z wejść przyłożony do całego dnia. W trybie „wszystkie sesje” pas zwęża się do ${fmtInt(TUNNEL_CLIPS)} klocków, czyli ${fmtPct(TUNNEL_CLIPS / DAY.sessions, 1)}. Szare klocki z prawej to sesje bez wejścia do Tunelu.`,
    demo: denomDemo,
    fix: { lessonId: '1.12', text: 'procent z wiersza czy z kolumny: od jakiej całości liczony jest odsetek' },
  },
];
