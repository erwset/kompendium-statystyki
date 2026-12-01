/**
 * Lekcja 12.2 — Mapy gęstości: „Dlaczego połowa mapy ciepła to Taras?”.
 * Stan to tylko faza i kilka liczb kontrolnych; dane (32 400 próbek) liczy model raz na ziarno (pamięć podręczna).
 */
import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { ZONE_IDS } from '../../world';
import {
  AFK_HOURS,
  CAP_STEP,
  CELL,
  DEFAULT_SEED_12_2,
  INTERVAL_S,
  MODES,
  N_SESSIONS,
  RATES,
  SAMPLES,
  THRESHOLD_MIN,
  TRUE_SHARES,
  afkSamples,
  argMaxAll,
  combinedMap,
  eventMaps,
  expectedTaras,
  hoursOf,
  planGrid,
  rateMap,
  rateOf,
  stepNo,
  worldOf,
  zoneNo,
  type MapResult,
  type Mode,
} from './model';
import {
  MODE_LABEL,
  ZONE_LOC,
  belowThreshold,
  capLabel,
  eventView,
  heightsOf,
  hoursText,
  interakcji,
  legendLabel,
  mapMax,
  mapScene,
  pct,
  perHour,
  probek,
  rateView,
  sesji,
  timeView,
  zoneTable,
  type MapView,
} from './scene';
import { ZONE_NAMES } from './model';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Udział Tarasu w surowej mapie (liczba kontrolna — różni stany różnych ziaren). */
  tarasRaw: number;
}

// ───────────────────────────── parametry kroków ─────────────────────────────

function opts(env: Env): { mode: Mode; cap: number; prog: number; top: boolean } {
  const m = env.params.laczenie;
  const cap = Number(env.params.limit);
  const prog = Number(env.params.prog);
  return {
    mode: MODES.includes(m as Mode) ? (m as Mode) : 'obecnosc',
    cap: Number.isFinite(cap) ? cap : 0,
    prog: Number.isFinite(prog) ? prog : THRESHOLD_MIN,
    top: env.params.zGory === true,
  };
}

// ───────────────────────────── fakty z danych ─────────────────────────────

const T = zoneNo('taras'), A = zoneNo('arena'), W = zoneNo('warsztat'), G = zoneNo('galeria');

export interface Facts {
  S: number;
  raw: MapResult;
  per: MapResult;
  eq: MapResult;
  pres: MapResult;
  cap: MapResult;
  hot: number;
  hotTotal: number;
  hotTop: number;
  total: number;
  taras: number;
  tarasNormal: number;
  capTaras: number;
  capTotal: number;
  zoneEvents: number[];
  zoneSamples: number[];
  rates: number[];
}

export function facts(env: Env): Facts {
  const w = worldOf(env);
  const raw = combinedMap(env, 'suma', 0);
  const hot = argMaxAll(raw.values)[0];
  let total = 0, taras = 0, tarasNormal = 0, capTaras = 0, capTotal = 0;
  w.zones.forEach((zs, s) => {
    total += zs.length;
    capTotal += Math.min(zs.length, CAP_STEP);
    zs.forEach((z, i) => {
      if (z !== T) return;
      taras++;
      if (s !== w.afk) tarasNormal++;
      if (i < CAP_STEP) capTaras++;
    });
  });
  const ev = eventMaps(env);
  return {
    S: w.points.length, raw, per: combinedMap(env, 'sesja', 0), eq: combinedMap(env, 'rowno', 0), pres: combinedMap(env, 'obecnosc', 0), cap: combinedMap(env, 'suma', CAP_STEP),
    hot, hotTotal: raw.values[hot], hotTop: Math.round(raw.values[hot] * raw.topShare[hot]), total, taras, tarasNormal, capTaras, capTotal,
    zoneEvents: ev.zoneEvents, zoneSamples: ev.zoneSamples, rates: ev.zoneEvents.map((e, k) => rateOf(e, ev.zoneSamples[k])),
  };
}

// ───────────────────────────── widoki map ─────────────────────────────

