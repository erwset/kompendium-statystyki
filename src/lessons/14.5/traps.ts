import { fmtInt } from '../../engine/format';
import type { ParamDef, Trap } from '../../engine/types';
import { N, N_MISSING, STREAM_TRAP1, STREAM_TRAP2, WEEKS } from './model';
import { P_DELTA, P_MECH, makeSimDemo } from './sandbox';

// ── 1. „mam komplet wierszy, więc liczę jak z pełnych danych” ──
const demoFull = makeSimDemo({
  params: [], fixed: { mechanism: 'MAR' }, compact: true, stream: STREAM_TRAP1,
  intro: `Jeden losowy tydzień z brakami zależnymi od sprzętu. Kliknij „${fmtInt(WEEKS)} tygodni”: przy nazwie każdej metody pojawi się liczba tygodni, w których jej przedział objął prawdę.`,
});

// ── 2. „wielokrotne uzupełnianie naprawia każde braki” ──
const MECH_MNAR: ParamDef = { ...P_MECH, default: 'MNAR', options: P_MECH.options!.filter((o) => o.value !== 'MCAR') };
const demoMnar = makeSimDemo({
  params: [MECH_MNAR, P_DELTA], compact: true, stream: STREAM_TRAP2,
  intro: `Domyślnie braki zależą od samej wartości: wolniejsze sesje giną częściej. Kliknij „${fmtInt(WEEKS)} tygodni”, potem ustaw suwak „Brakujące gorsze o” i kliknij ponownie.`,
});

export const traps: Trap[] = [
  {
    id: '14.5-t1', title: 'Pełna tabela to nie pełna informacja',
    claim: `„Uzupełniłem braki, mam ${fmtInt(N)} wierszy, więc błąd standardowy liczę z ${fmtInt(N)}.”`,
    body: `Pełna tabela wygląda jak komplet pomiarów, ale ${fmtInt(N_MISSING)} wartości to domysły, nie pomiary. Gdy program liczy [[błąd standardowy]] z całych ${fmtInt(N)} wierszy, traktuje domysły jak pomiary, więc [[przedział ufności]] wychodzi za wąski.\n\nWstawienie średniej zwęża przedział i zostawia go w złym miejscu. Wstawienie z modelu ustawia go dobrze, ale nadal za wąsko. Uczciwa niepewność musi uwzględnić, że wstawione wartości są niepewne, a to robi dopiero wielokrotne uzupełnianie.`,
    watch: 'Porównaj liczby przy nazwach metod. Wstawienie średniej chybia prawdę prawie zawsze, wstawienie z modelu zwykle częściej, niż obiecuje przedział 95% (więcej niż 5 razy na 100 tygodni). Wielokrotne uzupełnianie jest najbliżej obietnicy. Sto tygodni to mało: liczby trafień wahają się o kilka między ziarnami. Przy wielu setkach tygodni wielokrotne uzupełnianie trafia w około 93–94 na 100, a wstawienie z modelu w około 90. Do pełnych 95 brakuje, bo tu model ma jeden rozrzut reszty dla obu grup sprzętu; z osobnym rozrzutem dla każdej grupy trafiałby w około 95.',
    demo: demoFull,
    fix: { lessonId: '6.5', text: 'Pokrycie przedziału ufności' },
  },
  {
    id: '14.5-t2', title: 'Wielokrotne uzupełnianie nie leczy wszystkiego',
    claim: '„Wielokrotne uzupełnianie naprawia każde braki.”',
    body: 'Model uzupełnia na podstawie widocznych kolumn. Gdy brak zależy od samej wartości (na przykład awaria bez logu), brakujące sesje są gorsze, niż model przypuszcza, więc wszystkie wersje danych są zaniżone tak samo. Przedział ma uczciwą szerokość, ale stoi w złym miejscu.\n\nDane same tego nie pokażą. Trzeba założyć, o ile brakujące sesje są gorsze, i pokazać wynik dla kilku takich założeń: [[analiza wrażliwości na braki]].',
    watch: `Przy braku zależnym od samej wartości kliknij „${fmtInt(WEEKS)} tygodni”: pokrycie wielokrotnego uzupełniania wyraźnie spada poniżej 95 na 100. Ustaw suwak „Brakujące gorsze o” na 2–3 ms i kliknij ponownie: przedział wraca w okolicę prawdy.`,
    demo: demoMnar,
    fix: { lessonId: '11.14', text: 'Analiza wrażliwości' },
  },
];
