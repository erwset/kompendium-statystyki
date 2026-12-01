import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import type { ConfusionMatrix } from '../../stats/predict';
import { BASE_COSTS, BONUS, LOSS, POP_N, T_COST, T_LIB, accuracyOf, anchors, cmPop, costOf, drawPop, drawShiftedPop, precisionOf, recallOf, type Pop } from './model';
import { costState, costView, ratioReadout, type SandboxState } from './sandbox';
import { buildScene, fmtT, fmtZl } from './scene';

const A = anchors();
const NOBODY = Infinity;

// ───────────── 1: trafność ─────────────
interface S1 { base: SandboxState; nobody: boolean; cm: ConfusionMatrix }
const demo1: Demo<S1> = {
  params: [{ id: 'nikomu', label: '„Model” nikomu', kind: 'toggle', default: false, help: `Wyłączony: próg ${fmtT(T_COST)}.` }],
  init: (env) => {
    const base = costState(env, BASE_COSTS, POP_N, false, T_COST), nobody = env.params.nikomu === true;
    return { base, nobody, cm: nobody ? cmPop(base.pop, NOBODY) : base.mats[base.k] };
  },
  view: (s) => (s.nobody
    ? buildScene({ pop: { pop: s.base.pop, threshold: null }, threshold: NOBODY, handle: 'nikomu', table: s.cm, cost: { curve: s.base.curve } })
    : costView(s.base)),
  readouts: (s): Readout[] => [
    { ...ratioReadout('trafność', accuracyOf(s.cm)), strong: true },
    ratioReadout('czułość', recallOf(s.cm)),
    { label: 'koszt łączny', text: fmtZl(costOf(s.cm)), value: costOf(s.cm), tag: 'koszt' },
  ],
};

// ───────────── 2: próg 0,5 ─────────────
interface S2 { base: SandboxState }
const OPTS2 = [{ value: 'lib', label: `próg ${fmtT(T_LIB)}` }, { value: 'rachunek', label: `próg ${fmtT(T_COST)}` }, { value: 'wszystkim', label: 'wszystkim' }];
const T2: Record<string, number> = { lib: T_LIB, rachunek: T_COST, wszystkim: 0 };
const demo2: Demo<S2> = {
  params: [{ id: 'wariant', label: 'Decyzja', kind: 'choice', default: 'lib', options: OPTS2 }],
  init: (env) => ({ base: costState(env, BASE_COSTS, POP_N, false, T2[String(env.params.wariant)] ?? T_LIB) }),
  view: (s) => costView(s.base),
  readouts: (s): Readout[] => {
    const n = s.base.pop.n, c = costOf(s.base.mats[s.base.k]);
    return [
      { label: 'koszt na gracza', text: `${fmtFixed(c / n, 2)} zł`, value: c / n, strong: true, tag: 'koszt' },
      { label: 'bonus wszystkim', text: `${fmtFixed(s.base.curve.all / n, 2)} zł`, value: s.base.curve.all / n },
      { label: 'najtańszy próg na tych danych', text: fmtT(s.base.curve.best), value: s.base.curve.best, tag: 'minimum' },
    ];
  },
};

// ───────────── 3: precyzja w innym regionie ─────────────
interface S3 { pop: Pop; cm: ConfusionMatrix }
const SHARES = [0.2, 0.1, 0.05];
export const REGION_SHARE = 0.05;
const demo3: Demo<S3> = {
  params: [{ id: 'udzial', label: 'Udział odchodzących', kind: 'choice', default: 'stacja', options: [{ value: 'stacja', label: 'jak w Stacji' }, ...SHARES.map((v) => ({ value: String(v), label: fmtPct(v) }))] }],
  init: (env: Env) => {
    const share = env.params.udzial === 'stacja' || env.params.udzial === undefined ? 0 : Number(env.params.udzial);
    const pop = share > 0 ? drawShiftedPop(env, share) : drawPop(env);
    return { pop, cm: cmPop(pop, T_COST) };
  },
  view: (s) => buildScene({ pop: { pop: s.pop, threshold: T_COST }, threshold: T_COST, table: s.cm }),
  readouts: (s): Readout[] => [
    { label: 'odchodzi w tym losowaniu', text: fmtPct((s.cm.tp + s.cm.fn) / s.pop.n), value: (s.cm.tp + s.cm.fn) / s.pop.n },
    { ...ratioReadout('precyzja', precisionOf(s.cm)), strong: true },
    ratioReadout('czułość', recallOf(s.cm)),
  ],
};
const R = A.regionAt(REGION_SHARE, T_COST);

