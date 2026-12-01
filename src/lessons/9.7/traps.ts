/** Pułapki 9.7: najlepszy sektor, reszta jako grupa porównawcza, „wszystko się wyrówna”. Te same dane co w krokach (STREAM_WORLD). */
import { fmtInt } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { K, N, STREAM_WEEKS, TOTAL_SD, TRUTH, TRUTH_REST, WEEKS, drawWorld, restOf, spread, topK, weeksOf, type World } from './model';
import { L_SMALL, domainOf, f2, r2, s2, sectorScene, shownGroup } from './scene';

const TC = s2(-TRUTH.expectedWorstChange);

const t1: Demo<{ w: World }> = {
  params: [
    { id: 'tydzien2', label: 'tydzień 2', kind: 'toggle', default: false },
    { id: 'prawda', label: 'pokaż prawdę', kind: 'toggle', default: false },
  ],
  init: (env) => ({ w: drawWorld(env) }),
  view: (s, env) => sectorScene({ w: s.w, L: L_SMALL, outline: s.w.best, week2: env.params.tydzien2 === true ? 1 : null, truth: env.params.prawda === true,
    caption: `Obwódki: ${fmtInt(K)} najszybszych sektorów tygodnia 1.` }),
  readouts: (s, env) => {
    const g = shownGroup(s.w, s.w.best), out: Readout[] = [{ label: 'najszybsze: tydzień 1', text: `${f2(g.m1)} ms`, value: g.m1 }];
    if (env.params.tydzien2 === true) out.push({ label: 'najszybsze: tydzień 2', text: `${f2(g.m2)} ms`, value: g.m2 }, { label: 'zmiana', text: `${s2(g.change)} ms`, value: g.change, strong: true });
    if (env.params.prawda === true) {
      const trueBest = s.w.level.map((_, i) => i).sort((a, b) => s.w.level[a] - s.w.level[b] || a - b).slice(0, K);
      const k = s.w.best.filter((i) => trueBest.includes(i)).length;
      out.push({ label: `z nich naprawdę wśród ${fmtInt(K)} najniższych poziomów`, text: `${fmtInt(k)} z ${fmtInt(K)}`, strong: true });
    }
    return out;
  },
};

const t2: Demo<{ w: World }> = {
  params: [{ id: 'reszta', label: 'zaznacz resztę sektorów', kind: 'toggle', default: false }],
  init: (env) => ({ w: drawWorld(env) }),
  view: (s, env) => sectorScene({ w: s.w, L: L_SMALL, week2: 1, outline: s.w.worst, outline2: env.params.reszta === true ? restOf(s.w) : undefined,
    caption: 'Tydzień 2 bez żadnej naprawy. Mocne obwódki: najgorsze; słabe: pozostałe sektory.' }),
  readouts: (s) => {
    const g = shownGroup(s.w, s.w.worst), r = shownGroup(s.w, restOf(s.w)), d = r2(g.change - r.change); // zaokrąglenia jak w krokach
    return [
      { label: `zmiana ${fmtInt(K)} najgorszych`, text: `${s2(g.change)} ms`, value: g.change },
      { label: `zmiana pozostałych ${fmtInt(N - K)}`, text: `${s2(r.change)} ms`, value: r.change },
      { label: '„różnica w różnicach” przy efekcie 0', text: `${s2(d)} ms`, value: d, strong: true },
    ];
  },
};

