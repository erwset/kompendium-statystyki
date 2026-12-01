/**
 * Lekcja 5.18 — Rozmiar woksela i problem zmiennej jednostki.
 * Stan = faza + świat (tło i skupisko A) + B (najgorętszy woksel 0,5 m z dala od A). Mapy liczone w `view`.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import { countInVoxels } from '../../world';
import {
  A_CENTER, A_COUNT, A_RADIUS, BG_COUNT, BIG, B_TARGET, DEFAULT_SEED_X, DURABILITY, K_PRED, LAYER_DIMS, MID, SMALL, VOLUME,
  type MapStats, type Setting, type World,
  allPoints, bgPerM3, bgVoxelsAtLeast, drawWorld, edgeStats, findB, fullVoxels, gridOf, isHot, mapStats, meanPerVoxel, predVerdict, probAtLeast, probMaxAtLeast, stepNo,
} from './model';
import { avg, m, przyciec, przycieciami, sceneOf, term, wokselach, wokseli, wokseliGen } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  w: World;
  bCount: number;
  bPts: Vec3[];
}

const setup = (env: Env): State => {
  const w = drawWorld(env);
  const b = findB(w);
  return { phase: 0, w, bCount: b.count, bPts: b.pts };
};

const at = (s: State, set: Setting): MapStats => mapStats(s.w, s.bPts, set);
const S0 = (size: number): Setting => ({ size, sx: 0, sz: 0 });
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const ratioToMean = (s: State): number => s.bCount / meanPerVoxel(SMALL);

/** Osiem wokseli 0,5 m wokół środka A: suma przycięć. */
function aEight(s: State): number {
  const g = gridOf(SMALL);
  const c = countInVoxels(g, allPoints(s.w));
  const q = SMALL / 2;
  let sum = 0;
  for (const dx of [-q, q]) for (const dy of [-q, q]) for (const dz of [-q, q]) {
    const p: Vec3 = [A_CENTER[0] + dx, A_CENTER[1] + dy, A_CENTER[2] + dz];
    const v = Math.floor((p[0] - g.origin[0]) / SMALL) + g.dims[0] * (Math.floor((p[1] - g.origin[1]) / SMALL) + g.dims[1] * Math.floor((p[2] - g.origin[2]) / SMALL));
    sum += c[v];
  }
  return sum;
}

const hotWord = (ms: MapStats, count: number): string => (isHot(count, ms.tmax) ? 'więcej niż typowe maksimum' : 'nie więcej niż typowe maksimum');
const settingText = (st: Setting): string => (st.sx === 0 && st.sz === 0 ? `${m(st.size)}, bez przesunięcia` : `${m(st.size)}, przesunięcie ${m(st.sx)} w x i z`);

function durabilityTable(s: State): OverlaySpec {
  return {
    kind: 'table', id: 'trwalosc', title: 'Test trwałości: najgorętszy woksel w miejscu A i B', placement: 'corner',
    columns: ['typowe maksimum (95%)', 'A', 'B'],
    rows: DURABILITY.map((st) => {
      const ms = at(s, st);
      return { header: settingText(st), cells: [
        { text: `${fmtInt(ms.tmax.median)} (${fmtInt(ms.tmax.q95)})` },
        { text: fmtInt(ms.a.count), tag: 'A', strong: isHot(ms.a.count, ms.tmax) },
        { text: fmtInt(ms.b.count), tag: 'B', strong: isHot(ms.b.count, ms.tmax) },
      ] };
    }),
  };
}

const capMap = (ms: MapStats): string => `Woksele ${m(ms.setting.size)}${ms.setting.sx || ms.setting.sz ? `, przesunięcie ${m(ms.setting.sx)} w x i ${m(ms.setting.sz)} w z` : ''}: typowe maksimum tła ${fmtInt(ms.tmax.median)} (95%: ${fmtInt(ms.tmax.q95)}). A: ${fmtInt(ms.a.count)}, B: ${fmtInt(ms.b.count)}. Obwódka = ponad typowym maksimum.`;

