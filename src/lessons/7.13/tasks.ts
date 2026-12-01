/** Lekcja 7.13 — zadania: średnia przekonania, jak czytać szansę poprawy, predykcja przy większych próbach. */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtP, krotnie } from '../../engine/format';
import type { ChoiceTask, Demo, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import {
  BUILD_AFTER, BUILD_BEFORE, DATA, DATA_BIG, DRAWS, FLAT, STREAM_TASK, TASK_BUILD, TIMES, SURE_ENOUGH, countAbove, drawPairs, freqTest, meanFromCounts, summarize,
  type Draws, type Summary,
} from './model';
import { CAM_SMALL, CURVE_DOM, GEO_ALONE, betaText, curveChart, pct1, rangeText } from './scene';

const BUILD_NEW = '1.6';

// ───────────────────────────── zadanie 1 ─────────────────────────────

const Z1_MEAN = meanFromCounts(FLAT, TASK_BUILD.k, TASK_BUILD.n) * 100;
const Z1_RAW = (TASK_BUILD.k / TASK_BUILD.n) * 100;
const Z1_NO_VIRTUAL_ABOVE = (TASK_BUILD.k / (TASK_BUILD.n + 2)) * 100;
/** Typowa pomyłka lustrzana: wirtualna awaria dodana, wirtualne sesje nie. */
export const Z1_NO_VIRTUAL_SESSIONS = ((TASK_BUILD.k + 1) / TASK_BUILD.n) * 100;
const z1: NumericTask = {
  kind: 'liczbowe', id: '7.13-z1', title: 'Średnia przekonania o buildzie 1.6', unit: '%',
  prompt: `Build ${BUILD_NEW}: ${fmtInt(TASK_BUILD.k)} awarii w ${fmtInt(TASK_BUILD.n)} sesjach. Przekonanie wstępne jest płaskie, ${betaText(FLAT)}. Jaka jest średnia przekonania zaktualizowanego? Podaj ją jako odsetek.`,
  answer: Z1_MEAN, tolerance: 0.05, answerText: `${fmtNum(Z1_MEAN, 1)}%`,
  mistakes: [
    { value: Z1_NO_VIRTUAL_SESSIONS, tolerance: 0.015, message: 'Do awarii dodano wirtualną awarię, ale do sesji nie dodano wirtualnych. Przekonanie płaskie dokłada jedną awarię i jedną sesję bez awarii, czyli razem dwie sesje.' },
    { value: Z1_NO_VIRTUAL_ABOVE, tolerance: 0.03, message: 'Do sesji dodano dwie wirtualne, ale do awarii nie dodano wirtualnej. Przekonanie wstępne dokłada jedną awarię i jedną sesję bez awarii, więc w liczniku też jest poprawka.' },
    { value: Z1_RAW, tolerance: 0.05, message: 'To zwykły odsetek awarii w danych. Przekonanie wstępne dokłada jedną awarię i jedną sesję bez awarii, więc średnia przekonania jest trochę inna.' },
  ],
  hints: [
    'Przekonanie wstępne płaskie to jedna wirtualna awaria i jedna wirtualna sesja bez awarii, dołożone do danych (lekcja 6.12).',
    'Do liczby awarii dodaj 1, a do liczby sesji dodaj 2: tyle sesji razem mają dane i przekonanie wstępne.',
    `średnia = (awarie + 1) / (sesje + 2) = (${fmtInt(TASK_BUILD.k)} + 1) / (${fmtInt(TASK_BUILD.n)} + 2) = ${fmtInt(TASK_BUILD.k + 1)} / ${fmtInt(TASK_BUILD.n + 2)} = ${fmtFixed(Z1_MEAN, 2)}%`,
  ],
  solution: [
    `średnia przekonania = (awarie + 1) / (sesje + 2) = (${fmtInt(TASK_BUILD.k)} + 1) / (${fmtInt(TASK_BUILD.n)} + 2) = ${fmtInt(TASK_BUILD.k + 1)} / ${fmtInt(TASK_BUILD.n + 2)} = ${fmtFixed(Z1_MEAN, 2)}%`,
  ],
  explanation: `Przekonanie zaktualizowane to beta(${fmtInt(TASK_BUILD.k + 1)}, ${fmtInt(TASK_BUILD.n - TASK_BUILD.k + 1)}). Jego średnia leży o włos od zwykłego odsetka ${fmtNum(Z1_RAW)}%, bo dwie wirtualne sesje to niewiele przy ${fmtInt(TASK_BUILD.n)} prawdziwych.`,
  samples: { correct: fmtNum(Z1_MEAN, 1), wrong: fmtNum(Z1_RAW, 0) },
};

// ───────────────────────────── zadanie 2 ─────────────────────────────

const FLAT_SUM = summarize(FLAT, DATA);
const TEST = freqTest(DATA)!;
const CHANCE0 = fmtPct(FLAT_SUM.chance, 0);
const COMPLEMENT = fmtPct(1 - Math.round(FLAT_SUM.chance * 100) / 100, 0);
const z2: ChoiceTask = {
  kind: 'wybor', id: '7.13-z2', title: 'Jak czytać szansę poprawy',
  prompt: `Analiza podaje: „szansa, że build ${BUILD_AFTER} ma niższy odsetek awarii niż build ${BUILD_BEFORE}, wynosi ${CHANCE0} (przekonanie wstępne płaskie)”. Które zdanie poprawnie opisuje ten wynik?`,
  options: [
    { id: 'a', text: `Przy płaskim przekonaniu wstępnym i tych danych w ${CHANCE0} wiarygodnych par odsetków (po jednym z każdej krzywej) odsetek po jest niższy.`, correct: true,
      why: 'Tak. Szansa poprawy to udział wiarygodnych par odsetków z obu przekonań zaktualizowanych, w których build po ma niższy odsetek awarii. Zależy od przekonania wstępnego, dlatego trzeba je podać.' },
    { id: 'b', text: `Jest ${COMPLEMENT} szans, że wynik to przypadek.`, correct: false,
      why: `Kusi, bo ${fmtPct(1, 0)} − ${CHANCE0} = ${COMPLEMENT} brzmi jak „szansa przypadku”. Ale to język wartości p w przebraniu: „przypadek” liczy się przy założeniu, że buildy się nie różnią. Szansa poprawy niczego takiego nie zakłada, mówi o prawdziwych odsetkach po zobaczeniu danych.` },
    { id: 'c', text: `Test jest istotny na poziomie ${fmtFixed(1 - Math.round(FLAT_SUM.chance * 100) / 100, 2)}.`, correct: false,
      why: `Kusi, bo 1 − ${fmtFixed(Math.round(FLAT_SUM.chance * 100) / 100, 2)} = ${fmtFixed(1 - Math.round(FLAT_SUM.chance * 100) / 100, 2)}. Ale poziom istotności ustala się przed badaniem, a wartość p nie zależy od przekonania wstępnego. Tu p jednostronne to ${fmtP(TEST.oneSided)}, więc liczby się prawie zgadzają, ale to inna wielkość: zgadza się tylko przy płaskim przekonaniu i dużej próbie.` },
    { id: 'd', text: `Losowa sesja na buildzie ${BUILD_AFTER} ma ${CHANCE0} szans, że będzie bez awarii.`, correct: false,
      why: `Kusi, bo ${CHANCE0} stoi obok nazwy buildu. Ale build ${BUILD_AFTER} ma ok. ${pct1(FLAT_SUM.meanA)} sesji z awarią, więc bez awarii ok. ${pct1(1 - FLAT_SUM.meanA)}. Szansa poprawy mówi o odsetkach prawdziwych, a nie o losowej sesji. Nie myl jej też ze szansą przewagi (lekcja 7.5), która dotyczy losowej pary sesji.` },
  ],
  hints: [
    'Zapytaj, o co dokładnie pyta ta liczba: o losową sesję, o przypadek, czy o prawdziwe odsetki obu buildów?',
    'Szansa poprawy powstaje z krzywych przekonań, a nie z założenia „buildy się nie różnią”.',
    `Z obu krzywych losujemy po jednym odsetku. Odsetek par, w których „po” jest niższe, to ${CHANCE0}. To zdanie o wiarygodnych wartościach, przy podanym przekonaniu wstępnym.`,
  ],
  explanation: 'Szansa poprawy jest odpowiedzią na pytanie o prawdziwe odsetki obu buildów, przy podanym przekonaniu wstępnym. Nie jest ani wartością p, ani szansą przypadku, ani odsetkiem sesji bez awarii.',
  samples: { correct: ['a'], wrong: ['b'] },
};

// ───────────────────────────── zadanie 3 ─────────────────────────────

interface BigState {
  draws: Draws;
  sum: Summary;
}
const BIG_SUM = summarize(FLAT, DATA_BIG);
const demoBig: Demo<BigState> = {
  params: [],
  init: (env) => ({ sum: BIG_SUM, draws: drawPairs(env, BIG_SUM.postB, BIG_SUM.postA, DRAWS, STREAM_TASK) }),
  view: (s): SceneSpec => {
    const ch = curveChart({
      geo: GEO_ALONE, dom: CURVE_DOM, prior: FLAT, posts: { before: s.sum.postB, after: s.sum.postA }, grow: 1, counts: DATA_BIG,
      priorLabel: `przekonanie wstępne ${betaText(FLAT)}`, title: '', legend: true,
    });
    return { camera: CAM_SMALL, actors: [...ch.actors, { kind: 'labels', id: 'podpisy', items: ch.labels }], caption: 'Przekonania zaktualizowane po dziesięciokrotnie większych próbach, te same odsetki.' };
  },
};

const z3: PredictTask = {
  kind: 'predykcja', id: '7.13-z3', title: 'Dziesięć razy więcej sesji',
  prompt: `Zwiększamy obie próby ${fmtInt(TIMES)} razy przy tych samych odsetkach: build ${BUILD_BEFORE} — ${fmtInt(DATA_BIG.kB)} awarii w ${fmtInt(DATA_BIG.nB)} sesjach, build ${BUILD_AFTER} — ${fmtInt(DATA_BIG.kA)} w ${fmtInt(DATA_BIG.nA)}. Przekonanie wstępne zostaje płaskie. **Jaka będzie teraz szansa, że build ${BUILD_AFTER} ma niższy odsetek awarii niż build ${BUILD_BEFORE}?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 50, max: 100, step: 1, format: (v) => `${fmtNum(v, 0)}%` },
  demo: demoBig,
  hints: [
    'Odsetki w danych się nie zmieniają, zmienia się liczba sesji.',
    'Więcej sesji zwęża krzywe przy tych samych środkach. Zastanów się, co to robi z nakładaniem się krzywych.',
    `Przedziały wiarygodności 95%: build ${BUILD_BEFORE} ${rangeText(BIG_SUM.ciB)}, build ${BUILD_AFTER} ${rangeText(BIG_SUM.ciA)}. Nie nakładają się, więc praktycznie każda para ma niższy odsetek „po”.`,
  ],
  explanation: `Więcej danych zwęża przekonania (ok. ${krotnie(Math.sqrt(TIMES))} przy ${fmtInt(TIMES)} razy większych próbach), a środki stoją w miejscu. Przedziały przestają nachodzić, więc szansa poprawy zbliża się do 100%. Przekonanie wstępne, płaskie albo nawet z historii, przestaje mieć znaczenie.`,
  reveal: (answer, state) => {
    const d = (state as BigState).draws;
    const c = countAbove(d.diff, 0);
    const g = Number(answer) / 100;
    const verdict = g >= SURE_ENOUGH ? 'trafione' : g >= 0.97 ? 'blisko' : 'daleko';
    return {
      truthText: `${fmtInt(c)} z ${fmtInt(d.diff.length)} par (rachunek: ponad 99,99%)`,
      verdict,
      comment:
        verdict === 'trafione'
          ? `Tak. Przy ${fmtInt(TIMES)} razy większych próbach krzywe są ok. ${krotnie(Math.sqrt(TIMES))} węższe, ich przedziały przestają nachodzić na siebie, więc prawie każda para ma niższy odsetek „po”.`
          : `Odsetki są te same, ale krzywe zwęziły się ok. ${krotnie(Math.sqrt(TIMES))}, a ich środki (${pct1(BIG_SUM.meanB)} i ${pct1(BIG_SUM.meanA)}) stoją w miejscu. Przedziały wiarygodności już się nie nakładają, więc szansa jest bliska 100%.`,
    };
  },
  samples: { correct: 100, wrong: Math.round(FLAT_SUM.chance * 100) },
};

export const tasks: Task[] = [z1, z2, z3];
export { BIG_SUM };
