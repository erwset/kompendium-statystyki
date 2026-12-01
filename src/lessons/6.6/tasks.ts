/**
 * Lekcja 6.6 — zadania:
 *   1. studium (główne zadanie planu): przedział dla 3 awarii na 200 sesji dwiema metodami — (a) górna granica naiwnego,
 *      (b) dolna granica Wilsona, (c) który wpisać do raportu,
 *   2. liczbowe: górna granica przedziału dla średniej z 16 sesji (mnożnik t),
 *   3. predykcja na scenie: ile ze 100 przedziałów naiwnych obejmie 1% przy 200 sesjach,
 *   4. znajdź błąd: wniosek o dwóch buildach,
 *   5. liczbowe: górna granica tempa przy 0 błędów w 40 godzinach.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, Env, FindErrorTask, LiveFormula, NumericTask, PredictTask, Readout } from '../../engine/types';
import {
  COUNT,
  COV_WALD_STEP,
  DIFF,
  DIFF_IV,
  LEVEL,
  NEW_IV,
  OLD_IV,
  PROP,
  PROP_WALD,
  PROP_WILSON,
  T2,
  T3,
  T5,
  T_DIFF,
  Z95,
  covers,
  drawCounts,
  exactCoverage,
  rateExactIv,
  stepNo,
  tOf,
  waldIv,
} from './model';
import { L_STACK_SMALL, CAM_SMALL, drawStack, f2, f3, finish, newPic, ofCount, pc, przedzialy, sesjach, sesji, sesjiGen, awarii, term, zZe, godzinach, type StackRow } from './scene';

const W = PROP_WALD;
const WI = PROP_WILSON;
const P_TXT = fmtFixed(PROP.k / PROP.n, 3);
const Q_TXT = fmtFixed(1 - PROP.k / PROP.n, 3);
const SE_FRAC = fmtFixed(W.sePp / 100, 6);

// ───────────────────────────── 1. studium ─────────────────────────────

const stageA: NumericTask = {
  kind: 'liczbowe',
  id: '6.6-z1a',
  title: 'Górna granica przedziału naiwnego',
  prompt: `${PROP.k} awarie na ${fmtInt(PROP.n)} sesji. **Podaj górną granicę przedziału naiwnego ${fmtInt(LEVEL)}% (w %).**`,
  hints: [
    'Najpierw błąd standardowy odsetka z lekcji 6.2: pierwiastek z (odsetek × (1 − odsetek) / sesje).',
    `Odsetek ${P_TXT}; pierwiastek z (${P_TXT} × ${Q_TXT} / ${fmtInt(PROP.n)}) to ${SE_FRAC}, czyli ${fmtFixed(W.sePp, 4)} punktu procentowego.`,
    `Połowa szerokości: ${f2(Z95)} × ${fmtFixed(W.sePp, 4)} = ${f2(W.half)} punktu procentowego. Górna granica: ${f2(W.est)} + ${f2(W.half)} = ${f2(W.hi)}%.`,
  ],
  answer: W.hi,
  tolerance: 0.05,
  answerText: pc(W.hi),
  unit: '%',
  mistakes: [
    { value: W.est + Z95 * W.est, message: 'Do odsetka dodano mnożnik razy sam odsetek. Mnożnik mnoży błąd standardowy odsetka, a nie odsetek.' },
    { value: W.lo, message: 'To dolna granica: połowę szerokości odjęto. Pytanie jest o górną.' },
    { value: W.est + W.sePp, message: 'Dodano sam błąd standardowy. Połowa szerokości to mnożnik razy błąd standardowy.' },
  ],
  solution: [
    `Odsetek = ${fmtInt(PROP.k)} / ${fmtInt(PROP.n)} = ${pc(W.est)}.`,
    `Błąd standardowy = pierwiastek z (${P_TXT} × ${Q_TXT} / ${fmtInt(PROP.n)}) = ${SE_FRAC}, czyli ${fmtFixed(W.sePp, 4)} punktu procentowego.`,
    `Połowa szerokości = ${f2(Z95)} × ${fmtFixed(W.sePp, 4)} = ${f2(W.half)} punktu procentowego.`,
    `Górna granica = ${f2(W.est)} + ${f2(W.half)} = ${f2(W.hi)}%.`,
  ],
  explanation: `Przedział naiwny: ${f2(W.est)} ± ${f2(W.half)}, czyli od ${f2(W.lo)} do ${f2(W.hi)}% — dolna granica poniżej zera.`,
  samples: { correct: fmtFixed(W.hi, 2), wrong: fmtFixed(W.est + Z95 * W.est, 2) },
};

const stageB: NumericTask = {
  kind: 'liczbowe',
  id: '6.6-z1b',
  title: 'Dolna granica Wilsona',
  prompt: `Te same ${PROP.k} awarie na ${fmtInt(PROP.n)}. **Podaj dolną granicę przedziału Wilsona ${fmtInt(LEVEL)}% (w %).**`,
  hints: [
    `Środek = (awarie + ${f2(WI.a)}) / (sesje + ${f2(WI.b)}) = ${f2(PROP.k + WI.a)} / ${f2(PROP.n + WI.b)}.`,
    `Połowa = ${f2(Z95)} / ${f2(PROP.n + WI.b)} × pierwiastek z (${f3(WI.inner)} + ${f2(WI.c)}).`,
    `Środek: ${f2(PROP.k + WI.a)} / ${f2(PROP.n + WI.b)} = ${f3(WI.center)}%. Połowa: ${f2(Z95)} / ${f2(PROP.n + WI.b)} = ${fmtFixed(WI.factor, 6)}; pierwiastek z ${f3(WI.sum)} to ${fmtFixed(WI.root, 4)}; 100 × ${fmtFixed(WI.factor, 6)} × ${fmtFixed(WI.root, 4)} = ${f3(WI.half)} punktu procentowego. Dolna granica: ${f3(WI.center)} − ${f3(WI.half)} = ${f3(WI.lo)}%, czyli ok. ${f2(WI.lo)}%.`,
  ],
  answer: WI.lo,
  tolerance: 0.03,
  answerText: pc(WI.lo),
  unit: '%',
  mistakes: [
    { value: W.lo, message: 'To dolna granica przedziału naiwnego. Wilson liczy środek i połowę innym wzorem.' },
    { value: WI.center, message: 'To środek przedziału Wilsona. Od niego trzeba jeszcze odjąć połowę szerokości.' },
  ],
  solution: [
    `Środek = (${fmtInt(PROP.k)} + ${f2(WI.a)}) / (${fmtInt(PROP.n)} + ${f2(WI.b)}); ${f2(PROP.k + WI.a)} / ${f2(PROP.n + WI.b)} = ${f3(WI.center)}%.`,
    `${fmtInt(PROP.k)} × ${fmtInt(PROP.n - PROP.k)} / ${fmtInt(PROP.n)} = ${f3(WI.inner)}; ${f3(WI.inner)} + ${f2(WI.c)} = ${f3(WI.sum)}; pierwiastek to ${fmtFixed(WI.root, 4)}.`,
    `Połowa = 100 × ${fmtFixed(WI.factor, 6)} × ${fmtFixed(WI.root, 4)} = ${f3(WI.half)} punktu procentowego.`,
    `Dolna granica = ${f3(WI.center)} − ${f3(WI.half)} = ${f3(WI.lo)}%.`,
  ],
  explanation: `Przedział Wilsona: od ${f2(WI.lo)} do ${f2(WI.hi)}%. Nie schodzi poniżej zera i jest przesunięty w górę względem ${pc(W.est)}.`,
  samples: { correct: fmtFixed(WI.lo, 2), wrong: fmtFixed(W.lo, 2) },
};

const stageC: ChoiceTask = {
  kind: 'wybor',
  id: '6.6-z1c',
  title: 'Który do raportu',
  prompt: '**Który przedział wpisać do raportu?**',
  options: [
    {
      id: 'wilson',
      text: `Wilsona — naiwny ma ujemną dolną granicę i przy takim odsetku obejmuje prawdę tylko w ok. ${fmtPct(Math.round(COV_WALD_STEP * 100) / 100)} prób`,
      correct: true,
      why: `Dobrze. Pokrycie naiwnego przy ${pc(100 * PROP.pTrue, 1)} i ${sesjach(PROP.n)} to ${fmtPct(COV_WALD_STEP, 1)}, a dolna granica ${f2(W.lo)}% nie ma sensu.`,
    },
    {
      id: 'naiwny',
      text: 'naiwny, bo jest węższy, więc dokładniejszy',
      correct: false,
      why: `Kusi, bo węższy przedział wygląda na precyzyjniejszy. Ale naiwny liczy błąd tylko przy ${pc(W.est)}, a przy wyższych kandydatach, np. ${pc(Math.floor(WI.hi), 0)}, które przy ${fmtInt(PROP.k)} awariach wciąż są możliwe, błąd jest większy. Dlatego jest za krótki w górę i za często chybia: obejmuje prawdę w ok. ${fmtPct(COV_WALD_STEP)} prób zamiast ${fmtInt(LEVEL)}%.`,
    },
    {
      id: 'zaden',
      text: `żaden — ${PROP.k} awarie to za mało na przedział`,
      correct: false,
      why: 'Kusi, bo przy tak małej liczbie wszystko wydaje się niepewne. Ale niepewność to właśnie to, co przedział ma pokazać: szeroki przedział z rzetelnym pokryciem jest lepszy niż brak liczby. Są metody, które działają nawet przy 0 awarii.',
    },
  ],
  hints: [
    'Porównaj oba przedziały: czy któryś zawiera wartości niemożliwe?',
    `Przypomnij sobie krok ${fmtInt(stepNo('naiwny'))}: ile ${zZe(COUNT)} ${fmtInt(COUNT)} przedziałów naiwnych objęło ${pc(100 * PROP.pTrue, 1)}?`,
    `Naiwny: od ${f2(W.lo)} do ${f2(W.hi)}%, pokrycie ok. ${fmtPct(COV_WALD_STEP)}. Wilson: od ${f2(WI.lo)} do ${f2(WI.hi)}%, pokrycie bliskie ${fmtInt(LEVEL)}%. Do raportu idzie ten, który dotrzymuje obietnicy ${fmtInt(LEVEL)}%.`,
  ],
  explanation: `Do raportu: Wilson, od ${f2(WI.lo)} do ${f2(WI.hi)}%. Naiwny jest węższy tylko dlatego, że zaniża niepewność.`,
  samples: { correct: ['wilson'], wrong: ['naiwny'] },
};

const task1: CaseStudyTask = {
  kind: 'studium',
  id: '6.6-z1',
  title: `${PROP.k} awarie na ${fmtInt(PROP.n)} sesji`,
  intro: `Nowy build, ${sesjiGen(PROP.n)} pierwszego tygodnia, ${PROP.k} awarie. Kierownik chce przedział ${fmtInt(LEVEL)}% dla odsetka sesji z awarią. Policz go dwiema metodami i wybierz, który wpisać do raportu.`,
  prompt: 'Przedział dla odsetka awarii dwiema metodami.',
  hints: [
    'Oba przedziały mają postać środek ± połowa. Różnią się tym, przy jakim odsetku liczy się błąd standardowy.',
    'Naiwny liczy błąd przy wyniku z próby; Wilson — przy kandydatach na prawdziwy odsetek. Sprawdź, czy któryś daje wartości niemożliwe.',
    `Naiwny: od ${f2(W.lo)} do ${f2(W.hi)}%. Wilson: od ${f2(WI.lo)} do ${f2(WI.hi)}%. Do raportu ten, który nie wychodzi poza 0–100% i częściej obejmuje prawdę.`,
  ],
  explanation: `Naiwny: od ${f2(W.lo)} do ${f2(W.hi)}%; Wilson: od ${f2(WI.lo)} do ${f2(WI.hi)}%. Do raportu Wilson.`,
  stages: [stageA, stageB, stageC],
};

// ───────────────────────────── 2. liczbowe: t ─────────────────────────────

const T2_DF = T2.n - 1;
const T2_T = tOf(LEVEL, T2_DF);
const T2_ROOT = Math.sqrt(T2.n);
const T2_SE = T2.sd / T2_ROOT;
const T2_ANS = T2.mean + T2_T * T2_SE;
const T2_TABLE = [10, 15, 20, 30].map((df) => `${fmtInt(df)} → ${f3(tOf(LEVEL, df))}`).join('; ');

const task2: NumericTask = {
  kind: 'liczbowe',
  id: '6.6-z2',
  title: `Średnia z ${sesjiGen(T2.n)}`,
  prompt: `Próba ${sesjiGen(T2.n)}: średni czas klatki ${fmtFixed(T2.mean, 1)} ms, odchylenie w próbie ${fmtFixed(T2.sd, 1)} ms. Mnożniki t dla ${fmtInt(LEVEL)}% (stopnie swobody → mnożnik): ${T2_TABLE}.\n\n**Podaj górną granicę przedziału ${fmtInt(LEVEL)}% dla średniej (w ms).**`,
  hints: [
    'Ile stopni swobody ma odchylenie z tej próby? To wybiera mnożnik z tabelki.',
    `Błąd standardowy = ${fmtFixed(T2.sd, 1)} / pierwiastek z ${fmtInt(T2.n)} = ${fmtFixed(T2_SE, 1)} ms.`,
    `Stopnie swobody: ${fmtInt(T2.n)} − 1 = ${fmtInt(T2_DF)}, mnożnik ${f3(T2_T)}. Połowa: ${f3(T2_T)} × ${fmtFixed(T2_SE, 1)} = ${f3(T2_T * T2_SE)} ms. Górna granica: ${fmtFixed(T2.mean, 1)} + ${f3(T2_T * T2_SE)} = ${f3(T2_ANS)} ms.`,
  ],
  answer: T2_ANS,
  tolerance: 0.03,
  answerText: `${f2(T2_ANS)} ms`,
  unit: 'ms',
  mistakes: [
    { value: T2.mean + Z95 * T2_SE, message: `Wzięto mnożnik ${f2(Z95)}. Przy ${sesjach(T2.n)} przedział z ${f2(Z95)} obejmuje prawdę rzadziej niż w ${fmtInt(LEVEL)}% — odchylenie z małej próby samo się waha.` },
    { value: T2.mean + T2_T * T2.sd, message: 'Mnożnik pomnożono przez odchylenie sesji. Przedział dla średniej używa błędu standardowego: odchylenie / pierwiastek z liczebności.' },
  ],
  solution: [
    `Błąd standardowy = ${fmtFixed(T2.sd, 1)} / ${fmtInt(T2_ROOT)} = ${fmtFixed(T2_SE, 1)} ms.`,
    `Stopnie swobody = ${fmtInt(T2.n)} − 1 = ${fmtInt(T2_DF)}; mnożnik t = ${f3(T2_T)}.`,
    `Połowa szerokości = ${f3(T2_T)} × ${fmtFixed(T2_SE, 1)} = ${f3(T2_T * T2_SE)} ms.`,
    `Górna granica = ${fmtFixed(T2.mean, 1)} + ${f3(T2_T * T2_SE)} = ${f3(T2_ANS)} ms.`,
  ],
  explanation: `Przedział: od ${f2(T2.mean - T2_T * T2_SE)} do ${f2(T2_ANS)} ms. Z mnożnikiem ${f2(Z95)} wyszłoby ${f2(T2.mean + Z95 * T2_SE)} — za krótko.`,
  samples: { correct: fmtFixed(T2_ANS, 2), wrong: fmtFixed(T2.mean + Z95 * T2_SE, 2) },
};

// ───────────────────────────── 3. predykcja ─────────────────────────────

/** Paczka prób w pokazie — inne próby niż w krokach; daje typowy wynik przy ziarnie domyślnym. */
const T3_BATCH = 6;
const T3_COV = exactCoverage(T3.n, T3.p, 'wald', Z95);

