// 13.1 — pułapki. Pokazy liczą wartości bez losowania (model), żeby różnice nie mieszały się z szumem.
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { DEFAULT_CONFIG, DUR_BEFORE, M1_CONST_DUR, RATE_BEFORE, THRESHOLD, truthPair, verdictCounts, type Config, type MetricId, type Metrics } from './model';
import { WIDE_LAYOUT, fmtMetric, sceneOf } from './scene';

interface TrapState { before: Metrics; after: Metrics }
const stateOf = (cfg: Config): TrapState => { const t = truthPair(cfg); return { before: t.przed, after: t.po }; };
const names = (ids: MetricId[]): string => (ids.length ? fmtList(ids.map((id) => id.toUpperCase())) : 'żadna');
const SHORT = 6; // najkrótsza sesja na suwakach pokazów [min]
const CAPTION = 'Wartości bez losowania (model); słupek = ile razy wartość po jest większa od wartości przed.';

// 1. wszystkie metryki naraz
const verdictAt = (rate: number) => { const s = stateOf({ ...DEFAULT_CONFIG, rateWeakAfter: rate }); return verdictCounts(s.before, s.after); };
const V_SAME = verdictAt(RATE_BEFORE[0]), V_DEF = verdictAt(DEFAULT_CONFIG.rateWeakAfter);
const demoAll: Demo<TrapState> = {
  params: [{ id: 'tempo', label: 'Tempo przycięć słabego sprzętu po buildzie 1.6 [na godzinę]', kind: 'slider', default: RATE_BEFORE[0], min: 1, max: 10, step: 0.5, format: (v) => fmtFixed(v, 1) }],
  init: (env) => stateOf({ ...DEFAULT_CONFIG, rateWeakAfter: Number(env.params.tempo) }),
  view: (s) => { const v = verdictCounts(s.before, s.after); return sceneOf({ layout: WIDE_LAYOUT, board: s, emphasize: [...v.better, ...v.worse], caption: CAPTION }); },
  readouts: (s) => {
    const v = verdictCounts(s.before, s.after);
    return [
      { label: `„lepiej” (spadek o ponad ${fmtPct(THRESHOLD)})`, text: names(v.better), strong: true },
      { label: `„gorzej” (wzrost o ponad ${fmtPct(THRESHOLD)})`, text: names(v.worse), strong: true },
      { label: 'bez wyraźnej zmiany', text: names(v.same) },
    ];
  },
};

