/**
 * LEKCJA 8.B4 „Test t Studenta” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B4.md. Karta liczy test Studenta (wspólna wariancja) i stawia obok Welcha z 8.B3.
 * Ten plik: dane, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, drawPerData, formula, permutationDraw, tCritical, term, tNull, type CardCtx, type CardStep } from '../../engine/testCard';
import type { FormulaTerm, LiveFormula, PredictTask, RichText } from '../../engine/types';
import {
  ALPHA,
  BIT,
  BUILD,
  EFFECT,
  FIXED,
  LEVEL,
  MEAN_AFTER,
  MEAN_BEFORE,
  N_BEFORE,
  RESAMPLES,
  SD_AFTER,
  SD_BEFORE,
  STREAM_DATA,
  fixedWorlds,
  fromSummary,
  guessVerdict,
  lessonData,
  numsOf,
  rateBit,
  student,
  studentT,
  type Data,
  type FixedKey,
} from './model';
import { cardActors, groupsSentence, sessions, shownWorlds, ukladOf, type PoolView } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { extraTasks, fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const rate = (key: FixedKey, bit: number): number => rateBit(fixedWorlds(key), bit);
const pc = (x: number, d = 1): string => fmtPct(x, d);

// ───────────────────────────── wzory ─────────────────────────────

const diffFormula = (c: C): LiveFormula => {
  const n = numsOf(c.data);
  return formula(term('różnica', n.diff, 1, 'sygnal'), [term('średnia po', n.meanB, 1, 'srednia1'), '−', term('średnia przed', n.meanA, 1, 'srednia0')]);
};

function poolFormulas(c: C): LiveFormula[] {
  const n = numsOf(c.data);
  const dfA = n.nA - 1;
  const dfB = n.nB - 1;
  const a = dfA * n.varA;
  const b = dfB * n.varB;
  return [
    formula(term('wkład grupy przed', a, 0, 'pula'), [term('(liczba sesji przed − 1)', dfA, 0), '×', term('wariancja przed', n.varA, 0)]),
    formula(term('wkład grupy po', b, 0, 'pula'), [term('(liczba sesji po − 1)', dfB, 0), '×', term('wariancja po', n.varB, 0)]),
    formula(term('suma wkładów', a + b, 0, 'pula'), [term('wkład grupy przed', a, 0), '+', term('wkład grupy po', b, 0)]),
    formula(term('wariancja łączna', n.pooledVar, 2, 'pula'), [term('suma wkładów', a + b, 0), '/', term('(liczba sesji razem − 2)', dfA + dfB, 0)], 'Średnia wariancji ważona stopniami swobody.'),
    formula(term('odchylenie łączne', n.pooledSd, 3), ['pierwiastek z', term('wariancji łącznej', n.pooledVar, 2)]),
  ];
}

function seFormulas(c: C): LiveFormula[] {
  const n = numsOf(c.data);
  const root = Math.sqrt(1 / n.nA + 1 / n.nB);
  const va = n.varA / n.nA;
  const vb = n.varB / n.nB;
  return [
    formula(term('pierwiastek z (1 / n przed + 1 / n po)', root, 3, 'student'), ['pierwiastek z (1 /', term('liczba sesji przed', n.nA, 0), '+ 1 /', term('liczba sesji po', n.nB, 0), ')']),
    formula(term('błąd standardowy Studenta', n.seS, 3, 'student'), [term('odchylenie łączne', n.pooledSd, 3), '×', term('pierwiastek z (1 / n przed + 1 / n po)', root, 3)]),
    formula(term('t Studenta', n.tS, 2, 'student'), [term('różnica średnich', n.diff, 1, 'sygnal'), '/', term('błąd standardowy Studenta', n.seS, 3, 'student')]),
    formula(term('wariancja przed / n przed', va, 3, 'welch'), [term('wariancja przed', n.varA, 0), '/', term('liczba sesji przed', n.nA, 0)]),
    formula(term('wariancja po / n po', vb, 3, 'welch'), [term('wariancja po', n.varB, 0), '/', term('liczba sesji po', n.nB, 0)]),
    formula(term('błąd standardowy Welcha', n.seW, 3, 'welch'), ['pierwiastek z (', term('wariancja przed / n przed', va, 3), '+', term('wariancja po / n po', vb, 3), ')']),
    formula(term('t Welcha', n.tW, 2, 'welch'), [term('różnica średnich', n.diff, 1, 'sygnal'), '/', term('błąd standardowy Welcha', n.seW, 3, 'welch')]),
  ];
}

const rateTerm = (label: string, r: number): FormulaTerm => ({ label, value: r, text: pc(r, 1) });

function worldFormulas(c: C): LiveFormula[] {
  const key = ukladOf(c);
  const masks = fixedWorlds(key);
  const all = term('wszystkie światy', masks.length, 0);
  return [
    formula(rateTerm('odsetek fałszywych alarmów Studenta', rateBit(masks, BIT.student)), [term(`światy, w których Student ma p poniżej ${pc(ALPHA, 0)}`, masks.reduce((s, m) => s + (m & BIT.student ? 1 : 0), 0), 0, 'alarmy'), '/', all]),
    formula(rateTerm('odsetek fałszywych alarmów Welcha', rateBit(masks, BIT.welch)), [term(`światy, w których Welch ma p poniżej ${pc(ALPHA, 0)}`, masks.reduce((s, m) => s + (m & BIT.welch ? 1 : 0), 0), 0, 'alarmy'), '/', all]),
  ];
}

/** Przedział ze składników zaokrąglonych tak, jak je pokazujemy (granica 3 miejsca, błąd 3 miejsca), końce z 2 miejscami. */
function intervalFormulas(c: C): LiveFormula[] {
  const n = numsOf(c.data);
  const one = (name: string, df: number, se: number, tag: string): LiveFormula[] => {
    const crit = Math.round(tCritical(df, LEVEL) * 1000) / 1000;
    const seShown = Math.round(se * 1000) / 1000;
    const margin = crit * seShown;
    return [
      formula(term(`margines ${name}`, margin, 3, tag), [term('granica rozkładu t', crit, 3), '×', term(`błąd standardowy ${name}`, seShown, 3)]),
      formula(term(`dolny koniec ${name}`, n.diff - margin, 2, tag), [term('różnica', n.diff, 1, 'sygnal'), '−', term(`margines ${name}`, margin, 3)]),
      formula(term(`górny koniec ${name}`, n.diff + margin, 2, tag), [term('różnica', n.diff, 1, 'sygnal'), '+', term(`margines ${name}`, margin, 3)]),
    ];
  };
  return [
    ...one('Studenta', n.dfS, n.seS, 'student'),
    ...one('Welcha', n.dfW, n.seW, 'welch'),
    formula(term('d Cohena', n.d, 2), [term('różnica', n.diff, 1, 'sygnal'), '/', term('odchylenie łączne', n.pooledSd, 3)]),
  ];
}

