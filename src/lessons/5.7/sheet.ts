/**
 * Lekcja 5.7 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, pandas 2, ziarno 7); wydruk w `note`.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany; tabela `projekt.stacja.sesje` według ustaleń spójności
 * (karta autora, rozdz. 7), nie `sessions` ze specyfikacji.
 */
import type { Sheet } from '../../engine/types';

const PY =
  'import numpy as np\n' +
  'import pandas as pd\n\n' +
  'rng = np.random.default_rng(7)\n' +
  'N = {"slaby": 2500, "sredni": 4500, "mocny": 3000}\n' +
  'srednia = {"slaby": 25, "sredni": 20, "mocny": 16}\n' +
  'odch = {"slaby": 8, "sredni": 3, "mocny": 1.5}\n' +
  'df = pd.concat([pd.DataFrame({"hw": h, "czas_ms": rng.normal(srednia[h], odch[h], n)})\n' +
  '                for h, n in N.items()], ignore_index=True)\n\n' +
  'W = df["hw"].value_counts(normalize=True)   # udział warstwy w populacji\n' +
  'S = pd.Series(odch)                          # odchylenia znane z góry (np. z poprzedniego tygodnia)\n' +
  'dokladny = 200 * W * S / (W * S).sum()       # przydział optymalny (Neymana)\n' +
  'alloc = dokladny.round().astype(int)\n' +
  'print(alloc.to_dict())\n\n' +
  'proba = pd.concat([df[df["hw"] == h].sample(n=alloc[h], random_state=1) for h in alloc.index])\n' +
  'g = proba.groupby("hw")["czas_ms"]\n' +
  'szacunek = (W * g.mean()).sum()\n' +
  'blad = np.sqrt((W**2 * g.var() / g.size()).sum())\n' +
  'print(round(szacunek, 2), round(blad, 3), round(proba["czas_ms"].mean(), 2))';

const SQL_DRAW =
  '-- losowanie warstwowe 105 / 71 / 24 sesji Areny z wczoraj (powtarzalne: skrót z solą)\n' +
  'SELECT sesja_id, klasa_sprzetu, sredni_czas_klatki_ms\n' +
  'FROM `projekt.stacja.sesje`\n' +
  "WHERE strefa = 'arena' AND dzien = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n" +
  'QUALIFY ROW_NUMBER() OVER (\n' +
  '  PARTITION BY klasa_sprzetu  -- 0 słaby, 1 średni, 2 mocny\n' +
  "  ORDER BY FARM_FINGERPRINT(CONCAT('w7:', CAST(sesja_id AS STRING)))\n" +
  ') <= CASE klasa_sprzetu WHEN 0 THEN 105 WHEN 1 THEN 71 ELSE 24 END;';

const SQL_ESTIMATE =
  'WITH udzialy AS (\n' +
  '  SELECT klasa_sprzetu, COUNT(*) / SUM(COUNT(*)) OVER () AS udzial\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  "  WHERE strefa = 'arena' AND dzien = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n" +
  '  GROUP BY klasa_sprzetu\n' +
  '),\n' +
  'warstwy AS (\n' +
  '  SELECT klasa_sprzetu, AVG(sredni_czas_klatki_ms) AS srednia,\n' +
  '         VAR_SAMP(sredni_czas_klatki_ms) AS wariancja, COUNT(*) AS n\n' +
  '  FROM `projekt.stacja.proba_warstwowa`  -- wynik zapytania wyżej\n' +
  '  GROUP BY klasa_sprzetu\n' +
  ')\n' +
  'SELECT SUM(u.udzial * w.srednia) AS szacunek_ms,\n' +
  '       SQRT(SUM(POW(u.udzial, 2) * w.wariancja / w.n)) AS blad_standardowy_ms\n' +
  'FROM warstwy AS w\n' +
  'JOIN udzialy AS u USING (klasa_sprzetu);';

