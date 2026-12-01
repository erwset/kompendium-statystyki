/** Lekcja 12.1 — pułapki: agregacja do sesji, gęstszy zapis, „agregacja niszczy informację”. */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { ALPHA, BASE, GROUP, WORLDS, SESSIONS, SAMPLES, alarmRate, deffOf, effectiveOf, emptyWorlds, iccSession, samplesPerGroup, sessionMultiplier, type Design } from './model';
import { type SimState, simReadouts, worldsAction } from './sandbox';
import { barsScene, effectiveScene, flatHistScene, roundTo } from './scene';

// ── 1. sesje ──
export const K_TRAP = [1, 2, 3, 4, 5, 6, 7];
const withK = (k: number): Design => ({ ...BASE, sessions: k });
/** Ile wariancji test po sesjach „gubi” na każdą dodatkową sesję gracza: korelacja w graczu / rozrzut sesji. */
export const PER_SESSION = roundTo(sessionMultiplier(withK(2)) - 1, 3);
const ratesTxt = K_TRAP.map((k) => fmtPct(alarmRate(withK(k), 1), 0)).join(' → ');

const sessionsDemo: Demo<{ k: number }> = {
  params: [{ id: 'k', label: 'Sesji na gracza', kind: 'slider', default: SESSIONS, min: 1, max: 7, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ k: Math.round(Number(env.params.k)) }),
  view: (s) => barsScene(K_TRAP.map((k) => ({ k, rate: alarmRate(withK(k), 1) })), s.k, `Fałszywe alarmy testu po sesjach (wzór), gdy sprzęt nie ma wpływu. Przerywana linia — uczciwe ${fmtPct(ALPHA, 0)}.`, true),
  formulas: (s) => {
    const m = roundTo(1 + (s.k - 1) * PER_SESSION, 2);
    return [{ result: { label: 'ile razy wariancja większa, niż myśli test', value: m, text: fmtFixed(m, 2) }, expr: ['1', '+', { label: 'sesji gracza − 1', value: s.k - 1, text: fmtInt(s.k - 1) }, '×', { label: 'dokładka na sesję', value: PER_SESSION, text: fmtFixed(PER_SESSION, 3) }] }];
  },
  readouts: (s) => [{ label: 'fałszywe alarmy po sesjach', text: fmtPct(alarmRate(withK(s.k), 1), 1), value: alarmRate(withK(s.k), 1), tag: 'alarm', strong: true }],
};

// ── 2. gęstszy zapis ──
const withM = (m: number): Design => ({ ...BASE, samples: m });
export const N_LIMIT = (GROUP * SESSIONS) / (iccSession(BASE) + (SESSIONS - 1) * BASE.iccUser);
const CURVE: Array<[number, number]> = Array.from({ length: 41 }, (_, i) => {
  const m = 10 ** (1 + (3 * i) / 40);
  return [m, effectiveOf(withM(m))];
});
const denseDemo: Demo<{ m: number }> = {
  params: [{ id: 'm', label: 'Próbek na sesję', kind: 'slider', default: SAMPLES, min: 10, max: 10000, step: 1, scale: 'log', format: (v) => fmtInt(Math.round(v)) }],
  init: (env) => ({ m: Math.round(Number(env.params.m)) }),
  view: (s) => effectiveScene(CURVE, [s.m, effectiveOf(withM(s.m))], N_LIMIT, 'Efektywna liczebność na grupę przy coraz gęstszym zapisie. Przerywana linia — granica przy nieskończenie gęstym zapisie.'),
  readouts: (s) => [
    { label: 'próbek w grupie', text: fmtInt(samplesPerGroup(withM(s.m))), value: samplesPerGroup(withM(s.m)) },
    { label: 'efekt schematu', text: fmtFixed(deffOf(withM(s.m)), 1), value: deffOf(withM(s.m)) },
    { label: 'efektywna liczebność', text: fmtFixed(effectiveOf(withM(s.m)), 1), value: effectiveOf(withM(s.m)), strong: true },
  ],
};

// ── 3. moc testu po graczach ──
export const POWER_DIFF = 3;
export const POWER_CFG: Record<string, Design> = {
  g100: { ...BASE, diff: POWER_DIFF / 100 },
  g200: { ...BASE, group: 2 * GROUP, diff: POWER_DIFF / 100 },
  g100m2000: { ...BASE, samples: 2 * SAMPLES, diff: POWER_DIFF / 100 },
};
const powerDemo: Demo<SimState> = {
  params: [{ id: 'uklad', label: 'Badanie', kind: 'choice', default: 'g100', options: [
    { value: 'g100', label: `${fmtInt(GROUP)} graczy na grupę` }, { value: 'g200', label: `${fmtInt(2 * GROUP)} graczy na grupę` },
    { value: 'g100m2000', label: `${fmtInt(GROUP)} graczy, ${fmtInt(2 * SAMPLES)} próbek na sesję` },
  ] }],
  init: (env) => ({ worlds: emptyWorlds(POWER_CFG[String(env.params.uklad)] ?? POWER_CFG.g100), level: 2 }),
  view: (s) => flatHistScene(s.worlds, 2, 12, 'różnica mocny − słaby, test po graczach', s.worlds.done > 0 ? 'Pomarańczowe — test wykrył prawdziwą różnicę. Przerywana linia — prawdziwa różnica.' : `Naciśnij „${fmtInt(WORLDS)} światów”. Prawdziwa różnica — przerywana linia.`),
  readouts: (s) => simReadouts(s),
  actions: [worldsAction<SimState>()],
};

