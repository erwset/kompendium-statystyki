// Lekcja 10.3 — piaskownica: dwie metody, szum z pamięcią, dowolny skok.
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Color, Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  ALPHA, JUMP, JUMP_AT, K_SIGMA, LEVEL, NOISE_SD, N_MIN, W, W_MAX, alphaForWindow, calmWithMemory, crossing, delayTo, drawRaw, lineSd, meanLag,
  shown, smoothLine, type Kind,
} from './model';
import { CAM, clipped, fmtAlpha, fmtCalm, fmtLag, legend, mainActors, stepPanel } from './scene';

interface Line { kind: Kind; param: number; ys: number[]; sdFormula: number; sdData: number; threshold: number; first: number | null; falseCount: number }
export interface SandboxState { raw: number[]; at: number; jump: number; phi: number; noise: number; lines: Line[] }
const NAME: Record<Kind, string> = { ma: 'średnia krocząca', ew: 'wykładnicze' };
const kindsOf = (v: unknown): Kind[] => (v === 'ma' ? ['ma'] : v === 'ew' ? ['ew'] : ['ma', 'ew']);

export function sandboxState(env: Env): SandboxState {
  const p = env.params, w = Math.round(Number(p.okno ?? W)), noise = Number(p.szum ?? NOISE_SD), phi = Number(p.pamiec ?? 0);
  const jump = Math.round(Number(p.skok ?? JUMP) * 10) / 10, at = Math.round(Number(p.minuta ?? JUMP_AT));
  const a = p.wspolny === false ? Number(p.alfa ?? 0.12) : alphaForWindow(w);
  const raw = drawRaw(env, { sd: noise, phi, jump, at });
  const lines = kindsOf(p.metoda).map((kind): Line => {
    const param = kind === 'ma' ? w : a, ys = smoothLine(raw, kind, param);
    const sdFormula = noise * calmWithMemory(kind, param, phi), up = jump >= 0;
    const threshold = LEVEL + (up ? 1 : -1) * K_SIGMA * sdFormula;
    const c = crossing(ys, threshold, jump === 0 ? N_MIN : at, up);
    return { kind, param, ys, sdFormula, sdData: lineSd(ys, 0, at - 1), threshold, first: jump === 0 ? null : c.delay, falseCount: c.falseBefore };
  });
  return { raw, at, jump, phi, noise, lines };
}

function sandboxView(s: SandboxState): SceneSpec {
  const single = s.lines.length === 1;
  const color = (k: Kind): Color => (single ? 'accent' : k === 'ma' ? 'blue' : 'orange');
  const actors = mainActors({
    raw: shown(s.raw), jumpAt: s.at, levels: [LEVEL, LEVEL + s.jump], threshold: single ? s.lines[0].threshold : null, crossMinute: single && s.lines[0].first !== null ? s.at + s.lines[0].first : null,
    lines: s.lines.map((l) => ({ key: l.kind, ys: l.ys, color: color(l.kind) })),
  });
  actors.push(...stepPanel(s.lines.map((l) => ({ kind: l.kind, param: l.param, marks: [delayTo(l.kind, l.param, 0.5), delayTo(l.kind, l.param, 0.9)] }))));
  actors.push(legend([{ text: 'surowe minuty', color: 'ink' }, ...s.lines.map((l) => ({ text: single ? `linia: ${NAME[l.kind]}` : NAME[l.kind], color: color(l.kind) }))]));
  const clip = clipped(shown(s.raw)) ? ' Część surowych minut wychodzi poza oś i jest narysowana na jej brzegu.' : '';
  return { camera: CAM, actors, caption: `Panel: odpowiedź na skok (niebieska — średnia krocząca, pomarańczowa — wykładnicze).${clip}` };
}

function sandboxReadouts(s: SandboxState): Readout[] {
  const out: Readout[] = [];
  for (const l of s.lines) {
    const n = NAME[l.kind], par = l.kind === 'ma' ? `okno ${fmtInt(l.param)}` : `α ${fmtAlpha(l.param)}`;
    out.push(
      { label: `${n} (${par}): odchylenie linii ze wzoru`, text: `${fmtCalm(l.sdFormula)} ms`, value: l.sdFormula, tag: l.kind, strong: true },
      { label: `${n}: odchylenie linii z danych przed skokiem (w tym przebiegu)`, text: `${fmtCalm(l.sdData)} ms`, value: l.sdData, tag: l.kind },
      { label: `${n}: średnie opóźnienie wygładzenia`, text: `${fmtLag(meanLag(l.kind, l.param))} min`, value: meanLag(l.kind, l.param) },
      { label: `${n}: 50% / 90% skoku`, text: `po ${fmtInt(delayTo(l.kind, l.param, 0.5))} / ${fmtInt(delayTo(l.kind, l.param, 0.9))} min` },
      { label: `${n}: próg (poziom ${s.jump >= 0 ? '+' : '−'} ${fmtInt(K_SIGMA)} × odchylenie linii)`, text: `${fmtFixed(l.threshold, 2)} ms`, value: l.threshold },
      { label: `${n}: przekroczenie progu po skoku`, text: s.jump === 0 ? 'brak skoku' : l.first === null ? 'nie przekracza do końca wykresu' : `po ${fmtInt(l.first)} min (minuta ${fmtInt(s.at + l.first)})` },
      { label: `${n}: fałszywe przekroczenia ${s.jump === 0 ? 'na całym wykresie' : 'przed skokiem'}`, text: fmtCount(l.falseCount, 'raz', 'razy', 'razy'), value: l.falseCount },
    );
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'metoda', label: 'metoda', kind: 'choice', default: 'obie', options: [{ value: 'ma', label: 'średnia krocząca' }, { value: 'ew', label: 'wykładnicze' }, { value: 'obie', label: 'obie' }] },
    { id: 'okno', label: 'okno (minuty)', kind: 'slider', default: W, min: 1, max: W_MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'wspolny', label: 'wspólny spokój (α = 2 / (okno + 1))', kind: 'toggle', default: true },
    { id: 'alfa', label: 'α (gdy wspólny spokój wyłączony)', kind: 'slider', default: 0.12, min: 0.02, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'szum', label: 'odchylenie szumu (ms)', kind: 'slider', default: NOISE_SD, min: 0.2, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'pamiec', label: 'pamięć szumu', kind: 'slider', default: 0, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'skok', label: 'wielkość skoku (ms)', kind: 'slider', default: JUMP, min: -3, max: 3, step: 0.1, format: (v) => (v === 0 ? '0' : fmtSigned(v, 1)) },
    { id: 'minuta', label: 'minuta skoku', kind: 'slider', default: JUMP_AT, min: 30, max: 210, step: 1, format: (v) => fmtInt(v) },
  ],
  init: sandboxState,
  view: sandboxView,
  readouts: sandboxReadouts,
  intro: `Domyślnie: te same minuty co w krokach, średnia krocząca z ${fmtInt(W)} minut i wykładnicze o tym samym spokoju (α = ${fmtAlpha(ALPHA)}). Zmieniaj okno i patrz, jak spokój (odchylenie linii) i opóźnienie zmieniają się razem. Suwak „pamięć szumu” pokazuje, kiedy wzór 1 / √okno przestaje działać; „wielkość skoku” ${fmtNum(0)} pokazuje same fałszywe przekroczenia.`,
};
