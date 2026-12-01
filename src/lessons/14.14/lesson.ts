/**
 * 14.14 — Regularyzacja (pogłębienie, scena płaska): które z siedmiu cech modelu odejść naprawdę coś wnoszą.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import type { Penalty } from '../../stats/predict';
import { DEFAULT_CHURN_MODEL } from '../../world/players';
import {
  B_SESJA, B_TELEP, BASE_IDS, DEFAULT_SEED_X, FOLDS, GRID, IDX_DEFAULT, LAM_HAND, RATIO, col, dropOrder, labelOf, lambdaAt, lassoShrink, pathOf, ridgeShrink,
  PAYER_SD, quickLmax, stepNo, studyOf, twinFirst, twinSecond, type Study,
} from './model';
import { fCoef, fLam, fLoss, calcScene, coefTable, fade, pathScene, TALL, type CalcBar } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza (0 przed pierwszym krokiem, potem numer kroku) i λmax tego losowania. */
export interface State { phase: number; lmax: number }
export const PARAM_KARA = 'kara', PARAM_METODA = 'metoda', PARAM_PRAWDA = 'prawda';
export const PREDICT_ZERO = '14.14-p-zero', PREDICT_ORDER = '14.14-p-kolejnosc';

const WORDS = ['zero', 'jedna', 'dwie', 'trzy', 'cztery', 'pięć', 'sześć', 'siedem'];
const N_FEATURES = BASE_IDS.length;
const rnd = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const st = (env: Env): Study => studyOf(env);
const lab = (s: Study, j: number): string => labelOf(s.data.ids[j]);
const penaltyOf = (env: Env): Penalty => (env.params[PARAM_METODA] === 'grzbietowa' ? 'ridge' : 'lasso');
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const graczy = (n: number): string => fmtCount(n, 'gracza', 'graczy', 'graczy');
const features = (n: number): string => fmtCount(n, 'cecha', 'cechy', 'cech');

/** Cechy stojące na liście w kolejności wejścia do modelu, z λ wejścia. */
const ranking = (s: Study): string => fmtList(s.order.map((j) => `${lab(s, j)} (λ ≈ ${fLam(s.entry[j])})`));
const nonzeroIds = (s: Study, idx: number): string[] => s.data.ids.filter((_, j) => Math.abs(s.lasso[idx].pen[j]) > 1e-9);

// ── obraz ──
const CAPTION: Record<number, string> = {
  0: 'Siedem cech modelu odejść. Zaraz zobaczymy, co robią ich współczynniki.',
  1: 'Kropki na prawym brzegu: współczynniki modelu bez kary, po jednym na cechę.',
  2: 'Kropki to nadal model bez kary. Kara dopiero wejdzie do rachunku.',
  3: 'Współczynnik jednej cechy: bez kary, z lasso i z karą grzbietową.',
  4: 'Każda linia to jedna cecha. Pionowa linia pokazuje bieżącą karę (suwak „kara”).',
  5: 'Dolny wykres: błąd na odłożonych częściach. Pomarańczowa kropka to minimum, druga kropka to kara z reguły jednego błędu standardowego.',
  6: 'Cztery cechy z pytania zostały wyróżnione grubszą linią.',
  7: 'Uchwyt stoi na karze z reguły jednego błędu standardowego; tabela pokazuje współczynniki przy niej.',
};
const FOUR = ['teleporty', 'arena', 'platacy', 'sesja'];

function calcTable(): OverlaySpec {
  const f = (b: number): string => fmtNum(b, 3);
  return {
    kind: 'table', id: 'rachunek', placement: 'bottom', columns: ['bez kary', 'lasso', 'grzbietowa'],
    rows: [
      { header: 'długość sesji', cells: [{ text: f(B_SESJA), tag: 'rs0' }, { text: f(lassoShrink(B_SESJA, LAM_HAND)), tag: 'rs1' }, { text: f(ridgeShrink(B_SESJA, LAM_HAND)), tag: 'rs2' }] },
      { header: 'teleporty', cells: [{ text: f(B_TELEP), tag: 'rt0' }, { text: f(lassoShrink(B_TELEP, LAM_HAND)), tag: 'rt1', strong: true }, { text: f(ridgeShrink(B_TELEP, LAM_HAND)), tag: 'rt2' }] },
    ],
  };
}
function calcBars(): CalcBar[] {
  const vals = [[B_SESJA, lassoShrink(B_SESJA, LAM_HAND), ridgeShrink(B_SESJA, LAM_HAND)], [B_TELEP, lassoShrink(B_TELEP, LAM_HAND), ridgeShrink(B_TELEP, LAM_HAND)]];
  return vals.flatMap((row, g) => row.map((v, k) => ({ id: `r${g === 0 ? 's' : 't'}${k}`, group: g, slot: k, value: v, text: fmtNum(v, 3) })));
}
const calcSpec = (): SceneSpec => calcScene(calcBars(), ['długość sesji', 'teleporty'], CAPTION[3], fmtNum(LAM_HAND, 2), calcTable());

