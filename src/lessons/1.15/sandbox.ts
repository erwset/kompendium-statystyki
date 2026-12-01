/**
 * Lekcja 1.15 — piaskownica: udział balkonu, wysokość balkonu, liczba próbek, bok i przesunięcie siatki wokseli,
 * szerokość wygładzania; cztery widoki tych samych próbek (punkty / woksele / gęstość / profil wysokości) i widok z góry.
 * Przy ustawieniach domyślnych próbki są te same co w krokach (ten sam strumień, ta sama liczba i udziały).
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  ARENA,
  BALCONY_FLOOR,
  BALCONY_SHARE,
  BW_DEFAULT,
  DIMS2,
  EYE,
  DIMS3,
  N,
  PEAK_SHARE,
  PROFILE_Y,
  STREAM_MAIN,
  balconyCount,
  density2,
  density3,
  drawCloud,
  peaks,
  profile,
  summarize,
  voxels,
  type CloudConfig,
  type CloudSummary,
} from './model';
import {
  CAM_MAIN,
  CAM_TOP,
  ELLIPSOID_SD,
  arenaLabels,
  axisSegment,
  buildScene,
  centroidItems,
  densityItems,
  ellipseSeries,
  label,
  m,
  mapItems,
  peakItems,
  peakPoints2,
  peakPoints3,
  pos3,
  probek,
  profileLabels,
  profileSeries,
  sampleItems,
  skupisk,
  voxelItems,
} from './scene';

type Mode = 'punkty' | 'woksele' | 'gestosc' | 'profil';

export interface SandboxState {
  cfg: CloudConfig;
  pts: Float64Array;
  vox: number;
  shift: number;
  bw: number;
  mode: Mode;
  top: boolean;
  sum: CloudSummary;
  occupied: number;
  singles: number;
  /** Indeksy węzłów-skupisk w gęstości 3D i na mapie z góry. */
  peaks3: number[];
  peaks2: number[];
  d3: Float64Array;
  d2: Float64Array;
}

const N_VALUES = [100, 200, 500, 1000, 2000, 5000];
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function init(env: { params: Record<string, unknown>; rng(stream?: number): import('../../stats/rng').Rng }): SandboxState {
  const p = env.params;
  const cfg: CloudConfig = { n: Math.round(num(p.n, N)), shareB: num(p.udzial, BALCONY_SHARE), balcony: num(p.balkon, BALCONY_FLOOR) };
  const pts = drawCloud(env.rng(STREAM_MAIN), cfg);
  const vox = num(p.bok, 1);
  const shift = num(p.przesuniecie, 0);
  const bw = num(p.bw, BW_DEFAULT);
  const v = voxels(pts, vox, shift);
  const d3 = density3(pts, bw);
  const d2 = density2(pts, bw);
  return {
    cfg,
    pts,
    vox,
    shift,
    bw,
    mode: (typeof p.widok === 'string' ? p.widok : 'punkty') as Mode,
    top: p.zgory === true,
    sum: summarize(pts),
    occupied: v.occupied,
    singles: v.singles,
    peaks3: peaks(d3, DIMS3),
    peaks2: peaks(d2, DIMS2),
    d3,
    d2,
  };
}

function view(s: SandboxState): SceneSpec {
  const camera = s.top ? CAM_TOP : CAM_MAIN;
  const base = { camera, balcony: s.cfg.balcony, labels: [] as LabelItem[] };
  const lab = s.top ? [] : arenaLabels(s.cfg.balcony);
  const status = (text: string): LabelItem => label('status', [ARENA.min[0], ARENA.max[1] + 0.5, ARENA.min[2]], text, { anchor: 'left', style: 'value' });
  switch (s.mode) {
    case 'punkty':
      return buildScene({
        ...base,
        samples: sampleItems(s.pts, s.cfg.balcony, s.cfg.n > 1500 ? 0.5 : 0.85),
        centroid: centroidItems(s.sum.center),
        axes: s.sum.axes.map((a, k) => axisSegment(`os-${k}`, s.sum.center, a.dir, a.sd)),
        profile: ellipseSeries(s.sum, 0.8),
        labels: lab,
        caption: `Próbki, środek ciężkości, osie główne i elipsoida sięgająca na ${fmtCount(ELLIPSOID_SD, 'odchylenie', 'odchylenia', 'odchyleń')} od środka.`,
      });
    case 'woksele': {
      const v = voxels(s.pts, s.vox, s.shift);
      return buildScene({
        ...base,
        voxels: voxelItems(v),
        labels: [...lab, status(`bok ${m(s.vox, 2)}: zajętych ${fmtInt(v.occupied)}, pojedynczych ${fmtPct(v.singles / v.occupied)}`)],
        caption: `Woksele o boku ${m(s.vox, 2)}, siatka przesunięta o ${fmtPct(s.shift)} boku.`,
      });
    }
    case 'gestosc':
      if (s.top) {
        return buildScene({
          ...base,
          map: mapItems(s.d2),
          peaks: peakItems(peakPoints2(s.peaks2)),
          labels: [status(`mapa z góry: ${skupisk(s.peaks2.length)}`)],
          caption: `Gęstość z góry (x, z), szerokość wygładzania ${m(s.bw)}.`,
        });
      }
      return buildScene({
        ...base,
        plateOpacity: 0.15,
        density: densityItems(s.d3),
        peaks: peakItems(peakPoints3(s.peaks3)),
        labels: [...lab.slice(0, 1), status(`gęstość 3D: ${skupisk(s.peaks3.length)}`)],
        caption: `Gęstość 3D, szerokość wygładzania ${m(s.bw)}. Pomarańczowe kulki to skupiska.`,
      });
    case 'profil': {
      const prof = profile(s.pts, s.bw);
      let top = 0;
      for (const v of prof) top = Math.max(top, v);
      const hum = peaks(prof, [PROFILE_Y.length]).length;
      return buildScene({
        ...base,
        camera: CAM_MAIN,
        samples: sampleItems(s.pts, s.cfg.balcony, 0.25),
        profile: [profileSeries('krzywa', prof, top)],
        profileOpacity: 1,
        labels: [...arenaLabels(s.cfg.balcony), ...profileLabels(1), status(`profil wysokości: ${fmtCount(hum, 'garb', 'garby', 'garbów')}`)],
        caption: `Profil wysokości na tylnej ścianie, szerokość wygładzania ${m(s.bw)}.`,
      });
    }
  }
}