const rate = (d: Design): string => fmtPct(alarmRate(d, 2), 0);
const deff10k = deffOf(withM(10 * SAMPLES));

export const traps: Trap[] = [
  {
    id: '12.1-t-sesje', title: 'Agregacja do sesji',
    claim: '„Zagregowałem do sesji — to już porządne dane.”',
    body: `Kusi, bo każda sesja jest osobnym wierszem w tabeli \`sesje\`. Ale ${fmtInt(SESSIONS)} sesji jednego gracza dzieli jego upodobania: test po sesjach liczy ${fmtInt(2 * GROUP * SESSIONS)} jednostek tam, gdzie niezależnych jest ${fmtInt(2 * GROUP)}. Każda dodatkowa sesja gracza dokłada ok. ${fmtFixed(PER_SESSION, 2)} do mnożnika wariancji, której test nie widzi. Fałszywe alarmy przy 1…7 sesjach na gracza: ${ratesTxt}. Naprawa: liczyć po graczach — jedna liczba na gracza, [[bootstrap grupowy]] po graczach (lekcja 6.9) albo model wielopoziomowy (lekcja 9.11).`,
    watch: 'Przesuwaj suwak „Sesji na gracza” od 1 do 7. Przy jednej sesji test jest uczciwy; z każdą sesją alarmów przybywa.',
    demo: sessionsDemo,
    fix: { lessonId: '6.9', text: 'bootstrap grupowy po graczach' },
  },
  {
    id: '12.1-t-gesciej', title: 'Gęstszy zapis',
    claim: '„Zapiszę pozycję co 0,1 s, będzie dziesięć razy pewniej.”',
    body: `Kusi, bo więcej próbek zwykle daje mniejszy błąd. Ale kolejne próbki jednej sesji mówią prawie to samo. Przy ${fmtInt(10 * SAMPLES)} próbkach na sesję efekt schematu = 1 + ${fmtInt(10 * SAMPLES - 1)} × ${fmtFixed(iccSession(BASE), 2)} + ${fmtInt(SESSIONS - 1)} × ${fmtInt(10 * SAMPLES)} × ${fmtFixed(BASE.iccUser, 2)} = ${fmtFixed(deff10k, 1)}, a efektywna liczebność rośnie z ${fmtFixed(effectiveOf(BASE), 1)} do ${fmtFixed(effectiveOf(withM(10 * SAMPLES)), 1)}. Granica przy nieskończenie gęstym zapisie to ${fmtFixed(N_LIMIT, 1)}: o pewności decyduje liczba graczy i ich różnorodność, nie gęstość zapisu.`,
    watch: 'Przesuwaj suwak „Próbek na sesję”. Od kilkuset próbek linia jest prawie płaska.',
    demo: denseDemo,
    fix: { lessonId: '5.8', text: 'efekt schematu i efektywna liczebność' },
  },
  {
    id: '12.1-t-utrata', title: 'Agregacja „niszczy informację”',
    claim: `„Agregując do gracza, wyrzucam ${fmtInt(2 * GROUP * SESSIONS * SAMPLES - 2 * GROUP)} wierszy i tracę moc.”`,
    body: `Kusi, bo uśrednianie wygląda jak wyrzucanie danych. Ale informacja o różnicy między grupami siedzi w różnicach między graczami — [[moc testu]] zależy od liczby graczy. Przy prawdziwej różnicy ${fmtInt(POWER_DIFF)} punktów procentowych test po graczach wykrywa ją w ${rate(POWER_CFG.g100)} światów przy ${fmtInt(GROUP)} graczach na grupę i w ${rate(POWER_CFG.g200)} przy ${fmtInt(2 * GROUP)}. Dwa razy więcej próbek na sesję przy ${fmtInt(GROUP)} graczach daje dalej ${rate(POWER_CFG.g100m2000)}.`,
    watch: `Wybierz badanie i naciśnij „${fmtInt(WORLDS)} światów”. Porównaj odsetek alarmów dla trzech układów.`,
    demo: powerDemo,
    fix: { lessonId: '7.7', text: 'planowanie liczebności' },
  },
];
