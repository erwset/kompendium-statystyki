/** Pułapki 9.4: pośrednik w modelu, ukryta kolumna, porównywanie współczynników o różnych jednostkach. */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { GEN, Q_TO_FRAME, stepNo, Q_TO_OBJ, TRI_PER, drawMain, fitsOf, planeWithTri, truthQualityCoef, UNIT, type Data } from './model';
import { barsScene } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);
const on = (v: unknown): boolean => v === true;
const r2 = (x: number): number => Math.round(x * 100) / 100;

// 1. Pośrednik: trójkąty
const mediatorDemo: Demo<{ d: Data }> = {
  params: [{ id: 'trojkaty', label: 'dodaj do modelu liczbę trójkątów', kind: 'toggle', default: false }],
  init: (env) => ({ d: drawMain(env, { mediator: true }) }),
  view: (s, env) => {
    const with3 = on(env.params.trojkaty), bo = with3 ? planeWithTri(s.d).bo : fitsOf(s.d).plane.bo;
    return barsScene([{ key: 'obiekty', label: with3 ? 'obiekty (model z trójkątami)' : 'obiekty (model bez trójkątów)', value: bo, text: f2(bo), color: 'orange' }], {
      axisTitle: 'współczynnik (ms na 100 obiektów)', ref: { value: GEN.bObj, text: `prawda: ${fmtFixed(GEN.bObj, 1)}` },
      caption: `${with3 ? 'Trójkąty w modelu: współczynnik obiektów spada w okolice zera, choć obiekty nadal spowalniają klatkę.' : 'Model z obiektami i wynikiem sprzętu: współczynnik obiektów blisko prawdy.'} Przerywana linia: prawdziwy wpływ (tylko w symulacji).`,
    });
  },
  readouts: (s) => {
    const a = fitsOf(s.d).plane.bo, b = planeWithTri(s.d);
    return [
      { label: 'współczynnik obiektów bez trójkątów', text: f2(a), value: a, strong: true },
      { label: 'współczynnik obiektów z trójkątami', text: f2(b.bo), value: b.bo },
      { label: 'współczynnik trójkątów (ms na 100 tys. trójkątów)', text: f2(b.bt * 100), value: b.bt * 100 },
    ];
  },
  intro: 'Włącz przełącznik i patrz na słupek obiektów.',
};

// 2. Ukryte ustawienia jakości
const qualityDemo: Demo<{ plain: Data; hidden: Data }> = {
  params: [{ id: 'jakosc', label: 'ukryte ustawienia jakości', kind: 'toggle', default: false }],
  init: (env) => ({ plain: drawMain(env), hidden: drawMain(env, { quality: true }) }),
  view: (s, env) => {
    const q = on(env.params.jakosc), bo = fitsOf(q ? s.hidden : s.plain).plane.bo;
    return barsScene([{ key: 'obiekty', label: q ? 'płaszczyzna, świat z ukrytą jakością' : 'płaszczyzna, świat bez ukrytej kolumny', value: bo, text: f2(bo), color: 'orange' }], {
      axisTitle: 'współczynnik (ms na 100 obiektów)', ref: { value: GEN.bObj, text: `prawda: ${fmtFixed(GEN.bObj, 1)}` },
      caption: `${q ? 'Jakość podnosi i liczbę obiektów, i czas klatki, a w modelu jej nie ma: współczynnik obiektów jest zawyżony.' : 'Bez ukrytej kolumny płaszczyzna trafia blisko prawdziwego wpływu.'} Przerywana linia: prawdziwy wpływ (tylko w symulacji).`,
    });
  },
  readouts: (s) => {
    const a = fitsOf(s.plain).plane.bo, b = fitsOf(s.hidden).plane.bo, tq = truthQualityCoef();
    return [
      { label: 'współczynnik obiektów, świat bez ukrytej kolumny', text: f2(a), value: a },
      { label: 'współczynnik obiektów, świat z ukrytą jakością', text: f2(b), value: b, strong: true },
      { label: 'czego oczekiwać z ukrytą jakością (tylko w symulacji)', text: f2(tq), value: tq },
    ];
  },
  intro: 'Włącz ukryte ustawienia jakości. Model ma te same dwie kolumny co w lekcji — obiekty i wynik sprzętu.',
};

// 3. Jednostki
type Scale = 'setki' | 'sztuki' | 'typowe';
function unitBars(d: Data, sc: Scale): { o: number; w: number; unit: string } {
  const f = fitsOf(d), bo = f.plane.bo, bw = f.plane.bw;
  if (sc === 'sztuki') return { o: bo / UNIT, w: bw / 1000, unit: 'ms na 1 obiekt / 1 punkt' };
  if (sc === 'typowe') return { o: r2(bo) * r2(f.sdObj), w: r2(bw) * r2(f.sdW), unit: 'ms na typową zmianę' };
  return { o: bo, w: bw, unit: 'ms na 100 obiektów / tys. pkt' };
}
const unitsDemo: Demo<{ d: Data }> = {
  params: [{ id: 'skala', label: 'jednostki', kind: 'choice', default: 'setki', options: [
    { value: 'setki', label: 'setki obiektów, tys. pkt' }, { value: 'sztuki', label: 'sztuki, punkty' }, { value: 'typowe', label: 'typowa zmiana' },
  ] }],
  init: (env) => ({ d: drawMain(env) }),
  view: (s, env) => {
    const sc = (env.params.skala as Scale) ?? 'setki', u = unitBars(s.d, sc), d = sc === 'sztuki' ? 4 : 2;
    return barsScene([
      { key: 'obiekty', label: 'obiekty', value: u.o, text: fmtFixed(u.o, d), color: 'orange' },
      { key: 'sprzet', label: 'wynik sprzętu', value: u.w, text: fmtFixed(u.w, d), color: 'blue' },
    ], { axisTitle: u.unit, caption: sc === 'typowe' ? 'Współczynnik × odchylenie standardowe kolumny: o ile zmienia się przewidywanie przy typowej różnicy między sesjami.' : 'Te same dane, ten sam model — zmieniły się tylko jednostki kolumn.' });
  },
  readouts: (s) => {
    const f = fitsOf(s.d);
    return [
      { label: 'obiekty: współczynnik × odchylenie', text: `${f2(f.plane.bo)} × ${f2(f.sdObj)} = ${f2(r2(f.plane.bo) * r2(f.sdObj))}` },
      { label: 'sprzęt: współczynnik × odchylenie', text: `${f2(f.plane.bw)} × ${f2(f.sdW)} = ${f2(r2(f.plane.bw) * r2(f.sdW))}` },
    ];
  },
  intro: 'Przełączaj jednostki. Słupki zmieniają wysokość, choć dane i model są te same.',
};

