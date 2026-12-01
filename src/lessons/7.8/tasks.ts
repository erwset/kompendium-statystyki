import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, plural, verbFor } from '../../engine/format';
import type { BlockItem, CaseStudyTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ALPHA, M, adjust, atLeastOne, bhMaxK, holmStop, nullWorlds } from './model';
import { CAM_FLAT, fmtPv } from './scene';

// ───────────────────────────── 1. Studium: trzy poprawki do listy 10 wartości p ─────────────────────────────

export const Z1 = [0.001, 0.004, 0.006, 0.008, 0.026, 0.029, 0.041, 0.1, 0.34, 0.72] as const;
const N1 = Z1.length;
const pList = fmtList(Z1.map((p) => fmtNum(p, 3)), 'i');
const RAW = Z1.filter((p) => p <= ALPHA).length;
const BONF1 = ALPHA / N1;
const BONF_N = adjust(Z1, 'bonferroni').discoveries;
const HOLM_N = adjust(Z1, 'holm').discoveries;
const BH_N = adjust(Z1, 'bh').discoveries;
const HOLM_STOP = holmStop(Z1)!;
const BH_K = bhMaxK(Z1);
/** Pomyłki: Holm z progiem alfa / (m − k), BH zatrzymany na pierwszym niepowodzeniu, BH z progami Holma. */
const HOLM_OFF_BY_ONE = (() => { let k = 0; while (k < N1 && Z1[k] <= ALPHA / (N1 - k - 1 || 1)) k++; return k; })();
const BH_FIRST_FAIL = (() => { let k = 0; while (k < N1 && Z1[k] <= ((k + 1) / N1) * ALPHA) k++; return k; })();
const holmTh = (k: number): number => ALPHA / (N1 - k + 1);
const bhTh = (k: number): number => (k / N1) * ALPHA;
const thList = (f: (k: number) => number, n: number): string => fmtList(Array.from({ length: n }, (_, i) => fmtPv(f(i + 1))), 'i');
const walk = (f: (k: number) => number, n: number): string =>
  Array.from({ length: n }, (_, i) => `${fmtInt(i + 1)}: ${fmtNum(Z1[i], 3)} ${Z1[i] <= f(i + 1) ? '≤' : '>'} ${fmtPv(f(i + 1))} ${Z1[i] <= f(i + 1) ? '✓' : '✗'}`).join('; ');

const stage = (id: string, title: string, prompt: string, answer: number, hints: [string, string, string], solution: string, explanation: string,
  mistakes: NumericTask['mistakes'] = []): NumericTask => ({
  kind: 'liczbowe', id, title, prompt, answer, tolerance: 0, answerText: fmtInt(answer), unit: 'odkryć', hints, solution: [solution], explanation, mistakes,
  samples: { correct: fmtInt(answer), wrong: fmtInt(answer === N1 ? 0 : answer + 1 === HOLM_OFF_BY_ONE ? answer + 2 : answer + 1) },
});

