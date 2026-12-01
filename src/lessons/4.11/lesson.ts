/**
 * Lekcja 4.11 — PCG i SplitMix. PCG32 rozłożony na silnik (krok LCG na 64 lampkach) i mieszanie wyjścia
 * (XOR z przesunięciem, 32 lampki z góry, obrót o 5 najwyższych lampek stanu). Liczby taśmy są stałe
 * (wzorcowe Rng(42, 54)); od ziarna lekcji zależy tylko krok 7 (korelacja strumieni).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CORR_A, CORR_B, CORR_POS, CORR_SEEDS, DEFAULT_SEED_411, DROP, FAN, INC, MUL, N_RUNS, RANDOM_SHARE, RANDU_SEED, R_W, SM, SM_DIFF, SM_SEEDS, START,
  STATE_W, STREAM, T_POS, T_W, TRACE, XSH, lowBits, miniStats, stepNo, streamPairs, type MixCfg, type StreamPairs,
} from './model';
import { sandbox } from './sandbox';
import { CAM, HIST_STEP, fanScene, fmtBig, hex, histScene, mixState, pct2, shareLine, splitmixScene, tapeScene } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** phase — etap lekcji; fan — pierwsze wyniki env.rng(0…3) (od kroku 7; zależą od ziarna). */
export interface State { phase: number; fan: readonly number[] }

export const params: ParamDef[] = [
  { id: 'xor', label: 'XOR z przesunięciem', help: 'Przed wzięciem lampek stan dostaje domieszkę samego siebie przesuniętego w dół.', kind: 'toggle', default: false },
  { id: 'rot', label: 'Obrót zależny od stanu', help: 'Wzięte lampki obracają się o liczbę zapisaną w najwyższych lampkach stanu.', kind: 'toggle', default: false },
];
const mixOf = (env: Env): MixCfg => ({ xor: Boolean(env.params.xor ?? false), rot: Boolean(env.params.rot ?? false), p: T_POS });

const pairCache = new Map<string, StreamPairs>();
export function pairsFor(seed: number, mixed: boolean): StreamPairs {
  const key = `${seed}/${mixed}`;
  let p = pairCache.get(key);
  if (!p) { p = streamPairs(seed, CORR_A, CORR_B, mixed); pairCache.set(key, p); }
  return p;
}

const setup = (_env: Env): State => ({ phase: 0, fan: [] });
function view(s: State, env: Env): SceneSpec {
  if (s.phase <= 5) return tapeScene(s.phase);
  if (s.phase === 6) {
    const c = mixOf(env), st = miniStats(c);
    return histScene(st, CAM, HIST_STEP, [`PCG w miniaturze: ${fmtInt(T_W)} lampek ze stanu RANDU (${fmtInt(R_W)} lampek)`, mixState(c.xor, c.rot), shareLine(st)],
      'Każdy słupek to koszyk szerokości 0,05; igły = trójki skupione przy liczbach całkowitych.');
  }
  if (s.phase === 7) return fanScene(s.fan, pairsFor(env.seed, false));
  if (s.phase === 8) return splitmixScene();
  return { ...tapeScene(5), caption: 'Cały PCG32: silnik prowadzi stan, a wynik powstaje z wymieszanego kawałka starego stanu.' };
}

const low = lowBits();
const ALL: Array<[string, MixCfg]> = [
  ['bez mieszania', { xor: false, rot: false, p: T_POS }],
  ['tylko obrót', { xor: false, rot: true, p: T_POS }],
  ['tylko XOR', { xor: true, rot: false, p: T_POS }],
  ['XOR razem z obrotem', { xor: true, rot: true, p: T_POS }],
];
const allShares = (): string => {
  const parts = ALL.map(([n, c]) => `${n} ${pct2(miniStats(c).share)}`);
  return `${parts.slice(0, -1).join(', ')}, a ${parts[parts.length - 1]}`;
};

