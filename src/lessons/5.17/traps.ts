import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import { N_EAST_OPT, N_PROBES, N_RHYTHM, RHYTHM_RANGE, SHARE, TARGETS, TRUTH, WAVE_X, WAVE_Z, frameMsAt, rhythmGrid, targetValue, type Target } from './model';
import { DIGITS_MS, barScene, topWaveScene } from './scene';

const ms = (x: number): string => `${fmtFixed(x, DIGITS_MS)} ms`;
const W = TRUTH.west.mean, E = TRUTH.east.mean, NW = N_PROBES - N_EAST_OPT, NE = N_EAST_OPT;
const W1 = Number(W.toFixed(DIGITS_MS)), E1 = Number(E.toFixed(DIGITS_MS));
export const UNWEIGHTED = (NW * W1 + NE * E1) / N_PROBES;

const rhythmDemo: Demo<{ shift: number; value: number }> = {
  params: [{ id: 'przes', label: 'Przesunięcie siatki (część kroku)', kind: 'slider', default: 0, min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) }],
  init: (env) => { const shift = Number(env.params.przes ?? 0); return { shift, value: mean(rhythmGrid(shift).map((q) => frameMsAt(q))) }; },
  view: (s) => topWaveScene(rhythmGrid(s.shift), `Widok z góry: kratki to fala pola, pomarańczowe kule — ${fmtInt(N_RHYTHM)} sondy siatki (po dwie na różnych wysokościach w tym samym miejscu).`),
  readouts: (s) => [
    { label: 'wynik siatki', text: ms(s.value), value: s.value, tag: 'sonda', strong: true },
    { label: 'prawda po objętości', text: ms(TRUTH.volume), value: TRUTH.volume },
    { label: 'przesunięcie', text: `${fmtSigned(s.value - TRUTH.volume, DIGITS_MS)} ms`, value: s.value - TRUTH.volume },
  ],
  intro: 'Przesuwaj suwak: cała siatka przesuwa się o tę samą część kroku w obu kierunkach poziomych.',
};

const weightDemo: Demo<{ weighted: boolean }> = {
  params: [{ id: 'wagi', label: 'Ważę połowy udziałem objętości', kind: 'toggle', default: false }],
  init: (env) => ({ weighted: env.params.wagi === true }),
  view: (s) => {
    const est = s.weighted ? TRUTH.volume : UNWEIGHTED;
    return barScene(
      [{ key: 'w', label: 'zachód', value: W, text: ms(W), color: 'orange', tags: ['zachod'] },
        { key: 'e', label: 'wschód', value: E, text: ms(E), color: 'orange', tags: ['wschod'] }],
      s.weighted
        ? [{ key: 'est', value: est, text: `ważona ${ms(est)} = prawda`, color: 'accent', tags: ['wynik'] }]
        : [{ key: 'est', value: est, text: `bez wag ${ms(est)}`, color: 'accent', tags: ['wynik'] },
          { key: 'p', value: TRUTH.volume, text: `prawda ${ms(TRUTH.volume)}`, color: 'ink', dashed: true }],
      30, 'średnia sond [ms]', `Słupki: prawdziwe średnie połów (w tę wartość sondy trafiają średnio). Zachód ${fmtInt(NW)} sond, wschód ${fmtInt(NE)} sond. Linie: wynik i prawda.`);
  },
  readouts: (s) => [{ label: s.weighted ? 'oszacowanie ważone' : 'średnia ze wszystkich sond', text: ms(s.weighted ? TRUTH.volume : UNWEIGHTED), value: s.weighted ? TRUTH.volume : UNWEIGHTED, strong: true }],
  intro: 'Przełącz wagi i patrz, gdzie staje wynik.',
};

