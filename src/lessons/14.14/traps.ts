import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import { DEFAULT_CHURN_MODEL } from '../../world/players';
import { DEFAULT_OPTS, GRID, PAYER_SD, SEC_PER_MIN, col, dropOrder, labelOf, studyOf, type Opts, type Study } from './model';
import { WIDE, fLam, pathScene } from './scene';

/** Udział płacących, na który pułapka każe przesunąć suwak. */
const MORE = 0.3;
const entryOf = (s: Study, id: string): number => s.entry[col(s, id)];
/** Miejsce cechy w kolejności wchodzenia do modelu (1 = pierwsza). */
const placeOf = (s: Study, id: string): number => s.order.indexOf(col(s, id)) + 1;
const orderText = (s: Study): string => [...dropOrder(s)].reverse().map((j) => labelOf(s.data.ids[j])).join(' → ');

// ── pułapka 1: „lasso wyrzuciło płacących, więc płacenie nie wpływa” ──
const payerOpts = (env: Env): Opts => ({ ...DEFAULT_OPTS, payer: Number(env.params.platacy) / 100 });
const payerDemo: Demo<{ key: string }> = {
  params: [{ id: 'platacy', label: 'udział płacących', kind: 'slider', default: DEFAULT_OPTS.payer * 100, min: 1, max: 50, step: 0.5, format: (v) => `${fmtNum(v, 1)}%` }],
  init: (env) => ({ key: String(env.params.platacy) }),
  view: (_d, env) => pathScene({
    study: studyOf(env, payerOpts(env)), layout: WIDE, penalty: 'lasso', idx: 0, reveal: GRID - 1, handle: false, focus: ['platacy'],
    caption: 'Linia płacących jest grubsza. Im bardziej w lewo wchodzi do modelu, tym więcej wnosi.',
  }),
  readouts: (_d, env): Readout[] => {
    const s = studyOf(env, payerOpts(env)), ref = studyOf(env, DEFAULT_OPTS);
    return [
      { label: 'płacący w próbie', text: `${fmtInt(s.data.payers)} z ${fmtInt(s.data.n)} (${fmtPct(s.data.payers / s.data.n, 1)})`, value: s.data.payers, strong: true },
      { label: 'kara, przy której płacący wchodzą do modelu', text: `λ ≈ ${fLam(entryOf(s, 'platacy'))}`, value: entryOf(s, 'platacy') },
      { label: 'miejsce w kolejności wchodzenia', text: `${fmtInt(placeOf(s, 'platacy'))} z ${fmtInt(s.data.ids.length)}`, value: placeOf(s, 'platacy') },
      { label: `dla porównania przy ${fmtPct(DEFAULT_OPTS.payer, 1)} płacących`, text: `λ ≈ ${fLam(entryOf(ref, 'platacy'))}, miejsce ${fmtInt(placeOf(ref, 'platacy'))}`, value: entryOf(ref, 'platacy') },
    ];
  },
};

// ── pułapka 2: „bez standaryzacji też zadziała” ──
const scaleOpts = (env: Env): Opts => ({ ...DEFAULT_OPTS, standardize: env.params.standaryzacja !== false, seconds: env.params.sekundy === true });
const scaleDemo: Demo<{ key: string }> = {
  params: [
    { id: 'standaryzacja', label: 'standaryzacja', kind: 'toggle', default: true },
    { id: 'sekundy', label: 'długość sesji w sekundach', kind: 'toggle', default: false },
  ],
  init: (env) => ({ key: JSON.stringify(scaleOpts(env)) }),
  view: (_d, env) => pathScene({
    study: studyOf(env, scaleOpts(env)), layout: WIDE, penalty: 'lasso', idx: 0, reveal: GRID - 1, handle: false, focus: ['sesja'],
    caption: 'Linia długości sesji jest grubsza. Współczynniki rysujemy na 1 odchylenie cechy, ale kara działa na te, które widzi model.',
  }),
  readouts: (_d, env): Readout[] => {
    const s = studyOf(env, scaleOpts(env)), ref = studyOf(env, DEFAULT_OPTS), same = orderText(s) === orderText(ref);
    return [
      { label: 'kolejność wchodzenia do modelu', text: orderText(s), strong: true },
      { label: 'kolejność ze standaryzacją (wzorzec)', text: orderText(ref) },
      { label: 'długość sesji', text: `miejsce ${fmtInt(placeOf(s, 'sesja'))}, λ ≈ ${fLam(entryOf(s, 'sesja'))}`, value: entryOf(s, 'sesja') },
      { label: 'zgodność ze wzorcem', text: same ? 'ta sama kolejność' : 'kolejność inna niż po standaryzacji' },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'platacy-lasso', title: 'Zero w lasso to nie brak wpływu',
    claim: '„Lasso wyrzuciło „płacący”, więc płacenie nie wpływa na odejście.”',
    body: `Zero w lasso znaczy „ta cecha mało dodaje do pozostałych w tej próbie”. Płacących jest kilka procent, więc kolumna 0/1 ma małe odchylenie (około ${fmtFixed(PAYER_SD, 2)}), a po standaryzacji jej współczynnik na jedno odchylenie jest mały (około ${fmtNum(DEFAULT_CHURN_MODEL.payer)} × ${fmtFixed(PAYER_SD, 2)}), choć bycie płacącym obniża logarytm kursu odejścia aż o ${fmtNum(-DEFAULT_CHURN_MODEL.payer)}, bardziej niż słaby sprzęt go podnosi (${fmtSigned(DEFAULT_CHURN_MODEL.weakHardware, 1)}). Cechy rzadkie, słabe albo powielone przez inne wypadają pierwsze. Współczynnik z modelu predykcyjnego nie jest przy tym efektem przyczynowym (lekcja 11.5).`,
    watch: `Przesuń „udział płacących” z ${fmtPct(DEFAULT_OPTS.payer, 1)} na ${fmtPct(MORE)}. Linia płacących wchodzi do modelu przy większej karze, czyli dużo wcześniej, choć jej prawdziwy wpływ się nie zmienił. Patrz na odczyty „kara, przy której płacący wchodzą” i „miejsce”.`,
    demo: payerDemo,
    fix: { lessonId: '9.4', text: 'Wpływ cechy przy ustalonych pozostałych' },
  },
  {
    id: 'bez-standaryzacji', title: 'Kara zależy od jednostek',
    claim: '„Bez standaryzacji też zadziała: kara to kara.”',
    body: `Kara liczy wielkość współczynnika, a ta zależy od jednostki cechy. Długość sesji w sekundach ma współczynnik ${fmtInt(SEC_PER_MIN)} razy mniejszy niż w minutach, więc kara prawie jej nie dotyka, a cechy 0/1 (słaby sprzęt, płacący) mają współczynniki duże i dostają karę z całą siłą. Standaryzacja sprowadza wszystkie cechy do jednej miary: o ile zmienia się wynik, gdy cecha wzrośnie o jedno odchylenie. Ten sam problem miała odległość w grupowaniu k-średnich.`,
    watch: 'Wyłącz „standaryzacja”, a potem włącz „długość sesji w sekundach”. Porównaj odczyt „kolejność wchodzenia do modelu” ze wzorcem ze standaryzacją: kolejność się przestawia, bo kara inaczej mierzy cechy.',
    demo: scaleDemo,
    fix: { lessonId: '1.9', text: 'Standaryzacja' },
  },
];

