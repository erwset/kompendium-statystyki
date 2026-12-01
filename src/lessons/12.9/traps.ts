/**
 * Lekcja 12.9 — dwie pułapki: zwykłe odchylenie standardowe na kątach (obrót zera tarczy) oraz osobne średnie
 * odchylenia i pochylenia w 3D (pochylenie trzech graczy). Dane pułapek są stałe (Taras i Arena z kroków).
 */
import { fmtFixed, fmtInt, fmtList } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { ARENA, ARENA_PITCH, ARENA_YAW, ARENA_YAWS, TARAS, arenaDirs, circStats, dir3, plainStats, sphStats, wrap360 } from './model';
import { angFixed, arenaTable, discScene, sphereScene } from './scene';

const LEFT = TARAS[6]; // 345°
const RIGHT = TARAS[2]; // 15°
const GAP = 360 - LEFT + RIGHT;
const sdRotated = plainStats(TARAS, 180).sd;
const c = circStats(TARAS);

const rotateDemo: Demo<Record<string, never>> = {
  params: [{ id: 'obrot', label: 'Obróć zero tarczy o 180°', help: 'Gracze stoją w miejscu, zmienia się tylko numeracja kątów.', kind: 'toggle', default: false }],
  init: () => ({}),
  view: (_s, env) => {
    const shift = env.params.obrot === true ? 180 : 0;
    return discScene(TARAS, {
      ticks: 'all', shift, seam: true, mean: true, naive: plainStats(TARAS, shift).mean,
      caption: 'Niebieskie strzałki: gracze (stoją w miejscu). Fioletowa: średni kierunek. Pomarańczowa: zwykła średnia kątów. Gruba kreska na obrzeżu: tu zaczyna się skala (0°).',
    });
  },
  readouts: (_s, env): Readout[] => {
    const plain = plainStats(TARAS, env.params.obrot === true ? 180 : 0);
    return [
      { label: 'zwykła średnia kątów', text: angFixed(plain.mean), value: plain.mean, tag: 'zla' },
      { label: 'zwykłe odchylenie standardowe', text: `${fmtFixed(plain.sd, 1)}°`, value: plain.sd, tag: 'zla', strong: true },
      { label: 'średni kierunek', text: angFixed(c.meanDeg), value: wrap360(c.meanDeg), tag: 'srednia' },
      { label: 'odchylenie kołowe', text: `${fmtFixed(c.sdDeg, 1)}°`, value: c.sdDeg, tag: 'rozrzut', strong: true },
    ];
  },
  intro: 'Gracze z Tarasu stoją w miejscu. Włącz „Obróć zero tarczy o 180°” i porównaj odczyty.',
};

const pitchDemo: Demo<Record<string, never>> = {
  params: [{ id: 'pochylenie', label: 'Pochylenie trzech graczy (stopnie)', kind: 'slider', default: ARENA_PITCH, min: 0, max: 89, step: 1, format: (v) => `${fmtInt(v)}°` }],
  init: () => ({}),
  view: (_s, env) => {
    const pitch = Number(env.params.pochylenie);
    const st = sphStats(arenaDirs(pitch));
    return sphereScene(arenaDirs(pitch), {
      arrows: true, naive: dir3(ARENA_YAW.plainMean, pitch), mean: st.mean, rbar: st.rbar, overlays: [arenaTable(pitch)],
      caption: 'Sfera kierunków wokół głowy obserwatora. Niebieskie strzałki: gracze. Pomarańczowa: osobne średnie. Fioletowa: suma wektorów (znika, gdy wektory się znoszą).',
    });
  },
  readouts: (_s, env): Readout[] => {
    const pitch = Number(env.params.pochylenie);
    const st = sphStats(arenaDirs(pitch));
    return [
      { label: 'osobno: średnie odchylenie', text: `brak (R̄ odchyleń ${fmtFixed(ARENA_YAW.rbar, 3)})`, tag: 'zla' },
      { label: 'osobno: pochylenie', text: `${fmtFixed(pitch, 1)}°`, value: pitch, tag: 'zla' },
      { label: 'wektorami: średni kierunek', text: st.mean ? 'pionowo w górę' : 'brak (wektory się znoszą)', tag: 'srednia' },
      { label: 'wektorami: R̄', text: fmtFixed(st.rbar, 3), value: st.rbar, tag: 'srednia', strong: true },
    ];
  },
  intro: 'Trzej gracze patrzą w górę z trzech stron. Przesuwaj pochylenie od 0° do 89°.',
};

