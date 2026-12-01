/**
 * Lekcja 3.12 — pułapki: (1) „EXP(AVG(LN(x))) to średnia”, (2) „odchylenie 0,8 to mały rozrzut”.
 * Pokazy: sesje z maszyny kroków (ten sam strumień), przeliczone na σ z suwaka; mediana zawsze 12 min.
 */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { E_S, HI68, LO68, MEAN_SHOWN, MED, SIGMA, SIG_BIG, SIG_SLIDER, STREAM_MACHINE, TOTAL_GAP, TOTAL_MEAN, TOTAL_MED, TOTAL_N, countBetween, dataStats, drawLogMult, eShown, onGrid, sessions } from './model';
import { BOX_SMALL, SMALL_CAM, SMALL_TOP, chartActors, frame, label, min1, pct1, sessionChart } from './scene';

interface SigState {
  sig: number;
  w: Float64Array;
}
const wCache = new Map<number, Float64Array>();
const sigParam = { id: 'sigma', label: 'σ (odchylenie w skali logarytmicznej)', kind: 'slider' as const, default: SIGMA, min: SIG_SLIDER.min, max: SIG_SLIDER.max, step: SIG_SLIDER.step, format: (v: number) => fmtNum(v, 2) };
function initSig(env: Parameters<Demo<SigState>['init']>[0]): SigState {
  let w = wCache.get(env.seed);
  if (!w) wCache.set(env.seed, (w = drawLogMult(env, STREAM_MACHINE)));
  if (wCache.size > 8) wCache.clear();
  return { sig: onGrid(env.params.sigma, SIG_SLIDER, SIGMA), w };
}
const valuesOf = (s: SigState): Float64Array => sessions(s.w, MED, s.sig);

// ───────────────────────────── pułapka 1: e^(średnia z ln) ─────────────────────────────

/** Paski łącznego czasu: skala do największej średniej (σ = 1,5) z zapasem. */
const T_MAX = 1.15 * TOTAL_N * MED * Math.exp((SIG_BIG * SIG_BIG) / 2);
const BAR = { x0: 1.2, len: 6.5, y1: 2.6, y2: 1.5 };
const geoDemo: Demo<SigState> = {
  params: [sigParam],
  init: initSig,
  view(s) {
    const v = valuesOf(s);
    const st = dataStats(v);
    const ch = chartActors(
      sessionChart({
        id: 'p1-',
        box: BOX_SMALL,
        v,
        med: MED,
        sig: s.sig,
        log: false,
        markers: [
          { key: 'geo', value: st.geo, text: 'e^(średnia z ln)', row: 0, tag: 'geo' },
          { key: 'srednia', value: st.mean, text: 'średnia', row: 1, tag: 'srednia' },
        ],
      }),
    );
    const totals = [
      { key: 'geo', t: TOTAL_N * st.geo, text: `${fmtInt(TOTAL_N)} × e^(średnia z ln): ${fmtInt(TOTAL_N * st.geo)} min`, y: BAR.y1, color: 'blue' as const },
      { key: 'sr', t: TOTAL_N * st.mean, text: `${fmtInt(TOTAL_N)} × średnia: ${fmtInt(TOTAL_N * st.mean)} min`, y: BAR.y2, color: 'orange' as const },
    ];
    const bars: BlockItem[] = totals.map((b) => {
      const w = Math.max(0.05, (Math.min(b.t, T_MAX) / T_MAX) * BAR.len);
      return { key: b.key, pos: [BAR.x0 + w / 2, b.y, 0.6], size: [w, 0.45, 0.1], color: b.color, tags: ['laczny'], info: b.text };
    });
    const labels: LabelItem[] = [...ch.labels, ...totals.map((b) => label(`p1-t-${b.key}`, [BAR.x0, b.y + 0.45, 0.6], b.text, { anchor: 'left', style: 'muted', tags: ['laczny'] }))];
    const actors: ActorSpec[] = [...ch.actors, { kind: 'blocks', id: 'p1-paski', shape: 'box', items: bars }];
    return frame(SMALL_CAM, actors, labels, `Mediana ${fmtInt(MED)} min, σ = ${fmtNum(s.sig, 2)}: dwie „średnie”`, `kreski: e^(średnia z ln) i średnia z danych · paski: łączny czas ${fmtInt(TOTAL_N)} sesji`, 'Kreska e^(średnia z ln) stoi przy medianie; zwykła średnia — na prawo od niej.', SMALL_TOP);
  },
  readouts(s): Readout[] {
    const st = dataStats(valuesOf(s));
    const gap = 1 - st.geo / st.mean;
    return [
      { label: 'e^(średnia z ln) (min)', text: fmtFixed(st.geo, 1), value: Math.round(10 * st.geo) / 10, tag: 'geo' },
      { label: 'średnia (min)', text: fmtFixed(st.mean, 1), value: Math.round(10 * st.mean) / 10, tag: 'srednia', strong: true },
      { label: `łączny czas ${fmtInt(TOTAL_N)} sesji zaniżony o`, text: pct1(gap), value: Math.round(1000 * gap) / 1000, tag: 'laczny' },
    ];
  },
};

// ───────────────────────────── pułapka 2: σ = 0,8 to „mało” ─────────────────────────────