function tableFor(f: Facts, phase: number, env: Env): OverlaySpec | undefined {
  if (phase < 2 || phase > 5) return undefined;
  const col = (title: string, m: MapResult) => ({ title, zoneValues: m.zoneValues, afk: m.afkShare });
  const cols = [col('suma', f.raw)];
  if (phase === 3) cols.push(col('na sesję', f.per));
  if (phase === 4) cols.push(col('każda sesja tyle samo', f.eq));
  if (phase === 5) {
    const o = opts(env);
    const m = combinedMap(env, o.mode, o.cap);
    cols.push(col(o.mode === 'obecnosc' ? 'odsetek sesji' : `${MODE_LABEL[o.mode]}${o.cap > 0 ? `, limit ${fmtInt(o.cap)}` : ''}`, m));
  }
  return zoneTable(cols, phase === 5 && opts(env).mode === 'obecnosc' ? 'Udział strefy (obecność: odsetek sesji w strefie)' : 'Udział strefy w mapie');
}

const CAPTIONS: Record<number, string> = {
  0: `Plan Stacji od południa: z przodu Galeria, Hol i Taras, w głębi Arena. Nad każdą komórką ${fmtInt(CELL)} × ${fmtInt(CELL)} m stanie słupek.`,
  1: 'Wysokość słupka = liczba próbek w komórce. Pomarańczowa obwódka: jedna sesja ma ponad połowę próbek komórki.',
  2: 'Pomarańczowa część słupka = próbki największej sesji w tej komórce, niebieska = wszystkie pozostałe sesje.',
  3: 'Mapa podzielona przez liczbę sesji: zmieniły się tylko liczby na osi.',
  4: 'Każda sesja waży tyle samo: słupek = średni udział czasu sesji w komórce.',
  6: 'Pomarańczowe słupki = liczba interakcji z obiektami w komórce.',
  7: 'Wysokość = interakcje na godzinę obecności. Szary kikut: za mało czasu w komórce (poniżej progu).',
  8: 'Mapa tempa z progiem obecności.',
};

function viewSpec(s: State, env: Env, heightsOverride?: number[], vmaxOverride?: number): SceneSpec {
  const f = facts(env);
  const o = opts(env);
  const p = s.phase;
  let mv: MapView;
  let caption = CAPTIONS[p] ?? '';
  const extra = [];
  if (p <= 2) mv = timeView(f.raw, 'suma', p === 2);
  else if (p === 3) mv = timeView(f.per, 'sesja');
  else if (p === 4) mv = timeView(f.eq, 'rowno');
  else if (p === 5) {
    mv = timeView(combinedMap(env, o.mode, o.cap), o.mode);
    caption = `Sposób łączenia: ${MODE_LABEL[o.mode]}, ${capLabel(o.cap)}. Obwódka: jedna sesja ma ponad połowę wartości komórki.`;
  } else if (p === 6) mv = eventView(env);
  else {
    mv = rateView(env, o.prog);
    extra.push(legendLabel(`szary kikut: obecność poniżej ${fmtInt(o.prog)} min`));
  }
  if (vmaxOverride !== undefined) mv = { ...mv, vmax: vmaxOverride };
  if (o.top) caption += ' Widok z góry: im pełniejszy kolor, tym większa wartość.';
  const table = tableFor(f, p, env);
  const heights = p === 0 ? heightsOf(mv.values, 0) : heightsOverride;
  return mapScene(mv, { top: o.top, caption, overlays: table ? [table] : undefined, heights, extraLabels: extra });
}

const view = (s: State, env: Env): SceneSpec => viewSpec(s, env);

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });

function shareFormula(f: Facts): LiveFormula {
  const share = f.taras / f.total;
  return {
    result: term('udział Tarasu', share, pct(share), 'taras'),
    expr: [term('próbki na Tarasie', f.taras, fmtInt(f.taras), 'taras'), '/', term('wszystkie próbki', f.total, fmtInt(f.total))],
    note: `Oczekiwanie bez losowania: ${pct(expectedTaras().raw)}.`,
  };
}

