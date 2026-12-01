/**
 * Lekcja 5.16 — Zapisywać co pół sekundy czy wtedy, gdy coś się zmieni? Zapis okresowy, zapis przy zmianie (próg ruchu),
 * bicie serca, drżenie zegara i dobór schematu do rodzaju danych.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ANCHOR, ANCHOR_SESSIONS, BEAT_S, BUDGET, DEFAULT_SEED_X, DURATION, EVENT_COUNT, EX_ONLY_WALK_S, EX_STAND_S, EX_WALK_S, FPS_JUMP, FPS_SECONDS,
  JITTER_S, MOVE_M, SPIKE_MS, STEP_S, WALK, WINDOW_S,
  cfgOf, eventTimes, fpsChangeRows, frameSeries, gainZone, gapError, heartbeatFlags, jitterRelative, jitterVerdict, longestSilence, lossZone,
  pathRatio, plannedSpeedError, rowsFor, secShown, secondFpsStep, speedError, statsOf, stepNo, weightedShare,
  type Scheme, type Stats,
} from './model';
import { cardsScene, sessionScene, sharesTable, shownPct, speedScene, zoneName, type CardTexts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number; // 0 = pytanie, k = po kroku k
  scheme: Scheme; // schemat pokazany w kroku 1
  rows: number; // wyniki losowania sesji: liczba wierszy przy zapisie przy ruchu
}

// ───────────────────────────── liczby i napisy ─────────────────────────────

const pp = (x: number): string => `${fmtFixed(x, 1)} punktu procentowego`;
const pct1 = (x: number): string => `${fmtFixed(x * 100, 1)}%`;
const wierszy = (n: number): string => fmtCount(n, 'wiersz', 'wiersze', 'wierszy');
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });

export const SCHEMAT = 'schemat';
export const SCHEME_LABEL: Record<Scheme, string> = {
  okresowo: `co ${fmtNum(STEP_S)} s`,
  ruch: `przy ruchu ≥ ${fmtNum(MOVE_M)} m`,
  puls: `przy ruchu ≥ ${fmtNum(MOVE_M)} m + puls co ${fmtNum(BEAT_S)} s`,
};
const params: ParamDef[] = [
  { id: SCHEMAT, label: 'Schemat zapisu', kind: 'choice', default: 'ruch', help: 'Który schemat pokazać na scenie.', options: [{ value: 'ruch', label: SCHEME_LABEL.ruch }, { value: 'okresowo', label: SCHEME_LABEL.okresowo }] },
];
const schemeOf = (env: Env): Scheme => (env.params[SCHEMAT] === 'okresowo' ? 'okresowo' : 'ruch');

const rowsOf = (env: Env, scheme: Scheme) => rowsFor(env.seed, cfgOf(scheme));
const statsFor = (env: Env, scheme: Scheme): Stats => statsOf(env.seed, rowsOf(env, scheme));

// ───────────────────────────── obraz ─────────────────────────────

const setup = (env: Env): State => ({ phase: 0, scheme: 'ruch', rows: rowsOf(env, 'ruch').times.length });

function sessionView(st: State, env: Env, upTo?: number): SceneSpec {
  const seed = env.seed;
  if (st.phase === 0) return sessionScene({ seed, caption: `Jedna sesja trwa ${fmtInt(DURATION / 60)} minut. Przerywana linia: prawdziwa droga gracza. Szare tło na osi czasu: postoje.` });
  const scheme: Scheme = st.phase === 1 ? st.scheme : st.phase === 2 ? 'ruch' : 'puls';
  const track = rowsOf(env, scheme), stats = statsOf(seed, track);
  if (upTo !== undefined) return sessionScene({ seed, track, upTo, caption: 'Zapis rusza wzdłuż sesji: każdy wiersz to kreska na osi czasu i kropka na mapie.' });
  const base = { seed, track, rows: stats.rows, maxGap: stats.maxGap };
  if (st.phase === 1) {
    return sessionScene({ ...base, caption: scheme === 'okresowo'
      ? `Zapis co ${fmtNum(STEP_S)} s: kreski leżą równo, także na postojach. Lupa pokazuje ${fmtInt(WINDOW_S)} sekund z bliska.`
      : 'Przy zapisie przy ruchu kreski znikają na postojach (szare tło), a w marszu leżą gęsto. Lupa pokazuje kilkadziesiąt sekund z bliska.' });
  }
  if (st.phase === 2) return sessionScene({ ...base, table: sharesTable(stats), caption: 'Tabela: udziały czasu w strefach — prawda, z liczby wierszy i ważone czasem.' });
  return sessionScene({
    ...base, flags: heartbeatFlags(track, MOVE_M), silence: longestSilence(rowsOf(env, 'ruch')), legendBeat: true, table: sharesTable(stats),
    caption: `Fioletowe wiersze to bicie serca: wiersz co ${fmtNum(BEAT_S)} s także na postoju. Fioletowe tło: najdłuższa cisza przy zapisie bez pulsu.`,
  });
}

const textsRodzaj = (): CardTexts => ({
  pos: ['pozycja gracza', 'stan ciągły', 'zmienia się z ruchem'],
  fps: ['FPS', 'szybki sygnał', 'liczą się przycięcia'],
  evt: ['interakcje', 'zdarzenia punktowe', 'nie ma stanu między nimi'],
});
const textsSchemat = (rows: number): CardTexts => ({
  pos: ['pozycja gracza', 'przy ruchu + puls', fmtCount(rows, 'wiersz', 'wiersze', 'wierszy')],
  fps: ['FPS', 'co 1 s: średnia i maks.', `${fmtCount(FPS_SECONDS, 'wiersz', 'wiersze', 'wierszy')} w ${fmtInt(FPS_SECONDS)} s`],
  evt: ['interakcje', 'każde zdarzenie osobno', `${fmtCount(EVENT_COUNT, 'wiersz', 'wiersze', 'wierszy')} w sesji`],
});

function view(st: State, env: Env): SceneSpec {
  const seed = env.seed;
  switch (st.phase) {
    case 4: {
      const track = rowsFor(seed, cfgOf('okresowo'));
      return speedScene(seed, track, STEP_S, `Wycinek ${fmtInt(WINDOW_S)} sekund z najmniejszą liczbą postojów: prędkość każdego odcinka między dwoma wierszami zapisu co ${fmtNum(STEP_S)} s.`);
    }
    case 5: return cardsScene(seed, 'rodzaj', rowsOf(env, 'puls'), textsRodzaj());
    case 6: { const t = rowsOf(env, 'puls'); return cardsScene(seed, 'schemat', t, textsSchemat(t.times.length)); }
    default: return sessionView(st, env);
  }
}

// ───────────────────────────── wzory ─────────────────────────────

function budgetFormula(rows: number, label: string): LiveFormula {
  const v = rows / BUDGET;
  return { result: term(label, v, fmtPct(v), 'wiersze'), expr: [term('wiersze zapisu', rows, fmtInt(rows), 'wiersze'), '/', term('budżet wierszy', BUDGET, fmtInt(BUDGET))] };
}

function zoneFormulas(env: Env): LiveFormula[] {
  const st = statsFor(env, 'ruch'), z = lossZone(st), name = zoneName(z);
  const sh = weightedShare(st, z);
  return [
    { result: term(`udział z liczby wierszy: strefa ${name}`, st.counts[z] / st.rows, pct1(st.counts[z] / st.rows), 'wiersze'),
      expr: [term(`wiersze w strefie ${name}`, st.counts[z], fmtInt(st.counts[z]), 'wiersze'), '/', term('wszystkie wiersze', st.rows, fmtInt(st.rows))] },
    { result: term(`udział czasu ważony czasem: strefa ${name}`, sh, pct1(sh)),
      expr: [term(`suma odstępów w strefie ${name} (s)`, secShown(st.seconds[z]), fmtFixed(secShown(st.seconds[z]), 1)), '/', term('czas sesji (s)', st.observed, fmtInt(st.observed))],
      note: 'Każdy wiersz trwa do następnego wiersza; ostatni trwa do końca sesji.' },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_SHARES = 'p-udzialy', PREDICT_JITTER = 'p-drzenie';
const SHARE_OPT = { dobre: 'dobre', zanizone: 'zanizone', zawyzone: 'zawyzone' };

const lossGain = (st: Stats) => {
  const l = lossZone(st), g = gainZone(st);
  // różnice z udziałów pokazanych (jedno miejsce), żeby rachunek z ekranu się zgadzał
  const d = (z: typeof l): number => Math.round((shownPct(st.byRows[z]) - shownPct(st.truth[z])) * 10) / 10;
  return { l, g, dl: d(l), dg: d(g) };
};

const predictShares: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHARES, title: 'udziały czasu z liczby wierszy',
  prompt: 'Przy zapisie przy ruchu liczymy teraz udział czasu w każdej strefie **z liczby wierszy**: wiersze w strefie podzielone przez wszystkie wiersze. Jak wyjdą te udziały w porównaniu z prawdziwymi?',
  input: { type: 'choice', options: [
    { id: SHARE_OPT.dobre, text: 'Dobre: wierszy jest prawie tyle samo co przy zapisie okresowym' },
    { id: SHARE_OPT.zanizone, text: 'Zaniżone dla stref, w których gracze dużo stoją' },
    { id: SHARE_OPT.zawyzone, text: 'Zawyżone dla stref, w których gracze dużo stoją' },
  ] },
  hints: [
    'Zastanów się, kiedy zapis przy zmianie tworzy wiersz: czy gracz, który stoi, go dostaje?',
    `Weź strefę A, w której gracz idzie przez ${fmtInt(EX_WALK_S)} s i stoi przez ${fmtInt(EX_STAND_S)} s, oraz strefę B, w której idzie przez ${fmtInt(EX_ONLY_WALK_S)} s bez zatrzymania. Wiersze powstają tylko w marszu.`,
    `Czas w strefie A to ${fmtInt(EX_WALK_S)} + ${fmtInt(EX_STAND_S)} = ${fmtInt(EX_WALK_S + EX_STAND_S)} s, w strefie B ${fmtInt(EX_ONLY_WALK_S)} s, więc prawdziwe udziały czasu są równe. Udział z liczby wierszy: A ${fmtInt(EX_WALK_S)} / ${fmtInt(EX_WALK_S + EX_ONLY_WALK_S)} = ${fmtPct(EX_WALK_S / (EX_WALK_S + EX_ONLY_WALK_S))}, B ${fmtInt(EX_ONLY_WALK_S)} / ${fmtInt(EX_WALK_S + EX_ONLY_WALK_S)} = ${fmtPct(EX_ONLY_WALK_S / (EX_WALK_S + EX_ONLY_WALK_S))}.`,
  ],
  explanation: 'Zapis przy zmianie nie ma wierszy na postojach, więc liczba wierszy w strefie mierzy czas marszu, nie czas. Strefy, w których gracz dużo stoi, dostają mniejszy udział, niż wynosi ich czas, a strefy, które gracz tylko mija, większy.',
  reveal: (answer, _state, env) => {
    const st = statsFor(env, 'ruch'), { l, g, dl, dg } = lossGain(st);
    const verdict = answer === SHARE_OPT.zanizone ? 'trafione' : 'daleko';
    const data = `W tej sesji najwięcej traci strefa ${zoneName(l)}: ${pct1(st.byRows[l])} z liczby wierszy wobec ${pct1(st.truth[l])} prawdziwego czasu (${fmtFixed(dl, 1)} punktu procentowego), a najwięcej zyskuje strefa ${zoneName(g)}: ${pct1(st.byRows[g])} wobec ${pct1(st.truth[g])} (+${fmtFixed(dg, 1)}).`;
    const comment = answer === SHARE_OPT.dobre
      ? `Wierszy jest prawie tyle samo, ale rozkładają się inaczej: wiersz powstaje tylko w marszu, więc liczba wierszy mierzy czas marszu. ${data}`
      : answer === SHARE_OPT.zawyzone
        ? `Odwrotnie: strefy, w których gracz stoi, nie dostają wierszy za postój, więc ich udział jest za mały. ${data}`
        : `Tak: postoje nie mają wierszy. ${data}`;
    return { truthText: `Zaniżone dla stref z postojami (błąd udziałów: z liczby wierszy ${pp(st.errRows)}, ważone czasem ${pp(st.errTime)})`, verdict, comment };
  },
  samples: { correct: SHARE_OPT.zanizone, wrong: SHARE_OPT.dobre },
};

const predictJitter: PredictTask = {
  kind: 'predykcja', id: PREDICT_JITTER, title: 'błąd prędkości z czasu planowanego',
  prompt: `Klient zapisuje pozycję co ${fmtNum(STEP_S)} s, ale zegar nie jest idealny: każdy zapis wypada o losowe ${fmtNum(JITTER_S)} s (typowo) wcześniej albo później, czyli występuje [[drżenie zegara]] (clock jitter). W tabeli zapisany jest tylko czas planowany (0; ${fmtNum(STEP_S)}; ${fmtNum(2 * STEP_S)} s i tak dalej). **O ile procent typowo pomyli się prędkość jednego odcinka, liczona z czasu planowanego?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 40, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Prędkość odcinka to odległość podzielona przez czas odcinka. Błędny czas oznacza błędną prędkość.',
    'Czas odcinka to różnica dwóch chwil, a obie chwile drżą niezależnie od siebie. Rozrzut różnicy dwóch niezależnych liczb jest większy niż rozrzut jednej.',
    `Rozrzut różnicy = √2 × ${fmtNum(JITTER_S)}, a √2 to ${fmtFixed(Math.SQRT2, 3)}, więc ${fmtFixed(Math.SQRT2, 3)} × ${fmtNum(JITTER_S)} = ${fmtFixed(gapError(JITTER_S), 3)} s. Względnie: ${fmtFixed(gapError(JITTER_S), 3)} / ${fmtNum(STEP_S)} = ${fmtPct(jitterRelative(JITTER_S, STEP_S))}.`,
  ],
  explanation: 'Błąd odstępu to rozrzut różnicy dwóch drżących chwil, czyli √2 razy rozrzut jednej chwili. Dzielimy go przez planowany odstęp.',
  reveal: (answer) => {
    const g = Number(answer), verdict = jitterVerdict(g);
    const rel = fmtFixed(gapError(JITTER_S), 3);
    const comment = verdict === 'trafione' ? `Tak. Błąd odstępu to √2 × ${fmtNum(JITTER_S)} = ${fmtFixed(Math.SQRT2, 3)} × ${fmtNum(JITTER_S)} = ${rel} s, bo drżą oba końce odcinka.`
      : g <= 2 ? `Za mało: samo drżenie ${fmtNum(JITTER_S)} s to już ${fmtNum(JITTER_S)} / ${fmtNum(STEP_S)} = ${fmtPct(JITTER_S / STEP_S)} odstępu, a to jeszcze nie wszystko.`
        : Math.abs(g - (JITTER_S / STEP_S) * 100) <= 1.5 ? `To drżenie jednego zapisu: ${fmtNum(JITTER_S)} / ${fmtNum(STEP_S)} = ${fmtPct(JITTER_S / STEP_S)}. Odstęp to różnica dwóch drżących chwil, więc jego błąd jest √2 razy większy: ${rel} s, czyli ${fmtPct(jitterRelative(JITTER_S, STEP_S))} odstępu.`
          : `Rachunek jest blisko, ale wynik to ${fmtFixed(gapError(JITTER_S), 3)} / ${fmtNum(STEP_S)} = ${fmtPct(jitterRelative(JITTER_S, STEP_S))}.`;
    return { truthText: `${fmtPct(jitterRelative(JITTER_S, STEP_S))} (typowy błąd odstępu ${rel} s przy odstępie ${fmtNum(STEP_S)} s)`, verdict, comment };
  },
  samples: { correct: 14, wrong: 1 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'budzet', title: 'Ten sam budżet, dwa schematy', controls: [SCHEMAT],
    what: (s0, env) => {
      const o = rowsOf(env, 'okresowo').times.length, r = s0.rows;
      return `Sesja trwa ${fmtInt(DURATION / 60)} minut, a budżet na pozycję to ok. ${fmtInt(BUDGET)} wierszy. Pierwszy schemat to [[próbkowanie okresowe]] (periodic sampling): wiersz co stały czas, tu co ${fmtNum(STEP_S)} s, razem ${wierszy(o)}. Drugi to [[zapis przy zmianie]] (event-driven logging): wiersz powstaje, gdy gracz oddali się od ostatnio zapisanego miejsca o co najmniej [[próg zapisu]] (deadband), tu ${fmtNum(MOVE_M)} m. W tej sesji dał ${wierszy(r)}. Na scenie jest schemat „${SCHEME_LABEL[schemeOf(env)]}”; przełącznik „Schemat zapisu” pokazuje drugi.`;
    },
    why: `Oba schematy zużywają mniej więcej tyle, ile wynosi budżet, ale wydają go inaczej: zapis okresowy tak samo na postoju, jak w marszu, a zapis przy zmianie tylko tam, gdzie gracz się rusza. Na osi czasu szare tło to postoje; porównaj, co dzieje się tam z kreskami przy każdym schemacie. Krok ${stepNo('postoje')} sprawdzi, co to zmienia w danych.`,
    formulas: (st, env) => [
      { result: term('wiersze zapisu okresowego', rowsOf(env, 'okresowo').times.length, fmtInt(rowsOf(env, 'okresowo').times.length), 'wiersze'),
        expr: [term('czas sesji (s)', DURATION, fmtInt(DURATION)), '/', term('odstęp (s)', STEP_S, fmtNum(STEP_S)), '+', term('pierwszy wiersz', 1, '1')] },
      budgetFormula(rowsOf(env, st.scheme).times.length, `część budżetu: ${SCHEME_LABEL[st.scheme]}`),
    ],
    apply: (st, env) => ({ ...st, phase: 1, scheme: schemeOf(env) }),
    animate: { duration: 3, lead: 'Zapis rusza wzdłuż sesji, wiersz po wierszu.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sessionView(next, env, ease(t) * DURATION)) },
  },
  {
    id: 'postoje', title: 'Postoje nie mają wierszy', predict: predictShares,
    what: (_s, env) => {
      const st = statsFor(env, 'ruch'), { l, g, dl, dg } = lossGain(st);
      return `Tabela po prawej zestawia trzy rzeczy: prawdziwy udział czasu w każdej strefie (z planu generatora), udział z liczby wierszy oraz udział ważony czasem: każdy wiersz trwa do następnego, a czas w strefie to suma odstępów od wiersza do następnego wiersza w tej strefie (jak w lekcji 5.15). Błąd udziałów to połowa sumy różnic bez znaku (wartości bezwzględnych) względem prawdy, czyli ile punktów procentowych trzeba przesunąć między strefami, żeby dojść do prawdy (zwykłe różnice ze znakiem zawsze sumują się do zera): z liczby wierszy ${pp(st.errRows)}, ważone czasem ${fmtFixed(st.errTime, 1)}. W tej sesji najwięcej traci strefa ${zoneName(l)} (${fmtFixed(dl, 1)} punktu procentowego), a najwięcej zyskuje strefa ${zoneName(g)} (+${fmtFixed(dg, 1)}).`;
    },
    why: () => `Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach błąd wynosi ${pp(ANCHOR.errRows.ruch)} z liczby wierszy i ${pp(ANCHOR.errTime.ruch)} po ważeniu czasem. Przy zapisie co ${fmtNum(STEP_S)} s oba sposoby dają ${pp(ANCHOR.errRows.okresowo)}, bo tam liczba wierszy jest proporcjonalna do czasu. Wiersz w strefie to nie sekunda w strefie: przy nierównych odstępach czas trzeba ważyć odstępami, zawsze. Krok ${stepNo('puls')} dopisuje do danych coś, co odróżnia postój od zniknięcia gracza.`,
    formulas: (_s, env) => zoneFormulas(env),
    apply: (st) => ({ ...st, phase: 2 }),
  },
  {
    id: 'puls', title: 'Puls',
    what: (_s, env) => {
      const r = statsFor(env, 'ruch'), p = statsFor(env, 'puls');
      return `Gracz, który odejdzie od komputera na kilka minut, nie zostawia przy zapisie przy ruchu żadnego śladu, tak samo jak klient, który padł. Dopisujemy [[bicie serca]] (heartbeat): dodatkowy wiersz co ${fmtNum(BEAT_S)} s, nawet bez ruchu (fioletowe). W tej sesji najdłuższa cisza trwała ${fmtFixed(r.maxGap, 2)} s (fioletowe tło na osi czasu), a po dopisaniu pulsu najdłuższy odstęp wynosi ${fmtFixed(p.maxGap, 2)} s. Wierszy przybyło ${fmtInt(p.rows - r.rows)}: było ${fmtInt(r.rows)}, jest ${fmtInt(p.rows)}. Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach: ${fmtInt(ANCHOR.rows.ruch)} i ${fmtInt(ANCHOR.rows.puls)}.`;
    },
    why: `Teraz brak wiersza dłużej niż dwa pulsy (${fmtInt(2 * BEAT_S)} s) znaczy „nie ma gracza”, a krótszy odstęp znaczy „gracz stoi”. To odróżnia postój od utraty logów przy awarii (lekcja 5.12) i ogranicza najdłuższy odstęp, a koszt jest mały: kilkanaście wierszy na sesję. Udziały z liczby wierszy poprawiają się tylko trochę (średnio ${pp(ANCHOR.errRows.puls)}), więc czas nadal trzeba ważyć.`,
    formulas: (_s, env) => {
      const r = statsFor(env, 'ruch').rows, p = statsFor(env, 'puls').rows;
      return [{ result: term('wiersze z pulsem', p, fmtInt(p), 'wiersze'), expr: [term('wiersze przy ruchu', r, fmtInt(r), 'wiersze'), '+', term('wiersze pulsu', p - r, fmtInt(p - r), 'puls')] }];
    },
    apply: (st) => ({ ...st, phase: 3 }),
  },
  {
    id: 'drzenie', title: 'Drżenie zegara', predict: predictJitter,
    what: (_s, env) => {
      const track = rowsFor(env.seed, cfgOf('okresowo')), err = plannedSpeedError(track, STEP_S);
      const ratioJ = pathRatio(env.seed, track), ratio0 = pathRatio(env.seed, rowsFor(env.seed, cfgOf('okresowo', { jitter: 0 })));
      return `Planujemy zapis co ${fmtNum(STEP_S)} s, ale zegar klienta się spóźnia i spieszy: każdy zapis wypada o losowe ${fmtNum(JITTER_S)} s od planu ([[drżenie zegara]], clock jitter; to jedno odchylenie standardowe). Wykres pokazuje ${fmtInt(WINDOW_S)} sekund sesji z najmniejszą liczbą postojów. Pomarańczowa linia to prędkość odcinka liczona z faktycznej chwili każdego wiersza: gładka. Fioletowa to ta sama odległość podzielona zawsze przez planowane ${fmtNum(STEP_S)} s: szarpie. Odstęp jest różnicą dwóch drżących chwil, więc jego typowy błąd to √2 × drżenie = ${fmtFixed(Math.SQRT2, 3)} × ${fmtNum(JITTER_S)} = ${fmtFixed(gapError(JITTER_S), 3)} s, a względnie ${fmtFixed(gapError(JITTER_S), 3)} / ${fmtNum(STEP_S)} = ${fmtPct(jitterRelative(JITTER_S, STEP_S))}. Na ${fmtInt(err.n)} odcinkach marszu w tej sesji typowy błąd wyszedł ${fmtFixed(err.rms * 100, 1)}%. Droga z zapisu z drżeniem to ${fmtFixed(ratioJ, 3)} prawdziwej, bez drżenia ${fmtFixed(ratio0, 3)}.`;
    },
    why: `Każdy wiersz musi mieć swój faktyczny znacznik czasu: wtedy drżenie prawie nie szkodzi: średnio droga z zapisu to ${fmtFixed(ANCHOR.ratio.jitter, 3)} prawdziwej z drżeniem i ${fmtFixed(ANCHOR.ratio.okresowo, 3)} bez drżenia. Z czasem planowanym każda prędkość odcinka ma błąd rzędu ${fmtPct(jitterRelative(JITTER_S, STEP_S))}, a przyspieszenia i „skoki” prędkości w danych są wtedy wymyślone przez zegar.`,
    formulas: () => {
      const e = Number(gapError(JITTER_S).toFixed(3)), rel = Number((e / STEP_S).toFixed(3));
      return [
        { result: term('typowy błąd odstępu (s)', gapError(JITTER_S), fmtFixed(gapError(JITTER_S), 3)), expr: [term('pierwiastek z dwóch', Number(Math.SQRT2.toFixed(3)), fmtFixed(Math.SQRT2, 3)), '×', term('drżenie zegara (s)', JITTER_S, fmtNum(JITTER_S))] },
        { result: term('błąd względny odstępu', rel, fmtPct(rel)), expr: [term('błąd odstępu (s)', e, fmtFixed(e, 3)), '/', term('planowany odstęp (s)', STEP_S, fmtNum(STEP_S))] },
        { result: term('typowy błąd prędkości (m/s)', speedError(JITTER_S, STEP_S), fmtFixed(speedError(JITTER_S, STEP_S), 2)), expr: [term('błąd względny', rel, fmtFixed(rel, 3)), '×', term('prędkość marszu (m/s)', WALK, fmtNum(WALK))],
          note: `Przy marszu ${fmtNum(WALK)} m/s prędkość odcinka myli się typowo o ${fmtFixed(speedError(JITTER_S, STEP_S), 2)} m/s.` },
      ];
    },
    apply: (st) => ({ ...st, phase: 4 }),
  },
  {
    id: 'dobor', title: 'Dobór schematu',
    what: (_s, env) => {
      const ms = frameSeries(env.seed), rowsP = rowsOf(env, 'puls').times.length;
      return `Klient ma zapisywać trzy rzeczy, więc na scenie są trzy karty. **Pozycja** to stan ciągły: przy ruchu z progiem i pulsem (w tej sesji ${wierszy(rowsP)}, średnio ${fmtInt(ANCHOR.rows.puls)} przy budżecie ${fmtInt(BUDGET)}) albo okresowo, ale co najmniej tak gęsto, jak wymagają zakręty (lekcja 5.14). **FPS** zmienia się szybko i liczą się szczyty: okresowo z oknem, czyli średnia i maksimum z każdej sekundy (lekcja 5.13). „Przy zmianie o ${fmtInt(FPS_JUMP)}” na FPS liczonym z każdej klatki dałoby w tych ${fmtInt(FPS_SECONDS)} sekundach ${wierszy(fpsChangeRows(ms))}, czyli zalew szumu. Na FPS uśrednionym z każdej sekundy jest odwrotnie: kolejne sekundy różnią się najwyżej o ${fmtFixed(secondFpsStep(ms), 1)}, mniej niż próg ${fmtInt(FPS_JUMP)}, więc przycięcie jednej klatki do ${fmtInt(SPIKE_MS)} ms nie dałoby ani jednego wiersza. **Interakcje** to zdarzenia punktowe: każde osobno, z czasem i pozycją. To już nie próbkowanie, tylko [[zapis zdarzeń]] (event logging).`;
    },
    why: 'Rodzaj danych decyduje o schemacie: stan, który trwa i zmienia się z ruchem (pozycja), szybki sygnał ze szczytami (FPS) i zdarzenia w jednej chwili (interakcje) mają trzy różne schematy. Jeden schemat dla wszystkich trzech gubi albo przycięcia, albo kolejność zdarzeń.',
    formulas: () => [{ result: term('wiersze FPS z okien', FPS_SECONDS, fmtInt(FPS_SECONDS)), expr: [term('długość fragmentu (s)', FPS_SECONDS, fmtInt(FPS_SECONDS)), '/', term('okno (s)', 1, '1')] }],
    apply: (st) => ({ ...st, phase: 5 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (_s, env) => {
      const rowsP = rowsOf(env, 'puls').times.length, ev = eventTimes(env.seed).length;
      return `Specyfikacja dla klienta. **Pozycja:** przy ruchu ≥ ${fmtNum(MOVE_M)} m z pulsem co ${fmtNum(BEAT_S)} s (w tej sesji ${wierszy(rowsP)}, ${rowsP <= BUDGET ? `mieści się w budżecie ${fmtInt(BUDGET)}` : `mniej więcej tyle, ile wynosi budżet ${fmtInt(BUDGET)}`}) albo co ${fmtNum(STEP_S)} s (${wierszy(rowsOf(env, 'okresowo').times.length)}, czyli cały budżet). **FPS:** co sekundę średnia i maksimum z okna. **Interakcje:** każda jako zdarzenie (w tej sesji ${wierszy(ev)}). Do każdego wiersza dopisujemy faktyczny czas i nazwę schematu.`;
    },
    why: 'W zapytaniach czas liczymy z odstępów (czas stanu = chwila następnego wiersza − chwila tego wiersza), nigdy z liczby wierszy, a nazwa schematu w wierszu mówi, jak czytać dane z danej tabeli. Bez tych dwóch dopisków nawet dobrze dobrany schemat da złe udziały czasu.',
    formulas: (_s, env) => [budgetFormula(rowsOf(env, 'puls').times.length, 'część budżetu: pozycja przy ruchu z pulsem')],
    apply: (st) => ({ ...st, phase: 6 }),
  },
];

if (steps.length !== 6) throw new Error('Lekcja 5.16: zła liczba kroków.');

const lesson: Lesson<State> = {
  id: '5.16',
  title: 'Zapisywać co pół sekundy czy wtedy, gdy coś się zmieni?',
  part: 5,
  level: 'pogłębienie',
  requires: ['5.13'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Nowy klient Stacji ma zapisywać trzy rzeczy: pozycję gracza, FPS i interakcje z obiektami. Budżet na pozycję to ok. ${fmtInt(BUDGET)} wierszy na ${fmtInt(DURATION / 60)}-minutową sesję. Propozycje: „pozycja co ${fmtNum(STEP_S)} s”, „pozycja tylko wtedy, gdy gracz przesunie się o ${fmtNum(MOVE_M)} m”, „FPS przy każdej zmianie o więcej niż ${fmtInt(FPS_JUMP)}”, „interakcje co sekundę jako lista ostatnich”. **Który schemat do czego** i co trzeba dopisać do danych, żeby dało się z nich poprawnie liczyć?`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