const z1: CaseStudyTask = {
  kind: 'studium', id: '7.8-z1', title: 'Trzy poprawki do jednej listy',
  prompt: 'Cztery etapy: ile odkryć bez poprawki, po Bonferronim, po Holmie i po Benjaminim–Hochbergu.',
  intro: `Dziesięć stref testowych Stacji, w każdej test przed/po. Wartości p posortowane od najmniejszej: ${pList}. Poziom istotności ${fmtNum(ALPHA)}.`,
  hints: ['Każdy etap ma własne podpowiedzi.', 'Zawsze idź od najmniejszego p.', 'Liczba testów to 10.'],
  explanation: `Ta sama lista daje ${fmtInt(RAW)}, ${fmtInt(BONF_N)}, ${fmtInt(HOLM_N)} albo ${fmtInt(BH_N)} odkryć — zależnie od tego, czego pilnujemy. Holm nigdy nie znajdzie mniej niż Bonferroni, a BH zwykle znajduje najwięcej, bo pilnuje odsetka pomyłek, a nie szansy choć jednej.`,
  stages: [
    stage('7.8-z1a', 'Bez poprawki', `Ile odkryć bez poprawki, przy progu ${fmtNum(ALPHA)}?`, RAW,
      ['Odkrycie to p nie większe od progu.', `Próg jest jeden dla wszystkich: ${fmtNum(ALPHA)}.`, `${fmtList(Z1.filter((p) => p <= ALPHA).map((p) => fmtNum(p, 3)))} są ≤ ${fmtNum(ALPHA)}; reszta nie. Razem ${fmtInt(RAW)}.`],
      `Z ${fmtInt(N1)} wartości p ${fmtInt(RAW)} nie przekracza ${fmtNum(ALPHA)}.`, 'Bez poprawki każdy test ma własne 5% szans na fałszywy alarm.'),
    stage('7.8-z1b', 'Bonferroni', 'Ile odkryć po poprawce Bonferroniego?', BONF_N,
      ['Bonferroni dzieli poziom istotności przez liczbę testów.', `próg = ${fmtNum(ALPHA)} / ${fmtInt(N1)}`, `próg = ${fmtNum(ALPHA)} / ${fmtInt(N1)} = ${fmtPv(BONF1)}; przechodzą ${fmtList(Z1.filter((p) => p <= BONF1).map((p) => fmtNum(p, 3)))}.`],
      `próg = ${fmtNum(ALPHA)} / ${fmtInt(N1)} = ${fmtPv(BONF1)}; pod nim ${verbFor(BONF_N, 'leży', 'leżą', 'leży')} ${fmtInt(BONF_N)} ${plural(BONF_N, 'wartość', 'wartości', 'wartości')} p.`, 'Jeden surowy próg dla wszystkich testów.',
      [{ value: RAW, message: `To porównanie z ${fmtNum(ALPHA)}, czyli bez poprawki. Najpierw podziel próg przez liczbę testów.` }]),
    stage('7.8-z1c', 'Holm', 'Ile odkryć po procedurze Holma?', HOLM_N,
      ['Próg dla k-tego najmniejszego p to poziom istotności / (liczba testów − k + 1).', `Progi: ${thList(holmTh, 4)}… Zatrzymaj się na pierwszym p, które nie przechodzi.`, `${walk(holmTh, HOLM_STOP)} — stop. Odkrycia: ${fmtInt(HOLM_N)}.`],
      `${walk(holmTh, HOLM_STOP)}; na miejscu ${fmtInt(HOLM_STOP)} stop, więc odkryć jest ${fmtInt(HOLM_N)}.`,
      'Holm zaczyna od progu Bonferroniego i łagodzi go po każdym odkryciu, ale staje na pierwszym niepowodzeniu.',
      [
        { value: HOLM_OFF_BY_ONE, message: 'Sprawdź mianownik progu: dla miejsca k to (liczba testów − k + 1), a nie (liczba testów − k). Przy miejscu 4 dzielimy przez 7.' },
        { value: BONF_N, message: 'To wynik Bonferroniego. Holm łagodzi próg po każdym odkryciu: drugie p porównujemy z 0,05 / 9, trzecie z 0,05 / 8.' },
        { value: RAW, message: 'To porównanie z 0,05. Holm ma dla każdego miejsca własny, surowszy próg.' },
      ]),
    stage('7.8-z1d', 'Benjamini–Hochberg', 'Ile odkryć po procedurze Benjaminiego–Hochberga?', BH_N,
      ['Próg dla k-tego najmniejszego p to k / liczba testów × poziom istotności.', `Progi: ${thList(bhTh, 7)}… Szukaj NAJWIĘKSZEGO k, które przechodzi.`, `${walk(bhTh, N1)}. Największe k, które przechodzi, to ${fmtInt(BH_K)}, więc ogłaszamy miejsca od 1 do ${fmtInt(BH_K)}.`],
      `${walk(bhTh, N1)}; największe k pod progiem to ${fmtInt(BH_K)}, więc odkryć jest ${fmtInt(BH_N)}.`,
      `BH nie staje na pierwszym niepowodzeniu: miejsce 5 (0,026) nie przechodzi samo, ale wchodzi do odkryć, bo dalej przechodzi miejsce ${fmtInt(BH_K)}.`,
      [
        { value: BH_FIRST_FAIL, message: 'Zatrzymanie na pierwszym niepowodzeniu to zasada Holma. BH szuka największego k, które przechodzi, i ogłasza wszystko do niego.' },
        { value: HOLM_N, message: 'To progi Holma. BH porównuje k-te p z k / liczba testów × poziom istotności.' },
        { value: RAW, message: 'To porównanie każdego p z 0,05. BH ma dla każdego miejsca próg k / 10 × 0,05.' },
      ]),
  ],
};

