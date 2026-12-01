import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { makeEnv } from '../../engine/env';
import type { Demo, Trap } from '../../engine/types';
import {
  DEFAULT_SEED_X, DEPLOY, DRIVERS, FAKE, GRID, INDEPENDENT_FAIL, K_DEFAULT, P_LIMIT, SHOWN, TRAP1, TRAP1_BIAS, TRAP3_SEED, TRUE_EFFECT, WORLD0, WORLDS, metrics10, rnd, type Tally,
} from './model';
import { stateOf, tallyReadouts, worldsAction, rowsOf, type SandboxState } from './sandbox';
import { F_TRAP, cardsFor, teczkaScene } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);
const BUILD_LEFT = rnd(SHOWN.LVL + TRAP1_BIAS, 2);   // −1,20 + 0,75
const FIXED = makeEnv(DEFAULT_SEED_X, {});           // pokazy na stałych szeregach placebo (ziarno domyślne lekcji)

// ── 1: wszystkie przeszły ──
const trait = (on: boolean): SandboxState => stateOf(FIXED, on ? { ...WORLD0, effect: rnd(TRUE_EFFECT + TRAP1_BIAS, 2), ...TRAP1 } : WORLD0, K_DEFAULT);
const TRAIT_STATES = [trait(false), trait(true)];
const demo1: Demo<{ on: boolean; s: SandboxState }> = {
  params: [{ id: 'cecha', label: `Ukryta cecha ${fmtNum(TRAP1.strength)} ms, nierównowaga ${fmtInt(TRAP1.imbalance)} punktów`, kind: 'toggle', default: false }],
  init: (env) => { const on = env.params.cecha === true; return { on, s: TRAIT_STATES[on ? 1 : 0] }; },
  view: (d) => teczkaScene(F_TRAP, { kind: 'series', rows: rowsOf(d.s, ['arena']) }, cardsFor(d.s.ch, 6), null, d.on ? 'Świat z ukrytą cechą: dane Areny i karty takie same jak bez niej.' : 'Świat bez ukrytej cechy.'),
  readouts: (d) => [
    { label: 'skok Areny', text: `${f2(d.s.ch.main.level)} ms`, value: d.s.ch.main.level },
    { label: 'z tego build (prawda w symulacji)', text: `${f2(d.s.cfg.effect)} ms`, value: d.s.cfg.effect, strong: true },
    { label: 'z tego cecha', text: `${f2(d.on ? -TRAP1_BIAS : 0)} ms`, value: d.on ? -TRAP1_BIAS : 0 },
  ],
};

// ── 2: jeden zawiódł ──
const demo2: Demo<SandboxState> = {
  params: [],
  init: () => stateOf(FIXED, WORLD0, K_DEFAULT),
  view: (s) => teczkaScene(F_TRAP, { kind: 'worlds', flags: s.tally.flags, total: WORLDS }, null, null, s.tally.done === 0 ? 'Uruchom akcję: każdy kafelek to jeden świat bez żadnych zakłóceń.' : 'Pomarańczowy kafelek: w tym świecie co najmniej jedna karta zawiodła, choć nic się nie wydarzyło.'),
  readouts: (s) => tallyReadouts(s.tally as Tally),
  actions: [{ id: 'swiaty', label: `${WORLDS} światów`, run: worldsAction, progress: (s) => s.tally.done / WORLDS }],
};

// ── 3: wybór po wynikach ──
const M10 = metrics10(TRAP3_SEED), M10_PASS = M10.filter((m) => m.pass).length;
const demo3: Demo<{ only: boolean }> = {
  params: [{ id: 'wybrane', label: 'Raport pokazuje tylko metryki, które przeszły', kind: 'toggle', default: false }],
  init: (env) => ({ only: env.params.wybrane === true }),
  view: (d) => teczkaScene(F_TRAP, { kind: 'metrics', rows: M10, onlyPass: d.only, k: K_DEFAULT }, null, null, d.only ? 'Raport po wyborze: zostały tylko metryki, które przeszły.' : 'Dziesięć metryk placebo w świecie ze sterownikami.'),
  readouts: (d) => [
    { label: 'metryki, które przeszły', text: `${fmtInt(M10_PASS)} z ${fmtInt(M10.length)}`, value: M10_PASS },
    { label: 'w raporcie przechodzi', text: d.only ? `${fmtInt(M10_PASS)} z ${fmtInt(M10_PASS)}` : `${fmtInt(M10_PASS)} z ${fmtInt(M10.length)}`, strong: true },
  ],
};

