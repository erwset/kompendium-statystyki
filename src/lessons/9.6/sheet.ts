/** Ściąga 9.6: wzory słowne, symbole, PL–EN, Python (numpy, pandas, statsmodels) i SQL (BigQuery). Bez C#. */
import type { Sheet } from '../../engine/types';

const GEN_PY =
  'import numpy as np\n\nrng = np.random.default_rng(1)\nn = 120\n' +
  'obiekty = np.concatenate([rng.uniform(2, 8, n), rng.uniform(2, 8, n)])  # setki obiektów\n' +
  'slaby = np.r_[np.ones(n), np.zeros(n)]  # 1 = słaby, 0 = mocny (odniesienie)\n' +
  'czas_ms = np.where(slaby == 1, 15 + 2.0 * obiekty, 13 + 0.6 * obiekty) + rng.normal(0, 1.2, 2 * n)\n';

export const sheet: Sheet = {
  words: [
    { name: 'współczynnik kolumny 0/1 (jedyna kolumna w modelu)', formula: 'średnia grupy − średnia grupy odniesienia', note: 'Z innymi kolumnami w modelu to różnica przy ustalonych pozostałych.' },
    { name: 'przewidywanie (proste równoległe)', formula: 'przesunięcie + nachylenie × obiekty + przesunięcie grupy × kolumna 0/1' },
    { name: 'kolumna interakcji', formula: 'obiekty × kolumna 0/1 (dla grupy odniesienia zawsze 0)' },
    { name: 'przewidywanie (z interakcją)', formula: 'przesunięcie + nachylenie × obiekty + przesunięcie grupy × kolumna 0/1 + współczynnik interakcji × obiekty × kolumna 0/1' },
    { name: 'nachylenie grupy', formula: 'nachylenie grupy odniesienia + współczynnik interakcji' },
    { name: 'różnica grup przy x obiektach', formula: 'współczynnik grupy + współczynnik interakcji × x', note: 'x w setkach obiektów; po wyśrodkowaniu x to obiekty − 5, więc współczynnik grupy jest różnicą przy 500 obiektach.' },
  ],
  symbols: [
    { tex: '\\hat y = b_0 + b_1 x + b_2 d + b_3 (x \\cdot d)', words: 'przewidywanie = przesunięcie + nachylenie × obiekty + współczynnik grupy × kolumna 0/1 + współczynnik interakcji × obiekty × kolumna 0/1 (d = 1 dla słabego, 0 dla mocnego; b₃ to różnica nachyleń)' },
  ],
  english: [
    { pl: 'zmienna zero-jedynkowa', en: 'dummy (indicator) variable' },
    { pl: 'kategoria odniesienia', en: 'reference category (baseline level)' },
    { pl: 'kolumna interakcji', en: 'interaction term' },
    { pl: 'interakcja czynników', en: 'interaction effect' },
    { pl: 'kodowanie kategorii', en: 'dummy (treatment) coding' },
    { pl: 'wyśrodkowanie', en: 'centering' },
  ],
  python: [
    {
      title: 'Kolumny 0/1 i kolumna interakcji ręcznie (numpy)',
      code: `${GEN_PY}\nX = np.column_stack([np.ones(2 * n), obiekty, slaby, obiekty * slaby])\nb, *_ = np.linalg.lstsq(X, czas_ms, rcond=None)\n` +
        'print(np.round(b, 2))  # przesunięcie, obiekty, słaby, obiekty × słaby\nprint(round(b[1] + b[3], 2))  # nachylenie słabego = obiekty + obiekty × słaby',
      note: 'Wydruk: `[13.08  0.61  1.95  1.35]`, potem `1.96`. Ostatnia kolumna macierzy X to kolumna interakcji: obiekty × słaby.',
    },
    {
      title: 'Proste równoległe i obiekty wyśrodkowane',
      code: 'b_rown, *_ = np.linalg.lstsq(X[:, :3], czas_ms, rcond=None)  # bez kolumny interakcji\nprint(np.round(b_rown, 2))  # przesunięcie, wspólne nachylenie, słaby\n\n' +
        'X0 = np.column_stack([np.ones(2 * n), obiekty - 5, slaby, (obiekty - 5) * slaby])\nb0, *_ = np.linalg.lstsq(X0, czas_ms, rcond=None)\nprint(np.round(b0, 2))  # słaby = różnica przy 500 obiektach',
      note: 'Dalej na danych z poprzedniego fragmentu. Wydruk: `[9.69 1.29 8.76]`, potem `[16.15  0.61  8.69  1.35]`: po przesunięciu zera współczynnik „słaby” skoczył z 1,95 na 8,69, a współczynnik interakcji został 1,35.',
    },
    {
      title: 'Trzy klasy: dwie kolumny 0/1 (pandas)',
      code: 'import numpy as np\nimport pandas as pd\n\nsprzet = np.array(["slaby", "sredni", "mocny"])[np.tile([0, 1, 2], 4)]\n' +
        'czas_klas_ms = np.array([24, 19, 15, 26, 21, 17, 23, 18, 14, 27, 22, 18.0])\ndf = pd.DataFrame({"sprzet": sprzet, "czas_klatki_ms": czas_klas_ms})\n\n' +
        'kolumny = pd.get_dummies(df.sprzet, dtype=float)[["slaby", "mocny"]]  # średni = odniesienie\nX = np.column_stack([np.ones(len(df)), kolumny])\n' +
        'b, *_ = np.linalg.lstsq(X, df.czas_klatki_ms, rcond=None)\nprint(np.round(b, 2))  # przesunięcie, słaby, mocny\nprint(df.groupby("sprzet").czas_klatki_ms.mean().round(2).to_dict())',
      note: 'Wydruk: `[ 20.   5.  -4.]` i średnie klas `{\'mocny\': 16.0, \'slaby\': 25.0, \'sredni\': 20.0}`. Przesunięcie to średnia klasy odniesienia, współczynniki to różnice od niej. `pd.get_dummies(df.sprzet, drop_first=True)` pomija pierwszą klasę alfabetycznie (tu „mocny”).',
    },
    {
      title: 'To samo wzorem w statsmodels',
      code: 'import pandas as pd\nimport statsmodels.formula.api as smf\n\n' +
        'df = pd.DataFrame({"czas_klatki_ms": czas_ms, "obiekty": obiekty, "sprzet": np.where(slaby == 1, "slaby", "mocny")})\n' +
        'print(smf.ols("czas_klatki_ms ~ obiekty * C(sprzet, Treatment(\'mocny\'))", df).fit().params)\n' +
        'print(smf.ols("czas_klatki_ms ~ obiekty + C(sprzet)", df).fit().params)  # bez interakcji\n' +
        'print(smf.ols("czas_klatki_ms ~ I(obiekty - 5) * C(sprzet, Treatment(\'mocny\'))", df).fit().params)  # od 500\n\n' +
        'import seaborn as sns\nsns.lmplot(x="obiekty", y="czas_klatki_ms", hue="sprzet", data=df)  # osobna prosta dla każdej grupy',
      note: 'Dalej na danych z pierwszego fragmentu (`obiekty`, `slaby`, `czas_ms`). Gwiazdka w formule to oba czynniki i ich iloczyn. Współczynniki mają być te same co w `lstsq` powyżej (pierwszy wiersz to `Intercept`, interakcja ma nazwę z dwukropkiem). `Treatment(\'mocny\')` ustawia kategorię odniesienia.',
    },
  ],
  sql: [
    {
      title: 'Nachylenie każdej klasy sprzętu bez modelu',
      code: 'SELECT\n  klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny\n  COUNT(DISTINCT sesja_id) AS sesje,\n' +
        '  COVAR_POP(obiekty / 100, sredni_czas_klatki_ms) / VAR_POP(obiekty / 100) AS nachylenie_ms_na_100_obiektow\n' +
        "FROM `projekt.stacja.sesje`\nWHERE strefa = 'arena'\nGROUP BY klasa_sprzetu\nORDER BY klasa_sprzetu;",
      note: 'Nachylenie prostej w grupie = kowariancja / wariancja obiektów. Różnica dwóch takich nachyleń to współczynnik interakcji z modelu. `obiekty` to liczba obiektów w kadrze sesji, jak w lekcji 9.4.',
    },
    {
      title: 'Interakcja jako jawna kolumna w BigQuery ML',
      code: "CREATE OR REPLACE MODEL `projekt.stacja.model_interakcja`\nOPTIONS (model_type = 'LINEAR_REG', input_label_cols = ['sredni_czas_klatki_ms']) AS\nSELECT\n" +
        '  obiekty / 100 AS obiekty_setki,\n  IF(klasa_sprzetu = 0, 1, 0) AS slaby,\n  IF(klasa_sprzetu = 0, obiekty / 100, 0) AS obiekty_x_slaby,\n  sredni_czas_klatki_ms\n' +
        "FROM `projekt.stacja.sesje`\nWHERE strefa = 'arena' AND klasa_sprzetu IN (0, 2);  -- słaby i mocny; mocny to odniesienie\n\n" +
        'SELECT processed_input, weight\nFROM ML.WEIGHTS(MODEL `projekt.stacja.model_interakcja`);',
      note: 'BigQuery ML koduje kolumny tekstowe (STRING) sam jako kolumny 0/1, ale kolumnę liczbową `klasa_sprzetu` (0/1/2) potraktowałby jak liczbę, czyli jak w pułapce 1. Interakcję trzeba zbudować samemu: kolumna `obiekty_x_slaby` to obiekty × słaby. `ML.WEIGHTS` zwraca współczynniki, wiersz `__INTERCEPT__` to przesunięcie.',
    },
  ],
  links: [
    { label: 'Kategoria a kolejność', lessonId: '0.2' },
    { label: 'Test t Studenta: porównanie dwóch grup', lessonId: '8.B4' },
    { label: 'Analiza wariancji', lessonId: '8.D1' },
    { label: 'Interakcja czynników', lessonId: '8.D5' },
    { label: 'Regresja wieloraka', lessonId: '9.4' },
    { label: 'Różnica w różnicach jako współczynnik interakcji', lessonId: '11.8' },
    { label: 'Komu zmiana pomogła: efekty zróżnicowane', lessonId: '14.20' },
  ],
};