interface T3State {
  counts: Int32Array;
}

const t3Iv = (s: T3State, k: number) => waldIv(s.counts[k], T3.n, Z95);
function t3Hits(s: T3State): number {
  let h = 0;
  for (let k = 0; k < COUNT; k++) if (covers(t3Iv(s, k), 100 * T3.p)) h++;
  return h;
}

const t3Demo: Demo<T3State> = {
  params: [],
  init: (env: Env) => ({ counts: drawCounts(env, T3.n, T3.p, COUNT, T3_BATCH) }),
  view(s) {
    const rows: StackRow[] = [];
    for (let k = 0; k < COUNT; k++) {
      const iv = t3Iv(s, k);
      rows.push({ key: `w${k}`, iv, hit: covers(iv, 100 * T3.p), color: 'neutral', info: `próba ${fmtInt(k + 1)}: ${fmtInt(s.counts[k])} na ${fmtInt(T3.n)}, ${f2(iv.lo)} … ${f2(iv.hi)}%` });
    }
    const p = newPic();
    drawStack(p, L_STACK_SMALL, {
      domain: [-2, 4.5],
      fmt: (v) => `${fmtFixed(v, Number.isInteger(v) ? 0 : 1)}%`,
      axisTitle: `odsetek awarii w próbie ${sesjiGen(T3.n)}`,
      truth: { value: 100 * T3.p, text: `prawda: ${pc(100 * T3.p, 0)}` },
      rows,
      total: COUNT,
      counter: `naiwny łapie: ${ofCount(t3Hits(s), COUNT)}`,
      caption: '',
    });
    return finish(CAM_SMALL, p, `${przedzialy(COUNT)} naiwnych z prób po ${sesjiGen(T3.n)} przy prawdziwym ${pc(100 * T3.p, 0)}. Grube z lampką chybiają.`);
  },
  readouts(s): Readout[] {
    const h = t3Hits(s);
    return [
      { label: 'przedziały obejmujące prawdę', text: ofCount(h, COUNT), strong: true },
      { label: 'dokładne pokrycie (suma dwumianowa)', text: fmtPct(T3_COV, 1), value: T3_COV },
    ];
  },
  formulas(s): LiveFormula[] {
    const h = t3Hits(s);
    return [{ result: term('odsetek trafień', h / COUNT, fmtPct(h / COUNT)), expr: [term('przedziały obejmujące prawdę', h, fmtInt(h)), '/', term('wszystkie przedziały', COUNT, fmtInt(COUNT))] }];
  },
};