function view(s: State, env: Env): SceneSpec {
  const top = env.params.gora === true;
  const base = { w: s.w, bPts: s.bPts, top };
  switch (s.phase) {
    case 0:
    case 1:
      return sceneOf({ ...base, map: null, marks: s.phase === 1, caption: 'Każda niebieska kropka to jedno przycięcie z tygodnia w warstwie od podłogi do 2 m.' });
    case 2: { const ms = at(s, S0(SMALL)); return sceneOf({ ...base, map: ms, caption: `${capMap(ms)} Krycie woksela = liczba / średnia.` }); }
    case 3: { const ms = at(s, S0(num(env.params.rozmiar, MID))); return sceneOf({ ...base, map: ms, caption: capMap(ms) }); }
    case 4: { const sh = num(env.params.przesuniecie, MID / 2); const ms = at(s, { size: MID, sx: sh, sz: sh }); return sceneOf({ ...base, map: ms, caption: capMap(ms) }); }
    case 5: { const ms = at(s, S0(BIG)); return sceneOf({ ...base, map: ms, caption: capMap(ms) }); }
    case 6: {
      const corr = env.params.poprawka === true;
      const ms = at(s, { size: MID, sx: MID / 2, sz: MID / 2 });
      return sceneOf({ ...base, map: ms, correction: corr, caption: corr ? 'Z poprawką: krycie = gęstość (przycięcia / objętość wewnątrz) / średnia. Brzegi wyglądają jak środek.' : 'Bez poprawki: woksele przy ścianach są w części poza warstwą, więc wyglądają „zimno”.' });
    }
    case 7: return sceneOf({ ...base, map: at(s, S0(SMALL)), overlay: durabilityTable(s), caption: 'Tabela: pogrubione = ponad typowym maksimum tła przy tym ustawieniu.' });
    default: { const ms = at(s, S0(MID)); return sceneOf({ ...base, map: ms, truth: true, caption: `Szara kula to prawda: ${przyciec(A_COUNT)} skupiska A w promieniu ${m(A_RADIUS)}. ${capMap(ms)}` }); }
  }
}

// ───────────────────────────── predykcja kroku 2 ─────────────────────────────

export const PREDICT_K = '5.18-p-tlo';
const EXP_K = fullVoxels(SMALL) * probAtLeast(K_PRED, meanPerVoxel(SMALL));
const predictK: PredictTask = {
  kind: 'predykcja', id: PREDICT_K, title: 'Ile „gorących” wokseli da samo tło',
  prompt: `Wyobraź sobie tę samą warstwę z samym tłem, bez żadnego skupiska: średnio ${avg(meanPerVoxel(SMALL))} przycięcia na woksel ${m(SMALL)}, ${wokseli(fullVoxels(SMALL))}. **Ile wokseli z co najmniej ${fmtInt(K_PRED)} przycięciami da sam przypadek?**`,
  input: { type: 'choice', options: [
    { id: 'zero', text: 'żadnego' },
    { id: 'jeden', text: 'dokładnie jeden' },
    { id: 'kilka', text: 'kilka (od 2 do 9)' },
  ] },
  hints: [
    'Jeden woksel rzadko dostaje tyle przycięć, ale wokseli jest bardzo dużo.',
    `Szansa, że jeden woksel ma co najmniej ${fmtInt(K_PRED)} przy średniej ${avg(meanPerVoxel(SMALL))}, wynosi ok. ${fmtFixed(probAtLeast(K_PRED, meanPerVoxel(SMALL)), 5)}.`,
    `oczekiwana liczba = liczba wokseli × szansa = ${fmtInt(fullVoxels(SMALL))} × ${fmtFixed(probAtLeast(K_PRED, meanPerVoxel(SMALL)), 5)} = ${fmtFixed(EXP_K, 1)}`,
  ],
  explanation: `Rzadkie zdarzenie powtórzone w ${fmtInt(fullVoxels(SMALL))} wokselach przestaje być rzadkie: średnio ${fmtFixed(EXP_K, 1)} woksela z co najmniej ${fmtInt(K_PRED)} przycięciami, choć to sam przypadek.`,
  reveal: (answer, state) => {
    const st = state as State;
    const v = predVerdict(String(answer));
    const here = bgVoxelsAtLeast(st.w);
    return {
      truthText: `średnio ${fmtFixed(EXP_K, 1)} woksela (w tym losowaniu samo tło dało ${wokseli(here)})`,
      verdict: v,
      comment: v === 'trafione'
        ? `Tak: ${fmtInt(fullVoxels(SMALL))} × ${fmtFixed(probAtLeast(K_PRED, meanPerVoxel(SMALL)), 5)} = ${fmtFixed(EXP_K, 1)}, czyli zwykle kilka. Pojedyncze losowanie może dać mniej albo więcej.`
        : v === 'blisko'
          ? `Dobry kierunek: przypadek takie woksele daje. Rachunek mówi jednak średnio ${fmtFixed(EXP_K, 1)}, czyli zwykle kilka.`
          : `Przy ${wokselach(fullVoxels(SMALL))} rzadkie zdarzenie i tak się trafia: średnio ${krotnie(EXP_K)}. Sam przypadek nie daje płaskiej mapy.`,
    };
  },
  samples: { correct: 'kilka', wrong: 'zero' },
};