export const traps: Trap[] = [
  {
    id: 'trafnosc-nikomu', title: 'Trafność, którą ma każdy',
    claim: `„Model ma trafność ${fmtPct(1 - A.churnShare)} — nieźle”.`,
    body: `[[trafność]] liczy, jaka część decyzji była dobra. Tyle samo ma „model”, który mówi „nikt nie odejdzie”: w Stacji zostaje ok. ${fmtPct(1 - A.churnShare)} graczy, a przy każdym z nich „nikomu” ma rację. Trafność nagradza zgadywanie większej grupy. Taki „model” ma czułość 0 i najwyższy koszt: ok. ${fmtFixed(A.costNone, 2)} zł na gracza wobec ${fmtFixed(A.costAt(T_COST), 2)} zł przy progu ${fmtT(T_COST)} (koszt oczekiwany, bez losowania odejść). Model oceniaj kosztem decyzji albo miarami, które nie zależą od progu.`,
    watch: 'Włącz „model” nikomu i porównaj trafność, czułość i koszt z progiem z rachunku.',
    demo: demo1,
    fix: { lessonId: '14.12', text: 'krzywa ROC i AUC' },
  },
  {
    id: 'prog-domyslny', title: `Próg ${fmtT(T_LIB)} z biblioteki`,
    claim: `„Próg zostawiamy na ${fmtT(T_LIB)} — tak jest domyślnie w bibliotece”.`,
    body: `${fmtT(T_LIB)} jest najtańsze tylko wtedy, gdy obie pomyłki kosztują tyle samo. Tu przeoczenie kosztuje ${fmtInt(LOSS)} zł, a zbędny bonus ${fmtInt(BONUS)} zł — ${krotnie(LOSS / BONUS)} mniej. Przy progu ${fmtT(T_LIB)} koszt oczekiwany to ok. ${fmtFixed(A.costAt(T_LIB), 2)} zł na gracza, ${A.costAt(T_LIB) > A.costAll ? 'więcej niż' : 'prawie tyle co'} bonus dla wszystkich (${fmtFixed(A.costAll, 2)} zł); próg ${fmtT(T_COST)} daje ok. ${fmtFixed(A.costAt(T_COST), 2)} zł.`,
    watch: `Przełączaj decyzje i porównuj koszt na gracza. Na ${fmtInt(POP_N)} graczach koszt skacze z ziarnem o kilkadziesiąt groszy. Liczby z treści (${fmtFixed(A.costAt(T_LIB), 2)} / ${fmtFixed(A.costAll, 2)} / ${fmtFixed(A.costAt(T_COST), 2)} zł) to koszt oczekiwany, czyli średnia po wielu losowaniach.`,
    demo: demo2,
    fix: { lessonId: '2.9', text: 'wartość oczekiwana' },
  },
  {
    id: 'precyzja-region', title: 'Precyzja zależy od częstości bazowej',
    claim: `„Precyzja ${fmtPct(A.precisionAt(T_COST))} — przeniesiemy ten model do graczy z nowego regionu”.`,
    body: `Precyzja to [[wartość predykcyjna dodatnia]], a ta zależy od [[częstość bazowa|częstości bazowej]]. Ten sam model (te same wyniki, ten sam próg ${fmtT(T_COST)}) w regionie, gdzie odchodzi ${fmtPct(REGION_SHARE)} zamiast ${fmtPct(A.churnShare)} graczy, ma precyzję ok. ${fmtFixed(R.precision, 2)} zamiast ${fmtFixed(A.precisionAt(T_COST), 2)}. Czułość zmienia się mało (ok. ${fmtFixed(R.recall, 2)} zamiast ${fmtFixed(A.recallAt(T_COST), 2)}). Jak z alarmem w lekcji 2.7: rzadszy problem — więcej fałszywych alarmów wśród wskazanych. Szanse modelu przestają też znaczyć to, co mówią, więc i próg trzeba policzyć od nowa.`,
    watch: 'Zmieniaj udział odchodzących: patrz, jak precyzja spada, a czułość stoi prawie w miejscu.',
    demo: demo3,
    fix: { lessonId: '2.7', text: 'częstość bazowa i wartość predykcyjna' },
  },
];