// ───────────── predykcje ─────────────
export const PREDICT_PERIOD = '4.11-p-okres';
const predictPeriod: PredictTask = {
  kind: 'predykcja', id: PREDICT_PERIOD, title: 'okres najniższej lampki',
  prompt: 'Gdyby wynikiem było po prostu 32 najniższe lampki stanu, **jaki byłby okres najniższej lampki wyniku?** Wpisz liczbę kroków, po których się powtarza.',
  input: { type: 'number', min: 1, step: 1, format: (v) => fmtCount(v, 'krok', 'kroki', 'kroków') },
  hints: ['Najniższa lampka wyniku byłaby po prostu najniższą lampką stanu.', 'Najniższa lampka stanu mówi, czy stan jest parzysty. Mnożnik i przyrost są nieparzyste.', 'nieparzysty × parzysty + nieparzysty = nieparzysty, nieparzysty × nieparzysty + nieparzysty = parzysty, więc lampka idzie 0, 1, 0, 1 — okres 2.'],
  explanation: 'Najniższa lampka stanu przełącza się w każdym kroku, więc jej okres to 2, choć cały generator ma okres 2^64.',
  reveal: (answer) => {
    const a = Number(answer), truthText = fmtCount(2, 'krok', 'kroki', 'kroków');
    if (a === 2) return { truthText, verdict: 'trafione', comment: 'Tak. Parzystość stanu zmienia się w każdym kroku, bo mnożnik i przyrost są nieparzyste.' };
    if (a >= 2 ** 32) return { truthText, verdict: 'daleko', comment: 'Tak długo powtarzałby się dopiero cały stan. Pojedyncza lampka może wracać dużo szybciej: najniższa wraca już po dwóch krokach.' };
    if (a === 4) return { truthText, verdict: 'blisko', comment: 'Blisko: najniższa lampka idzie 0, 1, 0, 1, więc wraca po dwóch krokach. Okres 4 ma dopiero druga lampka od dołu.' };
    return { truthText, verdict: 'daleko', comment: 'Najniższa lampka stanu idzie 0, 1, 0, 1 — wraca po dwóch krokach, niezależnie od reszty stanu.' };
  },
  samples: { correct: 2, wrong: 2 ** 64 },
};

export const PREDICT_PLANES = '4.11-p-plaszczyzny';
const predictPlanes: PredictTask = {
  kind: 'predykcja', id: PREDICT_PLANES, title: 'czy obcięcie usuwa płaszczyzny',
  prompt: `Bierzemy z RANDU tylko ${fmtInt(T_W)} lampek ze środka stanu (samo obcięcie, bez XOR i obrotu). **Jaki odsetek trójek zostanie przy płaszczyznach?**`,
  input: { type: 'choice', options: [{ id: 'ok100', text: 'ok. 100%' }, { id: 'ok50', text: 'ok. 50%' }, { id: 'ok2', text: 'ok. 2%' }] },
  hints: ['Pomyśl, czy odcięcie dolnych lampek zmienia zależność między kolejnymi stanami.', 'Trzeci stan RANDU to 6 × drugi − 9 × pierwszy, liczone na zegarze. Środkowe lampki to stan podzielony przez potęgę dwójki i obcięty.', 'Dzielenie przez potęgę dwójki zachowuje zależność prawie dokładnie: odcięte lampki zmieniają 9 × pierwsza − 6 × druga + trzecia tylko o ułamek koszyka, więc prawie wszystkie trójki zostają przy płaszczyznach.'],
  explanation: 'Samo obcięcie to dzielenie stanu przez potęgę dwójki; zależność liniowa między stanami przeżywa je prawie bez zmian.',
  reveal: (answer) => {
    const truthText = pct2(miniStats({ xor: false, rot: false, p: T_POS }).share);
    if (answer === 'ok100') return { truthText, verdict: 'trafione', comment: 'Tak. Zależność łączy stany, a obcięcie jej nie rusza.' };
    if (answer === 'ok2') return { truthText, verdict: 'daleko', comment: 'Obcięcie nie miesza lampek, tylko je odrzuca. Zależność „trzecia = 6 × druga − 9 × pierwsza” przeżywa je w całości.' };
    return { truthText, verdict: 'daleko', comment: 'Tu nie ma środka: albo zależność przeżywa (prawie 100%), albo znika (ok. 2%). Przeżywa, bo obcięcie to tylko dzielenie.' };
  },
  samples: { correct: 'ok100', wrong: 'ok2' },
};

// ───────────── wzory ─────────────
const incFormula = (): LiveFormula => ({
  result: { label: 'przyrost', value: INC, text: fmtInt(INC) },
  expr: ['2', '×', { label: 'numer strumienia', value: STREAM, text: fmtInt(STREAM) }, '+', '1'],
});
const hexTerm = (label: string, x: bigint | number, w: number): { label: string; value: number; text: string } => ({ label, value: Number(x), text: hex(x, w) });

