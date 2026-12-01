/**
 * Lekcja 14.2 — Redukcja wymiaru: składowe główne (PCA).
 * Stan = sama faza; dane, składowe i przykład 2D liczone raz na ziarno (model.world, model.plane2d).
 */
import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtDeg, fmtFixed, fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ANGLE_DEFAULT, CORR, DEFAULT_SEED_142, EQUAL_SHARE, FEATURES, K_DEFAULT, N, P, PLAYER_Z, R2D, TRUTH, TRUTH_SHOWN,
  isGeneral, isStyle, plane2d, playerScore, shareVerdict, shownOf, spread2d, stepNo, world, type Shown,
} from './model';
import { CAM_3D, c2, cloudScene, corrTable, graczy, keepTable, pct1, planeScene, recipeTable, screeTable, spreadTable } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza (0 = scena pusta) i surowe wyniki losowania pokazane w krokach: korelacje z próby (krok 1) i rozrzuty składowych z próby (krok 5). */
export interface State { phase: number; corr: number[] | null; lam: number[] | null }

const params: ParamDef[] = [
  { id: 'kat', label: 'Kąt prostej', help: 'Pod jakim kątem do osi poziomej leży prosta przez środek chmury (krok 3).', kind: 'slider', default: ANGLE_DEFAULT, min: 0, max: 180, step: 5, format: (v) => fmtDeg(v, 0) },
  { id: 'k', label: 'Liczba składowych', help: 'Ile pierwszych składowych zostawiamy (kroki 7 i 8).', kind: 'slider', default: K_DEFAULT, min: 1, max: 3, step: 1, format: (v) => fmtInt(v) },
];
const kOf = (env: Env): number => Math.min(3, Math.max(1, Math.round(Number(env.params.k ?? K_DEFAULT))));
const katOf = (env: Env): number => Number(env.params.kat ?? ANGLE_DEFAULT);

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

const lam3 = (x: number): string => fmtFixed(x, 3);
const SH = (env: Env): Shown => shownOf(world(env));
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const zostaw = (k: number): string => (k === 1 ? '1 składową' : `${fmtInt(k)} składowe`);
const GEN = ['sesji', 'minut', 'stref'];
const recipe = (w: readonly number[]): string => FEATURES.map((f, j) => `${f.label} ${c2(w[j])}`).join('; ');
const truthRecipe = (k: number): string => TRUTH.vectors[k].map(c2).join('; ');
const truthLoads = (k: number): string => TRUTH.loadings[k].map(c2).join('; ');

const shareFormula = (s: Shown, i: number): LiveFormula => ({
  result: term(`udział ${i + 1}. składowej`, s.share[i] / 100, pct1(s.share[i]), `sk${i + 1}`),
  expr: [term(`rozrzut ${i + 1}. składowej`, s.lam[i], lam3(s.lam[i]), `sk${i + 1}`), '/', term('rozrzut całości', P, fmtInt(P))],
});

const keepFormulas = (env: Env): LiveFormula[] => {
  const sh = SH(env), k = kOf(env), total = term('rozrzut całości', P, fmtInt(P));
  if (k === 1) return [{ result: term('zachowany udział rozrzutu', sh.cum[0] / 100, pct1(sh.cum[0])), expr: [term('rozrzut 1. składowej', sh.lam[0], lam3(sh.lam[0])), '/', total] }];
  if (k === 2) {
    const both = term('rozrzut dwóch składowych', sh.cumLam[1], lam3(sh.cumLam[1]));
    return [
      { result: both, expr: [term('rozrzut 1. składowej', sh.lam[0], lam3(sh.lam[0])), '+', term('rozrzut 2. składowej', sh.lam[1], lam3(sh.lam[1]))] },
      { result: term('zachowany udział rozrzutu', sh.cum[1] / 100, pct1(sh.cum[1])), expr: [both, '/', total] },
    ];
  }
  return [{ result: term('zachowany udział rozrzutu', 1, '100%'), expr: [term('rozrzut trzech składowych', P, fmtInt(P)), '/', total] }];
};