export const traps: Trap[] = [
  {
    id: 'wszystkie-przeszly', title: 'Wszystkie sprawdziany przeszły, więc efekt jest udowodniony',
    claim: '„Wszystko się zgadza: fałszywa data, metryki placebo, Hol. Efekt jest udowodniony.”',
    body: `Każdy sprawdzian łapie tylko swoje zagrożenia. Ukryta cecha, która w dniu wdrożenia zmienia udział tylko w Arenie, nie rusza fałszywych dat (okres „przed” jest ten sam), metryk placebo ani Holu. Przy sile ${fmtNum(TRAP1.strength)} ms i nierównowadze ${fmtInt(TRAP1.imbalance)} punktów obciążenie wynosi ${fmtNum(TRAP1.strength)} × ${fmtNum(TRAP1.imbalance / 100, 2)} = ${f2(TRAP1_BIAS)} ms, więcej niż próg ${f2(SHOWN.THRESH)} ms. Skok ${f2(SHOWN.LVL)} ms to wtedy ${f2(BUILD_LEFT)} ms buildu i ${f2(-TRAP1_BIAS)} ms cechy.\n\nTeczka zawęża listę wyjaśnień, nie zamyka jej. Dlatego w raporcie (lekcja 11.17) piszemy, które alternatywy sprawdziany wykluczyły, a które zostały.`,
    watch: 'Przełączaj ukrytą cechę. Kropki Areny i wszystkie karty zostają takie same; zmienia się tylko odczyt „z tego build”.',
    demo: demo1,
    fix: { lessonId: '11.3', text: 'Losowy przydział wyrównuje także cechy, których nie zapisujemy' },
  },
  {
    id: 'jeden-zawiodl', title: 'Jeden sprawdzian zawiódł, wynik do kosza',
    claim: '„Sprawdzian obalił wniosek. Wyrzucamy wynik.”',
    body: `Przy wielu sprawdzianach któryś zawiedzie z samego szumu. Przy pięciu niezależnych sprawdzianach z progiem ${fmtPct(P_LIMIT)} szansa, że [[co najmniej raz]] padnie fałszywy alarm, to 1 − 0,95⁵ = ${fmtPct(INDEPENDENT_FAIL)}. Akcja liczy to wprost. Jeśli wyjdzie więcej niż ${fmtPct(INDEPENDENT_FAIL)}, spójrz na odczyt „zawiodło”: pojedyncze karty mają tu więcej niż ${fmtPct(P_LIMIT)} fałszywych alarmów. Fałszywa data zawodzi, gdy którakolwiek z ${fmtInt(FAKE.dates.length)} dat da skok co najmniej taki jak w Arenie, a okno, gdy którakolwiek z ${fmtInt(GRID.length)} par wyjdzie poza przedział główny. To, że karty patrzą na ten sam szereg, działa raczej w drugą stronę.\n\nZawiedziony sprawdzian mówi, co zbadać, nie zawsze, że efektu nie ma. Z góry zapisz, które sprawdziany są najważniejsze. Przy zawodzie szukaj przyczyny: jeśli Hol pokazał ${fmtNum(DRIVERS, 1)} ms, odejmij to od Areny jak w kroku 4.`,
    watch: `Uruchom akcję „${WORLDS} światów”. W żadnym z nich nic się nie wydarzyło, a mimo to część kafelków jest pomarańczowa. Porównaj liczbę z rachunkiem ${fmtPct(INDEPENDENT_FAIL)}.`,
    demo: demo2,
    fix: { lessonId: '7.8', text: 'Wiele porównań' },
  },
  {
    id: 'po-analizie', title: 'Sprawdziany dobieram po analizie',
    claim: '„Dopiero po analizie wiem, co jest ciekawe. Wybiorę sprawdziany, które pasują.”',
    body: `Wybór sprawdzianów po wynikach to [[ogród rozwidlających się ścieżek|ogród ścieżek]]: zawsze znajdzie się zestaw, który przechodzi. Pokaz: ${fmtInt(M10.length)} metryk placebo w świecie, w którym w dniu ${DEPLOY} nowe sterowniki przyspieszyły wszystko, co zależy od karty graficznej. Przechodzą ${fmtInt(M10_PASS)}, wszystkie niezwiązane z kartą graficzną. Raport, który pokaże tylko je, „potwierdza” efekt ${f2(SHOWN.LVL)} ms, choć ${fmtNum(-DRIVERS, 1)} ms z tego skoku zrobiły sterowniki.\n\nLista sprawdzianów i progi zapisane przed analizą (lekcja 13.2) zamykają tę furtkę.`,
    watch: 'Włącz „raport pokazuje tylko metryki, które przeszły”. Zostają same niebieskie kropki w pasie.',
    demo: demo3,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
];