function formulas(s: SandboxState): LiveFormula[] {
  const shown = Math.round(s.sum.sums[1] * 10) / 10;
  return [
    {
      result: { label: 'średnia wysokość', value: shown / s.cfg.n, text: fmtFixed(shown / s.cfg.n, 2), tag: 'srodek' },
      expr: [{ label: 'suma wysokości', value: shown, text: fmtFixed(shown, 1), tag: 'probki' }, '/', { label: 'liczba próbek', value: s.cfg.n, text: fmtInt(s.cfg.n) }],
    },
    {
      result: { label: 'odsetek pojedynczych wokseli', value: s.singles / s.occupied, text: fmtPct(s.singles / s.occupied) },
      expr: [{ label: 'woksele z jedną próbką', value: s.singles, text: fmtInt(s.singles) }, '/', { label: 'zajęte woksele', value: s.occupied, text: fmtInt(s.occupied) }],
    },
  ];
}

function readouts(s: SandboxState): Readout[] {
  const sd = s.sum.axisSd;
  return [
    { label: 'próbki na balkonie', text: fmtInt(balconyCount(s.cfg)), value: balconyCount(s.cfg) },
    { label: 'środek ciężkości', text: pos3(s.sum.center), strong: true },
    { label: 'odchylenia wzdłuż x, y, z', text: `${fmtFixed(sd[0], 2)}; ${fmtFixed(sd[1], 2)}; ${fmtFixed(sd[2], 2)} m` },
    { label: 'osie elipsoidy (odchylenia)', text: `${s.sum.axes.map((a) => fmtFixed(a.sd, 2)).join('; ')} m` },
    { label: 'zajęte woksele', text: fmtInt(s.occupied), value: s.occupied },
    { label: 'pojedyncze woksele', text: fmtPct(s.singles / s.occupied), value: s.singles / s.occupied },
    { label: 'skupiska w gęstości 3D', text: fmtInt(s.peaks3.length), value: s.peaks3.length, strong: true },
    { label: 'skupiska na mapie z góry', text: fmtInt(s.peaks2.length), value: s.peaks2.length },
  ];
}

export const sandbox: Demo<SandboxState> = {
  intro: `Zmieniaj świat (udział i wysokość balkonu, liczba próbek) i narzędzia opisu (bok woksela, szerokość wygładzania). Skupisko to miejsce, w którym gęstość jest większa niż u wszystkich sąsiadów i przekracza ${fmtPct(PEAK_SHARE)} najwyższej. Sprawdź: przy jakiej wysokości balkonu mapa 3D przestaje rozróżniać piętra? Ile próbek trzeba, żeby woksel ${m(0.25, 2)} przestał być mapą pojedynczych kropek? Przesunięcie siatki to tylko pokaz — więcej o nim w lekcji 5.18.`,
  params: [
    { id: 'udzial', label: 'Udział próbek z balkonu', kind: 'slider', default: BALCONY_SHARE, min: 0, max: 1, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'balkon', label: 'Wysokość balkonu (podłoga)', help: `Oczy graczy na balkonie są ${m(EYE)} wyżej.`, kind: 'slider', default: BALCONY_FLOOR, min: 1, max: 4, step: 0.25, format: (v) => m(v, 2) },
    { id: 'n', label: 'Liczba próbek', kind: 'slider', default: N, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'bok', label: 'Bok woksela', kind: 'slider', default: 1, min: 0.25, max: 3, step: 0.25, format: (v) => m(v, 2) },
    { id: 'przesuniecie', label: 'Przesunięcie siatki wokseli', help: 'Ułamek boku woksela (temat lekcji 5.18).', kind: 'slider', default: 0, min: 0, max: 1, step: 0.1, format: (v) => fmtPct(v) },
    { id: 'bw', label: 'Szerokość wygładzania', kind: 'slider', default: BW_DEFAULT, min: 0.1, max: 3, step: 0.1, format: (v) => m(v) },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'punkty',
      options: [
        { value: 'punkty', label: 'punkty i elipsoida' },
        { value: 'woksele', label: 'woksele' },
        { value: 'gestosc', label: 'gęstość' },
        { value: 'profil', label: 'profil wysokości' },
      ],
    },
    { id: 'zgory', label: 'Widok z góry', kind: 'toggle', default: false },
  ],
  init,
  view,
  formulas,
  readouts,
};

export { probek };
