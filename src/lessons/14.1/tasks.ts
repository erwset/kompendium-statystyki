/**
 * Lekcja 14.1 — zadania: sylwetka danych bez struktury, kwadrat odległości, kolejność kroków,
 * najlepsze k w różnych jednostkach, błędy w raporcie segmentacji.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Env, FindErrorTask, ManipulationTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { DEFAULT_SEED_141, HAND, K_TRUE, N, Q, SIL_MISTAKE, bestKs, drawPlayers, fitBest, lessonWorld, rngs, silVerdict, spaceRows, sq, type Fit } from './model';
import { CAM_FLAT, cloudScene, sil2, v3 } from './scene';

const AREA_FLAT = SCENE_AREA.zadania;

// ───────────────────────────── 1. predykcja: sylwetka bez struktury ─────────────────────────────

const noneDemo: Demo<{ sil: number }> = {
  params: [],
  init: (env) => ({ sil: lessonWorld(env).none.curve[K_TRUE - 1].sil }),
  view: (_d, env) => cloudScene({ rows: lessonWorld(env).none.rows, labels: null, camera: CAM_FLAT, area: AREA_FLAT, caption: 'Jedna chmura graczy bez typów. Algorytm podzieli ją na k = 3 skupiska.' }),
};
const NONE_SIL = lessonWorld(makeEnv(DEFAULT_SEED_141, {})).none.curve[K_TRUE - 1].sil;

const z1: PredictTask = {
  kind: 'predykcja', id: '14.1-z1', title: 'Sylwetka chmury bez struktury',
  prompt: `Na scenie ${fmtInt(N)} graczy z jednej chmury — bez żadnych typów. Uruchamiamy k-średnich z k = ${K_TRUE} na danych wystandaryzowanych. **Jaka wyjdzie średnia sylwetka?**`,
  input: { type: 'slider', min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Czy w tej chmurze widać przerwy między grupami?',
    'Sylwetka mierzy, o ile gracz jest bliżej swoich niż graczy najbliższego obcego skupiska.',
    'Bez przerw gracz przy granicy ma do obcych prawie tak samo blisko jak do swoich (a ≈ b), więc jego sylwetka jest bliska zera; tylko gracze z głębi kawałka podnoszą średnią.',
  ],
  explanation: 'Algorytm zawsze zwraca trzy skupiska, ale w chmurze bez przerw średnia sylwetka jest niska. Z praktyki: do ok. 0,25 — brak struktury; od ok. 0,25 do 0,5 — struktura słaba i często sztuczna (tyle potrafi dać sama jedna chmura); powyżej ok. 0,5 — struktura wyraźna.',
  reveal: (answer, state, env) => {
    const s = (state as { sil: number } | undefined)?.sil ?? lessonWorld(env).none.curve[K_TRUE - 1].sil, g = Number(answer), verdict = silVerdict(g, s);
    const s3 = lessonWorld(env).curve[K_TRUE - 1].sil;
    return {
      truthText: sil2(s), verdict,
      comment: g >= SIL_MISTAKE
        ? `Algorytm znalazł trzy grupy, ale nie są wyraźne: sylwetka ${sil2(s)}. Dane z trzema typami dają ${sil2(s3)}.`
        : `Dla porównania dane z trzema typami dają ${sil2(s3)}. Do ok. 0,25 — brak struktury, od 0,25 do 0,5 — słaba i często sztuczna, powyżej ok. 0,5 — wyraźna.`,
    };
  },
  demo: noneDemo,
  samples: { correct: Math.round(NONE_SIL * 20) / 20, wrong: 0.7 },
};

// ───────────────────────────── 2. liczbowe: kwadrat odległości ─────────────────────────────

const dB = Q.map((v, j) => Math.abs(v - HAND.B[j]));
const dA = Q.map((v, j) => Math.abs(v - HAND.A[j]));
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.1-z2', title: 'Kwadrat odległości od środka',
  prompt: `Gracz Q ma Arenę ${Q[0]} min, ${Q[1]} teleportów i sesję ${Q[2]} min: Q = ${v3(Q)}. Środki skupisk: A = ${v3(HAND.A)}, B = ${v3(HAND.B)}. **Ile wynosi kwadrat odległości Q od B?**`,
  answer: sq(Q, HAND.B), tolerance: 0.5, answerText: fmtInt(sq(Q, HAND.B)),
  mistakes: [
    { value: dB.reduce((a, b) => a + b, 0), message: 'To suma różnic bez podnoszenia do kwadratu.' },
    { value: Math.sqrt(sq(Q, HAND.B)), tolerance: 0.05, message: 'To już odległość (po pierwiastku), a pytanie jest o jej kwadrat.' },
    { value: sq(Q, HAND.A), message: 'To kwadrat odległości od A, nie od B.' },
  ],
  hints: [
    'Policz różnice cecha po cesze między Q i B.',
    `Różnice: ${dB.map((x) => fmtInt(x)).join(', ')}. Teraz każdą podnieś do kwadratu.`,
    `kwadrat odległości = ${dB.map((x) => `${fmtInt(x)}²`).join(' + ')} = ${dB.map((x) => fmtInt(x * x)).join(' + ')} = ${fmtInt(sq(Q, HAND.B))}`,
  ],
  solution: [`kwadrat odległości Q–B = ${dB.map((x) => `${fmtInt(x)}²`).join(' + ')} = ${dB.map((x) => fmtInt(x * x)).join(' + ')} = ${fmtInt(sq(Q, HAND.B))}`, `Dla porównania Q–A: ${dA.map((x) => fmtInt(x * x)).join(' + ')} = ${fmtInt(sq(Q, HAND.A))} — Q należy do skupiska A.`],
  explanation: `Kwadrat odległości to suma kwadratów różnic cech. Do A wychodzi tylko ${fmtInt(sq(Q, HAND.A))}, więc Q trafiłby do skupiska A.`,
  samples: { correct: fmtInt(sq(Q, HAND.B)), wrong: fmtInt(dB.reduce((a, b) => a + b, 0)) },
};

// ───────────────────────────── 3. kolejność ─────────────────────────────

const z3: OrderTask = {
  kind: 'kolejnosc', id: '14.1-z3', title: 'Kolejność kroków k-średnich',
  prompt: 'Ułóż kroki segmentacji graczy algorytmem k-średnich we właściwej kolejności.',
  items: [
    { id: 'std', text: 'Wystandaryzuj cechy.', why: 'Odległość liczymy od pierwszego przypisania — cechy muszą mieć wspólną skalę już wtedy, nie dopiero „przed raportem”.' },
    { id: 'k', text: 'Wybierz k.', why: 'Algorytm nie wybiera liczby skupisk sam — dostaje ją z góry.' },
    { id: 'start', text: 'Wylosuj k środków startowych.', why: 'Potrzebny punkt zaczepienia dla pierwszego przypisania.' },
    { id: 'przypisz', text: 'Przypisz każdego gracza do najbliższego środka.', why: 'Pierwszy podział względem środków startowych.' },
    { id: 'przesun', text: 'Przesuń każdy środek do średniej swoich graczy.', why: 'Środek staje się typowym graczem swojego skupiska.' },
    { id: 'powtorz', text: 'Powtarzaj przypisanie i przesunięcie, aż przypisania przestaną się zmieniać.', why: 'Każdy obrót nie zwiększa sumy kwadratów, więc algorytm staje.' },
    { id: 'starty', text: 'Powtórz całość z kilku startów i zostaw podział o najmniejszej sumie kwadratów.', why: 'Pojedynczy start może utknąć w gorszym podziale.' },
  ],
  hints: [
    'Zastanów się, od którego kroku algorytm liczy odległości.',
    'Standaryzacja musi być przed pierwszym liczeniem odległości, a wybór najlepszego z kilku startów — na samym końcu.',
    'Kolejność: standaryzacja → k → start → przypisz → przesuń → powtarzaj → kilka startów.',
  ],
  explanation: 'Typowa pomyłka to standaryzacja na końcu („przed raportem”). Wtedy algorytm liczył odległości w surowych jednostkach i cecha o największych liczbach już zdecydowała o podziale.',
  samples: { correct: ['std', 'k', 'start', 'przypisz', 'przesun', 'powtorz', 'starty'], wrong: ['k', 'start', 'przypisz', 'przesun', 'powtorz', 'starty', 'std'] },
};

// ───────────────────────────── 4. manipulacja: najlepsze k a jednostki ─────────────────────────────

export const Z4_KS = [2, 3, 4, 5, 6];
interface Z4State { fits: Fit[] }
const z4memo = new Map<string, Z4State>();
export function z4State(env: Env): Z4State {
  const seconds = env.params.sekundy === true, standardize = env.params.standaryzacja !== false;
  const key = `${env.seed}|${seconds}|${standardize}`;
  let st = z4memo.get(key);
  if (!st) {
    const g = rngs(env), { rows, truth } = drawPlayers(g.data), space = spaceRows(rows, { seconds, standardize });
    st = { fits: Z4_KS.map((k) => fitBest(rows, truth, space, k, g.fit)) };
    if (z4memo.size > 16) z4memo.clear();
    z4memo.set(key, st);
  }
  return st;
}
const z4k = (env: Env): number => Math.round(Number(env.params.k ?? Z4_KS[0]));
const z4Demo: Demo<Z4State> = {
  params: [
    { id: 'k', label: 'Liczba skupisk k', kind: 'slider', default: Z4_KS[0], min: Z4_KS[0], max: Z4_KS[Z4_KS.length - 1], step: 1, format: (v) => fmtInt(v) },
    { id: 'sekundy', label: 'Sesja w sekundach', kind: 'toggle', default: false },
    { id: 'standaryzacja', label: 'Standaryzacja', kind: 'toggle', default: true },
  ],
  init: (env) => z4State(env),
  view: (d, env) => {
    const f = d.fits[Z4_KS.indexOf(z4k(env))], g = rngs(env), { rows } = drawPlayers(g.data);
    return cloudScene({ rows, labels: f.labels, centers: f.centers, seconds: env.params.sekundy === true, camera: CAM_FLAT, area: AREA_FLAT, caption: `k = ${f.k}` });
  },
  readouts: (d, env) => {
    const f = d.fits[Z4_KS.indexOf(z4k(env))];
    return [{ label: `średnia sylwetka przy k = ${f.k}`, text: sil2(f.sil), value: f.sil, strong: true }];
  },
};
const Z4_CORRECT_K = bestKs(z4State(makeEnv(DEFAULT_SEED_141, { sekundy: true, standaryzacja: false })).fits)[0];
const z4: ManipulationTask = {
  kind: 'manipulacja', id: '14.1-z4', title: 'Najlepsze k zależy od jednostek',
  prompt: 'Najpierw ustaw k tak, żeby średnia sylwetka była największa. Potem włącz „Sesja w sekundach” i wyłącz „Standaryzacja” — **znajdź k, które teraz ma najwyższą sylwetkę**.',
  demo: z4Demo,
  check: (state, env) => {
    const d = state as Z4State, f = d.fits[Z4_KS.indexOf(z4k(env))], best = bestKs(d.fits);
    const raw = env.params.sekundy === true && env.params.standaryzacja === false;
    const now = `Sylwetka przy k = ${f.k} wynosi ${sil2(f.sil)}.`;
    if (!raw) return { ok: false, status: `${now} ${best.includes(f.k) ? 'To najwyższa sylwetka przy tych ustawieniach. Teraz włącz sekundy i wyłącz standaryzację.' : 'Szukaj k z najwyższą sylwetką, potem zmień jednostkę i standaryzację.'}` };
    return best.includes(f.k)
      ? { ok: true, status: `${now} To najwyższa sylwetka na surowych danych w sekundach.` }
      : { ok: false, status: `${now} Przy tych ustawieniach któreś inne k ma wyższą sylwetkę.` };
  },
  hints: [
    'Przy każdych ustawieniach przejdź suwakiem wszystkie k i zapamiętaj najwyższą sylwetkę.',
    'Na danych wystandaryzowanych szczyt jest przy liczbie prawdziwych typów. W sekundach liczy się prawie tylko długość sesji.',
    'W sekundach bez standaryzacji odległość mierzy prawie tylko długość sesji. Sprawdź sylwetkę przy każdym k od 2 do 6 i zostaw k z najwyższą — szczyt wypada przy innym k niż na danych wystandaryzowanych.',
  ],
  explanation: 'Najlepsze k zmienia się razem z jednostką. W sekundach odległość mierzy prawie tylko długość sesji, a sesje dzielą się na krótkie i długie — stąd szczyt przy innym k i sylwetka, która bywa nawet wyższa niż na danych wystandaryzowanych. To nie znaczy, że ten podział jest lepszy: sylwetek policzonych w różnych skalach nie da się porównywać. Wybór liczby skupisk na niestandaryzowanych danych mierzy jednostki, nie graczy.',
  samples: { correct: { sekundy: true, standaryzacja: false, k: Z4_CORRECT_K }, wrong: { sekundy: false, standaryzacja: true, k: K_TRUE } },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.1-z5', title: 'Raport segmentacji',
  prompt: 'Zaznacz zdania raportu, które zawierają błąd.',
  context: 'Raport działu analiz: segmentacja graczy Stacji algorytmem k-średnich na trzech cechach (Arena, teleporty, długość sesji).',
  segments: [
    { id: 's1', text: 'Cechy wystandaryzowaliśmy, żeby minuty i liczby teleportów ważyły tyle samo.', isError: false, why: 'Dobrze: bez standaryzacji cecha o największych liczbach zagłuszyłaby resztę.' },
    { id: 's2', text: 'Wybraliśmy k = 6, bo suma kwadratów wewnątrz skupisk była przy k = 6 najmniejsza.', isError: true, why: 'Suma kwadratów spada z każdym dodanym skupiskiem — najmniejsza jest zawsze przy największym k. Trzeba szukać łokcia albo najwyższej sylwetki.' },
    { id: 's3', text: 'Uruchomiliśmy algorytm z 10 startów i zostawiliśmy najlepszy podział.', isError: false, why: 'Dobrze: pojedynczy start może utknąć w gorszym podziale.' },
    { id: 's4', text: 'Skoro algorytm zwrócił 6 segmentów, w bazie jest 6 typów graczy.', isError: true, why: 'Algorytm zawsze zwraca tyle grup, ile mu kazano. Dowodem są sylwetka, porównanie z danymi bez struktury i stabilność (lekcja 14.3).' },
  ],
  correctReasoning: 'Cechy wystandaryzowane, algorytm z 10 startów — to dobrze. Liczbę skupisk wybieramy łokciem i sylwetką, nie najmniejszą sumą kwadratów. A to, że algorytm zwrócił 6 grup, nie dowodzi istnienia 6 typów.',
  hints: ['Dwa zdania mają błąd.', 'Jedno dotyczy wyboru k, drugie — wniosku z samego faktu, że algorytm coś zwrócił.', 'Błędne są zdania o k = 6 wybranym po najmniejszej sumie kwadratów i o „6 typach w bazie”.'],
  explanation: 'Suma kwadratów zawsze spada z k, a k-średnich zawsze zwraca k grup — żadne z tych zdań nie mówi nic o prawdziwych typach.',
  samples: { correct: ['s2', 's4'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