// ───────────────────────────── wzory ─────────────────────────────

function meanFormula(size: number): LiveFormula {
  const mean = meanPerVoxel(size);
  return { result: term('średnio w wokselu', mean, avg(mean), 'mapa'), expr: [term('tło na m³', bgPerM3(), fmtNum(bgPerM3())), '×', term('objętość woksela (m³)', size ** 3, avg(size ** 3))] };
}

function maxFormula(k: number): LiveFormula {
  const mean = meanPerVoxel(SMALL), n = fullVoxels(SMALL), cdf = 1 - probAtLeast(k, mean);
  return {
    result: term(`szansa, że największy woksel ma co najmniej ${fmtInt(k)}`, probMaxAtLeast(k, mean, n), fmtFixed(probMaxAtLeast(k, mean, n), 3)),
    expr: ['1 −', '(', term(`szansa, że woksel ma najwyżej ${fmtInt(k - 1)}`, cdf, fmtFixed(cdf, 6)), ')', 'do potęgi', '(', term('liczba wokseli', n, fmtInt(n)), ')'],
    note: `Potęga, bo wszystkie ${fmtCount(n, 'woksel', 'woksele', 'wokseli')} naraz muszą mieć najwyżej ${fmtInt(k - 1)}: mnożymy ${fmtFixed(cdf, 6)} przez siebie ${fmtInt(n)} razy. Tak liczymy typowe maksimum tła: największą liczbę, jaką da sam przypadek w którymś z wokseli.`,
  };
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'zdarzenia', title: 'Zdarzenia w przestrzeni', controls: ['gora'],
    what: (s) => `Na scenie ${przyciec(s.w.bg.length + s.w.a.length)} z tygodnia w warstwie Areny od podłogi do ${m(LAYER_DIMS[1])}: ${fmtInt(LAYER_DIMS[0])} × ${fmtInt(LAYER_DIMS[1])} × ${fmtInt(LAYER_DIMS[2])} = ${fmtInt(VOLUME)} m³. Z wcześniejszych tygodni wiemy, że samo tło (przycięcia rozsiane czystym przypadkiem) daje średnio ${fmtNum(bgPerM3())} na m³. Szukamy [[gorący punkt|gorących punktów]] (hotspot): miejsc, gdzie przycięć jest wyraźnie więcej, niż dałby czysty przypadek. Litery A i B to dwa miejsca, które świecą na mapie zespołu.`,
    why: 'Z chmury kropek na oko nic pewnego nie wyczytamy. Żeby znaleźć miejsca problemów, liczymy przycięcia w komórkach — jak w histogramie, tylko w trzech wymiarach. Kolejne kroki pokażą, że wynik zależy od tego, jak te komórki narysujemy.',
    formulas: (s) => [{ result: term('przycięć na m³ w tym tygodniu', (s.w.bg.length + s.w.a.length) / VOLUME, fmtFixed((s.w.bg.length + s.w.a.length) / VOLUME, 2)), expr: [term('liczba przycięć', s.w.bg.length + s.w.a.length, fmtInt(s.w.bg.length + s.w.a.length), 'zdarzenia'), '/', term('objętość warstwy (m³)', VOLUME, fmtInt(VOLUME))], note: `Nieco więcej niż ${fmtNum(bgPerM3())} z tła — ale nadwyżka nie mówi, gdzie leży.` }],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'male', title: `Woksele ${m(SMALL)}`, controls: ['gora'], predict: predictK,
    what: (s) => {
      const g = gridOf(SMALL), ms = at(s, S0(SMALL)), mean = meanPerVoxel(SMALL);
      const b = s.bCount >= B_TARGET
        ? `B: jeden woksel z ${przycieciami(s.bCount)}, czyli ${fmtInt(s.bCount)} / ${avg(mean)} = ${fmtNum(ratioToMean(s), 1)} razy więcej niż średnio.`
        : `Tym razem tło nie dało z dala od A woksela z ${przycieciami(B_TARGET)}; najgorętszy, B, ma ${fmtInt(s.bCount)} (typowo tło daje ${fmtInt(ms.tmax.median)}).`;
      return `Dzielimy warstwę na [[woksel|woksele]] ${m(SMALL)}: ${fmtInt(g.dims[0])} × ${fmtInt(g.dims[1])} × ${fmtInt(g.dims[2])} = ${fmtInt(g.count)}. Średnio w wokselu = ${fmtNum(bgPerM3())} na m³ × ${avg(SMALL ** 3)} m³ = ${avg(mean)}. Woksel jest tym mocniej zabarwiony, im więcej ma przycięć względem średniej. ${b} A: osiem sąsiednich wokseli, razem ${przyciec(aEight(s))}, najgorętszy ma ${fmtInt(ms.a.count)}.\n\nPorównujemy nie ze średnią, tylko z typowym maksimum tła: największą liczbą, jaką da sam przypadek w którymś z ${wokseliGen(g.count)}. W co najmniej połowie powtórzeń samego tła największy woksel ma najwyżej ${fmtInt(ms.tmax.median)} — to typowe maksimum; w 95% powtórzeń najwyżej ${fmtInt(ms.tmax.q95)}. Obwódka oznacza woksel ponad typowym maksimum (${fmtInt(ms.tmax.median)}): B ${s.bCount > ms.tmax.median ? 'ją ma' : 'jej nie ma'}.`;
    },
    why: `Przy małych wokselach średnia jest malutka, a wokseli bardzo dużo — czysty przypadek sam produkuje „gorące punkty” (jak w lekcji 3.6). Stosunek do średniej rośnie, gdy woksel maleje, więc nic nie mówi. W kroku ${stepNo('metr')} sprawdzimy, co zostanie przy większym wokselu.`,
    formulas: (s) => [meanFormula(SMALL), maxFormula(Math.max(s.bCount, 1))],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'metr', title: `Woksele ${m(MID)}`, controls: ['rozmiar', 'gora'],
    what: (s) => {
      const ms = at(s, S0(MID)), small = meanPerVoxel(SMALL), k = (MID / SMALL) ** 3 - 1;
      const exp = s.bCount + k * small;
      return `Woksel ${m(MID)}: średnio ${fmtNum(bgPerM3())} × ${fmtInt(MID ** 3)} = ${avg(meanPerVoxel(MID))} w wokselu, ${wokseli(ms.grid.count)}, typowe maksimum tła ${fmtInt(ms.tmax.median)} (95%: ${fmtInt(ms.tmax.q95)}). B leży w jednym wokselu ${m(MID)} razem z ${fmtInt(k)} małymi sąsiadami, więc spodziewamy się tam ${fmtInt(s.bCount)} + ${fmtInt(k)} × ${avg(small)} = ${fmtNum(exp, 2)}. W tym losowaniu ten woksel ma ${fmtInt(ms.b.count)} — ${hotWord(ms, ms.b.count)}${isHot(ms.b.count, ms.tmax) ? '' : s.bCount > at(s, S0(SMALL)).tmax.median ? ', B gaśnie' : ', B dalej nie wychodzi ponad typowe maksimum'}. A: granice x = ${fmtInt(A_CENTER[0])} i z = ${fmtInt(A_CENTER[2])} tną kulę na 4 woksele; najgorętszy ma ${fmtInt(ms.a.count)} — ${hotWord(ms, ms.a.count)}.`;
    },
    why: 'Większy woksel uśrednia szum: przypadkowy rekord, jak kilka przycięć w B, ginie wśród zwykłych wokseli, a skupisko A wciąż wystaje ponad typowe maksimum. Nie bez końca: przy bardzo dużym wokselu tło dokłada tyle, że i skupisko przestaje wystawać. A wciąż świeci, ale słabiej, niż mógłby — siatka podzieliła go na części. Suwakiem „Rozmiar woksela” porównaj trzy rozmiary.',
    formulas: () => [meanFormula(MID)],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'przesuniecie', title: 'Przesunięcie siatki', controls: ['przesuniecie', 'gora'],
    what: (s) => {
      const m0 = at(s, S0(MID)), m1 = at(s, { size: MID, sx: MID / 2, sz: MID / 2 });
      return `Przesuwamy siatkę ${m(MID)} o ${m(MID / 2)} w x i z. Granice leżą teraz w x = ${fmtNum(A_CENTER[0] - MID / 2)} i ${fmtNum(A_CENTER[0] + MID / 2)} oraz z = ${fmtNum(A_CENTER[2] - MID / 2)} i ${fmtNum(A_CENTER[2] + MID / 2)}, więc kula A (promień ${m(A_RADIUS)}) mieści się w jednym wokselu: ${fmtInt(m1.a.count)} zamiast ${fmtInt(m0.a.count)}. To [[problem zmiennej jednostki]] (modifiable areal unit problem, MAUP): wynik mapy zależy od tego, gdzie i jak duże narysujemy komórki. Suwak „Przesunięcie siatki” pokazuje pozostałe położenia.`;
    },
    why: 'Ten sam świat i ten sam rozmiar woksela dają zupełnie inny obraz. Jedna mapa to jedno z wielu możliwych cięć — wniosek musi przetrwać kilka z nich.',
    formulas: (s) => {
      const m0 = at(s, S0(MID)), m1 = at(s, { size: MID, sx: MID / 2, sz: MID / 2 });
      return [{ result: term('ile razy więcej w miejscu A po przesunięciu', m1.a.count / m0.a.count, fmtFixed(m1.a.count / m0.a.count, 2), 'A'), expr: [term('A po przesunięciu', m1.a.count, fmtInt(m1.a.count), 'A'), '/', term('A bez przesunięcia', m0.a.count, fmtInt(m0.a.count), 'A')] }];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'duze', title: `Woksele ${m(BIG)}`, controls: ['gora'],
    what: (s) => {
      const m0 = at(s, S0(BIG)), mx = at(s, { size: BIG, sx: BIG / 2, sz: 0 }), mxz = at(s, { size: BIG, sx: BIG / 2, sz: BIG / 2 });
      const hot = isHot(m0.a.count, m0.tmax) && isHot(mx.a.count, mx.tmax);
      return `Woksel ${fmtInt(BIG)} × ${fmtInt(BIG)} × ${fmtInt(BIG)} m: średnio ${fmtNum(bgPerM3())} × ${fmtInt(BIG ** 3)} = ${avg(meanPerVoxel(BIG))}, ${wokseli(m0.grid.count)}, typowe maksimum tła ${fmtInt(m0.tmax.median)} (95%: ${fmtInt(m0.tmax.q95)}). A bez przesunięcia: granica x = ${fmtInt(A_CENTER[0])} dzieli kulę na dwa woksele, najgorętszy ma ${fmtInt(m0.a.count)}. Przesunięcie o ${m(BIG / 2)} tylko w x: cała kula w jednym wokselu, ${fmtInt(mx.a.count)}. Przesunięcie o ${m(BIG / 2)} w x i z: granica z = ${fmtInt(A_CENTER[2])} znów tnie kulę, ${fmtInt(mxz.a.count)}. ${hot ? 'A nadal świeci.' : 'A tym razem nie zawsze wychodzi ponad typowe maksimum.'} Ale woksel ma ${m(BIG)} boku, więc miejsce problemu znamy z dokładnością do ${m(BIG)}.`;
    },
    why: 'Duży woksel zaciera szczegóły: tłumi szum, ale rozmywa miejsce. Rozmiar woksela to kompromis między szumem a ostrością.',
    formulas: () => [meanFormula(BIG)],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'brzeg', title: 'Efekt brzegu', controls: ['poprawka', 'gora'],
    what: (s) => {
      const [full, half, quarter] = edgeStats(s.w);
      return `Siatka ${m(MID)} przesunięta o ${m(MID / 2)} w x i z: woksele przy ścianach są w połowie poza warstwą, a w narożnikach — w trzech czwartych. Taki woksel ma średnio ${fmtNum(bgPerM3())} × ${fmtNum(half.frac)} = ${fmtNum(bgPerM3() * half.frac)} ${bgPerM3() * half.frac === 1 ? 'przycięcie' : 'przycięcia'} tła, a nie ${fmtNum(bgPerM3())}. W tym losowaniu tło daje średnio: pełne woksele ${fmtFixed(full.mean, 2)}, połówkowe ${fmtFixed(half.mean, 2)}, narożne ${fmtFixed(quarter.mean, 3)}. Poprawka: gęstość = przycięcia w wokselu / objętość woksela wewnątrz strefy. To [[efekt brzegu]] (edge effect). Przełącznik „Poprawka na brzeg” ją włącza.`;
    },
    why: 'Bez poprawki przy każdej ścianie mapa kłamie w dół: brzegi wyglądają „zimno”, bo część woksela leży poza strefą, nie dlatego, że tam bezpieczniej.',
    formulas: (s) => {
      const half = edgeStats(s.w)[1];
      const shown = Number(fmtFixed(half.mean, 2).replace(',', '.'));
      return [{ result: term('gęstość w połówkowym wokselu (na m³)', shown / half.frac, fmtFixed(shown / half.frac, 2), 'mapa'), expr: [term('średnio przycięć tła w połówkowym wokselu', shown, fmtFixed(half.mean, 2)), '/', term('objętość wewnątrz (m³)', half.frac, fmtNum(half.frac))], note: `Porównaj z tłem w środku warstwy: ${fmtNum(bgPerM3())} na m³.` }];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'trwalosc', title: 'Test trwałości', controls: ['gora'],
    what: (s) => {
      const st = DURABILITY.map((x) => at(s, x));
      const aN = st.filter((x) => isHot(x.a.count, x.tmax)).length;
      const bOn = st.filter((x) => isHot(x.b.count, x.tmax)).map((x) => settingText(x.setting));
      const bText = bOn.length ? `B — w ${fmtInt(bOn.length)} z nich (${fmtList(bOn)})` : 'B — w żadnym';
      return `Zbieramy ${fmtInt(DURABILITY.length)} map: rozmiar ${fmtList([SMALL, MID, BIG].map(m))} × bez przesunięcia albo z przesunięciem o pół woksela w x i z. W każdej bierzemy najgorętszy woksel w miejscu A i w miejscu B i porównujemy z typowym maksimum tła przy tym rozmiarze. A wychodzi ponad typowe maksimum w ${fmtInt(aN)} z ${fmtInt(DURABILITY.length)} ustawień, ${bText}.`;
    },
    why: 'Prawdziwe skupisko przetrwa zmianę jednostki, szum — nie. Gorący punkt, który świeci tylko w jednym cięciu siatki, jest dziełem siatki.',
    formulas: (s) => {
      const st = DURABILITY.map((x) => at(s, x));
      const worst = st.reduce((a, b) => (b.a.count - b.tmax.median < a.a.count - a.tmax.median ? b : a));
      return [{ result: term('najmniejszy zapas A ponad typowym maksimum', worst.a.count - worst.tmax.median, fmtInt(worst.a.count - worst.tmax.median), 'A'), expr: [term(`A przy ${settingText(worst.setting)}`, worst.a.count, fmtInt(worst.a.count), 'A'), '−', term('typowe maksimum tła', worst.tmax.median, fmtInt(worst.tmax.median))], note: 'Nawet w najgorszym cięciu siatki A zostaje ponad tym, co daje sam przypadek, gdy zapas jest dodatni.' }];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['gora'],
    what: (s) => {
      const p = probMaxAtLeast(s.bCount, meanPerVoxel(SMALL), fullVoxels(SMALL));
      const bOn = DURABILITY.filter((x) => isHot(at(s, x).b.count, at(s, x).tmax)).length;
      const often = p < 0.5 ? `, czyli mniej więcej w jednej mapie na ${fmtInt(Math.round(1 / p))}` : '';
      const off = bOn <= 1 ? ', a B gaśnie przy innych cięciach siatki' : '';
      return `Pokazujemy prawdę: kula A to ${przyciec(A_COUNT)} ponad tło w promieniu ${m(A_RADIUS)}. A jest prawdziwy. B to szum: ${przyciec(s.bCount)} w jednym z ${wokseliGen(fullVoxels(SMALL))} to nic niezwykłego. Samo tło daje gdzieś co najmniej ${fmtInt(s.bCount)} w ${fmtPct(p)} powtórzeń${often}${off}. To, że B ma ${krotnie(ratioToMean(s), 0)} więcej niż średnio, nic tu nie znaczy. Grafik ma iść do A.`;
    },
    why: `Reguła dla map ciepła: raportuj przy dwóch rozmiarach i dwóch przesunięciach albo wygładzaj ([[gęstość jądrowa]], lekcja 1.15), z poprawką na brzeg, i porównuj z typowym maksimum tła, nie ze średnią. Przycięć tła było ${fmtInt(BG_COUNT)}, skupiska — ${fmtInt(A_COUNT)}.`,
    formulas: (s) => [maxFormula(Math.max(s.bCount, 1))],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.18',
  title: 'Gorący punkt na mapie przycięć — prawdziwy czy z siatki?',
  part: 5,
  level: 'rdzeń',
  requires: ['1.15'],
  defaultSeed: DEFAULT_SEED_X,
  question: (s) => `Mapa przycięć z tygodnia w Arenie (woksele ${m(SMALL)}, krycie woksela = liczba / średnia) jasno świeci w dwóch miejscach. B: jeden woksel z ${przycieciami(s.bCount)} — ${krotnie(ratioToMean(s), 0)} więcej niż średnio (${avg(meanPerVoxel(SMALL))} na woksel). A: osiem sąsiednich wokseli, razem ${przyciec(aEight(s))}. Zespół chce wysłać grafika do B, bo „${krotnie(ratioToMean(s), 0)} ponad średnią to mocny sygnał”. Który [[gorący punkt]] (hotspot) jest prawdziwy? I czy obraz nie zmieni się, gdy wybierzemy inny rozmiar woksela albo przesuniemy siatkę?`,
  params: [
    { id: 'rozmiar', label: 'Rozmiar woksela', kind: 'slider', default: MID, values: [SMALL, MID, BIG], format: (v) => m(v) },
    { id: 'przesuniecie', label: 'Przesunięcie siatki w x i z', kind: 'slider', default: MID / 2, min: 0, max: MID, step: 0.25, format: (v) => m(v) },
    { id: 'poprawka', label: 'Poprawka na brzeg', kind: 'toggle', default: false },
    { id: 'gora', label: 'Widok z góry', kind: 'toggle', default: false },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
