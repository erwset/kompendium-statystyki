/**
 * Lekcja 7.2 — zadania. Liczby kluczy liczone tu (przeliczone w Pythonie; test lekcji pilnuje wartości).
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  ALPHA, EFFECT, EXPERIMENTS, PER_GROUP, POWER, PPV_TARGET, P_REPORTED, SHARE_MAX, SHARE_MIN, SHARE_STEP, TASK2_ANSWER,
  TASK2_EXPERIMENTS, TASK2_HI, TASK2_LO, bellP, binGuessVerdict, ppv, stepNo,
} from './model';
import { STATEMENTS, mixBarScene } from './scene';

const A = fmtNum(ALPHA);
const k = stepNo;

// ───────────────────────────── zadanie 1: dwanaście zdań ─────────────────────────────

const trueIds = STATEMENTS.filter((s) => s.correct).map((s) => s.id);
const no = (id: string): number => STATEMENTS.findIndex((s) => s.id === id) + 1;

const z1: ChoiceTask = {
  kind: 'wybor', id: '7.2-z1', title: 'Dwanaście zdań o jednym wyniku', multiple: true,
  prompt: `Wynik: ${fmtNum(EFFECT)} ms, p = ${fmtNum(P_REPORTED)} (${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji). Zaznacz **wszystkie** zdania prawdziwe.`,
  options: STATEMENTS.map((s, i) => ({ id: s.id, text: `${i + 1}. ${s.text}`, correct: s.correct, why: s.why })),
  hints: [
    'Każde zdanie przetłumacz na pytanie: szansa czego i pod jakim warunkiem?',
    `Zdania ${no('s2')}–${no('s4')} odwracają warunek albo mówią o przyszłości — przypomnij sobie kroki ${k('mieszanka')}–${k('taniec')}. Zdania ${no('s5')} i ${no('s9')} wiążą p z wielkością efektu — krok ${k('wielkosc')}.`,
    `Prawdziwe: ${fmtList(trueIds.map((id) => String(no(id))))}. Fałszywe: ${fmtList(STATEMENTS.filter((s) => !s.correct).map((s) => `${no(s.id)} (${s.where})`))}.`,
  ],
  explanation: 'Wartość p to szansa wyniku co najmniej tak skrajnego przy założeniu, że zmiana nic nie robi. Nie jest szansą tego założenia, miarą wielkości efektu ani obietnicą, że powtórzenie wyjdzie tak samo.',
  samples: { correct: trueIds, wrong: ['s1', 's2'] },
};

// ───────────────────────────── zadanie 2: koszyk 0,90–0,95 ─────────────────────────────

const z2: PredictTask = {
  kind: 'predykcja', id: '7.2-z2', title: 'Ile wartości p przy końcu osi',
  prompt: `Build nic nie zmienia. Robimy ${fmtInt(TASK2_EXPERIMENTS)} eksperymentów (nowe sesje i test w każdym). **Ile z nich da p między ${fmtFixed(TASK2_LO, 2)} a ${fmtFixed(TASK2_HI, 2)}?**`,
  input: { type: 'number', min: 0, max: TASK2_EXPERIMENTS, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Przypomnij sobie kształt histogramu wartości p w świecie bez efektu.',
    `Przy braku efektu każdy kawałek osi od 0 do 1 dostaje tyle eksperymentów, ile wynosi jego długość. Ten kawałek ma długość ${fmtFixed(TASK2_HI - TASK2_LO, 2)}.`,
    `${fmtInt(TASK2_EXPERIMENTS)} × ${fmtFixed(TASK2_HI - TASK2_LO, 2)} = ${fmtInt(TASK2_ANSWER)}.`,
  ],
  explanation: `Rozkład wartości p bez efektu jest płaski, więc koszyk ${fmtFixed(TASK2_LO, 2)}–${fmtFixed(TASK2_HI, 2)} dostaje tyle samo co koszyk 0–${A}: ok. ${fmtInt(TASK2_ANSWER)} eksperymentów (w symulacji ± kilkanaście).`,
  reveal: (answer) => {
    const g = Number(answer);
    const verdict = binGuessVerdict(g);
    const comment = g <= TASK2_ANSWER / 10
      ? 'Kusi myśl „p bliskie 1 to rzadkość”. Ale płaski rozkład nie wyróżnia żadnego koszyka: p bliskie 1 jest tak samo częste jak p bliskie 0.'
      : verdict === 'trafione'
        ? `Tak: ${fmtInt(TASK2_EXPERIMENTS)} × ${fmtFixed(TASK2_HI - TASK2_LO, 2)}. Symulacja da liczbę w pobliżu, bo każdy koszyk skacze o kilkanaście w górę i w dół.`
        : `Płaski rozkład: każdy koszyk o szerokości ${fmtFixed(TASK2_HI - TASK2_LO, 2)} dostaje ok. ${fmtPct(TASK2_HI - TASK2_LO)} eksperymentów.`;
    return { truthText: `ok. ${fmtInt(TASK2_ANSWER)}`, verdict, comment };
  },
  samples: { correct: TASK2_ANSWER, wrong: 5 },
};

// ───────────────────────────── zadanie 3: odsetek fałszywych wśród istotnych ─────────────────────────────

export const Z3_CHANGES = 200;
export const Z3_SHARE = 0.2;
export const Z3_DETECT = 0.5;
export const Z3_TRUE = Z3_CHANGES * Z3_SHARE * Z3_DETECT;
export const Z3_FALSE = Math.round(Z3_CHANGES * (1 - Z3_SHARE) * ALPHA * 1e9) / 1e9;
export const Z3_ANSWER = (100 * Z3_FALSE) / (Z3_TRUE + Z3_FALSE);
const z3Works = Z3_CHANGES * Z3_SHARE;
const z3Idle = Z3_CHANGES - z3Works;

const z3: NumericTask = {
  kind: 'liczbowe', id: '7.2-z3', title: 'Ile istotnych wyników jest fałszywych', unit: '%',
  prompt: `Zespół testuje ${fmtInt(Z3_CHANGES)} zmian. ${fmtPct(Z3_SHARE)} z nich naprawdę działa. Test wykrywa działającą zmianę w połowie przypadków. Poziom istotności: ${A}. **Jaki odsetek wyników istotnych jest fałszywy?**`,
  answer: Z3_ANSWER, tolerance: 0.5, answerText: `${fmtFixed(Z3_ANSWER, 1)}%`,
  mistakes: [
    { value: 100 * ALPHA, tolerance: 0.5, message: 'To poziom istotności. Dotyczy wszystkich zmian bez efektu, a nie wyników istotnych.' },
    { value: (100 * Z3_FALSE) / Z3_CHANGES, tolerance: 0.3, message: 'To fałszywe alarmy wśród wszystkich zmian. Pytanie dotyczy tylko wyników istotnych.' },
    { value: 100 - Z3_ANSWER, tolerance: 0.5, message: 'To odsetek prawdziwych wśród istotnych. Pytanie jest o fałszywe.' },
  ],
  hints: [
    `Rozdaj ${fmtInt(Z3_CHANGES)} zmian na dwie grupy: działające i niedziałające.`,
    `${fmtInt(z3Works)} zmian działa, ${fmtInt(z3Idle)} nie. Policz istotne wyniki w każdej grupie osobno.`,
    `prawdziwe istotne = ${fmtInt(Z3_CHANGES)} × ${fmtNum(Z3_SHARE)} × ${fmtNum(Z3_DETECT)} = ${fmtInt(Z3_TRUE)}; fałszywe = ${fmtInt(Z3_CHANGES)} × ${fmtNum(1 - Z3_SHARE)} × ${A} = ${fmtInt(Z3_FALSE)}; odsetek fałszywych = ${fmtInt(Z3_FALSE)} / ${fmtInt(Z3_TRUE + Z3_FALSE)} = ${fmtFixed(Z3_ANSWER, 1)}%.`,
  ],
  solution: [
    `prawdziwe istotne = liczba zmian × część działających × jak często test wykrywa = ${fmtInt(Z3_CHANGES)} × ${fmtNum(Z3_SHARE)} × ${fmtNum(Z3_DETECT)} = ${fmtInt(Z3_TRUE)}`,
    `fałszywe istotne = liczba zmian × część niedziałających × poziom istotności = ${fmtInt(Z3_CHANGES)} × ${fmtNum(1 - Z3_SHARE)} × ${A} = ${fmtInt(Z3_FALSE)}`,
    `odsetek fałszywych = fałszywe / wszystkie istotne = ${fmtInt(Z3_FALSE)} / ${fmtInt(Z3_TRUE + Z3_FALSE)} = ${fmtFixed(Z3_ANSWER, 1)}%`,
  ],
  explanation: `Choć poziom istotności to tylko ${fmtPct(ALPHA)}, wśród wyników istotnych fałszywy jest co mniej więcej czwarty: niedziałających zmian jest dużo, a test wykrywa działające tylko w połowie przypadków.`,
  samples: { correct: fmtNum(Z3_ANSWER, 1), wrong: fmtNum(100 * ALPHA) },
};

// ───────────────────────────── zadanie 4: manipulacja ─────────────────────────────

const shareOf = (v: unknown): number => Number(v ?? 10) / 100;
export function mixExpected(share: number): { tp: number; fp: number; tpShown: number; fpShown: number; ppv: number; shownPct: number } {
  const tp = EXPERIMENTS * share * POWER;
  const fp = EXPERIMENTS * (1 - share) * ALPHA;
  const tpShown = Math.round(tp);
  const fpShown = Math.round(fp);
  return { tp, fp, tpShown, fpShown, ppv: ppv(share, POWER, ALPHA), shownPct: Math.round((100 * tpShown) / (tpShown + fpShown)) };
}
/** Ile razy więcej prawdziwych niż fałszywych daje 80% prawdziwych (80 / 20). */
const Z4_RATIO = Math.round(PPV_TARGET / (1 - PPV_TARGET));
/** Najmniejsza część działających (z siatki suwaka) dająca ≥ 80% prawdziwych wśród istotnych. */
export const Z4_ANSWER = (() => {
  for (let v = SHARE_MIN; v <= SHARE_MAX; v += SHARE_STEP) if (mixExpected(v / 100).ppv >= PPV_TARGET) return v;
  return SHARE_MAX;
})();

