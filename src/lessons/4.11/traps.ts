/**
 * Lekcja 4.11 — pułapki: „LCG w środku = wady LCG na wyjściu”, „wystarczy wziąć górne lampki”,
 * „inny numer strumienia = niezależny strumień”.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, SceneSpec, Trap } from '../../engine/types';
import { CORR_A, CORR_B, CORR_POS, CORR_SEEDS, P_MAX, RANDOM_SHARE, R_W, R_XSH, SEED, STREAM, T_W, miniStats, projShare, projTriples, streamPairs, type MixCfg, type PlaneStats, type ProjSource, type StreamPairs } from './model';
import { CAM_TRAP, HIST_TRAP, histScene, pct2, projScene, scatterActors, shareLine, title } from './scene';

// ───────────── 1. LCG w środku ─────────────
const SOURCES: Record<ProjSource, string> = {
  randu: 'stany RANDU',
  silnik: 'stany silnika PCG (32 górne lampki)',
  pcg: 'wyniki PCG32',
};
const demoInside: Demo<{ src: ProjSource }> = {
  params: [{ id: 'zrodlo', label: 'Źródło trójek', kind: 'choice', default: 'randu', options: (Object.keys(SOURCES) as ProjSource[]).map((k) => ({ value: k, label: SOURCES[k] })) }],
  init: (env) => ({ src: (env.params.zrodlo ?? 'randu') as ProjSource }),
  view: (d) => projScene(projTriples(d.src), d.src === 'randu' ? 'orange' : 'blue', `${SOURCES[d.src]}: ${fmtInt(projTriples(d.src).length)} trójek`),
  readouts: (d) => {
    const sh = projShare(projTriples(d.src));
    return [{ label: 'trójki przy płaszczyznach RANDU', text: pct2(sh), value: sh, strong: true }, { label: 'bez płaszczyzn', text: `ok. ${fmtPct(RANDOM_SHARE)}` }];
  },
};

// ───────────── 2. górne lampki ─────────────
type Stage = 'obciecie' | 'xor' | 'obrot';
const STAGES: Record<Stage, string> = { obciecie: 'samo obcięcie', xor: 'obcięcie + XOR', obrot: 'obcięcie + obrót' };
const cfgOf = (s: Stage): MixCfg => ({ xor: s === 'xor', rot: s === 'obrot', p: P_MAX });
const demoTop: Demo<{ stage: Stage; st: PlaneStats }> = {
  params: [{ id: 'etap', label: 'Wyjście', kind: 'choice', default: 'obciecie', options: (Object.keys(STAGES) as Stage[]).map((k) => ({ value: k, label: STAGES[k] })) }],
  init: (env) => { const stage = (env.params.etap ?? 'obciecie') as Stage; return { stage, st: miniStats(cfgOf(stage)) }; },
  view: (d) => histScene(d.st, CAM_TRAP, HIST_TRAP, [`górne ${fmtInt(T_W)} lampek RANDU: ${STAGES[d.stage]}`, shareLine(d.st)], 'Igły: trójki skupione przy płaszczyznach. Gładki garb: płaszczyzn nie widać.'),
  readouts: (d) => [{ label: 'trójki przy płaszczyznach', text: pct2(d.st.share), value: d.st.share, strong: true }],
};

// ───────────── 3. numery strumieni ─────────────
const BOX = { x0: -4.5, x1: 4.5, y0: -5.2, y1: 3.8 };
const trapPairs = new Map<string, StreamPairs>();
const pairsOf = (seed: number, mixed: boolean): StreamPairs => {
  const key = `${seed}/${mixed}`;
  let p = trapPairs.get(key);
  if (!p) { p = streamPairs(seed, CORR_A, CORR_B, mixed); trapPairs.set(key, p); }
  return p;
};
const demoStreams: Demo<{ mixed: boolean; p: StreamPairs }> = {
  params: [{ id: 'mieszaj', label: 'Ziarno przez streamSeed', kind: 'toggle', default: false }],
  init: (env) => { const mixed = Boolean(env.params.mieszaj ?? false); return { mixed, p: pairsOf(env.seed, mixed) }; },
  view: (d, env): SceneSpec => ({
    camera: CAM_TRAP,
    actors: [
      ...scatterActors(d.p, BOX, d.mixed ? 'blue' : 'orange'),
      { kind: 'labels', id: 'naglowek', items: [title('h', 6.2, `${d.mixed ? 'Rng(streamSeed(ziarno, k), k)' : 'Rng(ziarno, k)'}: ziarna od ${fmtInt(env.seed)}, korelacja ${fmtFixed(d.p.r, 2)}`)] },
    ],
    caption: `Każdy punkt to jedno z ${fmtInt(CORR_SEEDS)} kolejnych ziaren: liczba nr ${fmtInt(CORR_POS)} ze strumienia ${fmtInt(CORR_A)} i ze strumienia ${fmtInt(CORR_B)}.`,
  }),
  readouts: (d) => [{ label: 'korelacja', text: fmtFixed(d.p.r, 2), value: d.p.r, strong: true }],
};

export const traps: Trap[] = [
  {
    id: 'lcg-w-srodku', title: 'LCG w środku, więc wady LCG na wyjściu',
    claim: '„PCG to tylko LCG w przebraniu — płaszczyzny muszą gdzieś być.”',
    body: `Zależność liniowa łączy kolejne **stany** LCG. Wynik PCG32 to wymieszany kawałek stanu: XOR z przesunięciem i obrót nie są rachunkiem „razy i plus na zegarze”, więc wyniki tej zależności nie spełniają.\n\nSam silnik PCG też ma płaszczyzny, ale przy zakresie 2^64 i dobrym mnożniku jest ich tak dużo i leżą tak gęsto, że nie da się ich zobaczyć.`,
    watch: `Przełączaj źródło. Stany RANDU układają się w ukośne kreski (płaszczyzny widziane z boku). Stany silnika PCG (ziarno ${fmtInt(SEED)}, strumień ${fmtInt(STREAM)}) i wyniki PCG32 dają równą chmurę.`,
    demo: demoInside,
    fix: { lessonId: '4.19', text: 'Testy, które sprawdzają to dokładnie' },
  },
  {
    id: 'gorne-lampki', title: 'Wystarczy wziąć górne lampki',
    claim: '„Wada siedzi w niskich bitach — biorę stan >> 32 i mam dobry generator.”',
    body: `Obcięcie naprawia [[niskie bity]], ale nie płaszczyzny. Górne lampki to stan podzielony przez potęgę dwójki, a zależność „trzecia = 6 × druga − 9 × pierwsza” przeżywa dzielenie. Niszczy ją dopiero etap, który nie jest rachunkiem „razy i plus”: obrót zależny od stanu albo XOR z przesunięciem — o ile XOR sięga wziętych lampek.\n\nTak robi Java: odcina 16 najniższych lampek, a java.util.Random nadal jest zwykłym LCG i oblewa część testów (lekcja 4.19).`,
    watch: `Górne ${fmtInt(T_W)} lampek RANDU (z ${fmtInt(R_W)}). Przy samym obcięciu histogram to igły (${pct2(miniStats(cfgOf('obciecie')).share)}). Obrót daje gładki garb (${pct2(miniStats(cfgOf('obrot')).share)}). XOR z przesunięciem o ${fmtInt(R_XSH)} pomaga tylko częściowo (${pct2(miniStats(cfgOf('xor')).share)}): ${fmtInt(R_XSH)} najwyższych lampek nie ma nad sobą nic do domieszania. Dlatego PCG32 nie polega na samym XOR: dokłada obrót, który działa przy każdym położeniu wziętych lampek.`,
    demo: demoTop,
    fix: { lessonId: '4.6', text: 'Niskie i wysokie bity' },
  },
  {
    id: 'numery-strumieni', title: 'Inny numer strumienia to niezależny strumień',
    claim: '„Scena losuje z env.rng(1), pułapka z env.rng(2) — to dwa niezależne światy.”',
    body: 'Przy tym samym ziarnie stany startowe strumieni różnią się o stałą, która zależy tylko od różnicy numerów strumieni. Dlatego liczby na tych samych pozycjach bywają skorelowane. Gdy numer strumienia i ziarno najpierw przemiesza streamSeed (albo SeedSequence w numpy), [[korelacja]] znika.',
    watch: `Każdy punkt to inne ziarno; na osiach liczba nr ${fmtInt(CORR_POS)} ze strumieni ${fmtInt(CORR_A)} i ${fmtInt(CORR_B)}. Bez mieszania chmura jest pochylona; włącz „Ziarno przez streamSeed” i porównaj korelację. Inne ziarno (pole „Ziarno” pod sceną) daje podobny obraz.`,
    demo: demoStreams,
    fix: { lessonId: '4.20', text: 'Wybór generatora i SeedSequence' },
  },
];
