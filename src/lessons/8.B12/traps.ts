/**
 * Lekcja 8.B12 — pułapki: (1) „dokładny = idealnie 5%”, (2) strona testu wybrana po obejrzeniu danych.
 * Odsetki fałszywych alarmów liczone dokładnie (wszystkie pary wyników obu grup z wagami dwumianowymi), bez losowania.
 */
import { fmtInt, fmtP, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, ParamDef, Trap } from '../../engine/types';
import { ALPHA, GROUP_SIZES, NULL_CHANCE, boschlooP, falseAlarms, fisher, lessonData } from './model';
import { pctText, rateScene } from './scene';

const sizeParam: ParamDef = { id: 'n', label: 'sesje na grupę', kind: 'slider', default: GROUP_SIZES[0], values: GROUP_SIZES, format: (v) => fmtInt(v) };
const sizeOf = (env: Env): number => {
  const v = Number(env.params.n);
  return GROUP_SIZES.includes(v) ? v : GROUP_SIZES[0];
};
const D = lessonData();
const fisherAt = (n: number): number => falseAlarms('fisher', n, n);
const chiAt = (n: number): number => falseAlarms('chi', n, n);
const boschAt = (n: number): number => falseAlarms('boschloo', n, n);
const range = (f: (n: number) => number, ns: number[]): string => `${pctText(Math.min(...ns.map(f)))}–${pctText(Math.max(...ns.map(f)))}`;
const [N1, N2, , N4] = GROUP_SIZES;

const levelDemo: Demo<{ n: number }> = {
  params: [sizeParam],
  intro: `Świat bez efektu: ${fmtPct(NULL_CHANCE)} awarii w obu grupach. Słupki pokazują, jak często każdy test ogłasza p < ${fmtPct(ALPHA)} — policzone dokładnie ze wszystkich par wyników.`,
  init: (env) => ({ n: sizeOf(env) }),
  view: (s) =>
    rateScene(
      [
        { key: 'fisher', label: 'Fisher', value: fisherAt(s.n), color: 'blue' },
        { key: 'chi', label: 'chi-kwadrat', value: chiAt(s.n), color: 'neutral' },
        { key: 'bosch', label: 'Boschloo', value: boschAt(s.n), color: 'orange' },
      ],
      `fałszywe alarmy przy ${fmtInt(s.n)} + ${fmtInt(s.n)} sesjach (kreska: obiecane ${fmtPct(ALPHA)})`,
      'Fisher zawsze pod kreską: alarmuje rzadziej, niż obiecuje.',
    ),
  readouts: (s) => [
    { label: 'Fisher', text: pctText(fisherAt(s.n)), value: fisherAt(s.n), strong: true },
    { label: 'chi-kwadrat bez poprawki', text: pctText(chiAt(s.n)), value: chiAt(s.n) },
    { label: 'Boschloo', text: pctText(boschAt(s.n)), value: boschAt(s.n) },
  ],
};

const sideDemo: Demo<{ n: number; after: boolean }> = {
  params: [sizeParam, { id: 'po', label: 'stronę wybieram po obejrzeniu danych', kind: 'toggle', default: false }],
  intro: `Świat bez efektu (${fmtPct(NULL_CHANCE)} awarii w obu grupach), test Fishera jednostronny na poziomie ${fmtPct(ALPHA)}. Przełącznik mówi, kiedy wybrano stronę: przed danymi („po więcej awarii”) albo po danych (tę, w którą wypadła tabela).`,
  init: (env) => ({ n: sizeOf(env), after: env.params.po === true }),
  view: (s) =>
    rateScene(
      [
        { key: 'przed', label: 'strona ustalona przed', value: falseAlarms('oneFixed', s.n, s.n), color: 'blue', strong: !s.after },
        { key: 'po', label: 'strona wybrana po danych', value: falseAlarms('oneAfter', s.n, s.n), color: 'orange', strong: s.after },
      ],
      `fałszywe alarmy przy ${fmtInt(s.n)} + ${fmtInt(s.n)} sesjach (kreska: obiecane ${fmtPct(ALPHA)})`,
      s.after ? 'Strona dopasowana do danych: alarm przy każdym kierunku.' : 'Strona ustalona z góry: alarm tylko w jednym kierunku.',
    ),
  readouts: (s) => {
    const fixed = falseAlarms('oneFixed', s.n, s.n);
    const after = falseAlarms('oneAfter', s.n, s.n);
    return [
      { label: s.after ? 'rzeczywisty odsetek fałszywych alarmów: strona po danych' : 'rzeczywisty odsetek fałszywych alarmów: strona przed danymi', text: pctText(s.after ? after : fixed), value: s.after ? after : fixed, strong: true },
      { label: 'po danych względem przed danymi', text: krotnie(after / fixed) },
    ];
  },
};