const z4Demo: Demo<{ share: number }> = {
  params: [{ id: 'czesc', label: 'Jaka część zmian działa', kind: 'slider', default: 10, min: SHARE_MIN, max: SHARE_MAX, step: SHARE_STEP, format: (v) => `${fmtInt(v)}%` }],
  init: (env) => ({ share: shareOf(env.params.czesc) }),
  view: (s) => {
    const m = mixExpected(s.share);
    return mixBarScene(m.tpShown, m.fpShown, PPV_TARGET, `Oczekiwane liczby, bez losowania: moc ${fmtPct(POWER)}, poziom istotności ${A}.`);
  },
  readouts: (s) => {
    const m = mixExpected(s.share);
    return [
      { label: 'istotne prawdziwe', text: fmtInt(m.tpShown), value: m.tpShown, tag: 'prawdziwe' },
      { label: 'istotne fałszywe', text: fmtInt(m.fpShown), value: m.fpShown, tag: 'falszywe' },
      { label: 'prawdziwe wśród istotnych', text: `${fmtInt(m.shownPct)}%`, value: m.shownPct / 100, strong: true },
    ];
  },
};

const z4: ManipulationTask = {
  kind: 'manipulacja', id: '7.2-z4', title: 'Kiedy istotnym wynikom można ufać',
  prompt: `${fmtInt(EXPERIMENTS)} zmian, każda testowana na ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesjach; działająca zmiana skraca klatkę o ${fmtNum(-EFFECT)} ms, więc test wykrywa ją w ok. ${fmtPct(POWER)} przypadków; poziom istotności ${A}. **Ustaw najmniejszą część działających zmian, przy której co najmniej ${fmtPct(PPV_TARGET)} wyników istotnych jest prawdziwych.**`,
  demo: z4Demo,
  check: (state) => {
    const s = (state as { share: number }).share;
    const m = mixExpected(s);
    const prev = s * 100 - SHARE_STEP >= SHARE_MIN ? mixExpected(s - SHARE_STEP / 100).ppv : 0;
    const head = `przy ${fmtPct(s)}: prawdziwe ${fmtInt(m.tpShown)}, fałszywe ${fmtInt(m.fpShown)} → ${fmtInt(m.shownPct)}%`;
    if (m.ppv < PPV_TARGET) return { ok: false, status: `${head} — za mało.` };
    if (prev >= PPV_TARGET) return { ok: false, status: `${head} — wystarcza, ale da się mniej.` };
    return { ok: true, status: `${head} — to najmniejsza taka część.` };
  },
  hints: [
    'Przesuwaj suwak i patrz, jak zmienia się udział pomarańczowej części słupka.',
    `Prawdziwe istotne = ${fmtInt(EXPERIMENTS)} × część działających × ${fmtFixed(POWER, 3)}; fałszywe = ${fmtInt(EXPERIMENTS)} × (1 − część działających) × ${A}. Prawdziwych ma być co najmniej ${fmtNum(Z4_RATIO)} razy więcej niż fałszywych.`,
    `część × ${fmtFixed(POWER, 3)} ≥ ${fmtNum(Z4_RATIO)} × (1 − część) × ${A}, czyli część ≥ ${fmtFixed((Z4_RATIO * ALPHA) / (POWER + Z4_RATIO * ALPHA), 3)}; najbliższa wartość suwaka w górę to ${fmtInt(Z4_ANSWER)}%.`,
  ],
  explanation: `Dopiero gdy ok. ${fmtInt(Z4_ANSWER)}% zmian naprawdę działa, ${fmtPct(PPV_TARGET)} wyników istotnych jest prawdziwych. Przy rzadszych dobrych zmianach istotny wynik częściej jest fałszywym alarmem, choć test i próg się nie zmieniają.`,
  samples: { correct: { czesc: Z4_ANSWER }, wrong: { czesc: Z4_ANSWER - SHARE_STEP } },
};

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