function rateFormula(f: Facts, k: number): LiveFormula {
  const sec = f.zoneSamples[k] * INTERVAL_S;
  const r = rateOf(f.zoneEvents[k], f.zoneSamples[k]);
  return {
    result: term(`tempo ${ZONE_LOC[k]} [na godz.]`, r, fmtFixed(r, 1), 'tempo'),
    expr: [term(`interakcje ${ZONE_LOC[k]}`, f.zoneEvents[k], fmtInt(f.zoneEvents[k]), 'tempo'), '/', term('czas obecności [s]', sec, fmtInt(sec)), '×', term('sekund w godzinie', 3600, fmtInt(3600))],
    note: `${ZONE_NAMES[k]}: czas obecności = ${probek(f.zoneSamples[k])} × ${fmtInt(INTERVAL_S)} s = ${fmtInt(sec)} s, czyli ${hoursText(hoursOf(f.zoneSamples[k]))}.`,
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_PER_SESSION = '12.2-p-na-sesje';
export const PREDICT_EAGER = '12.2-p-chetnie';

const predictPerSession: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PER_SESSION,
  title: 'mapa „na sesję”',
  prompt: `Dzielimy wartość każdej komórki przez liczbę sesji (${fmtInt(N_SESSIONS + 1)}). **Co stanie się z udziałem Tarasu w mapie?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'piec', text: `spadnie do ok. ${fmtPct(TRUE_SHARES.taras)}, czyli tyle, ile Taras ma w zwykłej sesji` },
      { id: 'polowa', text: 'spadnie mniej więcej o połowę' },
      { id: 'bez', text: 'nie zmieni się' },
    ],
  },
  hints: ['Udział to część całej mapy: wartość Tarasu podzielona przez sumę wszystkich komórek.', 'Dzielimy przez tę samą liczbę i licznik, i mianownik udziału.', `udział = (próbki Tarasu / ${fmtInt(N_SESSIONS + 1)}) / (wszystkie próbki / ${fmtInt(N_SESSIONS + 1)}) = próbki Tarasu / wszystkie próbki — bez zmian.`],
  explanation: 'Stały dzielnik zmienia skalę mapy, nie jej kształt: każdy słupek maleje tyle samo razy.',
  reveal: (answer, _state, env) => {
    const f = facts(env);
    const share = f.per.zoneValues[T];
    const ok = answer === 'bez';
    return {
      truthText: `${pct(share)} — tyle samo co w kroku ${stepNo('surowa')}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? 'Dobrze. Dzielenie wszystkich komórek przez tę samą liczbę zmienia tylko liczby na osi.'
        : 'Dzielenie przez liczbę sesji dzieli przez tę samą liczbę każdą komórkę, także Taras i całą mapę. Udział się nie zmienia; zmienia go dopiero inne ważenie sesji.',
    };
  },
  samples: { correct: 'bez', wrong: 'piec' },
};

const EAGER_OPTIONS = [
  { id: 'arena', text: 'w Arenie', zone: A },
  { id: 'warsztat', text: 'w Warsztacie', zone: W },
  { id: 'galeria', text: 'w Galerii', zone: G },
];

export function bestRateZones(f: Facts): number[] {
  return argMaxAll(f.rates.map((r) => (Number.isFinite(r) ? r : -1)));
}

const predictEager: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_EAGER,
  title: 'gdzie najchętniej',
  prompt: '**Gdzie gracz, który już jest w danej strefie, najchętniej wchodzi w interakcję z obiektami?** Chodzi o interakcje na godzinę spędzoną w strefie, nie o ich liczbę.',
  input: { type: 'choice', options: EAGER_OPTIONS.map(({ id, text }) => ({ id, text })) },
  hints: [
    'Liczba interakcji rośnie z liczbą graczy i z czasem, jaki tam spędzają.',
    'Porównaj interakcje z czasem obecności w strefie: Arena ma najwięcej czasu zwykłych graczy.',
    'tempo = interakcje w strefie / czas obecności w strefie — policzymy je w następnym kroku.',
  ],
  explanation: 'Chętność to tempo: interakcje na godzinę obecności. Liczba interakcji rośnie z czasem graczy w strefie, a najwięcej czasu zwykłe sesje spędzają w Arenie.',
  revealAt: 'tempo',
  reveal: (answer, _state, env) => eagerReveal(String(answer), facts(env)),
  samples: { correct: 'warsztat', wrong: 'arena' },
};