const ends = (n: ReturnType<typeof numsOf>, which: 'S' | 'W'): [number, number] => {
  const df = which === 'S' ? n.dfS : n.dfW;
  const se = which === 'S' ? n.seS : n.seW;
  const margin = Math.round(tCritical(df, LEVEL) * 1000) * Math.round(se * 1000) * 1e-6;
  return [n.diff - margin, n.diff + margin];
};

// ───────────────────────────── predykcja w kroku „koszt” ─────────────────────────────

export const PREDICT_ALARMS = '8.B4-p-alarmy';
const predictAlarms: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ALARMS,
  title: 'Ile fałszywych alarmów da Student?',
  prompt: `Świat bez efektu: build nic nie zmienia. Test t Studenta dostaje ${sessions(FIXED.glowny.cfg.n1)} z odchyleniem ${fmtNum(FIXED.glowny.cfg.sd1, 1)} ms i ${sessions(FIXED.glowny.cfg.n2)} z odchyleniem ${fmtNum(FIXED.glowny.cfg.sd2, 1)} ms. W jakim odsetku takich światów uzna różnicę za istotną (p poniżej ${pc(ALPHA, 0)})? Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 20, step: 0.5, format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Test jest uczciwy, gdy jego założenia stoją. Sprawdź, czy stoją przy tych dwóch grupach.',
    'Wspólna wariancja słucha głównie dużej, spokojnej grupy, a szum różnicy robi głównie mała, rozrzucona. Czy Student alarmuje wtedy częściej, czy rzadziej niż uczciwy test?',
    `Student zaniża szum, więc t bywa za duże i alarmów jest wyraźnie więcej niż nominalnych ${pc(ALPHA, 0)}. Dokładny odsetek pokaże symulacja po odpowiedzi.`,
  ],
  explanation: 'Student zaniża szum różnicy, bo wspólna wariancja zbyt mocno słucha dużej, spokojnej grupy. Welch liczy szum osobno w każdej grupie i trzyma nominalny odsetek.',
  reveal: (answer) => {
    const truth = rate('glowny', BIT.student) * 100;
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = guessVerdict(a, truth);
    const comment =
      Math.abs(a - ALPHA * 100) <= 0.5
        ? `To odsetek nominalny: tyle dałby uczciwy test. Student jest uczciwy tylko przy równych rozrzutach, tu ich nie ma, więc alarmuje wyraźnie częściej.`
        : verdict === 'trafione'
          ? `Dobrze: Student zaniża szum, więc alarmuje częściej niż nominalne ${pc(ALPHA, 0)}. W symulacji ${pc(truth / 100, 1)}; Twoja odpowiedź mieści się w zwykłym wahaniu symulacji.`
          : `W symulacji ${pc(truth / 100, 1)}. Kierunek jest jednoznaczny: mała grupa ma duży rozrzut, a wspólna wariancja bierze go za mały, więc Student alarmuje częściej niż ${pc(ALPHA, 0)}.`;
    return { truthText: pc(truth / 100, 1), verdict, comment };
  },
  samples: { correct: Math.round(rate('glowny', BIT.student) * 200) / 2, wrong: 5 },
};

// ───────────────────────────── kroki ─────────────────────────────

const POOL_FRAME = (t: number): PoolView => ({ appear: phase(t, 0, 0.15), eq: phase(t, 0.2, 0.7), merged: phase(t, 0.7, 1) });

const ukladNote = (key: FixedKey): string => {
  const s = rate(key, BIT.student);
  const w = rate(key, BIT.welch);
  const head = `Świat bez efektu: build nic nie zmienia. ${fmtInt(fixedWorlds(key).length)} razy losujemy dwie grupy: ${groupsSentence(FIXED[key].cfg)}. W każdym świecie liczymy oba testy; alarm to p poniżej ${pc(ALPHA, 0)}. Uczciwy test alarmowałby w ${pc(ALPHA, 0)} światów. W symulacji Student alarmuje w ${pc(s, 1)} światów, Welch w ${pc(w, 1)}.`;
  if (key === 'zamiana') {
    return `${head} Teraz mała grupa jest spokojna, a duża rozrzucona, więc Student zawyża szum i jest za ostrożny. Gdy build naprawdę zmienia średnią o ${fmtNum(EFFECT, 1)} ms, wykrywa to w ${pc(rate('zamianaMoc', BIT.student), 0)} badań, Welch w ${pc(rate('zamianaMoc', BIT.welch), 0)}.`;
  }
  if (key === 'rowne') return `${head} Przy równych liczebnościach oba testy są praktycznie tym samym — wyjaśnia to następny krok.`;
  return `${head} Mała grupa jest rozrzucona, a duża spokojna, więc Student zaniża szum i alarmuje za często. Przełącz „układ grup” na „zamiana”, żeby zobaczyć przypadek odwrotny.`;
};

const equalCase = () => fromSummary(N_BEFORE, SD_BEFORE, N_BEFORE, SD_AFTER, EFFECT);

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const n = numsOf(c.data);
      return `Dwa rzędy sesji Areny: ${fmtInt(n.nA)} przed buildem i ${fmtInt(n.nB)} po (wdrożenie w połowie tygodnia, więc grupy nie są równe). Różnica = średnia po − średnia przed = ${fmtNum(n.meanB, 1)} − ${fmtNum(n.meanA, 1)} = ${fmtNum(n.diff, 1)} ms. Odchylenia sesji: ${fmtNum(Math.sqrt(n.varA), 1)} i ${fmtNum(Math.sqrt(n.varB), 1)} ms, rząd „po” jest wyraźnie szerszy. Test t Studenta daje p = ${fmtP(n.pS)}, test Welcha p = ${fmtP(n.pW)}.`;
    },
    why: 'Oba testy liczą „sygnał przez szum” (zob. 8.B3), a sygnał to ta sama różnica średnich. Różnią się tylko sposobem liczenia szumu.',
    formulas: (c) => [diffFormula(c)],
    emphasize: () => ['sygnal', 'srednia0', 'srednia1'],
  },
  {
    id: 'laczna',
    stage: 'miara',
    title: 'Wariancja łączna',
    what: (c) => {
      const n = numsOf(c.data);
      const dfA = n.nA - 1;
      const dfB = n.nB - 1;
      return `Student zakłada, że obie grupy mają ten sam rozrzut, więc szacuje go wspólnie ze wszystkich ${fmtInt(n.nA + n.nB)} sesji. To [[wariancja łączna]] (pooled variance): średnia wariancji obu grup ważona liczbą [[stopnie swobody|stopni swobody]] (liczba sesji − 1): wariancja łączna = (${fmtInt(dfA)} × ${fmtFixed(n.varA, 0)} + ${fmtInt(dfB)} × ${fmtFixed(n.varB, 0)}) / (${fmtInt(n.nA)} + ${fmtInt(n.nB)} − 2) = (${fmtFixed(dfA * n.varA, 0)} + ${fmtFixed(dfB * n.varB, 0)}) / ${fmtInt(n.nA + n.nB - 2)} = ${fmtFixed(n.pooledVar, 2)}. Odchylenie łączne to pierwiastek z niej: ${fmtFixed(n.pooledSd, 3)} ms. Test, który z niej korzysta, to [[test t Studenta]] (Student's t-test).`;
    },
    why: (c) => {
      const n = numsOf(c.data);
      return `Przy równych rozrzutach to najlepszy szacunek, bo korzysta z ${fmtInt(n.nA + n.nB)} sesji naraz. Cena: ukryte założenie, że oba rozrzuty są jednakowe, a tu to ${fmtNum(Math.sqrt(n.varA), 1)} i ${fmtNum(Math.sqrt(n.varB), 1)} ms.`;
    },
    formulas: poolFormulas,
    animate: {
      duration: 3.2,
      lead: 'Dwa słupki wariancji, szerokie tyle co ich stopnie swobody, wyrównują się do jednej wspólnej wysokości.',
      frame: (_prev, next, t) => cardActors(next, { pool: POOL_FRAME(t) }),
    },
    emphasize: () => ['pula'],
    caption: 'Słupek: wariancja grupy × stopnie swobody; szary słupek to wariancja łączna Studenta.',
  },
  {
    id: 'student-welch',
    stage: 'miara',
    title: 't Studenta kontra t Welcha',
    what: (c) => {
      const n = numsOf(c.data);
      const root = Math.sqrt(1 / n.nA + 1 / n.nB);
      return `Student: błąd standardowy = odchylenie łączne × pierwiastek z (1 / liczba sesji przed + 1 / liczba sesji po) = ${fmtFixed(n.pooledSd, 3)} × ${fmtFixed(root, 3)} = ${fmtFixed(n.seS, 3)} ms, więc t = ${fmtNum(n.diff, 1)} / ${fmtFixed(n.seS, 3)} = ${fmtFixed(n.tS, 2)}, ${fmtInt(n.dfS)} stopnie swobody, p = ${fmtP(n.pS)}. Welch (zob. 8.B3): [[błąd standardowy różnicy]] = pierwiastek z (${fmtFixed(n.varA, 0)} / ${fmtInt(n.nA)} + ${fmtFixed(n.varB, 0)} / ${fmtInt(n.nB)}) = pierwiastek z (${fmtFixed(n.varA / n.nA, 3)} + ${fmtFixed(n.varB / n.nB, 3)}) = ${fmtFixed(n.seW, 3)} ms, więc t = ${fmtNum(n.diff, 1)} / ${fmtFixed(n.seW, 3)} = ${fmtFixed(n.tW, 2)}, ${fmtNum(n.dfW, 1)} stopnia swobody, p = ${fmtP(n.pW)}.`;
    },
    why: (c) => {
      const n = numsOf(c.data);
      const vb = n.varB / n.nB;
      return `Student wychodzi „pewniejszy”, bo wspólna wariancja bierze najwięcej z dużej grupy o małym rozrzucie (${fmtInt(n.nA - 1)} stopni swobody z ${fmtInt(n.nA + n.nB - 2)}), a szum różnicy pochodzi głównie z małej, rozrzuconej grupy (składnik ${fmtFixed(vb, 3)} z ${fmtFixed(n.varA / n.nA + vb, 3)}). Student przypisuje małej grupie spokój dużej i zaniża szum, więc t wychodzi za duże. Na scenie widać to wprost: u Studenta odcinek grupy „po” ma ${fmtFixed(n.pooledSd, 3)} / pierwiastek z ${fmtInt(n.nB)} = ${fmtFixed(n.pooledSd / Math.sqrt(n.nB), 3)} ms, a u Welcha ${fmtNum(Math.sqrt(n.varB), 0)} / pierwiastek z ${fmtInt(n.nB)} = ${fmtFixed(Math.sqrt(n.varB / n.nB), 3)} ms.`;
    },
    formulas: (c) => {
      const n = numsOf(c.data);
      const root = Math.sqrt(n.nB);
      return [
        ...seFormulas(c),
        formula(term('szum średniej po (Student)', n.pooledSd / root, 3, 'student'), [term('odchylenie łączne', n.pooledSd, 3), '/', term('pierwiastek z liczby sesji po', root, 0)]),
        formula(term('szum średniej po (Welch)', Math.sqrt(n.varB) / root, 3, 'welch'), [term('odchylenie po', Math.sqrt(n.varB), 0), '/', term('pierwiastek z liczby sesji po', root, 0)]),
      ];
    },
    emphasize: () => ['student', 'welch', 'sygnal'],
    caption: 'Trójkąty szumu: szary — Student (oba odcinki z wspólnego rozrzutu), niebieski i pomarańczowy — Welch (szum każdej grupy osobno).',
  },
  {
    id: 'koszt',
    stage: 'swiat',
    title: 'Ile to kosztuje — świat bez efektu',
    predict: predictAlarms,
    controls: ['uklad'],
    what: (c) => ukladNote(ukladOf(c)),
    why: `Student myli się w obie strony, zależnie od tego, która grupa jest mniejsza: za często alarmuje, gdy rozrzucona jest mała grupa, za rzadko — gdy duża. Welch trzyma nominalne ${pc(ALPHA, 0)} w obu układach.`,
    formulas: worldFormulas,
    animate: {
      duration: 4,
      lead: 'Puszczamy światy, w których build nic nie zmienia, i liczymy w każdym oba testy. Słupki pokazują bieżący odsetek alarmów.',
      frame: (_prev, next, t) => cardActors(next, { k: shownWorlds(fixedWorlds(ukladOf(next)).length, t) }),
    },
    emphasize: () => ['alarmy'],
    caption: `Szare słupki — Student, pomarańczowa obwódka — Welch (nie grupa „po”); przerywana linia — nominalne ${pc(ALPHA, 0)}.`,
  },
  {
    id: 'rowne',
    stage: 'zalozenia',
    title: 'Kiedy wszystko jedno',
    controls: ['uklad'],
    what: (c) => {
      const e = equalCase();
      const key: FixedKey = 'rowne';
      return `Założenie Studenta to równe rozrzuty; pozostałe założenia (niezależne sesje, średnie bliskie dzwonu) są jak w 8.B3. Gdy obie grupy mają tyle samo sesji, wariancja łączna to zwykła średnia dwóch wariancji, więc błąd standardowy Studenta = pierwiastek z ((wariancja przed + wariancja po) / liczba sesji w każdej grupie) — dokładnie to, co liczy Welch. Przykład z tymi samymi odchyleniami, ale po ${fmtInt(N_BEFORE)} sesji: pierwiastek z ((${fmtFixed(SD_BEFORE ** 2, 0)} + ${fmtFixed(SD_AFTER ** 2, 0)}) / ${fmtInt(N_BEFORE)}) = pierwiastek z ${fmtFixed(e.varTermA + e.varTermB, 3)} = ${fmtFixed(e.seS, 3)} ms w obu testach, więc t = ${fmtNum(EFFECT, 1)} / ${fmtFixed(e.seS, 3)} = ${fmtFixed(e.tS, 2)} w obu. Różnią się tylko stopnie swobody (${fmtInt(e.dfS)} kontra ${fmtNum(e.dfW, 1)}), więc p jest prawie takie samo: ${fmtP(e.pS)} i ${fmtP(e.pW)}. W symulacji fałszywych alarmów Student ma ${pc(rate(key, BIT.student), 1)}, Welch ${pc(rate(key, BIT.welch), 1)}. ${ukladOf(c) === 'rowne' ? 'Słupki pokazują ten układ: oba testy alarmują blisko 5%.' : 'Ustaw „układ grup” na „równe grupy”, żeby zobaczyć słupki.'}`;
    },
    why: () => {
      const small = FIXED.mocMale;
      const big = FIXED.mocDuze;
      return `Welch nic nie kosztuje, a chroni przed problemem z poprzedniego kroku. Przy równych rozrzutach (po ${fmtNum(small.cfg.sd1, 1)} ms) w symulacji ${fmtInt(small.cfg.n1)} + ${fmtInt(small.cfg.n2)} sesji i efekcie ${fmtNum(Math.abs(small.cfg.effect), 1)} ms moc Studenta to ${pc(rate('mocMale', BIT.student), 1)}, a Welcha ${pc(rate('mocMale', BIT.welch), 1)}; przy ${fmtInt(big.cfg.n1)} + ${fmtInt(big.cfg.n2)} sesjach i efekcie ${fmtNum(Math.abs(big.cfg.effect), 1)} ms: ${pc(rate('mocDuze', BIT.student), 1)} i ${pc(rate('mocDuze', BIT.welch), 1)}.`;
    },
    formulas: () => {
      const e = equalCase();
      return [
        formula(term('błąd standardowy obu testów', e.seS, 3), ['pierwiastek z ((', term('wariancja przed', SD_BEFORE ** 2, 0), '+', term('wariancja po', SD_AFTER ** 2, 0), ') /', term('liczba sesji w każdej grupie', N_BEFORE, 0), ')']),
        formula(term('t', e.tS, 2), [term('różnica średnich', EFFECT, 1, 'sygnal'), '/', term('błąd standardowy', e.seS, 3)]),
      ];
    },
    emphasize: () => ['alarmy'],
    caption: 'Szare słupki — Student, pomarańczowa obwódka — Welch; zmień „układ grup”, żeby porównać.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu i przedział',
    what: (c) => {
      const n = numsOf(c.data);
      const [sl, su] = ends(n, 'S');
      const [wl, wu] = ends(n, 'W');
      return `Różnica ${fmtNum(n.diff, 1)} ms. Przedział ${fmtInt(LEVEL * 100)}% Studenta: od ${fmtFixed(sl, 2)} do ${fmtFixed(su, 2)} ms, Welcha: od ${fmtFixed(wl, 2)} do ${fmtFixed(wu, 2)} ms. d Cohena (Cohen's d) = różnica / odchylenie łączne = ${fmtNum(n.diff, 1)} / ${fmtFixed(n.pooledSd, 3)} = ${fmtFixed(n.d, 2)}.`;
    },
    why: (c) => {
      const n = numsOf(c.data);
      const [wl, wu] = ends(n, 'W');
      return `Przedział Studenta ${ends(n, 'S')[1] < 0 ? 'wyklucza zero' : 'obejmuje zero'}, przedział Welcha ${wl <= 0 && wu >= 0 ? 'obejmuje zero' : 'wyklucza zero'} — tak jak mówią wartości p (${fmtP(n.pS)} i ${fmtP(n.pW)}). Szerszy przedział Welcha odpowiada większemu, uczciwiej policzonemu szumowi.`;
    },
    formulas: intervalFormulas,
    emphasize: () => ['student', 'welch', 'sygnal'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const n = numsOf(c.data);
      return `Tasujemy etykiety „przed/po” między ${fmtInt(n.nA + n.nB)} sesji ${fmtInt(sim.values.length)} razy (zob. 7.1) i za każdym razem liczymy t Studenta — to [[test permutacyjny]]. Wyników co najmniej tak skrajnych jak nasze t = ${fmtFixed(n.tS, 2)} było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)}. Dla porównania: wzór Studenta ${fmtP(n.pS)}, wzór Welcha ${fmtP(n.pW)}.`;
    },
    why: 'Tasowanie zakłada [[wymienialność]] grup: ten sam rozkład, a więc także ten sam rozrzut. Dlatego wychodzi blisko Studenta i nie ratuje przypadku z różnymi rozrzutami. Ten przypadek obsługuje Welch.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź i reguła',
    what: (c) => {
      const n = numsOf(c.data);
      const [wl, wu] = ends(n, 'W');
      return `Rację ma Welch: p = ${fmtP(n.pW)} jest powyżej progu ${pc(ALPHA, 0)}, więc dane nie rozstrzygają, czy build poprawił średnią (przedział Welcha od ${fmtFixed(wl, 2)} do ${fmtFixed(wu, 2)} ms). Student dał p = ${fmtP(n.pS)}, bo przypisał małej, rozrzuconej grupie spokój dużej: w symulacji alarmuje w ${pc(rate('glowny', BIT.student), 1)} światów bez efektu zamiast w ${pc(ALPHA, 0)}. Reguła karty: domyślnie Welch; Student tylko przy równych liczebnościach (wtedy to samo t) albo gdy równy rozrzut wynika z konstrukcji badania. Test t Studenta to też szczególny przypadek analizy wariancji (zob. 8.D1).`;
    },
    why: 'Jedna reguła zamiast decyzji przy każdym raporcie. Wstępny test równości rozrzutów nie jest do tego potrzebny i sam zawodzi (pułapka 1).',
    emphasize: () => ['sygnal'],
  },
];

