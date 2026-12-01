/**
 * Zadania 12.3. Liczby ze stanu przy ziarnie domyślnym (stałe po załadowaniu modułu), sceny płaskie (ortho).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, NumericTask, OrderTask, PredictTask, Readout, SceneSpec, Task } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import {
  BIG_SESSIONS,
  B_SHARE,
  CELL_B,
  DEFAULT_SEED_12_3,
  N_SESSIONS,
  HOT,
  RESAMPLES,
  SPOTS,
  TYPICAL,
  inclusionChance,
  mapStats,
  missChance,
  sessionPart,
  spotCells,
  worldOf,
  type MapStats,
  type Spot,
} from './model';
import { fix2, pct2, range2, spotChart } from './scene';

const ST = mapStats(DEFAULT_SEED_12_3);
const SP = spotCells(ST.value);
const val = (sp: Spot): string => pct2(ST.value[SP[sp]]);
const lo = (sp: Spot): string => pct2(ST.lower[SP[sp]]);
const rep = (sp: Spot): string => fix2(ST.rep[SP[sp]]);
const TABLE = SPOTS.map((sp) => `**${sp}**: ${val(sp)}, przedział ${range2(ST.lower[SP[sp]], ST.upper[SP[sp]])}, powtarzalność ${rep(sp)}`).join('\n\n');
/** Miejsca z dolną granicą nad typową komórką (przy ziarnie domyślnym: A, C, E). */
export const SURE: Spot[] = SPOTS.filter((sp) => ST.lower[SP[sp]] > TYPICAL);

interface ChartState {
  st: MapStats;
  spots: Record<Spot, number>;
}
const chartState = (env: Env): ChartState => {
  const st = mapStats(env.seed);
  return { st, spots: spotCells(st.value) };
};
// ───────────────────────────── 1. które są wiarygodne ─────────────────────────────

const whyOf: Record<Spot, string> = {
  A: `Dolna granica ${lo('A')} leży daleko nad typową komórką, powtarzalność ${rep('A')}. Konsolę odwiedza każdy.`,
  B: `Kusi, bo wartość B (${val('B')}) jest wysoka. Ale dolna granica to ${lo('B')}, pod typową komórką: B zrobiła jedna sesja, a bez niej zostaje samo tło.`,
  C: `C jest słabe (${val('C')}), ale dolna granica ${lo('C')} leży nad typową komórką, a powtarzalność to ${rep('C')}. Każdy stoi przy tablicy krótko, ale stoją wszyscy.`,
  D: `Kusi, bo D wychodzi ponad próg (${val('D')}). Ale dolna granica to ${lo('D')}, pod typową komórką, a powtarzalność tylko ${rep('D')}. To najjaśniejsza komórka tła, czyli przypadek.`,
  E: `Dolna granica ${lo('E')} leży nad typową komórką, powtarzalność ${rep('E')}. Schody są prawdziwe, choć tylko dla części sesji.`,
};

const z1: ChoiceTask = {
  kind: 'wybor',
  id: '12.3-z1',
  title: 'Które gorące miejsca są wiarygodne',
  multiple: true,
  prompt: `Mapa Areny z ${fmtInt(N_SESSIONS)} sesji i bootstrap po sesjach (${fmtInt(RESAMPLES)} map). Typowa komórka to ${pct2(TYPICAL)}, próg „gorącej” ${pct2(HOT)}.

${TABLE}

**Które miejsca są wiarygodne?** Zaznacz wszystkie.`,
  options: SPOTS.map((sp) => ({ id: sp, text: `**${sp}**`, correct: SURE.includes(sp), why: whyOf[sp] })),
  hints: [
    'Nie patrz na samą wartość komórki. Patrz na dolną granicę przedziału.',
    `Porównaj dolną granicę każdego miejsca z typową komórką ${pct2(TYPICAL)}. Co zostaje nad nią?`,
    `Dolne granice: ${SPOTS.map((sp) => `${sp} ${lo(sp)}`).join(', ')}. Nad typową komórką: ${SURE.join(', ')}. Pozostałe to szum.`,
  ],
  explanation: `Wiarygodne są ${SURE.join(', ')}: ich dolna granica leży nad typową komórką, czyli nawet ostrożnie liczona jasność przewyższa przeciętną. B zrobiła jedna sesja, D to przypadek w tle.`,
  samples: { correct: [...SURE], wrong: ['A', 'B', 'C'] },
};

// ───────────────────────────── 2. szansa trafienia do próby ─────────────────────────────