export const Z5_DIFF = -0.3;
export const Z5_N = 200;
export const Z5_P = bellP(Z5_DIFF, Z5_N);

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.2-z5', title: 'Tygodniowy raport wydajności',
  prompt: 'Zaznacz fragmenty raportu z błędem w rozumowaniu.',
  context: `Tygodniowy raport zespołu. Build 1.5 porównano na ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesjach, build 1.6 na ${fmtInt(Z5_N)} + ${fmtInt(Z5_N)}.`,
  segments: [
    { id: 's1', text: `Build 1.5: ${fmtNum(EFFECT)} ms, p = ${fmtNum(P_REPORTED)}.`, isError: false, why: 'Zwykły zapis wyniku: różnica i wartość p.' },
    { id: 's2', text: `Czyli na ${fmtPct(1 - P_REPORTED)} build przyspiesza Arenę.`, isError: true, why: `Odwrócony warunek: wartość p to szansa wyniku przy założeniu „build nic nie robi”, a nie szansa, że build działa (krok ${k('mieszanka')}).` },
    { id: 's3', text: `Build 1.6: ${fmtNum(Z5_DIFF)} ms, p = ${fmtFixed(Z5_P, 2)} — build 1.6 nie wpływa na wydajność.`, isError: true, why: 'Brak dowodu to nie dowód braku: przy prawdziwym efekcie duża wartość p też się zdarza (pułapka 3).' },
    { id: 's4', text: `Przy braku efektu wynik p < ${A} trafia się w ${fmtPct(ALPHA)} porównań, więc pojedynczy alarm nie przesądza.`, isError: false, why: `Poprawnie: to poziom istotności, czyli odsetek fałszywych alarmów w świecie bez efektu (krok ${k('prog')}).` },
    { id: 's5', text: 'Build 1.5 ma mniejsze p, więc działa mocniej niż 1.6.', isError: true, why: `Wartość p zależy od liczby sesji i rozrzutu, nie tylko od wielkości efektu (krok ${k('wielkosc')}). Siłę działania porównuje się w milisekundach.` },
  ],
  hints: [
    'Szukaj zdań, które mówią o szansie hipotezy albo o wielkości efektu.',
    `Fragmenty 2, 3 i 5 sprawdź z krokami ${k('mieszanka')} i ${k('wielkosc')} oraz z pułapką 3.`,
    `Poprawnie: „build 1.5: ${fmtNum(EFFECT)} ms, p = ${fmtNum(P_REPORTED)} — gdyby nic nie zmieniał, taka różnica zdarzałaby się rzadko; build 1.6: ${fmtNum(Z5_DIFF)} ms, p = ${fmtFixed(Z5_P, 2)} — dane nie rozstrzygają; siłę obu porównujemy w milisekundach z przedziałami”.`,
  ],
  correctReasoning: `Build 1.5: ${fmtNum(EFFECT)} ms, p = ${fmtNum(P_REPORTED)} — gdyby build nic nie zmieniał, taka różnica zdarzałaby się w ok. ${fmtPct(P_REPORTED)} powtórzeń. Build 1.6: ${fmtNum(Z5_DIFF)} ms, p = ${fmtFixed(Z5_P, 2)} — dane pasują do braku efektu, ale też do małego efektu; nie wiemy. Wielkości obu efektów porównujemy w milisekundach, z przedziałami, a nie przez wartości p.`,
  explanation: `Błędy: odwrócony warunek (fragment 2), „brak dowodu = dowód braku” (fragment 3), „mniejsze p = większy efekt” (fragment 5). Wartość p ${fmtFixed(Z5_P, 2)} przy ${fmtInt(Z5_N)} + ${fmtInt(Z5_N)} sesjach nie mówi, że efektu nie ma.`,
  samples: { correct: ['s2', 's3', 's5'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
