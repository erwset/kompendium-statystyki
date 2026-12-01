/** Lekcja 13.S4 — pułapki: „wrócił do dziś” jako ten sam wskaźnik, „VR nieporównywalny”, „więcej graczy to lepiej”. */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { AD_GAP, AD_SHARE, AD_SHARE_AFTER, D7_BASE, DEFAULT_CONFIG, EXPORT_DAY, HOLIDAY, TUTORIAL, configOf, expectedToday, factsOf, range, trueD7, type Config, type Facts } from './model';
import { CAM_SMALL, pct1, scene, sgn1, tileActors, weeklyActors } from './scene';

interface S { c: Config }
/** Wczesny eksport w pułapce: tydzień (dzień 14 to odpowiedź zadania 3, więc go tu nie zdradzamy). */
export const EARLY = 7;
const pp = (n: number): string => fmtCount(n, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');
const didRows = (f: Facts) => (f.cells ? [{ name: 'PC' as const, b: f.cells.pc.b.pct, a: f.cells.pc.a.pct }, { name: 'VR' as const, b: f.cells.vr.b.pct, a: f.cells.vr.a.pct }] : []);
const pm = (f: Facts, k: 'did' | 'vet'): string => { const d = f[k]; return d ? `${sgn1(d.did)} ± ${fmtFixed(d.half, 1)}` : 'brak danych'; };
const truth: Readout = { label: 'prawda: efekt samouczka (punkty procentowe)', text: sgn1(TUTORIAL), value: TUTORIAL };

/** Oczekiwane „wrócił do dziś” PC po przy eksporcie z dnia E (kohorty 0…E − 1, wiek 1…E). */
const todayAfter = (E: number): number => expectedToday(trueD7('pc', true, DEFAULT_CONFIG), range(1, E));
const exportDemo: Demo<S> = {
  params: [{ id: 'exportDay', label: 'Dzień eksportu', kind: 'slider', default: EXPORT_DAY, min: 7, max: 56, step: 7, format: (v) => `dzień ${fmtInt(v)}` }],
  init: (env) => ({ c: configOf(env.params) }),
  view: (s, env) => {
    const f = factsOf(s.c, env), t = f.today.pc;
    return scene([...weeklyActors(f, { metric: 'today', vr: false, cf: null, gaps: false, small: true }), ...tileActors({ rows: [{ name: 'PC', b: t.b.pct, a: t.a.pct }], did: null, small: true })],
      `„Wrócili do dziś” w eksporcie z dnia ${fmtInt(s.c.exportDay)}. Samouczek i ferie się nie zmieniają, zmienia się tylko data eksportu.`, CAM_SMALL);
  },
  readouts: (s, env) => {
    const f = factsOf(s.c, env), t = f.today.pc;
    return [
      { label: '„wrócił do dziś”, PC po', text: pct1(t.a.pct), value: t.a.q, strong: true },
      { label: '„wrócił do dziś”, PC przed', text: pct1(t.b.pct), value: t.b.q },
      { label: 'D7 na dojrzałych kohortach, PC przed → po', text: f.cells ? `${pct1(f.cells.pc.b.pct)} → ${pct1(f.cells.pc.a.pct)}` : 'brak dojrzałych kohort po' },
    ];
  },
};

const worldDemo = (id: 'holidayPcOnly' | 'ads', label: string): Demo<S> => ({
  params: [{ id, label, kind: 'toggle', default: false }],
  init: (env) => ({ c: configOf(env.params) }),
  view: (s, env) => {
    const f = factsOf(s.c, env);
    return scene([...weeklyActors(f, { metric: 'd7', vr: true, cf: 1, gaps: false, small: true }), ...tileActors({ rows: didRows(f), did: f.did, small: true })],
      'D7 na dojrzałych kohortach. Przerywana linia: PC bez samouczka (VR + różnica sprzed).', CAM_SMALL);
  },
  readouts: (s, env) => {
    const f = factsOf(s.c, env);
    const out: Readout[] = [{ label: 'różnica w różnicach (95%)', text: pm(f, 'did'), strong: true }, truth];
    if (id === 'holidayPcOnly') out.push({ label: 'weterani PC kontra VR (placebo)', text: pm(f, 'vet') });
    else out.push({ label: 'udział z reklam na PC przed → po', text: `${pct1(f.adShare.b)} → ${pct1(f.adShare.a)}` });
    return out;
  },
});

const shift = (AD_SHARE_AFTER - AD_SHARE) / 100, adDrop = shift * AD_GAP;
export const traps: Trap[] = [
  { id: 'do-dzis', title: 'Wrócił do dziś',
    claim: '„Wrócił do dziś” — ten sam wskaźnik dla obu okresów.',
    body: `Kusi, bo to jedna kolumna w panelu. Ale kohorty „po” są młodsze: ich gracze mieli mniej dni na powrót, więc wskaźnik je zaniża, a im wcześniejszy eksport, tym bardziej. W modelu (bez losowania) „wrócił do dziś” dla PC po wynosi ${pct1(todayAfter(EXPORT_DAY))} przy eksporcie z dnia ${fmtInt(EXPORT_DAY)} i tylko ${pct1(todayAfter(EARLY))} przy eksporcie z dnia ${fmtInt(EARLY)}, choć poza datą eksportu nic się nie zmieniło. Naprawa: retencja z horyzontem (D7) na dojrzałych kohortach albo krzywa Kaplana–Meiera.`,
    watch: `Przesuń „Dzień eksportu” z ${fmtInt(EXPORT_DAY)} na ${fmtInt(EARLY)} i patrz na „wrócił do dziś, PC po”. Potem na ${fmtInt(2 * EXPORT_DAY)}: kohorty „po” też mają już ponad ${fmtInt(EXPORT_DAY)} dni, a wskaźnik rośnie powyżej „przed”.`,
    demo: exportDemo, fix: { lessonId: '12.10', text: 'retencja z horyzontem i dojrzałość kohorty' } },
  { id: 'inny-poziom', title: 'Inna platforma',
    claim: '„VR to inna platforma — porównanie z nią nie ma sensu.”',
    body: `Kusi, bo poziomy są różne (w modelu D7 przed: VR ${fmtInt(D7_BASE.vr)}%, PC ${fmtInt(D7_BASE.pc)}%). Ale różnica w różnicach nie wymaga równych poziomów, tylko równoległych zmian: bez samouczka obie platformy powinny zmienić się o tyle samo. Gdy ferie działają tylko na PC, tygodnie przed nadal są równoległe (ferie zaczynają się po), a wynik zawyża się o efekt ferii (${pp(HOLIDAY)}). Zwykle wychwytuje to grupa placebo: weterani PC kontra VR, którzy samouczka nie widzą, też pokazują skok.`,
    watch: 'Włącz „Ferie tylko na PC”. Porównaj różnicę w różnicach z prawdą i spójrz na weteranów.',
    demo: worldDemo('holidayPcOnly', 'Ferie tylko na PC'), fix: { lessonId: '11.8', text: 'różnica w różnicach i założenie równoległych trendów' } },
  { id: 'wiecej-graczy', title: 'Więcej graczy z kampanii',
    claim: '„Po wdrożeniu przyszło więcej graczy — tym lepiej, większa próba.”',
    body: `Kusi, bo więcej danych to węższy przedział. Ale jeśli dodatkowi gracze przyszli z kampanii reklamowej na PC, mają inną retencję (w modelu D7 niższe o ${pp(AD_GAP)}) — zmiana składu zaniża efekt. Udział z reklam ${fmtInt(AD_SHARE)}% → ${fmtInt(AD_SHARE_AFTER)}% obniża D7 PC po o ${fmtNum(shift, 2)} × ${fmtInt(AD_GAP)} = ${pp(adDrop)}, więc różnica w różnicach spada z ok. ${fmtInt(TUTORIAL)} do ok. ${fmtNum(TUTORIAL - adDrop)}. Sprawdzian składu (udział z reklam przed i po) to wychwytuje; naprawa — porównanie w warstwach źródła gracza ([[wyrównanie składu]]).`,
    watch: 'Włącz „Reklamy na PC po wdrożeniu”. Patrz na różnicę w różnicach i na udział z reklam.',
    demo: worldDemo('ads', 'Reklamy na PC po wdrożeniu'), fix: { lessonId: '11.11', text: 'wyrównanie składu' } },
];
