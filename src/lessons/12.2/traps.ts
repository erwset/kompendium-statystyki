/** Pułapki 12.2: „normalizuję przez liczbę sesji” i „tempo na Tarasie spadło — Taras jest nudny”. */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { AFK_HOURS, N_SESSIONS, afkSamples, RATES, SAMPLES, THRESHOLD_MIN, TRUE_SHARES, combinedMap, eventMaps, hoursOf, rateOf, zoneNo, type Mode } from './model';
import { MODE_LABEL, flatScene, pct, perHour, rateView, timeView } from './scene';

const T = zoneNo('taras');
const anchors = (() => {
  const n = N_SESSIONS * SAMPLES, a = afkSamples(AFK_HOURS), t = TRUE_SHARES.taras;
  const normalH = hoursOf(n * t);
  return { raw: (n * t + a) / (n + a), equal: (N_SESSIONS * t + 1) / (N_SESSIONS + 1), withAfk: (RATES.taras * normalH) / (normalH + AFK_HOURS) };
})();

const TRAP1_MODES: Mode[] = ['suma', 'sesja', 'rowno'];

const demo1: Demo<{ mode: Mode }> = {
  params: [{ id: 'sposob', label: 'Sposób łączenia', kind: 'choice', default: 'suma', options: TRAP1_MODES.map((m) => ({ value: m, label: MODE_LABEL[m] })) }],
  init: (env) => ({ mode: TRAP1_MODES.includes(env.params.sposob as Mode) ? (env.params.sposob as Mode) : 'suma' }),
  view: (d, env) => flatScene(timeView(combinedMap(env, d.mode, 0), d.mode), `Mapa z góry: ${MODE_LABEL[d.mode]}. Im pełniejszy kolor, tym większa wartość.`),
  readouts: (d, env) => {
    const m = combinedMap(env, d.mode, 0);
    return [
      { label: 'udział Tarasu w mapie', text: pct(m.zoneValues[T]), value: m.zoneValues[T], tag: 'taras', strong: true },
      { label: 'wkład sesji AFK', text: pct(m.afkShare), value: m.afkShare, tag: 'afk' },
    ];
  },
  intro: 'Przełączaj sposób łączenia i patrz na udział Tarasu.',
};

const demo2: Demo<{ withAfk: boolean }> = {
  params: [{ id: 'licz', label: 'Licz czas AFK w mianowniku', kind: 'toggle', default: true }],
  init: (env) => ({ withAfk: env.params.licz !== false }),
  view: (d, env) => flatScene(rateView(env, THRESHOLD_MIN, { withAfk: d.withAfk }), `Mapa tempa z góry${d.withAfk ? ', z czasem sesji AFK' : ', bez czasu sesji AFK'}. Szare pola: obecność poniżej ${fmtInt(THRESHOLD_MIN)} min.`),
  readouts: (d, env) => {
    const ev = eventMaps(env, { withAfk: d.withAfk });
    const r = rateOf(ev.zoneEvents[T], ev.zoneSamples[T]);
    return [
      { label: 'interakcje na Tarasie', text: fmtInt(ev.zoneEvents[T]), value: ev.zoneEvents[T] },
      { label: 'czas obecności na Tarasie [h]', text: fmtFixed(hoursOf(ev.zoneSamples[T]), 2), value: hoursOf(ev.zoneSamples[T]) },
      { label: 'tempo na Tarasie [na godz.]', text: fmtFixed(r, 2), value: r, tag: 'tempo', strong: true },
    ];
  },
  intro: 'Włączaj i wyłączaj czas sesji AFK w mianowniku. Licznik (interakcje) się nie zmienia.',
};

export const traps: Trap[] = [
  {
    id: 'normalizuje-przez-sesje',
    title: 'Normalizuję przez liczbę sesji',
    claim: '„Podzieliłem mapę przez liczbę sesji, więc jest «na sesję» i porównywalna.”',
    body: `Stały dzielnik zmienia skalę, nie kształt: każdą komórkę i całą mapę dzielimy przez tę samą liczbę, więc udziały zostają takie same. Kształt zmienia dopiero ważenie każdej sesji osobno (każda sesja tyle samo) albo limit na sesję. Oczekiwany udział Tarasu bez losowania: suma ${pct(anchors.raw)}, na sesję ${pct(anchors.raw)}, każda sesja tyle samo ${pct(anchors.equal)}.`,
    watch: 'Przełącz „suma” → „na sesję”: udział Tarasu stoi w miejscu. Dopiero „każda sesja tyle samo” go zmienia.',
    demo: demo1,
    fix: { lessonId: '1.13', text: 'średnia ze średnich' },
  },
  {
    id: 'nudny-taras',
    title: 'Tempo spadło, więc Taras jest nudny',
    claim: '„Tempo interakcji na Tarasie wynosi ułamek interakcji na godzinę — Taras jest nudny.”',
    body: `Mianownik tempa nie jest neutralny. ${fmtInt(AFK_HOURS)} h gracza AFK siedzi w czasie obecności Tarasu, a ten gracz nic nie robi. Tempo mówi wtedy o „przeciętnej godzinie na Tarasie”, a większość tych godzin to jeden nieobecny gracz. W modelu zwykły gracz robi na Tarasie ${perHour(RATES.taras)}; z godzinami AFK w mianowniku oczekiwane tempo spada do ok. ${fmtFixed(anchors.withAfk, 2)} na godz. Naprawa: tempo z limitem na sesję albo tempo każdej sesji osobno, potem średnia. Sesje AFK i boty warto też wykryć i opisać (lekcja 12.11).`,
    watch: 'Wyłącz „Licz czas AFK w mianowniku”: interakcji jest tyle samo, czas obecności maleje wielokrotnie, a tempo rośnie tyle samo razy (o ile na Tarasie była choć jedna interakcja).',
    demo: demo2,
    fix: { lessonId: '12.7', text: 'tempo na jednostkę obecności' },
  },
];