/** Strefa z najwyższym tempem w modelu (prawda bez losowania). */
const MODEL_BEST = EAGER_OPTIONS.reduce((a, b) => (RATES[ZONE_IDS[b.zone]] > RATES[ZONE_IDS[a.zone]] ? b : a)).zone;

export function eagerReveal(answer: string, f: Facts): { truthText: string; verdict: 'trafione' | 'blisko' | 'daleko'; comment: string } {
  const best = bestRateZones(f);
  const pick = EAGER_OPTIONS.find((o) => o.id === answer);
  const hit = pick !== undefined && best.includes(pick.zone);
  const truthText = `najwyższe tempo: ${fmtList(best.map((k) => `${ZONE_LOC[k]} (${perHour(f.rates[k])})`), 'i')}`;
  if (hit) return { truthText, verdict: 'trafione', comment: 'Dobrze: liczyło się tempo, a nie liczba interakcji.' };
  if (pick !== undefined && pick.zone === MODEL_BEST) {
    // typ zgodny z modelem; w tym losowaniu szum przetasował kolejność
    const other = best[0];
    return {
      truthText,
      verdict: 'trafione',
      comment: `W modelu ${ZONE_NAMES[MODEL_BEST]} ma najwyższe tempo (${fmtInt(RATES[ZONE_IDS[MODEL_BEST]])} na godzinę), ale w tym losowaniu wyższe tempo wyszło ${ZONE_LOC[other]}: ${fmtFixed(f.rates[other], 1)} wobec ${fmtFixed(f.rates[MODEL_BEST], 1)}. Przy kilkudziesięciu interakcjach takie przetasowanie to zwykły szum.`,
    };
  }
  if (answer === 'arena') {
    const top = argMaxAll(f.zoneEvents);
    const mostEvents = top.length === 1 && top[0] === A;
    return {
      truthText,
      verdict: 'daleko',
      comment: mostEvents
        ? `Arena ma najwięcej interakcji, bo ma najwięcej czasu graczy. Na godzinę obecności wypada tam tylko ${fmtFixed(f.rates[A], 1)} interakcji.`
        : `Arena ma najwięcej czasu graczy, ale na godzinę obecności wypada tam tylko ${fmtFixed(f.rates[A], 1)} interakcji.`,
    };
  }
  return { truthText, verdict: 'daleko', comment: 'W tym losowaniu ta strefa ma niższe tempo. Porównaj tempa w kroku z mapą tempa.' };
}

// ───────────────────────────── kroki ─────────────────────────────

const setup = (env: Env): State => {
  const f = facts(env);
  return { phase: 0, tarasRaw: f.taras / f.total };
};
const to = (phase: number) => (s: State): State => ({ ...s, phase });

function eventOrder(f: Facts): number[] {
  return f.zoneEvents.map((e, k) => [e, k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, k]) => k);
}