// ───────────────────────────── 2. Predykcja: 20 metryk na wdrożenie ─────────────────────────────

const METRICS = 20, DEPLOYS = 100;
const Z2_TRUTH = atLeastOne(METRICS, ALPHA) * 100;
export function deployVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 10 || g >= 95) return 'daleko'; // „5%” albo „20 × 5% = 100%”
  if (g >= 55 && g <= 73) return 'trafione';
  return Math.abs(g - Z2_TRUTH) <= 25 ? 'blisko' : 'daleko';
}
interface DeployState { alarmsPer: number[] }
const deployDemo: Demo<DeployState> = {
  params: [],
  init: (env) => ({ alarmsPer: nullWorlds(env, DEPLOYS, METRICS).map((ps) => ps.filter((p) => p <= ALPHA).length) }),
  view: (d) => {
    const items: BlockItem[] = d.alarmsPer.map((k, i) => ({
      key: `w${i}`, pos: [-5.5 + (i % 10) * 0.9, 4.05 - Math.floor(i / 10) * 0.9, 0], size: [0.7, 0.7, 0.1], color: k > 0 ? 'accent' : 'blueSoft', glow: k > 0,
      info: `wdrożenie ${i + 1}: ${fmtInt(k)} z ${fmtInt(METRICS)} metryk świeci`,
    }));
    const seen = d.alarmsPer.filter((k) => k > 0).length;
    return { camera: CAM_FLAT, actors: [{ kind: 'blocks', id: 'wdrozenia', shape: 'box', items },
      { kind: 'labels', id: 'licznik', items: [{ key: 'n', pos: [3.5, 4.05, 0], text: `z alarmem: ${fmtInt(seen)} / ${fmtInt(DEPLOYS)}`, style: 'value', color: 'accent', anchor: 'left' }] }],
      caption: `Każdy kwadrat to jedno wdrożenie bez zmian, z ${fmtInt(METRICS)} testami. Świeci, gdy choć jeden test dał p ≤ ${fmtNum(ALPHA)}.` };
  },
  readouts: (d) => [{ label: 'wdrożenia z alarmem w tym losowaniu', text: `${fmtInt(d.alarmsPer.filter((k) => k > 0).length)} / ${fmtInt(DEPLOYS)}`, value: d.alarmsPer.filter((k) => k > 0).length, strong: true }],
};
const z2: PredictTask = {
  kind: 'predykcja', id: '7.8-z2', title: 'Dwadzieścia metryk po każdym wdrożeniu',
  prompt: `Zespół testuje ${fmtInt(METRICS)} metryk wydajności po każdym wdrożeniu, bez poprawki, przy poziomie istotności ${fmtNum(ALPHA)}. W ilu wdrożeniach na ${fmtInt(DEPLOYS)} (gdy nic się nie zmienia) pojawi się choć jeden alarm?`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: `na ${fmtInt(DEPLOYS)}` },
  hints: [
    'Policz najpierw szansę, że w jednym wdrożeniu nic nie zaświeci.',
    `Jedna metryka zostaje spokojna z szansą ${fmtNum(1 - ALPHA)}; metryk jest ${fmtInt(METRICS)}.`,
    `szansa choć jednego = 1 − ${fmtNum(1 - ALPHA)}^${fmtInt(METRICS)} = 1 − ${fmtFixed(1 - Z2_TRUTH / 100, 3)} = ${fmtFixed(Z2_TRUTH / 100, 3)}, czyli ok. ${fmtInt(Math.round(Z2_TRUTH))} na ${fmtInt(DEPLOYS)}.`,
  ],
  explanation: `Prawie dwa wdrożenia na trzy mają alarm, choć nic się nie zmienia. Dlatego strażnik wydania z ${fmtInt(METRICS)} metrykami potrzebuje poprawki.`,
  reveal: (answer, state) => {
    const v = deployVerdict(Number(answer)), seen = (state as DeployState | undefined)?.alarmsPer.filter((k) => k > 0).length;
    const sim = seen === undefined ? '' : ` Na scenie, w tym losowaniu: ${fmtInt(seen)} na ${fmtInt(DEPLOYS)}.`;
    return {
      truthText: `ok. ${fmtInt(Math.round(Z2_TRUTH))} na ${fmtInt(DEPLOYS)}`, verdict: v,
      comment: (Number(answer) <= 10
        ? `${fmtPct(ALPHA)} to szansa pomyłki jednej metryki, a metryk jest ${fmtInt(METRICS)}.`
        : Number(answer) >= 95
          ? `${fmtInt(METRICS)} × ${fmtPct(ALPHA)} = 100% to średnia liczba alarmów (jeden na wdrożenie), nie szansa choć jednego — część wdrożeń ma ich kilka, część żadnego.`
          : `Rachunek: 1 − ${fmtNum(1 - ALPHA)}^${fmtInt(METRICS)} = ${fmtFixed(Z2_TRUTH / 100, 3)}.`) + sim,
    };
  },
  demo: deployDemo,
  samples: { correct: Math.round(Z2_TRUTH), wrong: 5 },
};

