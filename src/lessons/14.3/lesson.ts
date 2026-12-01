/**
 * Lekcja 14.3 — Czy segmenty są prawdziwe.
 * Stan = sama faza; gracze, podziały i próby bootstrapowe liczone raz na ziarno (model.setWorld).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Env, Lesson, LiveFormula, OverlaySpec, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DAYS_DEF, DAYS_NEXT, DEFAULT_SEED_143, DRAWS, FALLS, HAND_FULL, HAND_SAMPLE, K, LAMBDA_30, N, SEG_THRESHOLD, STABLE, WEEK,
  agreeing, ariParts, bandOf, pairCount, ratioVerdict, segmentTruth, setWorld, stepNo, total, aris, mean, type SetWorld, type Spread,
} from './model';
import { CAM, PERIOD_STEPS, ari2, graczy, partitionScene, periodActors, prob, slowo, stabilityScene, stackTop, type PeriodPanel } from './scene';
import { contingencyTable } from '../../stats/cluster';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza + surowe wyniki losowań pokazane w krokach: pierwsza próba zestawu A oraz rozrzut indeksów A i B. */
export interface State { phase: number; first: { distinct: number; changed: number } | null; a: Spread | null; b: Spread | null }

const params: ParamDef[] = [
  { id: 'pokazA', label: 'Pokaż zestaw A', help: 'Zestawia prawdziwe typy (zestaw A) z jedną chmurą bez typów (zestaw B).', kind: 'toggle', default: false },
];
const TRUTH = segmentTruth(LAMBDA_30, SEG_THRESHOLD);
const list = (xs: readonly number[]): string => xs.map((x) => fmtInt(x)).join(', ');
const fmt2 = (v: number): string => fmtFixed(v, 2);
const razy = (r: number): string => krotnie(r, 2);
/** „od 0,22 do 0,93”, a gdy wszystkie próby wyszły tak samo po zaokrągleniu — „każda próba po zaokrągleniu dała 1,00”. */
export const zakres = (s: Spread): string => (ari2(s.min) === ari2(s.max) ? `każda próba po zaokrągleniu dała ${ari2(s.min)}` : `od ${ari2(s.min)} do ${ari2(s.max)}`);

// ───────────────────────────── widoki ─────────────────────────────

const withOverlays = (scene: SceneSpec, overlays: OverlaySpec[]): SceneSpec => ({ ...scene, overlays });

function sceptykTable(): OverlaySpec {
  return {
    kind: 'table', id: 'zestawy', title: 'Trzy zestawy i trzy sprawdziany', placement: 'full', columns: ['Co sprawdzamy', 'Gdzie w lekcji'],
    rows: [
      { header: 'Typy: wojownicy, odkrywcy, zaglądający', cells: [{ text: '(a) czy segmenty wracają, gdy policzymy je jeszcze raz' }, { text: `kroki ${stepNo('bootstrap')}–${stepNo('zestawA')}` }] },
      { header: 'Mało / średnio / bardzo zaangażowani, wycięci z jednej cechy', cells: [{ text: '(a) i (b): czy wracają i czy między grupami jest przerwa' }, { text: `krok ${stepNo('zestawB')}` }] },
      { header: `Segment „zaangażowani” (co najmniej ${fmtInt(SEG_THRESHOLD)} sesji w ${fmtInt(DAYS_DEF)} dniach)`, cells: [{ text: '(c) czy nie został zdefiniowany przez to, co ma wyjaśniać' }, { text: `kroki ${stepNo('wynik')}–${stepNo('kolejny')}` }] },
    ],
  };
}

function handTable(): OverlaySpec {
  const { counts } = contingencyTable(HAND_FULL, HAND_SAMPLE);
  return {
    kind: 'table', id: 'tabela-par', title: 'Ilu graczy ma jaką parę numerów', placement: 'bottom', columns: counts[0].map((_, c) => `z próby: skupisko ${fmtInt(c + 1)}`),
    rows: counts.map((row, r) => ({ header: `pełny: skupisko ${fmtInt(r + 1)}`, cells: row.map((x) => ({ text: fmtInt(x) })) })),
  };
}

