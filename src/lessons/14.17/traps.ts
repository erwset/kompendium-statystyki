/**
 * Pułapki 14.17: „w danych nie było, więc ich nie ma" i „dopasujmy rozkład do wszystkich klatek".
 * Oba pokazy to to samo nagranie co w krokach (przy ziarnie domyślnym): ta sama funkcja i strumień.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import {
  ASK_MS, N_FRAMES, PER, REQUIRED, SIGMA_TRUE, STREAM_REC, TAIL_RATE, THRESHOLD, XI_TRUE,
  bellOf, bellPerMillion, countAbove, expPerMillion, expSigma, fitTail, generate, longest, perMillion, truePerMillion,
  type Recording, type TailFit,
} from './model';
import { NO_LAYERS, perText, trapSceneOf, type Layers, type SceneData } from './scene';

const TRUTH = truePerMillion(XI_TRUE, SIGMA_TRUE, ASK_MS);
const MEAN_COUNT = (TRUTH * N_FRAMES) / PER;
const ZERO_SHARE = Math.exp(-MEAN_COUNT);
const THREE = 3 / N_FRAMES;
const fx = (x: number, d = 1): string => fmtFixed(x, d);

interface TrapState { rec: Recording; fit: TailFit | null }
const init = (env: Env): TrapState => {
  const rec = generate(N_FRAMES, env.rng(STREAM_REC), XI_TRUE, SIGMA_TRUE);
  return { rec, fit: fitTail(rec, THRESHOLD) };
};
const dataOf = (s: TrapState): SceneData => ({
  rec: s.rec, threshold: THRESHOLD, ask: ASK_MS, fit: s.fit, excess: null, boot: null, expSigma: s.fit ? expSigma(s.rec, THRESHOLD) : null, bell: bellOf(s.rec),
  truth: { xi: XI_TRUE, sigma: SIGMA_TRUE }, gev: null, reps: null, rows: [],
});

// ───────────── 1. w danych nie było, więc ich nie ma ─────────────
const demoMissing: Demo<TrapState> = {
  params: [],
  init,
  view: (s) => trapSceneOf(dataOf(s), { ...NO_LAYERS, split: true, emp: true, thr: true, model: true, ask: true, truth: true }, 'Kropki: nagranie. Pomarańczowa krzywa: model ogona. Cienka krzywa: prawda świata.'),
  readouts: (s): Readout[] => {
    const n = countAbove(s.rec, ASK_MS);
    return [
      { label: `w nagraniu ponad ${fmtInt(ASK_MS)} ms`, text: `${fmtInt(n)} ${n === 1 ? 'klatka' : n >= 2 && n <= 4 ? 'klatki' : 'klatek'}, czyli ${fmtNum((n * PER) / s.rec.n, 1)} na milion`, tag: 'przekroczenia' },
      { label: 'z modelu ogona', text: s.fit ? `${fx(perMillion(s.fit, ASK_MS), 1)} na milion` : '— (za mało przekroczeń)', strong: true },
      { label: 'prawda świata', text: `${fx(TRUTH, 1)} na milion`, value: TRUTH },
    ];
  },
};

// ───────────── 2. dopasujmy rozkład do wszystkich klatek ─────────────
const demoWhole: Demo<TrapState> = {
  params: [{ id: 'tail', label: 'Ogon', help: 'Którą krzywą narysować: dzwon dopasowany do wszystkich klatek, wykładniczy albo uogólniony Pareto.', kind: 'choice', default: 'dzwon', options: [
    { value: 'dzwon', label: 'dzwon' }, { value: 'wykladniczy', label: 'wykładniczy' }, { value: 'pareto', label: 'uogólniony Pareto' }] }],
  init,
  view: (s, env) => {
    const tail = String(env.params.tail), layers: Layers = { ...NO_LAYERS, split: true, emp: true, thr: true, ask: true, model: tail === 'pareto', alt: tail === 'pareto' ? null : tail === 'dzwon' ? 'dzwon' : 'wykladniczy', truth: true };
    return trapSceneOf(dataOf(s), layers, 'Jedna krzywa naraz. Kropki to to samo nagranie.');
  },
  readouts: (s, env): Readout[] => {
    const tail = String(env.params.tail), f = s.fit;
    const vals: Array<[string, string, string]> = [
      ['dzwon', 'dzwon (wszystkie klatki)', perText(bellPerMillion(bellOf(s.rec), ASK_MS))],
      ['wykladniczy', 'ogon wykładniczy (nadwyżki)', f ? perText(expPerMillion(f, expSigma(s.rec, THRESHOLD), ASK_MS)) : '—'],
      ['pareto', 'uogólniony Pareto (nadwyżki)', f ? perText(perMillion(f, ASK_MS)) : '—'],
    ];
    return [
      ...vals.map(([id, label, text]): Readout => ({ label: `${label}: klatek ponad ${fmtInt(ASK_MS)} ms na milion`, text, strong: id === tail })),
      { label: 'prawda świata na milion', text: fx(TRUTH, 1), value: TRUTH },
      { label: 'najdłuższa klatka nagrania', text: `${fx(longest(s.rec), 1)} ms` },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: '14.17-brak',
    title: 'W nagraniu nie było, więc ich nie ma',
    claim: `„W ${fmtInt(N_FRAMES)} klatkach nie było ani jednego przycięcia powyżej ${fmtInt(ASK_MS)} ms, więc ich nie ma.”`,
    body: `Nagranie nie pokazuje wszystkiego, co się zdarza, tylko to, co się w nim zmieściło. Gdyby prawdziwa częstość wynosiła ${fx(TRUTH, 1)} na milion klatek, w nagraniu ${fmtInt(N_FRAMES)} klatek wypadałoby średnio ${fx(MEAN_COUNT, 1)} takiej klatki, a w ok. ${fmtPct(ZERO_SHARE)} nagrań nie byłoby żadnej. „Zero w danych” znaczy więc „poniżej rozdzielczości nagrania”, nie „zero w świecie”.\n\n[[reguła trzech|Reguła trzech]]: zero zdarzeń w ${fmtInt(N_FRAMES)} próbach pozwala tylko powiedzieć, że szansa jest najpewniej mniejsza niż 3 / ${fmtInt(N_FRAMES)} = ${fmtFixed(THREE, 5)}, czyli ${fmtInt(THREE * PER)} na milion. To więcej niż wymagane ${fmtInt(REQUIRED)}, więc samo zero niczego nie dowodzi. Poprawna odpowiedź to oszacowanie z modelu ogona razem z przedziałem.`,
    watch: `Zmień ziarno kilka razy (pole „Ziarno” albo przycisk „Nowe ziarno” pod sceną). Liczba klatek ponad ${fmtInt(ASK_MS)} ms w nagraniu skacze (0, 1, 2…), a oszacowanie z modelu ogona nigdy nie mówi „0”.`,
    demo: demoMissing,
    fix: { lessonId: '5.10', text: 'reguła trzech' },
  },
  {
    id: '14.17-calosc',
    title: 'Ogon z dopasowania do wszystkich klatek',
    claim: '„Dopasujmy rozkład do wszystkich klatek i odczytajmy z niego ogon. Im więcej danych, tym lepiej.”',
    body: `Dopasowanie do wszystkich klatek słucha ciała: ${fmtPct(1 - TAIL_RATE, 1)} klatek to zwykłe klatki po kilkanaście milisekund, a przycięcia mają inny kształt niż ciało. Dzwon (rozkład normalny) ma ogon, który gaśnie bardzo szybko, szybciej niż wykładniczy, więc na pytanie o ${fmtInt(ASK_MS)} ms odpowiada „praktycznie 0”. Ogon wykładniczy dopasowany do samych nadwyżek też zaniża wynik, bo ogon przycięć maleje wolniej niż wykładniczy.\n\nO ogonie mówią tylko klatki ponad progiem, więc to do nich dopasowujemy rozkład. Wtedy dodatkowe dane z ciała nic nie zmieniają, a dodatkowe przycięcia zwężają przedział.`,
    watch: `Przełączaj „Ogon” między dzwonem, wykładniczym i uogólnionym Pareto i porównaj, ile klatek na milion ponad ${fmtInt(ASK_MS)} ms daje każdy. Prawda świata jest w odczytach.`,
    demo: demoWhole,
    fix: { lessonId: '3.9', text: 'kiedy nie zakładać dzwonu' },
  },
];
