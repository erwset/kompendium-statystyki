/** Lekcja 7.12 — pułapki. Pokazy na wspólnej symulacji badań z piaskownicy. */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { MARGIN, MEAN_MS, NAIVE, SD, STUDY, analyzeStudy, powerNonInf, powerTwo, r2, seExact, seOf } from './model';
import { L_TRAP } from './scene';
import { BATCH, FIT_EXTRA, batchCount, judge, marginFor, runBatch, simInit, simScene, verdictText, type SimState } from './sandbox';

const WORSE_1 = 1;
const SE_N = seOf(NAIVE.n);
const P_N = fmtNum(r2(analyzeStudy(NAIVE).pTwo), 2);
const POWER_TWO = powerTwo(WORSE_1, SE_N);
const POWER_NI = powerNonInf(WORSE_1, SE_N, MARGIN);
const msParam = (max: number, step: number, def: number, label: string) =>
  ({ id: 'prawda', label, kind: 'slider' as const, default: def, min: 0, max, step, format: (v: number) => `${fmtSigned(v, 2)} ms` });
const sto = { id: 'sto', label: `${fmtInt(BATCH)} badań`, run: runBatch, progress: (s: SimState) => (s.batch?.length ?? 0) / BATCH };

const demo1: Demo<SimState> = {
  params: [msParam(1.5, 0.1, WORSE_1, 'Prawdziwe pogorszenie')],
  init: (env) => simInit(env, { truth: Number(env.params.prawda), n: NAIVE.n, sd: SD, margin: MARGIN, mode: 'nie', fit: false }),
  view: (s) => simScene(s, L_TRAP, `${fmtInt(NAIVE.n)} + ${fmtInt(NAIVE.n)} sesji. Szare odcinki: „nie gorzej” nie wykazane.`),
  readouts: (s) => {
    const { a } = judge(s, s.diff);
    const out: Readout[] = [
      { label: 'to badanie: zwykły test', text: a.different ? 'istotne' : 'nieistotne' },
      { label: 'to badanie', text: verdictText(s, a) },
      { label: 'moc zwykłego testu (rachunek)', text: fmtPct(powerTwo(s.truth, seExact(s.n, s.sd))), value: powerTwo(s.truth, seExact(s.n, s.sd)) },
    ];
    if (s.batch) out.push(
      { label: `zwykły test „nieistotne” (z ${fmtInt(s.batch.length)})`, text: fmtInt(batchCount(s, (j) => !j.a.different)), value: batchCount(s, (j) => !j.a.different) },
      { label: `„nie gorzej niż” wykazane (z ${fmtInt(s.batch.length)})`, text: fmtInt(batchCount(s, (j) => j.ok)), value: batchCount(s, (j) => j.ok) },
    );
    return out;
  },
  actions: [sto],
};

/** Pułapka 2: przykład z treści — przedział do +0,35, margines dopasowany 0,40. */
const SEEN_HI = 0.35;
const TRUE_WORSE = 0.5;
const demo2: Demo<SimState> = {
  params: [msParam(TRUE_WORSE, 0.05, TRUE_WORSE, 'Prawdziwe pogorszenie'),
    { id: 'dopasuj', label: `Margines = górny koniec + ${fmtFixed(FIT_EXTRA, 2)}`, kind: 'toggle', default: false }],
  init: (env) => simInit(env, { truth: Number(env.params.prawda), n: STUDY.n, sd: SD, margin: MARGIN, mode: 'nie', fit: env.params.dopasuj === true }),
  view: (s) => simScene(s, L_TRAP, `${fmtInt(STUDY.n)} + ${fmtInt(STUDY.n)} sesji. ${s.fit ? 'Pas marginesu przesuwa się za wynikiem.' : `Margines stały: ${fmtFixed(MARGIN, 2)} ms.`}`),
  readouts: (s) => {
    const { a, ok } = judge(s, s.diff);
    const out: Readout[] = [
      { label: 'margines tego badania', text: `${fmtFixed(marginFor(s, s.diff), 2)} ms` },
      { label: 'to badanie', text: ok ? '„nie gorzej niż” wykazane' : verdictText(s, a), strong: true },
    ];
    if (s.batch) out.push({ label: `wykazane (z ${fmtInt(s.batch.length)})`, text: fmtInt(batchCount(s, (j) => j.ok)), strong: true });
    return out;
  },
  actions: [sto],
};

export const traps: Trap[] = [
  {
    id: 'p-bezpieczny', title: 'Nieistotne, więc bezpieczne',
    claim: `„p = ${P_N}, więc build jest bezpieczny.”`,
    body: `Kusi, bo „bez istotnej różnicy” brzmi jak „bez zmian”. Ale brak dowodu pogorszenia to nie dowód jego braku. Przy ${fmtInt(NAIVE.n)} sesjach na grupę zwykły test przeoczyłby nawet pogorszenie o ${fmtNum(WORSE_1)} ms (${fmtPct(WORSE_1 / MEAN_MS)} czasu klatki) w ok. ${fmtPct(1 - POWER_TWO)} badań, bo jego [[moc testu]] to tylko ${fmtPct(POWER_TWO)} (lekcja 7.3). Test „nie gorzej niż” przy takim pogorszeniu ogłasza bezpieczeństwo z szansą ${fmtPct(POWER_NI, 1)}, czyli prawie nigdy: jego przedział jest za szeroki, żeby zmieścić się pod marginesem.`,
    watch: `Kliknij „${fmtInt(BATCH)} badań” przy prawdziwym pogorszeniu ${fmtNum(WORSE_1)} ms i porównaj dwa odczyty: ile razy zwykły test mówi „nieistotne”, a ile razy „nie gorzej niż” ogłasza bezpieczeństwo. Potem przesuń suwak na 0 i powtórz.`,
    demo: demo1,
    fix: { lessonId: '7.7', text: 'Planowanie liczby sesji przed badaniem' },
  },
  {
    id: 'margines-po-fakcie', title: 'Margines po obejrzeniu danych',
    claim: '„Margines ustalę, jak zobaczę przedział.”',
    body: `Kusi: „wyszło do ${fmtSigned(SEEN_HI, 2)}, to margines ${fmtFixed(r2(SEEN_HI + FIT_EXTRA), 2)} jest rozsądny”. Ale margines dopasowany do danych zawsze „przejdzie”: górny koniec przedziału leży z definicji pod marginesem „górny koniec + ${fmtFixed(FIT_EXTRA, 2)}”. To [[ogród rozwidlających się ścieżek]] (lekcja 7.9) w czystej postaci: wynik wybiera regułę, która go zaliczy. Margines ma wynikać z wymagania produktu i trafić do [[plan analizy ustalony z góry|planu analizy]], zanim zbierzemy dane.`,
    watch: `Włącz „Margines = górny koniec + ${fmtFixed(FIT_EXTRA, 2)}” i kliknij „${fmtInt(BATCH)} badań” przy prawdziwym pogorszeniu ${fmtFixed(TRUE_WORSE, 2)} ms: „nie gorzej niż” wychodzi w każdym badaniu. Wyłącz przełącznik i powtórz ze stałym marginesem ${fmtFixed(MARGIN, 2)} ms.`,
    demo: demo2,
    fix: { lessonId: '13.2', text: 'Plan analizy ustalony z góry' },
  },
];
