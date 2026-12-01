/**
 * Lekcja 12.9 — piaskownica: losujemy kierunki graczy z rozkładu von Misesa (tarcza) i von Misesa–Fishera (sfera)
 * i porównujemy zwykłe działania na kątach z działaniami na strzałkach. Od ziarna zależy tylko losowanie;
 * przycisk „Nowe losowanie” bierze następne losowanie z tego samego ziarna.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Readout, SceneSpec } from '../../engine/types';
import { KAPPA_DEFAULT, KAPPA_MAX, circStats, fitKappa, plainStats, sandData, sandParams, sphStats, wrap360, type SandData } from './model';
import { angFixed, discScene, sphereScene } from './scene';

const GRACZY = (n: number): string => fmtCount(n, 'gracz', 'graczy', 'graczy');

export const sandbox: Demo<SandData> = {
  params: [
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: 8, values: [5, 8, 10, 20, 50, 100, 200, 500], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'mu', label: 'Średni kierunek (stopnie)', kind: 'slider', default: 0, min: 0, max: 359, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'kappa', label: 'Skupienie κ (kappa)', help: '0 — wszystkie kierunki równie częste; im więcej, tym ciaśniej.', kind: 'slider', default: KAPPA_DEFAULT, min: 0, max: KAPPA_MAX, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'pitch', label: 'Pochylenie średnie (stopnie, widok sfery)', kind: 'slider', default: 80, min: -30, max: 90, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'opposite', label: 'Dwa przeciwne zwroty', help: 'Połowa graczy patrzy w średnim kierunku, połowa w przeciwnym.', kind: 'toggle', default: false },
    { id: 'flip', label: 'Zero tarczy obrócone o 180°', help: 'Gracze stoją w miejscu, zmienia się tylko numeracja kątów.', kind: 'toggle', default: false },
    { id: 'sphere', label: 'Widok: sfera (3D) zamiast tarczy', kind: 'toggle', default: false },
  ],
  init: (env) => sandData(env, 0),
  view: (d, env): SceneSpec => {
    const p = sandParams(env.params);
    if (p.sphere) {
      const st = sphStats(d.dirs);
      return sphereScene(d.dirs, { arrows: false, mean: st.mean, rbar: st.rbar, caption: `Sfera kierunków wokół głowy obserwatora: ${GRACZY(p.n)} to kropki, fioletowa strzałka to suma wektorów (jej długość to R̄ w 3D).` });
    }
    const shift = p.flip ? 180 : 0;
    return discScene(d.angles, {
      dots: true, ticks: 'all', shift, seam: p.flip, mean: true, naive: plainStats(d.angles, shift).mean,
      caption: `Niebieskie kropki: ${GRACZY(p.n)}. Fioletowa strzałka: średni kierunek, jej długość to R̄. Pomarańczowa: zwykła średnia kątów.${p.flip ? ' Gruba kreska na obrzeżu: tu zaczyna się skala (0°).' : ''}`,
    });
  },
  readouts: (d, env): Readout[] => {
    const p = sandParams(env.params);
    const c = circStats(d.angles);
    const plain = plainStats(d.angles, p.flip ? 180 : 0);
    const sph = sphStats(d.dirs);
    const kappa = fitKappa(d.angles);
    const weak = c.rbar < 0.1 ? ' (R̄ bardzo małe, kierunek niepewny)' : '';
    const dir3d = sph.mean === null ? 'brak (wektory się znoszą)' : Number.isNaN(sph.yaw) ? 'pionowo w górę' : `odchylenie ${angFixed(sph.yaw)}, pochylenie ${fmtFixed(sph.pitch, 1)}°`;
    return [
      { label: 'zwykła średnia kątów', text: angFixed(plain.mean), value: plain.mean, tag: 'zla' },
      { label: 'zwykłe odchylenie standardowe', text: `${fmtFixed(plain.sd, 1)}°`, value: plain.sd, tag: 'zla' },
      { label: 'średni kierunek', text: c.rbar > 0 ? `${angFixed(c.meanDeg)}${weak}` : 'brak (strzałki się znoszą)', ...(c.rbar > 0 ? { value: wrap360(c.meanDeg) } : {}), tag: 'srednia', strong: true },
      { label: 'R̄', text: fmtFixed(c.rbar, 3), value: c.rbar, tag: 'srednia' },
      { label: 'wariancja kołowa', text: fmtFixed(c.variance, 3), value: c.variance },
      { label: 'odchylenie kołowe', text: c.rbar > 0 ? `${fmtFixed(c.sdDeg, 1)}°` : 'brak', ...(c.rbar > 0 ? { value: c.sdDeg } : {}), tag: 'rozrzut', strong: true },
      { label: 'κ z danych', text: Number.isFinite(kappa) ? fmtFixed(kappa, 1) : 'bardzo duże', ...(Number.isFinite(kappa) ? { value: kappa } : {}) },
      { label: 'średni kierunek 3D', text: dir3d, tag: 'srednia' },
      { label: 'R̄ w 3D', text: fmtFixed(sph.rbar, 3), value: sph.rbar },
    ];
  },
  actions: [
    {
      id: 'nowe-losowanie',
      label: 'Nowe losowanie',
      *run(d, env) {
        const next = sandData(env, d.draw + 1);
        yield next;
        return next;
      },
    },
  ],
  intro: 'Ustaw średni kierunek 0° i skupienie κ większe niż 5: zwykła średnia kątów zwykle ląduje daleko od 0°, bo punkty rozlewają się po obu stronach zera, a średni kierunek stoi na miejscu. Włącz „Zero tarczy obrócone o 180°”: gracze nie ruszają się, zwykła średnia i zwykłe odchylenie skaczą, a średni kierunek, R̄ i odchylenie kołowe zostają. Kąty w odczytach podajemy zawsze w numeracji sprzed obrotu (widok = 0°), żeby dało się je porównać. Przy średnim kierunku 180° (bez obrotu zera) zwykła średnia trafia, bo punkty leżą daleko od szwu skali. „Dwa przeciwne zwroty” zbija R̄ blisko zera (granica R̄ to temat lekcji 8.H8). „Nowe losowanie” i pole „Ziarno” pod sceną dają inne punkty z tych samych ustawień.',
};
