/**
 * Lekcja 2.7 — ściąga: wzory słowne, te same wzory w symbolach, terminy PL–EN, kod, odnośniki.
 *
 * Fragmenty kodu są krótkimi, kompletnymi programami. Python i C# zostały uruchomione w tej postaci;
 * SQL jest sprawdzony pod składnię BigQuery, ale lokalnie nie da się go uruchomić.
 * Dane przykładu w kodzie (częstości, czułość, odsetek fałszywych alarmów, liczba sesji, strefy) są wstawiane
 * z tych samych stałych co lekcja; przy obecnych stałych tekst kodu jest dokładnie taki, jaki uruchomiono.
 * Ziarna 23 i 16 oraz daty to dane przykładu. Uwagi pod kodem liczą wyniki z tych samych stałych.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { probAtLeastOnce } from '../../stats/prob';
import { FPR, RATE, REF_RATES, SENS, SESSIONS, Z5, blocksTheory, theory } from './model';

const NF = blocksTheory(SESSIONS, RATE);
/** Liczba w kodzie: kropka dziesiętna, dwa miejsca („0.01", „0.10", „0.95"). */
const code2 = (x: number): string => x.toFixed(2);
const REF_CODE = REF_RATES.map(code2).join(', ');
/** Wyniki wzoru Bayesa dla częstości z kroku 7 i po dwóch alarmach. */
const REF_POST = REF_RATES.map((r) => theory(r).posterior);
const TWICE = theory(theory(RATE).posterior).posterior;
/** Doba z detektorem (zadanie 5). */
const Z5_CHECKS = Z5.zones * Z5.hours;

/**
 * Wyniki uruchomienia kodu z losowaniem (każda sesja osobno, generator numpy / System.Random) — tego nie da się
 * policzyć w TypeScripcie, więc to stałe zapisane po uruchomieniu (sprawdzone ponownie przy poprawkach lekcji).
 */
const PY_RUN = { seed: 23, sick: 19, missed: 0, healthy: 1981, tp: 19, alarms: 118 };
const CS_RUN = { seed: 16, tp: 20, alarms: 121 };