export const traps: Trap[] = [
  {
    id: 'zwykle-odchylenie',
    title: 'Odchylenie standardowe kątów',
    claim: `„Rozrzut kierunków: ±${fmtInt(c.plainSd)}°, gracze patrzą we wszystkie strony.”`,
    body: `Odchylenie standardowe liczy odległości między liczbami, a kąt to punkt na kole. Kąty ${fmtInt(LEFT)}° i ${fmtInt(RIGHT)}° różnią się na kole o ${fmtInt(GAP)}°, ale jako liczby leżą o ${fmtInt(LEFT - RIGHT)}° od siebie: odległość idzie „złym końcem” koła. Dlatego dla tych samych graczy wychodzi ${fmtFixed(c.plainSd, 1)}°, a po przesunięciu zera skali o 180° już ${fmtFixed(sdRotated, 1)}°. Gracze się nie ruszyli, zmieniła się tylko numeracja, więc takiej liczby nie wolno brać do raportu (to nie przechodzi [[sprawdzian przekodowania|sprawdzianu przekodowania]]). Odchylenie kołowe, liczone z R̄, ma ${fmtFixed(c.sdDeg, 1)}° przy każdej numeracji.`,
    watch: 'Włącz „Obróć zero tarczy o 180°”: zwykła średnia i zwykłe odchylenie zmieniają się, choć gracze stoją w miejscu, a średni kierunek i odchylenie kołowe zostają. Kąty w odczytach podajemy zawsze w numeracji sprzed obrotu (widok = 0°), żeby dało się je porównać.',
    demo: rotateDemo,
    fix: { lessonId: '0.2', text: 'Rodzaje danych' },
  },
  {
    id: 'osobne-katy-3d',
    title: 'Osobne średnie w 3D',
    claim: '„W 3D uśrednię osobno odchylenie i pochylenie.”',
    body: `Kierunek w 3D to punkt na sferze, a nie para zwykłych liczb. Przy patrzeniu w górę różne odchylenia znaczą prawie ten sam kierunek, a na samym biegunie sfery wszystkie odchylenia to jeden punkt. Osobne rachunki dają dwa błędy naraz: odchylenia ${fmtList(ARENA_YAWS.map((y) => `${fmtInt(y)}°`))} znoszą się (R̄ odchyleń ${fmtFixed(ARENA_YAW.rbar, 3)}), więc „średniego odchylenia” nie ma, a zwykła średnia dałaby ${fmtInt(ARENA_YAW.plainMean)}°; i R̄ odchyleń podpowiada „brak kierunku”, choć gracze patrzą prawie w ten sam punkt. Suma wektorów mówi: pionowo w górę, a R̄ wektorów równa się sinusowi pochylenia (dla trzech graczy rozstawionych równo), czyli ${fmtFixed(ARENA.rbar, 3)} przy ${fmtInt(ARENA_PITCH)}°.`,
    watch: `Przesuwaj pochylenie od 0° do 89°. Przy 0° wektory mówią „brak wspólnego kierunku” (R̄ ${fmtFixed(0, 3)}): gracze patrzą w trzy strony. Przy ${fmtInt(ARENA_PITCH)}° R̄ wektorów wynosi ${fmtFixed(ARENA.rbar, 3)}, a średni kierunek to pionowo w górę, mimo że odchylenia dalej się znoszą.`,
    demo: pitchDemo,
    fix: { lessonId: '4.17', text: 'Losowe punkty i kierunki w 3D' },
  },
];
