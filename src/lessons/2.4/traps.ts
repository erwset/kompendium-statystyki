/**
 * Lekcja 2.4 — pułapki („kiedy to kłamie”), każda z własnym pokazem na płaskim kwadracie jednostkowym:
 *   1. kierunek warunku         — „70% awarii na mocnym” to nie „70% sesji na mocnym ma awarię”,
 *   2. mnożenie zależnych       — iloczyn szans kontra prawdziwa szansa „i”,
 *   3. ukryty warunek           — dane tylko z Warsztatu udają cały świat (zapowiedź obciążeń doboru).
 * Liczby: świat domyślny ze src/world (tryb dokładny), suwaki zmieniają jego ustawienia.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { CRASH_CHANCE, HARDWARE_SHARES_TWO } from '../../world';
import { BASE, CHANCE_STEP, SHARE_SLIDER, countsOf, drawWorld, twoClassConfig, type Counts, type World } from './model';
import { crashBar, flatCamera, flatHardwareSquare, flatRect, fx, fy, krotnie, p3, pct, sesji } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const cnt = (label: string, value: number, tag?: string) => ({ label, value, text: fmtInt(value), ...(tag ? { tag } : {}) });
const shr = (label: string, value: number, tag?: string) => ({ label, value, text: p3(value), ...(tag ? { tag } : {}) });

const W0 = BASE.weak / BASE.n;
const RW0 = BASE.crashWeak / BASE.weak;
const RS0 = BASE.crashStrong / BASE.strong;

// ───────────────────────────── 1. kierunek warunku ─────────────────────────────

export interface DirectionState {
  strongShare: number;
  world: World;
}

const directionDemo: Demo<DirectionState> = {
  params: [
    {
      id: 'mocny',
      label: 'Udział mocnego sprzętu wśród sesji',
      kind: 'slider',
      default: 1 - HARDWARE_SHARES_TWO[0],
      min: 1 - SHARE_SLIDER.max,
      max: 1 - SHARE_SLIDER.min,
      step: SHARE_SLIDER.step,
      format: (v) => pct(v),
      help: `Szanse awarii w grupach są stałe: ${pct(CRASH_CHANCE[0])} na słabym, ${pct(CRASH_CHANCE[2])} na mocnym sprzęcie.`,
    },
  ],
  intro: `${sesji(BASE.n)}. Szansa awarii zależy tylko od sprzętu: ${pct(CRASH_CHANCE[0])} na słabym, ${pct(CRASH_CHANCE[2])} na mocnym. Suwak zmienia wyłącznie to, ile jest mocnego sprzętu.`,
  init(env) {
    const strongShare = num(env.params.mocny, 1 - HARDWARE_SHARES_TWO[0]);
    return { strongShare, world: drawWorld(env, twoClassConfig(Number((1 - strongShare).toFixed(2)), CRASH_CHANCE[0], CRASH_CHANCE[2])) };
  },
  view(s) {
    const c = countsOf(s.world);
    const u = c.weak / c.n;
    const sq = flatHardwareSquare(u, c.crashWeak / c.weak, c.crashStrong / c.strong, [`słaby: ${fmtInt(c.weak)}`, `mocny: ${fmtInt(c.strong)}`]);
    const bar = crashBar(c.crashWeak, c.crashStrong);
    return {
      camera: flatCamera(1.5, 16.6),
      actors: [...sq.actors, ...bar.actors, { kind: 'labels', id: 'podpisy', items: [...sq.labels, ...bar.labels] }],
      caption: 'Wysokość pomarańczowego w pasie mocnego sprzętu: szansa awarii pod warunkiem mocnego sprzętu. Słupek z prawej: jaką część wszystkich awarii zbiera każda grupa — szansa sprzętu pod warunkiem awarii.',
    };
  },
  readouts(s): Readout[] {
    const c = countsOf(s.world);
    return [
      { label: 'udział mocnego sprzętu wśród sesji', text: pct(c.strong / c.n), value: c.strong / c.n, tag: 'mocny' },
      { label: 'szansa awarii pod warunkiem mocnego sprzętu', text: p3(c.crashStrong / c.strong), value: c.crashStrong / c.strong, tag: 'awaria-mocny', strong: true },
      { label: 'szansa mocnego sprzętu pod warunkiem awarii', text: p3(c.crashStrong / c.crash), value: c.crashStrong / c.crash, tag: 'awaria-mocny', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = countsOf(s.world);
    return [
      { result: shr('szansa awarii pod warunkiem mocnego sprzętu', c.crashStrong / c.strong, 'awaria-mocny'), expr: [cnt('sesje (awaria i mocny)', c.crashStrong, 'awaria-mocny'), '/', cnt('sesje na mocnym sprzęcie', c.strong, 'mocny')] },
      {
        result: shr('szansa mocnego sprzętu pod warunkiem awarii', c.crashStrong / c.crash, 'awaria-mocny'),
        expr: [cnt('sesje (awaria i mocny)', c.crashStrong, 'awaria-mocny'), '/', cnt('sesje z awarią', c.crash, 'awaria')],
        note: 'Ten sam licznik, inny mianownik. Pierwsza liczba nie zależy od suwaka, druga — tak.',
      },
    ];
  },
};

// ───────────────────────────── 2. mnożenie szans zdarzeń zależnych ─────────────────────────────

export interface ProductState {
  crashWeak: number;
  world: World;
}

/** Najwyższa szansa awarii na słabym sprzęcie w pokazie. */
const PRODUCT_MAX = 0.6;

