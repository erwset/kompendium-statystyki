import { ease, lerp, phase as phaseOf } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARPU, BOOT_R, CAP_DEFAULT, DEFAULT_SEED_146, LEVEL_ALPHA, MEAN_A, MEAN_B, N_PLAYERS, PAYERS_A, PAYERS_B, SE_ANCHOR, SHARE_A, SHARE_B, SIGMA, TOTAL, WHALE, WHALE_OLD, WHALE_TOTAL,
  arppuOf, capData, sdPerPlayerTruth, medianOf, stepData, stepNo, totalOf, type StepData,
} from './model';
import { HIST_CAPTION, clipNote, decompRange, fmtArppu, fmtArpu, fmtPv, fmtShare, fmtSharePct, pEq, partOf, sceneFull, type DecompInput, type HistInput } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export const BUILD = '1.6';
/** Faza + surowe wyniki losowania (kwoty płacących obu grup; te same obiekty co w pamięci podręcznej, nigdy nie zmieniane). */
export interface State { phase: number; payersA: Float64Array; payersB: Float64Array }
const setup = (env: Env): State => {
  const d = stepData(env);
  return { phase: 0, payersA: d.a.payers, payersB: d.b.payers };
};
const capOf = (env: Env): number => Number(env.params.cap ?? CAP_DEFAULT);
const fmtPctl = (pct: number): string => `percentyl ${fmtNum(pct, 1)}`;
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const r = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const LN_ANCHOR = Math.log(MEAN_A / MEAN_B), LOG_SE_ANCHOR = SIGMA * Math.sqrt(1 / PAYERS_A + 1 / PAYERS_B);

function rangeOf(d: StepData): { shareMax: number; meanMax: number } {
  return decompRange([partOf(d.a), partOf(d.b), partOf(d.aWhale)]);
}
function viewAt(phase: number, env: Env, opts: { grow?: number; whaleDrop?: number; markerMix?: number } = {}): SceneSpec {
  const d = stepData(env), rg = rangeOf(d), scale = [d.a, d.b, d.aWhale];
  const h: HistInput = { a: phase >= 1 ? d.a : null, b: phase >= 3 ? d.b : null, scale, grow: phase === 1 ? opts.grow : 1 };
  const dec: DecompInput = { ...rg, a: phase >= 2 ? partOf(d.a) : null, b: phase >= 3 ? partOf(d.b) : null, grow: phase === 2 ? opts.grow : 1 };
  let caption = phase === 0 ? `Za chwilę: ${fmtInt(N_PLAYERS)} graczy grupy „przed”.` : HIST_CAPTION + clipNote([d.a, d.b]);
  if (phase === 6 || phase === 7) {
    const drop = opts.whaleDrop ?? 1, mix = opts.markerMix ?? 1;
    if (phase === 6) {
      h.a = d.aWhale;
      h.whale = { drop, color: 'blue' };
      const m = lerp(arppuOf(d.a), arppuOf(d.aWhale), mix);
      h.markers = { mean: m, median: medianOf(d.aWhale.payers), opacity: opts.markerMix === undefined ? 1 : phaseOf(drop, 0, 0.2) };
      dec.a = { share: SHARE_A, arppu: m };
      caption = `Jeden gracz grupy „przed” wydał ${fmtInt(WHALE)} zł zamiast ${fmtInt(WHALE_OLD)} zł. Patrz na znacznik średniej i znacznik mediany.`;
    } else {
      const c = capData(env, capOf(env));
      h.a = c.capAWhale;
      h.b = c.capB;
      h.whale = { drop: 1, color: 'blue', amount: Math.min(WHALE, c.cap) };
      h.markers = { mean: arppuOf(c.capAWhale), median: medianOf(c.capAWhale.payers) };
      h.cap = c.cap;
      dec.a = partOf(c.capAWhale);
      dec.b = partOf(c.capB);
      caption = `Kwoty powyżej progu ${fmtArppu(c.cap)} zł przyciągamy do progu (wieloryb też).`;
    }
  }
  if (phase === 8) caption = 'Wracamy do danych bez wieloryba: to samo pole, inny kształt.';
  return sceneFull(h, dec, caption);
}
const view = (s: State, env: Env): SceneSpec => viewAt(s.phase, env);

