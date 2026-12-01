/**
 * Zadania 9.5: (1) manipulacja — usuń jedną sesję tak, by p przekroczyło 0,05; (2) liczbowe — dźwignia sesji z 900 obiektami;
 * (3) dobierz metodę do problemu z diagnostyki.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, ManipulationTask, MethodTask, NumericTask, ParamDef, Readout, Task } from '../../engine/types';
import { DATA17, FULL, IDX_A, IDX_B, LOO, N17, acceptedRemovals, fitOn, leverageParts, posIn, type Fit } from './model';
import { baseSessions, cookText, levText, pEq, pText, sceneOf, sesjaName, sesji, setki, slopeText } from './scene';

export const ALPHA = 0.05;
const A_FIT = LOO[IDX_A];
const levA = FULL.leverage[posIn(FULL, IDX_A)], cookA = FULL.cook[posIn(FULL, IDX_A)];
const partsA = leverageParts(DATA17.x[IDX_A], DATA17.x);

// ───────────────────────────── 1. usuń jedną sesję ─────────────────────────────

interface Z1State {
  used: number[];
  ignored: number[];
  fit: Fit;
}
const z1Params: ParamDef[] = Array.from({ length: N17 }, (_, i) => ({ id: `u${i}`, label: `usuń sesję ${sesjaName(i)}`, kind: 'toggle' as const, default: false }));
const z1Demo: Demo<Z1State> = {
  params: z1Params,
  init: (env) => {
    const { used, ignored } = acceptedRemovals(DATA17, DATA17.x.map((_, i) => i).filter((i) => env.params[`u${i}`] === true));
    return { used, ignored, fit: fitOn(DATA17, used) };
  },
  view: (s) => sceneOf({ ...baseSessions('sesje', DATA17, s.fit, 'Szare kulki są usunięte z modelu.'),
    removed: s.used, ghost: s.used.length > 0 ? { fit: FULL, label: 'prosta ze wszystkimi sesjami' } : null, names: 'sesje' }),
  readouts: (s): Readout[] => [
    { label: 'nachylenie', text: slopeText(s.fit.slope), value: s.fit.slope, tag: 'model', strong: true },
    { label: 'wartość p', text: pText(s.fit.p), value: s.fit.p, strong: true },
  ],
  intro: 'Przełączniki „usuń” wyłączają sesje z prostej. Zadanie: dokładnie jedna sesja.',
};
/** Informacja zwrotna na żywo: warunek to dokładnie jedna usunięta sesja i p ≥ 0,05. */
export function z1Check(s: Z1State): { ok: boolean; status: string } {
  const n = s.used.length, f = s.fit;
  if (n === 0) return { ok: false, status: `Nic nie usunięto: ${sesji(N17)}, nachylenie ${slopeText(FULL.slope)}, ${pEq(FULL.p)}.` };
  if (n > 1) return { ok: false, status: `Usunięto ${fmtCount(n, 'sesję', 'sesje', 'sesji')}, a zadanie wymaga dokładnie jednej. Teraz nachylenie ${slopeText(f.slope)}, ${pEq(f.p)}.` };
  const i = s.used[0], base = `usunięto: ${sesjaName(i)}, nachylenie ${slopeText(f.slope)}, ${pEq(f.p)}`;
  if (f.p >= ALPHA) return { ok: true, status: `${base}. Wniosek się zmienił: p przekracza ${fmtNum(ALPHA, 2)}.` };
  if (i === IDX_B) return { ok: false, status: `${base} — wniosek nawet się wzmocnił; ta sesja wygląda dziwnie, ale nie trzyma prostej.` };
  return { ok: false, status: `${base} — wniosek stoi${f.p < FULL.p ? ' (nawet się wzmocnił)' : ''}: p nadal jest poniżej ${fmtNum(ALPHA, 2)}.` };
}

