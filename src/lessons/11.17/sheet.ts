import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CHECKS, FINAL, PRIOR_WORK, TOTAL } from './model';

const nf = (x: number): string => fmtNum(x, 2);
/** Stosunek działających do niedziałających po trzech sprawdzianach, liczony z pokazanych sił (1 miejsce). */
const ODDS_FINAL = (PRIOR_WORK / (TOTAL - PRIOR_WORK)) * CHECKS.reduce((a, c) => a * Number((c.sens / c.fa).toFixed(1)), 1);

const PY_COMBINE = `p = 0.4  # przekonanie przed danymi (założenie z historii zespołu)
sprawdziany = [(0.9, 0.2), (0.9, 0.5), (0.75, 0.25)]  # (czułość, odsetek fałszywych alarmów)
for czul, fa in sprawdziany:
    p = p * czul / (p * czul + (1 - p) * fa)
    print(f"siła {czul / fa:.1f}, szansa po: {p:.3f}")

# to samo na stosunku działających do niedziałających (odds):
# stosunek po = stosunek przed × siła każdego niezależnego dowodu
stosunek = 0.4 / 0.6
for czul, fa in sprawdziany:
    stosunek *= czul / fa
print(f"przez stosunek: {stosunek / (1 + stosunek):.3f}")`;

const PY_TEMPLATE = `b, ef, lo, up = '1.6', -1.20, -1.80, -0.60
metoda = 'przerwany szereg z rytmem tygodnia'
zalozenie = 'bez buildu trend sprzed wdrożenia trwałby dalej'
ograniczenie = 'trzech tygodni po wdrożeniu'
print(f'{metoda.capitalize()} sugeruje, że build {b} skrócił czas klatki o {-ef:.1f} ms '
      f'(95%: {-up:.1f}–{-lo:.1f} ms); zakładamy, że {zalozenie}; wynik dotyczy {ograniczenie}.')`;