// ───────────────────────── wzory ─────────────────────────
const arpuFormula = (total: number, players: number, tag = 'rozbicie-a'): LiveFormula => ({
  result: term('przychód na gracza [zł]', total / players, fmtArpu(total / players), tag),
  expr: [term('suma wpłat [zł]', total, fmtInt(total), 'placacy-a'), '/', term('liczba graczy', players, fmtInt(players), 'zera-a')],
});
const productFormula = (share: number, arppu: number, tag: string): LiveFormula => ({
  result: term('przychód na gracza [zł]', share * arppu, fmtArpu(share * arppu), tag),
  expr: [term('odsetek płacących', share, fmtShare(share), tag), '×', term('średnia na płacącego [zł]', arppu, fmtArppu(arppu), tag)],
});
const ratioFormula = (): LiveFormula => {
  const rs = r(SHARE_B / SHARE_A, 2), rm = r(MEAN_B / MEAN_A, 2);
  return { result: term('iloraz przychodów', rs * rm, fmtFixed(rs * rm, 2)), expr: [term('iloraz odsetków', rs, fmtFixed(rs, 2), 'rozbicie-b'), '×', term('iloraz średnich na płacącego', rm, fmtFixed(rm, 2), 'rozbicie-b')] };
};
function propTest(d: StepData): { diff: number; se: number; z: number; p: number } {
  const pooled = (PAYERS_A + PAYERS_B) / (2 * N_PLAYERS), se = Math.sqrt(pooled * (1 - pooled) * (2 / N_PLAYERS));
  return { diff: SHARE_B - SHARE_A, se, z: r(SHARE_B - SHARE_A, 4) / r(se, 5), p: d.two.part1.pValue };
}
function logTest(d: StepData): { diff: number; se: number; t: number; p: number } {
  const diff = -d.two.part2.difference, se = Math.abs(d.two.part2.difference / d.two.part2.t);
  return { diff, se, t: r(diff, 3) / r(se, 4), p: d.two.part2.pValue };
}

// ───────────────────────── predykcja (krok 3) ─────────────────────────
export const PREDICT_PO = '14.6-p-po';
const predictPo: PredictTask = {
  kind: 'predykcja', id: PREDICT_PO, title: 'co się zmieniło po buildzie',
  prompt: `Po buildzie ${BUILD} przychód na gracza znów wynosi ${fmtArpu(ARPU)} zł. **Co się zmieniło w zakupach?**`,
  input: { type: 'choice', options: [
    { id: 'nic', text: 'nic: ta sama średnia, te same zakupy' },
    { id: 'wiecej-mniej', text: 'więcej płacących, mniejsze kwoty' },
    { id: 'mniej-wiecej', text: 'mniej płacących, większe kwoty' },
  ] },
  hints: ['Przychód na gracza to iloczyn dwóch liczb. Iloczyn może stać, gdy obie się ruszą.', 'Spójrz osobno na odsetek płacących i na średnią na płacącego po buildzie.', `Po buildzie: ${fmtShare(SHARE_B)} × ${fmtArppu(MEAN_B)} = ${fmtArpu(ARPU)}; przed: ${fmtShare(SHARE_A)} × ${fmtArppu(MEAN_A)} = ${fmtArpu(ARPU)}.`],
  explanation: `Płacących przybyło (z ${fmtSharePct(SHARE_A)} do ${fmtSharePct(SHARE_B)}), a średnia na płacącego spadła (z ${fmtArppu(MEAN_A)} do ${fmtArppu(MEAN_B)} zł). Iloczyn stoi.`,
  reveal: (answer) => {
    const truthText = `więcej płacących (${fmtSharePct(SHARE_B)} zamiast ${fmtSharePct(SHARE_A)}), mniejsze kwoty (${fmtArppu(MEAN_B)} zamiast ${fmtArppu(MEAN_A)} zł)`;
    if (answer === 'wiecej-mniej') return { truthText, verdict: 'trafione', comment: 'Dwie zmiany w przeciwne strony znoszą się w średniej.' };
    if (answer === 'nic') return { truthText, verdict: 'daleko', comment: 'Ta sama średnia nie znaczy „te same zakupy”. Średnia to iloczyn dwóch części, a obie się ruszyły.' };
    return { truthText, verdict: 'daleko', comment: 'Kierunek odwrotny: płacących przybyło, a ich średnia kwota spadła.' };
  },
  samples: { correct: 'wiecej-mniej', wrong: 'nic' },
};