function pathSpec(s: State, env: Env, reveal?: number): SceneSpec {
  const ph = s.phase, study = st(env), pen = penaltyOf(env);
  if (ph === 3) return calcSpec();
  const cv = ph >= 5 ? study.cv(pen) : undefined;
  const idx = ph === 7 && cv ? cv.oneSe : Number(env.params[PARAM_KARA]);
  const table = ph === 0 ? undefined : coefTable({
    study, penalty: pen, idx: ph >= 4 ? idx : undefined, truth: env.params[PARAM_PRAWDA] === true,
    atTitle: ph === 7 ? `przy λ = ${fLam(lambdaAt(study, idx))} (reguła)` : undefined,
  });
  const rev = reveal ?? (ph >= 4 ? GRID - 1 : ph === 0 ? -2 : -1);
  return pathScene({ study, layout: TALL, penalty: pen, idx, reveal: rev, cv, table, caption: CAPTION[ph], focus: ph === 6 ? FOUR : undefined });
}
const view = (s: State, env: Env): SceneSpec => pathSpec(s, env);

/** Krok 4: λ maleje od λmax, a linie rosną od lewej; poprzedni obraz (słupki) gaśnie. */
function sweep(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const now = pathSpec(next, env, ease(t) * (GRID - 1));
  return { ...now, actors: [...fade(calcSpec(), 1 - Math.min(1, t / 0.2)), ...now.actors] };
}

// ── wzory ──
function costFormulas(s: Study): LiveFormula[] {
  return (['lasso', 'ridge'] as const).map((p) => {
    const row = pathOf(s, p)[IDX_DEFAULT], lam = rnd(row.lambda, 4), loss = rnd(row.loss, 4), sum = rnd(p === 'ridge' ? 2 * row.penalty : row.penalty, 3);
    const total = rnd(loss + lam * (p === 'ridge' ? 0.5 : 1) * sum, 4);
    return {
      result: term(p === 'lasso' ? 'koszt (lasso)' : 'koszt (grzbietowa)', total, fLoss(total)),
      expr: p === 'lasso'
        ? [term('błąd dopasowania', loss, fLoss(loss)), '+', term('kara', lam, fLam(lam), 'kara'), '×', term('suma |współczynników|', sum, fmtFixed(sum, 3))]
        : [term('błąd dopasowania', loss, fLoss(loss)), '+', term('kara', lam, fLam(lam), 'kara'), '×', term('połowa', 0.5, '0,5'), '×', term('suma współczynników²', sum, fmtFixed(sum, 3))],
    };
  });
}
function handFormulas(): LiveFormula[] {
  const lam = term('kara', LAM_HAND, fmtNum(LAM_HAND)), one = term('jeden plus kara', 1 + LAM_HAND, fmtNum(1 + LAM_HAND));
  const bs = Math.abs(B_SESJA), bt = Math.abs(B_TELEP);
  return [
    { result: term('współczynnik sesji z karą (lasso)', lassoShrink(B_SESJA, LAM_HAND), fmtNum(lassoShrink(B_SESJA, LAM_HAND), 3)), expr: ['−', '(', term('wielkość współczynnika bez kary', bs, fmtNum(bs)), '−', lam, ')'] },
    { result: term('wielkość teleportów po odjęciu kary', bt - LAM_HAND, fmtNum(bt - LAM_HAND, 3)), expr: [term('wielkość współczynnika bez kary', bt, fmtNum(bt)), '−', lam], note: 'Wynik ujemny, więc lasso ustawia współczynnik na 0.' },
    { result: term('współczynnik sesji z karą (grzbietowa)', ridgeShrink(B_SESJA, LAM_HAND), fmtNum(ridgeShrink(B_SESJA, LAM_HAND), 3)), expr: [term('współczynnik bez kary', B_SESJA, fmtNum(B_SESJA)), '/', one] },
    { result: term('współczynnik teleportów z karą (grzbietowa)', ridgeShrink(B_TELEP, LAM_HAND), fmtNum(ridgeShrink(B_TELEP, LAM_HAND), 3)), expr: [term('współczynnik bez kary', B_TELEP, fmtNum(B_TELEP)), '/', one] },
  ];
}
function cvNumbers(s: Study) {
  const cv = s.cv('lasso'), best = cv.rows[cv.best], one = cv.rows[cv.oneSe], last = cv.rows[GRID - 1];
  return { cv, best, one, last, kBest: s.lasso[cv.best].nonzero, kOne: s.lasso[cv.oneSe].nonzero, first: cv.rows[0] };
}
function cvFormulas(s: Study): LiveFormula[] {
  const { best, one } = cvNumbers(s), m = rnd(best.mean, 4), se = rnd(best.se, 4), o = rnd(one.mean, 4);
  return [
    { result: term('granica jednego błędu standardowego', rnd(m + se, 4), fLoss(m + se)), expr: [term('najmniejszy błąd walidacji', m, fLoss(m), 'cv'), '+', term('błąd standardowy', se, fLoss(se), 'cv')] },
    { result: term('o ile błąd z reguły przekracza minimum', rnd(o - m, 4), fLoss(o - m)), expr: [term('błąd przy karze z reguły', o, fLoss(o), 'cv'), '−', term('najmniejszy błąd walidacji', m, fLoss(m), 'cv')] },
  ];
}