// ───────────────────────────── widok ─────────────────────────────

const setup = (_env: Env): State => ({ phase: 0, corr: null, lam: null });

const CAP: Record<number, string> = {
  1: 'Każda kulka to jeden gracz; osie to trzy wystandaryzowane cechy. Obracaj scenę myszą.',
  2: 'Pomarańczowe odcinki na osiach mają długość jednego odchylenia w obie strony.',
  4: 'Osie sceny to teraz składowe: pierwsza poziomo, druga pionowo, trzecia w głąb.',
  5: 'Słupki pod chmurą pokazują, jaki udział rozrzutu niesie każda składowa.',
  6: 'Wyróżniona kulka to gracz z przykładu; przerywana linia pokazuje jego współrzędną na 1. składowej.',
};
const shadowCaption = (k: number): string => (k === 1 ? 'Cienie leżą na osi 1. składowej: z trzech liczb zostaje jedna.' : k === 2 ? 'Cienie leżą na płaszczyźnie dwóch pierwszych składowych; odcinki do nich są krótkie.' : 'Przy trzech składowych cienie pokrywają się z kulkami: nic się nie gubi.');

function view(s: State, env: Env): SceneSpec {
  const a = world(env), ph = s.phase, sh = SH(env);
  if (ph === 0) return cloudScene({ a: { ...a, pts: [] }, t: 0, ellipsoid: 0, caption: 'Za chwilę na scenie staną gracze Stacji.' });
  if (ph === 1) return cloudScene({ a, t: 0, overlays: [corrTable(a)], caption: CAP[1] });
  if (ph === 2) return cloudScene({ a, t: 0, spread: true, overlays: [spreadTable()], caption: CAP[2] });
  if (ph === 3) { const d = plane2d(env), deg = katOf(env); return planeScene(d, deg, `Kąt prostej ${fmtDeg(deg, 0)}: rozrzut cieni ${fmtFixed(spread2d(d.pts, deg), 2)}.`); }
  if (ph === 4) return cloudScene({ a, t: 1, arrows: 1, caption: CAP[4] });
  if (ph === 5) return cloudScene({ a, t: 1, arrows: 1, chart: sh, overlays: [screeTable(sh)], caption: CAP[5] });
  if (ph === 6) return cloudScene({ a, t: 1, arrows: 1, chart: sh, player: { text: fmtFixed(playerScore(sh.w[0]), 2) }, overlays: [recipeTable(sh)], caption: CAP[6] });
  const k = kOf(env);
  return cloudScene({ a, t: 1, arrows: 1, chart: sh, keep: k, shadow: { k, p: 1 }, overlays: [keepTable(sh, k)], caption: shadowCaption(k) });
}

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_SHARE = '14.2-p-udzial';
const DEFAULT_SHARE = shownOf(world(makeEnv(DEFAULT_SEED_142, {}))).share[0];