// ───────────────────────────── 3. Liczbowe: ile sektorów przy progu 0,001 ─────────────────────────────

const Z3_TH = 0.001;
const Z3 = Math.round(ALPHA / Z3_TH);
/** Pomyłka: warunek dla testów niezależnych, 1 − (1 − próg)^n ≤ alfa, daje 51. */
export const Z3_INDEP = Math.floor(Math.log(1 - ALPHA) / Math.log(1 - Z3_TH));
const z3: NumericTask = {
  kind: 'liczbowe', id: '7.8-z3', title: 'Ile sektorów zmieści próg 0,001', unit: 'sektorów',
  prompt: `Każdy sektor testujemy z progiem ${fmtNum(Z3_TH, 3)}. Ile najwięcej sektorów można tak przetestować, żeby szansa choć jednego fałszywego alarmu na pewno nie przekroczyła ${fmtPct(ALPHA)} (rachunek Bonferroniego)?`,
  answer: Z3, tolerance: 0, answerText: fmtInt(Z3),
  mistakes: [
    { value: Math.round(ALPHA * 100), message: `Poziom istotności razy 100 nie ma tu sensu. Warunek Bonferroniego: liczba testów × próg ≤ ${fmtNum(ALPHA)}.` },
    { value: Z3_INDEP, tolerance: 0, message: `To rachunek dla testów niezależnych: 1 − ${fmtNum(1 - Z3_TH, 3)}^${fmtInt(Z3_INDEP)} = ${fmtFixed(1 - (1 - Z3_TH) ** Z3_INDEP, 4)}. Bonferroni nie zakłada niezależności i obiecuje tylko tyle: liczba testów × próg ≤ ${fmtNum(ALPHA)}.` },
  ],
  hints: [
    'Bonferroni obiecuje: szansa choć jednego fałszywego ≤ liczba testów × próg.',
    `Chcemy: liczba testów × ${fmtNum(Z3_TH, 3)} ≤ ${fmtNum(ALPHA)}.`,
    `liczba testów ≤ ${fmtNum(ALPHA)} / ${fmtNum(Z3_TH, 3)} = ${fmtInt(Z3)}`,
  ],
  solution: [`liczba testów ≤ poziom istotności / próg = ${fmtNum(ALPHA)} / ${fmtNum(Z3_TH, 3)} = ${fmtInt(Z3)}`],
  explanation: `Przy ${fmtInt(Z3)} sektorach i progu ${fmtNum(Z3_TH, 3)}: ${fmtInt(Z3)} × ${fmtNum(Z3_TH, 3)} = ${fmtNum(ALPHA)}. Jeden sektor więcej i gwarancja Bonferroniego już nie wystarcza.`,
  samples: { correct: fmtInt(Z3), wrong: fmtInt(Math.round(ALPHA * 100)) },
};