const ratio10 = falseAlarms('oneAfter', N1, N1) / falseAlarms('oneFixed', N1, N1);

export const traps: Trap[] = [
  {
    id: 'dokladny-idealny',
    title: 'Dokładny to nie idealny',
    claim: `„Test dokładny dotrzymuje dokładnie ${fmtPct(ALPHA)} fałszywych alarmów.”`,
    body: `Kusi, bo „dokładny” brzmi jak „idealny”. Fisher liczy p tak, jakby liczba awarii była ustalona z góry. W telemetrii jest losowa, więc test alarmuje rzadziej, niż obiecuje, i traci moc: w świecie bez efektu (${fmtPct(NULL_CHANCE)} awarii) przy ${fmtInt(N1)} sesjach na grupę ${pctText(fisherAt(N1))}, przy ${fmtInt(N2)} — ${pctText(fisherAt(N2))}, przy ${fmtInt(N4)} — ${pctText(fisherAt(N4))}. Chi-kwadrat bez poprawki daje ${range(chiAt, GROUP_SIZES)}, test Boschloo (Boschloo's exact test — dokładny bez warunku na sumę awarii) przy ${fmtInt(N1)} i ${fmtInt(N2)} sesjach ${range(boschAt, [N1, N2])}. Na danych lekcji Boschloo daje p = ${fmtP(boschlooP(D))} zamiast ${fmtP(fisher(D).pValue)} (zob. 7.11).`,
    watch: `Przesuwaj suwak „sesje na grupę”: słupek Fishera zostaje pod kreską ${fmtPct(ALPHA)} przy każdej liczebności.`,
    demo: levelDemo,
    fix: { lessonId: '8.A5', text: 'Rzeczywisty poziom testu dokładnego' },
  },
  {
    id: 'strona-po-danych',
    title: 'Strona wybrana po danych',
    claim: '„Widać, że po jest gorzej — liczę jednostronnie.”',
    body: `Kusi, bo p spada z ${fmtP(fisher(D).pValue)} do ${fmtP(fisher(D, 'less').pValue)}. Ale stronę wybiera się przed danymi. Kto wybiera ją po obejrzeniu tabeli, alarmuje przy każdym kierunku zmiany — przy ${fmtInt(N1)} sesjach na grupę ${krotnie(ratio10)} częściej niż przy stronie ustalonej z góry (${pctText(falseAlarms('oneAfter', N1, N1))} wobec ${pctText(falseAlarms('oneFixed', N1, N1))}), a przy ${fmtInt(N4)} sesjach na grupę już ${pctText(falseAlarms('oneAfter', N4, N4))} — ${falseAlarms('oneAfter', N4, N4) > ALPHA ? `więcej, niż obiecane ${fmtPct(ALPHA)}` : `blisko obiecanych ${fmtPct(ALPHA)}`}. To [[test jednostronny]] tylko z nazwy (zob. 7.9).`,
    watch: 'Przełącz „stronę wybieram po obejrzeniu danych” i porównaj słupki przy kilku liczebnościach.',
    demo: sideDemo,
    fix: { lessonId: '7.4', text: 'Strona testu' },
  },
];
