/** Lekcja 7.13 — pułapki: „1 − p” i „czynnik Bayesa jest obiektywny”. Pokazy na danych z kroków. */
import { fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import type { Demo, Env, LabelItem, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  BUILD_AFTER, DATA, HISTORY_MEAN, HISTORY_WEIGHT, STRONG_WEIGHT, TRAP1_VALUES, TRAP2_VALUES, freqTest, priorOfWeight, roundTo, summarize, weightName,
  type Prior, type Summary,
} from './model';
import { CAM_SMALL, CURVE_DOM, GEO_ALONE, bayesScene, betaText, bf2, bfValue, curveChart, pct1 } from './scene';

const TEST = freqTest(DATA)!;
const P_ONE = fmtP(TEST.oneSided);
const ONE_MINUS_P = 1 - roundTo(TEST.oneSided, 3);
const LOW_WEIGHT = TRAP2_VALUES[3];
const chanceAt = (w: number): number => summarize(priorOfWeight(w), DATA).chance;
const bfAt = (w: number): number => summarize(priorOfWeight(w), DATA).bf;

const pick = (v: unknown, values: readonly number[]): number => (typeof v === 'number' && values.includes(v) ? v : values[0]);
const weightLabel = (v: number): string => (v === 0 ? 'płaskie' : `${fmtInt(v)} sesji`);

interface TrapState {
  w: number;
  prior: Prior;
  sum: Summary;
}
const initFrom = (values: number[]) => (env: Env): TrapState => {
  const w = pick(env.params.waga, values);
  const prior = priorOfWeight(w);
  return { w, prior, sum: summarize(prior, DATA) };
};

/** Krzywe obu buildów na małej scenie i podpis z szansą poprawy. */
function curvesScene(s: TrapState): SceneSpec {
  const ch = curveChart({
    geo: GEO_ALONE, dom: CURVE_DOM, prior: s.prior, posts: { before: s.sum.postB, after: s.sum.postA }, grow: 1, counts: DATA,
    priorLabel: `przekonanie wstępne ${betaText(s.prior)}`, title: '', legend: true,
  });
  const chance: LabelItem = { key: 'szansa', pos: [-11.2, GEO_ALONE.y0 + GEO_ALONE.h + 2.6, 0.3], text: `szansa, że build ${BUILD_AFTER} ma niższy odsetek awarii: ${pct1(s.sum.chance)}`, style: 'value', color: 'orange', anchor: 'left', tags: ['po'] };
  return {
    camera: CAM_SMALL,
    actors: [...ch.actors, { kind: 'labels', id: 'podpisy', items: [...ch.labels, chance] }],
    caption: `Przekonanie wstępne: ${weightName(s.w)}. Im mocniejsze przekonanie wstępne, tym bardziej krzywe zaktualizowane przesuwają się ku niemu.`,
  };
}

const demo1: Demo<TrapState> = {
  params: [{ id: 'waga', label: 'Waga przekonania wstępnego', kind: 'slider', default: 0, min: 0, max: TRAP1_VALUES[TRAP1_VALUES.length - 1], values: TRAP1_VALUES, format: weightLabel }],
  init: initFrom(TRAP1_VALUES),
  view: (s) => curvesScene(s),
  readouts: (s): Readout[] => [
    { label: 'szansa, że zmiana jest poprawą', text: pct1(s.sum.chance), value: s.sum.chance, tag: 'po', strong: true },
    { label: 'p testu częstościowego, jednostronne', text: P_ONE, value: TEST.oneSided },
    { label: '1 − p', text: fmtFixed(ONE_MINUS_P, 3), value: ONE_MINUS_P },
  ],
  intro: 'Przekonanie z historii ma średnią 15%; waga mówi, ile sesji „jest warte” to przekonanie.',
};

/** Co mówi czynnik Bayesa: ile razy i za którą opowieścią. */
function lean(bf: number): string {
  const r = Math.max(bf, 1 / bf);
  const side = bf >= 1 ? '„różne”' : '„takie same”';
  return `${r < 3 ? 'ledwie' : 'wyraźnie'} za ${side} (${bf >= 1 ? `${bf2(bf)} : 1` : `1 : ${bf2(1 / bf)}`})`;
}

const demo2: Demo<TrapState> = {
  params: [{ id: 'waga', label: 'Waga przekonania wstępnego (mniejsza = szersze przekonanie)', kind: 'slider', default: 0, min: 0, max: TRAP2_VALUES[TRAP2_VALUES.length - 1], values: TRAP2_VALUES, format: weightLabel }],
  init: initFrom(TRAP2_VALUES),
  view: (s) => bayesScene(s.prior, weightName(s.w), DATA, false, true),
  readouts: (s): Readout[] => [
    { label: 'czynnik Bayesa „różne : takie same”', text: bf2(s.sum.bf), value: bfValue(s.sum.bf), tag: 'iloraz', strong: true },
    { label: 'dane przemawiają', text: lean(s.sum.bf) },
    { label: 'przekonanie wstępne w obu opowieściach', text: betaText(s.prior) },
  ],
  intro: 'Te same dane (60 z 400 i 45 z 400) i ten sam rachunek; zmienia się tylko przekonanie wstępne.',
};

export const traps: Trap[] = [
  {
    id: 'jeden-minus-p', title: 'Szansa poprawy to „1 − p”',
    claim: `„Szansa poprawy ${fmtNum(chanceAt(0) * 100, 0)}% to po prostu 1 − p.”`,
    body: `Kusi, bo tu liczby prawie się zgadzają: 1 − ${P_ONE} = ${fmtFixed(ONE_MINUS_P, 3)}, a szansa poprawy to ${pct1(chanceAt(0))}. To nie przypadek, ale też nie reguła: przy płaskim przekonaniu i dużej próbie obie liczby wychodzą podobnie, choć liczy się je z innych założeń. [[wartość p]] liczy się przy założeniu „buildy się nie różnią” i w ogóle nie zależy od przekonania wstępnego. Szansa poprawy liczy się z krzywych przekonań, więc zależy od przekonania wstępnego i odpowiada na inne pytanie. Gdy przekonanie z historii (średnia ${fmtNum(HISTORY_MEAN * 100, 0)}%) jest silniejsze, szansa poprawy spada: przy wadze ${fmtInt(HISTORY_WEIGHT)} sesji do ${pct1(chanceAt(HISTORY_WEIGHT))}, przy ${fmtInt(STRONG_WEIGHT)} sesjach do ${pct1(chanceAt(STRONG_WEIGHT))}, a p nadal stoi na ${P_ONE}.`,
    watch: 'Przesuń suwak „Waga przekonania wstępnego” z „płaskie” przez 100 do 1 000 sesji. Patrz na dwa odczyty: szansa poprawy spada, a p jednostronne się nie rusza.',
    demo: demo1,
    fix: { lessonId: '7.2', text: 'Czym wartość p nie jest' },
  },
  {
    id: 'bayes-obiektywny', title: 'Czynnik Bayesa to obiektywna miara dowodu',
    claim: '„Czynnik Bayesa to obiektywna miara dowodu: nie trzeba żadnego progu.”',
    body: `Kusi, bo nie ma progu 0,05. Ale czynnik Bayesa zależy mocno od tego, jak szeroko opowieść „różne” rozkłada swoje przewidywania, czyli od przekonania wstępnego. Te same dane i ten sam rachunek dają ${bf2(bfAt(0))} przy przekonaniu płaskim (dane wolą „takie same”, ok. ${fmtNum(1 / bfAt(0), 1)} : 1), ${bf2(bfAt(LOW_WEIGHT))} przy wadze ${fmtInt(LOW_WEIGHT)} sesji, ${bf2(bfAt(HISTORY_WEIGHT))} przy przekonaniu z historii o wadze ${fmtInt(HISTORY_WEIGHT)} sesji (lekko za „różne”) i ${bf2(bfAt(STRONG_WEIGHT))} przy wadze ${fmtInt(STRONG_WEIGHT)} sesji. Raport z czynnikiem Bayesa musi podać przekonanie wstępne.`,
    watch: 'Zacznij od „płaskie” i zwiększaj wagę przekonania wstępnego. Czynnik Bayesa rośnie i przechodzi przez 1 na stronę „różne”, największy jest przy wadze ok. 100 sesji, a potem wraca ku 1, bo oba przekonania coraz mniej się różnią.',
    demo: demo2,
    fix: { lessonId: '11.17', text: 'Jak pisać wniosek' },
  },
];
