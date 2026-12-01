/**
 * Lekcja 8.B6 — zadania: trzy stałe z fabryk szablonu karty (policz szansę przewagi ręcznie, znajdź błąd w notatce,
 * złam założenie suwakiem stosunku rozrzutów). Liczby liczone z tych samych danych co teksty (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env } from '../../engine/types';
import { median } from '../../stats/describe';
import { normalSf } from '../../stats/dist';
import { brunnerMunzel } from '../../stats/htest';
import { ALPHA, N_AFTER, N_BEFORE, NO_ADVANTAGE, OFFLINE, RATIOS, SD_BEFORE, ratioRates, placements } from './model';

const WORLDS_TASK = 5000;
const THRESHOLD = 0.06;
const STREAM_RATIO = 7;

// ───────────────────────────── stałe 1: policz szansę przewagi ręcznie ─────────────────────────────

const Z1_BEFORE = [12.0, 12.4, 12.8, 13.1];
const Z1_AFTER = [10.2, 11.9, 13.5, 15.0];
const list = (xs: number[]): string => xs.map((x) => fmtFixed(x, 1)).join('; ');
const { u: z1U, v: z1V } = placements(Z1_BEFORE, Z1_AFTER);
const z1Pairs = Z1_BEFORE.length * Z1_AFTER.length;
const z1Wins = z1V.reduce((a, b) => a + b, 0);
const z1PHat = z1Wins / z1Pairs;
const winsList = (xs: Float64Array): string => Array.from(xs, (x) => fmtNum(x, 0)).join(', ');

const byHand = byHandTask({
  id: '8.B6-z1',
  title: 'Szansa przewagi na czterech sesjach',
  prompt: `Przed: ${list(Z1_BEFORE)} ms. Po: ${list(Z1_AFTER)} ms. Ile wynosi szansa przewagi „po wolniejsze niż przed” (odsetek par, w których sesja „po” ma dłuższy czas klatki)?`,
  result: brunnerMunzel(Z1_BEFORE, Z1_AFTER),
  answer: z1PHat,
  digits: 2,
  tolerance: 0.01,
  solution: [
    `Par jest ${fmtInt(Z1_BEFORE.length)} × ${fmtInt(Z1_AFTER.length)} = ${fmtInt(z1Pairs)}.`,
    `Dla każdej sesji „po” liczymy, ile sesji „przed” ma od niej krótszy czas: ${Z1_AFTER.map((x, j) => `${fmtFixed(x, 1)} — ${fmtNum(z1V[j], 0)}`).join('; ')}.`,
    `Wygrane sesji „po”: ${Array.from(z1V, (x) => fmtNum(x, 0)).join(' + ')} = ${fmtNum(z1Wins, 0)}, więc szansa przewagi = ${fmtNum(z1Wins, 0)} / ${fmtInt(z1Pairs)} = ${fmtFixed(z1PHat, 2)}.`,
  ],
  mistakes: [
    { value: z1V[z1V.length - 1] / z1Pairs, message: 'Liczona jest tylko jedna sesja „po”. Szansa przewagi bierze pod uwagę wszystkie pary, także te, w których przewyższają pozostałe sesje „po”.' },
    { value: median(Z1_AFTER) > median(Z1_BEFORE) ? 1 : 0, message: 'To porównanie median, a nie par. Szansa przewagi to odsetek par, w których „po” jest wolniejsze.' },
    { value: z1Wins, message: 'To liczba par, nie odsetek. Podziel ją przez liczbę wszystkich par.' },
  ],
  hints: [
    `Porównujemy każdą sesję „po” z każdą sesją „przed”: takich par jest ${fmtInt(z1Pairs)}.`,
    'Dla każdej sesji „po” policz, ile sesji „przed” jest od niej szybszych (ma krótszy czas klatki).',
    `${Array.from(z1V, (x) => fmtNum(x, 0)).join(' + ')} = ${fmtNum(z1Wins, 0)}, a ${fmtNum(z1Wins, 0)} / ${fmtInt(z1Pairs)} = ${fmtFixed(z1PHat, 2)}.`,
  ],
  explanation: `Szansa przewagi wynosi ${fmtFixed(z1PHat, 2)}, a rozkłady są wyraźnie różne: liczby przewyższonych sesji: dla sesji „po” ${winsList(z1V)} (rozrzucone), dla sesji „przed” ${winsList(z1U)} (stałe). Mann–Whitney tego rozrzutu nie widzi. Brunner–Munzel liczy z niego błąd standardowy osobno w każdej grupie.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_BEFORE = 80;
const E_AFTER = 15;
const E_PHAT = 0.68;
const eU = E_PHAT * E_BEFORE * E_AFTER;
const eSd = Math.sqrt((E_BEFORE * E_AFTER * (E_BEFORE + E_AFTER + 1)) / 12);
const eP = Math.min(1, 2 * normalSf((Math.abs(eU - (E_BEFORE * E_AFTER) / 2) - 0.5) / eSd));

const findError = findErrorTask({
  id: '8.B6-z2',
  context: 'Notatka analityka po teście streamingu tekstur w Holu (czas klatki sesji, średni sprzęt).',
  segments: [
    { text: `Przed ${fmtInt(E_BEFORE)} sesji (wąsko), po ${fmtInt(E_AFTER)} (szeroko), mediany prawie równe.`, isError: false, why: 'Dobrze: to opis danych. Nierówne grupy, różny rozrzut i równe mediany to dokładnie ten układ, w którym Mann–Whitney bywa zawodny.' },
    { text: `Mann–Whitney: p = ${fmtNum(eP, 2)}, więc nowa wersja jest zwykle wolniejsza.`, isError: true, why: 'Przy różnych rozrzutach i nierównych grupach alarm Manna–Whitneya może pochodzić z samego rozrzutu. Taki wniosek wymaga testu, który liczy szum osobno w grupach (Brunner–Munzel).' },
    { text: `Liczę też szansę przewagi: ${fmtNum(E_PHAT, 2)}.`, isError: false, why: `Dobrze: szansa przewagi to miara efektu, której wartość p nie zastępuje. Trzeba ją tylko porównać z ${fmtNum(NO_ADVANTAGE, 1)} uczciwym szumem.` },
    { text: 'Rozrzut się zmienił, ale to nie nasza sprawa.', isError: true, why: 'To osobna, ważna wiadomość: stabilność czasu klatki się zmieniła. Czy rozrzuty się różnią, sprawdza się osobno (zob. 8.B14).' },
  ],
  correctReasoning: `Samo p Manna–Whitneya (${fmtNum(eP, 2)}) nie wystarcza przy różnych rozrzutach i nierównych grupach: trzeba je sprawdzić testem Brunnera–Munzela. Zmiana rozrzutu jest osobnym wynikiem (8.B14). Zdania pierwsze i trzecie są poprawne.`,
  hints: ['Jakie założenie ma Mann–Whitney w świecie bez efektu i czy tu stoi?', 'Rozważ każde zdanie osobno: które wyciąga więcej wniosków, niż pozwalają dane?', 'Błędne są zdanie drugie (wniosek z samego Manna–Whitneya) i czwarte (rozrzut to osobna wiadomość).'],
  explanation: 'Alarm przy różnych rozrzutach i nierównych grupach bywa pozorny, a sama zmiana rozrzutu jest wynikiem wartym osobnej uwagi.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const ratioMemo = new Map<number, { mw: number[]; bm: number[] }>();
function ratioWorlds(env: Env): { mw: number[]; bm: number[] } {
  let r = ratioMemo.get(env.seed);
  if (!r) {
    r = ratioRates(env.rng(STREAM_RATIO).fork(), RATIOS, WORLDS_TASK);
    ratioMemo.set(env.seed, r);
  }
  return r;
}

const breakAssumption = breakAssumptionTask({
  id: '8.B6-z3',
  title: 'Złam założenie: różny rozrzut',
  prompt: `Scena kroku „świat bez efektu”: ${fmtInt(N_BEFORE)} sesji „przed” (odchylenie ${fmtNum(SD_BEFORE, 0)} ms) i ${fmtInt(N_AFTER)} sesji „po”, mediany równe, efektu nie ma. Suwak „rozrzut po / rozrzut przed” zmienia rozrzut grupy „po”. Znajdź **najmniejszy** stosunek rozrzutów, przy którym Mann–Whitney alarmuje w ponad ${fmtPct(THRESHOLD, 0)} światów.`,
  param: { id: 'ratio', label: 'rozrzut po / rozrzut przed', values: [...RATIOS], format: (v) => fmtNum(v, 1) },
  rates: (env) => ratioWorlds(env).mw,
  threshold: THRESHOLD,
  pick: 'smallest',
  expected: RATIOS[1],
  worlds: WORLDS_TASK,
  rateName: 'fałszywe alarmy Manna–Whitneya',
  readouts: (value, env) => {
    const k = (RATIOS as readonly number[]).indexOf(value);
    const bm = ratioWorlds(env).bm[k];
    return [{ label: 'fałszywe alarmy Brunnera–Munzela', text: fmtPct(bm, 1), value: bm }];
  },
  hints: [
    'Przy stosunku równym 1 oba rozrzuty są takie same, więc założenie Manna–Whitneya stoi.',
    'Już niewielka różnica rozrzutów przy nierównych grupach potrafi dać za dużo alarmów.',
    `Odsetek alarmów wynosi ok. ${fmtPct(OFFLINE.mw[0], 1)} przy stosunku ${fmtNum(RATIOS[0], 0)} i ok. ${fmtPct(OFFLINE.mw[1], 1)} przy ${fmtNum(RATIOS[1], 1)} (długa symulacja), więc próg ${fmtPct(THRESHOLD, 0)} przekracza dopiero ${fmtNum(RATIOS[1], 1)}.`,
  ],
  explanation: `Mann–Whitney liczy szum tak, jakby obie grupy miały ten sam rozkład. Już przy stosunku rozrzutów ${fmtNum(RATIOS[1], 1)} alarmów jest wyraźnie więcej niż dopuszczone ${fmtPct(ALPHA)}, a przy ${fmtNum(RATIOS[3], 0)} — ok. ${krotnie(OFFLINE.mw[3] / ALPHA, 1)} więcej. Brunner–Munzel trzyma się blisko ${fmtPct(ALPHA)} przy każdym ustawieniu (długa symulacja: ${fmtList(OFFLINE.bm.map((x) => fmtPct(x, 1)))}).`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