const steps: Array<Step<State>> = [
  {
    id: 'surowa',
    title: 'Surowa mapa',
    controls: ['zGory'],
    what: (_s, env) => {
      const f = facts(env);
      const { zone } = planGrid();
      return `Liczymy próbki wszystkich ${sesji(f.S)} w komórkach ${fmtInt(CELL)} × ${fmtInt(CELL)} m. To [[mapa gęstości]] (density map, heatmap). Najwyższy słupek stoi ${ZONE_LOC[zone[f.hot]]}: ${probek(f.hotTotal)}.\n\nudział Tarasu = próbki na Tarasie / wszystkie próbki = ${fmtInt(f.taras)} / ${fmtInt(f.total)} = ${pct(f.taras / f.total)}`;
    },
    why: 'Tak wygląda domyślna mapa ciepła z narzędzi analitycznych: suma próbek. Zanim z niej coś wyczytamy, sprawdzimy, kto ją tworzy.',
    formulas: (_s, env) => [shareFormula(facts(env))],
    apply: to(1),
    animate: {
      duration: 1.6,
      lead: 'Nad każdą komórką rośnie słupek z liczbą próbek.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const f = facts(env);
        return viewSpec(next, env, heightsOf(f.raw.values, mapMax(f.raw.values)).map((h) => h * ease(t)));
      },
    },
  },
  {
    id: 'dominacja',
    title: 'Kto tworzy gorącą komórkę',
    controls: ['zGory'],
    what: (_s, env) => {
      const f = facts(env);
      return `Rozkładamy każdy słupek na wkłady sesji. W najwyższym słupku pomarańczowa część to jedna sesja: ${probek(f.hotTop)} z ${fmtInt(f.hotTotal)}.\n\ndominacja = próbki największej sesji w komórce / wszystkie próbki komórki = ${fmtInt(f.hotTop)} / ${fmtInt(f.hotTotal)} = ${pct(f.hotTop / f.hotTotal)}\n\nTo [[dominacja sesji]] (session dominance). Ta sesja to gracz, który odszedł od klawiatury (AFK) na ${fmtInt(AFK_HOURS)} h: ${probek(afkSamples(AFK_HOURS))}, a zwykła sesja ma ich ${fmtInt(SAMPLES)}.`;
    },
    why: `Jedna długa sesja waży w sumie tyle co ${fmtInt(afkSamples(AFK_HOURS) / SAMPLES)} zwykłych. Gorąca komórka może być jednym graczem, a nie popularnym miejscem — dlatego przy każdej mapie patrzymy na dominację.`,
    formulas: (_s, env) => {
      const f = facts(env);
      const a = afkSamples(AFK_HOURS);
      return [
        { result: term('dominacja w najwyższej komórce', f.hotTop / f.hotTotal, pct(f.hotTop / f.hotTotal), 'wklad'), expr: [term('próbki największej sesji', f.hotTop, fmtInt(f.hotTop), 'wklad'), '/', term('wszystkie próbki komórki', f.hotTotal, fmtInt(f.hotTotal))] },
        { result: term('ile zwykłych sesji waży AFK', a / SAMPLES, fmtInt(a / SAMPLES), 'afk'), expr: [term('próbki sesji AFK', a, fmtInt(a), 'afk'), '/', term('próbki zwykłej sesji', SAMPLES, fmtInt(SAMPLES))] },
      ];
    },
    apply: to(2),
  },
  {
    id: 'na-sesje',
    title: 'Podzielić przez liczbę sesji?',
    controls: ['zGory'],
    predict: predictPerSession,
    what: (_s, env) => {
      const f = facts(env);
      return `Dzielimy wartość każdej komórki przez liczbę sesji (${fmtInt(f.S)}). Słupki mają te same proporcje, zmieniły się tylko liczby na osi. Udział Tarasu w tej mapie: ${pct(f.per.zoneValues[T])}, tak samo jak w sumie.`;
    },
    why: 'Najczęstsza „normalizacja” mapy niczego nie naprawia: licznik i mianownik udziału dzielimy przez tę samą liczbę. Kształt zmieni dopiero inne ważenie sesji.',
    formulas: (_s, env) => {
      const f = facts(env);
      return [
        { result: term('próbki Tarasu na sesję', f.taras / f.S, fmtFixed(f.taras / f.S, 2), 'taras'), expr: [term('próbki na Tarasie', f.taras, fmtInt(f.taras), 'taras'), '/', term('liczba sesji', f.S, fmtInt(f.S))] },
        { result: term('wszystkie próbki na sesję', f.total / f.S, fmtFixed(f.total / f.S, 2)), expr: [term('wszystkie próbki', f.total, fmtInt(f.total)), '/', term('liczba sesji', f.S, fmtInt(f.S))], note: `Udział Tarasu = ${fmtFixed(f.taras / f.S, 2)} na ${fmtFixed(f.total / f.S, 2)}, czyli dalej ${pct(f.per.zoneValues[T])}.` },
      ];
    },
    apply: to(3),
  },
  {
    id: 'rowno',
    title: 'Każda sesja tyle samo',
    controls: ['zGory'],
    what: (_s, env) => {
      const f = facts(env);
      const hotEq = f.eq.values[f.hot];
      let higher = 0;
      f.eq.values.forEach((v) => (v > hotEq + 1e-15 ? higher++ : 0));
      return `Każdą sesję zamieniamy na udziały: jej próbki w komórce / wszystkie jej próbki. Potem bierzemy średnią udziałów wszystkich ${sesji(f.S)}. To mapa udziałów z lekcji 8.H6, policzona dla każdej sesji osobno. Udział Tarasu spada do ${pct(f.eq.zoneValues[T])}.\n\nKomórka AFK nie znika: ma ${pct(hotEq)} mapy, bo sesja AFK waży teraz tyle co każda inna (1 z ${fmtInt(f.S)}), ale cały swój czas spędziła w jednym miejscu. ${higher === 0 ? 'Dalej jest to najwyższy słupek.' : `Wyższych słupków jest ${fmtInt(higher)}.`}`;
    },
    why: `Ta mapa odpowiada na pytanie „jak typowa sesja dzieli swój czas”, a nie „gdzie upłynęło najwięcej godzin”. Jedna długa sesja nie może już przeważyć ${fmtInt(N_SESSIONS)} zwykłych.`,
    formulas: (_s, env) => {
      const f = facts(env);
      return [
        {
          result: term('udział Tarasu (każda sesja tyle samo)', f.eq.zoneValues[T], pct(f.eq.zoneValues[T]), 'taras'),
          expr: ['(', term('próbki Tarasu w zwykłych sesjach', f.tarasNormal, fmtInt(f.tarasNormal), 'taras'), '/', term('próbki zwykłej sesji', SAMPLES, fmtInt(SAMPLES)), '+', term('udział Tarasu w sesji AFK', 1, '1', 'afk'), ')', '/', term('liczba sesji', f.S, fmtInt(f.S))],
          note: `Każda zwykła sesja ma ${fmtInt(SAMPLES)} próbek, więc suma ich udziałów Tarasu = ich próbki na Tarasie / ${fmtInt(SAMPLES)}; sesja AFK ma na Tarasie cały czas (udział 1). Oczekiwanie bez losowania: ${pct(expectedTaras().equal)}.`,
        },
      ];
    },
    apply: to(4),
    animate: {
      duration: 1.8,
      lead: 'Każda sesja dostaje tę samą wagę — patrz na słupek Tarasu.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const f = facts(env);
        const a = heightsOf(f.per.values, mapMax(f.per.values));
        const b = heightsOf(f.eq.values, mapMax(f.eq.values));
        const u = ease(t);
        return viewSpec(t < 0.5 ? prev : next, env, a.map((h, c) => h + (b[c] - h) * u));
      },
    },
  },
  {
    id: 'pytania',
    title: 'Dwa inne pytania, dwie inne mapy',
    controls: ['laczenie', 'limit', 'zGory'],
    what: (_s, env) => {
      const f = facts(env);
      const hotPres = f.pres.contributors[f.hot];
      let maxPres = 0;
      f.pres.contributors.forEach((v) => (v > maxPres ? (maxPres = v) : 0));
      return `(a) [[mapa obecności]] (presence map): w każdej komórce odsetek sesji, które choć raz do niej zajrzały. Do komórki AFK zajrzało ${fmtInt(hotPres)} z ${fmtInt(f.S)} sesji (${pct(hotPres / f.S)}); do najczęściej odwiedzanej komórki — ${fmtInt(maxPres)}.\n\n(b) [[limit na sesję]] (per-session cap): z każdej sesji bierzemy najwyżej ${fmtInt(CAP_STEP)} próbek. Taras ma wtedy ${pct(f.capTaras / f.capTotal)} mapy, a sesja AFK — ${pct(f.cap.afkShare)}.\n\nKtóra mapa do którego pytania: obciążenie serwera Tarasu → suma; gdzie typowy gracz spędza czas → każda sesja tyle samo (albo limit); dokąd gracze w ogóle docierają → obecność. Przełączaj sposób łączenia i limit pod sceną.`;
    },
    why: 'Normalizacja mapy to wybór pytania, nie kosmetyka. Ta sama tabela próbek daje trzy różne, poprawne mapy — każdą do innej decyzji.',
    formulas: (_s, env) => {
      const f = facts(env);
      const hotPres = f.pres.contributors[f.hot];
      return [
        { result: term('obecność w komórce AFK', hotPres / f.S, pct(hotPres / f.S), 'afk'), expr: [term('sesje, które zajrzały', hotPres, fmtInt(hotPres)), '/', term('wszystkie sesje', f.S, fmtInt(f.S))] },
        { result: term(`udział Tarasu (limit ${fmtInt(CAP_STEP)})`, f.capTaras / f.capTotal, pct(f.capTaras / f.capTotal), 'taras'), expr: [term('próbki Tarasu po limicie', f.capTaras, fmtInt(f.capTaras), 'taras'), '/', term('wszystkie próbki po limicie', f.capTotal, fmtInt(f.capTotal))] },
      ];
    },
    apply: to(5),
  },
  {
    id: 'zdarzenia',
    title: 'Mapa zdarzeń',
    controls: ['zGory'],
    predict: predictEager,
    what: (_s, env) => {
      const f = facts(env);
      const top3 = eventOrder(f).slice(0, 3);
      const normal = eventMaps(env, { withAfk: false }).zoneSamples;
      const timeShare = normal[A] / normal.reduce((a, b) => a + b, 0);
      return `Ta sama tabela, inna kolumna: interakcje z obiektami w każdej komórce. Najwięcej: ${fmtList(top3.map((k) => `${ZONE_NAMES[k]} ${fmtInt(f.zoneEvents[k])}`))}. Na Arenę przypada ${pct(timeShare)} czasu zwykłych sesji.`;
    },
    why: 'Zdarzeń jest dużo tam, gdzie jest dużo ludzi i czasu. Mapa zdarzeń to w dużej części mapa ruchu — żeby zobaczyć chętność, trzeba podzielić przez czas.',
    apply: to(6),
  },
  {
    id: 'tempo',
    title: 'Mapa tempa',
    controls: ['prog', 'zGory'],
    what: (_s, env) => {
      const f = facts(env);
      const o = opts(env);
      const ev = eventMaps(env);
      const rm0 = rateMap(ev, 0);
      const top = argMaxAll(rm0.rate)[0];
      const below = belowThreshold(env, o.prog);
      const zones = [W, G, A].map((k) => `${ZONE_NAMES[k]}: ${interakcji(f.zoneEvents[k])} w ${fmtInt(f.zoneSamples[k] * INTERVAL_S)} s obecności, czyli ${perHour(f.rates[k])}`);
      const topText = top === undefined ? '' : `${ZONE_LOC[planGrid().zone[top]]}: ${interakcji(ev.events[top])} w ${fmtInt(ev.samples[top] * INTERVAL_S)} s obecności, czyli ${perHour(rm0.rate[top])}`;
      const survives = top !== undefined && Number.isFinite(rateMap(ev, o.prog).rate[top]);
      const noThr = top === undefined
        ? ''
        : survives
          ? ` Najwyższa komórka (${topText}) ma obecność powyżej progu, więc próg jej nie usuwa. Tempo z kilku minut nadal ma szeroki przedział.`
          : ` Bez progu najwyższa byłaby komórka ${topText}.`;
      return `Dzielimy interakcje w strefie przez [[czas obserwacji|czas obecności]] (exposure) w tej strefie: czas obecności = liczba próbek × ${fmtInt(INTERVAL_S)} s. ${zones.join('; ')}. To [[mapa tempa]] (rate map).\n\nNa siatce komórek komórki z obecnością poniżej ${fmtInt(o.prog)} min dostają szary kikut (teraz ${fmtInt(below)}). To [[próg obecności]] (minimum exposure).${noThr}`;
    },
    why: 'Tempo odpowiada na pytanie „jak chętnie”, bo odejmuje wpływ tłoku. Próg chroni przed szumem: kilka sekund obecności i jedna przypadkowa interakcja dają setki „na godzinę”.',
    formulas: (_s, env) => [W, G, A].map((k) => rateFormula(facts(env), k)),
    apply: to(7),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    controls: ['prog', 'zGory'],
    what: (_s, env) => {
      const f = facts(env);
      const normalTaras = f.tarasNormal / (SAMPLES * N_SESSIONS);
      // udziały czasu liczone jak udział Tarasu: ze zwykłych sesji (ta sama liczba co w kroku „zdarzenia”)
      const normal = eventMaps(env, { withAfk: false }).zoneSamples;
      const normalTotal = normal.reduce((a, b) => a + b, 0);
      const normalShare = normal.map((v) => v / normalTotal);
      const timeTop = argMaxAll(normalShare);
      const best = bestRateZones(f);
      const bestText = fmtList(best.map((k) => `${ZONE_LOC[k]} (${perHour(f.rates[k])})`));
      const arenaPart = best.includes(A) ? '' : ` wobec ${perHour(f.rates[A])} w Arenie`;
      return `Taras świeci przez jednego gracza AFK: zwykła sesja spędza tam średnio ${pct(normalTaras)} czasu (mapa „każda sesja tyle samo”: ${pct(f.eq.zoneValues[T])}, w tym wkład AFK). Najwięcej czasu zwykła sesja spędza ${fmtList(timeTop.map((k) => `${ZONE_LOC[k]} (${pct(normalShare[k])})`))}, a najchętniej wchodzi w interakcję ${bestText}${arenaPart}. Eksponaty — nie na Taras.`;
    },
    why: 'Dwie decyzje z dwóch dobrze znormalizowanych map: gdzie są gracze (każda sesja tyle samo) i gdzie chętnie działają (tempo z progiem obecności).',
    formulas: (_s, env) => {
      const f = facts(env);
      const n = SAMPLES * N_SESSIONS;
      return [
        {
          result: term('udział Tarasu w zwykłej sesji', f.tarasNormal / n, pct(f.tarasNormal / n), 'taras'),
          expr: [term('próbki Tarasu w zwykłych sesjach', f.tarasNormal, fmtInt(f.tarasNormal), 'taras'), '/', term('wszystkie próbki zwykłych sesji', n, fmtInt(n))],
          note: 'Wszystkie zwykłe sesje mają tyle samo próbek, więc to też średni udział Tarasu w zwykłej sesji.',
        },
      ];
    },
    apply: to(8),
  },
];

