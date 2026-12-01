import { fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { BAND_K, BREAK_DAY, CHI_LIMIT, CRASH_SHARE_C, C_LOSS, DAYS, EXPECTED, OBS_C, POP_CRASH_SHARE, SD_DAY, SHARES, SHIFT_EXPECTED, VAR_DAY, chiOf, controlDays, sumZ } from './model';
import { controlScene, fmtChi, fmtCrash, skladScene } from './scene';

const CHI_C = chiOf(OBS_C);
const crashDemo: Demo<Record<string, never>> = {
  params: [{ id: 'awarie', label: 'Pokaż odsetek awarii', kind: 'toggle', default: false }],
  init: () => ({}),
  view: (_d, env) => skladScene({ shares: SHARES, obs: OBS_C, chi: CHI_C, crash: env.params.awarie ? { pop: POP_CRASH_SHARE, sample: CRASH_SHARE_C } : null },
    env.params.awarie ? 'Para po prawej: odsetek awarii w całości (niebieski) i w próbie samplera C (pomarańczowy).' : `Skład próby samplera C obok składu całości. Termometr: chi-kwadrat i granica ${fmtChi(CHI_LIMIT)}.`),
  readouts: () => [{ label: 'chi-kwadrat składu', text: `${fmtChi(CHI_C.stat)} (granica ${fmtChi(CHI_LIMIT)})`, value: CHI_C.stat, tag: 'chi' }],
};

interface DaysState { days: number[] }
const bandLo = EXPECTED - BAND_K * SD_DAY, bandHi = EXPECTED + BAND_K * SD_DAY;
const chartDemo: Demo<DaysState> = {
  params: [{ id: 'suma', label: 'Pokaż linię sumy', kind: 'toggle', default: false }],
  init: (env) => ({ days: controlDays(env) }),
  view: (d, env) => controlScene({ days: d.days, expected: EXPECTED, varDay: VAR_DAY, showSum: Boolean(env.params.suma) },
    env.params.suma ? `Na dole: suma odchyleń od ${fmtInt(EXPECTED)} od początku miesiąca; przerywane linie to jej granice (± ${fmtInt(BAND_K)} rozrzuty sumy).` : `Kropki: sesje w próbie dzień po dniu, pas ± ${fmtInt(BAND_K)} rozrzuty.`),
  readouts: (d) => {
    const out = d.days.filter((v) => v < bandLo || v > bandHi).length, z = sumZ(d.days, BREAK_DAY, EXPECTED, VAR_DAY);
    return [
      { label: 'dni poza pasem', text: `${fmtInt(out)} z ${fmtInt(DAYS)}`, value: out },
      { label: `z sumy od ${fmtInt(BREAK_DAY)}. dnia`, text: fmtSigned(z.z, 1), value: z.z, tag: 'suma', strong: true },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'sklad-sie-zgadza', title: 'Zgodny skład to jeszcze nie dobra próba',
    claim: '„Skład sprzętu się zgadza, chi-kwadrat daleko pod granicą — próba jest dobra.”',
    body: `Sampler C gubi ${fmtPct(C_LOSS)} sesji z awarią w każdej klasie sprzętu. Skład sprzętu prawie się nie zmienia (chi-kwadrat ${fmtChi(CHI_C.stat)}), a odsetek awarii w próbie spada z ${fmtCrash(POP_CRASH_SHARE)} do ${fmtCrash(CRASH_SHARE_C)}. Kontrola składu widzi tylko te wady, które zostawiają ślad na sprawdzanej cesze. Zgodność na sprzęcie nie mówi nic o awariach, czasie klatki ani innych cechach, których nie sprawdzono.`,
    watch: 'Popatrz na równe pary słupków i niski termometr, potem włącz „Pokaż odsetek awarii”.',
    demo: crashDemo,
    fix: { lessonId: '5.12', text: 'utrata logów przy awarii' },
  },
  {
    id: 'zaden-dzien', title: 'Alarm dzienny milczy, sampler się psuje',
    claim: '„Alarm ustawiony na ± 3 rozrzuty milczy od miesiąca — sampler jest zdrowy.”',
    body: `Od ${fmtInt(BREAK_DAY)}. dnia sampler daje średnio ${fmtInt(SHIFT_EXPECTED)} sesji zamiast ${fmtInt(EXPECTED)}. Pojedynczy dzień leży wtedy tylko ${fmtNum((EXPECTED - SHIFT_EXPECTED) / SD_DAY, 2)} rozrzutu poniżej środka, więc większość dni zostaje w pasie, a bywa, że mieści się w nim cały miesiąc. Linia sumy dodaje odchylenia dni: każdy dzień dokłada ok. ${fmtInt(EXPECTED - SHIFT_EXPECTED)} sesji niedoboru, więc do końca miesiąca suma wychodzi daleko za swoje granice. Pas dzienny łapie duże skoki, linia sumy — małe trwałe przesunięcia. Jak ustawiać progi, żeby codzienne sprawdzanie nie zalewało fałszywymi alarmami, omawiają lekcje 7.10 i 10.6.`,
    watch: 'Policz kropki poza pasem (odczyt „dni poza pasem”), potem włącz „Pokaż linię sumy”.',
    demo: chartDemo,
    fix: { lessonId: '7.10', text: 'sprawdzanie codziennie a fałszywe alarmy' },
  },
];