// 2. średni FPS (M1) a długość sesji
const m1At = (dur: number): number => stateOf({ ...DEFAULT_CONFIG, durWeakAfter: dur }).after.m1;
const demoFps: Demo<TrapState> = {
  params: [{ id: 'dlugosc', label: 'Długość sesji słabego sprzętu po buildzie 1.6 [min]', kind: 'slider', default: DUR_BEFORE, min: SHORT, max: 20, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => stateOf({ ...DEFAULT_CONFIG, durWeakAfter: Number(env.params.dlugosc) }),
  view: (s) => sceneOf({ layout: WIDE_LAYOUT, board: s, emphasize: ['m1'], caption: CAPTION }),
  readouts: (s) => [
    { label: 'M1 po: średni czas klatki po klatkach', text: fmtMetric('m1', s.after.m1), value: s.after.m1, tag: 'm1', strong: true },
    { label: 'udział słabego sprzętu w czasie gry po', text: fmtPct(s.after.weakTime, 1) },
  ],
};

// 3. na sesję a na godzinę
const R6 = DEFAULT_CONFIG.rateWeakAfter;
const perSession = (dur: number): number => (R6 * dur) / 60;
const demoDenominator: Demo<TrapState & { dur: number }> = {
  params: [{ id: 'dlugosc', label: 'Długość sesji słabego sprzętu po buildzie 1.6 [min]', kind: 'slider', default: DUR_BEFORE, min: SHORT, max: 20, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ ...stateOf({ ...DEFAULT_CONFIG, durWeakAfter: Number(env.params.dlugosc) }), dur: Number(env.params.dlugosc) }),
  view: (s) => sceneOf({ layout: WIDE_LAYOUT, board: s, emphasize: ['m4', 'm5', 'm6'], caption: CAPTION }),
  readouts: (s) => [
    { label: 'słaby sprzęt: przycięcia na godzinę gry po', text: fmtFixed(s.after.m6, 2), value: s.after.m6, tag: 'm6' },
    { label: 'słaby sprzęt: przycięcia na sesję po', text: fmtFixed(perSession(s.dur), 3), value: perSession(s.dur), strong: true },
  ],
};

const PS_BEFORE = (RATE_BEFORE[0] * DUR_BEFORE) / 60, PS_12 = perSession(DEFAULT_CONFIG.durWeakAfter);
export const traps: Trap[] = [
  {
    id: 'wszystkie-metryki', title: 'Wszystkie metryki naraz',
    claim: '„Wezmę wszystkie metryki i zobaczę, co wyjdzie.”',
    body: `Kusi, bo więcej informacji brzmi bezpieczniej. Ale bez pytania decyzyjnego nie wiadomo, która metryka rozstrzyga, a przy sześciu kandydatach zawsze któraś „wyjdzie”. Przy tempie ${fmtNum(RATE_BEFORE[0])} na godzinę (tyle co przed) „lepiej” mówią: ${names(V_SAME.better)} — także przycięcia na sesję i na godzinę, bo słaby sprzęt gra krócej. Przy tempie ${fmtNum(DEFAULT_CONFIG.rateWeakAfter)} „lepiej” mówią ${names(V_DEF.better)}, a „gorzej” ${names(V_DEF.worse)}. Każdy znajdzie metrykę pod swoją tezę.`,
    watch: `Przesuwaj tempo od ${fmtNum(RATE_BEFORE[0])} w górę. Patrz, które wiersze tablicy się wyróżniają (zmiana o ponad ${fmtPct(THRESHOLD)}) i jak długo obie tezy mają „swoje” metryki.`,
    demo: demoAll,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
  {
    id: 'sredni-fps', title: 'Średni FPS a płynność',
    claim: '„Średni FPS wzrósł, więc gracze mają płynniej.”',
    body: `Kusi, bo [[średni fps|średni FPS]] to oficjalna miara wydajności (lekcja 12.8). Ale średnia z tysięcy klatek prawie nie widzi rzadkich zacięć, a zmiana długości sesji przesuwa jej wagi. Przy stałych czasach klatki po buildzie 1.6 samo skrócenie sesji słabego sprzętu z ${fmtInt(DUR_BEFORE)} do ${fmtInt(SHORT)} min obniża M1 z ${fmtMetric('m1', M1_CONST_DUR)} do ${fmtMetric('m1', m1At(SHORT))} — o ${fmtFixed(M1_CONST_DUR - m1At(SHORT), 2)} ms, choć żadna klatka nie przyspieszyła.`,
    watch: `Przesuń długość sesji od ${fmtInt(DUR_BEFORE)} do ${fmtInt(SHORT)} min i patrz na odczyt M1 po oraz na udział słabego sprzętu w czasie gry.`,
    demo: demoFps,
    fix: { lessonId: '1.14', text: 'Efekt składu' },
  },
  {
    id: 'na-sesje', title: 'Na sesję to nie na godzinę',
    claim: '„Przycięcia na sesję — to przecież to samo co na godzinę.”',
    body: `Kusi, bo obie liczby są zliczeniami przycięć. Ale gdy zmiana skraca sesje, „na sesję” chowa część efektu: przy ${fmtInt(DEFAULT_CONFIG.durWeakAfter)} min wzrost na sesję to ${fmtFixed(PS_12, 3)} / ${fmtFixed(PS_BEFORE, 3)} = ${fmtFixed(PS_12 / (Math.round(PS_BEFORE * 1000) / 1000), 1)} raza, a na godzinę ${krotnie(R6 / RATE_BEFORE[0])}. Niepewność takiego ilorazu opisuje lekcja 6.13.`,
    watch: `Tempo stoi na ${fmtNum(R6)} na godzinę. Przesuń długość sesji od ${fmtInt(DUR_BEFORE)} do ${fmtInt(SHORT)} min: „na godzinę” się nie rusza, „na sesję” spada z ${fmtFixed(perSession(DUR_BEFORE), 3)} do ${fmtFixed(perSession(SHORT), 3)}.`,
    demo: demoDenominator,
    fix: { lessonId: '1.12', text: 'Tempo i czas obserwacji' },
  },
];