// ── kolejność wypadania: wspólne ──
/** Cechy z listy w kolejności wypadania przy rosnącej karze (pierwsza wypada ta o najmniejszym λ wejścia). */
export function dropAmong(s: Study, ids: readonly string[]): string[] {
  return [...ids].sort((a, b) => s.entry[col(s, a)] - s.entry[col(s, b)]);
}
const ORDER_OPTIONS: Array<{ id: string; ids: string[]; text: string }> = [
  { id: 'tele-arena', ids: ['teleporty', 'arena', 'platacy', 'sesja'], text: 'teleporty → minuty w Arenie → płacący → długość sesji' },
  { id: 'arena-tele', ids: ['arena', 'teleporty', 'platacy', 'sesja'], text: 'minuty w Arenie → teleporty → płacący → długość sesji' },
  { id: 'platacy-ostatni', ids: ['teleporty', 'arena', 'sesja', 'platacy'], text: 'teleporty → minuty w Arenie → długość sesji → płacący' },
  { id: 'odwrotnie', ids: ['sesja', 'platacy', 'arena', 'teleporty'], text: 'długość sesji → płacący → minuty w Arenie → teleporty' },
];
/** Liczba par cech ułożonych inaczej niż w prawdzie. */
function discordant(a: readonly string[], b: readonly string[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (b.indexOf(a[i]) > b.indexOf(a[j])) d++;
  return d;
}
/**
 * Ocena predykcji kolejności. Nazwane pomyłki (płacący ostatni, kolejność odwrócona) zawsze „daleko”.
 * Opcje z długością sesji na końcu mają typ rozumowania zgodny z rachunkiem, więc są „trafione”, gdy w tym losowaniu
 * długość sesji też wypada ostatnia — także wtedy, gdy lasso zostawiło dłużej minuty w Arenie (kopia, która zostaje, zależy od próby).
 */
export function orderVerdict(optId: string, optIds: readonly string[], truth: readonly string[], keeper: string): { verdict: 'trafione' | 'blisko' | 'daleko'; comment: string } {
  const last = truth[truth.length - 1], d = discordant(optIds, truth);
  if (optId === 'platacy-ostatni') return { verdict: 'daleko', comment: `Bycie płacącym zmienia logarytm kursu aż o ${fmtNum(DEFAULT_CHURN_MODEL.payer)}, ale kara mierzy wpływ na jedno odchylenie cechy, a przy kilku procentach płacących to tylko około ${fmtNum(DEFAULT_CHURN_MODEL.payer)} × ${fmtFixed(PAYER_SD, 2)} = ${fmtFixed(DEFAULT_CHURN_MODEL.payer * PAYER_SD, 2)}, mniej niż dla długości sesji. Dlatego płacący odpadają przed długością sesji.` };
  if (optId === 'odwrotnie') return { verdict: 'daleko', comment: last === 'sesja' ? 'Lasso zostawia na końcu to, co wnosi najwięcej, więc długość sesji jest ostatnia, a nie pierwsza.' : `Lasso zostawia na końcu to, co wnosi najwięcej. W tym losowaniu ostatnia wypada cecha „${labelOf(last)}”, a długość sesji nie wypada pierwsza.` };
  if (last !== 'sesja') return { verdict: d <= 1 ? 'blisko' : 'daleko', comment: `Rozumowanie typowe, ale w tym losowaniu na końcu zostaje cecha „${labelOf(last)}”, a nie długość sesji.` };
  if (d === 0) return { verdict: 'trafione', comment: 'Tak: najpierw wypada to, co nic nie dodaje, a rzadka cecha 0/1 odpada przed długością sesji.' };
  if (truth.indexOf('arena') > truth.indexOf('platacy')) {
    return { verdict: 'trafione', comment: keeper === 'arena'
      ? 'Rozumowanie dobre. W tym losowaniu lasso z pary minuty i mecze w Arenie zostawiło dłużej minuty w Arenie, a wyrzuciło mecze, więc minuty w Arenie odpadły dopiero po płacących. Która z dwóch kopii zostaje, zależy od próby.'
      : 'Rozumowanie dobre. W tym losowaniu minuty w Arenie odpadły dopiero po płacących: kolejność kopii i rzadkiej cechy zależy od próby.' };
  }
  return { verdict: 'trafione', comment: 'Rozumowanie dobre. W tym losowaniu teleporty i minuty w Arenie wypadły w odwrotnej kolejności: kolejność szumu i kopii zależy od próby.' };
}
const dropText = (s: Study, ids: readonly string[]): string => ids.map((id) => `${labelOf(id)} (λ ≈ ${fLam(s.entry[col(s, id)])})`).join(' → ');

const predictZero: PredictTask = {
  kind: 'predykcja', id: PREDICT_ZERO, title: 'która kara zeruje współczynnik',
  prompt: `Wystandaryzowana cecha ma współczynnik bez kary ${fmtNum(B_TELEP)}, a kara wynosi ${fmtNum(LAM_HAND)}. **Która kara potrafi ustawić współczynnik dokładnie na zero?**`,
  input: { type: 'choice', options: [
    { id: 'lasso', text: 'tylko lasso' },
    { id: 'grzbietowa', text: 'tylko kara grzbietowa' },
    { id: 'obie', text: 'obie, jeśli kara jest dość duża' },
    { id: 'zadna', text: 'żadna: współczynnik może się tylko zmniejszyć' },
  ] },
  hints: [
    'Zastanów się, co każda kara robi ze współczynnikiem: odejmuje od niego stałą kwotę czy dzieli go przez stałą liczbę?',
    `Jeśli od małej liczby odejmiemy większą, wynik zrobi się ujemny. Jeśli małą liczbę podzielimy przez ${fmtNum(1 + LAM_HAND)}, zostanie liczbą dodatnią.`,
    `Lasso: ${fmtNum(B_TELEP)} − ${fmtNum(LAM_HAND)} = ${fmtNum(B_TELEP - LAM_HAND, 3)}, czyli poniżej zera, więc 0. Grzbietowa: ${fmtNum(B_TELEP)} / ${fmtNum(1 + LAM_HAND)} = ${fmtNum(ridgeShrink(B_TELEP, LAM_HAND), 3)}, czyli nie zero.`,
  ],
  explanation: 'Lasso odejmuje stałą kwotę od wielkości współczynnika, więc mały współczynnik schodzi do zera. Kara grzbietowa dzieli przez liczbę większą od 1, więc współczynnik maleje, ale nigdy nie dochodzi do zera.',
  reveal: (answer) => {
    const ok = answer === 'lasso';
    const truthText = `lasso: ${fmtNum(B_TELEP)} → ${fmtNum(lassoShrink(B_TELEP, LAM_HAND))}; grzbietowa: ${fmtNum(B_TELEP)} → ${fmtNum(ridgeShrink(B_TELEP, LAM_HAND), 3)}`;
    const comment = ok ? 'Tak: lasso zeruje, grzbietowa zmniejsza. Dlatego tylko lasso wybiera cechy.'
      : answer === 'obie' ? 'Przy dużej karze grzbietowa też robi współczynnik bardzo małym, ale dzielenie przez liczbę większą od 1 nigdy nie daje zera. Zero daje tylko odejmowanie.'
        : answer === 'grzbietowa' ? 'To odwrotnie: grzbietowa dzieli, więc nigdy nie dojdzie do zera. Zero daje odejmowanie, czyli lasso.' : 'Lasso odejmuje stałą kwotę, więc z małego współczynnika zostaje zero.';
    return { truthText, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'lasso', wrong: 'obie' },
};

const predictOrder: PredictTask = {
  kind: 'predykcja', id: PREDICT_ORDER, title: 'kto wypada pierwszy',
  prompt: 'Kara rośnie. **W jakiej kolejności wypadną cztery cechy: teleporty (bez wpływu), minuty w Arenie (bliźniak meczów w Arenie, ta sama informacja), płacący (silny wpływ, ale mało graczy) i długość sesji (silny wpływ, każdy gracz ma inną wartość)?** Pierwsza z listy wypada przy najmniejszej karze.',
  input: { type: 'choice', options: ORDER_OPTIONS.map((o) => ({ id: o.id, text: o.text })) },
  hints: [
    'Lasso zostawia najdłużej to, co wnosi najwięcej ponad pozostałe cechy. Zapytaj, kto wnosi najmniej: kopia innej cechy, szum czy rzadka cecha 0/1.',
    'Kopia innej cechy i cecha bez wpływu nic nie dodają. Cecha 0/1, którą ma kilka procent graczy, ma małe odchylenie, więc jej wpływ na jedno odchylenie jest mały, nawet jeśli bycie płacącym zmienia dużo.',
    'Zwykle najpierw wypadają szum i słabsza z dwóch kopii, potem rzadka cecha 0/1, na końcu cecha, która różni wszystkich graczy. Która kopia jest słabsza, zależy od próby.',
  ],
  explanation: 'Przy rosnącej karze najpierw wypadają cechy, które nic nie dodają: cecha bez wpływu i słabsza z dwóch kopii (która, zależy od próby). Potem rzadka cecha 0/1: bycie płacącym zmienia dużo, ale na jedno odchylenie cechy wpływ jest mały. Na końcu zostaje długość sesji, która różni wszystkich graczy.',
  reveal: (answer, _state, env) => {
    const s = st(env), truth = dropAmong(s, FOUR), opt = ORDER_OPTIONS.find((o) => o.id === answer) ?? ORDER_OPTIONS[0];
    const { verdict, comment } = orderVerdict(opt.id, opt.ids, truth, twinSecond(s));
    return { truthText: dropText(s, truth), verdict, comment };
  },
  samples: { correct: 'arena-tele', wrong: 'platacy-ostatni' },
};

// ── kroki ──
const pairText = (s: Study): string => {
  const a = s.free.disp[col(s, 'arena')], m = s.free.disp[col(s, 'mecze')];
  return a * m < 0 ? 'Mają przeciwne znaki: model ciągnie jedną cechę w górę, a drugą w dół, choć obie mówią prawie to samo.'
    : 'Dostały współczynniki o tym samym znaku, ale ich wielkości to przypadkowy podział między dwie kopie tej samej informacji.';
};

const steps: Array<Step<State>> = [
  {
    id: 'bez-kary', title: 'Model bez kary', controls: [PARAM_PRAWDA],
    what: (_s, env) => {
      const s = st(env), d = s.data, c = (id: string): string => fCoef(s.free.disp[col(s, id)]);
      return `Dopasowujemy [[regresja logistyczna|regresję logistyczną]] odejścia na ${graczy(d.n)}, bez żadnej kary. Model ma ${WORDS[N_FEATURES]} [[cecha|cech]]: ${fmtList(BASE_IDS.map((id) => labelOf(id)))}. Każdą [[standaryzacja|wystandaryzowaliśmy]], więc współczynnik mówi, o ile zmienia się [[logarytm kursu]] odejścia, gdy cecha wzrośnie o jedno odchylenie. Dodatni znaczy: im więcej cechy, tym większa szansa odejścia.\n\nWszystkie współczynniki wyszły różne od zera. Minuty w Arenie dostały ${c('arena')}, a mecze w Arenie ${c('mecze')}, choć korelacja tych cech wynosi ${fmtFixed(d.corr, 2)}: to dwie wersje tej samej informacji ([[współliniowość]]). ${pairText(s)} Teleporty (${c('teleporty')}) i minuty w Holu (${c('hol')}) też nie są zerami, chociaż w świecie Stacji nie wpływają na odejście. Włącz „prawda świata”, żeby zobaczyć w tabeli, co naprawdę wpływa.`;
    },
    why: 'Tak wygląda dopasowanie, które ma za dużo swobody ([[przeuczenie]], lekcja 9.13): część współczynników opisuje szum tej jednej próby, a nie świat. Z samej tabeli nie widać, które to są, a osobny test dla każdej cechy byłby kłopotliwy: cechy zależą od siebie.',
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'koszt', title: 'Koszt z karą',
    what: (_s, env) => {
      const s = st(env), row = s.lasso[IDX_DEFAULT];
      return `Do błędu dopasowania dopisujemy karę za duże współczynniki. To [[regularyzacja]] (regularization). Błąd dopasowania to średnia strata logarytmiczna: im mniejsza, tym lepiej model trafia w to, kto odszedł. Są dwie wersje kary.\n\n[[lasso]] (lasso, L1): koszt = błąd dopasowania + kara × suma |współczynników|, czyli suma wartości bezwzględnych (minusy znikają). [[kara grzbietowa]] (ridge, L2): koszt = błąd dopasowania + kara × ½ × suma współczynników². Liczba „kara” (λ) mówi, ile kosztuje jednostka współczynnika; przy karze 0 wracamy do modelu z kroku ${stepNo('bez-kary')}.\n\nPrzykład przy karze λ = ${fLam(row.lambda)}: wzory poniżej liczą koszt dwóch modeli dopasowanych przy tej karze, lasso i grzbietowego. Każda kara daje inne współczynniki, więc różni się też błąd dopasowania. Cechy standaryzujemy przed dopasowaniem, żeby kara mierzyła wszystkie tą samą miarą: współczynnik zależy od jednostki cechy, a po standaryzacji nie.`;
    },
    why: 'Duży współczynnik musi się „opłacić” lepszym dopasowaniem. Jeśli cecha poprawia błąd o mniej, niż kosztuje kara za jej współczynnik, model go zmniejsza. Lasso liczy karę proporcjonalnie do wielkości współczynnika (nawet mały kosztuje), grzbietowa do jego kwadratu (małe prawie nic nie kosztują), i na tej różnicy opiera się następny krok.',
    formulas: (_s, env) => costFormulas(st(env)),
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'rachunek', title: 'Rachunek na jednej cesze', predict: predictZero,
    what: () => `Weźmy jedną wystandaryzowaną cechę i regresję liniową: tu wzory są dokładne (błąd dopasowania liczymy tu jako połowę średniego kwadratu reszt, tak jak grzbietowa ma ½ przy karze). Współczynnik sesji bez kary wynosi ${fmtNum(B_SESJA)}, teleportów ${fmtNum(B_TELEP)}, a kara ${fmtNum(LAM_HAND)}.\n\nLasso odejmuje kwotę kary od wielkości współczynnika, a gdy nie ma z czego odjąć, daje zero: współczynnik z karą = znak × większe z (|współczynnik| − kara, 0). Sesja: −(${fmtNum(Math.abs(B_SESJA))} − ${fmtNum(LAM_HAND)}) = ${fmtNum(lassoShrink(B_SESJA, LAM_HAND), 3)}. Teleporty: ${fmtNum(Math.abs(B_TELEP))} − ${fmtNum(LAM_HAND)} = ${fmtNum(Math.abs(B_TELEP) - LAM_HAND, 3)}, czyli poniżej zera, więc wynik to 0.\n\nKara grzbietowa dzieli: współczynnik z karą = współczynnik / (1 + kara). Sesja: ${fmtNum(B_SESJA)} / ${fmtNum(1 + LAM_HAND)} = ${fmtNum(ridgeShrink(B_SESJA, LAM_HAND), 3)}, teleporty: ${fmtNum(B_TELEP)} / ${fmtNum(1 + LAM_HAND)} = ${fmtNum(ridgeShrink(B_TELEP, LAM_HAND), 3)}, nie zero. W regresji logistycznej z wieloma cechami działa to samo, tylko liczone krok po kroku (iteracyjnie).`,
    why: 'Lasso odejmuje stałą kwotę, więc mały współczynnik spada do zera, a duży tylko trochę maleje. Grzbietowa dzieli przez stałą, więc zmniejsza wszystkie, ale żadnego nie zeruje. Dlatego tylko lasso wybiera cechy, a to jest różnica, którą zobaczymy na ścieżce.',
    formulas: () => handFormulas(),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'sciezka', title: 'Ścieżka współczynników', controls: [PARAM_KARA, PARAM_METODA, PARAM_PRAWDA],
    what: (state, env) => {
      const s = st(env);
      return `Dopasowujemy model dla ${fmtInt(GRID)} kar, od największej do coraz mniejszej, i rysujemy każdy współczynnik jako linię. To [[ścieżka współczynników]] (coefficient path). Oś pozioma to kara w skali logarytmicznej: po lewej λmax = ${fLam(state.lmax)}, czyli najmniejsza kara, przy której wszystkie współczynniki są zerami (λmax to największa po cechach wartość |średnia z (cecha wystandaryzowana × (wynik − odsetek odchodzących))|), po prawej λmax / ${fmtInt(1 / RATIO)}.\n\nW miarę jak kara maleje, cechy wchodzą do modelu kolejno. W tym losowaniu: ${ranking(s)}. Wartości λ są przybliżone, bo liczymy je z siatki kar. Przesuwaj suwak „kara” i przełączaj „metodę”: grzbietowa tylko ściska linie ku zeru i żadnej nie zeruje.`;
    },
    why: (_s, env) => `Kolejność wejścia to ranking: cecha, która wchodzi pierwsza (tu ${lab(st(env), st(env).order[0])}), wnosi najwięcej ponad pozostałe, a ta, która wchodzi ostatnia, najmniej. Pierwsza w rankingu wyznacza λmax. W kroku ${stepNo('walidacja')} wybierzemy, jak daleko iść w prawo.`,
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 4, lead: 'Kara maleje od największej, a współczynniki wchodzą do modelu jeden po drugim.', frame: sweep },
  },
  {
    id: 'walidacja', title: 'Siła kary z walidacji krzyżowej', controls: [PARAM_KARA, PARAM_METODA],
    what: (_s, env) => {
      const s = st(env), c = cvNumbers(s), n = c.cv.n;
      const tail = fmtFixed(c.last.mean, 4) !== fmtFixed(c.best.mean, 4) ? `Przy jeszcze mniejszych karach błąd lekko rośnie, do ${fLoss(c.last.mean)}.` : 'Przy jeszcze mniejszych karach błąd już nie spada.';
      const dOne = rnd(rnd(c.one.mean, 4) - rnd(c.best.mean, 4), 4);
      const rule = c.cv.oneSe === c.cv.best ? 'Tutaj reguła wskazuje tę samą karę co minimum.' : `Model z reguły jednego błędu standardowego (λ = ${fLam(c.one.lambda)}, ${features(c.kOne)}) ma błąd ${fLoss(c.one.mean)}, o ${fLoss(dOne)} więcej niż minimum, czyli mniej niż jeden błąd standardowy (${fLoss(c.best.se)}).`;
      return `Karę wybieramy tak jak stopień wielomianu w lekcji 9.13: na danych, których dopasowanie nie widziało. Dzielimy ${graczy(n)} na ${fmtInt(FOLDS)} części, dla każdej kary uczymy model na czterech z nich i liczymy błąd na piątej, odłożonej, a wyniki uśredniamy ([[walidacja krzyżowa]]).\n\nDolny wykres: bez żadnej cechy błąd wynosi ${fLoss(c.first.mean)}, potem spada do ${fLoss(c.best.mean)} przy λ = ${fLam(c.best.lambda)} (w modelu ${features(c.kBest)}). ${tail} Wąsy to [[błąd standardowy]] średniej z ${fmtInt(FOLDS)} części. Dno jest płaskie. ${rule}\n\nReguła jednego błędu standardowego: bierzemy największą karę, której błąd mieści się w granicy minimum plus jeden błąd standardowy. To najprostszy model, który nie jest wyraźnie gorszy od najlepszego.`;
    },
    why: 'Błąd na danych uczących spada razem z karą (swoboda rośnie), więc nie nadaje się do wyboru kary: wygrałaby kara 0. Dno jest płaskie, więc różnica między tym prostszym modelem a najlepszym mieści się w szumie. Prostszy model łatwiej wyjaśnić i mniej opisuje przypadek.',
    formulas: (_s, env) => cvFormulas(st(env)),
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'kolejnosc', title: 'Kto wypada pierwszy i dlaczego', predict: predictOrder, controls: [PARAM_KARA],
    what: (_s, env) => {
      const s = st(env), drop = dropOrder(s), keeper = twinSecond(s), twin = twinFirst(s);
      const pay = s.data.payers, sdPay = Math.sqrt((pay / s.data.n) * (1 - pay / s.data.n));
      return `Czytamy wykres od prawej do lewej, czyli przy rosnącej karze. W tym losowaniu wypadają kolejno: ${fmtList(drop.map((j) => lab(s, j)))}. Cztery cechy z pytania zostały wyróżnione.\n\nDlaczego tak: (a) Minuty i mecze w Arenie niosą jedną informację. Z tej pary lasso wyrzuca najpierw ${labelOf(twin)}, a ${labelOf(keeper)} zostają dłużej: gdy druga kopia już niesie wiedzę o Arenie, ta nic nie dodaje. (b) Teleporty i minuty w Holu nie mają wpływu na odejście, więc nie mają czego dodać. (c) Płacący mają silny wpływ (prawdziwy współczynnik ${fmtNum(DEFAULT_CHURN_MODEL.payer)} na logarytmie kursu), ale jest ich ${fmtInt(pay)} na ${fmtInt(s.data.n)} (${fmtPct(pay / s.data.n, 1)}). Kolumna 0/1 ma wtedy odchylenie tylko ${fmtFixed(sdPay, 2)}, więc wpływ liczony na jedno odchylenie wynosi około ${fmtNum(DEFAULT_CHURN_MODEL.payer)} × ${fmtFixed(sdPay, 2)} = ${fmtFixed(DEFAULT_CHURN_MODEL.payer * (Math.round(sdPay * 100) / 100), 2)}, a kara mierzy właśnie ten współczynnik. Długość sesji różni każdego gracza i na jedno odchylenie wpływa najmocniej.`;
    },
    why: (_s, env) => {
      const s = st(env), before = s.entry[col(s, 'platacy')] < s.entry[col(s, 'sesja')];
      return `„Wyrzucony przez lasso” znaczy „mało wnosi w tej próbie, przy tych cechach”, a nie „nie działa”: płacący mają prawdziwy wpływ, a lasso ${before ? 'wyrzuca ich przed długością sesji' : 'zostawia ich dłużej niż długość sesji'}. Kolejność kopii i szumu zależy od próby, więc nie czytaj z niej więcej, niż w niej jest.`;
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: [PARAM_METODA, PARAM_PRAWDA],
    what: (_s, env) => {
      const s = st(env), c = cvNumbers(s), at = c.cv.oneSe, kept = nonzeroIds(s, at), dropped = s.data.ids.filter((id) => !kept.includes(id));
      const real = ['sesja', 'slaby', 'platacy'], pairKept = ['arena', 'mecze'].filter((id) => kept.includes(id)), noise = ['teleporty', 'hol'];
      const realKept = real.filter((id) => kept.includes(id)).length + (pairKept.length ? 1 : 0), noiseKept = noise.filter((id) => kept.includes(id)).length;
      const pair = pairKept.length === 1 ? `Z pary Arena i mecze zostają ${labelOf(pairKept[0])}; które z dwóch, zależy od próby, a inne ziarno może odwrócić wybór.` : pairKept.length === 2 ? 'Z pary Arena i mecze zostają obie.' : 'Z pary Arena i mecze nie zostaje żadna.';
      const ridge = pathOf(s, 'ridge')[at], ra = ridge.disp[col(s, 'arena')], rm = ridge.disp[col(s, 'mecze')];
      const lassoPair = `${fCoef(s.lasso[at].disp[col(s, 'arena')])} i ${fCoef(s.lasso[at].disp[col(s, 'mecze')])}`;
      return `Przy karze z walidacji krzyżowej (reguła jednego błędu standardowego, λ = ${fLam(c.one.lambda)}) w modelu lasso ${verbFor(kept.length, 'zostaje', 'zostają', 'zostaje')} ${features(kept.length)}: ${fmtList(kept.map((id) => labelOf(id)))}. ${dropped.length ? `Wypadają: ${fmtList(dropped.map((id) => labelOf(id)))}.` : 'Nie wypada żadna.'}\n\nW świecie Stacji wpływ na odejście mają długość sesji, słaby sprzęt, płacący i Arena (minuty i mecze to jej dwie wersje). Z ${fmtInt(real.length + 1)} cech z wpływem w modelu ${verbFor(realKept, 'zostaje', 'zostają', 'zostaje')} ${fmtInt(realKept)} (para Arena i mecze liczy się jako jedna). Cech bez wpływu (teleporty, minuty w Holu) zostaje ${fmtInt(noiseKept)} z ${fmtInt(noise.length)}. ${pair}\n\nKara grzbietowa przy tej samej karze nie wyrzuca nic (niezerowych współczynników: ${fmtInt(ridge.nonzero)} z ${fmtInt(s.data.ids.length)}), tylko dzieli wpływ między bliźniaki: minuty w Arenie ${fCoef(ra)}, mecze w Arenie ${fCoef(rm)} (w lasso ${lassoPair}).`;
    },
    why: 'Lasso razem z walidacją krzyżową rozstrzyga pytanie produktu bez osobnego testu dla każdej cechy: zostają cechy, które coś dodają ponad pozostałe, sprawdzone na danych odłożonych. To ranking przydatności do przewidywania, a nie dowód wpływu przyczynowego (lekcja 11.5). Do samego zmniejszenia szumu bez wyboru cech nadaje się grzbietowa.',
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.14', title: `${WORDS[N_FEATURES][0].toUpperCase()}${WORDS[N_FEATURES].slice(1)} cech w modelu odejść — które naprawdę coś wnoszą?`,
  part: 14, level: 'pogłębienie', requires: ['9.13', '9.8'], defaultSeed: DEFAULT_SEED_X,
  question: (_s, env) => {
    const s = st(env), a = s.free.disp[col(s, 'arena')], m = s.free.disp[col(s, 'mecze')];
    return `Model odejść z lekcji 14.11 ma ${WORDS[N_FEATURES]} [[cecha|cech]]: ${fmtList(BASE_IDS.map((id) => labelOf(id)))}. Na ${graczy(s.data.n)} wszystkie współczynniki wychodzą różne od zera${a * m < 0 ? ', a minuty w Arenie i mecze w Arenie ciągną w przeciwne strony' : ', a minuty w Arenie i mecze w Arenie dzielą się wpływem jak dwie kopie jednej cechy'}. Produkt pyta: które cechy naprawdę przewidują odejście, a które model „wymyślił”? Jak to rozstrzygnąć bez osobnego testu dla każdej cechy?`;
  },
  params: [
    { id: PARAM_KARA, label: 'kara', help: `Siła kary λ jako numer na siatce kar: od największej (λmax) po lewej do λmax / ${fmtInt(1 / RATIO)} po prawej.`, kind: 'slider', default: IDX_DEFAULT, min: 0, max: GRID - 1, step: 1,
      format: (v) => `${fmtNum(Math.pow(RATIO, v / (GRID - 1)), 3)} × λmax` },
    { id: PARAM_METODA, label: 'metoda', help: 'Lasso zeruje współczynniki, grzbietowa tylko je zmniejsza.', kind: 'choice', default: 'lasso', options: [{ value: 'lasso', label: 'lasso' }, { value: 'grzbietowa', label: 'grzbietowa' }] },
    { id: PARAM_PRAWDA, label: 'prawda świata', help: 'Dodaje do tabeli kolumnę z prawdziwym współczynnikiem z modelu świata.', kind: 'toggle', default: false },
  ],
  setup: (env) => ({ phase: 0, lmax: quickLmax(env) }), steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