export const sheet: Sheet = {
  words: [
    { name: 'szansa po sprawdzianie', formula: 'działające przy takim wyniku / wszystkie przy takim wyniku', note: 'Klocki z lekcji 2.7.' },
    { name: 'działające po', formula: 'działające przed × czułość' },
    { name: 'niedziałające po', formula: 'niedziałające przed × odsetek fałszywych alarmów' },
    { name: 'siła sprawdzianu', formula: 'czułość / odsetek fałszywych alarmów', note: `Na przykład ${nf(CHECKS[0].sens)} / ${nf(CHECKS[0].fa)} = ${fmtFixed(CHECKS[0].sens / CHECKS[0].fa, 1)}.` },
    { name: 'stosunek po', formula: 'stosunek przed × siła sprawdzianu 1 × siła sprawdzianu 2 × …', note: `Stosunek = działające / niedziałające (po angielsku odds). Na przykład ${fmtInt(PRIOR_WORK)} / ${fmtInt(TOTAL - PRIOR_WORK)} × ${CHECKS.map((c) => fmtFixed(c.sens / c.fa, 1)).join(' × ')} = ${fmtFixed(ODDS_FINAL, 1)}, czyli ${fmtInt(FINAL.work)} / ${fmtInt(FINAL.not)}. Tylko dla sprawdzianów niezależnych. Zależny sprawdzian nie zmienia liczby klocków.` },
    { name: 'skala pewności', formula: '„zgodne z” (porównanie, naiwne przed/po) → „sugeruje” (zastępstwo świata bez zmiany + sprawdziany) → „wykazano” (losowy przydział z planem z góry albo niezależne linie dowodu powtórzone na innych danych)' },
    { name: 'pełny wniosek', formula: 'efekt w jednostkach + przedział + metoda (czym zastąpiono świat bez zmiany) + założenie + ograniczenie' },
    { name: 'kryteria Bradforda Hilla w telemetrii', formula: 'siła (efekt na tle szumu), spójność (inne strefy, buildy, tygodnie), swoistość (grupa placebo bez efektu), kolejność w czasie (zmiana po wdrożeniu), gradient (dawka–efekt), mechanizm (profilowanie, logi), zgodność (testy przed wydaniem), eksperyment (losowy przydział), analogia (podobne zmiany w przeszłości)', note: 'Konieczna jest tylko kolejność w czasie.' },
  ],
  symbols: [{
    tex: '\\frac{P(H \\mid D_1, D_2)}{P(\\neg H \\mid D_1, D_2)} = \\frac{P(H)}{P(\\neg H)} \\cdot \\frac{P(D_1 \\mid H)}{P(D_1 \\mid \\neg H)} \\cdot \\frac{P(D_2 \\mid H)}{P(D_2 \\mid \\neg H)}',
    words: 'stosunek po = stosunek przed × siła każdego niezależnego dowodu (stosunek = szansa, że działa / szansa, że nie działa; H to build działa, D to sprawdzian przeszedł, ¬ znaczy „nie”)',
  }],
  english: [
    { pl: 'skala pewności', en: 'strength-of-evidence scale' },
    { pl: 'stosunek działających do niedziałających', en: 'odds' },
    { pl: 'kryteria Bradforda Hilla', en: 'Bradford Hill criteria' },
    { pl: 'pełny wniosek', en: 'complete conclusion statement' },
    { pl: 'iloraz wiarygodności (siła dowodu)', en: 'likelihood ratio' },
    { pl: 'zbieżność dowodów', en: 'triangulation' },
    { pl: 'powtórzenie', en: 'replication' },
  ],
  python: [
    { title: 'Łączenie niezależnych sprawdzianów', code: PY_COMBINE, note: 'Wydruk: `siła 4.5, szansa po: 0.750`, `siła 1.8, szansa po: 0.844`, `siła 3.0, szansa po: 0.942`, `przez stosunek: 0.942`.' },
    { title: 'Szablon pełnego wniosku', code: PY_TEMPLATE, note: 'Wydruk zaczyna się od: `Przerwany szereg z rytmem tygodnia sugeruje, że build 1.6 skrócił czas klatki o 1.2 ms (95%: 0.6–1.8 ms)`.' },
  ],
  sql: [
    {
      title: 'Dziennik dowodów jednego wniosku',
      code: "SELECT wniosek_id, sprawdzian, wynik, przeszedl, zrodlo_danych\nFROM `projekt.stacja.sprawdziany`\nWHERE wniosek_id = 'build-1.6-arena'\nORDER BY zrodlo_danych, sprawdzian;",
      note: 'Kolumna zrodlo_danych pozwala wyłapać sprawdziany zależne, czyli liczone na tych samych danych.',
    },
    {
      title: 'Sprawdziany na tych samych danych liczą się raz',
      code: "SELECT\n  zrodlo_danych,\n  COUNT(*) AS sprawdziany,\n  COUNTIF(przeszedl) AS przeszly\nFROM `projekt.stacja.sprawdziany`\nWHERE wniosek_id = 'build-1.6-arena'\nGROUP BY zrodlo_danych\nHAVING COUNT(*) > 1;",
      note: 'Każdy wiersz wyniku to grupa sprawdzianów, które mylą się razem.',
    },
  ],
  links: [
    { label: 'Wzór Bayesa', lessonId: '2.7' },
    { label: 'Przedział ufności — co znaczy', lessonId: '6.5' },
    { label: 'Wartość p — czym jest, a czym nie', lessonId: '7.2' },
    { label: 'Testy równoważności i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Pięć wyjaśnień zależności', lessonId: '11.1' },
    { label: 'Dlaczego losowanie działa', lessonId: '11.3' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Zmienne instrumentalne i eksperymenty naturalne', lessonId: '11.16' },
    { label: 'Raportowanie', lessonId: '13.3' },
  ],
};
