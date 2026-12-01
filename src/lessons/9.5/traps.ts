/**
 * Pułapki 9.5: „usuń sesje z największymi resztami” (ścieżka w ogrodzie) i „błędy odporne naprawiają wszystko” (łuk w Arenie).
 */
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { DemoAction, Demo, Readout, Trap } from '../../engine/types';
import { ARENA, ARENA_LINE, ARENA_SE, DATA17, FULL, IDX_A, IDX_B, posIn, removalPath, type Fit } from './model';
import { baseSessions, cookText, levText, pText, resText, sceneOf, sesjaName, slopeText } from './scene';

// ───────────────────────────── 1. usuwanie największych reszt ─────────────────────────────

/** Ile kolejnych usunięć pokazujemy: dalej nachylenie przestaje rosnąć (0,86 → 0,84), więc zdanie „rośnie, p maleje” kończy się tutaj. */
export const T1_STEPS = 3;
export const T1_PATH = removalPath(DATA17, T1_STEPS);
const resOf = (i: number): number => FULL.residuals[posIn(FULL, i)];

interface T1 {
  k: number;
}
const t1Fit = (k: number): Fit => T1_PATH.fits[k];
const t1Names = (k: number): string => (k === 0 ? 'żadna' : T1_PATH.removed.slice(0, k).map(sesjaName).join(', '));

const trap1Demo: Demo<T1> = {
  params: [{ id: 'k', label: 'Usunięte sesje z największą resztą', kind: 'slider', default: 0, min: 0, max: T1_STEPS, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ k: Math.round(Number(env.params.k)) }),
  view: (s) => sceneOf({ ...baseSessions('sesje', DATA17, t1Fit(s.k), s.k === 0 ? 'Zaczynamy ze wszystkimi sesjami. Obwódka: sesja A.' : 'Szare kulki są usunięte. Prosta rośnie, a sesja A (obwódka) zostaje.'),
    removed: T1_PATH.removed.slice(0, s.k), ghost: s.k > 0 ? { fit: T1_PATH.fits[0], label: 'prosta ze wszystkimi sesjami' } : null, names: 'sesje', ring: IDX_A, resid: 1 }),
  readouts: (s): Readout[] => {
    const f = t1Fit(s.k), a = posIn(f, IDX_A);
    return [
      { label: 'usunięte sesje', text: t1Names(s.k) },
      { label: 'nachylenie', text: slopeText(f.slope), value: f.slope, tag: 'model', strong: true },
      { label: 'wartość p', text: pText(f.p), value: f.p, strong: true },
      { label: 'dźwignia sesji A', text: levText(f.leverage[a]), value: f.leverage[a], tag: 'dzwignia' },
      { label: 'odległość Cooka sesji A', text: cookText(f.cook[a]), value: f.cook[a], tag: 'wplyw' },
    ];
  },
  actions: [{
    id: 'usuwaj', label: 'usuwaj kolejno największą resztę',
    run: function* (s): Generator<T1, T1, void> {
      for (let k = s.k + 1; k <= T1_STEPS; k++) yield { k };
      return { k: Math.max(s.k, T1_STEPS) };
    },
    progress: (s) => s.k / T1_STEPS,
  } satisfies DemoAction<T1>],
  intro: 'Suwak albo przycisk usuwa kolejno sesję z największą resztą (liczoną bez znaku). Patrz na nachylenie, wartość p i na sesję A.',
};

// ───────────────────────────── 2. błędy odporne a łuk ─────────────────────────────

const ARENA_E = ARENA_LINE.residuals, ARENA_LAST = ARENA.x.length - 1;
/** Błędy do pokazania z czterema miejscami, a krotność liczona z pokazanych liczb. */
const SE_O = Math.round(ARENA_SE.seOrdinary * 1e4) / 1e4, SE_H = Math.round(ARENA_SE.seHc3 * 1e4) / 1e4;
export const T2_RATIO = SE_H / SE_O;