const SQL_ALLOC =
  '-- przydział optymalny z odchyleń poprzedniego tygodnia (przed losowaniem)\n' +
  'WITH warstwy AS (\n' +
  '  SELECT klasa_sprzetu, COUNT(*) AS liczba, STDDEV_SAMP(sredni_czas_klatki_ms) AS odchylenie\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  "  WHERE strefa = 'arena'\n" +
  '    AND dzien BETWEEN DATE_SUB(CURRENT_DATE(), INTERVAL 8 DAY) AND DATE_SUB(CURRENT_DATE(), INTERVAL 2 DAY)\n' +
  '  GROUP BY klasa_sprzetu\n' +
  ')\n' +
  'SELECT klasa_sprzetu,\n' +
  '       200 * liczba * odchylenie / SUM(liczba * odchylenie) OVER () AS przydzial_dokladny\n' +
  'FROM warstwy\n' +
  'ORDER BY klasa_sprzetu;';

export const sheet: Sheet = {
  words: [
    { name: 'szacunek', formula: 'suma po warstwach (udział warstwy w populacji × średnia w warstwie)' },
    { name: 'błąd standardowy²', formula: 'suma po warstwach (udział² × odchylenie² / liczba w próbie warstwy)', note: 'bez poprawki na skończoną populację; przy próbie rzędu 2% całości poprawka nic nie zmienia' },
    { name: 'przydział proporcjonalny: liczba w warstwie', formula: 'liczebność próby × udział warstwy' },
    { name: 'przydział optymalny: liczba w warstwie', formula: 'liczebność próby × udział × odchylenie / suma (udział × odchylenie)', note: 'zaokrąglamy tak, żeby suma została równa liczebności próby' },
    { name: 'ile sesji prostej próby daje ten sam błąd', formula: 'odchylenie w całej populacji² / błąd standardowy²' },
  ],
  symbols: [
    { tex: 'h', words: 'numer warstwy' },
    { tex: 'W_h = N_h / N', words: 'udział warstwy = liczba sesji w warstwie / liczba wszystkich sesji' },
    { tex: '\\bar{y}_h', words: 'średnia w próbie z warstwy' },
    { tex: '\\bar{y}_{st} = \\sum_h W_h \\bar{y}_h', words: 'szacunek warstwowy = suma po warstwach (udział × średnia w warstwie)' },
    { tex: 'SE^2 = \\sum_h W_h^2 S_h^2 / n_h', words: 'błąd standardowy² = suma po warstwach (udział² × odchylenie² / liczba w próbie warstwy)' },
    { tex: 'n_h = n \\cdot W_h S_h / \\sum_k W_k S_k', words: 'przydział optymalny (Neymana)' },
    { tex: '\\sum', words: 'dodaj po wszystkich warstwach' },
  ],
  english: [
    { pl: 'warstwa', en: 'stratum (lm. strata)' },
    { pl: 'próbkowanie warstwowe', en: 'stratified sampling' },
    { pl: 'przydział proporcjonalny', en: 'proportional allocation' },
    { pl: 'przydział optymalny (Neymana)', en: 'optimal (Neyman) allocation' },
  ],
  python: [{
    title: 'Przydział Neymana, losowanie w warstwach, szacunek z udziałami',
    code: PY,
    note: 'Wydruk: przydział mocny 24, słaby 105, średni 71; potem szacunek z udziałami 19,87 ms, jego błąd standardowy 0,248 ms i zwykła średnia z próby 21,71 ms (przesunięta w górę, bo słabych jest w próbie za dużo). Populacja jest tu losowa, więc jej prawdziwa średnia nie wynosi dokładnie tyle, co w lekcji.',
  }],
  sql: [
    { title: 'Losowanie w warstwach (BigQuery)', code: SQL_DRAW, note: 'Sól „w7:” daje inną, ale powtarzalną próbę niż inne zapytania skracające po sesja_id.' },
    { title: 'Szacunek z udziałami i jego błąd standardowy', code: SQL_ESTIMATE },
    { title: 'Przydział optymalny z poprzedniego tygodnia', code: SQL_ALLOC },
  ],
  links: [
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Prosta próba losowa', lessonId: '5.3' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Monte Carlo: zmniejszanie rozrzutu', lessonId: '5.24' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
  ],
};
