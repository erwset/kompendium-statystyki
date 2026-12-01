/**
 * Ściąga 9.4. Fragmenty numpy i matplotlib uruchomione (wydruki w uwagach, ziarno 7 w numpy — inne niż w lekcji).
 * Fragment statsmodels nieuruchomiony (brak pakietu w środowisku) — liczy to samo co lstsq.
 * SQL przejrzany pod BigQuery: `projekt.stacja.sesje`, kolumny `obiekty` (sztuki, jak w 9.1) i `wynik_sprzetu` (punkty). Bez C#.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { EX_OBJ, EX_W, GEN, genIntercept, stepNo, truthDelta, truthSimple } from './model';

const A = genIntercept(GEN), D = truthDelta(GEN), P = A + GEN.bObj * EX_OBJ + GEN.bHw * EX_W;
const f1 = (x: number): string => fmtFixed(x, 1);

export const sheet: Sheet = {
  words: [
    { name: 'przewidywanie', formula: 'przesunięcie + współczynnik 1 × kolumna 1 + współczynnik 2 × kolumna 2',
      note: `Płaszczyzna generatora: ${fmtNum(A)} + ${f1(GEN.bObj)} × obiekty − ${f1(-GEN.bHw)} × wynik. Przy ${fmtNum(EX_OBJ * 100)} obiektach i wyniku ${fmtNum(EX_W)}: ${fmtNum(A)} + ${f1(GEN.bObj)} × ${fmtNum(EX_OBJ)} − ${f1(-GEN.bHw)} × ${fmtNum(EX_W)} = ${f1(P)} ms.` },
    { name: 'współczynnik', formula: 'zmiana przewidywania, gdy rośnie tylko ta kolumna (o jedną jednostkę), a pozostałe kolumny modelu stoją w miejscu' },
    { name: 'nachylenie prostej', formula: 'współczynnik x + współczynnik pominiętej kolumny × (nachylenie prostej „pominięta kolumna od x”)',
      note: `Prawda w lekcji: ${f1(GEN.bObj)} + (${f1(GEN.bHw)}) × ${fmtFixed(D, 2)} = ${fmtFixed(truthSimple(GEN), 2)} ms na 100 obiektów.` },
    { name: 'współczynnik x w modelu z x i z', formula: 'nachylenie prostej „reszty y od z” względem „reszty x od z” (oczyszczanie obu kolumn z z)' },
  ],
  symbols: [
    { tex: '\\hat y = b_0 + b_1 x_1 + b_2 x_2', words: 'płaszczyzna: przewidywanie (y z daszkiem) = przesunięcie b zero + dwa współczynniki razy dwie kolumny' },
    { tex: 'b_1^{\\text{prosta}} = b_1 + b_2 \\cdot \\delta', words: 'nachylenie prostej = współczynnik x₁ + współczynnik x₂ × δ (delta), gdzie δ to nachylenie prostej x₂ od x₁' },
    { tex: 'b = (X^\\top X)^{-1} X^\\top y', words: 'zapis macierzowy rozwiązania najmniejszych kwadratów dla wielu kolumn naraz; X — tabela kolumn z kolumną jedynek, y — kolumna przewidywana (tylko do rozpoznania w dokumentacji)' },
  ],
  english: [
    { pl: 'regresja wieloraka', en: 'multiple regression' },
    { pl: 'współczynnik', en: 'coefficient' },
    { pl: 'przy ustalonych pozostałych', en: 'holding other variables constant (ceteris paribus)' },
    { pl: 'pominięta zmienna (i jej obciążenie)', en: 'omitted variable (bias)' },
    { pl: 'wspólna przyczyna', en: 'common cause' },
    { pl: 'oczyszczanie kolumn', en: 'partialling out (Frisch–Waugh–Lovell)' },
  ],
  python: [
    {
      title: `Prosta, płaszczyzna i tożsamość z kroku ${stepNo('znak')} (numpy)`,
      code:
        'import numpy as np\n\nrng = np.random.default_rng(7)\nn = 300\nwynik = rng.normal(6, 1.5, n)  # test sprzętu, tys. pkt\n' +
        'obiekty = 5 + 1.0 * (wynik - 6) + rng.normal(0, 0.8, n)  # setki obiektów\n' +
        'czas_ms = 20 + 1.0 * (obiekty - 5) - 2.5 * (wynik - 6) + rng.normal(0, 1.2, n)\n\n' +
        'prosta = np.polyfit(obiekty, czas_ms, 1)[0]\nX = np.column_stack([np.ones(n), obiekty, wynik])\nb, *_ = np.linalg.lstsq(X, czas_ms, rcond=None)\n' +
        'delta = np.polyfit(obiekty, wynik, 1)[0]  # wynik sprzętu od obiektów\nprint(round(prosta, 2), np.round(b, 2))\nprint(round(b[1] + b[2] * delta, 2))  # tożsamość z kroku 6',
      note: `Wydruk: \`-1.03 [30.53  1.03 -2.62]\`, potem \`-1.03\` — wzór z kroku ${stepNo('znak')} odtwarza nachylenie prostej dokładnie.`,
    },
    {
      title: 'Oczyść obie kolumny ze sprzętu',
      code:
        'def reszty(y, x):\n    b1, b0 = np.polyfit(x, y, 1)\n    return y - (b0 + b1 * x)\n\n' +
        'rx = reszty(obiekty, wynik)  # obiekty oczyszczone ze sprzętu\nry = reszty(czas_ms, wynik)  # czas oczyszczony ze sprzętu\nprint(round(np.polyfit(rx, ry, 1)[0], 2))',
      note: 'Dalej na danych z poprzedniego fragmentu. Wydruk: `1.03` — ten sam współczynnik obiektów co w płaszczyźnie.',
    },
    {
      title: 'To samo w statsmodels (z tabelą pandas)',
      code:
        'import pandas as pd\nimport statsmodels.formula.api as smf\n\n' +
        "df = pd.DataFrame({'czas_klatki_ms': czas_ms, 'obiekty': obiekty, 'wynik_sprzetu': wynik})\n" +
        'print(smf.ols("czas_klatki_ms ~ obiekty + wynik_sprzetu", df).fit().params)\nprint(smf.ols("czas_klatki_ms ~ obiekty", df).fit().params)\n\n' +
        '# klasa sprzętu jako kategoria (lekcja 9.6): smf.ols("czas_klatki_ms ~ obiekty + C(sprzet)", df)\n' +
        'rx = smf.ols("obiekty ~ wynik_sprzetu", df).fit().resid\nry = smf.ols("czas_klatki_ms ~ wynik_sprzetu", df).fit().resid\nprint(np.polyfit(rx, ry, 1)[0])',
      note: 'Te same liczby co lstsq i polyfit powyżej: przesunięcie 30,53, obiekty 1,03, wynik sprzętu −2,62; prosta −1,03. `.params` wypisuje je z nazwami kolumn (`Intercept`, `obiekty`, `wynik_sprzetu`).',
    },
    {
      title: 'Chmura i płaszczyzna w 3D',
      code:
        'import matplotlib.pyplot as plt\n\nax = plt.figure().add_subplot(projection=\'3d\')\nax.scatter(obiekty, wynik, czas_ms, s=4)\n' +
        'go, gw = np.meshgrid(np.linspace(2, 8, 9), np.linspace(3, 9, 9))\n' +
        "ax.plot_wireframe(go, gw, b[0] + b[1] * go + b[2] * gw, color='tab:orange')\n" +
        "ax.set_xlabel('obiekty (setki)'); ax.set_ylabel('wynik sprzętu (tys. pkt)'); ax.set_zlabel('czas klatki (ms)')\nplt.show()",
      note: 'Siatka 9 × 9 jak w lekcji; obracaj wykres myszą, żeby zobaczyć, że chmura to pochylona „deska”.',
    },
  ],
  sql: [
    {
      title: 'Płaszczyzna w BigQuery ML',
      code:
        "CREATE OR REPLACE MODEL `projekt.stacja.model_klatki`\nOPTIONS (model_type = 'LINEAR_REG', input_label_cols = ['sredni_czas_klatki_ms']) AS\n" +
        "SELECT\n  obiekty / 100 AS obiekty_setki,\n  wynik_sprzetu / 1000 AS wynik_tys,\n  sredni_czas_klatki_ms\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena';\n\n" +
        'SELECT processed_input, weight\nFROM ML.WEIGHTS(MODEL `projekt.stacja.model_klatki`);',
      note: 'ML.WEIGHTS zwraca współczynniki (wiersz `__INTERCEPT__` to przesunięcie). Obiekty w setkach i wynik w tysiącach — wtedy współczynniki mają jednostki z lekcji.',
    },
    {
      title: 'Kontrola przekrojem: nachylenie w pasmach sprzętu',
      code:
        'SELECT\n  CAST(FLOOR(wynik_sprzetu / 1000) AS INT64) AS wynik_tys,\n  COUNT(*) AS sesje,\n' +
        '  COVAR_POP(obiekty / 100, sredni_czas_klatki_ms) / VAR_POP(obiekty / 100) AS nachylenie_w_pasmie\n' +
        "FROM `projekt.stacja.sesje`\nWHERE strefa = 'arena'\nGROUP BY wynik_tys\nHAVING COUNT(*) >= 30\nORDER BY wynik_tys;",
      note: 'Nachylenie prostej w grupie = kowariancja / wariancja obiektów. FLOOR, bo samo CAST zaokrągla. Pasma z mniej niż 30 sesjami pomijamy — prosta z nich za bardzo skacze.',
    },
  ],
  links: [
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Efekt składu i paradoks Simpsona', lessonId: '1.14' },
    { label: 'Współliniowość i diagnostyka', lessonId: '9.5' },
    { label: 'Zmienne kategoryczne i interakcje', lessonId: '9.6' },
    { label: 'Wspólna przyczyna', lessonId: '11.1' },
    { label: 'Którą kolumnę kontrolować', lessonId: '11.5' },
    { label: 'Model szansy przynależności', lessonId: '11.11' },
    { label: 'Model Coxa: wpływ przy pozostałych stałych', lessonId: '8.I3' },
  ],
};