const trap2Demo: Demo<null> = {
  params: [],
  init: () => null,
  view: () => sceneOf({ ...baseSessions('arena', ARENA, ARENA_LINE, 'Arena z awatarami: prosta i jej reszty. Reszty tworzą łuk: dodatnie na skrajach, ujemne w środku.'), resid: 1 }),
  readouts: (): Readout[] => [
    { label: 'zwykły błąd standardowy nachylenia', text: fmtFixed(SE_O, 4), value: SE_O, tag: 'zwykly' },
    { label: 'błąd odporny HC3', text: fmtFixed(SE_H, 4), value: SE_H, tag: 'odporny' },
    { label: `reszta przy ${fmtInt(ARENA.x[0])} awatarach (ms)`, text: resText(ARENA_E[0]), value: ARENA_E[0], tag: 'reszta', strong: true },
    { label: `reszta przy ${fmtInt(ARENA.x[ARENA_LAST])} awatarach (ms)`, text: resText(ARENA_E[ARENA_LAST]), value: ARENA_E[ARENA_LAST], tag: 'reszta', strong: true },
  ],
  intro: 'Błąd odporny zmienia tylko szerokość przedziału wokół nachylenia. Reszty na skrajach (dodatnie, czyli prosta zaniża) zostają, bo to kształt, a nie rozrzut.',
};

export const traps: Trap[] = [
  {
    id: '9.5-t1', title: 'Usunę sesje z największymi resztami',
    claim: '„Usunę sesje z największymi resztami i będzie czysto.”',
    body: `Kusi, bo takie sesje wyglądają na „zepsute”. Ale po pierwsze najgroźniejsze punkty często mają małe reszty: sesja A ma resztę ${resText(resOf(IDX_A))} ms, a sesja B ${resText(resOf(IDX_B))} ms. Po drugie usuwanie punktów do skutku to ścieżka w [[ogród rozwidlających się ścieżek|ogrodzie rozwidlających się ścieżek]] (lekcja 7.9): zawsze coś wyjdzie. Tutaj po usunięciu B nachylenie rośnie z ${slopeText(T1_PATH.fits[0].slope)} do ${slopeText(T1_PATH.fits[1].slope)}, po kolejnych dwóch sesjach do ${slopeText(T1_PATH.fits[2].slope)} i ${slopeText(T1_PATH.fits[3].slope)}, a wartość p maleje z ${pText(T1_PATH.fits[0].p)} do ${pText(T1_PATH.fits[1].p)}, ${pText(T1_PATH.fits[2].p)} i ${pText(T1_PATH.fits[3].p)}. „Czystsze” dane dały pewniejszy wniosek, a sesja A, która go naprawdę trzyma, wciąż jest w modelu. Usuwaj punkt tylko z powodu opisanego przed analizą (bot, test wydajności, błąd zapisu) i raportuj wynik z nim i bez niego (lekcja 1.6).`,
    watch: `Użyj przycisku albo suwaka. Z każdym usunięciem nachylenie rośnie i p maleje, a sesja A (obwódka) zostaje, choć usuwane sesje mają większe reszty.`,
    demo: trap1Demo,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
  {
    id: '9.5-t2', title: 'Błędy odporne naprawiają każdy problem z resztami',
    claim: '„Przejdę na błędy odporne i problem z resztami zniknie.”',
    body: `Kusi, bo „odporne” brzmi jak „naprawione”. Ale błędy odporne poprawiają tylko przedziały i wartości p przy nierównym rozrzucie reszt (lejku). Nie naprawiają złego kształtu ani zależności między pomiarami. W Arenie z awatarami z lekcji 9.2 reszty tworzą łuk. Błąd odporny HC3 wynosi ${fmtFixed(SE_H, 4)} wobec zwykłego ${fmtFixed(SE_O, 4)} (to ${krotnie(T2_RATIO, 2)} więcej), ale prosta dalej myli się na skrajach: przy ${fmtInt(ARENA.x[0])} awatarach zaniża czas klatki o ${resText(ARENA_E[0])} ms, a przy ${fmtInt(ARENA.x[ARENA_LAST])} o ${resText(ARENA_E[ARENA_LAST])} ms. Przedział wokół złej prostej jest nadal przedziałem wokół złej prostej. Kształt poprawia model z krzywizną (lekcja 9.12), a zależność pomiarów w grupach model wielopoziomowy albo błąd grupowy (lekcja 9.11).`,
    watch: 'Porównaj oba błędy standardowe z resztami na skrajach. Błąd odporny rośnie o ok. jedną trzecią, a łuk w dolnym panelu zostaje taki sam: szerszy przedział nie poprawia złej prostej.',
    demo: trap2Demo,
    fix: { lessonId: '9.12', text: 'Wygładzanie: kształt bez założonej prostej' },
  },
];