const t3: Demo<{ w: World; weeks: number[][] }> = {
  params: [{ id: 'tydzien', label: 'tydzień', kind: 'slider', default: 1, min: 1, max: WEEKS, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => { const w = drawWorld(env); return { w, weeks: weeksOf(w, env.rng(STREAM_WEEKS)) }; },
  view: (s, env) => {
    const k = Number(env.params.tydzien), wk = s.weeks[k - 1];
    return sectorScene({ w: s.w, L: L_SMALL, shown: wk, outline: topK(wk, K), domain: domainOf(s.w, s.weeks.flat()), xTitle: 'sektory w kolejności z tygodnia 1',
      caption: `Tydzień ${fmtInt(k)}. Obwódki: ${fmtInt(K)} najgorszych w tym tygodniu.` });
  },
  readouts: (s, env) => {
    const k = Number(env.params.tydzien), wk = s.weeks[k - 1], first = topK(s.weeks[0], K), common = topK(wk, K).filter((i) => first.includes(i)).length;
    return [
      { label: `rozrzut Stacji w tygodniu ${fmtInt(k)}`, text: `${f2(spread(wk))} ms`, value: spread(wk), strong: true },
      { label: 'wspólnych z listą z tygodnia 1', text: `${fmtInt(common)} z ${fmtInt(K)}` },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'najlepszy-sektor', title: 'Najlepszy sektor ma najlepszą konfigurację',
    claim: '„Sektor 7 był w tym tygodniu najszybszy — skopiujmy jego konfigurację.”',
    body: `Kusi, bo jego wynik jest najlepszy. Ale najlepszy pomiar to częściowo szczęście: wśród najszybszych są sektory naprawdę szybkie i takie, które trafiły na spokojny tydzień. W prawdzie tego świata ${fmtInt(K)} najszybszych sektorów pogarsza się w tygodniu 2 średnio o ${TC} ms bez żadnej zmiany. Konfigurację wolno chwalić dopiero wtedy, gdy wynik powtarza się w nowych pomiarach.`,
    watch: `Włącz „tydzień 2”: kropki najszybszych podjeżdżają w górę. Włącz „pokaż prawdę”: odczyt mówi, ile z nich ma naprawdę jeden z ${fmtInt(K)} najniższych poziomów.`,
    demo: t1, fix: { lessonId: '14.9', text: 'Ranking małych grup i ściąganie do średniej' },
  },
  {
    id: 'reszta-jako-kontrola', title: 'Reszta sektorów jako grupa porównawcza',
    claim: `„Porównam najgorsze z pozostałymi ${fmtInt(N - K)} sektorami — to grupa porównawcza.”`,
    body: `Kusi, bo wygląda jak różnica w różnicach. Ale pozostałe sektory też wybrał ten sam pomiar (jako „nie najgorsze”) i one też wracają do średniej, tylko w górę. Bez żadnej naprawy, w prawdzie tego świata: najgorsze ${s2(TRUTH.expectedWorstChange)} ms, reszta ${s2(TRUTH_REST)} ms, „różnica w różnicach” ${s2(TRUTH.expectedWorstChange - TRUTH_REST)} ms. Uczciwe porównanie daje tylko grupa wylosowana spośród wybranych.`,
    watch: 'Odczyty pokazują zmianę najgorszych, zmianę reszty i ich różnicę przy efekcie naprawy 0. Zmień ziarno (pole „Ziarno” pod sceną): różnica prawie zawsze wychodzi ujemna.',
    demo: t2, fix: { lessonId: '11.8', text: 'Różnica w różnicach' },
  },
  {
    id: 'wyrownanie', title: 'Wszystko się wyrówna',
    claim: '„Skoro wszystko wraca do średniej, za kilka tygodni sektory się wyrównają.”',
    body: `Kusi, bo skrajne wyniki maleją. Ale rozrzut całej Stacji się nie zmienia: w prawdzie tego świata wynosi ${f2(TOTAL_SD)} ms w każdym tygodniu. Wracają wybrane skraje, a na ich miejsce trafiają inne sektory, które akurat miały pecha.`,
    watch: `Przesuwaj suwak „tydzień”: kropki stoją w kolejności z tygodnia 1, obwódki pokazują ${fmtInt(K)} najgorszych w wybranym tygodniu. Rozrzut prawie się nie rusza, a wspólnych z listą z tygodnia 1 zostaje zwykle tylko kilka.`,
    demo: t3, fix: { lessonId: '2.14', text: 'Prawo wielkich liczb i jego granice' },
  },
];
