/**
 * Lekcja 4.20 — pułapki: dobry generator do wszystkiego, 32-bitowe ziarna dla tysięcy procesów, sklonowane procesy.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  FAN, N_BIG, N_STEP, N_TRAP, SEC_DAY, TOKENS_SHOWN,
  collisionChance, expectedCollisions, fanTapes, pairsOf, predictNext, runSeed, searchSeeds, serverSecond, serverTokens, simulateDuplicates,
  type FanMode, type TokenSource,
} from './model';
import { attackScene, collisionScene, fanFooter, fanScene, fmtChance, fmtSig, type AttackView } from './scene';

// ───────────── 1. dobry generator do wszystkiego ─────────────

const attackDemo: Demo<AttackView> = {
  params: [{ id: 'zrodlo', label: 'Źródło tokenów', kind: 'choice', default: 'pcg',
    options: [{ value: 'pcg', label: 'PCG z ziarnem z zegara' }, { value: 'secrets', label: 'secrets' }] }],
  init: (env) => {
    const source: TokenSource = env.params.zrodlo === 'secrets' ? 'secrets' : 'pcg';
    const second = serverSecond(env), tokens = serverTokens(source, second, env);
    const progress = searchSeeds('pcg', tokens.slice(0, TOKENS_SHOWN), 0, SEC_DAY);
    return { source, second, tokens, progress: { ...progress, done: true }, predicted: progress.found === null ? null : predictNext('pcg', progress.found) };
  },
  view: (a) => attackScene(a, a.source === 'pcg'
    ? 'Atakujący zakłada PCG z ziarnem = sekunda startu i sprawdza sekundy doby po kolei.'
    : 'Ta sama procedura nie ma czego szukać: tokeny nie pochodzą z żadnego ziarna z zegara.'),
  readouts: (a) => [
    { label: 'sprawdzone ziarna', text: `${fmtInt(a.progress.tried)} z ${fmtInt(SEC_DAY)}`, value: a.progress.tried, tag: 'proby', strong: true },
    { label: 'wynik ataku', text: a.progress.found === null ? 'nic nie pasuje' : `ziarno ${fmtInt(a.progress.found)}, token ${TOKENS_SHOWN + 1} przewidziany` },
  ],
  intro: 'Przełączaj źródło tokenów i zmieniaj ziarno pod sceną: zmienia się sekunda startu serwera.',
};

// ───────────── 2. 32-bitowe ziarna wystarczą ─────────────

interface CollisionTrapState { n: number; dup: number }
export const collisionTrapDemo: Demo<CollisionTrapState> = {
  params: [{ id: 'procesy', label: 'Liczba procesów', kind: 'choice', default: String(N_TRAP),
    options: [N_STEP, N_TRAP, N_BIG].map((n) => ({ value: String(n), label: fmtInt(n) })) }],
  init: (env) => {
    const n = Number(env.params.procesy) || N_TRAP;
    return { n, dup: simulateDuplicates(env, n) };
  },
  view: (s) => collisionScene({
    dmin: 2, dmax: 6, curves: [32], show50: 32,
    marks: [{ key: 'm', n: s.n, bits: 32, text: fmtChance(collisionChance(s.n, 32)) }],
    caption: `${fmtCount(s.n, 'proces', 'procesy', 'procesów')} z ziarnami 32-bitowymi.`,
  }),
  readouts: (s) => [
    { label: 'pary procesów', text: fmtInt(pairsOf(s.n)), value: pairsOf(s.n) },
    { label: 'spodziewana liczba kolizji', text: fmtSig(expectedCollisions(s.n, 32)), value: expectedCollisions(s.n, 32) },
    { label: 'szansa co najmniej jednej kolizji', text: fmtChance(collisionChance(s.n, 32)), value: collisionChance(s.n, 32), tag: 'szansa', strong: true },
    { label: 'zdublowane ziarna w tym losowaniu', text: fmtInt(s.dup), value: s.dup },
  ],
  intro: 'Symulacja losuje ziarna 32-bitowe dla wybranej liczby procesów i liczy zdublowane. Zmieniaj ziarno pod sceną.',
};

// ───────────── 3. procesy potomne mają własną losowość ─────────────

interface FanTrapState { mode: FanMode; seed: number; tapes: number[][] }
const fanDemo: Demo<FanTrapState> = {
  params: [{ id: 'tryb', label: 'Procesy potomne', kind: 'choice', default: 'klon',
    options: [{ value: 'klon', label: 'sklonowane (globalny generator)' }, { value: 'spawn', label: 'własny Generator ze spawn' }] }],
  init: (env) => {
    const mode: FanMode = env.params.tryb === 'spawn' ? 'spawn' : 'klon', seed = runSeed(env);
    return { mode, seed, tapes: fanTapes(mode, seed) };
  },
  view: (s) => fanScene([{
    prefix: 'jeden', cx: -0.5, mode: s.mode, tapes: s.tapes,
    title: s.mode === 'klon' ? `${FAN} workerów sklonowanych z rodzica` : `SeedSequence(ziarno).spawn(${FAN})`,
    subtitle: s.mode === 'klon' ? 'każdy dziedziczy stan generatora' : `ziarno przebiegu: ${fmtInt(s.seed)}`,
  }], 'Każdy wiersz to liczby 0–99 wylosowane przez jednego workera.'),
  readouts: (s) => [{ label: 'taśmy', text: fanFooter(s.mode, s.tapes), strong: true }],
  intro: 'Przełączaj sposób uruchamiania workerów.',
};

const P_TRAP = collisionChance(N_TRAP, 32), PAIRS_TRAP = pairsOf(N_TRAP), LAM_TRAP = expectedCollisions(N_TRAP, 32);

export const traps: Trap[] = [
  {
    id: 'dobry-do-wszystkiego', title: 'Dobry generator nadaje się do wszystkiego',
    claim: '„numpy używa PCG64, który przechodzi wszystkie testy — wygeneruję nim też tokeny resetu hasła.”',
    body: `Testy generatorów z lekcji 4.19 badają wygląd liczb, a nie [[przewidywalność]]. Stan PCG da się odtworzyć z niewielu wyników, a gdy ziarno pochodzi z zegara, nie trzeba nawet tego: wystarczy przejrzeć wszystkie sekundy doby. W pokazie serwer wydał ${fmtCount(TOKENS_SHOWN, 'token', 'tokeny', 'tokenów')}; atakujący sprawdza najwyżej ${fmtInt(SEC_DAY)} ziaren i podaje następny token. Do tokenów służy [[generator kryptograficzny]] (\`secrets\`).`,
    watch: 'Porównaj licznik sprawdzonych ziaren i wynik ataku przy obu źródłach tokenów.',
    demo: attackDemo,
    fix: { lessonId: '4.10', text: 'Przewidywalność generatora' },
  },
  {
    id: 'ziarna-32-bitowe', title: 'Losowe 32-bitowe ziarna wystarczą tysiącom procesów',
    claim: `„${Math.round(2 ** 32 / 1e9)} miliardy możliwości, mam ${fmtInt(N_TRAP)} workerów — kolizja niemożliwa.”`,
    body: `Liczy się liczba par procesów, a nie procesów. Przy ${fmtCountCase(N_TRAP, 'workerze', 'workerach')} par jest ${fmtInt(PAIRS_TRAP)}, czyli ok. ${fmtFixed(PAIRS_TRAP / 1e9, 2)} miliarda. Spodziewana liczba kolizji = ${fmtInt(PAIRS_TRAP)} / ${fmtInt(2 ** 32)} = ${fmtSig(LAM_TRAP)}, więc szansa co najmniej jednej [[kolizja|kolizji]] ≈ ${fmtChance(P_TRAP)}. Przy ${fmtCountCase(N_BIG, 'procesie', 'procesach')} — ${fmtChance(collisionChance(N_BIG, 32))}.`,
    watch: `Przy ${fmtCountCase(N_TRAP, 'procesie', 'procesach')} zmieniaj ziarno pod sceną i patrz na licznik zdublowanych ziaren: zwykle 0, ale mniej więcej co czwarte losowanie daje 1 albo więcej.`,
    demo: collisionTrapDemo,
    fix: { lessonId: '2.15', text: 'Paradoks urodzin' },
  },
  {
    id: 'procesy-potomne', title: 'Procesy potomne mają własną losowość',
    claim: `„\`multiprocessing\` uruchamia ${fmtCount(FAN, 'workera', 'workery', 'workerów')}, każdy woła \`np.random.rand()\` — będą różne liczby.”`,
    body: 'Przy klonowaniu procesu (`fork`) potomek dziedziczy stan generatora rodzica. Globalny `RandomState` daje więc we wszystkich workerach te same liczby — to znany błąd w ładowarkach danych. Nowy `Generator` z `SeedSequence(ziarno).spawn(...)`, przekazany każdemu workerowi, daje liczby różne i powtarzalne.',
    watch: 'Przełącz „Procesy potomne” i porównaj taśmy.',
    demo: fanDemo,
    fix: { lessonId: '4.11', text: 'Strumienie generatora' },
  },
];