/** Podpisy z lewej strony kwadratu: prawdziwe „i” i iloczyn, rozsunięte, gdy leżą blisko. */
function productLabels(c: Counts): LabelItem[] {
  const level = c.crash / c.n;
  const rW = c.crashWeak / c.weak;
  const real = c.crashWeak / c.n;
  const prod = level * (c.weak / c.n);
  const x = fx(0) - 0.15;
  if (c.crashWeak * c.n === c.crash * c.weak) {
    return [{ key: 'i', pos: [x, fy(rW), 0.2], text: `iloczyn = „i”: ${p3(real)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['awaria-slaby'] }];
  }
  let yReal = fy(rW);
  let yProd = fy(level);
  const gap = 0.55;
  if (Math.abs(yReal - yProd) < gap) {
    const mid = (yReal + yProd) / 2;
    const realUp = yReal >= yProd;
    yReal = mid + (realUp ? gap / 2 : -gap / 2);
    yProd = mid + (realUp ? -gap / 2 : gap / 2);
  }
  return [
    { key: 'i', pos: [x, yReal, 0.2], text: `prawdziwe „i”: ${p3(real)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['awaria-slaby'] },
    { key: 'iloczyn', pos: [x, yProd, 0.2], text: `iloczyn: ${fmtNum(prod, 4)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['iloczyn'] },
  ];
}

const productDemo: Demo<ProductState> = {
  params: [
    {
      id: 'awariaSlaby',
      label: 'Szansa awarii na słabym sprzęcie',
      kind: 'slider',
      default: CRASH_CHANCE[0],
      min: 0,
      max: PRODUCT_MAX,
      step: CHANCE_STEP,
      format: (v) => pct(v),
      help: `Mocny sprzęt psuje się zawsze w ${pct(CRASH_CHANCE[2])} sesji; słaby sprzęt to ${pct(W0)} sesji.`,
    },
  ],
  intro: `${sesji(BASE.n)}, ${pct(W0)} na słabym sprzęcie. Suwak zmienia, jak często psuje się słaby sprzęt. Pokaz zestawia prawdziwą szansę „awaria i słaby sprzęt” z iloczynem szansa awarii × szansa słabego sprzętu.`,
  init(env) {
    const crashWeak = num(env.params.awariaSlaby, CRASH_CHANCE[0]);
    return { crashWeak, world: drawWorld(env, twoClassConfig(W0, crashWeak, CRASH_CHANCE[2])) };
  },
  view(s) {
    const c = countsOf(s.world);
    const u = c.weak / c.n;
    const level = c.crash / c.n;
    const sq = flatHardwareSquare(u, c.crashWeak / c.weak, c.crashStrong / c.strong, [`słaby: ${fmtInt(c.weak)}`, `mocny: ${fmtInt(c.strong)}`]);
    // podpisy wysokości w wąskim pasie zastępują podpisy z lewej strony kwadratu
    const labels = sq.labels.filter((l) => l.key !== 'wys-slaby');
    const actors: ActorSpec[] = [
      ...sq.actors,
      flatRect('iloczyn', 0, u, 0, level, 'accent', 0.22, 0.04, ['iloczyn'], true),
      {
        kind: 'lines',
        id: 'poziom',
        series: [
          {
            key: 'poziom',
            points: [
              [fx(0), fy(level), 0.06],
              [fx(1), fy(level), 0.06],
            ],
            color: 'accent',
            width: 2,
            dashed: true,
            tags: ['iloczyn'],
          },
        ],
      },
      { kind: 'labels', id: 'podpisy', items: [...labels, ...productLabels(c)] },
    ];
    return {
      camera: flatCamera(-1.6, 15),
      actors,
      caption: `Pomarańczowe w lewym pasie: prawdziwa szansa „awaria i słaby sprzęt”. Fioletowa ramka: iloczyn — tyle byłoby, gdyby słaby sprzęt psuł się tak często jak przeciętna sesja (przerywana linia, ${p3(level)}).`,
    };
  },
  readouts(s): Readout[] {
    const c = countsOf(s.world);
    const real = c.crashWeak / c.n;
    const prod = (c.crash / c.n) * (c.weak / c.n);
    const out: Readout[] = [
      { label: 'prawdziwa szansa (awaria i słaby sprzęt)', text: p3(real), value: real, tag: 'awaria-slaby', strong: true },
      { label: 'iloczyn: szansa awarii × szansa słabego sprzętu', text: fmtNum(prod, 4), value: prod, tag: 'iloczyn', strong: true },
    ];
    if (prod > 0 && real > 0) out.push({ label: 'prawdziwe „i” / iloczyn', text: fmtNum(real / prod, 2), value: real / prod });
    return out;
  },
  formulas(s): LiveFormula[] {
    const c = countsOf(s.world);
    const pA = c.crash / c.n;
    const pB = c.weak / c.n;
    return [
      { result: shr('prawdziwa szansa (awaria i słaby sprzęt)', c.crashWeak / c.n, 'awaria-slaby'), expr: [cnt('sesje (awaria i słaby)', c.crashWeak, 'awaria-slaby'), '/', cnt('wszystkie sesje', c.n)] },
      {
        result: { label: 'iloczyn szans', value: pA * pB, text: fmtNum(pA * pB, 4), tag: 'iloczyn' },
        expr: [shr('szansa awarii', pA), '×', shr('szansa słabego sprzętu', pB, 'slaby')],
        note: 'Iloczyn zgadza się z prawdziwym „i” tylko wtedy, gdy słaby sprzęt psuje się tak samo często jak mocny.',
      },
      {
        result: shr('poprawnie: szansa (awaria i słaby sprzęt)', pB * (c.crashWeak / c.weak), 'awaria-slaby'),
        expr: [shr('szansa słabego sprzętu', pB, 'slaby'), '×', shr('szansa awarii pod warunkiem słabego sprzętu', c.crashWeak / c.weak, 'awaria-slaby')],
        note: 'Drugi czynnik liczony w świecie zawężonym przez pierwszy — tak mnożenie działa zawsze.',
      },
    ];
  },
};

// ───────────────────────────── 3. ukryty warunek ─────────────────────────────

export type Seen = 'wszystkie' | 'galeria' | 'warsztat';

export interface HiddenState {
  seen: Seen;
  world: World;
}

const SEEN_OPTIONS: Array<{ value: Seen; label: string }> = [
  { value: 'wszystkie', label: 'logi wszystkich sesji' },
  { value: 'galeria', label: 'tylko logi modułu Galerii' },
  { value: 'warsztat', label: 'tylko logi modułu Warsztatu' },
];

/** Ile sesji widać w danych przy danym źródle logów. */
export function visibleCount(c: Counts, seen: Seen): number {
  return seen === 'wszystkie' ? c.n : seen === 'galeria' ? c.gallery : c.workshop;
}

const hiddenDemo: Demo<HiddenState> = {
  params: [{ id: 'widzimy', label: 'Skąd pochodzą dane', kind: 'choice', default: 'wszystkie', options: SEEN_OPTIONS }],
  intro: `Lejek z lekcji: ${sesji(BASE.n)}, z nich ${fmtInt(BASE.gallery)} weszło do Galerii, ${fmtInt(BASE.workshop)} dotarło do Warsztatu, ${fmtInt(BASE.task)} ukończyło zadanie. Przełącznik zmienia tylko to, czyje logi trafiają do naszej tabeli.`,
  init(env) {
    const v = env.params.widzimy;
    return { seen: v === 'galeria' || v === 'warsztat' ? v : 'wszystkie', world: drawWorld(env) };
  },
  view(s) {
    const c = countsOf(s.world);
    const g = c.gallery / c.n;
    const wk = c.workshop / c.gallery;
    const tk = g * (c.task / c.workshop);
    const vis = (region: Seen[]): boolean => region.includes(s.seen);
    const op = (on: boolean): number => (on ? 0.85 : 0.1);
    const all: Seen[] = ['wszystkie'];
    const gal: Seen[] = ['wszystkie', 'galeria'];
    const work: Seen[] = ['wszystkie', 'galeria', 'warsztat'];
    const actors: ActorSpec[] = [
      flatRect('poza-galeria', g, 1, 0, 1, 'neutral', op(vis(all)), 0, ['poza-galeria'], true),
      flatRect('tylko-galeria', 0, g, wk, 1, 'blueSoft', op(vis(gal)), 0, ['tylko-galeria'], true),
      flatRect('warsztat', tk, g, 0, wk, 'blue', op(vis(work)), 0, ['warsztat-bez-zadania'], true),
      flatRect('zadanie', 0, tk, 0, wk, 'orange', op(vis(work)), 0, ['zadanie'], true),
    ];
    const label = (key: string, u: number, v: number, text: string, on: boolean, tag: string): LabelItem => ({
      key,
      pos: [fx(u), fy(v), 0.2],
      text,
      style: on ? 'title' : 'muted',
      tags: [tag],
    });
    const visible = visibleCount(c, s.seen);
    const labels: LabelItem[] = [
      label('poza', g + (1 - g) / 2, 0.5, `poza Galerią: ${fmtInt(c.n - c.gallery)}`, vis(all), 'poza-galeria'),
      label('galeria', g / 2, wk + (1 - wk) / 2, `tylko Galeria: ${fmtInt(c.gallery - c.workshop)}`, vis(gal), 'tylko-galeria'),
      // dwa podpisy w dolnym rzędzie stoją na różnych wysokościach — dłuższy nie wejdzie na krótszy
      // „bez zadania”, nie „Warsztat bez zadania”: dłuższy napis wychodził poza swój prostokąt (Warsztat nazywa podpis sceny)
      label('warsztat', tk + (g - tk) / 2, wk * 0.3, `bez zadania: ${fmtInt(c.workshop - c.task)}`, vis(work), 'warsztat-bez-zadania'),
      label('zadanie', tk / 2, wk * 0.7, `zadanie: ${fmtInt(c.task)}`, true, 'zadanie'),
      { key: 'widac', pos: [fx(0), fy(1) + 0.2, 0.2], text: `w danych: ${sesji(visible)} z ${fmtInt(c.n)}`, style: 'title', anchor: 'left', tags: ['widoczne'] },
    ];
    actors.push({ kind: 'labels', id: 'podpisy', items: labels });
    return {
      camera: { ...flatCamera(0, 12.4), viewHeight: 10.6 },
      actors,
      caption: 'Kolorowe pola: sesje, które są w danych. Wyblakłe: sesje, które istnieją, ale do tabeli nie trafiły. Dolna część pasa Galerii to sesje, które dotarły do Warsztatu: pomarańczowe ukończyły zadanie, niebieskie — nie.',
    };
  },
  readouts(s): Readout[] {
    const c = countsOf(s.world);
    const visible = visibleCount(c, s.seen);
    return [
      { label: 'sesje w danych', text: `${fmtInt(visible)} z ${fmtInt(c.n)}`, tag: 'widoczne' },
      { label: 'częstość ukończenia zadania w widocznych danych', text: p3(c.task / visible), value: c.task / visible, tag: 'zadanie', strong: true },
      { label: 'szansa ukończenia zadania w całym świecie', text: p3(c.task / c.n), value: c.task / c.n, tag: 'zadanie', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = countsOf(s.world);
    const visible = visibleCount(c, s.seen);
    return [
      { result: shr('częstość w widocznych danych', c.task / visible, 'zadanie'), expr: [cnt('sesje z ukończonym zadaniem', c.task, 'zadanie'), '/', cnt('sesje w danych', visible, 'widoczne')] },
      {
        result: shr('w całym świecie', c.task / c.n, 'zadanie'),
        expr: [cnt('sesje z ukończonym zadaniem', c.task, 'zadanie'), '/', cnt('wszystkie sesje', c.n)],
        note: 'Licznik w obu wzorach ten sam — każda sesja z ukończonym zadaniem przeszła przez Galerię i Warsztat. Różni się tylko mianownik, czyli to, kogo widzimy.',
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const B = BASE;
const shareStrongOfCrash = B.crashStrong / B.crash;
const product = (B.crash / B.n) * (B.weak / B.n);
const funnelProduct = (B.gallery / B.n) * (B.task / B.n);

export const traps: Trap[] = [
  {
    id: 'kierunek-warunku',
    title: 'Kierunek warunku',
    claim: `„${pct(shareStrongOfCrash)} awarii pochodzi z mocnego sprzętu. Czyli na mocnym sprzęcie awaria zdarza się w ${pct(shareStrongOfCrash)} sesji.”`,
    body: `To dwie różne liczby, bo mają różne mianowniki. „${pct(shareStrongOfCrash)} awarii jest na mocnym sprzęcie” to szansa mocnego sprzętu pod warunkiem awarii: ${fmtInt(B.crashStrong)} / ${fmtInt(B.crash)} = ${p3(shareStrongOfCrash)} — dzielimy przez sesje z awarią. „Na mocnym sprzęcie awaria zdarza się w tylu a tylu procentach sesji” to szansa awarii pod warunkiem mocnego sprzętu: ${fmtInt(B.crashStrong)} / ${fmtInt(B.strong)} = ${p3(RS0)} — dzielimy przez sesje na mocnym sprzęcie.\n\nPierwsza liczba zależy od tego, ile jest mocnego sprzętu. Gdy mocny sprzęt to ${pct(B.strong / B.n)} sesji, zbiera większość awarii, nawet psując się rzadziej. Druga liczba mówi o samym sprzęcie i od jego udziału nie zależy.\n\nZanim zaczniesz wyciągać wnioski z procentu, zapytaj: przez co ktoś podzielił? To samo pytanie stoi w środku wzoru Bayesa.`,
    watch: `Przesuwaj suwak udziału mocnego sprzętu. Pomarańczowe w pasie mocnego sprzętu zawsze sięga tej samej wysokości (${p3(RS0)}) — szansa awarii pod warunkiem mocnego sprzętu się nie zmienia. Zmienia się tylko to, jaką część wszystkich awarii zbiera mocny sprzęt (słupek z prawej).`,
    demo: directionDemo,
    fix: { lessonId: '2.7', text: 'wzór Bayesa: jak przejść od szansy w jednym kierunku warunku do drugiego' },
  },
  {
    id: 'mnozenie-zaleznych',
    title: 'Mnożenie szans zdarzeń zależnych',
    claim: `„Awaria zdarza się w ${pct(B.crash / B.n)} sesji, a na słabym sprzęcie działa ${pct(B.weak / B.n)} sesji. Szansa, że sesja ma i awarię, i słaby sprzęt, to więc ${p3(B.crash / B.n)} × ${p3(B.weak / B.n)} = ${p3(product)}.”`,
    body: `Mnożenie samych szans działa tylko dla zdarzeń [[niezależność|niezależnych]]. Awaria zależy od sprzętu: wśród słabych psuje się ${pct(RW0)} sesji, w całym świecie ${pct(B.crash / B.n)}. Iloczyn ${p3(B.crash / B.n)} × ${p3(B.weak / B.n)} = ${p3(product)} zakłada, że słaby sprzęt psuje się tak często jak przeciętna sesja, i daje ${sesji(Math.round(product * B.n))} zamiast prawdziwych ${fmtInt(B.crashWeak)} — ${krotnie(B.crashWeak / B.n / product)} za mało.\n\nPoprawny wzór na „i” działa zawsze: szansa (awaria i słaby sprzęt) = szansa słabego sprzętu × szansa awarii pod warunkiem słabego sprzętu = ${p3(B.weak / B.n)} × ${p3(RW0)} = ${p3(B.crashWeak / B.n)}. To ten sam łańcuch co w lejku: drugi czynnik liczymy w świecie zawężonym przez pierwszy.\n\nTen sam błąd w lejku: ${pct(B.gallery / B.n)} sesji wchodzi do Galerii, a ${pct(B.task / B.n)} kończy zadanie. Iloczyn ${p3(B.gallery / B.n)} × ${p3(B.task / B.n)} = ${p3(funnelProduct)} sugerowałby, że tylko taka część sesji była w Galerii i ukończyła zadanie. Prawdziwa szansa to ${p3(B.task / B.n)}: zadanie kończą wyłącznie sesje, które były w Galerii.`,
    watch: `Przesuwaj szansę awarii na słabym sprzęcie. Fioletowa ramka w lewym pasie to iloczyn (szansa awarii × szansa słabego sprzętu), pomarańczowe pole — prawdziwa szansa „i”. Pokrywają się w jednym ustawieniu: gdy słaby sprzęt psuje się tak samo często jak mocny, czyli w ${pct(RS0)} sesji.`,
    demo: productDemo,
    fix: { lessonId: '2.5', text: 'prawdopodobieństwo całkowite: szansa w każdej grupie razy udział grupy' },
  },
  {
    id: 'ukryty-warunek',
    title: 'Ukryty warunek: wśród tych, których widzimy',
    claim: `„W logach modułu Warsztatu ${pct(B.task / B.workshop)} sesji kończy zadanie. Czyli zadanie kończy ${pct(B.task / B.workshop)} wszystkich sesji.”`,
    body: `Logi Warsztatu zawierają tylko sesje, które do Warsztatu dotarły. Liczba ${p3(B.task / B.workshop)} jest więc szansą warunkową: szansą ukończenia zadania pod warunkiem dotarcia do Warsztatu (${fmtInt(B.task)} / ${fmtInt(B.workshop)}). Warunek nie jest nigdzie zapisany — siedzi w tym, skąd pochodzą dane.\n\nW całym świecie zadanie kończy ${fmtInt(B.task)} z ${sesji(B.n)}: ${p3(B.task / B.n)}, czyli ${krotnie(B.n / B.workshop)} mniej. Brakujące ${sesji(B.n - B.workshop)} nie zniknęły — po prostu nie dotarły tam, gdzie mierzymy.\n\nKażdy zbiór danych ma swój ukryty warunek: „wśród sesji, które wysłały logi”, „wśród użytkowników, którzy odpowiedzieli na ankietę”, „wśród sesji, które nie skończyły się awarią”. Gdy ten warunek wiąże się z mierzoną cechą, wynik jest przesunięty. To [[obciążenie doboru]] (selection bias).`,
    watch: `Zmieniaj źródło danych. Wyblakłe pola to sesje, których w tabeli nie ma. [[częstość|Częstość]] (relative frequency) ukończenia zadania w widocznych danych rośnie z ${p3(B.task / B.n)} do ${p3(B.task / B.workshop)}, choć w świecie nic się nie zmieniło — zmienił się tylko mianownik.`,
    demo: hiddenDemo,
    fix: { lessonId: '5.12', text: 'obciążenia doboru: przeżywalność, samodobór, utrata logów przy awarii' },
  },
];