const N2 = 25;
const P2 = inclusionChance(N2) * 100;
const z2: NumericTask = {
  kind: 'liczbowe',
  id: '12.3-z2',
  title: 'Czy sesja trafi do próby',
  unit: '%',
  prompt: `Kąt z gorącym punktem zrobiła jedna z ${fmtInt(N2)} sesji. W bootstrapie losujemy ${fmtInt(N2)} sesji ze zwracaniem. **W jakim odsetku prób bootstrapowych ta sesja w ogóle się znajdzie?** Podaj w procentach z jednym miejscem po przecinku.`,
  answer: P2,
  tolerance: 0.5,
  answerText: `${fmtFixed(P2, 1)}%`,
  mistakes: [
    { value: 100 / N2, message: 'To szansa wylosowania tej sesji w jednym losowaniu. Losowań jest tyle, ile sesji.' },
    { value: 100, message: 'To byłoby w oryginalnych danych. W próbie bootstrapowej część sesji się powtarza, a część wypada.' },
    { value: missChance(N2) * 100, message: 'To szansa, że tej sesji w próbie NIE będzie. Pytanie jest odwrotne.' },
  ],
  hints: [
    'Najpierw policz szansę, że w jednym losowaniu tej sesji nie wybierzemy.',
    `W jednym losowaniu: ${fmtInt(N2 - 1)} / ${fmtInt(N2)}. We wszystkich ${fmtInt(N2)} losowaniach: (${fmtInt(N2 - 1)} / ${fmtInt(N2)}) do potęgi ${fmtInt(N2)}.`,
    `szansa = 1 − (${fmtInt(N2 - 1)} / ${fmtInt(N2)}) do potęgi ${fmtInt(N2)} = 1 − ${fmtFixed(missChance(N2), 3)} = ${fmtFixed(inclusionChance(N2), 3)}, czyli ${fmtFixed(P2, 1)}%`,
  ],
  solution: [
    `szansa, że sesja nie trafi w jednym losowaniu = ${fmtInt(N2 - 1)} / ${fmtInt(N2)}`,
    `szansa, że nie trafi w żadnym z ${fmtInt(N2)} losowań = (${fmtInt(N2 - 1)} / ${fmtInt(N2)}) do potęgi ${fmtInt(N2)} = ${fmtFixed(missChance(N2), 3)}`,
    `szansa, że trafi = 1 − ${fmtFixed(missChance(N2), 3)} = ${fmtFixed(inclusionChance(N2), 3)}, czyli ${fmtFixed(P2, 1)}%`,
  ],
  explanation: 'Ta sesja wypada z mniej więcej co trzeciej próby. Wtedy kąt ma tylko tło, dlatego jego rękaw sięga prawie do zera. Od kilkudziesięciu sesji w górę ta szansa wynosi ok. 63–64%.',
  samples: { correct: '64', wrong: '4' },
};

// ───────────────────────────── 3. kolejność ─────────────────────────────

const z3: OrderTask = {
  kind: 'kolejnosc',
  id: '12.3-z3',
  title: 'Mapa niepewności krok po kroku',
  prompt: 'Ułóż kroki budowy mapy niepewności w dobrej kolejności.',
  items: [
    { id: 'udzialy', text: 'Zamień każdą sesję na udziały komórek (próbki w komórce / wszystkie próbki sesji).', why: 'Każda sesja waży tyle samo; długa sesja nie przegłosuje krótkich.' },
    { id: 'mapa', text: 'Złóż mapę ze średniej udziałów po sesjach.', why: 'To mapa „każda sesja tyle samo”, której niepewność chcemy zmierzyć.' },
    { id: 'losuj', text: 'Wylosuj ze zwracaniem tyle sesji, ile jest.', why: 'Jednostką jest sesja: próbki jednej sesji nie są niezależne, więc losujemy całe sesje.' },
    { id: 'zloz', text: 'Złóż z wylosowanych sesji mapę tym samym sposobem.', why: 'Mapa bootstrapowa musi powstać jak oryginał, inaczej mierzymy niepewność innej mapy.' },
    { id: 'powtorz', text: `Powtórz losowanie i składanie ${fmtInt(RESAMPLES)} razy.`, why: 'Tysiące map pokazują, jak bardzo każda komórka skacze między możliwymi tygodniami.' },
    { id: 'percentyle', text: 'W każdej komórce policz percentyle 2,5 i 97,5 oraz odsetek map nad progiem.', why: 'Percentyle dają przedział, odsetek nad progiem daje powtarzalność gorącego punktu.' },
    { id: 'pokaz', text: 'Pokaż mapę ostrożną i powtarzalność obok mapy wartości.', why: 'Projektant widzi naraz, co jest jasne i co jest pewne.' },
  ],
  hints: [
    'Najpierw to, co robisz raz z danymi; potem to, co powtarzasz; na końcu podsumowanie.',
    'Udziały liczysz przed jakimkolwiek losowaniem. Losujesz sesje, nie próbki.',
    'Udziały → mapa → losuj sesje → złóż mapę → powtórz → percentyle i odsetek nad progiem → pokaż obok mapy.',
  ],
  explanation: 'Typowe pomyłki to losowanie próbek zamiast sesji (wtedy przedziały kurczą się kilkakrotnie) i liczenie udziałów dopiero po bootstrapie (wtedy długie sesje ważą więcej niż w oryginalnej mapie).',
  samples: { correct: ['udzialy', 'mapa', 'losuj', 'zloz', 'powtorz', 'percentyle', 'pokaz'], wrong: ['mapa', 'udzialy', 'losuj', 'zloz', 'powtorz', 'percentyle', 'pokaz'] },
};