const task3: PredictTask = {
  kind: 'predykcja',
  id: '6.6-z3',
  title: `Naiwny przy ${pc(100 * T3.p, 0)}`,
  prompt: `Prawdziwy odsetek awarii ${pc(100 * T3.p, 0)}, w każdej próbie ${sesji(T3.n)}, przedział naiwny ${fmtInt(LEVEL)}%.\n\n**Ile ${zZe(COUNT)} ${fmtInt(COUNT)} przedziałów obejmie prawdę?**`,
  input: { type: 'number', min: 0, max: COUNT, step: 1, format: (v) => przedzialy(v) },
  hints: [
    `Ile awarii wypada średnio w próbie ${sesjiGen(T3.n)} przy ${pc(100 * T3.p, 0)}?`,
    `Średnio ${awarii(T3.n * T3.p)} — a czasem 0 albo 1. Jak wygląda przedział naiwny przy 0 awarii?`,
    `Przy 0 awarii przedział ma zerową szerokość i chybia; przy małej liczbie awarii błąd standardowy jest zaniżony. Suma szans liczb awarii, przy których przedział obejmuje ${pc(100 * T3.p, 0)}, to dokładne pokrycie — wyraźnie poniżej ${fmtInt(LEVEL)}%.`,
  ],
  explanation: `Dokładne pokrycie: ${fmtPct(T3_COV, 1)}, więc zwykle ok. ${fmtInt(Math.round(T3_COV * COUNT))} na ${fmtInt(COUNT)}.`,
  demo: t3Demo,
  reveal(answer, state) {
    const s = state as T3State;
    const h = t3Hits(s);
    const a = Math.round(Number(answer));
    const truthText = `${ofCount(h, COUNT)} w tym losowaniu; dokładnie: ${fmtPct(T3_COV, 1)}`;
    const facts = `Dokładne pokrycie (suma dwumianowa): ${fmtPct(T3_COV, 1)}; w tym losowaniu ${fmtInt(h)} na ${fmtInt(COUNT)}.`;
    if (a >= T3.hit[0] && a <= T3.hit[1]) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (a >= LEVEL && a <= LEVEL + 2)
      return { truthText, verdict: 'daleko', comment: `${fmtInt(LEVEL)} to obietnica metody tylko wtedy, gdy rozkład z prób jest dzwonem — przy średnio ${fmtInt(T3.n * T3.p)} awariach nie jest. ${facts}` };
    return { truthText, verdict: a >= T3.near[0] && a <= T3.near[1] ? 'blisko' : 'daleko', comment: `Naiwny chybia przy bardzo małej liczbie awarii, a ta zdarza się dość często. ${facts}` };
  },
  samples: { correct: Math.round(T3_COV * COUNT), wrong: LEVEL },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const SUM_SE = OLD_IV.se + NEW_IV.se;
const D = DIFF_IV;

const task4: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '6.6-z4',
  title: 'Dwa buildy, dwa przedziały',
  context: `Stary build: ${fmtFixed(DIFF.oldMean, 1)} ms, nowy: ${fmtFixed(DIFF.newMean, 1)} ms, po ${sesjiGen(DIFF.n)}, odchylenie ${fmtFixed(DIFF.sd, 1)} ms w obu. Błąd standardowy każdej średniej: ${f2(D.se1)} ms. Analityk napisał wniosek.`,
  prompt: 'Wskaż zdania z błędem.',
  segments: [
    { id: 's1', text: `„Stary build: ${f2(OLD_IV.lo)}–${f2(OLD_IV.hi)} ms, nowy: ${f2(NEW_IV.lo)}–${f2(NEW_IV.hi)} ms.”`, isError: false, why: `Dobrze: to osobne przedziały ${fmtInt(LEVEL)}% obu średnich (krok ${fmtInt(stepNo('roznica'))}).` },
    { id: 's2', text: '„Przedziały się nakładają, więc różnica może być przypadkowa i build nic nie zmienił.”', isError: true, why: `Błąd: o różnicy mówi jej własny przedział, od ${f2(D.lo)} do ${f2(D.hi)} ms, który nie obejmuje zera. Nakładanie się dwóch przedziałów nie znaczy braku różnicy (pułapka 3).` },
    { id: 's3', text: `„Błąd standardowy różnicy to ${f2(D.se1)} + ${f2(D.se2)} = ${f2(D.se1 + D.se2)} ms.”`, isError: true, why: `Błąd: błędy niezależnych średnich dodają się w kwadratach: pierwiastek z (${f2(D.se1)} × ${f2(D.se1)} + ${f2(D.se2)} × ${f2(D.se2)}) to ${f2(D.sed)} ms (lekcja 2.10).` },
    { id: 's4', text: '„Przedział różnicy nie obejmuje zera, więc różnica średnich w tych próbach jest mało zgodna z brakiem różnicy.”', isError: false, why: 'Dobrze: tak czyta się przedział różnicy, bez słowa o przyczynie.' },
    { id: 's5', text: '„To dowodzi, że nowy build przyspieszył Arenę.”', isError: true, why: 'Błąd: to porównanie przed/po w czasie. Różnica mogła wziąć się z czegoś innego (inny tydzień, inni gracze); przyczynę trzeba osobno uzasadnić (część 11).' },
  ],
  correctReasoning: `Osobne przedziały (${f2(OLD_IV.lo)}–${f2(OLD_IV.hi)} i ${f2(NEW_IV.lo)}–${f2(NEW_IV.hi)} ms) nakładają się, ale o różnicy mówi przedział różnicy. Jego błąd standardowy to pierwiastek z sumy kwadratów, ${f2(D.sed)} ms, a nie ${f2(SUM_SE)} ms. Przedział różnicy od ${f2(D.lo)} do ${f2(D.hi)} ms nie obejmuje zera: różnica jest mało zgodna z brakiem różnicy. Czy spowodował ją build, tego same dane przed/po nie rozstrzygają.`,
  hints: [
    'Czym różni się przedział różnicy od dwóch osobnych przedziałów położonych obok siebie?',
    'Jak dodają się wariancje niezależnych średnich (lekcja 2.10)? A co z odchyleniami?',
    `Zdanie 1 dobre (osobne przedziały). Zdanie 2 złe: przedział różnicy od ${f2(D.lo)} do ${f2(D.hi)} ms nie obejmuje zera. Zdanie 3 złe: ${f2(D.se1)} × ${f2(D.se1)} + ${f2(D.se2)} × ${f2(D.se2)} = ${f3(D.se1 * D.se1 + D.se2 * D.se2)}, a pierwiastek z tego to ${f2(D.sed)}, nie ${f2(D.se1 + D.se2)}. Zdanie 4 dobre. Zdanie 5 złe: przyczyny nie widać w porównaniu przed/po.`,
  ],
  explanation: `Błędne są zdania 2, 3 i 5. Przedział różnicy (${f2(D.lo)}–${f2(D.hi)} ms, mnożnik ${f3(T_DIFF)}) nie obejmuje zera, błąd różnicy to ${f2(D.sed)} ms, a o przyczynie mówi dopiero część 11.`,
  samples: { correct: ['s2', 's3', 's5'], wrong: ['s2'] },
};