const z1: ManipulationTask = {
  kind: 'manipulacja', id: '9.5-z1', title: 'Usuń jedną sesję, która trzyma wniosek',
  prompt: `Raport mówi, że obiekty spowalniają Arenę: ${sesji(N17)}, nachylenie ${slopeText(FULL.slope)} ms na 100 obiektów, ${pEq(FULL.p)}. Przełączniki „usuń” wyłączają sesje z prostej. **Usuń dokładnie jedną sesję tak, żeby wniosek się zmienił, czyli żeby wartość p przekroczyła ${fmtNum(ALPHA, 2)}.**`,
  demo: z1Demo,
  check: (s) => z1Check(s as Z1State),
  hints: [
    'Szukaj punktu, który leży daleko od reszty chmury w osi x, a nie tego, który leży najdalej od prostej.',
    `dźwignia = 1 / liczba sesji + (x − średnia x)² / suma kwadratów odchyleń x. Przy ${fmtInt(N17)} sesjach średnia x wynosi ${fmtFixed(partsA.mean, 2)}, a suma kwadratów odchyleń ${fmtFixed(partsA.ssx, 1)}. Policz dźwignię dla sesji z ${fmtInt(DATA17.x[IDX_A] * 100)} obiektami.`,
    `dźwignia A = 1 / ${fmtInt(N17)} + (${fmtInt(DATA17.x[IDX_A])} − ${fmtFixed(partsA.mean, 2)})² / ${fmtFixed(partsA.ssx, 1)} = ${fmtFixed(partsA.base, 3)} + ${fmtFixed(partsA.far, 3)} = ${levText(levA)}. Usuń sesję A.`,
  ],
  explanation: `Tylko sesja A zmienia wniosek. Ma dźwignię ${levText(levA)} i odległość Cooka ${cookText(cookA)}, więc sama przechyla prostą: bez niej nachylenie wynosi ${slopeText(A_FIT.slope)} (${pEq(A_FIT.p)}). Bez B, która ma największą resztę, nachylenie rośnie do ${slopeText(LOO[IDX_B].slope)} (${pEq(LOO[IDX_B].p)}), bo B leży w środku osi x. A to automatyczny test wydajności z bardzo dużą sceną, więc jej usunięcie ma uzasadnienie, a raport podaje wynik z nią i bez niej.`,
  samples: { correct: { [`u${IDX_A}`]: true }, wrong: { [`u${IDX_B}`]: true } },
};

// ───────────────────────────── 2. dźwignia sesji z 900 obiektami ─────────────────────────────

export const Z2_X = 9;
const p2 = leverageParts(Z2_X, DATA17.x);
const z2: NumericTask = {
  kind: 'liczbowe', id: '9.5-z2', title: `Dźwignia sesji z ${fmtInt(Z2_X * 100)} obiektami`,
  prompt: `Pytamy o sesję z ${fmtInt(Z2_X * 100)} obiektami (${setki(fmtInt(Z2_X))}) na tle ${fmtInt(N17)} sesji Areny, w których średnia liczba obiektów wynosi ${fmtFixed(p2.mean, 3)} setki, a suma kwadratów odchyleń x ${fmtFixed(p2.ssx, 2)}. We wzorze liczba sesji to ${fmtInt(N17)}. **Ile wynosi dźwignia tej sesji?** Wpisz wynik z trzema miejscami po przecinku.`,
  answer: p2.total, tolerance: 0.005, answerText: fmtFixed(p2.total, 3),
  mistakes: [
    { value: p2.far, tolerance: 0.002, message: 'To tylko drugi składnik wzoru, odległość od średniej. Brakuje 1 / liczba sesji.' },
    { value: p2.base, tolerance: 0.002, message: 'To samo 1 / liczba sesji, czyli dźwignia punktu leżącego dokładnie w średniej x. Brakuje składnika z odległością od średniej.' },
  ],
  hints: [
    'Użyj wzoru z kroku „Dźwignia”: dwa składniki, jeden zależy tylko od liczby sesji, drugi od odległości x od średniej.',
    `Odległość od średniej: ${fmtInt(Z2_X)} − ${fmtFixed(p2.mean, 3)}. Podnieś ją do kwadratu: ${fmtFixed((Z2_X - p2.mean) ** 2, 2)}.`,
    `dźwignia = 1 / ${fmtInt(N17)} + (${fmtInt(Z2_X)} − ${fmtFixed(p2.mean, 3)})² / ${fmtFixed(p2.ssx, 2)} = ${fmtFixed(p2.base, 4)} + ${fmtFixed((Z2_X - p2.mean) ** 2, 2)} / ${fmtFixed(p2.ssx, 2)} = ${fmtFixed(p2.base, 4)} + ${fmtFixed(p2.far, 4)} = ${fmtFixed(p2.total, 4)}`,
  ],
  solution: [
    `dźwignia = 1 / liczba sesji + (x − średnia x)² / suma kwadratów odchyleń x`,
    `(x − średnia x)² = (${fmtInt(Z2_X)} − ${fmtFixed(p2.mean, 3)})² = ${fmtFixed((Z2_X - p2.mean) ** 2, 2)}`,
    `dźwignia = ${fmtFixed(p2.base, 4)} + ${fmtFixed((Z2_X - p2.mean) ** 2, 2)} / ${fmtFixed(p2.ssx, 2)} = ${fmtFixed(p2.base, 4)} + ${fmtFixed(p2.far, 4)} = ${fmtFixed(p2.total, 4)}`,
  ],
  explanation: `Sesja z ${fmtInt(Z2_X * 100)} obiektami leży ${fmtFixed(Z2_X - p2.mean, 1)} setki od średniej, więc ma wyraźnie większą dźwignię niż punkt w środku (${fmtFixed(p2.base, 3)}), ale dużo mniejszą niż sesja A (${levText(levA)}), która leży ${fmtFixed(DATA17.x[IDX_A] - partsA.mean, 1)} setki od średniej. Dźwignia rośnie z kwadratem odległości.`,
  demo: { params: [], init: () => null, view: () => sceneOf({ ...baseSessions('sesje', DATA17, FULL, `${sesji(N17)} Areny. Pionowa kreska to średnia x.`), meanX: 1 }) },
  samples: { correct: fmtFixed(p2.total, 2), wrong: fmtFixed(p2.far, 3) },
};