/** O ile wyższą jakość (w odchyleniach) mają sesje ze 100 obiektami więcej przy tym samym sprzęcie. */
const Q_SHIFT = Q_TO_OBJ / (Q_TO_OBJ ** 2 + GEN.noiseObj ** 2);
const round2 = (v: number): number => Math.round(v * 100) / 100;

export const traps: Trap[] = [
  {
    id: 'wszystkie-kolumny', title: 'Wszystkie kolumny do modelu',
    claim: '„Wrzucę do modelu wszystkie kolumny, jakie mam — im więcej, tym uczciwiej.”',
    body: `Kusi, bo „kontrolujemy wszystko”. Ale kolumna, która leży na drodze od obiektów do czasu klatki, zjada ich wpływ. Tu obiekty dają wyrenderowane trójkąty (ok. ${fmtNum(TRI_PER)} tys. trójkątów na 100 obiektów), a czas klatki zależy od obiektów tylko przez trójkąty. Gdy trójkąty są w modelu, „przy ustalonych trójkątach” dodatkowe obiekty nic nie zmieniają — współczynnik obiektów spada w okolice zera. Obiekty nadal spowalniają klatkę, tylko przez trójkąty. Taką kolumnę nazywamy pośrednikiem (lekcja 11.5). Czy ją kontrolować, zależy od pytania: „ile kosztuje obiekt w ogóle” — nie; „czy obiekt kosztuje coś poza trójkątami” — tak.`,
    watch: 'Włącz „dodaj do modelu liczbę trójkątów” i porównaj słupek z przerywaną linią prawdy.',
    demo: mediatorDemo,
    fix: { lessonId: '11.5', text: 'Którą kolumnę kontrolować' },
  },
  {
    id: 'ukryta-kolumna', title: 'Współczynnik to nie skutek',
    claim: `„${fmtFixed(GEN.bObj, 1)} to skutek dodania 100 obiektów.”`,
    body: `Kusi, bo sprzęt już wyrównaliśmy. Ale płaszczyzna wyrównuje tylko kolumny, które ma. Jeśli gracze z wysokimi ustawieniami jakości mają i więcej obiektów, i dłuższą klatkę, a ustawień nie ma w logach, współczynnik obiektów nadal je zawiera. W pokazie jakość dokłada ${fmtNum(Q_TO_OBJ)} setki obiektów i ${fmtNum(Q_TO_FRAME)} ms na każde odchylenie standardowe jakości. Prawdziwy wpływ obiektów to ${fmtFixed(GEN.bObj, 1)}, a płaszczyzna bez jakości daje wtedy średnio ${fmtFixed(GEN.bObj, 1)} + ${fmtFixed(Q_TO_FRAME, 1)} × ${f2(Q_SHIFT)} = ${f2(GEN.bObj + Q_TO_FRAME * round2(Q_SHIFT))}. Tu ${f2(Q_SHIFT)} = ${fmtNum(Q_TO_OBJ)} / (${fmtNum(Q_TO_OBJ)}² + ${fmtNum(GEN.noiseObj)}²) to o ile wyższą jakość mają sesje ze 100 obiektami więcej przy tym samym sprzęcie (wzór z kroku ${stepNo('znak')}, tylko z jakością zamiast sprzętu).`,
    watch: 'Włącz „ukryte ustawienia jakości”: słupek odjeżdża w górę od przerywanej linii prawdy.',
    demo: qualityDemo,
    fix: { lessonId: '11.1', text: 'Wspólna przyczyna i ukryte kolumny' },
  },
  {
    id: 'jednostki', title: 'Większa liczba — ważniejsza kolumna?',
    claim: `„Sprzęt (${fmtFixed(GEN.bHw, 1)}) jest ważniejszy niż obiekty (+${fmtFixed(GEN.bObj, 1)}), bo ma większą liczbę.”`,
    body: `Kusi, bo ${fmtFixed(Math.abs(GEN.bHw), 1)} > ${fmtFixed(GEN.bObj, 1)}. Ale współczynniki mają różne jednostki: ms na 100 obiektów i ms na tys. pkt. Licz obiekty w sztukach, a wynik w punktach — liczby zmienią się 100 i 1000 razy, choć dane są te same. Porównanie ma sens dopiero na typowych zmianach: współczynnik × odchylenie standardowe kolumny, czyli o ile zmienia się przewidywanie przy typowej różnicy między sesjami (to pomysł [[standaryzacja|standaryzacji]] z lekcji 1.9).`,
    watch: 'Przełączaj jednostki: „setki obiektów, tys. pkt”, „sztuki, punkty”, „typowa zmiana”.',
    demo: unitsDemo,
    fix: { lessonId: '1.9', text: 'Standaryzacja' },
  },
];