// ───────────────────────────── 4. Dobierz metodę ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '7.8-z4', title: 'Która poprawka do której decyzji',
  prompt: 'Do każdej sytuacji dobierz sposób progowania.',
  options: [{ id: 'brak', label: 'bez poprawki' }, { id: 'holm', label: 'Holm' }, { id: 'bh', label: 'Benjamini–Hochberg' }],
  scenarios: [
    { id: 'a', text: 'Strażnik wydania: blokujemy build, jeśli którakolwiek z 12 metryk wydajności się pogorszy; fałszywa blokada kosztuje dzień pracy zespołu.', correct: 'holm', why: 'Każdy fałszywy alarm kosztuje, więc pilnujemy szansy choć jednego — Holm, a nie Bonferroni, bo przy tej samej ochronie nigdy nie znajdzie mniej.' },
    { id: 'b', text: 'Przegląd 1 344 wokseli Areny: szukamy kandydatów na gorące miejsca, każdego potem obejrzy level designer.', correct: 'bh', why: 'Znaleziska i tak ktoś sprawdzi, a przy tysiącach testów Holm zgubiłby prawie wszystko. BH pilnuje odsetka pomyłek wśród kandydatów.' },
    { id: 'c', text: 'Jedno pytanie zapisane przed badaniem: średni czas klatki w Arenie.', correct: 'brak', why: 'Jeden test zapisany z góry — nie ma rodziny testów, więc nie ma czego poprawiać.' },
    { id: 'd', text: '60 sektorów, raport do zarządu z listą „sektorów, które build popsuł”.', correct: 'holm', why: 'Każda pozycja na liście to twierdzenie z konsekwencjami; fałszywe oskarżenie sektora kosztuje. Holm.' },
  ],
  hints: ['Zapytaj, ile kosztuje jeden fałszywy alarm.', 'Gdy znaleziska i tak przejdą osobną kontrolę, wystarczy pilnować odsetka pomyłek wśród nich.', 'a — Holm, b — BH, c — bez poprawki, d — Holm.'],
  explanation: 'Poprawka wynika z kosztu pomyłki: drogi fałszywy alarm → Holm; tani, bo i tak sprawdzany → BH; jeden test z góry → bez poprawki.',
  samples: { correct: { a: 'holm', b: 'bh', c: 'brak', d: 'holm' }, wrong: { a: 'brak', b: 'holm', c: 'bh', d: 'brak' } },
};

// ───────────────────────────── 5. Znajdź błąd ─────────────────────────────

const Z5_MIN = 0.012;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.8-z5', title: 'Raport o trzech sektorach',
  prompt: 'Zaznacz zdania z błędem w rozumowaniu.',
  context: `Raport zespołu po wdrożeniu buildu 1.5, test permutacyjny w każdym sektorze, poziom istotności ${fmtNum(ALPHA)}.`,
  segments: [
    { id: 's1', text: `Przetestowaliśmy ${fmtInt(M)} sektorów.`, isError: false, why: 'Sam opis — i dobrze, że jest: liczba testów to pierwsza rzecz potrzebna do oceny.' },
    { id: 's2', text: `Trzy mają p < ${fmtNum(ALPHA)}, więc build pogorszył wydajność w trzech miejscach.`, isError: true, why: `Sam szum daje średnio ${fmtInt(M)} × ${fmtNum(ALPHA)} = ${fmtNum(M * ALPHA)} alarmy. Trzy świecące sektory to dokładnie tyle, ile daje przypadek.` },
    { id: 's3', text: `Najmniejsze p = ${fmtNum(Z5_MIN, 3)}; po poprawce Holma próg dla niego to ${fmtPv(ALPHA / M)}.`, isError: false, why: `Tak: najmniejsze p porównujemy z ${fmtNum(ALPHA)} / ${fmtInt(M)} = ${fmtPv(ALPHA / M)}, a ${fmtNum(Z5_MIN, 3)} jest dużo większe.` },
    { id: 's4', text: 'Po poprawce żaden sektor nie przechodzi, więc build na pewno nic nie zmienił.', isError: true, why: 'Brak dowodu to nie dowód braku. Po poprawce moc jest niska: małe, prawdziwe pogorszenie łatwo przeoczyć (lekcja 7.12).' },
  ],
  correctReasoning: `Przy ${fmtInt(M)} testach trzy alarmy to oczekiwany szum. Po poprawce Holma żaden sektor nie przechodzi, więc raport nie ma podstaw do listy „popsutych” sektorów. Nie wiemy jednak, że build nic nie zmienił — wiemy tylko, że te dane tego nie pokazują.`,
  hints: ['Dwa zdania wyciągają wniosek mocniejszy, niż pozwalają dane.', 'Ile alarmów dałby sam szum przy tej liczbie testów?', `s2: oczekiwane ${fmtNum(M * ALPHA)} alarmy z samego szumu; s4: brak alarmu po poprawce ≠ dowód braku efektu.`],
  explanation: 'Błąd w obie strony: s2 bierze szum za efekt, s4 bierze brak dowodu za dowód braku.',
  samples: { correct: ['s2', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
