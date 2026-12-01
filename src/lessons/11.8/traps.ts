import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { diffInDiff, parallelTrends } from '../../stats/causal';
import {
  BASE, CAMPAIGN, CANDIDATES, DAYS_AFTER, DAYS_BEFORE, EFFECT, HOLIDAY, PROP_CFG, PROP_SHARE, STREAM_DATA, STREAM_TRAP,
  analyze, candidateExpected, drawCandidates, drawWorld, logDid, rnd, shownOf, truthOf, type Analysis, type World,
} from './model';
import { F_TRAP, candidateScene, twoZones } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);
const CAMP_DAYS = CAMPAIGN.toDay - CAMPAIGN.fromDay + 1;
const CAMP_DID = rnd(EFFECT + (CAMPAIGN.size * CAMP_DAYS) / DAYS_AFTER, 2);

// ── 1. kampania tylko w Arenie ──
const campDemo: Demo<{ w: World; a: Analysis; expected: number }> = {
  params: [{ id: 'kampania', label: 'Kampania tylko w Arenie', kind: 'toggle', default: false }],
  init: (env) => {
    const cfg = { ...BASE, events: env.params.kampania === true ? [HOLIDAY, CAMPAIGN] : [HOLIDAY] };
    const w = drawWorld(env.rng(STREAM_DATA), cfg);
    return { w, a: analyze(w), expected: truthOf(cfg).did };
  },
  view: (s, env) => twoZones(F_TRAP, s.w, env.params.kampania === true ? `Pomarańczowy pas: kampania tylko w Arenie (dni ${CAMPAIGN.fromDay}–${CAMPAIGN.toDay} od wdrożenia).` : 'Arena i Hol, te same dane co w krokach lekcji.',
    env.params.kampania === true ? { from: s.w.t0 + CAMPAIGN.fromDay, to: s.w.t0 + CAMPAIGN.toDay, color: 'orange' } : undefined),
  readouts: (s) => [
    { label: 'różnica w różnicach (z danych)', text: `${f2(shownOf(s.a).did)} ms`, value: shownOf(s.a).did, strong: true },
    { label: 'oczekiwana różnica w różnicach', text: `${f2(s.expected)} ms`, value: s.expected },
    { label: 'prawdziwy efekt cieni (tylko w symulacji)', text: `${f2(EFFECT)} ms`, value: EFFECT },
  ],
};

// ── 2. zmiana proporcjonalna ──
const propDemo: Demo<{ w: World; msDid: number; logPct: number; expected: number }> = {
  params: [{ id: 'proporcja', label: `Zmiana proporcjonalna −${fmtNum(PROP_SHARE * 100)}%`, kind: 'toggle', default: false }],
  init: (env) => {
    const prop = env.params.proporcja === true, cfg = { ...BASE, ...PROP_CFG };
    const w = drawWorld(env.rng(STREAM_DATA), cfg, prop);
    return { w, msDid: shownOf(analyze(w)).did, logPct: rnd(logDid(w), 1), expected: truthOf(cfg, prop).did };
  },
  view: (s) => twoZones(F_TRAP, s.w, 'Cieni tu nie ma (efekt 0), trendu i święta też nie. Jedyna zmiana „i tak” to przełącznik.'),
  readouts: (s) => [
    { label: 'różnica w różnicach w ms', text: `${f2(s.msDid)} ms`, value: s.msDid, strong: true },
    { label: 'oczekiwana w ms', text: `${f2(s.expected)} ms`, value: s.expected },
    { label: 'różnica w różnicach na logarytmach', text: `${fmtFixed(s.logPct, 1)}%`, value: s.logPct / 100 },
  ],
};

// ── 3. kandydat wybrany po wyniku ──
interface CandState { dids: number[]; alarms: boolean[] }
const IDS = CANDIDATES.map((c) => c.id);
const EXP = CANDIDATES.map((c) => candidateExpected(c.trend));
const candDemo: Demo<CandState> = {
  params: [{ id: 'sprawdzian', label: 'Pokaż sprawdzian okresu przed', kind: 'toggle', default: false }],
  init: (env) => {
    const d = drawCandidates(env.rng(STREAM_DATA), env.rng(STREAM_TRAP));
    return {
      dids: d.cands.map((c) => rnd(diffInDiff(d.arena, c, d.t0).effect.estimate, 2)),
      alarms: d.cands.map((c) => { const p = parallelTrends(d.arena, c, d.t0); return p.lower > 0 || p.upper < 0; }),
    };
  },
  view: (s, env) => candidateScene(F_TRAP, IDS, s.dids, env.params.sprawdzian === true ? s.alarms : null, EFFECT,
    env.params.sprawdzian === true ? 'Szare kropki: sprawdzian okresu przed alarmuje (luka nie stoi w miejscu).' : 'Ta sama Arena, pięć różnych grup porównawczych.'),
  readouts: (s, env) => {
    const ok = s.dids.filter((_, i) => !s.alarms[i]);
    const out = [
      { label: 'najmniejszy wynik', text: `${f2(Math.min(...s.dids))} ms`, value: Math.min(...s.dids) },
      { label: 'największy wynik', text: `${f2(Math.max(...s.dids))} ms`, value: Math.max(...s.dids) },
    ];
    if (env.params.sprawdzian === true) out.push({ label: 'kandydaci bez alarmu', text: `${fmtInt(ok.length)} z ${fmtInt(s.dids.length)}`, value: ok.length });
    return out;
  },
};