// ───────────────────────────── 5. liczbowe: 0 zdarzeń ─────────────────────────────

const T5_IV = rateExactIv(T5.k, T5.hours, LEVEL);
const T5_ANS = T5_IV.kHi / T5.hours;

const task5: NumericTask = {
  kind: 'liczbowe',
  id: '6.6-z5',
  title: 'Zero błędów',
  prompt: `Test obciążeniowy: 0 błędów w ${godzinach(T5.hours)} gry.\n\n**Podaj górną granicę przedziału ${fmtInt(LEVEL)}% dla tempa (błędy na godzinę).**`,
  hints: [
    `Policz najpierw przedział naiwny: tempo ± ${f2(Z95)} × pierwiastek z liczby błędów / czas. Co wychodzi i dlaczego to nie może być prawda?`,
    `Przedział dokładny przy 0 zdarzeń: górna granica liczby zdarzeń to ${f2(T5_IV.kHi)} — przy takiej średniej wynik 0 zdarza się w ${fmtFixed((100 - LEVEL) / 2, 1)}% okresów.`,
    `Górna granica tempa = ${f2(T5_IV.kHi)} / ${fmtInt(T5.hours)} = ${f3(T5_ANS)} błędu na godzinę.`,
  ],
  answer: T5_ANS,
  tolerance: 0.003,
  answerText: `${f3(T5_ANS)} na godzinę`,
  mistakes: [
    { value: 0, message: 'To przedział naiwny: przy 0 zdarzeń ma zerową szerokość. Brak zdarzeń nie znaczy tempo zero; górna granica wynika z rozkładu Poissona — to kuzyn reguły trzech z lekcji 5.10.' },
    { value: 3 / T5.hours, message: `To reguła trzech (3 / ${fmtInt(T5.hours)}): przybliżenie dla jednostronnej granicy ${fmtInt(LEVEL)}%. Przedział dwustronny zostawia ${fmtFixed((100 - LEVEL) / 2, 1)}% w górnym ogonie, więc granica jest trochę wyżej.` },
  ],
  solution: [
    `Przedział naiwny: 0 ± ${f2(Z95)} × 0 / ${fmtInt(T5.hours)} — zerowa szerokość, bezużyteczny.`,
    `Przedział dokładny dla liczby zdarzeń przy 0: od 0 do ${f2(T5_IV.kHi)}.`,
    `Górna granica tempa = ${f2(T5_IV.kHi)} / ${fmtInt(T5.hours)} = ${f3(T5_ANS)} błędu na godzinę.`,
  ],
  explanation: `Od 0 do ${f3(T5_ANS)} błędu na godzinę. Brak zdarzeń mówi tylko, że tempo jest małe, a nie że wynosi zero.`,
  samples: { correct: fmtFixed(T5_ANS, 3), wrong: '0' },
};

export const tasks = [task1, task2, task3, task4, task5];
