/**
 * Lekcja 3.13 — pułapki (sceny płaskie, obszar ok. 667 × 450 px).
 * 1. „Prosta na log–log, więc prawo potęgowe”: rozmiary zapisów stanu gry (logarytmiczno-normalne) kontra Pareto o tym samym nachyleniu.
 * 2. „Garstka robiąca połowę ruchu to inni użytkownicy”: ta sama grupa 1 000 użytkowników co w krokach, czołówka = najdłuższe staże.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LineSeries, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  FRACTION, POOL_N, REF_TOP_SHARE, SAVE_LIMIT, SAVE_MEDIAN, SAVE_SEGMENTS, SAVE_SIGMA, SAVE_SLOPE, STREAM_USERS, activities, lineSf, localSlope, saveModel, saveTopShare, sortedDesc, stayOf, topCount, topShare, topShareTheory, uniforms,
} from './model';
import { type Box, axes, label, labelsActor, plotter, title } from './scene';

const CAM_T: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.8, viewWidth: 22 };
const BOX: Box = { x0: -8.4, x1: 9.8, y0: -5, y1: 5.2 };
const sceneT = (actors: ActorSpec[], labels: LabelItem[], caption: string): SceneSpec => ({ camera: CAM_T, actors: [...actors, labelsActor(labels)], caption });
const slopeText = (v: number): string => fmtFixed(v, 2);

// ───────────────────────────── pułapka 1 ─────────────────────────────

type Kind = 'lognorm' | 'pareto';
interface SaveState {
  kind: Kind;
}
const X_DOM: [number, number] = [10, 10_000];
const Y_DOM: [number, number] = [1e-6, 1];

function saveView(s: SaveState): SceneSpec {
  const dist = saveModel(s.kind);
  const px = plotter(BOX, { domain: X_DOM, log: true }, { domain: Y_DOM, log: true });
  const curve = Array.from({ length: 61 }, (_, i) => {
    const x = X_DOM[0] * Math.pow(X_DOM[1] / X_DOM[0], i / 60);
    return px.at(x, Math.max(Y_DOM[0], dist.sf(x)), 0.1);
  });
  const slopes = SAVE_SEGMENTS.map(([p1, p2]) => localSlope(dist, p1, p2));
  const segs: LineSeries[] = SAVE_SEGMENTS.map(([p1, p2], i) => ({ key: `o${i}`, points: [px.at(dist.quantile(p1), 1 - p1, 0.2), px.at(dist.quantile(p2), 1 - p2, 0.2)], color: 'orange', width: 5, tags: ['lokalne'] }));
  const sfCurve = dist.sf(SAVE_LIMIT);
  const sfLine = lineSf(SAVE_LIMIT, SAVE_SLOPE);
  const actors: ActorSpec[] = [
    ...axes('zp', BOX, { domain: X_DOM, log: true, fmt: fmtInt, title: 'rozmiar zapisu x (KB)', n: 4 }, { domain: Y_DOM, log: true, fmt: (v) => fmtNum(v, 6), title: 'odsetek większych', n: 4 }),
    { kind: 'lines', id: 'zp-dane', series: [{ key: 'k', points: curve, color: 'blue', width: 3.5, tags: ['dane'] }] },
    { kind: 'lines', id: 'zp-prosta', series: [{ key: 'p', points: [px.at(SAVE_MEDIAN, 0.5, 0.15), px.at(X_DOM[1], lineSf(X_DOM[1], SAVE_SLOPE), 0.15)], color: 'ink', width: 2.5, tags: ['prosta'] }] },
    { kind: 'lines', id: 'zp-odcinki', series: segs },
    { kind: 'lines', id: 'zp-limit', series: [{ key: 'l', points: [px.at(SAVE_LIMIT, Y_DOM[0], 0.1), px.at(SAVE_LIMIT, 1, 0.1)], color: 'accent', width: 2, dashed: true }] },
    {
      kind: 'blocks',
      id: 'zp-znaczniki',
      shape: 'sphere',
      items: [
        { key: 'kd', pos: px.at(SAVE_LIMIT, sfCurve, 0.3), size: 0.32, color: 'blue', tags: ['dane'], info: `krzywa danych: ${fmtFixed(sfCurve, 5)}` },
        { key: 'kp', pos: px.at(SAVE_LIMIT, sfLine, 0.3), size: 0.32, color: 'ink', tags: ['prosta'], info: `przedłużona prosta: ${fmtFixed(sfLine, 5)}` },
      ],
    },
  ];
  const labels: LabelItem[] = [
    title('zp-t', -10.8, 6.8, `Rozmiary zapisów stanu gry: ${s.kind === 'pareto' ? 'Pareto' : 'logarytmiczno-normalne'} (obie osie logarytmiczne)`),
    label('zp-limit', [px.x(SAVE_LIMIT), BOX.y1 + 0.5, 0], `${fmtInt(SAVE_LIMIT)} KB`, { style: 'muted', color: 'accent' }),
    label('zp-kd', [px.x(SAVE_LIMIT) + 0.25, px.y(Math.max(Y_DOM[0], sfCurve)) - 0.45, 0], fmtFixed(sfCurve, 5), { style: 'value', anchor: 'left', color: 'blue' }),
    label('zp-kp', [px.x(SAVE_LIMIT) + 0.25, px.y(sfLine) + 0.45, 0], fmtFixed(sfLine, 5), { style: 'value', anchor: 'left', color: 'ink' }),
    label('zp-leg0', [BOX.x1, BOX.y1 - 0.3, 0], `niebieska: ${s.kind === 'pareto' ? 'dane Pareto' : 'dane log-normalne'}`, { style: 'muted', anchor: 'right', color: 'blue' }),
    label('zp-leg1', [BOX.x1, BOX.y1 - 0.9, 0], 'prosta: przez medianę, nachylenie z p50–p99', { style: 'muted', anchor: 'right', color: 'ink' }),
    label('zp-leg2', [BOX.x1, BOX.y1 - 1.5, 0], 'pomarańczowe odcinki: nachylenie lokalne', { style: 'muted', anchor: 'right', color: 'orange' }),
  ];
  SAVE_SEGMENTS.forEach(([p1, p2], i) => {
    const mx = (px.x(dist.quantile(p1)) + px.x(dist.quantile(p2))) / 2;
    const my = (px.y(1 - p1) + px.y(1 - p2)) / 2;
    labels.push(label(`zp-s${i}`, [mx + 0.3, my - 0.55, 0], slopeText(slopes[i]), { style: 'value', anchor: 'center', color: 'orange', tags: ['lokalne'] }));
  });
  return sceneT(actors, labels, 'Pomarańczowe odcinki: nachylenie krzywej w trzech miejscach. Prosta ma jedno, stałe nachylenie.');
}

const saveDemo: Demo<SaveState> = {
  params: [{ id: 'dane', label: 'Dane', kind: 'choice', default: 'lognorm', options: [{ value: 'lognorm', label: 'log-normalne' }, { value: 'pareto', label: 'Pareto' }] }],
  init: (env) => ({ kind: env.params.dane === 'pareto' ? 'pareto' : 'lognorm' }),
  view: saveView,
  readouts(s): Readout[] {
    const dist = saveModel(s.kind);
    const sfCurve = dist.sf(SAVE_LIMIT);
    const sfLine = lineSf(SAVE_LIMIT, SAVE_SLOPE);
    const segs = SAVE_SEGMENTS.map(([p1, p2]) => localSlope(dist, p1, p2));
    const names = ['p50–p90', 'p90–p99', 'p99–p99,9'];
    return [
      ...segs.map((v, i): Readout => ({ label: `nachylenie lokalne ${names[i]}`, text: slopeText(v), value: v })),
      { label: `szansa zapisu większego niż ${fmtInt(SAVE_LIMIT)} KB: dane`, text: fmtFixed(sfCurve, 7), value: sfCurve, tag: 'dane', strong: true },
      { label: `szansa zapisu większego niż ${fmtInt(SAVE_LIMIT)} KB: przedłużona prosta`, text: fmtFixed(sfLine, 6), value: sfLine, tag: 'prosta', strong: true },
      { label: 'prosta przewiduje tyle razy więcej', text: krotnie(sfLine / sfCurve, 0), strong: true },
      { label: 'udział 1% największych zapisów w sumie', text: fmtPct(saveTopShare(s.kind)), value: saveTopShare(s.kind) },
    ];
  },
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

interface TopState {
  cut: boolean;
  desc: Float64Array;
  pool: Float64Array;
}
const SX: [number, number] = [0, 80];
const SY: [number, number] = [20, 10_000];

function topView(s: TopState): SceneSpec {
  const px = plotter(BOX, { domain: SX }, { domain: SY, log: true });
  const topN = topCount(s.pool.length);
  const cut = s.desc[topN - 1];
  const items: BlockItem[] = Array.from(s.pool, (v, i) => {
    const top = v >= cut;
    return { key: `u${i}`, pos: px.at(stayOf(v), v, 0.2), size: top ? 0.2 : 0.12, color: top ? 'orange' : 'blue', opacity: top && s.cut ? 0 : 1, tags: top ? ['czolowka'] : ['uzytkownicy'], info: `staż ${fmtFixed(stayOf(v), 1)} tyg., aktywność ${fmtInt(v)}` };
  });
  const actors: ActorSpec[] = [
    ...axes('zt', BOX, { domain: SX, fmt: fmtInt, title: 'staż (tygodnie)', n: 4 }, { domain: SY, log: true, fmt: fmtInt, title: 'aktywność', n: 4 }),
    { kind: 'lines', id: 'zt-prog', series: [{ key: 'p', points: [px.at(stayOf(cut), SY[0], 0.1), px.at(stayOf(cut), SY[1], 0.1)], color: 'accent', width: 2, dashed: true }] },
    { kind: 'blocks', id: 'zt-punkty', shape: 'sphere', items },
  ];
  const labels: LabelItem[] = [
    title('zt-t', -10.8, 6.8, `Ta sama grupa ${fmtInt(s.pool.length)} użytkowników: staż i aktywność`),
    label('zt-prog', [px.x(stayOf(cut)) - 0.2, BOX.y1 - 0.4, 0], `staż od ${fmtFixed(stayOf(cut), 1)} tyg.`, { style: 'value', anchor: 'right', color: 'accent' }),
    label('zt-leg0', [BOX.x0 + 0.3, BOX.y1 - 1.1, 0], 'pomarańczowe: najaktywniejszy 1%', { style: 'muted', anchor: 'left', color: 'orange' }),
    label('zt-leg1', [BOX.x0 + 0.3, BOX.y1 - 1.7, 0], s.cut ? 'czołówka wycięta z wykresu' : 'niebieskie: pozostali', { style: 'muted', anchor: 'left', color: s.cut ? 'ink' : 'blue' }),
  ];
  return sceneT(actors, labels, 'Wszyscy użytkownicy leżą na jednej krzywej: im dłuższy staż, tym większa aktywność. Czołówka to po prostu koniec tej krzywej.');
}

const topDemo: Demo<TopState> = {
  params: [{ id: 'wytnij', label: 'Wytnij najaktywniejszy 1%', kind: 'toggle', default: false }],
  init(env) {
    const pool = activities(uniforms(env.rng(STREAM_USERS), POOL_N));
    return { cut: env.params.wytnij === true, desc: sortedDesc(pool), pool };
  },
  view: topView,
  readouts(s): Readout[] {
    const n = s.desc.length;
    const k = topCount(n);
    const total = s.desc.reduce((a, v) => a + v, 0);
    const share = topShare(s.desc);
    const rest = s.desc.subarray(k);
    const share2 = topShare(rest);
    return [
      { label: 'najkrótszy staż w najaktywniejszym 1%', text: `${fmtFixed(stayOf(s.desc[k - 1]), 1)} tyg.`, value: stayOf(s.desc[k - 1]), tag: 'czolowka' },
      { label: 'najdłuższy staż poza nim', text: `${fmtFixed(stayOf(s.desc[k]), 1)} tyg.`, value: stayOf(s.desc[k]) },
      { label: `ruch usuwany przez wycięcie 1% (${fmtInt(k)} z ${fmtInt(n)})`, text: fmtPct(share, 1), value: share, tag: 'czolowka', strong: true },
      { label: 'ruch, który zostaje po wycięciu', text: fmtPct(1 - share, 1), value: 1 - share, strong: true },
      { label: 'po wycięciu najaktywniejszy 1% pozostałych robi', text: fmtPct(share2, 1), value: share2 },
      { label: 'ruch całej grupy (interakcji w tygodniu)', text: fmtInt(total), value: total },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'log-log-prosta',
    title: 'Prosta na wykresie log–log',
    claim: `„Rozmiary zapisów stanu gry na wykresie log–log leżą prawie na prostej o nachyleniu ${slopeText(SAVE_SLOPE)}. To rozkład Pareto, więc ogromne zapisy będą się zdarzać.”`,
    body:
      `Rozmiary zapisów mają tu rozkład logarytmiczno-normalny (mediana ${fmtInt(SAVE_MEDIAN)} KB, odchylenie w skali logarytmicznej ${fmtNum(SAVE_SIGMA, 1)}). Na kawałku od mediany do p99 taki rozkład też wygląda prawie prosto, ale jego nachylenie stale rośnie: ${SAVE_SEGMENTS.map(([a, b]) => slopeText(localSlope(saveModel('lognorm'), a, b))).join(', ')}. Prawo potęgowe ma jedno nachylenie wszędzie.\n\n` +
      `Przedłużona prosta przewiduje zapisy większe niż ${fmtInt(SAVE_LIMIT)} KB ${krotnie(lineSf(SAVE_LIMIT, SAVE_SLOPE) / saveModel('lognorm').sf(SAVE_LIMIT), 0)} częściej, niż zdarzają się naprawdę (${fmtFixed(lineSf(SAVE_LIMIT, SAVE_SLOPE), 6)} wobec ${fmtFixed(saveModel('lognorm').sf(SAVE_LIMIT), 7)}). Udział 1% największych zapisów w sumie to ${fmtPct(saveTopShare('lognorm'))}, a przy prawdziwym Pareto o tym samym nachyleniu byłby ${fmtPct(saveTopShare('pareto'))}. Prosta na dwóch osiach logarytmicznych to za mało: sprawdź, czy nachylenie się nie zmienia.`,
    watch: 'Przy ustawieniu „log-normalne” patrz na pomarańczowe odcinki: każdy jest bardziej stromy. Potem przełącz na „Pareto”: wszystkie trzy mają to samo nachylenie, a prosta pokrywa się z krzywą.',
    demo: saveDemo,
    fix: { lessonId: '3.12', text: 'Rozkład logarytmiczno-normalny' },
  },
  {
    id: 'garstka-to-inni',
    title: 'Garstka robiąca połowę ruchu',
    claim: '„Najaktywniejszy 1% musi być botami albo testerami. Wytnijmy go z analizy.”',
    body:
      `W maszynie wszyscy użytkownicy mają te same reguły: ten sam wzrost aktywności i tę samą szansę odejścia. Najaktywniejszy 1% to po prostu ci, którzy zostali najdłużej, co widać na wykresie: wszystkie pomarańczowe punkty leżą na prawo od progu stażu, żaden niebieski nie. Wycięcie ich usuwa ruch prawdziwych ludzi: w próbie ${fmtInt(POOL_N)} użytkowników to zwykle ok. ${fmtPct(REF_TOP_SHARE[POOL_N])} ruchu, a w całej populacji, według wzoru, ${fmtPct(topShareTheory(FRACTION))}. Po wycięciu nowy najaktywniejszy 1% znowu robi dużo: czołówka jest cechą kształtu rozkładu, nie osobną grupą.\n\n` +
      'Boty i testerów rozpoznaje się po wzorcu zachowania (równe odstępy między zdarzeniami, stała aktywność), a nie po samej wielkości.',
    watch: 'Włącz „Wytnij najaktywniejszy 1%” i porównaj odczyty: ile ruchu znika i ile robi kolejny 1% z tych, którzy zostali.',
    demo: topDemo,
    fix: { lessonId: '12.11', text: 'Boty i testerzy' },
  },
];