const spreadDemo: Demo<SigState> = {
  params: [sigParam],
  init: initSig,
  view(s) {
    const e = eShown(s.sig);
    const ch = chartActors(
      sessionChart({
        id: 'p2-',
        box: BOX_SMALL,
        v: valuesOf(s),
        med: MED,
        sig: s.sig,
        log: false,
        markers: [{ key: 'mediana', value: MED, text: `mediana ${fmtInt(MED)} min`, row: 0, tag: 'mediana' }],
        spans: [
          { key: 'dz', lo: MED / e, hi: MED, y: 0.9, text: `÷ ${fmtFixed(e, 3)}`, tag: 'pas' },
          { key: 'mn', lo: MED, hi: MED * e, y: 0.76, text: `× ${fmtFixed(e, 3)}`, tag: 'pas' },
        ],
      }),
    );
    return frame(SMALL_CAM, ch.actors, ch.labels, `σ = ${fmtNum(s.sig, 2)}: e^σ = ${fmtFixed(e, 3)}`, 'odcinki: od mediany ÷ e^σ i × e^σ — między końcami leży ok. 68% sesji', 'Granice pasu: mediana podzielona i pomnożona przez e^σ.', SMALL_TOP);
  },
  readouts(s): Readout[] {
    const e = eShown(s.sig);
    const v = valuesOf(s);
    const share = countBetween(v, MED / e, MED * e) / v.length;
    return [
      { label: 'dolna granica: mediana / e^σ (min)', text: fmtFixed(MED / e, 1), value: Math.round((10 * MED) / e) / 10, tag: 'pas' },
      { label: 'górna granica: mediana × e^σ (min)', text: fmtFixed(MED * e, 1), value: Math.round(10 * MED * e) / 10, tag: 'pas', strong: true },
      { label: 'sesje między granicami w tym losowaniu', text: pct1(share), value: Math.round(1000 * share) / 1000 },
    ];
  },
};

const E_BIG = eShown(SIG_BIG);

export const traps: Trap[] = [
  {
    id: 'exp-avg-ln',
    title: 'EXP(AVG(LN(x))) to średnia',
    claim: `„Po logarytmie dane są dzwonem, więc liczę średnią logarytmów i wracam przez e. Wychodzi średnia długość sesji: ${fmtInt(MED)} min.”`,
    body: `e^(średnia z ln) to [[średnia geometryczna]], a dla rozkładu logarytmiczno-normalnego — mediana, nie średnia. Średnia długość sesji to ${fmtFixed(MEAN_SHOWN, 1)} min, bo ogon w prawo ciągnie ją w górę.\n\nRóżnica ma znaczenie przy sumach. Łączny czas ${fmtInt(TOTAL_N)} sesji = liczba sesji × średnia = ${fmtInt(TOTAL_N)} × ${fmtFixed(MEAN_SHOWN, 1)} = ${fmtInt(TOTAL_MEAN)} min. Z „średniej” logarytmów wychodzi ${fmtInt(TOTAL_N)} × ${fmtInt(MED)} = ${fmtInt(TOTAL_MED)} min, o ${fmtInt(Math.round(100 * TOTAL_GAP))}% za mało.\n\nŚrednia z logarytmów jest dobra do porównań „ile razy” i jako mediana. Do łącznego czasu i kosztów potrzebna jest zwykła średnia: AVG(dlugosc_min) albo mediana × e^(σ² / 2).`,
    watch: 'Przesuń suwak σ w prawo: kreska e^(średnia z ln) stoi w miejscu przy medianie, a średnia odjeżdża w prawo i pasek łącznego czasu rośnie. Przy małym σ obie kreski prawie się pokrywają.',
    demo: geoDemo,
    fix: { lessonId: '3.20', text: 'Co znaczy średnia po przekształceniu' },
  },
  {
    id: 'sigma-mala',
    title: `Odchylenie ${fmtNum(SIGMA, 1)} to mały rozrzut`,
    claim: `„σ = ${fmtNum(SIGMA, 1)} przy medianie ${fmtInt(MED)} min — sesje różnią się o niecałą minutę.”`,
    body: `σ żyje na skali logarytmów, nie minut. Znaczy „razy e^σ”: e^${fmtNum(SIGMA, 1)} = ${fmtFixed(E_S, 3)}. Między ${fmtInt(MED)} / ${fmtFixed(E_S, 3)} = ${fmtFixed(LO68, 1)} a ${fmtInt(MED)} × ${fmtFixed(E_S, 3)} = ${fmtFixed(HI68, 1)} min leży ok. 68% sesji. Co szósta sesja jest dłuższa niż ${min1(HI68)}, co szósta krótsza niż ${min1(LO68)}.\n\nTo rozrzut ${krotnie(E_S)} w każdą stronę, a nie o minutę. Przy σ = ${fmtNum(SIG_BIG, 1)} granice to ${fmtInt(MED)} / ${fmtFixed(E_BIG, 3)} = ${fmtFixed(MED / E_BIG, 1)} i ${fmtInt(MED)} × ${fmtFixed(E_BIG, 3)} = ${fmtFixed(MED * E_BIG, 1)} min.\n\nCzytając σ rozkładu logarytmiczno-normalnego, zamieniaj je zawsze na mnożnik e^σ.`,
    watch: `Przesuń suwak σ: odcinek „÷ e^σ” rośnie wolniej niż „× e^σ”, bo w lewo sesje zbliżają się do zera, a w prawo mogą rosnąć bez końca. Przy σ = ${fmtNum(SIG_BIG, 1)} prawy koniec dochodzi do ${min1(MED * E_BIG)}.`,
    demo: spreadDemo,
    fix: { lessonId: '0.5', text: 'Skala logarytmiczna' },
  },
];
