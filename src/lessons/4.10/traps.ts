/**
 * Lekcja 4.10 — pułapki. 1: „gigantyczny okres, więc nikt nie przewidzi” (suwak liczby zaobserwowanych wyników wokół 624).
 * 2: „wpiszę stan sam, każdy jest równie dobry” (stan z ziarna kontra 10 słów, reszta zer). Identyfikatory i słowa startowe
 * pochodzą z ziarna sceny (pole „Ziarno” pod sceną je zmienia).
 */
import { fmtInt } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { FIRST_RESULTS, LIVE_BATCHES, PREDICTED, STATE_LAMPS, WORDS, attack, startKey, warmRun, type Attack, type StartKind, type WarmRun } from './model';
import { PERIOD, attackScene, nextResultsText, resultsText, shareText, warmScene, type Note } from './scene';

const n = fmtInt;

const attackDemo: Demo<Attack> = {
  params: [{ id: 'wyniki', label: 'Ile kolejnych wyników zaobserwowano', kind: 'slider', default: 600, min: 590, max: 640, step: 1, format: (v) => n(v) }],
  init: (env) => attack(env.seed, Number(env.params.wyniki)),
  view: (a) => attackScene({
    wide: false, hexLabels: false, observed: a.observed, known: (j) => a.observed - WORDS + j >= 0, knownCount: a.known, recovered: a.recovered, actual: a.actual, predicted: a.predicted,
    shown: PREDICTED, full: a.observed >= WORDS, info: true,
    caption: a.observed >= WORDS ? 'Stan odtworzony: wszystkie przewidziane identyfikatory są zgodne.' : 'Stan niepełny: brakuje słów, więc przewidywanie zawodzi.',
  }),
  readouts: (a): Readout[] => [
    { label: 'zaobserwowane wyniki', text: n(a.observed), value: a.observed },
    { label: 'stan', text: a.observed >= WORDS ? 'odtworzony' : 'niepełny', strong: true },
    { label: 'przewidziane poprawnie', text: `${a.hits} z ${PREDICTED}`, strong: true },
  ],
  intro: `Ustaw suwak na ${n(600)}, potem przesuwaj go w stronę ${n(WORDS)} i dalej. Pole „Ziarno” pod sceną zmienia identyfikatory, ale nie wynik.`,
};

interface Zero {
  start: StartKind;
  run: WarmRun;
}
const zeroDemo: Demo<Zero> = {
  params: [{ id: 'start', label: 'Stan startowy', kind: 'choice', default: 'dziesiec', options: [{ value: 'dziesiec', label: '10 słów z ziarna, reszta zer' }, { value: 'ziarno', label: 'z ziarna' }] }],
  init: (env) => {
    const start = String(env.params.start) as StartKind;
    return { start, run: warmRun(startKey(start, env.seed), LIVE_BATCHES) };
  },
  view: ({ start, run }) => {
    const notes: Note[] = [
      { text: start === 'ziarno' ? 'start: z ziarna' : 'start: 10 słów, reszta zer', style: 'title' },
      { text: `po ${n(FIRST_RESULTS)} wynikach: ${shareText(run.firstShare)}`, style: 'value', color: start === 'ziarno' ? 'blue' : 'orange' },
      { text: `paczka ${n(LIVE_BATCHES)}: ${shareText(run.shares[LIVE_BATCHES])}`, style: 'normal' },
    ];
    return warmScene({
      wide: false, xMax: LIVE_BATCHES, shares: run.shares, upto: LIVE_BATCHES, pops: null, color: start === 'ziarno' ? 'blue' : 'orange',
      levels: [{ pct: 50, label: '50%' }], notes, xTitle: `numer paczki (każda to ${resultsText(WORDS)})`,
      caption: start === 'ziarno' ? 'Stan z ziarna: udział jedynek od razu wynosi około połowy.' : 'Stan prawie pusty: udział jedynek wspina się powoli.',
    });
  },
  readouts: ({ run }): Readout[] => [
    { label: `po ${n(FIRST_RESULTS)} wynikach`, text: shareText(run.firstShare), value: run.firstShare, strong: true },
    { label: `w paczce ${n(LIVE_BATCHES)}`, text: shareText(run.shares[LIVE_BATCHES]), value: run.shares[LIVE_BATCHES] },
  ],
  intro: 'Porównaj oba stany startowe. Odczyt „po 1 000 wynikach” to udział jedynek w pierwszych 1 000 wynikach — tyle, ile ktoś odrzuciłby „na rozgrzewkę”.',
};

export const traps: Trap[] = [
  {
    id: 'mt-t1', title: 'Gigantyczny okres, więc nikt nie przewidzi',
    claim: `„${PERIOD} możliwości: tego nie da się zgadnąć.”`,
    body: `Nikt nie zgaduje stanu, tylko go odczytuje. Każdy wynik \`getrandbits(32)\` to słowo stanu po odwracalnym wygładzaniu, więc ${nextResultsText(WORDS)} to cały stan z jego ${n(STATE_LAMPS)} lampkami, a potem wystarczy liczyć dalej. [[okres|Okres]] mówi tylko, kiedy ciąg się powtórzy; nie mówi, ile wyników trzeba, żeby go odgadnąć. Kto zna [[stan generatora|stan]], zna całą przyszłość generatora.\n\nPrzy mniejszej liczbie wyników brakuje słów stanu i przewidywanie zawodzi. Gdy brakuje wielu słów, nie trafia praktycznie żadna z przewidzianych liczb. Tuż przed ${n(WORDS)} brakuje już tylko kilku słów, więc trafia coraz więcej z nich: pierwsze liczby zależą akurat od brakujących słów, a dalsze nie. Od ${n(WORDS)} wzwyż trafia każda.`,
    watch: `Zacznij od ${n(600)} zaobserwowanych wyników (praktycznie żadna z ${PREDICTED} przewidzianych liczb nie trafia) i przesuwaj suwak do ${n(WORDS)}. Zobacz, jak rośnie liczba trafień i kiedy pojawia się pomarańczowa ramka „stan odtworzony”.`,
    demo: attackDemo,
    fix: { lessonId: '4.20', text: 'Generatory kryptograficzne i losowość w praktyce' },
  },
  {
    id: 'mt-t2', title: 'Wpiszę stan sam, każdy jest równie dobry',
    claim: '„Odtwarzam generator z zapisu: kilka słów z konfiguracji, reszta zer. Pierwsze 1 000 liczb odrzucę na rozgrzewkę.”',
    body: `Stan prawie pusty potrzebuje setek tysięcy wyników, zanim lampki się wyrównają: każde przekręcenie miesza tylko sąsiednie słowa, a lawina jest powolna (jak w lekcji 4.8). Po odrzuceniu ${n(FIRST_RESULTS)} wyników udział jedynek wynosi jeszcze kilka procent zamiast około połowy. Przy zwykłym sianiu (\`random.seed\`) kłopotu nie ma, bo stan jest od razu wypełniony. Problem pojawia się, gdy stan wpisujemy ręcznie (\`getstate\` i \`setstate\`, lekcja 4.20).`,
    watch: `Przełącz stan startowy między „10 słów z ziarna, reszta zer” i „z ziarna”. Odczytaj udział jedynek po ${n(FIRST_RESULTS)} wynikach i w paczce ${n(LIVE_BATCHES)}.`,
    demo: zeroDemo,
    fix: { lessonId: '4.8', text: 'Powolna lawina w generatorach z przesunięć i XOR' },
  },
];
