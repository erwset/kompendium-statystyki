/**
 * Lekcja 6.12 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (pandas, scipy); wynik w notce.
 * SQL przejrzany pod składnię BigQuery (tabela części 6 `projekt.stacja.sesje`, wiersz = sesja), lokalnie nieuruchamialny.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CRASH_AT, K, LEVEL, N, OLD, PRIORS, PRIOR_IDS, PRIOR_NAME, STRONG_V, summarize, wilson } from './model';
import { ch3, pct2, rangeText } from './scene';

const P = PRIORS;
const RES = PRIOR_IDS.map((id) => ({ id, s: summarize(P[id], K, N) }));
const W = wilson(K, N);
const lo = ((1 - LEVEL) / 2).toFixed(3);
const hi = ((1 + LEVEL) / 2).toFixed(3);

export const sheet: Sheet = {
  words: [
    { name: 'przekonanie wstępne beta(a, b)', formula: 'a + b wirtualnych sesji, z czego a z awarią', note: `Płaskie: beta(${fmtInt(P.plaskie.a)}, ${fmtInt(P.plaskie.b)}). „${fmtInt(STRONG_V)} sesji z ${fmtPct(OLD)}”: a = ${fmtInt(STRONG_V)} × ${fmtFixed(OLD, 2)} = ${fmtInt(P.mocne.a)}, b = ${fmtInt(P.mocne.b)}.` },
    { name: 'aktualizacja', formula: 'a nowe = a + awarie;  b nowe = b + sesje bez awarii' },
    {
      name: 'średnia po',
      formula: '(wirtualne sesje × średnia przed + sesje × odsetek w danych) / (wirtualne sesje + sesje)',
      note: `To średnia ważona: każdy głos waży tyle sesji, ile za nim stoi. Przykład: (${fmtInt(STRONG_V)} × ${fmtFixed(OLD, 2)} + ${fmtInt(N)} × ${fmtFixed(K / N, 2)}) / ${fmtInt(STRONG_V + N)} = ${fmtInt(P.mocne.a + K)} / ${fmtInt(STRONG_V + N)} = ${pct2(RES[2].s.mean)}.`,
    },
    { name: 'szansa, że odsetek > próg', formula: 'pole pod krzywą zaktualizowaną na prawo od progu' },
    { name: `przedział wiarygodności ${fmtPct(LEVEL)}`, formula: `od ${fmtFixed((1 - LEVEL) * 50, 1)}. do ${fmtFixed((1 + LEVEL) * 50, 1)}. percentyla krzywej zaktualizowanej`, note: `Czytamy go wprost („${fmtPct(LEVEL)} szans, że odsetek leży w…”), ale tylko razem z przekonaniem wstępnym.` },
  ],
  symbols: [
    { tex: 'p \\sim \\mathrm{Beta}(a, b)', words: 'przekonanie wstępne o odsetku awarii p: krzywa beta z wirtualnymi awariami a i wirtualnymi sesjami bez awarii b' },
    { tex: 'p \\mid \\text{dane} \\sim \\mathrm{Beta}(a + k,\\; b + n - k)', words: 'przekonanie o p po zobaczeniu k awarii w n sesjach' },
    { tex: 'P(p > 0{,}05 \\mid \\text{dane})', words: `szansa, że odsetek przekracza próg ${fmtPct(OLD)}, przy danych i przekonaniu wstępnym` },
    { tex: 'E[p \\mid \\text{dane}] = \\frac{a + k}{a + b + n}', words: 'średnia przekonania zaktualizowanego: wszystkie awarie (wirtualne i prawdziwe) przez wszystkie sesje' },
  ],
  english: [
    { pl: 'przekonanie wstępne', en: 'prior' },
    { pl: 'przekonanie zaktualizowane', en: 'posterior' },
    { pl: 'przedział wiarygodności', en: 'credible interval' },
    { pl: 'płaskie przekonanie', en: 'flat (uniform) prior' },
    { pl: 'przekonanie informacyjne', en: 'informative prior' },
    { pl: 'wirtualne sesje', en: 'prior sample size (pseudo-counts)' },
  ],
  python: [
    {
      title: 'Trzy przekonania wstępne, jedne dane',
      code:
        'import pandas as pd\n' +
        'from scipy import stats\n\n' +
        `# ${N} sesji nowego buildu; awaria w sesjach nr ${CRASH_AT.join(', ')}\n` +
        `sesje = pd.DataFrame({'nr': range(1, ${N + 1})})\n` +
        `sesje['awaria'] = sesje['nr'].isin([${CRASH_AT.join(', ')}])\n` +
        "k, n = int(sesje['awaria'].sum()), len(sesje)\n\n" +
        '# przekonania wstępne beta(a, b): a = wirtualne awarie, a + b = wirtualne sesje\n' +
        `przekonania = {${PRIOR_IDS.map((id) => `'${PRIOR_NAME[id]}': (${P[id].a}, ${P[id].b})`).join(', ')}}\n` +
        'for nazwa, (a, b) in przekonania.items():\n' +
        '    po = stats.beta(a + k, b + n - k)             # przekonanie zaktualizowane\n' +
        `    dol, gor = po.ppf([${lo}, ${hi}])             # przedział wiarygodności\n` +
        "    print(f'{nazwa:8} średnia {po.mean():.2%}  przedział {dol:.2%}–{gor:.2%}  '\n" +
        `          f'szansa > ${fmtInt(OLD * 100)}%: {po.sf(${OLD}):.3f}')\n\n` +
        "ci = stats.binomtest(k, n).proportion_ci(method='wilson')   # dla porównania (lekcja 6.6)\n" +
        "print(f'Wilson: {ci.low:.2%}–{ci.high:.2%}')",
      note: `Wynik: ${RES.map((r) => `${PRIOR_NAME[r.id]} ${pct2(r.s.mean)}, ${rangeText(r.s.ci)}, ${ch3(r.s.chance)}`).join('; ')}; Wilson ${rangeText(W)}. Python pisze liczby z kropką.`,
    },
  ],
  sql: [
    {
      title: 'Średnia przekonania zaktualizowanego po buildach — czysta arytmetyka',
      code:
        'SELECT\n' +
        '  build,\n' +
        '  COUNTIF(awaria) AS k,\n' +
        '  COUNT(*) AS n,\n' +
        '  SAFE_DIVIDE(COUNTIF(awaria), COUNT(*)) AS odsetek_w_danych,\n' +
        `  ${P.mocne.a} + COUNTIF(awaria) AS a_po_mocne,\n` +
        `  ${P.mocne.b} + COUNTIF(NOT awaria) AS b_po_mocne,\n` +
        `  (${P.mocne.a} + COUNTIF(awaria)) / (${P.mocne.a + P.mocne.b} + COUNT(*)) AS srednia_po_mocne,\n` +
        `  (${P.slabe.a} + COUNTIF(awaria)) / (${P.slabe.a + P.slabe.b} + COUNT(*)) AS srednia_po_slabe,\n` +
        `  (${P.plaskie.a} + COUNTIF(awaria)) / (${P.plaskie.a + P.plaskie.b} + COUNT(*)) AS srednia_po_plaskie\n` +
        'FROM `projekt.stacja.sesje`\n' +
        'GROUP BY build\n' +
        'ORDER BY build;',
      note: 'Wiersz = sesja, `awaria` typu BOOL. Dzielenie `/` w BigQuery daje liczbę zmiennoprzecinkową. BigQuery nie ma dystrybuanty rozkładu beta: pole na prawo od progu i przedział wiarygodności policz w Pythonie (`scipy.stats.beta`) z kolumn `a_po_mocne` i `b_po_mocne`.',
    },
  ],
  links: [
    { label: 'Aktualizacja przekonania (wzór Bayesa)', lessonId: '2.7' },
    { label: 'Rozkład beta: start płaski, aktualizacja po każdej sesji', lessonId: '3.15' },
    { label: 'Rzadkie zdarzenia i reguła trzech', lessonId: '5.10' },
    { label: 'Przedział ufności — co znaczy', lessonId: '6.5' },
    { label: 'Przedział Wilsona', lessonId: '6.6' },
    { label: 'Największa wiarygodność', lessonId: '6.10' },
    { label: 'Alternatywy bayesowskie dla testów', lessonId: '7.13' },
    { label: 'Jak pisać wniosek', lessonId: '11.17' },
  ],
};