// ───────────────────────────── 3. dobierz metodę ─────────────────────────────

export const Z3_LEV = 0.9, Z3_COOK = 5, Z3_VIF = 30;
const z3: MethodTask = {
  kind: 'dobierz-metode', id: '9.5-z3', title: 'Co zrobić z problemem w modelu',
  prompt: 'Cztery sytuacje z diagnostyki modelu. Do każdej dobierz, co z tym zrobić.',
  options: [
    { id: 'odporne', label: 'błędy odporne albo przekształcenie y (zob. 3.20)' },
    { id: 'pochodzenie', label: 'sprawdź pochodzenie punktu; raportuj z nim i bez' },
    { id: 'kolumny', label: 'usuń jedną z kolumn albo połącz je' },
    { id: 'krzywizna', label: 'dodaj krzywiznę (zob. 9.12)' },
  ],
  scenarios: [
    { id: 'a', text: 'Wykres reszt czasu klatki od obiektów ma kształt lejka: wąski przy małej liczbie obiektów, szeroki przy dużej. Środek wstęgi leży na zerze.', correct: 'odporne',
      why: 'Lejek nie psuje prostej, tylko przedziały i wartości p: zwykły błąd standardowy zakłada stały rozrzut. Błędy odporne poprawiają przedziały, a przekształcenie y (lekcja 3.20) może rozrzut wyrównać.' },
    { id: 'b', text: `Jedna sesja ma dźwignię ${fmtNum(Z3_LEV, 1)} i odległość Cooka ${fmtNum(Z3_COOK)}. Pozostałe sesje wyglądają zwyczajnie.`, correct: 'pochodzenie',
      why: 'Taka sesja psuje prostą: sama ją przechyla, więc wniosek zależy od jednego punktu. Dopóki nie wiesz, czym ta sesja jest (test, bot, błąd zapisu), nie usuwaj jej po cichu. Raportuj wynik z nią i bez niej.' },
    { id: 'c', text: `Obiekty i trójkąty w jednym modelu, czynnik inflacji ${fmtNum(Z3_VIF)}. Oba współczynniki nieistotne, a razem model przewiduje dobrze.`, correct: 'kolumny',
      why: 'Współliniowość psuje pojedyncze współczynniki: kolumny idą razem, więc model nie umie ich rozdzielić, a błędy standardowe rosną. Przewidywania zostają dobre. Zostaw jedną kolumnę albo połącz je w jedną.' },
    { id: 'd', text: 'Reszty prostej są dodatnie na skrajach osi x i ujemne w środku.', correct: 'krzywizna',
      why: 'To łuk: zły kształt psuje samą prostą, jej przewidywania są systematycznie chybione na skrajach. Błędy odporne tego nie naprawią, trzeba zmienić kształt modelu (lekcja 9.12).' },
  ],
  hints: [
    'Zapytaj, co dokładnie jest zepsute: prosta, przedziały, pojedyncze współczynniki czy kształt.',
    'Lejek psuje przedziały, łuk psuje kształt, współliniowość pojedyncze współczynniki, a punkt wpływowy samą prostą.',
    'a — lejek: błędy odporne; b — punkt wpływowy: pochodzenie i dwa wyniki; c — współliniowość: kolumny; d — łuk: krzywizna.',
  ],
  explanation: 'Każdy problem psuje co innego, więc ma inne lekarstwo: lejek przedziały (błędy odporne), punkt wpływowy prostą (sprawdź pochodzenie, raportuj z nim i bez), współliniowość pojedyncze współczynniki (jedna kolumna albo połączenie), łuk kształt (krzywizna).',
  samples: { correct: { a: 'odporne', b: 'pochodzenie', c: 'kolumny', d: 'krzywizna' }, wrong: { a: 'krzywizna', b: 'pochodzenie', c: 'kolumny', d: 'odporne' } },
};

export const tasks: Task[] = [z1, z2, z3];