const predictShare: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHARE, title: 'ile niesie pierwsza składowa',
  prompt: `Chmura leży już wzdłuż nowych osi. Rozrzut całości to ${fmtInt(P)}, a dzielą go między siebie ${fmtInt(P)} składowe. **Jaki udział rozrzutu niesie 1. składowa?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Spójrz, jak chmura jest rozciągnięta: czy równo we wszystkich trzech kierunkach?',
    `Gdyby cechy w ogóle nie szły w parze, rozrzut dzieliłby się po równo między składowe. Czy ta chmura jest taka równa?`,
    `Pierwsza składowa jest znacznie dłuższa od pozostałych. udział 1. składowej = rozrzut 1. składowej / rozrzut całości = ${lam3(TRUTH_SHOWN.lam[0])} / ${fmtInt(P)} = ${pct1(TRUTH_SHOWN.share[0])}.`,
  ],
  explanation: `Korelacje skupiają rozrzut w jednym kierunku. Przy niezależnych cechach każda składowa niosłaby ok. ${fmtInt(EQUAL_SHARE)}%, tu pierwsza niesie ponad dwa razy tyle.`,
  reveal: (answer, _state, env) => {
    const sh = SH(env), g = Number(answer), truth = TRUTH_SHOWN.share[0];
    // typ zgodny z rachunkiem jest trafiony, nawet gdy los wypadł inaczej: miarą jest bliższa z dwóch liczb
    const verdict = shareVerdict(g, Math.abs(g - sh.share[0]) < Math.abs(g - truth) ? sh.share[0] : truth);
    const here = `W tym losowaniu ${graczy(N)} wyszło ${pct1(sh.share[0])} (${lam3(sh.lam[0])} / ${fmtInt(P)}).`;
    const comment = Math.abs(g - EQUAL_SHARE) <= 2
      ? 'To podział „trzy cechy, każda po równo”. Tak byłoby przy cechach niezależnych. Tu korelacje skupiają rozrzut w pierwszym kierunku.'
      : verdict === 'trafione' ? `Dobre oko. Cechy idą w parze, więc rozrzut skupia się w jednym kierunku. ${here}`
        : `Cechy idą w parze, więc pierwsza składowa zbiera dużo więcej niż trzecią część rozrzutu. ${here}`;
    return { truthText: `${pct1(truth)} (w tym losowaniu ${pct1(sh.share[0])})`, verdict, comment };
  },
  samples: { correct: Math.round(DEFAULT_SHARE), wrong: Math.round(EQUAL_SHARE) },
};

// ───────────────────────────── kroki ─────────────────────────────

/** Reguła łokcia słownie, z udziałów w tym losowaniu: gdzie jest największy spadek i ile składowych wskazuje. */
export function elbowText(share: readonly number[]): string {
  const [a, b, c] = share, d1 = a - b, d2 = b - c;
  return d1 >= d2
    ? `największy spadek jest między 1. a 2. słupkiem (z ${pct1(a)} do ${pct1(b)}), dalej słupki maleją już powoli (do ${pct1(c)}), więc łokieć wskazuje 1 albo 2 składowe`
    : `między 1. a 2. słupkiem spadek jest mały (z ${pct1(a)} do ${pct1(b)}), a największy między 2. a 3. (do ${pct1(c)}), więc łokieć wskazuje 2 składowe`;
}

const steps: Array<Step<State>> = [
  {
    id: 'chmura', title: 'Trzy cechy, jedna chmura',
    what: (s) => {
      const r = s.corr!.map(c2);
      return `Na scenie stoi ${graczy(N)}. Każdy ma trzy liczby z panelu zaangażowania: sesje w tygodniu, minuty na sesję i liczbę odwiedzonych stref. To trzy [[cecha|cechy]]. Każdą [[standaryzacja|standaryzujemy]] jak w lekcji 14.1: [[wynik z]] = (wartość − średnia) / odchylenie. Przykład: 6 sesji w tygodniu przy średniej 4 i odchyleniu 2 daje wynik z = (6 − 4) / 2 = 1. Jedna kreska na osi to jedno odchylenie.\n\n[[korelacja|Korelacje]] w tym losowaniu: sesje–minuty ${r[0]}, sesje–strefy ${r[1]}, minuty–strefy ${r[2]} (naprawdę ${fmtList(CORR.map((x) => fmtNum(x)), 'i')}). Cechy idą w parze, więc chmura jest wydłużona jak cygaro; linie wokół niej to [[elipsoida rozrzutu]] (lekcja 3.18). Obracaj scenę myszą.`;
    },
    why: `Skoro cechy idą w parze, częściowo powtarzają tę samą informację. Ile jej jest naprawdę, policzymy po kolei, zaczynając w kroku ${stepNo('rozrzut')} od rozrzutu całości.`,
    formulas: () => [{
      result: term('wynik z sesji', 1, '1'),
      expr: ['(', term('sesje w tygodniu', 6, '6'), '−', term('średnia sesji', 4, '4'), ')', '/', term('odchylenie sesji', 2, '2')],
      note: 'Przykład z liczbami Stacji: średnia 4 sesje, odchylenie 2.',
    }],
    apply: (s, env) => ({ ...s, phase: 1, corr: [world(env).sampleCorr[0][1], world(env).sampleCorr[0][2], world(env).sampleCorr[1][2]] }),
    animate: {
      duration: 1.5, lead: 'Gracze wchodzą na scenę.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const sc = view(next, env), n = world(env).pts.length;
        const fade = (i: number): number => 0.8 * ease(Math.min(1, Math.max(0, t * 2 - ((i * 7919) % n) / n)));
        return { ...sc, actors: sc.actors.map((x) => (x.kind === 'blocks' && x.id === 'gracze' ? { ...x, items: x.items.map((it, i) => ({ ...it, opacity: fade(i) })) } : x)) };
      },
    },
  },
  {
    id: 'rozrzut', title: 'Rozrzut całości',
    what: `Rozrzut jednej cechy mierzymy [[wariancja|wariancją]] (variance), czyli średnim kwadratem odległości od średniej. Po standaryzacji każda cecha ma odchylenie 1, więc rozrzut 1; pomarańczowe odcinki na osiach to jedno odchylenie w obie strony. rozrzut całości = rozrzut sesji + rozrzut minut + rozrzut stref = 1 + 1 + 1 = ${fmtInt(P)}.`,
    why: `To „budżet”, który podzielą między siebie nowe kierunki z kroków ${stepNo('dwa-wymiary')} i ${stepNo('obrot')}. Obrót osi go nie zmieni: suma zostanie równa ${fmtInt(P)}.`,
    formulas: () => [{
      result: term('rozrzut całości', P, fmtInt(P), 'rozrzut'),
      expr: GEN.flatMap((g, i) => [...(i ? ['+'] : []), term(`rozrzut ${g}`, 1, '1', 'rozrzut')]),
    }],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'dwa-wymiary', title: 'Najpierw w dwóch wymiarach', controls: ['kat'],
    what: (_s, env) => {
      const d = plane2d(env), f = (deg: number): string => fmtFixed(spread2d(d.pts, deg), 2), r = fmtNum(R2D), l1 = fmtNum(1 + R2D), l2 = fmtNum(1 - R2D);
      return `Zostawmy na chwilę dwie cechy, sesje i minuty, ze związkiem silniejszym niż w panelu: [[korelacja]] ${r}. Przez środek chmury prowadzimy prostą, a każda kulka rzuca na nią cień (prostopadle). Rozrzut cieni zależy od kąta prostej: wzdłuż osi (0° i 90°) wynosi ${f(0)}, tyle co rozrzut jednej cechy; wzdłuż przekątnej (45°) ${f(45)}; prostopadle do niej (135°) tylko ${f(135)}. Suwak „Kąt prostej” obraca prostą ręcznie.\n\nProsta o największym rozrzucie cieni to pierwsza [[składowa główna]] (principal component): nowy kierunek w chmurze cech. Druga składowa jest do niej prostopadła (niebieska przerywana). Dla dwóch cech o korelacji ${r} rozrzuty składowych to 1 + ${r} = ${l1} oraz 1 − ${r} = ${l2}; razem ${l1} + ${l2} = 2, czyli tyle, ile rozrzut całości dwóch cech (1 + 1). udział składowej = jej rozrzut / rozrzut całości = ${l1} / 2 = 90%.`;
    },
    why: `Na płaszczyźnie widać definicję: składowa to kierunek, w którym cienie rozchodzą się najszerzej, a jej udział mówi, ile rozrzutu całości ten kierunek zbiera. W kroku ${stepNo('obrot')} robimy to samo w trzech wymiarach.`,
    formulas: () => {
      const l1 = 1 + R2D, l2 = 1 - R2D, r = term('korelacja', R2D, fmtNum(R2D));
      return [
        { result: term('rozrzut 1. składowej', l1, fmtNum(l1), 'prosta'), expr: ['1', '+', r] },
        { result: term('rozrzut 2. składowej', l2, fmtNum(l2), 'prosta'), expr: ['1', '−', r] },
        { result: term('rozrzut całości', 2, '2'), expr: [term('rozrzut 1. składowej', l1, fmtNum(l1), 'prosta'), '+', term('rozrzut 2. składowej', l2, fmtNum(l2), 'prosta')] },
        { result: term('udział 1. składowej', l1 / 2, `${fmtNum((100 * l1) / 2)}%`, 'prosta'), expr: [term('rozrzut 1. składowej', l1, fmtNum(l1), 'prosta'), '/', term('rozrzut całości', 2, '2')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }),
    animate: {
      duration: 4, lead: 'Obracamy prostą przez środek chmury i patrzymy, jak zmienia się rozrzut jej cieni.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const d = plane2d(env), deg = ease(t) * (180 + katOf(env));
        return planeScene(d, deg, `Kąt prostej ${fmtDeg(deg % 180, 0)}: rozrzut cieni ${fmtFixed(spread2d(d.pts, deg), 2)}.`);
      },
    },
  },
  {
    id: 'obrot', title: 'Obrót chmury',
    what: `W trzech wymiarach są trzy składowe. Pierwsza to kierunek największego rozrzutu, druga to kierunek największego rozrzutu spośród prostopadłych do pierwszej, a trzecia to kierunek, który został. Chmura obraca się tak, żeby pierwsza leżała poziomo, druga pionowo, a trzecia w głąb. Ten obrót to [[analiza składowych głównych]] (principal component analysis, PCA). Wzdłuż trzeciej osi chmura jest najcieńsza: obracaj scenę myszą i zobacz, jak mało miejsca zajmuje w głąb. Rozrzut całości dalej wynosi ${fmtInt(P)}, tylko jest inaczej podzielony między osie.`,
    why: `Nowe osie to stare osie obrócone, więc nic nie znika: odległości między graczami zostają te same. Zmienia się punkt widzenia, z którego da się policzyć, ile rozrzutu leży wzdłuż którego kierunku (krok ${stepNo('osypisko')}).`,
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 3.5, lead: 'Chmura obraca się do nowych osi.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const e = ease(t);
        return cloudScene({ a: world(env), t: e, arrows: Math.min(1, 3 * e), camera: CAM_3D, caption: 'Chmura obraca się do osi składowych.' });
      },
    },
  },
  {
    id: 'osypisko', title: 'Ile niesie każda składowa', predict: predictShare,
    what: (_s, env) => {
      const sh = SH(env), parts = [0, 1, 2].map((i) => `${lam3(sh.lam[i])} / ${fmtInt(P)} = ${pct1(sh.share[i])}`);
      return `Rozrzut wzdłuż trzech składowych w tym losowaniu: ${fmtList(sh.lam.map(lam3), 'i')}. Słupki pod chmurą to [[osypisko]] (scree plot): wysokość słupka to udział składowej w rozrzucie całości. udział składowej = jej rozrzut / rozrzut całości: ${parts[0]}; ${parts[1]}; ${parts[2]}.\n\nNaprawdę, z macierzy korelacji ${fmtList(CORR.map((x) => fmtNum(x)), 'i')}, udziały wynoszą ${fmtList(TRUTH_SHOWN.share.map(pct1), 'i')}. W losowaniu ${graczy(N)} wychodzą nieco inaczej.`;
    },
    why: 'Korelacje skupiają rozrzut w pierwszym kierunku: pierwsza składowa niesie dużo więcej niż jedną trzecią, a trzecia najmniej. Nie masz więc trzech niezależnych informacji, tylko jedną dużą i dwie mniejsze.',
    formulas: (_s, env) => [0, 1, 2].map((i) => shareFormula(SH(env), i)),
    apply: (s, env) => ({ ...s, phase: 5, lam: [...world(env).values] }),
  },
  {
    id: 'przepis', title: 'Przepis składowej: ładunki',
    what: (_s, env) => {
      const sh = SH(env), w = sh.w[0], w2 = sh.w[1], score = playerScore(w);
      const naming = isGeneral(w)
        ? 'Wszystkie wagi są dodatnie i podobne, więc ta składowa to w przybliżeniu średnia trzech cech. Nazywamy ją „ogólnym zaangażowaniem”.'
        : 'Im większa waga, tym mocniej cecha siedzi w składowej. Nazwę trzeba dobrać do cech o największych wagach.';
      const second = isStyle(w2)
        ? `Przepis 2. składowej: ${recipe(w2)} (naprawdę ${truthRecipe(1)}). Strefy mają znak przeciwny niż minuty i sesje, więc ta składowa odróżnia „szeroko, ale krótko” (dużo stref, mało minut) od „długo w jednym miejscu” (mało stref, dużo minut).`
        : `Przepis 2. składowej: ${recipe(w2)} (naprawdę ${truthRecipe(1)}). Znaki wag mówią, które cechy stoją po przeciwnych stronach.`;
      return `Każda składowa ma przepis: ile każdej cechy wziąć. Przepis 1. składowej w tym losowaniu: ${recipe(w)} (naprawdę ${truthRecipe(0)}). wynik gracza na składowej = suma (waga cechy w przepisie × wynik z cechy). Gracz z wynikami z (${PLAYER_Z.map((x) => fmtFixed(x, 1)).join('; ')}) ma na 1. składowej: ${c2(w[0])} × ${fmtFixed(PLAYER_Z[0], 1)} + ${c2(w[1])} × ${fmtFixed(PLAYER_Z[1], 1)} + ${c2(w[2])} × ${fmtFixed(PLAYER_Z[2], 1)} = ${c2(score)}. ${naming}\n\nDruga liczba to [[ładunek]] (loading), czyli korelacja cechy ze składową: ładunek = waga w przepisie × pierwiastek z rozrzutu składowej. Dla sesji w 1. składowej ${c2(w[0])} × ${c2(sh.root[0])} = ${c2(sh.load[0][0])}. Ładunki 1. składowej: ${recipe(sh.load[0])} (naprawdę ${truthLoads(0)}).\n\n${second}`;
    },
    why: 'Składowa to mieszanka wszystkich cech, a jej sens odczytujemy z przepisu: nazwę nadajemy my, PCA jej nie zna. Znak całego przepisu jest umowny (biblioteki bywają odwrotne), liczą się proporcje i różnice znaków.',
    formulas: (_s, env) => {
      const sh = SH(env), w = sh.w[0], z = PLAYER_Z;
      const parts = FEATURES.flatMap((f, j) => [...(j ? ['+'] : []), term(`waga: ${f.label}`, w[j], c2(w[j])), '×', term(`wynik z: ${f.label}`, z[j], fmtFixed(z[j], 1))]);
      return [
        { result: term('wynik gracza na 1. składowej', playerScore(w), c2(playerScore(w)), 'gracz'), expr: parts, note: 'Wynik z pokazanych wag (po dwa miejsca).' },
        { result: term('ładunek: sesje', sh.load[0][0], c2(sh.load[0][0])), expr: [term('waga: sesje', w[0], c2(w[0])), '×', term('pierwiastek z rozrzutu 1. składowej', sh.root[0], c2(sh.root[0]))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'ile', title: 'Ile składowych zostawić', controls: ['k'],
    what: (_s, env) => {
      const sh = SH(env), k = kOf(env);
      const elbow = elbowText(sh.share);
      const at80 = sh.cum.findIndex((x) => x >= 80) + 1;
      return `Zostawiamy tylko ${zostaw(k)}: cień każdego gracza to jego współrzędne na zostawionych osiach, reszta idzie w zero. Odcinki łączą wybranych graczy z ich cieniami; im krótsze, tym mniej gubimy. Suwak „Liczba składowych” ustawia k, teraz k = ${k}.\n\nZachowany rozrzut: jedna składowa ${lam3(sh.lam[0])} / ${fmtInt(P)} = ${pct1(sh.cum[0])}; dwie ${lam3(sh.lam[0])} + ${lam3(sh.lam[1])} = ${lam3(sh.cumLam[1])}, a ${lam3(sh.cumLam[1])} / ${fmtInt(P)} = ${pct1(sh.cum[1])}; trzy ${fmtInt(P)} / ${fmtInt(P)} = 100%. Naprawdę: ${pct1(TRUTH_SHOWN.cum[0])}, ${pct1(TRUTH_SHOWN.cum[1])} i 100%.\n\nTrzy reguły wyboru. Pierwsza to [[łokieć]] osypiska: ${elbow}. Druga to próg narastającego udziału, na przykład 80%: przekraczamy go dopiero przy k = ${at80}. Trzecia: zostawiamy składowe, które da się nazwać z przepisu.`;
    },
    why: 'Redukcja wymiaru to świadoma wymiana: prostszy opis za utratę części rozrzutu. Tabela pokazuje cenę każdego wyboru, a wybór zależy od tego, do czego opis ma służyć.',
    formulas: (_s, env) => keepFormulas(env),
    apply: (s) => ({ ...s, phase: 7 }),
    animate: {
      duration: 2.5, lead: 'Kulki rzucają cienie na osie zostawionych składowych.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const sh = SH(env), k = kOf(env);
        return cloudScene({ a: world(env), t: 1, arrows: 1, chart: sh, keep: k, shadow: { k, p: ease(t) }, overlays: [keepTable(sh, k)], caption: shadowCaption(k) });
      },
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['k'],
    what: (_s, env) => {
      const sh = SH(env);
      return `Odpowiedź dla szefa. Jeden wskaźnik zaangażowania, czyli 1. składowa, zachowuje ${pct1(sh.share[0])} rozrzutu trzech cech (naprawdę ${pct1(TRUTH_SHOWN.share[0])}), więc nadaje się do rankingu i wykresów. Traci informację o stylu gry: niesie ją 2. składowa, ${pct1(sh.share[1])} rozrzutu. Gdy styl ma znaczenie, na przykład przy segmentacji z lekcji 14.1, zostawiamy dwie składowe (${pct1(sh.cum[1])}).\n\nUwaga: to, że składowa niesie dużo rozrzutu, nie znaczy, że przewiduje odejście gracza. PCA nie widzi żadnego wyniku, tylko same cechy (pułapka 2).`;
    },
    why: 'Decyzja z pytania: jeden wskaźnik do rankingu, dwie składowe, gdy liczy się styl gry. O tym, czy wskaźnik przewiduje coś ważnego, rozstrzyga dopiero model z wynikiem (lekcja 14.11), nie sam rozrzut.',
    formulas: (_s, env) => keepFormulas(env),
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.2', title: 'Trzy liczby o zaangażowaniu gracza — czy to naprawdę trzy różne informacje?', part: 14, level: 'pogłębienie', requires: ['14.1', '1.10', '3.18'],
  defaultSeed: DEFAULT_SEED_142,
  question: `Panel zaangażowania pokazuje dla każdego gracza trzy liczby: sesje w tygodniu, minuty na sesję i liczbę odwiedzonych stref. Korelacje między nimi: ${fmtNum(CORR[0])} (sesje–minuty), ${fmtNum(CORR[1])} (sesje–strefy) i ${fmtNum(CORR[2])} (minuty–strefy). Szef pyta, czy panel można zastąpić jednym „wskaźnikiem zaangażowania” i ile informacji się przy tym zgubi.`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