export const traps: Trap[] = [
  {
    id: 'kampania', title: 'Grupa porównawcza nie znosi wszystkiego',
    claim: '„Mam grupę porównawczą, więc wszystkie zdarzenia z okresu po się znoszą.”',
    body: `Kusi, bo święto się zniosło: dotknęło Arenę i Hol tak samo. Znosi się jednak tylko to, co dotknęło obie grupy po równo. Kampania reklamowa tylko w Arenie (+${fmtNum(CAMPAIGN.size)} ms w dniach ${CAMPAIGN.fromDay}–${CAMPAIGN.toDay}) wchodzi do wyniku w całości, rozłożona na ${fmtInt(DAYS_AFTER)} dni po: ${f2(EFFECT)} + ${fmtNum(CAMPAIGN.size)} × ${CAMP_DAYS} / ${DAYS_AFTER} = ${f2(CAMP_DID)} ms. Połowa efektu cieni znika, a metoda nie daje żadnego sygnału.`,
    watch: 'Włącz „Kampania tylko w Arenie” i patrz na odczyt różnicy w różnicach.',
    demo: campDemo,
    fix: { lessonId: '11.4', text: 'zdarzenie współbieżne i lista zagrożeń' },
  },
  {
    id: 'skala', title: 'Różne poziomy szkodzą, gdy zjawiska działają procentowo',
    claim: '„Poziomy są różne, ale to nie szkodzi — dlatego odejmuję luki.”',
    body: `Kusi, bo krok 3 tak mówił. To prawda tylko wtedy, gdy zjawiska „i tak” przesuwają obie strefy o tyle samo milisekund. Jeśli działają procentowo (np. sterowniki skracają klatkę o ${fmtNum(PROP_SHARE * 100)}% wszędzie), Arena traci ${fmtNum(PROP_SHARE * BASE.treatedLevel!, 3)} ms, a Hol ${fmtNum(PROP_SHARE * BASE.controlLevel!, 3)} ms. Luka maleje bez żadnych cieni: różnica w różnicach = −${fmtNum(PROP_SHARE * BASE.treatedLevel!, 3)} + ${fmtNum(PROP_SHARE * BASE.controlLevel!, 3)} = ${fmtNum(-PROP_SHARE * (BASE.treatedLevel! - BASE.controlLevel!), 3)} ms. Ta sama analiza na logarytmach (zmiany procentowe) daje prawie 0. Wybierz skalę, w której zjawiska „i tak” dodają się po równo.`,
    watch: 'Włącz „Zmiana proporcjonalna” i porównaj odczyt w ms z odczytem na logarytmach.',
    demo: propDemo,
    fix: { lessonId: '3.20', text: 'przekształcenie logarytmiczne' },
  },
  {
    id: 'wybor', title: 'Grupa porównawcza wybrana po wyniku',
    claim: '„Wybrałem grupę porównawczą, która najlepiej pasowała po wdrożeniu.”',
    body: `Kusi, bo „najbardziej podobna” brzmi rozsądnie. To jednak ogród ścieżek: pięć stref z własnymi trendami daje wyniki oczekiwane od ${f2(Math.min(...EXP))} do ${f2(Math.max(...EXP))} ms, choć cienie naprawdę dały ${f2(EFFECT)} ms. Wybór po fakcie pozwala dostać dowolną z tych liczb. Grupę wybiera się przed spojrzeniem na okres po: z przyczyn zmian (ten sam sprzęt, ruch, porządki) i z okresu przed. Sprawdzian z kroku 5 na ${fmtInt(DAYS_BEFORE)} dniach przed od razu odrzuca kandydatów, których luka wyraźnie się rozjeżdża.`,
    watch: 'Porównaj rozrzut kropek z prawdziwym efektem, potem włącz „Pokaż sprawdzian okresu przed”.',
    demo: candDemo,
    fix: { lessonId: '7.9', text: 'ogród rozwidlających się ścieżek' },
  },
];