export const sheet: Sheet = {
  words: [
    {
      name: 'sesje z problemem',
      formula: 'wszystkie sesje × częstość problemu',
      note: `Częstość problemu to częstość bazowa: jaka część sesji ma problem, zanim spojrzymy na alarm. W lekcji: ${fmtInt(SESSIONS)} × ${fmtPct(RATE)} = ${fmtInt(NF.sick)}.`,
    },
    {
      name: 'prawdziwe alarmy',
      formula: 'sesje z problemem × czułość',
      note: `Czułość: jaka część sesji z problemem dostaje alarm. W lekcji: ${fmtInt(NF.sick)} × ${fmtPct(SENS)} = ${fmtInt(NF.truePositives)}.`,
    },
    {
      name: 'fałszywe alarmy',
      formula: 'sesje bez problemu × odsetek fałszywych alarmów',
      note: `W lekcji: ${fmtInt(NF.healthy)} × ${fmtPct(FPR)} = ${fmtInt(NF.falsePositives)}. Mała pomyłka na dużej grupie daje dużo alarmów.`,
    },
    {
      name: 'szansa problemu pod warunkiem alarmu (na klockach)',
      formula: 'prawdziwe alarmy / (prawdziwe alarmy + fałszywe alarmy)',
      note: `Liczymy tylko wśród sesji z alarmem. W lekcji: ${fmtInt(NF.truePositives)} / ${fmtInt(NF.alarms)} ≈ ${fmtPct(NF.posterior)}. Inna nazwa: wartość predykcyjna dodatnia.`,
    },
    {
      name: 'wzór Bayesa (jeden wzór)',
      formula: '(częstość problemu × czułość) / (częstość problemu × czułość + (1 − częstość problemu) × odsetek fałszywych alarmów)',
      note: 'Ten sam rachunek co na klockach, tylko na ułamkach. Licznik: prawdziwe alarmy; mianownik: wszystkie alarmy.',
    },
    {
      name: 'drugi niezależny alarm',
      formula: 'ten sam wzór, w którym częstością problemu jest wynik po pierwszym alarmie',
      note: 'Działa tylko wtedy, gdy drugie sprawdzenie myli się niezależnie od pierwszego.',
    },
    {
      name: 'fałszywe alarmy przy wielu sprawdzeniach',
      formula: 'liczba sprawdzeń zdrowych sesji × odsetek fałszywych alarmów',
      note: 'Szansa co najmniej jednego fałszywego alarmu w serii sprawdzeń = 1 − (1 − odsetek fałszywych alarmów) do potęgi liczba sprawdzeń.',
    },
  ],
  symbols: [
    {
      tex: 'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
      words: 'szansa A pod warunkiem B = szansa B pod warunkiem A razy szansa A, podzielone przez szansę B. Pionową kreskę czytaj „pod warunkiem”. Tu A to problem, B to alarm',
    },
    {
      tex: 'P(\\text{problem} \\mid \\text{alarm}) = \\frac{P(\\text{alarm} \\mid \\text{problem})\\,P(\\text{problem})}{P(\\text{alarm} \\mid \\text{problem})\\,P(\\text{problem}) + P(\\text{alarm} \\mid \\text{brak})\\,P(\\text{brak})}',
      words: 'szansa problemu pod warunkiem alarmu = czułość × częstość problemu, podzielone przez (czułość × częstość problemu + odsetek fałszywych alarmów × (1 − częstość problemu)); „brak” to brak problemu',
    },
    {
      tex: '\\text{PPV} = \\frac{TP}{TP + FP}',
      words: 'wartość predykcyjna dodatnia (PPV) = prawdziwe alarmy (TP, true positives) podzielone przez wszystkie alarmy: prawdziwe plus fałszywe (FP, false positives)',
    },
    {
      tex: 'P(\\text{co najmniej jeden}) = 1 - (1 - \\alpha)^m',
      words: 'szansa co najmniej jednego fałszywego alarmu w m niezależnych sprawdzeniach, gdy pojedyncze myli się z szansą α (alfa) = 1 − szansa ciszy we wszystkich m',
    },
  ],
  english: [
    { pl: 'czułość', en: 'sensitivity (true positive rate, recall)' },
    { pl: 'odsetek fałszywych alarmów', en: 'false positive rate' },
    { pl: 'swoistość (1 − odsetek fałszywych alarmów)', en: 'specificity' },
    { pl: 'częstość bazowa (częstość problemu)', en: 'base rate (prevalence)' },
    { pl: 'wartość predykcyjna dodatnia', en: 'positive predictive value (precision)' },
    { pl: 'prawdziwy alarm', en: 'true positive' },
    { pl: 'fałszywy alarm', en: 'false positive' },
    { pl: 'problem przeoczony', en: 'false negative' },
    { pl: 'cisza przy zdrowej sesji', en: 'true negative' },
    { pl: 'wzór Bayesa', en: "Bayes' theorem (Bayes' rule)" },
    { pl: 'prawdopodobieństwo warunkowe', en: 'conditional probability' },
    { pl: 'częstości naturalne (liczenie na klockach)', en: 'natural frequencies' },
    { pl: 'przekonanie przed danymi / po danych', en: 'prior / posterior' },
    { pl: 'aktualizacja przekonania', en: 'belief update (Bayesian updating)' },
    { pl: 'ignorowanie częstości bazowej', en: 'base rate fallacy (base rate neglect)' },
    { pl: 'odwrócenie warunku', en: 'confusion of the inverse (transposed conditional)' },
    { pl: 'wartość p', en: 'p-value' },
    { pl: 'wiele porównań naraz', en: 'multiple comparisons' },
  ],
  python: [
    {
      title: 'Wzór Bayesa na klockach i na ułamkach',
      code: "def na_klockach(sesje, czestosc, czulosc, falszywe):\n    z_problemem = round(sesje * czestosc)\n    zdrowe = sesje - z_problemem\n    prawdziwe = round(z_problemem * czulosc)\n    falszywe_alarmy = round(zdrowe * falszywe)\n    return prawdziwe, falszywe_alarmy\n\n\ndef bayes(czestosc, czulosc, falszywe):\n    prawdziwy = czestosc * czulosc            # szansa: problem i alarm\n    falszywy = (1 - czestosc) * falszywe      # szansa: brak problemu i alarm\n    return prawdziwy / (prawdziwy + falszywy)\n\n\nfor czestosc in (" +
        REF_CODE +
        "):\n    tp, fp = na_klockach(" +
        String(SESSIONS) +
        ', czestosc, ' +
        code2(SENS) +
        ', ' +
        code2(FPR) +
        ")\n    print(f\"częstość {czestosc:.0%}: {tp} / ({tp} + {fp}) = {tp / (tp + fp):.3f}; wzór: {bayes(czestosc, " +
        code2(SENS) +
        ', ' +
        code2(FPR) +
        '):.3f}")\n\npo_pierwszym = bayes(' +
        code2(RATE) +
        ', ' +
        code2(SENS) +
        ', ' +
        code2(FPR) +
        ')\npo_drugim = bayes(po_pierwszym, ' +
        code2(SENS) +
        ', ' +
        code2(FPR) +
        ")   # wynik pierwszego alarmu = nowa częstość problemu\nprint(f\"po jednym alarmie: {po_pierwszym:.3f}, po dwóch: {po_drugim:.3f}\")",
      note: `Wynik: ${REF_POST.map((p) => fmtFixed(p, 3)).join(' / ')}, a po dwóch alarmach ${fmtFixed(TWICE, 3)}. Uwaga: \`round\` w Pythonie zaokrągla połówki do parzystej (\`round(2.5)\` daje 2); przy liczbach z lekcji połówek nie ma.`,
    },
    {
      title: 'Tabela 2×2 z danych sesji (pandas)',
      code: "import numpy as np\nimport pandas as pd\n\nrng = np.random.default_rng(seed=23)\nn = 2000\nsesje = pd.DataFrame({\"problem\": rng.random(n) < 0.01})\nszansa_alarmu = np.where(sesje[\"problem\"], 0.95, 0.05)   # czułość albo odsetek fałszywych\nsesje[\"alarm\"] = rng.random(n) < szansa_alarmu\n\nprint(pd.crosstab(sesje[\"problem\"], sesje[\"alarm\"], margins=True, margins_name=\"razem\"))\n\nz_alarmem = sesje[sesje[\"alarm\"]]                       # świat zawężony do alarmów\nprawdziwe = int(z_alarmem[\"problem\"].sum())\nprint(f\"szansa problemu pod warunkiem alarmu = {prawdziwe} / {len(z_alarmem)} = {prawdziwe / len(z_alarmem):.3f}\")",
      note: `Tu każda sesja jest losowana osobno. Przy ziarnie ${fmtInt(PY_RUN.seed)} wynik wychodzi jak w lekcji, ${fmtInt(PY_RUN.tp)} / ${fmtInt(PY_RUN.alarms)} = ${fmtFixed(PY_RUN.tp / PY_RUN.alarms, 3)}, choć tabela jest trochę inna: problem ma ${fmtInt(PY_RUN.sick)} sesji, przeoczonych jest ${fmtInt(PY_RUN.missed)}, a zdrowych ${fmtInt(PY_RUN.healthy)}. Przy innych ziarnach liczby skaczą wokół lekcyjnych: ${fmtCount(NF.sick, 'sesja', 'sesje', 'sesji')} z problemem, ${fmtCount(NF.truePositives, 'prawdziwy alarm', 'prawdziwe alarmy', 'prawdziwych alarmów')}, ${fmtCount(NF.falsePositives, 'fałszywy', 'fałszywe', 'fałszywych')}. W prawdziwych danych kolumna \`problem\` pochodzi z ręcznej weryfikacji, a \`alarm\` z detektora.`,
    },
    {
      title: 'Wiele sprawdzeń: ile fałszywych alarmów na dobę',
      code:
        'strefy, godziny, falszywe = ' +
        String(Z5.zones) +
        ', ' +
        String(Z5.hours) +
        ', ' +
        code2(FPR) +
        "\n\nsprawdzenia = strefy * godziny\nprint(\"sprawdzeń na dobę:\", sprawdzenia)\nprint(\"fałszywych alarmów na dobę, średnio:\", round(sprawdzenia * falszywe, 1))\nprint(\"szansa choć jednego fałszywego alarmu w godzinie:\", round(1 - (1 - falszywe) ** strefy, 3))",
      note: `Wynik: ${fmtCount(Z5_CHECKS, 'sprawdzenie', 'sprawdzenia', 'sprawdzeń')}, średnio ${fmtNum(Z5_CHECKS * FPR, 1)} fałszywych alarmów, szansa ${fmtFixed(probAtLeastOnce(FPR, Z5.zones), 3)} na co najmniej jeden w godzinie — przy samych zdrowych strefach.`,
    },
  ],
  sql: [
    {
      title: 'Tabela 2×2 i wiarygodność alarmu z jednego dnia',
      code: "SELECT\n  COUNTIF(problem AND alarm) AS alarmy_prawdziwe,\n  COUNTIF(NOT problem AND alarm) AS alarmy_falszywe,\n  COUNTIF(problem AND NOT alarm) AS przeoczone,\n  COUNTIF(NOT problem AND NOT alarm) AS cisza,\n  SAFE_DIVIDE(COUNTIF(problem AND alarm), COUNTIF(alarm)) AS szansa_problemu_przy_alarmie,\n  SAFE_DIVIDE(COUNTIF(problem AND alarm), COUNTIF(problem)) AS czulosc,\n  SAFE_DIVIDE(COUNTIF(NOT problem AND alarm), COUNTIF(NOT problem)) AS odsetek_falszywych_alarmow,\n  SAFE_DIVIDE(COUNTIF(problem), COUNT(*)) AS czestosc_bazowa\nFROM `projekt.stacja.sesje`\nWHERE problem IS NOT NULL\n  AND DATE(czas_startu) = DATE '2026-11-10';",
      note: 'Założenia: jeden wiersz na sesję, kolumny `alarm` i `problem` typu BOOL, `czas_startu` typu TIMESTAMP. `problem IS NOT NULL` odrzuca sesje, których nikt nie zweryfikował — bez tego NULL psułby mianowniki. Zwróć uwagę, że szansa problemu przy alarmie dzieli przez `COUNTIF(alarm)`, a czułość przez `COUNTIF(problem)`.',
    },
    {
      title: 'Wiarygodność alarmu dzień po dniu',
      code: "SELECT\n  DATE(czas_startu) AS dzien,\n  COUNTIF(alarm) AS alarmy,\n  COUNTIF(problem AND alarm) AS alarmy_prawdziwe,\n  ROUND(SAFE_DIVIDE(COUNTIF(problem AND alarm), COUNTIF(alarm)), 3) AS szansa_problemu_przy_alarmie,\n  ROUND(SAFE_DIVIDE(COUNTIF(problem), COUNT(*)), 4) AS czestosc_bazowa\nFROM `projekt.stacja.sesje`\nWHERE problem IS NOT NULL\n  AND DATE(czas_startu) BETWEEN DATE '2026-11-01' AND DATE '2026-11-10'\nGROUP BY dzien\nORDER BY dzien;",
      note: 'Gdy częstość bazowa spada (mniej problemów), spada też szansa problemu przy alarmie — choć detektor się nie zmienił. Obie kolumny warto oglądać razem.',
    },
    {
      title: 'Wzór Bayesa bez tabeli: trzy częstości problemu',
      code:
        'SELECT\n  czestosc,\n  ROUND(czestosc * ' +
        code2(SENS) +
        ' / (czestosc * ' +
        code2(SENS) +
        ' + (1 - czestosc) * ' +
        code2(FPR) +
        '), 3) AS szansa_problemu_przy_alarmie\nFROM UNNEST([' +
        REF_CODE +
        ']) AS czestosc\nORDER BY czestosc;',
      note: `Czułość ${fmtNum(SENS)} i odsetek fałszywych alarmów ${fmtNum(FPR)} są wpisane w zapytanie. Wynik: ${REF_POST.map((p) => fmtNum(p, 3)).join('; ')}.`,
    },
  ],
  csharp: [
    {
      title: 'Wzór Bayesa i drugi alarm',
      code: "using System;\n\nclass Bayes\n{\n    // szansa problemu pod warunkiem alarmu = prawdziwy alarm / (prawdziwy alarm + fałszywy alarm)\n    static double PoAlarmie(double czestosc, double czulosc, double falszywe)\n    {\n        double prawdziwy = czestosc * czulosc;\n        double falszywy = (1 - czestosc) * falszywe;\n        return prawdziwy / (prawdziwy + falszywy);\n    }\n\n    static void Main()\n    {\n        foreach (double czestosc in new[] { " +
        REF_CODE +
        ' })\n            Console.WriteLine($"częstość {czestosc:F2}: {PoAlarmie(czestosc, ' +
        code2(SENS) +
        ', ' +
        code2(FPR) +
        '):F3}");\n\n        double poPierwszym = PoAlarmie(' +
        code2(RATE) +
        ', ' +
        code2(SENS) +
        ', ' +
        code2(FPR) +
        ');\n        double poDrugim = PoAlarmie(poPierwszym, ' +
        code2(SENS) +
        ', ' +
        code2(FPR) +
        ');   // wynik pierwszego = nowa częstość\n        Console.WriteLine($"po jednym alarmie: {poPierwszym:F3}, po dwóch: {poDrugim:F3}");\n    }\n}',
      note: `Wynik: ${REF_POST.map((p) => fmtFixed(p, 3)).join(' / ')}, a po dwóch alarmach ${fmtFixed(TWICE, 3)}. Format \`F3\` pisze kropkę albo przecinek zależnie od ustawień regionalnych systemu.`,
    },
    {
      title: 'Zawężenie do alarmów (LINQ)',
      code: "using System;\nusing System.Collections.Generic;\nusing System.Linq;\n\nclass Alarmy\n{\n    static void Main()\n    {\n        var rng = new Random(16);\n        var sesje = new List<(bool Problem, bool Alarm)>();\n        for (int i = 0; i < 2000; i++)\n        {\n            bool problem = rng.NextDouble() < 0.01;\n            bool alarm = rng.NextDouble() < (problem ? 0.95 : 0.05);   // czułość albo odsetek fałszywych\n            sesje.Add((problem, alarm));\n        }\n\n        var zAlarmem = sesje.Where(s => s.Alarm).ToList();          // świat zawężony do alarmów\n        int prawdziwe = zAlarmem.Count(s => s.Problem);\n        Console.WriteLine($\"alarmy: {zAlarmem.Count}, prawdziwe: {prawdziwe}\");\n        Console.WriteLine($\"szansa problemu pod warunkiem alarmu = {prawdziwe} / {zAlarmem.Count} = {(double)prawdziwe / zAlarmem.Count:F3}\");\n    }\n}",
      note: `Rzutowanie \`(double)\` jest konieczne: dzielenie dwóch liczb całkowitych obcina wynik do zera. Każda sesja jest losowana osobno; przy ziarnie ${fmtInt(CS_RUN.seed)} wychodzi ${fmtCount(CS_RUN.alarms, 'alarm', 'alarmy', 'alarmów')}, z czego prawdziwych ${fmtInt(CS_RUN.tp)} (${fmtFixed(CS_RUN.tp / CS_RUN.alarms, 3)}), a przy innych ziarnach liczby skaczą wokół lekcyjnych: ${fmtCount(NF.alarms, 'alarm', 'alarmy', 'alarmów')}, z czego prawdziwych ${fmtInt(NF.truePositives)}.`,
    },
  ],
  links: [
    { label: 'Prawdopodobieństwo warunkowe: zawężanie świata', lessonId: '2.4' },
    { label: 'Co najmniej raz: rzadkie zdarzenia w wielu próbach', lessonId: '2.6' },
    { label: 'Podejście bayesowskie: przekonanie przed i po danych', lessonId: '6.12' },
    { label: 'Wartość p — czym jest, a czym nie', lessonId: '7.2' },
    { label: 'Dwa rodzaje błędów i moc testu', lessonId: '7.3' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
  ],
};