// ───────────────────────── kroki ─────────────────────────
const steps: Array<Step<State>> = [
  {
    id: 'metryka', title: 'Jak wygląda metryka',
    what: (_s, env) => {
      const d = stepData(env), mx = Math.max(...d.a.payers);
      return `Histogram grupy „przed”: ${fmtInt(N_PLAYERS - PAYERS_A)} graczy z zerem i ${fmtInt(PAYERS_A)} płacących; w tym losowaniu największa wpłata to ${fmtArppu(mx)} zł. To [[metryka z mnóstwem zer]] (zero-inflated metric): prawie wszyscy mają 0, nieliczni dużo, a kwoty mają [[długi ogon]].\n\nPrzychód na gracza (ARPU) = suma wpłat / liczba graczy = ${fmtInt(TOTAL)} / ${fmtInt(N_PLAYERS)} = ${fmtArpu(ARPU)} zł.`;
    },
    why: `Średnia mówi o całości, ale nie widać w niej, ilu graczy płaci ani ile płacą. W kroku ${stepNo('rozbicie')} rozdzielimy te dwie rzeczy.`,
    formulas: () => [arpuFormula(TOTAL, N_PLAYERS)],
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 1.5, lead: 'Wpuszczamy graczy grupy „przed” na histogram.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : viewAt(1, env, { grow: ease(t) })) },
  },
  {
    id: 'rozbicie', title: 'Rozbicie na dwie części',
    what: `[[odsetek płacących|Odsetek płacących]] (conversion rate) = liczba płacących / liczba graczy = ${fmtInt(PAYERS_A)} / ${fmtInt(N_PLAYERS)} = ${fmtShare(SHARE_A)}, czyli ${fmtSharePct(SHARE_A)}.\n\n[[średnia na płacącego|Średnia na płacącego]] (ARPPU) = suma wpłat / liczba płacących = ${fmtInt(TOTAL)} / ${fmtInt(PAYERS_A)} = ${fmtArppu(MEAN_A)} zł.\n\nPrzychód na gracza = odsetek płacących × średnia na płacącego = ${fmtShare(SHARE_A)} × ${fmtArppu(MEAN_A)} = ${fmtArpu(ARPU)} zł. Na dole sceny to prostokąt: szerokość = odsetek, wysokość = średnia na płacącego, pole = przychód na gracza.`,
    why: 'Dwie liczby opisują dwie różne decyzje graczy: czy w ogóle kupić i za ile. Build może ruszyć każdą z nich osobno.',
    formulas: () => [productFormula(SHARE_A, MEAN_A, 'rozbicie-a')],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 1.2, lead: 'Rysujemy prostokąt grupy „przed”.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : viewAt(2, env, { grow: ease(t) })) },
  },
  {
    id: 'po', title: 'Po buildzie', predict: predictPo,
    what: `Grupa „po”: płaci ${fmtInt(PAYERS_B)} z ${fmtInt(N_PLAYERS)} graczy (${fmtSharePct(SHARE_B)}), średnio ${fmtArppu(MEAN_B)} zł. Przychód na gracza = ${fmtShare(SHARE_B)} × ${fmtArppu(MEAN_B)} = ${fmtArpu(ARPU)} zł, tyle samo co przed.\n\nIloraz odsetków = ${fmtShare(SHARE_B)} / ${fmtShare(SHARE_A)} = ${fmtFixed(SHARE_B / SHARE_A, 2)}: płacących jest ${krotnie(SHARE_B / SHARE_A, 2)} więcej. Iloraz średnich na płacącego = ${fmtArppu(MEAN_B)} / ${fmtArppu(MEAN_A)} = ${fmtFixed(MEAN_B / MEAN_A, 2)}. Iloraz przychodów = ${fmtFixed(SHARE_B / SHARE_A, 2)} × ${fmtFixed(MEAN_B / MEAN_A, 2)} = ${fmtFixed((SHARE_B / SHARE_A) * (MEAN_B / MEAN_A), 2)}.`,
    why: 'Dwie zmiany w przeciwne strony znoszą się w średniej. Prostokąt „po” jest szerszy i niższy, a pole ma to samo. Czy obie zmiany są prawdziwe, czy to przypadek, sprawdzi test.',
    formulas: () => [productFormula(SHARE_B, MEAN_B, 'rozbicie-b'), ratioFormula()],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'testy', title: 'Test każdej części',
    what: (_s, env) => {
      const d = stepData(env), pt = propTest(d), lt = logTest(d), sig = lt.p < LEVEL_ALPHA;
      return `**Czy płaci:** [[test dwóch odsetków]]. Wspólny odsetek = ${fmtInt(PAYERS_A + PAYERS_B)} / ${fmtInt(2 * N_PLAYERS)} = ${fmtFixed((PAYERS_A + PAYERS_B) / (2 * N_PLAYERS), 3)}; błąd różnicy = pierwiastek z (${fmtFixed((PAYERS_A + PAYERS_B) / (2 * N_PLAYERS), 3)} × ${fmtFixed(1 - (PAYERS_A + PAYERS_B) / (2 * N_PLAYERS), 3)} × (1/${fmtInt(N_PLAYERS)} + 1/${fmtInt(N_PLAYERS)})) = ${fmtFixed(pt.se, 5)}. Miara z = ${fmtFixed(pt.diff, 4)} / ${fmtFixed(pt.se, 5)} = ${fmtFixed(pt.z, 2)}, ${pEq(pt.p)}.\n\n**Ile, jeśli płaci:** kwoty logarytmujemy (po zlogarytmowaniu [[rozkład logarytmiczno-normalny]] staje się dzwonem) i robimy [[test t Welcha]]. W tym losowaniu: różnica średnich logarytmów (przed − po) = ${fmtFixed(lt.diff, 3)}, błąd = ${fmtFixed(lt.se, 4)}, t = ${fmtFixed(lt.diff, 3)} / ${fmtFixed(lt.se, 4)} = ${fmtFixed(lt.t, 2)}, ${pEq(lt.p)}${sig ? '' : ' — tym razem przypadek mógłby to wyjaśnić'}. Kotwica bez losowania: ln(${fmtNum(MEAN_A)} / ${fmtNum(MEAN_B)}) = ${fmtFixed(LN_ANCHOR, 3)}, błąd ${fmtNum(SIGMA)} × pierwiastek z (1/${PAYERS_A} + 1/${PAYERS_B}) = ${fmtFixed(LOG_SE_ANCHOR, 4)}, t = ${fmtFixed(LN_ANCHOR / LOG_SE_ANCHOR, 2)}.\n\nRazem to [[model dwuczęściowy]] (two-part model): osobno „czy płaci” i „ile, jeśli płaci”.`;
    },
    why: 'Każda część ma swój test, dopasowany do swojego kształtu: odsetek to zliczenie tak/nie, kwota ma długi ogon, który logarytm uspokaja. Średnia z zerami nie pasuje do żadnego z nich.',
    formulas: (_s, env) => {
      const d = stepData(env), pt = propTest(d), lt = logTest(d);
      return [
        { result: term('miara z (odsetki)', pt.z, fmtFixed(pt.z, 2), 'rozbicie-b'), expr: [term('różnica odsetków', pt.diff, fmtFixed(pt.diff, 4)), '/', term('błąd różnicy', pt.se, fmtFixed(pt.se, 5))], note: pEq(pt.p) },
        { result: term('t (logarytmy kwot)', lt.t, fmtFixed(lt.t, 2), 'placacy-b'), expr: [term('różnica średnich logarytmów', lt.diff, fmtFixed(lt.diff, 3)), '/', term('błąd', lt.se, fmtFixed(lt.se, 4))], note: `w tym losowaniu, ${pEq(lt.p)}` },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'srednia', title: 'Test samej średniej',
    what: (_s, env) => {
      const d = stepData(env), half = (d.boot.upper - d.boot.lower) / 2;
      return `[[bootstrap|Bootstrap]] różnicy przychodu na gracza (po − przed): losujemy graczy ze zwracaniem w obu grupach, ${fmtInt(BOOT_R)} razy. Różnica w danych to ${fmtSigned(0, 2)} zł, a środkowe 95% wyników bootstrapu leży od ${fmtSigned(d.boot.lower, 2)} do ${fmtSigned(d.boot.upper, 2)} zł (w tym losowaniu). Połowa szerokości to ${fmtFixed(half, 2)} zł, czyli ${fmtPct(half / ARPU)} przychodu na gracza.\n\nRachunek bez losowania: odchylenie na gracza ok. ${fmtArppu(sdPerPlayerTruth(SHARE_A, MEAN_A, SIGMA))} zł przed i ${fmtArppu(sdPerPlayerTruth(SHARE_B, MEAN_B, SIGMA))} zł po, błąd różnicy ${fmtFixed(SE_ANCHOR, 2)} zł, zasięg błędu 2 × ${fmtFixed(SE_ANCHOR, 2)} = ${fmtFixed(2 * r(SE_ANCHOR, 2), 2)} zł.`;
    },
    why: `„Brak istotnej zmiany średniej” znaczy tu tylko: nie umiemy odróżnić zmiany mniejszej niż połowa szerokości przedziału (w rachunku bez losowania ${fmtPct((2 * r(SE_ANCHOR, 2)) / ARPU)} przychodu). To nie jest „brak zmiany”, a części rozbicia ruszyły się wyraźnie.`,
    formulas: (_s, env) => {
      const se = stepData(env).seData;
      return [{ result: term('zasięg błędu [zł]', 2 * r(se, 2), fmtFixed(2 * r(se, 2), 2)), expr: ['2', '×', term('błąd różnicy z danych [zł]', se, fmtFixed(se, 2))], note: 'zasięg błędu (19 z 20) = 2 błędy różnicy' }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'wieloryb', title: 'Jeden wieloryb',
    what: (_s, env) => {
      const d = stepData(env);
      return `Jeden płacący z grupy „przed” wydaje ${fmtInt(WHALE)} zł zamiast ${fmtInt(WHALE_OLD)} zł. Suma wpłat = ${fmtInt(TOTAL)} + ${fmtInt(WHALE - WHALE_OLD)} = ${fmtInt(WHALE_TOTAL)} zł. Przychód na gracza = ${fmtInt(WHALE_TOTAL)} / ${fmtInt(N_PLAYERS)} = ${fmtArpu(WHALE_TOTAL / N_PLAYERS)} zł, o ${fmtPct(WHALE_TOTAL / TOTAL - 1)} więcej — od jednej osoby. Średnia na płacącego = ${fmtInt(WHALE_TOTAL)} / ${fmtInt(PAYERS_A)} = ${fmtArppu(WHALE_TOTAL / PAYERS_A)} zł, a mediana płacących stoi: ${fmtArppu(medianOf(d.a.payers))} zł przed zmianą i ${fmtArppu(medianOf(d.aWhale.payers))} zł po niej.\n\nTo [[wieloryb]] (whale): slangowa nazwa gracza o ogromnych wydatkach.`;
    },
    why: `Przy długim ogonie średnia zależy od kilku osób. Jedna wpłata przesunęła średnią „przed” o ${fmtArpu((WHALE - WHALE_OLD) / N_PLAYERS)} zł, więcej niż błąd różnicy z kroku ${stepNo('srednia')} (${fmtFixed(SE_ANCHOR, 2)} zł w rachunku bez losowania), więc może wywrócić wynik testu.`,
    formulas: () => [arpuFormula(WHALE_TOTAL, N_PLAYERS), { result: term('średnia na płacącego [zł]', WHALE_TOTAL / PAYERS_A, fmtArppu(WHALE_TOTAL / PAYERS_A), 'srednia-placacych'), expr: [term('suma wpłat [zł]', WHALE_TOTAL, fmtInt(WHALE_TOTAL), 'placacy-a'), '/', term('liczba płacących', PAYERS_A, fmtInt(PAYERS_A), 'placacy-a')] }],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: {
      duration: 2, lead: `Jeden gracz grupy „przed” zamiast ${fmtInt(WHALE_OLD)} zł wydaje ${fmtInt(WHALE)} zł.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : viewAt(6, env, { whaleDrop: ease(phaseOf(t, 0, 0.7)), markerMix: ease(phaseOf(t, 0.7, 1)) })),
    },
  },
  {
    id: 'ucinanie', title: 'Ucinanie kwot', controls: ['cap'],
    what: (_s, env) => {
      const pct = capOf(env), c = capData(env, pct);
      const sa = r(totalOf(c.capAWhale), 0), sb = r(totalOf(c.capB), 0);
      const head = `Próg = ${fmtPctl(pct)} kwot płacących obu grup = ${fmtArppu(c.cap)} zł. Każdą kwotę powyżej progu zastępujemy progiem (kwota ← mniejsza z (kwota, próg)); średnia z takich kwot to [[średnia winsoryzowana]].`;
      if (c.cap >= WHALE) return `${head} Przy tym ustawieniu próg to największa kwota, czyli wieloryb, więc nic się nie zmienia. Przesuń suwak „Percentyl ucięcia” w lewo.`;
      return `${head}\n\nPo ucięciu: przed = ${fmtInt(sa)} / ${fmtInt(N_PLAYERS)} = ${fmtArpu(sa / N_PLAYERS)} zł, po = ${fmtInt(sb)} / ${fmtInt(N_PLAYERS)} = ${fmtArpu(sb / N_PLAYERS)} zł. Wieloryb dokłada już tylko ${fmtArpu((Math.min(WHALE, c.cap) - WHALE_OLD) / N_PLAYERS)} zł na gracza zamiast ${fmtArpu((WHALE - WHALE_OLD) / N_PLAYERS)} zł. Błąd różnicy spada z ${fmtFixed(c.seRaw, 3)} do ${fmtFixed(c.seCap, 3)} zł; test t różnicy: ${pEq(c.pRaw)} bez ucinania, ${pEq(c.pCap)} po ucięciu (w tym losowaniu).`;
    },
    why: 'Ucinanie to wymiana: stabilniejszy test za zmianę pytania na „przychód bez skrajnych wpłat”. Próg ustalamy przed spojrzeniem w wynik, inaczej łatwo dobrać go pod tezę.',
    formulas: (_s, env) => {
      const c = capData(env, capOf(env)), sa = r(totalOf(c.capAWhale), 0), sb = r(totalOf(c.capB), 0);
      return [
        { result: term('przychód na gracza po ucięciu, przed [zł]', sa / N_PLAYERS, fmtArpu(sa / N_PLAYERS), 'rozbicie-a'), expr: [term('suma po ucięciu [zł]', sa, fmtInt(sa), 'placacy-a'), '/', term('liczba graczy', N_PLAYERS, fmtInt(N_PLAYERS))] },
        { result: term('przychód na gracza po ucięciu, po [zł]', sb / N_PLAYERS, fmtArpu(sb / N_PLAYERS), 'rozbicie-b'), expr: [term('suma po ucięciu [zł]', sb, fmtInt(sb), 'placacy-b'), '/', term('liczba graczy', N_PLAYERS, fmtInt(N_PLAYERS))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (_s, env) => {
      const d = stepData(env), pt = propTest(d), lt = logTest(d), sig = lt.p < LEVEL_ALPHA;
      const amounts = sig
        ? `ale średnia na płacącego spadła (${fmtArppu(MEAN_B)} zamiast ${fmtArppu(MEAN_A)} zł, ${pEq(lt.p)}) — to mogą być tańsze zakupy albo nowi, drobni kupujący; samo rozbicie tego nie rozstrzyga`
        : `a średnia kwota spadła z ${fmtArppu(MEAN_A)} do ${fmtArppu(MEAN_B)} zł, choć w tym losowaniu test kwot tego nie rozstrzyga (${pEq(lt.p)})`;
      return `Build zmienił zakupy: płaci więcej graczy (${fmtSharePct(SHARE_B)} zamiast ${fmtSharePct(SHARE_A)}, ${pEq(pt.p)}), ${amounts}. Przychód na gracza stoi, a przedział różnicy sięga od ${fmtSigned(d.boot.lower, 2)} do ${fmtSigned(d.boot.upper, 2)} zł.\n\nRaportujemy rozbicie, nie samą średnią. Sprawdzamy też, czy obu ruchów nie wywołała jedna zmiana w sklepie, na przykład nowy tani pakiet.`;
    },
    why: 'Zamykamy pytanie: „bez zmian” w średniej ukrywało dwie zmiany w przeciwne strony.',
    formulas: () => [ratioFormula()],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.6', title: `Przychód na gracza bez zmian — czy build ${BUILD} naprawdę nic nie zmienił w zakupach?`, part: 14, level: 'rdzeń', requires: ['1.3', '6.8'],
  defaultSeed: DEFAULT_SEED_146,
  question: `Sklep w Stacji: po ${fmtInt(N_PLAYERS)} nowych graczy przed buildem ${BUILD} i po nim. **Przychód na gracza: ${fmtArpu(ARPU)} zł przed i ${fmtArpu(ARPU)} zł po.** Producent mówi: „build nie ruszył zakupów”. Ale ${fmtPct(1 - SHARE_A)} graczy nie wydaje nic, a nieliczni wydają setki złotych. Czy „bez zmian” jest prawdą, a jeśli coś się zmieniło, to co?`,
  params: [{ id: 'cap', label: 'Percentyl ucięcia', help: 'Kwoty powyżej tego percentyla płacących zastępujemy progiem.', kind: 'slider', default: CAP_DEFAULT, min: 90, max: 100, step: 0.5, format: (v) => fmtPctl(v) }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
export { fmtPv };