const lesson: Lesson<State> = {
  id: '12.2',
  title: 'Dlaczego połowa mapy ciepła to Taras?',
  part: 12,
  level: 'rdzeń',
  requires: ['1.15'],
  defaultSeed: DEFAULT_SEED_12_2,
  question: (s, env) => {
    const f = facts(env);
    const order = eventOrder(f);
    const first = order[0];
    const w = f.zoneEvents[W];
    const second = first === W ? `, przed Areną (${fmtInt(f.zoneEvents[A])})` : `, a ${ZONE_LOC[W]}, gdzie stoją stoły z zadaniami, ${w < f.zoneEvents[first] ? 'tylko ' : ''}${fmtInt(w)}`;
    return `Tygodniowa mapa ciepła Stacji (${sesji(f.S)}, pozycja co ${fmtInt(INTERVAL_S)} s) świeci na Tarasie: **${pct(s.tarasRaw)}** wszystkich próbek leży na Tarasie, tam też stoi najgorętsza komórka. Projektant pyta, czy przenieść eksponaty na Taras. Druga mapa z tej samej tabeli — interakcji z obiektami — świeci najmocniej ${ZONE_LOC[first]} (${interakcji(f.zoneEvents[first])})${second}.\n\n**Gdzie gracze naprawdę spędzają czas i gdzie naprawdę chętnie wchodzą w interakcję?**`;
  },
  params: [
    {
      id: 'laczenie',
      label: 'Sposób łączenia map sesji',
      kind: 'choice',
      default: 'obecnosc',
      options: MODES.map((m) => ({ value: m, label: MODE_LABEL[m] })),
    },
    {
      id: 'limit',
      label: 'Limit na sesję',
      kind: 'choice',
      default: '0',
      options: [0, 1200, 600, 300].map((c) => ({ value: String(c), label: c > 0 ? `${fmtInt(c)} próbek` : 'bez limitu' })),
    },
    { id: 'prog', label: 'Próg obecności', help: 'Komórki z krótszą obecnością nie dostają tempa (szary kikut).', kind: 'slider', default: THRESHOLD_MIN, min: 0, max: 20, step: 1, format: (v) => `${fmtInt(v)} min` },
    { id: 'zGory', label: 'Widok z góry', help: 'Mapa kolorów zamiast słupków.', kind: 'toggle', default: false },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
