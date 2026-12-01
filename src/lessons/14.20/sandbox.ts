/**
 * Piaskownica 14.20: sześć segmentów (sprzęt × staż) i przekroje pulpitu z suwaków. Domyślne ustawienia to świat z kroków,
 * ale wyniki są wylosowane (prawda + błąd × z), więc liczby różnią się od stałej tabeli z kroków.
 * Dwa widoki: las segmentów i chmura przekrojów. Akcje: nowy test i powtórzenie całego testu 1 000 razy.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import type { AdjustMethod } from '../../stats/htest-multiple';
import {
  DEFAULT_SETTINGS, EMPTY_ACC, IDX, MULT_HW, MULT_NEW, N_GROUP, REPS, S_REPEAT, S_SAND, S_SAND_NEW, SECTIONS, TRUE_EXCESS,
  analyzeSegments, contrast, drawSections, drawSegments, isWinner, passes, repeatChunk,
  type Contrast, type RepeatAcc, type Section, type SegAnalysis, type SegDraw, type Settings,
} from './model';
import { SLOT_DIFF, cloudScene, f2, f3, forestScene, range2, rowLabel, segTable, type ForestRow } from './scene';

export const PLAYER_VALUES = [1000, 2000, 5000, 10_000, 20_000, 50_000];
export const SECTION_VALUES = [10, 20, 50, 100, 200, 400, 1000];
export const METHOD_NAME: Record<AdjustMethod, string> = { none: 'brak poprawki', bonferroni: 'Bonferroni', holm: 'Holm', bh: 'Benjamini–Hochberg' };
export const METHODS: AdjustMethod[] = ['none', 'bonferroni', 'holm', 'bh'];
const CHUNK = 50;

export interface SandboxState {
  gen: number; settings: Settings; seg: SegDraw; an: SegAnalysis; secs: Section[]; pass: boolean[]; acc: RepeatAcc;
}

export function settingsOf(env: Env): Settings {
  const p = env.params;
  const method = METHODS.includes(p.metoda as AdjustMethod) ? (p.metoda as AdjustMethod) : DEFAULT_SETTINGS.method;
  return {
    mult: [Number(p.mnozSlaby), Number(p.mnozSredni), Number(p.mnozMocny)], newMult: Number(p.mnozNowi), players: Number(p.gracze),
    sections: Number(p.przekroje), trueExcess: Number(p.nadwyzka), method,
  };
}
/** Świat numer `gen`: 0 to pierwszy test, kolejne z akcji „nowy test”. */
export function worldOf(env: Env, gen: number, s: Settings, acc: RepeatAcc = EMPTY_ACC): SandboxState {
  const rng = env.rng(gen === 0 ? S_SAND : S_SAND_NEW + gen), segRng = rng.fork(), secRng = rng.fork();
  const seg = drawSegments(segRng, s), secs = drawSections(secRng, s.sections, s.trueExcess);
  return { gen, settings: s, seg, an: analyzeSegments(seg.effects, seg.ns, seg.truths), secs, pass: passes(secs, s.method), acc };
}

const diffOf = (a: SegAnalysis): Contrast => contrast(a.rows[IDX.mocnyDawni], a.rows[IDX.slabyDawni]);

function forestView(d: SandboxState, env: Env): SceneSpec {
  const a = d.an, o = a.overall, shrink = Boolean(env.params.sciaganie), truth = Boolean(env.params.prawda), c = diffOf(a);
  const rows: ForestRow[] = [{ key: 'wszyscy', slot: 0, label: `wszyscy · ${fmtInt(o.n)}`, effect: o.effect, lower: o.lower, upper: o.upper, color: 'blue', tag: 'ogolny', info: `wszyscy: ${f3(o.effect)} min (przedział ${range2(o.lower, o.upper)})` }];
  a.rows.forEach((r, i) => rows.push({
    key: r.id, slot: i + 1, label: rowLabel(r), effect: r.effect, lower: r.lower, upper: r.upper, color: shrink ? 'orange' : 'blue', tag: r.id,
    truth: truth ? r.truth : undefined,
    info: `${r.label}: ${f2(r.effect)} min (przedział ${range2(r.lower, r.upper)})${shrink ? `, ściągnięty ${f2(r.shrunk)}` : ''}`,
    ...(shrink ? { shrunk: r.shrunk, ghostOpacity: 1, whisker: 'muted' as const, whiskerOpacity: 0.5 } : {}),
  }));
  rows.push({ key: 'roznica', slot: SLOT_DIFF, label: 'mocny − słaby (dawni)', effect: c.diff, lower: c.lower, upper: c.upper, color: 'orange', tag: 'roznica', info: `mocny − słaby (dawni): ${f2(c.diff)} min (przedział ${range2(c.lower, c.upper)})` });
  return forestScene({
    rows, overall: { effect: o.effect, label: `efekt ogólny ${f3(o.effect)}` }, mean: shrink ? a.prior.mean : undefined,
    bracket: { from: 1 + IDX.slabyDawni, to: 1 + IDX.mocnyDawni }, overlays: [segTable(a, shrink ? 'sciaganie' : 'wynik')],
    caption: shrink ? 'Niebieskie wąsy: wynik surowy; pomarańczowa kropka: efekt ściągnięty. Dolny wiersz: różnica mocny − słaby.' : 'Niebieska kropka to efekt segmentu z wąsami przedziału 95%. Dolny wiersz: różnica mocny − słaby.',
  });
}