const TL: Record<Target, string> = { objetosc: 'objętość', podloga: 'podłoga', glowa: 'głowa', trasy: 'trasy' };
const targetDemo: Demo<{ target: Target }> = {
  params: [{ id: 'czego', label: 'Średnia czego', kind: 'choice', default: 'trasy', options: TARGETS.map((t) => ({ value: t, label: TL[t] })) }],
  init: (env) => ({ target: TARGETS.includes(env.params.czego as Target) ? (env.params.czego as Target) : 'trasy' }),
  view: (s) => barScene(
    TARGETS.map((t) => ({ key: t, label: TL[t], value: targetValue(TRUTH, t), text: ms(targetValue(TRUTH, t)), color: t === s.target ? 'accent' : 'neutral' })),
    [], 30, 'średni czas klatki [ms]', 'Ta sama Arena, cztery pytania: cztery różne średnie.'),
  readouts: (s) => [{ label: `średnia: ${TL[s.target]}`, text: ms(targetValue(TRUTH, s.target)), value: targetValue(TRUTH, s.target), strong: true }],
  intro: 'Przełączaj pytanie: każde ma własną odpowiedź.',
};

export const traps: Trap[] = [
  {
    id: 'rytm', title: 'Siatka w rytmie pola',
    claim: `„Siatka co ${fmtNum(WAVE_X)} m jest gęsta i równa — dokładniejsza niż losowanie”`,
    body: `Fala pola powtarza się co ${fmtNum(WAVE_X)} m w jednym kierunku i co ${fmtNum(WAVE_Z)} m w drugim. Siatka o dokładnie takim kroku stawia wszystkie ${fmtInt(N_RHYTHM)} sondy w tej samej fazie fali. Bez przesunięcia każda trafia w miejsce, gdzie fala jest zerem — wynik ${ms(RHYTHM_RANGE[0])}. Przy ćwierci kroku każda trafia w grzbiet: ${ms(RHYTHM_RANGE[1])}, czyli ${fmtSigned(RHYTHM_RANGE[1] - TRUTH.volume, DIGITS_MS)} ms za dużo. To [[aliasing]] w przestrzeni. Siatka nie ma rozrzutu, więc nic nie ostrzega przed takim błędem.`,
    watch: `Przesuwaj suwak od 0 do ${fmtNum(1 / 4)}: wynik rośnie od ${ms(RHYTHM_RANGE[0])} do ${ms(RHYTHM_RANGE[1])}, choć sondy tylko przesunęły się razem.`,
    demo: rhythmDemo,
    fix: { lessonId: '5.4', text: 'krok siatki zgodny z rytmem' },
  },
  {
    id: 'bez-wag', title: 'Średnia z sond bez wag',
    claim: `„Mam ${fmtInt(N_PROBES)} pomiarów, liczę ich średnią”`,
    body: `Przy przydziale ${fmtInt(NW)} / ${fmtInt(NE)} wschód ma ${fmtInt((100 * NE) / N_PROBES)}% sond, choć zajmuje połowę objętości. Zwykła średnia liczy każdą sondę tak samo: ${fmtInt(NW)} × ${fmtFixed(W1, 1)} + ${fmtInt(NE)} × ${fmtFixed(E1, 1)} = ${fmtNum(NW * W1 + NE * E1, 1)}, a ${fmtNum(NW * W1 + NE * E1, 1)} / ${fmtInt(N_PROBES)} = ${fmtFixed(UNWEIGHTED, 1)} ms zamiast ${ms(TRUTH.volume)}. Wschód jest w próbie nadreprezentowany, więc trzeba go przeważyć z powrotem: każda połowa dostaje [[waga|wagę]] równą swojemu udziałowi objętości (${fmtNum(SHARE)}).`,
    watch: 'Włącz wagi: wynik spada na prawdę.',
    demo: weightDemo,
    fix: { lessonId: '5.9', text: 'wagi przy nierównych szansach' },
  },
  {
    id: 'trasy', title: '„Sondy tam, gdzie gracze”',
    claim: '„Ustawię sondy na trasach graczy, to najbardziej realistyczne — i podam wynik jako średnią Areny”',
    body: `Sondy na trasach mierzą to, co widzą gracze: ${ms(TRUTH.paths)}. To uczciwa odpowiedź na pytanie „jak płynna jest gra tam, gdzie gracze są”, ale nie na pytanie o całą Arenę (${ms(TRUTH.volume)}) ani o podłogę (${ms(TRUTH.floor)}). Trzy liczby, trzy pytania. Błąd nie leży w pomiarze, tylko w podpisie wyniku.`,
    watch: 'Przełączaj pytanie i porównaj słupki.',
    demo: targetDemo,
    fix: { lessonId: '12.2', text: 'mapy z normalizacją po czasie obecności' },
  },
];