const questionText = (c: C): RichText => {
  const n = numsOf(c.data);
  return `Arena, build ${BUILD}. Przed: **${fmtInt(n.nA)} sesji**, średnia **${fmtNum(MEAN_BEFORE, 1)} ms**, odchylenie **${fmtNum(SD_BEFORE, 1)} ms**. Po: tylko **${fmtInt(n.nB)} sesji** (wdrożenie w połowie tygodnia), średnia **${fmtNum(MEAN_AFTER, 1)} ms**, odchylenie **${fmtNum(SD_AFTER, 1)} ms** (część sprzętu dostała nowe zacięcia). Kolega liczy [[test t Studenta]] (Student's t-test): p = ${fmtP(n.pS)} i pisze „istotna poprawa”. Ty liczysz test Welcha: p = ${fmtP(n.pW)}. Te same dane, dwa wnioski. Kto ma rację i dlaczego oprogramowanie w ogóle oferuje dwa testy?`;
};

export default buildTestCard<Data>({
  id: '8.B4',
  title: 'Dwa testy t, dwa wnioski — któremu wierzyć?',
  cardName: 't Studenta',
  level: 'pogłębienie',
  requires: ['8.B3'],
  defaultSeed: 1,
  question: questionText,
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: student,
  card: {
    pytanie: 'Student czy Welch?',
    dane: (c) => `${fmtInt(c.data.before.length)} + ${fmtInt(c.data.after.length)} sesji`,
    miara: (c) => `${fmtFixed(numsOf(c.data).tS, 2)} / Welch ${fmtFixed(numsOf(c.data).tW, 2)}`,
    swiat: { value: () => `alarmy ${pc(rate('glowny', BIT.student), 1)} / ${pc(rate('glowny', BIT.welch), 1)}`, at: 'koszt' },
    p: { value: (c) => `${fmtP(numsOf(c.data).pS)} / Welch ${fmtP(numsOf(c.data).pW)}`, at: 'student-welch' },
    efekt: (c) => `${fmtNum(numsOf(c.data).diff, 1)} ms, d = ${fmtFixed(numsOf(c.data).d, 2)}`,
  },
  params: [
    {
      id: 'uklad',
      label: 'układ grup',
      help: 'Zmienia tylko słupki fałszywych alarmów w dolnym pasie.',
      kind: 'choice',
      default: 'glowny',
      options: [
        { value: 'glowny', label: `${fmtInt(FIXED.glowny.cfg.n1)} (odch. ${fmtNum(FIXED.glowny.cfg.sd1, 0)}) + ${fmtInt(FIXED.glowny.cfg.n2)} (odch. ${fmtNum(FIXED.glowny.cfg.sd2, 0)}) — jak w danych` },
        { value: 'zamiana', label: `zamiana: ${fmtInt(FIXED.zamiana.cfg.n1)} (odch. ${fmtNum(FIXED.zamiana.cfg.sd1, 0)}) + ${fmtInt(FIXED.zamiana.cfg.n2)} (odch. ${fmtNum(FIXED.zamiana.cfg.sd2, 0)})` },
        { value: 'rowne', label: `równe grupy: ${fmtInt(FIXED.rowne.cfg.n1)} (odch. ${fmtNum(FIXED.rowne.cfg.sd1, 0)}) + ${fmtInt(FIXED.rowne.cfg.n2)} (odch. ${fmtNum(FIXED.rowne.cfg.sd2, 0)})` },
      ],
    },
  ],
  nullDist: { ...tNull({ domain: [-5, 5] }), showFrom: 'symulacja' },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => permutationDraw(d.before, d.after, studentT)),
    axis: 'null',
    lead: 'Tasujemy etykiety „przed/po” i liczymy t Studenta od nowa — histogram rośnie na tle krzywej rozkładu t.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja — próbki klatek najpierw agregujemy do sesji (zob. 7.1);' },
    { short: 'średnie bliskie dzwonu', text: 'średnie obu grup mają rozkład bliski dzwonu — przy kilkudziesięciu sesjach zwykle tak (zob. 8.B3);' },
    { short: 'równe rozrzuty', text: `**obie grupy mają ten sam rozrzut** — to zakłada Student (wspólna wariancja), a Welch tego nie wymaga; tu rozrzuty to ${fmtNum(SD_BEFORE, 1)} i ${fmtNum(SD_AFTER, 1)} ms, więc to założenie nie stoi.` },
  ],
  steps,
  scene: (c) => cardActors(c),
  caption: (c) => (c.reached('student-welch') ? 'Górny pas — sesje; środkowy — szum dwoma drogami; dolny — świat bez efektu.' : 'Dwa rzędy sesji: niebieski przed buildem, pomarańczowy po.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

