import { fmtFixed } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { TABLE3, decompose, splitWeak, type Parts, type Table } from './model';
import { FOUR_LABEL } from './sandbox';
import { compactScene, domainOf, f2, fpsG, pct, sgn } from './scene';

const T3 = TABLE3, T4 = splitWeak(TABLE3);
export const P3 = decompose(T3), P4 = decompose(T4), PREL = decompose(T3, 'kitagawa', true);
const D1 = domainOf([P3, P4]), D2 = domainOf([P3, PREL]);
const [lap, desk] = T4;
const weakFps = (a: number, b: number, fa: number, fb: number): number => (a * fa + b * fb) / (a + b);
const avg = (i: number): number => (T3[i].fB + T3[i].fA) / 2;
const dp = (i: number): number => T3[i].pA - T3[i].pB;
const f3 = (x: number): string => fmtFixed(x, 3);

const demoFour: Demo<{ on: boolean; t: Table; p: Parts }> = {
  params: [{ id: 'cztery', label: FOUR_LABEL, kind: 'toggle', default: false }],
  init: (env) => { const on = Boolean(env.params.cztery), t = on ? T4 : T3; return { on, t, p: decompose(t) }; },
  view: (d) => compactScene(d.t, { parts: d.p, mode: 'two', domain: D1 }, d.on ? 'Słaby sprzęt rozbity na laptopy i stacjonarne: część skład rośnie, część wewnątrz maleje.' : 'Trzy klasy sprzętu, jak w krokach.'),
  readouts: (d) => [
    { label: 'część skład', text: f2(d.p.compSum), value: d.p.compSum, tag: 'sklad' },
    { label: 'część wewnątrz', text: f2(d.p.withinSum), value: d.p.withinSum, tag: 'wewnatrz', strong: true },
  ],
};

const demoRelative: Demo<{ rel: boolean; p: Parts }> = {
  params: [{ id: 'wzgledne', label: 'Odejmij średnią przed od poziomów', kind: 'toggle', default: false }],
  init: (env) => { const rel = Boolean(env.params.wzgledne); return { rel, p: rel ? PREL : P3 }; },
  view: (d) => compactScene(T3, { parts: d.p, mode: 'groups', domain: D2, digits: d.rel ? 3 : 2 }, d.rel ? 'Poziomy względne: klocki części skład liczone od średniej przed.' : 'Klocki części skład liczone od zera, jak w krokach.'),
  readouts: (d) => {
    const fx = d.rel ? f3 : f2;
    return [
      { label: 'klocek składu: słaby', text: fx(d.p.comp[0]), value: d.p.comp[0], tag: 'sklad' },
      { label: 'klocek składu: mocny', text: fx(d.p.comp[2]), value: d.p.comp[2], tag: 'sklad' },
      { label: 'suma części skład', text: fx(d.p.compSum), value: d.p.compSum, tag: 'sklad', strong: true },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: '11.12-t-wewnatrz', title: 'Część wewnątrz to nie czysty efekt buildu',
    claim: '„Część wewnątrz grup to czysty efekt buildu — skład już odjęliśmy.”',
    body: `Kusi, bo zmianę udziałów „wyjęliśmy” do części skład. Ale skład jest też wewnątrz każdej grupy: gdy dzielimy grubo, zmiana składu w środku grupy wygląda jak zmiana FPS. Słaby sprzęt to laptopy (${fpsG(lap.fB)} FPS) i komputery stacjonarne (${fpsG(desk.fB)} FPS). Przed: laptopy ${pct(lap.pB)} czasu gry, stacjonarne ${pct(desk.pB)} — razem ${fpsG(weakFps(lap.pB, desk.pB, lap.fB, desk.fB))} FPS. Po: ${pct(lap.pA)} i ${pct(desk.pA)} — razem ${fpsG(weakFps(lap.pA, desk.pA, lap.fA, desk.fA))} FPS, choć FPS żadnej podgrupy się nie zmienił. Przy czterech grupach część skład rośnie z ${f2(P3.compSum)} do ${f2(P4.compSum)}, a część wewnątrz maleje z ${f2(P3.withinSum)} do ${f2(P4.withinSum)}: cały „spadek FPS na słabym sprzęcie” to więcej laptopów. Część wewnątrz to zmiana przy danym podziale na grupy, nie efekt buildu.`,
    watch: `Włącz „${FOUR_LABEL}”: klocek części skład rośnie, klocek części wewnątrz się kurczy, a słupki przed i po stoją w miejscu.`,
    demo: demoFour,
    fix: { lessonId: '1.14', text: 'efekt składu w warstwach' },
  },
  {
    id: '11.12-t-klocek', title: 'Pojedynczy klocek składu nic nie znaczy',
    claim: `„Klocek składu słabego sprzętu wynosi ${sgn(P3.comp[0])}, więc nowi gracze na słabym sprzęcie podnieśli FPS.”`,
    body: `Kusi, bo wodospad pokazuje dodatni klocek. Ale składnik grupy = zmiana udziału × poziom grupy, a więcej czasu w słabej grupie musi oznaczać mniej czasu gdzie indziej (tu ${sgn(P3.comp[2])} w mocnej). Ten sam rachunek z poziomami względnymi — składnik = zmiana udziału × (przeciętny FPS grupy − średnia przed) — daje dla słabego ${fmtFixed(dp(0), 2)} × (${fpsG(avg(0))} − ${f2(P3.mB)}) = ${f3(PREL.comp[0])}, a dla mocnego ${fmtFixed(dp(2), 2)} × (${fpsG(avg(2))} − ${f2(P3.mB)}) = ${f3(PREL.comp[2])}. Suma części skład się nie zmienia (${f2(PREL.compSum)}), bo zmiany udziałów sumują się do zera, a klocek słabego zmienia znak. Sens ma tylko suma: więcej czasu na sprzęcie wolniejszym od średniej ciągnie ją w dół.`,
    watch: 'Włącz „Odejmij średnią przed od poziomów”: klocek słabego sprzętu w części skład zmienia znak, a suma części skład w odczycie zostaje ta sama.',
    demo: demoRelative,
    fix: { lessonId: '2.5', text: 'prawdopodobieństwo całkowite: suma „udział × wartość”' },
  },
];