function cloudView(d: SandboxState, env: Env): SceneSpec {
  const corrected = d.settings.method !== 'none', truth = Boolean(env.params.prawda);
  return cloudScene({
    sections: d.secs, truth,
    color: (i) => (isWinner(d.secs[i]) ? (corrected && !d.pass[i] ? 'orangeSoft' : 'orange') : 'blue'),
    glow: (i) => corrected && d.pass[i],
    caption: corrected ? 'Pomarańczowa świecąca kropka przechodzi poprawkę; jasnopomarańczowe są „wygrane”, które odpadły.' : 'Pomarańczowe kropki leżą na prawo od przerywanej linii: to „wygrane” przekroje.',
  });
}

function view(d: SandboxState, env: Env): SceneSpec {
  return env.params.widok === 'przekroje' ? cloudView(d, env) : forestView(d, env);
}

const pctOrNone = (num: number, den: number): string => (den === 0 ? 'brak wygranych' : fmtPct(num / den));

function readouts(d: SandboxState): Readout[] {
  const a = d.an, o = a.overall, c = diffOf(a), s = d.settings, acc = d.acc;
  const winners = d.secs.filter(isWinner).length, passed = d.pass.filter(Boolean).length, corrected = s.method !== 'none';
  const out: Readout[] = [
    { label: 'efekt ogólny', text: `${f3(o.effect)} min (przedział ${range2(o.lower, o.upper)})`, value: o.effect, tag: 'ogolny', strong: true },
    { label: 'różnica mocny − słaby (dawni)', text: `${f2(c.diff)} min (przedział ${range2(c.lower, c.upper)})`, value: c.diff, tag: 'roznica' },
    { label: 'rozrzut prawdziwych efektów (odchylenie)', text: a.prior.sd > 0 ? `${f2(a.prior.sd)} min` : '0,00 min: segmenty nie różnią się bardziej, niż daje szum' },
    { label: `wygranych przekrojów w tym teście (z ${fmtInt(s.sections)})`, text: fmtInt(winners), value: winners },
    { label: `wygranych po poprawce (${METHOD_NAME[s.method]})`, text: corrected ? fmtInt(passed) : 'poprawka wyłączona: tyle samo co wyżej', value: corrected ? passed : winners },
  ];
  if (acc.done === 0) {
    out.push({ label: 'powtórzenia', text: `przycisk „powtórz ${fmtInt(REPS)} razy” policzy średnie z całych testów` });
    return out;
  }
  const hasTrue = s.trueExcess > 0, n = fmtCount(acc.done, 'powtórzenia', 'powtórzeń', 'powtórzeń');
  out.push(
    { label: `średnio wygranych bez poprawki (z ${n})`, text: fmtFixed(acc.winnersNone / acc.done, 1), value: acc.winnersNone / acc.done },
    { label: 'fałszywych wśród wygranych bez poprawki', text: pctOrNone(acc.falseNone, acc.winnersNone) },
    { label: `fałszywych wśród wygranych po poprawce (${METHOD_NAME[s.method]})`, text: pctOrNone(acc.falseCorr, acc.winnersCorr) },
    { label: `prawdziwy przekrój przechodzi poprawkę (${METHOD_NAME[s.method]})`, text: hasTrue ? fmtPct(acc.truePass / acc.done) : 'brak: prawdziwa nadwyżka równa się zeru' },
    { label: 'średni błąd kwadratowy efektów segmentów: surowych', text: f3(acc.mseRaw / acc.done), value: acc.mseRaw / acc.done },
    { label: 'średni błąd kwadratowy efektów segmentów: ściągniętych', text: f3(acc.mseShrunk / acc.done), value: acc.mseShrunk / acc.done },
  );
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'widok', label: 'Widok', help: 'Las segmentów albo chmura przekrojów pulpitu.', kind: 'choice', default: 'segmenty', options: [{ value: 'segmenty', label: 'segmenty (sprzęt × staż)' }, { value: 'przekroje', label: 'przekroje pulpitu' }] },
    { id: 'mnozSlaby', label: 'Mnożnik efektu: słaby sprzęt', help: 'Prawdziwy efekt trwały = bazowy efekt × mnożnik sprzętu × mnożnik dla nowych.', kind: 'slider', default: MULT_HW[0], min: 0, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'mnozSredni', label: 'Mnożnik efektu: średni sprzęt', kind: 'slider', default: MULT_HW[1], min: 0, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'mnozMocny', label: 'Mnożnik efektu: mocny sprzęt', kind: 'slider', default: MULT_HW[2], min: 0, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'mnozNowi', label: 'Mnożnik dla nowych', help: 'Ustaw 1: nowi i dawni mają ten sam prawdziwy efekt.', kind: 'slider', default: MULT_NEW, min: 0.5, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'gracze', label: 'Graczy w grupie', kind: 'slider', default: N_GROUP, min: PLAYER_VALUES[0], max: PLAYER_VALUES[PLAYER_VALUES.length - 1], values: PLAYER_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'przekroje', label: 'Przekrojów na pulpicie', kind: 'slider', default: SECTIONS, min: SECTION_VALUES[0], max: SECTION_VALUES[SECTION_VALUES.length - 1], values: SECTION_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'nadwyzka', label: 'Prawdziwa nadwyżka „Arena ulubiona × wieczór”', help: 'Prawdziwy efekt jednego przekroju względem efektu ogólnego; w pozostałych przekrojach nadwyżka równa się zeru.', kind: 'slider', default: TRUE_EXCESS, min: 0, max: 5, step: 0.1, format: (v) => `${fmtFixed(v, 1)} min` },
    { id: 'metoda', label: 'Poprawka na wiele porównań', kind: 'choice', default: DEFAULT_SETTINGS.method, options: METHODS.map((m) => ({ value: m, label: METHOD_NAME[m] })) },
    { id: 'sciaganie', label: 'Ściąganie efektów segmentów', kind: 'toggle', default: false },
    { id: 'prawda', label: 'Pokaż prawdę', help: 'Krótka kreska w każdym wierszu albo odcinek od wyniku do prawdy w chmurze.', kind: 'toggle', default: false },
  ],
  init: (env) => worldOf(env, 0, settingsOf(env)),
  view, readouts,
  actions: [
    { id: 'nowy', label: 'Nowy test', *run(d, env) { return worldOf(env, d.gen + 1, settingsOf(env)); } },
    {
      id: 'powtorz', label: `Powtórz ${fmtInt(REPS)} razy`,
      progress: (d) => Math.min(1, d.acc.done / REPS),
      *run(d, env) {
        const rng = env.rng(S_REPEAT * 100_000 + d.gen * 1000 + Math.floor(d.acc.done / REPS));
        let acc = { ...EMPTY_ACC };
        for (let k = 0; k < REPS / CHUNK; k++) {
          acc = repeatChunk(acc, CHUNK, rng, d.settings);
          yield { ...d, acc };
        }
        return { ...d, acc };
      },
    },
  ],
  intro: `Domyślnie to świat z kroków: mnożniki sprzętu ${MULT_HW.map((m) => fmtNum(m)).join(' / ')}, mnożnik dla nowych ${fmtNum(MULT_NEW)}, prawdziwa nadwyżka jednego przekroju ${fmtNum(TRUE_EXCESS)} min. Wylosowane liczby różnią się od stałej tabeli z kroków. Przełącz widok na „przekroje pulpitu” i wybierz poprawkę: pomarańczowe „wygrane” odpadają albo zostają. Ustaw „Prawdziwą nadwyżkę” na 0 i naciśnij „Powtórz ${fmtInt(REPS)} razy”: wszystkie wygrane są wtedy fałszywe. Ściąganie zmniejsza błąd efektów segmentów, gdy ich prawdziwe efekty leżą blisko siebie (ustaw mnożniki sprzętu i mnożnik dla nowych na 1); przy domyślnych, bardzo różnych efektach bywa nawet nieco gorsze. Zmniejsz „Graczy w grupie” do tysiąca: przedziały się poszerzają i różnica mocny − słaby często obejmuje zero. Pole „Ziarno” pod sceną i „Nowy test” losują wyniki od nowa.`,
};