function periodPanels(grow: number): PeriodPanel[] {
  return [
    { id: 'o1', cx: -2.3, title: `dni 1–${fmtInt(DAYS_DEF)}`, values: [TRUTH.segment, TRUTH.rest], ratio: TRUTH.ratio },
    { id: 'o2', cx: 2.9, title: `dni ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)}`, values: [LAMBDA_30, LAMBDA_30], ratio: 1, grow },
  ];
}
const periodScene = (grow: number, caption: string): SceneSpec => ({ camera: CAM, actors: periodActors(PERIOD_STEPS, periodPanels(grow)), caption });

function verdictTable(a: SetWorld, b: SetWorld): OverlaySpec {
  const span = (w: SetWorld): string => `średni indeks ${ari2(w.stats.mean)}, ${zakres(w.stats)}`;
  return {
    kind: 'table', id: 'werdykty', title: 'Trzy zestawy, trzy werdykty', placement: 'full', columns: ['Co wyszło', 'Werdykt'],
    rows: [
      { header: 'Typy: wojownicy, odkrywcy, zaglądający', cells: [{ text: span(a) }, { text: 'prawdziwe typy', strong: true }] },
      { header: 'Mało / średnio / bardzo zaangażowani, wycięci z jednej cechy', cells: [{ text: `${span(b)}; jeden garb, bez przerwy` }, { text: 'przedziały, nie typy', strong: true }] },
      { header: 'Segment „zaangażowani”', cells: [{ text: `iloraz sesji ${fmt2(TRUTH.ratio)} w dniach 1–${fmtInt(DAYS_DEF)}, ${fmt2(1)} w dniach ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)}` }, { text: 'nic nie mówi bez pomiaru w następnym okresie', strong: true }] },
    ],
  };
}

function view(s: State, env: Env): SceneSpec {
  const ph = s.phase, a = setWorld(env, 'A');
  const base = { players: a.players, boot: a.boot };
  if (ph === 0) return stabilityScene({ ...base, shown: 0, caption: 'Zestaw A: gracze Stacji z podziałem na trzy skupiska. Za chwilę sprawdzimy, czy podział przetrwa.' });
  if (ph === 1) return withOverlays(stabilityScene({ ...base, shown: 0, caption: 'Trzy zestawy i trzy sprawdziany.' }), [sceptykTable()]);
  if (ph === 2) return stabilityScene({ ...base, shown: 1, mark: true, feature: 1, caption: 'Kolor kulki: skupisko z podziału pełnego; kwadraty: jego środki; obwódka: gracze, którzy w tej próbie zmienili skupisko.' });
  if (ph === 3) return withOverlays(partitionScene(HAND_FULL, HAND_SAMPLE, { pairs: true, caption: 'Niebieskie pola: pary, co do których oba podziały się zgadzają.' }), [handTable()]);
  if (ph === 4) return stabilityScene({ ...base, shown: DRAWS, feature: DRAWS, caption: 'Zestaw A: każdy klocek to jedna próba bootstrapowa. Pomarańczowa kreska: średni indeks.' });
  if (ph === 5) {
    const w = env.params.pokazA === true ? a : setWorld(env, 'B');
    return stabilityScene({ players: w.players, boot: w.boot, shown: DRAWS, feature: DRAWS, caption: w.id === 'A' ? 'Zestaw A (prawdziwe typy).' : 'Zestaw B (jedna chmura bez typów): przerywane granice rozchodzą się wokół ciągłych.' });
  }
  if (ph === 6) return periodScene(0, `Dni 1–${fmtInt(DAYS_DEF)}: segment wycięto z liczby sesji w tych samych dniach.`);
  return periodScene(1, ph === 7 ? `Dni ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)}: ci sami gracze, ten sam segment.` : 'Trzy zestawy, trzy werdykty.');
}