// ───────────── kroki ─────────────
const tapeAnim = (lead: string): Step<State>['animate'] => ({
  duration: 1.4, lead,
  frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : tapeScene(next.phase, ease(t), next.phase === 4 ? t : 0)),
});
const go = (phase: number) => (s: State): State => ({ ...s, phase });

const steps: Array<Step<State>> = [
  {
    id: 'silnik', title: 'Silnik: LCG na 64 lampkach',
    what: `Stan ma ${fmtInt(STATE_W)} lampki. Krok silnika: nowy stan = (stan × ${fmtBig(MUL)} + ${fmtInt(INC)}) modulo 2^${STATE_W}. Przyrost zależy od numeru strumienia: 2 × ${fmtInt(STREAM)} + 1 = ${fmtInt(INC)}. To zwykły [[generator liniowy kongruencyjny|LCG]] z pełnym okresem 2^${STATE_W}: przyrost jest nieparzysty, a mnożnik daje resztę ${fmtInt(Number(MUL % 4n))} z dzielenia przez 4 (warunki z lekcji 4.4).\n\nCały generator to [[PCG]]: do kroku LCG dokłada mieszanie wyjścia.`,
    why: 'Silnik daje długi, pełny okres i liczy się szybko. Jego wady trzeba ukryć na wyjściu — kolejne kroki pokazują, które i jak.',
    formulas: () => [incFormula()],
    apply: go(1), animate: tapeAnim('Liczymy nowy stan krokiem silnika.'),
  },
  {
    id: 'wada', title: 'Wada silnika na lampkach', predict: predictPeriod,
    what: `Pasek pokazuje najniższą lampkę stanu w kolejnych krokach: 0, 1, 0, 1… Na ${fmtInt(N_RUNS)} kroków to ${fmtInt(low.stateRuns)} serii — każda lampka to osobna seria. To [[niskie bity]] z lekcji 4.6: stan jest na przemian parzysty i nieparzysty.`,
    why: 'Tak wygląda wada, którą trzeba naprawić. Gdyby wynikiem były najniższe lampki stanu, parzystość wyniku zmieniałaby się w każdym kroku.',
    apply: go(2), animate: tapeAnim('Rysujemy najniższą lampkę stanu w kolejnych krokach.'),
  },
  {
    id: 'xor', title: 'Mieszanie 1: XOR z przesunięciem',
    what: `Ze STAREGO stanu liczymy x = (stan >> ${fmtInt(XSH)}) XOR stan = ${hex(TRACE.shifted, 64)} XOR ${hex(START, 64)} = ${hex(TRACE.xored, 64)}. Słownie: wysokie, dobre lampki stanu zjeżdżają o ${fmtInt(XSH)} miejsc w dół i mieszają się ze środkowymi. To pierwszy etap, który lekcja 4.9 nazywa [[mieszanie wyjścia|mieszaniem wyjścia]].`,
    why: 'Lampki, które za chwilę weźmiemy, dostają domieszkę najlepszych lampek stanu.',
    formulas: () => [{ result: hexTerm('x', TRACE.xored, 64), expr: [hexTerm(`stan >> ${XSH}`, TRACE.shifted, 64), 'XOR', hexTerm('stan', START, 64)] }],
    apply: go(3), animate: tapeAnim('Przesuwamy stan w dół i łączymy go ze sobą przez XOR.'),
  },
  {
    id: 'gora', title: 'Mieszanie 2: weź 32 lampki z góry',
    what: `Wynik przed obrotem = (x >> ${fmtInt(DROP)}) obcięte do 32 lampek = ${hex(TRACE.taken, 32)}. ${fmtCount(DROP, 'najniższa lampka', 'najniższe lampki', 'najniższych lampek')} odlatuje, a najwyższe lampki x zostają poza oknem. Najniższa wzięta lampka to lampka ${fmtInt(DROP)} x (licząc od 0), czyli XOR lampek ${fmtInt(DROP)} i ${fmtInt(DROP + XSH)} stanu. Już sama lampka ${fmtInt(DROP)} stanu ma okres 2^${DROP + 1}, a nie 2.`,
    formulas: () => [{ result: hexTerm('wzięte lampki', TRACE.taken, 32), expr: [hexTerm('x', TRACE.xored, 64), `>> ${DROP}, obcięte do 32 lampek`] }],
    why: 'Ten etap usuwa wadę niskich bitów: słabe lampki w ogóle nie trafiają do wyniku. To reguła „bierz [[wysokie bity]]” z lekcji 4.6.',
    apply: go(4), animate: tapeAnim('Odcinamy najniższe lampki x.'),
  },
  {
    id: 'obrot', title: 'Mieszanie 3: obrót zależny od stanu',
    what: `Obrót = 5 najwyższych lampek stanu = ${fmtInt(TRACE.rotation)}. Wynik = obróć w prawo (${hex(TRACE.taken, 32)}, ${fmtInt(TRACE.rotation)}) = ${hex(TRACE.output, 32)}. Każdy wynik obraca się o liczbę pozycji (od 0 do 31) odczytaną z bieżącego stanu, więc zwykle o inną niż poprzedni. To [[obrót zależny od stanu]] (random rotation).\n\nPasek na dole: najniższa lampka kolejnych wyników. Na ${fmtInt(N_RUNS)} wyników to ${fmtInt(low.outRuns)} serii, a jedynek ${fmtInt(low.outOnes)}. Gdyby każda lampka była losowana uczciwie, pół na pół, serii byłoby ok. ${fmtInt(N_RUNS / 2)}.`,
    why: 'Liczba obrotu pochodzi z najlepszych lampek stanu, więc nawet resztki regularności we wziętych lampkach trafiają w miejsce wyniku zależne od stanu.',
    formulas: () => [
      { result: { label: 'obrót', value: TRACE.rotation, text: fmtInt(TRACE.rotation) }, expr: [hexTerm('stan', START, 64), '>>', '59'] },
      { result: hexTerm('wynik', TRACE.output, 32), expr: ['obróć w prawo (', hexTerm('wzięte lampki', TRACE.taken, 32), ',', { label: 'obrót', value: TRACE.rotation, text: fmtInt(TRACE.rotation) }, ')'] },
    ],
    apply: go(5), animate: tapeAnim('Obracamy wzięte lampki o liczbę zapisaną na górze stanu.'),
  },
  {
    id: 'plaszczyzny', title: 'Dlaczego znikają płaszczyzny', predict: predictPlanes, controls: ['xor', 'rot'],
    what: (_s, env) => {
      const c = mixOf(env), st = miniStats(c);
      return `Model „PCG w miniaturze”: stany RANDU (${fmtInt(R_W)} lampek, ziarno ${fmtInt(RANDU_SEED)}), a wynik to ${fmtInt(T_W)} lampek od lampki ${fmtInt(T_POS)}. Dla każdej trójki kolejnych wyników liczymy 9 × pierwsza − 6 × druga + trzecia (wyniki jako liczby 0–1). Przy płaszczyznach z lekcji 4.5 ta wartość leży tuż przy liczbie całkowitej.\n\nOdsetek trójek przy płaszczyznach: ${allShares()}. Bez płaszczyzn byłoby ok. ${fmtPct(RANDOM_SHARE)}. Teraz (${mixState(c.xor, c.rot)}): ${pct2(st.share)}.`;
    },
    why: 'Zależność „trzecia = 6 × druga − 9 × pierwsza” łączy stany i przeżywa obcięcie. XOR z przesunięciem i obrót nie są rachunkiem „razy i plus na zegarze”, więc wyniki jej nie dziedziczą. Płaszczyzny usuwają więc XOR i obrót, a nie samo wzięcie lampek z góry. Silnik zapewnia okres.',
    formulas: (_s, env) => {
      const st = miniStats(mixOf(env));
      return [{ result: { label: 'przy płaszczyznach', value: st.share, text: pct2(st.share) }, expr: [{ label: 'trójki przy liczbie całkowitej', value: st.near, text: fmtInt(st.near) }, '/', { label: 'wszystkie trójki', value: st.triples, text: fmtInt(st.triples) }] }];
    },
    apply: go(6),
  },
  {
    id: 'strumienie', title: 'Strumienie',
    what: (_s, env) => {
      const raw = pairsFor(env.seed, false), mixed = pairsFor(env.seed, true);
      return `Przyrost wybiera strumień: przyrost = 2 × numer strumienia + 1. Strumieni jest 2^${STATE_W - 1} i każdy ma pełny okres 2^${STATE_W}. To [[strumień generatora]] (generator stream). W kompendium env.rng(k) to strumień k dla bieżącego ziarna. Na górze sceny: pierwsze wyniki strumieni od 0 do ${fmtInt(FAN - 1)} — na oko niepodobne.\n\nNa dole: ${fmtInt(CORR_SEEDS)} kolejnych ziaren od ${fmtInt(env.seed)}; dla każdego liczba nr ${fmtInt(CORR_POS)} ze strumienia ${fmtInt(CORR_A)} i ze strumienia ${fmtInt(CORR_B)}. W tym losowaniu [[korelacja]] wynosi ${fmtFixed(raw.r, 2)}. Gdy ziarno najpierw przemiesza streamSeed, wynosi ${fmtFixed(mixed.r, 2)}.`;
    },
    why: 'Jedno ziarno na lekcję, osobne strumienie na scenę, pułapki i zadania. Strumienie o tym samym ziarnie startują jednak ze stanów różniących się o stałą, więc niezależne światy kompendium biorą fork() albo ziarno przemieszane przez streamSeed.',
    formulas: () => [{ result: { label: `przyrost strumienia ${CORR_B}`, value: 2 * CORR_B + 1, text: fmtInt(2 * CORR_B + 1) }, expr: ['2', '×', { label: 'numer strumienia', value: CORR_B, text: fmtInt(CORR_B) }, '+', '1'] }],
    apply: (s, env) => ({ ...s, phase: 7, fan: Array.from({ length: FAN }, (_, k) => env.rng(k).next()) }),
  },
  {
    id: 'splitmix', title: 'SplitMix64: licznik i mocne mieszanie',
    what: `Stan SplitMix64 to zwykły licznik: stan = stan + 0x9E3779B97F4A7C15 (krok ≈ 2^64 / złota liczba 1,618…). Wynik = wymieszany stan: trzy razy XOR z przesunięciem i dwa mnożenia. Ziarna ${fmtList(SM_SEEDS.map((k) => fmtInt(k)))} dają wyniki różniące się od poprzedniego na ${fmtList(SM_DIFF.map((d) => fmtInt(d)))} z 64 lampek. To [[SplitMix]] (SplitMix64).`,
    why: 'Cała jakość siedzi w mieszaniu, więc sąsiednie ziarna dają niepodobne wyniki od pierwszej liczby. Dlatego SplitMix sieje xoshiro (lekcja 4.9) i naprawia ziarna botów z lekcji 4.8.',
    formulas: () => SM_DIFF.map((d, i) => ({
      result: { label: `różne lampki (ziarna ${SM_SEEDS[i]} i ${SM_SEEDS[i + 1]})`, value: d, text: fmtInt(d) },
      expr: ['liczba jedynek w (', hexTerm(`wynik ziarna ${SM_SEEDS[i + 1]}`, SM[i + 1].output, 64), 'XOR', hexTerm(`wynik ziarna ${SM_SEEDS[i]}`, SM[i].output, 64), ')'],
      note: `z 64 lampek; przy uczciwym losowaniu ok. 32`,
    })),
    apply: go(8),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `W PCG32 LCG odpowiada tylko za stan: daje pełny okres 2^${STATE_W} i strumienie. Na wyjście trafia wymieszany kawałek stanu. Wzięcie 32 lampek z góry (odcięcie ${fmtInt(DROP)} najniższych) usuwa wadę niskich bitów. XOR z przesunięciem i obrót o 5 najwyższych lampek niszczą zależność liniową, z której biorą się płaszczyzny. Strumienie wybiera przyrost; ziarna i numery strumieni najlepiej przepuścić przez mieszanie (SplitMix, streamSeed).`,
    why: `Tak zamyka się pytanie lekcji i nić lekcji 4.4 (pełny okres), lekcji 4.5 (płaszczyzny) i lekcji 4.6 (niskie bity). Szczegóły etapów: kroki ${stepNo('xor')}–${stepNo('plaszczyzny')}.`,
    apply: go(9),
  },
];

const lesson: Lesson<State> = {
  id: '4.11', title: 'W kompendium siedzi LCG — dlaczego nie widać płaszczyzn?', part: 4, level: 'rdzeń', requires: ['4.4', '4.7'], defaultSeed: DEFAULT_SEED_411,
  question: `Wszystkie symulacje kompendium (i domyślny generator numpy) korzystają z rodziny [[PCG]] (permuted congruential generator). W środku PCG32 pracuje zwykły LCG o zakresie 2^${STATE_W} — ta sama rodzina, która w lekcji 4.5 ułożyła sondy na płaszczyznach, a w lekcji 4.6 dała przemienną parzystość. Tymczasem w lekcji 4.5 sondy z PCG32 wypełniały sześcian równo.\n\n**Który etap PCG naprawia którą wadę LCG?** I jak kompendium daje każdej scenie osobny ciąg liczb z jednego ziarna?`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
