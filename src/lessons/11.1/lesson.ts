import { ease } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A_BASE, A_DROP_PTS, A_MAP_SHARE, BIG, B_MINUTES, DAYS, DEFAULT_PARAMS, DEFAULT_SEED_111, D_KEEP, E_DONE, MAP_DONE, MAP_N, NO_DONE, NO_N,
  N_DAY, OBSERVED, STREAM_DAYS, chanceAtLeast, countAtLeast, daysVerdict, diffPts, drawDays, exactWorld, fisherP, mapRate, noRate, scaleTab,
  total, type Tab, type World,
} from './model';
import { pWords, sceneOf, type Picture } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; days90: number[]; days900: number[] }

export const STEP_ORDER = ['tabela', 'intuicja', 'swiat-a', 'swiat-b', 'swiat-c', 'swiat-d', 'swiat-e', 'rozroznienie', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
export const PREDICT_TABLE = 'p-111-tabela';
export const PREDICT_DAYS = 'p-111-dni';

const pct = (x: number): string => fmtPct(x, 1);
const int = fmtInt;
const OBS_DIFF = diffPts(OBSERVED);
const THR = fmtNum(Math.abs(OBS_DIFF), 1); // „16,7”
const N_BIG = N_DAY * BIG;
const CHANCE = chanceAtLeast(N_DAY);
const CHANCE_BIG = chanceAtLeast(N_BIG);
const P_OBS = fisherP(OBSERVED);
const P_BIG = fisherP(scaleTab(OBSERVED, BIG));
const W = { A: exactWorld('A'), B: exactWorld('B'), C: exactWorld('C'), D: exactWorld('D') };

const term = (label: string, value: number, text: string = int(value), tag?: string): FormulaTerm => ({ label, value, text, tag });
const rateFormula = (label: string, k: number, n: number, kLabel: string, nLabel: string): LiveFormula => ({
  result: term(label, k / n, pct(k / n), 'odsetek'), expr: [term(kLabel, k), '/', term(nLabel, n)],
});
const frac = (t: Tab, side: 'map' | 'no'): string => (side === 'map' ? `${int(t.mapDone)} / ${int(t.mapN)}` : `${int(t.noDone)} / ${int(t.noN)}`);

const setup = (_env: Env): State => ({ phase: 0, days90: [], days900: [] });

const TABLE: OverlaySpec = {
  kind: 'table', id: 'rozroznienie', placement: 'bottom', title: 'Co rozstrzyga między światami',
  columns: ['świat', 'co trzeba wiedzieć spoza tabeli', 'co by to rozstrzygnęło'],
  rows: [
    { header: 'A: przyczyna', cells: [{ text: 'czy zmiana samej mapy zmienia ukończenia' }, { text: 'eksperyment: losowo ukryta mapa' }] },
    { header: 'B: odwrócona', cells: [{ text: 'czy mapa jest otwierana przed, czy po utknięciu' }, { text: 'kolejność zdarzeń w czasie' }] },
    { header: 'C: wspólna', cells: [{ text: 'czy trzecia cecha (staż) napędza obie' }, { text: 'rozbicie na staż' }] },
    { header: 'D: selekcja', cells: [{ text: 'jak sesje trafiły do zbioru' }, { text: 'porównanie z pełną tabelą serwera' }] },
    { header: 'E: przypadek', cells: [{ text: 'czy różnica się powtarza' }, { text: 'liczebność, wartość p, kolejne dni' }] },
  ],
};

const CAPTIONS = [
  'Każdy klocek to jedna sesja w Warsztacie.',
  'Pomarańczowy klocek: sesja ukończyła zadanie. Niebieski: nie ukończyła.',
  'Strzałki jeszcze nie ma: nie wiemy, co z czego wynika.',
  'Świat A: mapa obniża szansę ukończenia.',
  'Świat B: utknięcie prowadzi do mapy.',
  'Świat C: staż wpływa na mapę i na ukończenie.',
  'Świat D: do zbioru trafia sesja z mapą albo z ukończeniem, z reszty połowa.',
  'Świat E: mapa i ukończenie niezależne, różnice robi los.',
  'Ta sama tabela, pięć mechanizmów.',
  'Ta sama tabela, pięć mechanizmów.',
];

function picture(s: State, env: Env, split?: number, shown?: number): Picture {
  const big = s.phase === 7 && env.params.duzo === true;
  const data = s.phase === 5 ? W.C : s.phase === 6 ? W.D : s.phase === 7 ? exactWorld('E', { ...DEFAULT_PARAMS, n: big ? N_BIG : N_DAY }) : s.phase === 4 ? W.B : W.A;
  const diagram = s.phase === 2 ? 'pytanie' : s.phase >= 3 && s.phase <= 7 ? (['A', 'B', 'C', 'D', 'E'] as World[])[s.phase - 3] : null;
  const days = big ? s.days900 : s.days90;
  return {
    data, seed: env.seed, nRef: big ? N_BIG : N_DAY, colored: s.phase >= 1, diagram,
    split: split ?? (s.phase === 5 ? 1 : 0),
    gray: s.phase === 6 ? (env.params.stacja === true ? 'stacja' : 'poza') : 'brak',
    hist: s.phase === 7 ? { days, shown: shown ?? days.length, threshold: OBS_DIFF, title: `${int(DAYS)} dni po ${int(big ? N_BIG : N_DAY)} sesji` } : undefined,
    overlay: s.phase >= 8 ? TABLE : undefined,
    caption: CAPTIONS[s.phase],
  };
}
const view = (s: State, env: Env): SceneSpec => sceneOf(picture(s, env));

// ───────────── predykcja 1 (krok 2, wynik w kroku 9) ─────────────
const OPT = { harm: 'przeszkadza', stuck: 'utknieci', unknown: 'nie-wiadomo', chance: 'przypadek' };
const predictTable: PredictTask = {
  kind: 'predykcja', id: PREDICT_TABLE, title: 'co mówi tabela o mapie',
  prompt: `Z mapą ukończyło zadanie ${pct(mapRate(OBSERVED))} sesji, bez mapy ${pct(noRate(OBSERVED))}. **Co mówi ta tabela o mapie?**`,
  input: { type: 'choice', options: [
    { id: OPT.harm, text: 'mapa przeszkadza w zadaniu' },
    { id: OPT.stuck, text: 'gracze otwierają mapę, bo utknęli' },
    { id: OPT.unknown, text: 'z samej tabeli nie da się tego rozstrzygnąć' },
    { id: OPT.chance, text: 'to przypadek' },
  ] },
  hints: [
    'Pomyśl, czy ta sama tabela mogłaby powstać, gdyby mapa nic nie robiła.',
    'Sesja, która utknęła, ma powód, żeby otworzyć mapę. Czy tabela pokazuje, co było pierwsze?',
    'Tabela nie zawiera kolejności zdarzeń, stażu graczy ani opisu, jak sesje trafiły do zbioru. Bez tych informacji pasuje kilka różnych mechanizmów naraz.',
  ],
  explanation: 'Pięć różnych mechanizmów dało co do sesji tę samą tabelę. Żeby wybrać między nimi, trzeba wiedzy spoza tabeli.',
  revealAt: 'odpowiedz',
  reveal: (answer) => {
    const a = String(answer);
    const comment = a === OPT.unknown ? 'Tak. Każdy z pięciu światów wytworzył dokładnie tę tabelę, więc sama tabela nie wybiera między nimi.'
      : a === OPT.harm ? 'To świat A — tylko jeden z pięciu. Światy B, C, D i E dały tę samą tabelę, choć tam mapa nic nie zmienia.'
        : a === OPT.stuck ? 'To świat B — tylko jeden z pięciu. Bez kolejności zdarzeń w czasie tabela nie odróżni go od pozostałych.'
          : 'To świat E — tylko jeden z pięciu. Wartość p mówi, jak zwyczajna jest taka różnica przy niezależności, ale nie wyklucza światów A–D.';
    return { truthText: 'z samej tabeli nie da się tego rozstrzygnąć', verdict: a === OPT.unknown ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: OPT.unknown, wrong: OPT.harm },
};

// ───────────── predykcja 2 (krok 7) ─────────────
const predictDays: PredictTask = {
  kind: 'predykcja', id: PREDICT_DAYS, title: 'ile dni na 100',
  prompt: `Świat E: mapa i ukończenie są niezależne. Każdego dnia Warsztat ma ${int(N_DAY)} sesji, w tym ${int(MAP_N)} z mapą. **W ilu dniach na 100 różnica odsetków wyjdzie co najmniej tak duża jak nasza, czyli ${THR} punktu w którąkolwiek stronę?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: 'dni', format: (v) => `${fmtNum(v, 1)} na 100` },
  hints: [
    `Zastanów się, jak bardzo może się wahać odsetek policzony z zaledwie ${int(MAP_N)} sesji.`,
    `Jedna sesja z ${int(MAP_N)} to ${fmtNum(100 / MAP_N, 1)} punktu odsetka. Różnica ${THR} punktu to tylko kilka ukończonych sesji więcej albo mniej.`,
    `Rachunek bez losowania (dwa rozkłady dwumianowe z szansą ${pct(E_DONE)}) daje ${pct(CHANCE)}, czyli około ${fmtNum(CHANCE * 100, 0)} dni na 100.`,
  ],
  explanation: `Przy ${int(N_DAY)} sesjach różnica ${THR} punktu zdarza się w mniej więcej co szóstym, siódmym dniu, choć mapa nic nie robi.`,
  reveal: (answer, state) => {
    const s = state as State, g = Number(answer), c = countAtLeast(s.days90, OBS_DIFF), verdict = daysVerdict(g);
    const comment = verdict === 'trafione' ? 'Dobrze: przy tej liczbie sesji taka różnica jest zwyczajna.'
      : g < 10 ? `Różnica ${THR} punktu wygląda na dużą, ale w grupie ${int(MAP_N)} sesji jedna sesja to ${fmtNum(100 / MAP_N, 1)} punktu. Los łatwo przesuwa odsetek o kilka sesji.`
        : 'Za dużo: większość dni daje różnicę mniejszą. Ale taka różnica nie jest rzadka.';
    return { truthText: `${fmtFixed(c / (DAYS / 100), 1)} na 100 w tym losowaniu (bez losowania: ${pct(CHANCE)})`, verdict, comment };
  },
  samples: { correct: Math.round(CHANCE * 100), wrong: 3 },
};

function frameC(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return sceneOf(picture(next, env, ease(t)));
}
function frameE(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const big = env.params.duzo === true;
  return sceneOf(picture(next, env, undefined, Math.round(ease(t) * (big ? next.days900 : next.days90).length)));
}

const D_ST = W.D.station!;
const steps: Array<Step<State>> = [
  {
    id: 'tabela', title: 'Tabela',
    what: `Każdy klocek to jedna sesja. Lewy prostokąt: ${int(MAP_N)} sesji, które otworzyły mapę; prawy: ${int(NO_N)} sesji bez mapy. Pomarańczowy klocek to sesja, która ukończyła zadanie, niebieski — która nie ukończyła (w tej lekcji kolory nie znaczą „przed” i „po”). Z mapą ukończyło ${frac(OBSERVED, 'map')} = ${pct(mapRate(OBSERVED))}, bez mapy ${frac(OBSERVED, 'no')} = ${pct(noRate(OBSERVED))}. Różnica: ${pct(mapRate(OBSERVED))} − ${pct(noRate(OBSERVED))} = ${fmtNum(OBS_DIFF, 1)} [[punkt procentowy|punktu procentowego]].`,
    why: `Tak wygląda zależność w danych: szansa ukończenia jest inna z mapą i bez niej, więc te dwie cechy nie spełniają warunku [[niezależność|niezależności]]. Tabela mówi, że idą w parze. Nie mówi, skąd to się wzięło — tym zajmą się kroki od ${stepNo('swiat-a')} do ${stepNo('swiat-e')}.`,
    formulas: () => [
      rateFormula('szansa ukończenia z mapą', MAP_DONE, MAP_N, 'ukończone z mapą', 'sesje z mapą'),
      rateFormula('szansa ukończenia bez mapy', NO_DONE, NO_N, 'ukończone bez mapy', 'sesje bez mapy'),
      { result: term('różnica [punkty procentowe]', OBS_DIFF, fmtNum(OBS_DIFF, 1)), expr: [term('z mapą', mapRate(OBSERVED), pct(mapRate(OBSERVED))), '−', term('bez mapy', noRate(OBSERVED), pct(noRate(OBSERVED)))] },
    ],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'intuicja', title: 'Pierwsza intuicja', predict: predictTable,
    what: 'Na górze sceny stają dwa węzły: „mapa” i „ukończenie”. Strzałki między nimi jeszcze nie ma. Twoja odpowiedź na pytanie z karty jest zapisana.',
    why: `Zapisana intuicja wróci w kroku ${stepNo('odpowiedz')}: zobaczysz, czy przetrwała pięć światów. Bez zapisu łatwo potem uznać, że „od początku było wiadomo”.`,
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'swiat-a', title: 'Świat A: przyczyna',
    what: `Świat A. Generator: mapę otwiera losowo ${pct(A_MAP_SHARE)} sesji, a otwarcie mapy obniża szansę ukończenia z ${pct(A_BASE)} do ${pct(A_BASE - A_DROP_PTS / 100)} (pauza rozprasza). Z ${int(N_DAY)} sesji daje dokładnie tę samą tabelę: ${frac(W.A.tab, 'map')} i ${frac(W.A.tab, 'no')}. Diagram: strzałka od mapy do ukończenia. To [[związek przyczynowy]] (causal relationship): zmiana jednej cechy, przy wszystkim innym bez zmian, zmienia drugą.`,
    why: 'To wyjaśnienie przychodzi do głowy pierwsze, bo zgadza się z historią projektanta. Ale to tylko jedno z pięciu: następne cztery światy dadzą tę samą tabelę, choć mapa nie wpływa w nich na ukończenie.',
    formulas: () => [
      { result: term('szansa ukończenia z mapą', A_BASE - A_DROP_PTS / 100, pct(A_BASE - A_DROP_PTS / 100)), expr: [term('szansa bez mapy', A_BASE, pct(A_BASE)), '−', term('spadek od mapy [punkty]', A_DROP_PTS, fmtNum(A_DROP_PTS, 1))] },
      { result: term('ukończone z mapą', W.A.tab.mapDone), expr: [term('sesje z mapą', W.A.tab.mapN), '×', term('szansa ukończenia z mapą', A_BASE - A_DROP_PTS / 100, pct(A_BASE - A_DROP_PTS / 100))] },
    ],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'swiat-b', title: 'Świat B: odwrócona przyczyna',
    what: (() => {
      const t = W.B.tab, done = t.mapDone + t.noDone, stuck = total(t) - done, ms = t.mapN - t.mapDone;
      return `Świat B. Najpierw rozstrzyga się wynik: ${int(done)} z ${int(total(t))} sesji ukończy zadanie, ${int(stuck)} utknie. Utknięte otwierają mapę częściej: ${int(ms)} / ${int(stuck)} = ${pct(ms / stuck)}, idące gładko rzadziej: ${int(t.mapDone)} / ${int(done)} = ${pct(t.mapDone / done)}. Razem z mapą: ${int(ms)} + ${int(t.mapDone)} = ${int(t.mapN)} sesji, w tym ${int(t.mapDone)} ukończonych — znów ta sama tabela. Mapa nic tu nie zmienia, jest skutkiem utknięcia: w logach otwiera się po co najmniej ${fmtCountCase(B_MINUTES, 'minucie', 'minutach')} bez postępu. To [[odwrócona przyczyna]] (reverse causation).`;
    })(),
    why: 'Tabela sesji nie zna kolejności zdarzeń. Strzałka może biec od mapy do wyniku albo od kłopotów do mapy, a liczby w tabeli są w obu przypadkach te same.',
    formulas: () => {
      const t = W.B.tab, done = t.mapDone + t.noDone, stuck = total(t) - done;
      return [
        rateFormula('szansa mapy wśród utkniętych', t.mapN - t.mapDone, stuck, 'utknięte z mapą', 'utknięte'),
        rateFormula('szansa mapy wśród kończących', t.mapDone, done, 'kończące z mapą', 'kończące'),
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'swiat-c', title: 'Świat C: wspólna przyczyna',
    what: (() => {
      const [n, v] = W.C.strata;
      return `Świat C. Klocki rozsuwają się na dwa pasy: nowi gracze (góra) i weterani (dół). Wśród nowych odsetek ukończeń z mapą to ${frac(n, 'map')} = ${pct(mapRate(n))}, bez mapy ${frac(n, 'no')} = ${pct(noRate(n))}. Wśród weteranów: ${frac(v, 'map')} = ${pct(mapRate(v))} i ${frac(v, 'no')} = ${pct(noRate(v))}. W każdym pasie mapa nic nie zmienia. Nowi częściej otwierają mapę (${int(n.mapN)} z ${int(total(n))}) i rzadziej kończą, więc razem wychodzi znów ${frac(W.C.tab, 'map')} kontra ${frac(W.C.tab, 'no')}. Staż to [[wspólna przyczyna]] (common cause).`;
    })(),
    why: 'Trzecia cecha napędza obie: nowy gracz częściej sięga po mapę i rzadziej kończy zadanie. To ten sam mechanizm co [[efekt składu]] z lekcji 1.14: razem widać zależność, której nie ma w żadnym pasie. Jak decydować, co kontrolować, pokaże lekcja 11.5.',
    formulas: () => {
      const [n, v] = W.C.strata;
      return [
        rateFormula('nowi z mapą', n.mapDone, n.mapN, 'ukończone', 'sesje'),
        rateFormula('nowi bez mapy', n.noDone, n.noN, 'ukończone', 'sesje'),
        rateFormula('weterani z mapą', v.mapDone, v.mapN, 'ukończone', 'sesje'),
        rateFormula('weterani bez mapy', v.noDone, v.noN, 'ukończone', 'sesje'),
      ];
    },
    apply: (s) => ({ ...s, phase: 5 }),
    animate: { duration: 2, lead: 'Rozsuwamy klocki według stażu gracza.', frame: frameC },
  },
  {
    id: 'swiat-d', title: 'Świat D: selekcja', controls: ['stacja'],
    what: (() => {
      const t = W.D.tab, lost = total(D_ST) - total(t), notDone = D_ST.noN - D_ST.noDone;
      return `Świat D. W całej Stacji tego dnia Warsztat ${verbFor(total(D_ST), 'odwiedziła', 'odwiedziły', 'odwiedziło')} ${int(total(D_ST))} sesji: z mapą ${int(D_ST.mapN)} (ukończyło ${int(D_ST.mapDone)}), bez mapy ${int(D_ST.noN)} (ukończyło ${int(D_ST.noDone)}). Odsetki: ${frac(D_ST, 'map')} = ${pct(mapRate(D_ST))} i ${frac(D_ST, 'no')} = ${pct(noRate(D_ST))}, więc zależności nie ma. Klient wysyła pełny log zawsze po otwarciu mapy albo ukończeniu zadania, a z pozostałych ${int(notDone)} sesji tylko ${pct(D_KEEP)}. Szary prostokąt to ${int(lost)} sesji, które nie trafiły do logu. Zbiór analityka: z mapą ${frac(t, 'map')}, bez mapy ${int(t.noDone)} / (${int(D_ST.noDone)} + ${int(t.noN - D_ST.noDone)}), czyli ${frac(t, 'no')} — tabela obserwowana. Przełącznik „cała Stacja” dokłada szare sesje z powrotem.`;
    })(),
    why: 'Zależność powstała w samym sposobie zbierania danych: filtr „mapa albo ukończenie, z reszty część” wpuszcza do zbioru za mało sesji bez mapy i bez sukcesu. To [[obciążenie doboru]] w wersji z lekcji 2.15, czyli [[paradoks Berksona]]: wybór według „jedno albo drugie” tworzy zależność, której w Stacji nie ma.',
    formulas: () => [
      rateFormula('cała Stacja: z mapą', D_ST.mapDone, D_ST.mapN, 'ukończone z mapą', 'sesje z mapą'),
      rateFormula('cała Stacja: bez mapy', D_ST.noDone, D_ST.noN, 'ukończone bez mapy', 'sesje bez mapy'),
      rateFormula('zbiór analityka: bez mapy', W.D.tab.noDone, W.D.tab.noN, 'ukończone bez mapy', 'sesje bez mapy w logu'),
    ],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'swiat-e', title: 'Świat E: przypadek', predict: predictDays, controls: ['duzo'],
    what: (s) => {
      const c = countAtLeast(s.days90, OBS_DIFF), cb = countAtLeast(s.days900, OBS_DIFF);
      return `Świat E: mapa i ukończenie są niezależne, szansa ukończenia w obu grupach to ${pct(E_DONE)}. Losujemy ${int(DAYS)} dni po ${int(N_DAY)} sesji (${int(MAP_N)} z mapą). Histogram w prawym dolnym rogu zbiera różnice odsetków z kolejnych dni. W tym losowaniu różnicę co najmniej ${THR} punktu w którąkolwiek stronę miało ${int(c)} / ${int(DAYS)} = ${fmtPct(c / DAYS, 1)} dni, czyli około ${fmtFixed(c / (DAYS / 100), 1)} na 100. Rachunek bez losowania (dwa [[rozkład dwumianowy|rozkłady dwumianowe]]) daje ${pct(CHANCE)}. Test dokładny Fishera dla naszej tabeli: [[wartość p]] = ${fmtP(P_OBS)}. Przełącznik „${int(N_BIG)} sesji” powtarza losowanie dla dni po ${int(N_BIG)} sesji: w tym losowaniu co najmniej taką różnicę miało ${int(cb)} z ${int(DAYS)} dni, a nasza tabela razy ${int(BIG)}, czyli ${frac(scaleTab(OBSERVED, BIG), 'map')} kontra ${frac(scaleTab(OBSERVED, BIG), 'no')} ma wartość p ${pWords(P_BIG)}.`;
    },
    why: `Przypadek to jedyne z pięciu wyjaśnień, które słabnie, gdy danych przybywa: przy ${int(N_DAY)} sesjach różnica ${THR} punktu jest zwyczajna, przy ${int(N_BIG)} praktycznie się nie zdarza. Światy A–D przy ${int(N_BIG)} sesjach dają tę samą tabelę razy ${int(BIG)}, więc ich więcej danych nie wykluczy.`,
    formulas: (s, env) => {
      const big = env.params.duzo === true, c = countAtLeast(big ? s.days900 : s.days90, OBS_DIFF);
      return [{
        result: term(`dni z różnicą co najmniej ${THR} punktu`, c / DAYS, fmtPct(c / DAYS, 1), 'skrajne'),
        expr: [term('dni z taką różnicą', c), '/', term('wszystkie dni', DAYS)],
        note: `${int(big ? N_BIG : N_DAY)} sesji dziennie. Bez losowania: ${pct(big ? CHANCE_BIG : CHANCE)}.`,
      }];
    },
    apply: (s, env) => {
      const r = env.rng(STREAM_DAYS);
      return { ...s, phase: 7, days90: drawDays('E', DEFAULT_PARAMS, r.fork()), days900: drawDays('E', { ...DEFAULT_PARAMS, n: N_BIG }, r.fork()) };
    },
    animate: { duration: 2.5, lead: `Losujemy ${int(DAYS)} dni po ${int(N_DAY)} sesji.`, frame: frameE },
  },
  {
    id: 'rozroznienie', title: 'Co rozróżnia światy',
    what: 'Tabela pod sceną zbiera, czego trzeba się dowiedzieć spoza tabeli sesji. A kontra B: kolejność zdarzeń w czasie (czy mapa jest otwierana przed, czy po utknięciu). C: rozbicie na trzecią cechę (staż). D: jak dane trafiły do zbioru (porównanie z całością). E: liczebność i powtórzenie na innych dniach. A kontra wszystkie: eksperyment, w którym mapę ukrywa się losowo części sesji (lekcja 11.3).',
    why: 'Każde wyjaśnienie wymaga innej wiedzy spoza tabeli. To plan pracy, a nie lista wymówek: każdy wiersz to konkretne zapytanie albo test do zrobienia.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Tabelę ${frac(OBSERVED, 'map')} kontra ${frac(OBSERVED, 'no')} mogło wytworzyć każde z pięciu wyjaśnień. Zanim schowamy mapę, trzeba sprawdzić kolejność zdarzeń, rozbić wynik na staż, porównać zbiór z całą Stacją i powtórzyć na większej liczbie dni. Najlepiej przez kilka dni losowo ukrywać mapę części graczy.`,
    why: 'Pierwsza intuicja „mapa przeszkadza” to hipoteza, a nie wniosek. Więcej danych usunie tylko przypadek; pozostałe cztery wyjaśnienia wymagają wiedzy, której w tabeli nie ma.',
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.1', title: 'Mapa przeszkadza w zadaniu — czy ci, którzy utknęli, otwierają mapę?', part: 11, level: 'rdzeń', requires: [], defaultSeed: DEFAULT_SEED_111,
  question: `W jednym dniu Warsztat ${verbFor(N_DAY, 'odwiedziła', 'odwiedziły', 'odwiedziło')} ${int(N_DAY)} sesji. ${int(MAP_N)} z nich ${verbFor(MAP_N, 'otworzyła', 'otworzyły', 'otworzyło')} mapę i z tych ${int(MAP_DONE)} ${verbFor(MAP_DONE, 'ukończyła', 'ukończyły', 'ukończyło')} zadanie (${pct(mapRate(OBSERVED))}); z ${int(NO_N)} sesji bez mapy ${verbFor(NO_DONE, 'ukończyła', 'ukończyły', 'ukończyło')} ${int(NO_DONE)} (${pct(noRate(OBSERVED))}). Projektant chce schować przycisk mapy, „bo mapa przeszkadza w zadaniu”. Co jeszcze — poza tym, że mapa przeszkadza — mogło wytworzyć dokładnie tę tabelę?`,
  params: [
    { id: 'stacja', label: 'cała Stacja', help: 'Dokłada sesje, które nie trafiły do logu.', kind: 'toggle', default: false },
    { id: 'duzo', label: `${fmtInt(N_BIG)} sesji`, help: `Dzień ${krotnie(BIG, 0)} większy, ta sama szansa ukończenia.`, kind: 'toggle', default: false },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