const hollow = (a: ActorSpec): ActorSpec => (a.kind === 'blocks' || a.kind === 'labels' ? { ...a, items: [] } : a.kind === 'lines' ? { ...a, series: [] } : a);

// ───────────────────────────── wzory ─────────────────────────────

function meanFormula(w: SetWorld): LiveFormula {
  const ari = aris(w.boot), sum = Math.round(total(ari) * 1000) / 1000;
  return {
    result: { label: 'średni indeks', value: mean(ari), text: ari2(mean(ari)) },
    expr: [{ label: 'suma indeksów z prób', value: sum, text: fmtFixed(sum, 3) }, '/', { label: 'liczba prób', value: ari.length, text: fmtInt(ari.length) }],
    note: 'Suma zaokrąglona do tysięcznych; średnia liczona z pokazanej sumy.',
  };
}

function handFormulas(): LiveFormula[] {
  const n = HAND_FULL.length, all = pairCount(n), agree = agreeing(HAND_FULL, HAND_SAMPLE), p = ariParts(HAND_FULL, HAND_SAMPLE);
  return [
    { result: { label: 'wszystkie pary', value: all, text: fmtInt(all) }, expr: [{ label: 'liczba graczy', value: n, text: fmtInt(n) }, '×', '(', { label: 'liczba graczy', value: n, text: fmtInt(n) }, '−', '1', ')', '/', '2'] },
    { result: { label: 'indeks Randa', value: agree / all, text: fmt2(agree / all) }, expr: [{ label: 'pary zgodne', value: agree, text: fmtInt(agree) }, '/', { label: 'wszystkie pary', value: all, text: fmtInt(all) }], note: 'Zgodna para: oba podziały wkładają ją razem albo oba rozdzielają.' },
    {
      result: { label: 'skorygowany indeks Randa', value: p.ari, text: fmt2(p.ari) },
      expr: ['(', { label: 'pary razem w obu podziałach', value: p.together, text: fmtInt(p.together) }, '−', { label: 'oczekiwane przy losowym podziale', value: p.expected, text: fmtFixed(p.expected, 1) }, ')', '/', '(', { label: 'największe możliwe', value: p.most, text: fmtFixed(p.most, 1) }, '−', { label: 'oczekiwane przy losowym podziale', value: p.expected, text: fmtFixed(p.expected, 1) }, ')'],
      note: `Oczekiwane = pary razem w pierwszym podziale × pary razem w drugim / wszystkie pary = ${fmtInt(p.inRows)} × ${fmtInt(p.inColumns)} / ${fmtInt(p.all)} = ${fmtFixed(p.expected, 1)}. Największe możliwe = średnia z tych dwóch liczb par = (${fmtInt(p.inRows)} + ${fmtInt(p.inColumns)}) / 2 = ${fmtFixed(p.most, 1)}.`,
    },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_B = '14.3-p-zestaw-b';
export const PREDICT_NEXT = '14.3-p-kolejny-okres';
const BAND_COMMENT = {
  zero: 'Chmura bez typów nie znaczy „zgodność jak z przypadku”. k-średnich tnie ją na kawałki według odległości do środków, więc przy innej próbie kawałki są podobne, tylko granice się przesuwają. Większość graczy ląduje w tych samych kawałkach.',
  jeden: 'Tak byłoby przy prawdziwych typach (zestaw A). Tu granice kawałków pływają, bo w chmurze bez przerwy nic nie przytrzymuje środków w jednym miejscu.',
  sredni: 'Dobre wyczucie: podział częściowo wraca (kawałki są podobne), ale granice pływają, więc indeks jest pośredni i mocno zależy od próby.',
} as const;

const predictB: PredictTask = {
  kind: 'predykcja', id: PREDICT_B, title: 'jedna chmura pocięta na trzy',
  prompt: `Zestaw B to jedna chmura graczy bez typów. [[k-średnich]] i tak podzieli ją na ${slowo(K)} skupiska. Powtarzamy bootstrap ${fmtInt(DRAWS)} razy, jak w zestawie A. **Jaki będzie średni skorygowany indeks z tych prób?**`,
  input: { type: 'choice', options: [
    { id: 'jeden', text: 'Około 1: podział wraca prawie za każdym razem' },
    { id: 'sredni', text: 'Gdzieś pośrodku, z dużym rozrzutem między próbami' },
    { id: 'zero', text: 'Około 0: nie ma struktury, więc zgodność jak z przypadku' },
  ] },
  hints: [
    'Zastanów się, czy k-średnich tnie jedną chmurę na ślepo, czy według jakiejś reguły.',
    'Algorytm zawsze tnie chmurę na kawałki według odległości do środków. Przy innej próbie środki stoją w trochę innych miejscach, ale kawałki zwykle są podobne.',
    'Skoro kawałki są podobne, ale nie identyczne, indeks nie będzie ani 1, ani 0. Będzie pośredni i będzie się mocno zmieniał między próbami.',
  ],
  explanation: 'k-średnich tnie jedną chmurę na kawałki prawie tak samo, ale granice pływają. Zgodność jest więc częściowa: nie 1, bo granice się przesuwają, i nie 0, bo podział trzyma się ogólnego kształtu chmury.',
  reveal: (answer, _state, env) => {
    const st = setWorld(env, 'B').stats, band = bandOf(st.mean), ok = answer === band;
    return {
      truthText: `średni indeks ${ari2(st.mean)}, od ${ari2(st.min)} do ${ari2(st.max)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? BAND_COMMENT[band] : `${BAND_COMMENT[answer as keyof typeof BAND_COMMENT] ?? ''} W tym losowaniu średni indeks to ${ari2(st.mean)}.`,
    };
  },
  samples: { correct: 'sredni', wrong: 'zero' },
};

const predictNext: PredictTask = {
  kind: 'predykcja', id: PREDICT_NEXT, title: 'ten sam segment w kolejnym okresie',
  prompt: `Segment „zaangażowani” wycięto z dni 1–${fmtInt(DAYS_DEF)}. Teraz mierzymy tych samych graczy w dniach ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)}; wszyscy nadal mają taką samą skłonność do grania. **Ile razy więcej sesji będą mieli „zaangażowani” niż reszta?**`,
  input: { type: 'slider', min: 0.5, max: 4, step: 0.1, format: (v) => krotnie(v, 1) },
  hints: [
    'Przypomnij sobie, z czego zrobiono segment i czy ta sama przyczyna działa w następnych dniach.',
    `W dniach ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)} los sesji jest wylosowany od nowa. To, że gracz był w segmencie, nie zmienia, ile sesji wylosuje teraz.`,
    `Wszyscy gracze mają średnio ${fmtInt(DAYS_DEF)} / ${fmtInt(WEEK)} = ${fmt2(LAMBDA_30)} sesji w ${fmtInt(DAYS_DEF)} dniach, więc obie grupy mają ${fmt2(LAMBDA_30)}, a iloraz wynosi ${fmt2(LAMBDA_30)} / ${fmt2(LAMBDA_30)} = ${fmtFixed(1, 2)}.`,
  ],
  explanation: `Segment wycięto z losu z dni 1–${fmtInt(DAYS_DEF)}, a w kolejnym okresie los jest wylosowany od nowa. Gracze byli jednakowi, więc obie grupy mają tyle samo sesji.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = ratioVerdict(g, 1, TRUTH.ratio);
    return {
      truthText: `${fmt2(LAMBDA_30)} kontra ${fmt2(LAMBDA_30)} sesji, czyli ${fmtFixed(1, 2)} raza`, verdict,
      comment: Math.abs(g - TRUTH.ratio) <= 0.3 ? `To przewaga z dni 1–${fmtInt(DAYS_DEF)}, czyli z okresu, w którym segment zdefiniowano. W następnym okresie jej nie ma, bo segment wyciągnięto właśnie z tej liczby.` : verdict === 'trafione' ? 'Dobrze: segment wycięty po wyniku nie przenosi przewagi na następny okres.' : 'Kierunek dobry, ale gracze byli jednakowi, więc w następnym okresie obie grupy mają dokładnie tyle samo.',
    };
  },
  samples: { correct: 1, wrong: Number(TRUTH.ratio.toFixed(1)) },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'sceptyk', title: 'Zadanie sceptyka',
    what: `Zanim uwierzymy w segmenty, stawiamy im trzy warunki. (a) Segment wraca, gdy policzymy go na innej próbie tych samych graczy. (b) Między grupami jest przerwa, a nie tylko granica poprowadzona w środku jednej chmury. (c) Segment nie został zdefiniowany przez to, co ma potem wyjaśniać. Tabela przypisuje warunki do trzech zestawów z pytania.`,
    why: `Każdy zestaw psuje się inaczej, więc potrzebujemy różnych sprawdzianów. Warunek (a) zajmie kroki ${stepNo('bootstrap')}–${stepNo('zestawA')}, (b) krok ${stepNo('zestawB')}, a (c) kroki ${stepNo('wynik')}–${stepNo('kolejny')}.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'bootstrap', title: 'Bootstrap skupisk',
    what: (s) => {
      const d = s.first as NonNullable<State['first']>;
      return `Losujemy ${graczy(N)} ze zwracaniem, jak w [[bootstrap|bootstrapie]]. To [[próba bootstrapowa]] (bootstrap resample): ten sam gracz może do niej trafić kilka razy, a innego może zabraknąć. W tej próbie jest ${fmtCount(d.distinct, 'różny gracz', 'różnych graczy', 'różnych graczy')} z ${fmtInt(N)}.\n\nNa tej próbie liczymy [[k-średnich]] od nowa (k = ${fmtInt(K)}), a potem przypisujemy do najbliższego z nowych środków WSZYSTKICH ${fmtCountCase(N, 'gracza', 'graczy')}. Dzięki temu oba podziały, pełny i z próby, dotyczą tych samych graczy. Na scenie kolor kulki to [[skupisko]] z podziału pełnego, kwadraty to jego środki, a obwódka wokół kulki oznacza gracza, który w tej próbie wylądował w innym skupisku. ${d.changed === 0 ? 'Tym razem nie ma takich graczy.' : `Tym razem jest ich ${fmtInt(d.changed)} z ${fmtInt(N)}.`}`;
    },
    why: `Gdyby segmenty były prawdziwe, inna próba tych samych graczy dałaby prawie ten sam podział. Jedna próba niczego jednak nie rozstrzyga: potrzebna jest liczba, która mierzy zgodność dwóch podziałów. Zbudujemy ją w kroku ${stepNo('miara')}.`,
    formulas: (s) => {
      const d = s.first as NonNullable<State['first']>;
      return [{ result: { label: 'odsetek graczy w innym skupisku', value: d.changed / N, text: fmtPct(d.changed / N, 1) }, expr: [{ label: 'gracze, którzy zmienili skupisko', value: d.changed, text: fmtInt(d.changed) }, '/', { label: 'wszyscy gracze', value: N, text: fmtInt(N) }] }];
    },
    apply: (s, env) => { const d = setWorld(env, 'A').boot.draws[0]; return { ...s, phase: 2, first: { distinct: d.distinct, changed: d.changed } }; },
  },
  {
    id: 'miara', title: 'Jak zmierzyć zgodność dwóch podziałów',
    what: () => {
      const n = HAND_FULL.length, all = pairCount(n), agree = agreeing(HAND_FULL, HAND_SAMPLE), p = ariParts(HAND_FULL, HAND_SAMPLE);
      return `Numery skupisk są umowne: skupisko „1” w jednym podziale może odpowiadać skupisku „2” w drugim. Dlatego porównujemy pary graczy. Przykład na ${graczy(n)}: podział pełny ${list(HAND_FULL)} i podział z próby ${list(HAND_SAMPLE)} (numer skupiska każdego gracza po kolei). Par jest ${fmtInt(n)} × ${fmtInt(n - 1)} / 2 = ${fmtInt(all)}. Para jest zgodna, gdy oba podziały wkładają ją razem albo oba rozdzielają; na scenie to niebieskie pola: ${fmtInt(agree)} z ${fmtInt(all)}. Indeks Randa = pary zgodne / wszystkie pary = ${fmtInt(agree)} / ${fmtInt(all)} = ${fmt2(agree / all)}.\n\nTo wygląda dobrze, ale nawet losowy podział zgadza się w wielu parach. [[skorygowany indeks Randa]] (adjusted Rand index, ARI) odejmuje zgodność, jakiej spodziewamy się przy losowym podziale: tu daje ${fmt2(p.ari)}. Wartość 1 oznacza identyczne podziały, a około 0 — zgodność jak z przypadku.`;
    },
    why: `Skorygowany indeks patrzy na pary, a nie na numery, więc nie zależy od numeracji skupisk. Dzięki temu możemy porównać podział pełny z podziałem z każdej próby bootstrapowej. Zrobimy to ${fmtInt(DRAWS)} razy w kroku ${stepNo('zestawA')}.`,
    formulas: () => handFormulas(),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'zestawA', title: `Zestaw A: ${prob(DRAWS)}`,
    what: (s) => {
      const st = s.a as Spread;
      return `Powtarzamy bootstrap ${fmtInt(DRAWS)} razy na zestawie A i za każdym razem liczymy skorygowany indeks między podziałem pełnym a podziałem z próby. Klocki w prawym panelu to kolejne próby; każdy trafia do słupka swojego indeksu. W tym losowaniu średni indeks wynosi ${ari2(st.mean)} (${zakres(st)}).\n\nTo jest [[stabilność skupisk]] (cluster stability): czy podział wraca, gdy przelosujemy graczy. Pod chmurą ciągłe kreski to granice podziału pełnego na jednej cesze, długości sesji (połowa drogi między sąsiednimi środkami skupisk), a przerywane to granice z kolejnych prób; tu leżą blisko siebie. Orientacyjnie: średni indeks powyżej ${fmt2(STABLE)} to podział stabilny, od ${fmt2(FALLS)} do ${fmt2(STABLE)} widać jakiś wzór, ale granice płyną, a poniżej ${fmtFixed(FALLS, 1)} podział się rozpada. Pionowe linie na histogramie to progi ${fmtFixed(FALLS, 1)} i ${fmt2(STABLE)}.`;
    },
    why: `Prawdziwe typy wracają przy każdym przelosowaniu, bo środki leżą w środkach wyraźnych grup. To pierwszy sprawdzian, (a) z kroku ${stepNo('sceptyk')}. Nie wiemy jeszcze, co ten sam sprawdzian powie o grupach, których nie ma.`,
    formulas: (_s, env) => [meanFormula(setWorld(env, 'A'))],
    apply: (s, env) => ({ ...s, phase: 4, a: setWorld(env, 'A').stats }),
    animate: {
      duration: 3.5, lead: 'Kolejne próby bootstrapowe odkładają się na histogramie klocek po klocku.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const w = setWorld(env, 'A'), shown = Math.max(1, Math.ceil(t * DRAWS));
        const sc = stabilityScene({ players: w.players, boot: w.boot, shown, feature: shown, yTop: stackTop(aris(w.boot)), caption: `Próba ${fmtInt(shown)} z ${fmtInt(DRAWS)}.` });
        return { ...sc, actors: [...sc.actors, ...view(prev, env).actors.map(hollow)] };
      },
    },
  },
  {
    id: 'zestawB', title: 'Zestaw B: jedna chmura', predict: predictB, controls: ['pokazA'],
    what: (s) => {
      const a = s.a as Spread, b = s.b as Spread;
      return `Na scenie domyślnie zestaw B: jedna chmura graczy, a podział pełny i tak ma ${slowo(K)} skupiska. W tym losowaniu średni indeks z ${prob(DRAWS)} wynosi ${ari2(b.mean)} (${zakres(b)}). W zestawie A było ${ari2(a.mean)} (${zakres(a)}). Rozpiętość indeksu: ${fmt2(b.max - b.min)} w B wobec ${fmt2(a.max - a.min)} w A. Przełącznik „Pokaż zestaw A” zestawia oba zestawy.\n\nPod chmurą widać jedną cechę, długość sesji: histogram ma jeden garb i żadnej przerwy, w której granica miałaby leżeć. Przerywane granice z kolejnych prób rozchodzą się wokół ciągłych: podział częściowo wraca, bo kawałki są podobne, ale granice pływają.`;
    },
    why: 'Sama średnia zgodność nie wystarcza: liczy się też rozrzut i to, czy między grupami jest przerwa. Jedna chmura pocięta na trzy daje „mało / średnio / dużo”, czyli przedziały, a nie typy.',
    formulas: (_s, env) => [meanFormula(setWorld(env, 'B'))],
    apply: (s, env) => ({ ...s, phase: 5, b: setWorld(env, 'B').stats }),
    animate: {
      duration: 3.5, lead: 'Liczymy te same próby bootstrapowe dla jednej chmury.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const w = setWorld(env, 'B'), shown = Math.max(1, Math.ceil(t * DRAWS));
        return stabilityScene({ players: w.players, boot: w.boot, shown, feature: shown, caption: `Zestaw B, próba ${fmtInt(shown)} z ${fmtInt(DRAWS)}.` });
      },
    },
  },
  {
    id: 'wynik', title: 'Segment zdefiniowany po wyniku',
    what: () => `Trzeci zespół wycina segment „zaangażowani”: gracze z co najmniej ${fmtInt(SEG_THRESHOLD)} sesjami w dniach 1–${fmtInt(DAYS_DEF)}. Przyjmijmy, że wszyscy gracze są jednakowi: każdy gra średnio ${fmtInt(DAYS_DEF)} / ${fmtInt(WEEK)} = ${fmt2(LAMBDA_30)} sesji w ${fmtInt(DAYS_DEF)} dniach (raz na tydzień), a liczba sesji to los z [[rozkład poissona|rozkładu Poissona]]. Do segmentu trafia ${fmtPct(TRUTH.share, 1)} graczy. Średnia liczba sesji w dniach 1–${fmtInt(DAYS_DEF)}: segment ${fmt2(TRUTH.segment)}, reszta ${fmt2(TRUTH.rest)}, czyli ${fmt2(TRUTH.segment)} / ${fmt2(TRUTH.rest)} = ${fmt2(TRUTH.segment / TRUTH.rest)}: segment ma ${razy(TRUTH.ratio)} więcej sesji niż reszta.`,
    why: `Segment wycięto z liczby sesji, więc w tych samych dniach musi mieć ich więcej. Taki wynik wyjdzie zawsze, nawet gdy gracze niczym się nie różnią. Uczciwym testem jest pomiar w następnym okresie: krok ${stepNo('kolejny')}.`,
    formulas: () => [
      { result: { label: `sesje w ${fmtInt(DAYS_DEF)} dniach`, value: LAMBDA_30, text: fmt2(LAMBDA_30) }, expr: [{ label: 'dni okresu', value: DAYS_DEF, text: fmtInt(DAYS_DEF) }, '/', { label: 'dni w tygodniu', value: WEEK, text: fmtInt(WEEK) }], note: 'Raz na tydzień: tyle sesji średnio przypada na jednego gracza w tym okresie.' },
      { result: { label: 'iloraz sesji segment / reszta', value: TRUTH.segment / TRUTH.rest, text: fmt2(TRUTH.segment / TRUTH.rest) }, expr: [{ label: 'średnia sesji w segmencie', value: TRUTH.segment, text: fmt2(TRUTH.segment) }, '/', { label: 'średnia sesji w reszcie', value: TRUTH.rest, text: fmt2(TRUTH.rest) }] },
    ],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'kolejny', title: 'Ten sam segment w kolejnym okresie', predict: predictNext,
    what: () => `Bierzemy tych samych graczy i ten sam segment, czyli tych, którzy mieli co najmniej ${fmtInt(SEG_THRESHOLD)} sesji w dniach 1–${fmtInt(DAYS_DEF)}. Liczymy ich sesje w dniach ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)}. Średnia sesji: segment ${fmt2(LAMBDA_30)}, reszta ${fmt2(LAMBDA_30)}, czyli ${fmt2(LAMBDA_30)} / ${fmt2(LAMBDA_30)} = ${fmtFixed(1, 2)} raza. Przewaga z dni 1–${fmtInt(DAYS_DEF)} zniknęła.\n\nTaki segment to [[segment wyznaczony po wyniku]] (outcome-defined segment): grupa zdefiniowana przez tę samą miarę, którą potem ma wyjaśniać. Jego „efekt” wychodzi z definicji, a nie z cech graczy.`,
    why: 'Uczciwy test segmentu: zdefiniować go w jednym okresie, a zmierzyć w następnym. To samo zjawisko co [[regresja do średniej]]: wybrani za skrajny wynik wracają do typowego.',
    formulas: () => [{ result: { label: 'iloraz sesji w następnym okresie', value: 1, text: fmt2(1) }, expr: [{ label: 'średnia sesji w segmencie', value: LAMBDA_30, text: fmt2(LAMBDA_30) }, '/', { label: 'średnia sesji w reszcie', value: LAMBDA_30, text: fmt2(LAMBDA_30) }] }],
    apply: (s) => ({ ...s, phase: 7 }),
    animate: {
      duration: 1.8, lead: 'Mierzymy tych samych graczy w następnym okresie.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : periodScene(ease(t), `Dni ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)}: ci sami gracze, ten sam segment.`)),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const a = s.a as Spread, b = s.b as Spread;
      return `Typy z zestawu A są prawdziwe: stabilne (średni indeks ${ari2(a.mean)}), z przerwami między grupami i zdefiniowane bez wyniku. „Mało / średnio / bardzo zaangażowani” z jednej chmury to pocięty garb (średni indeks ${ari2(b.mean)}, ${zakres(b)}): można ich używać jako przedziałów, nie jako typów. Segment „zaangażowani” z przewagą ${razy(TRUTH.ratio)} nie mówi nic, dopóki nie zmierzymy go w okresie po zdefiniowaniu: tam przewaga wynosi ${fmtFixed(1, 2)} raza.`;
    },
    why: 'Segment można nazwać, policzyć i narysować, a mimo to kroi szum. Dlatego każdy segment dostaje trzy pytania z pierwszego kroku, zanim ktokolwiek zbuduje na nim kampanię.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

// widok ostatniego kroku to tabela werdyktów nad sceną słupków
const finalView = (s: State, env: Env): SceneSpec => (s.phase === 8 ? withOverlays(view(s, env), [verdictTable(setWorld(env, 'A'), setWorld(env, 'B'))]) : view(s, env));

const lesson: Lesson<State> = {
  id: '14.3', title: 'Trzy segmenty z zeszłego kwartału — czy przetrwają, gdy policzymy je jeszcze raz?', part: 14, level: 'pogłębienie', requires: ['14.1', '6.8', '7.9'],
  defaultSeed: DEFAULT_SEED_143,
  question: `Zespół analityczny pokazał ${slowo(K)} segmenty graczy: „wojownicy”, „odkrywcy” i „zaglądający”. Drugi dział wyciął ${slowo(K)} segmenty „mało / średnio / bardzo zaangażowani” [[k-średnich]] z jednej cechy. Trzeci zespół chwali segment „zaangażowani” (co najmniej ${fmtInt(SEG_THRESHOLD)} sesji w pierwszych ${fmtInt(DAYS_DEF)} dniach), który ma „${razy(TRUTH.ratio)} więcej sesji niż reszta”. Które z tych segmentów opisują prawdziwe grupy graczy, a które kroją szum?`,
  params, setup: () => ({ phase: 0, first: null, a: null, b: null }), steps, view: finalView, sandbox, traps, tasks, sheet,
};
export default lesson;