// ───────────────────────────── 4. predykcja: dwa razy więcej sesji ─────────────────────────────

export const EXTRA = BIG_SESSIONS - N_SESSIONS;
const W40 = B_SHARE / N_SESSIONS, W80 = B_SHARE / BIG_SESSIONS;
const P0 = binomialPmf(0, BIG_SESSIONS, 1 / BIG_SESSIONS), P1 = binomialPmf(1, BIG_SESSIONS, 1 / BIG_SESSIONS);

const z4: PredictTask = {
  kind: 'predykcja',
  id: '12.3-z4',
  title: 'Dwa razy więcej sesji',
  // scena jest ukryta do odpowiedzi — powtarzalność B stoi w treści (ze stanu przy ziarnie domyślnym)
  prompt: `Przy ${fmtInt(N_SESSIONS)} sesjach powtarzalność B wynosi ${rep('B')} (krok 6). Podwajamy liczbę sesji do ${fmtInt(BIG_SESSIONS)}: dokładamy ${fmtInt(EXTRA)} zwykłych sesji, a sesja z kąta zostaje jedna. **Jak zmieni się powtarzalność B?**`,
  input: { type: 'choice', options: [{ id: 'wzrosnie', text: 'wzrośnie' }, { id: 'zostanie', text: 'zostanie mniej więcej taka sama' }, { id: 'spadnie', text: 'spadnie' }] },
  hints: [
    'Szansa, że sesja z kąta trafi do próby, prawie się nie zmienia. Co się zmienia?',
    `Jedna sesja waży w mapie 1 / liczba sesji. Jej ${fmtFixed(B_SHARE * 100, 0)}% czasu w kącie to przy ${fmtInt(N_SESSIONS)} sesjach ${fmtFixed(W40 * 100, 1)} punktu procentowego mapy, a przy ${fmtInt(BIG_SESSIONS)}?`,
    `Przy ${fmtInt(BIG_SESSIONS)} sesjach jedna kopia sesji z kąta dokłada ${fmtFixed(B_SHARE * 100, 0)}% / ${fmtInt(BIG_SESSIONS)} = ${fmtFixed(W80 * 100, 1)} punktu procentowego, zwykle za mało, żeby wypchnąć B ponad próg. Często potrzeba dwóch kopii: szansa(co najmniej 2) = 1 − ${fmtFixed(P0, 3)} − ${fmtFixed(P1, 3)} = ${fmtFixed(1 - P0 - P1, 3)}. Powtarzalność spada.`,
  ],
  explanation: 'Szansa wylosowania sesji z kąta zostaje ok. 0,63, ale jej waga w mapie spada o połowę. Gorący punkt jednego gracza rozpływa się w średniej, gdy graczy przybywa.',
  demo: {
    params: [],
    init: chartState,
    view: (d: ChartState): SceneSpec => spotChart(d.st, d.spots, `Pięć miejsc przy ${fmtInt(N_SESSIONS)} sesjach.`),
    readouts: (d: ChartState): Readout[] => [{ label: `powtarzalność B przy ${fmtInt(N_SESSIONS)} sesjach`, text: fix2(d.st.rep[CELL_B]), value: d.st.rep[CELL_B], tag: 'prog', strong: true }],
  } satisfies Demo<ChartState>,
  reveal: (answer, _state, env) => {
    const before = mapStats(env.seed).rep[CELL_B], after = mapStats(env.seed, { extra: EXTRA }).rep[CELL_B];
    const ok = answer === 'spadnie';
    const two = 1 - P0 - P1;
    const w = worldOf(env.seed), bg = mapStats(env.seed).value[CELL_B] - sessionPart(w, w.bSession, CELL_B);
    const high = after > two + 0.05 ? ` Wyszło więcej niż ${fmtFixed(two, 2)}, bo tło B w tym losowaniu jest wysokie (${pct2(bg)}) i czasem wystarcza jedna kopia sesji z kąta.` : '';
    const luck =
      (after < before
        ? `W tym losowaniu powtarzalność B spadła z ${fix2(before)} do ${fix2(after)}.`
        : `W tym losowaniu powtarzalność B nie spadła (${fix2(before)} → ${fix2(after)}): dołożone sesje przypadkiem często stały w kącie. Rachunek mówi jednak „spada” i tak wychodzi w większości losowań.`) + high;
    return {
      truthText: `${fix2(before)} → ${fix2(after)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment:
        answer === 'zostanie'
          ? `${luck} Szansa wylosowania sesji z kąta rzeczywiście się nie zmienia, ale jej waga w mapie spada z ${fmtFixed(W40 * 100, 1)} do ${fmtFixed(W80 * 100, 1)} punktu procentowego.`
          : `${luck} Gorący punkt jednego gracza rozpływa się w średniej, gdy graczy przybywa.`,
    };
  },
  samples: { correct: 'spadnie', wrong: 'zostanie' },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '12.3-z5',
  title: 'Raport po bootstrapie',
  prompt: 'Analityk napisał raport z mapy niepewności Areny. **Wskaż błędne zdania.**',
  context: `Mapa „każda sesja tyle samo” z ${fmtInt(N_SESSIONS)} sesji, bootstrap po sesjach, ${fmtInt(RESAMPLES)} powtórzeń. B: ${val('B')}, przedział ${range2(ST.lower[SP.B], ST.upper[SP.B])}. C: ${val('C')}, przedział ${range2(ST.lower[SP.C], ST.upper[SP.C])}. Typowa komórka: ${pct2(TYPICAL)}.`,
  segments: [
    { id: 's1', text: `Losowaliśmy sesje ze zwracaniem, ${fmtInt(RESAMPLES)} razy.`, isError: false, why: 'Dobrze: jednostką jest sesja, a liczba powtórzeń wystarcza.' },
    { id: 's2', text: `Komórka B ma ${val('B')}, więc jest jaśniejsza od C (${val('C')}) i ważniejsza.`, isError: true, why: `Błąd: wysokość słupka to nie pewność. Dolna granica B to ${lo('B')}, pod typową komórką, a C ma ${lo('C')}, nad nią.` },
    { id: 's3', text: `Na mapie ostrożnej nad typową komórką są ${SURE.length === 3 ? 'trzy miejsca' : `${fmtInt(SURE.length)} miejsca`}, więc wszystkie na pewno są prawdziwe.`, isError: true, why: 'Błąd: przedział 95% chroni każdą komórkę z osobna, a mapa ma ich wiele. Jedna–dwie mogą przejść przypadkiem; poprawkę na wiele komórek pokazuje lekcja 8.H5.' },
    { id: 's4', text: 'E dotyczy tylko części sesji, więc sprawdzimy, czyje to sesje.', isError: false, why: 'Dobrze: gorący punkt prawdziwy dla części graczy warto opisać, zanim wyda się na niego budżet.' },
  ],
  hints: [
    'Szukaj zdań, które wyciągają pewność z samej wysokości słupka albo z wielu komórek naraz.',
    'Porównaj dolne granice B i C z typową komórką.',
    'Błędne są s2 (wysokość to nie pewność) i s3 (wiele komórek naraz, „na pewno” to za dużo).',
  ],
  explanation: 'Wiarygodność mierzy dolna granica i powtarzalność, nie wysokość słupka. A dolna granica 95% dla każdej komórki z osobna nie daje pewności dla całej mapy naraz.',
  correctReasoning: `Losujemy sesje ze zwracaniem ${fmtInt(RESAMPLES)} razy. B jest jaśniejsze od C, ale jego dolna granica (${lo('B')}) leży pod typową komórką, bo robi je jedna sesja; C (${lo('C')}) jest słabe, ale pewne. Miejsca nad typową komórką na mapie ostrożnej są dobrymi kandydatami, ale przy wielu komórkach naraz jedno–dwa mogą być przypadkiem. E dotyczy części sesji, więc sprawdzamy, czyje to sesje.`,
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
