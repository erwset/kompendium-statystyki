/**
 * Lekcja 5.12 — ściąga. Python uruchomiony w tej postaci (numpy 2, pandas 2, ziarno 12); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Nazwy tabel polskie według ustaleń spójności:
 * `projekt.stacja.sesje` (+ `czas_konca` TIMESTAMP, NULL dla trwającej sesji) i `projekt.stacja.logowania`
 * (serwer logowania — wszystkie sesje) zamiast `sessions` / `auth_log` ze specyfikacji.
 */
import type { Sheet } from '../../engine/types';

const PY_LOSS =
  'import numpy as np\n' +
  'import pandas as pd\n\n' +
  'rng = np.random.default_rng(12)\n' +
  'n = 10_000\n' +
  'pelne = pd.DataFrame({"klasa_sprzetu": rng.choice([0, 1, 2], n, p=[0.25, 0.45, 0.30])})  # 0 słaby, 1 średni, 2 mocny\n' +
  'pelne["awaria"] = rng.random(n) < np.array([0.27, 0.14, 0.07])[pelne["klasa_sprzetu"]]\n' +
  '# utrata logów: 80% sesji z awarią nie dociera do telemetrii\n' +
  'tabela = pelne[~(pelne["awaria"] & (rng.random(n) < 0.8))]\n' +
  'print(round(pelne["awaria"].mean() * 100, 2), round(tabela["awaria"].mean() * 100, 2))\n\n' +
  '# skład sprzętu: tabela a źródło pełne (cecha znana dla wszystkich)\n' +
  'oba = pd.concat([pelne.assign(zrodlo="pelne"), tabela.assign(zrodlo="tabela")])\n' +
  'print(pd.crosstab(oba["klasa_sprzetu"], oba["zrodlo"], normalize="columns").round(3))';

const PY_CENSOR =
  'import numpy as np\n' +
  'import pandas as pd\n\n' +
  'rng = np.random.default_rng(12)\n' +
  'n = 10_000\n' +
  'eksport = pd.Timestamp("2026-11-20 13:00")\n' +
  'df = pd.DataFrame({"dlugosc_min": 12 * np.exp(0.9 * rng.standard_normal(n))})\n' +
  'df["czas_startu"] = eksport - pd.to_timedelta(rng.uniform(0, 60, n), unit="min")  # premiera 60 min przed eksportem\n' +
  'koniec = df["czas_startu"] + pd.to_timedelta(df["dlugosc_min"], unit="min")\n' +
  'df["czas_konca"] = koniec.where(koniec <= eksport)  # NaT = sesja trwa w chwili eksportu\n\n' +
  'df["cenzurowana"] = df["czas_konca"].isna()\n' +
  'df["dlugosc_obs_min"] = (df["czas_konca"].fillna(eksport) - df["czas_startu"]).dt.total_seconds() / 60\n' +
  'print(round(df["cenzurowana"].mean() * 100, 1))\n' +
  'print(round(df["dlugosc_min"].mean(), 1), round(df["dlugosc_obs_min"].mean(), 1),\n' +
  '      round(df.loc[~df["cenzurowana"], "dlugosc_min"].mean(), 1))\n\n' +
  '# paradoks inspekcji: 1440 chwil trafia w sesję z szansą proporcjonalną do długości\n' +
  'd = df["dlugosc_min"].to_numpy()\n' +
  'trafione = rng.choice(d, size=1440, p=d / d.sum())\n' +
  'print(round(trafione.mean(), 1), round(np.average(trafione, weights=1 / trafione), 1))';

const SQL_LOSS =
  '-- kontrola utraty logów: starty z serwera logowania a sesje, które dotarły do telemetrii\n' +
  'SELECT\n' +
  '  l.dzien,\n' +
  '  COUNT(*) AS starty_z_serwera,\n' +
  '  COUNTIF(s.sesja_id IS NOT NULL) AS z_telemetrii,\n' +
  '  COUNTIF(s.sesja_id IS NOT NULL) / COUNT(*) AS odsetek_w_telemetrii\n' +
  'FROM `projekt.stacja.logowania` AS l\n' +
  'LEFT JOIN `projekt.stacja.sesje` AS s USING (sesja_id)\n' +
  'GROUP BY l.dzien\n' +
  'ORDER BY l.dzien;';

const SQL_CENSOR =
  '-- cenzurowanie: trwające sesje dostają długość do chwili eksportu i znacznik\n' +
  'SELECT\n' +
  '  sesja_id,\n' +
  '  TIMESTAMP_DIFF(IFNULL(czas_konca, @eksport), czas_startu, SECOND) / 60 AS dlugosc_do_eksportu_min,\n' +
  '  czas_konca IS NULL AS cenzurowana\n' +
  'FROM `projekt.stacja.sesje`\n' +
  'WHERE czas_startu < @eksport;';

export const sheet: Sheet = {
  words: [
    { name: 'odsetek po utracie logów', formula: 'awarie zachowane / (sesje bez awarii + awarie zachowane)' },
    { name: 'średnia widziana przez losową chwilę', formula: 'suma kwadratów długości / suma długości', note: 'zawsze co najmniej zwykła średnia' },
    { name: 'obraz w tabeli', formula: 'prawda przefiltrowana przez szansę trafienia do tabeli, zależną od mierzonej cechy' },
    { name: 'przesunięcie', formula: 'obraz − prawda', note: 'nie maleje, gdy danych przybywa' },
  ],
  symbols: [
    { tex: 'P(R = 1 \\mid Y)', words: 'szansa, że rekord jest w tabeli (R = 1), gdy cecha ma wartość Y' },
    { tex: 'P(R = 1 \\mid Y) \\text{ zależy od } Y', words: 'obciążenie doboru: ta szansa zmienia się razem z mierzoną cechą' },
  ],
  english: [
    { pl: 'obciążenie doboru', en: 'selection bias' },
    { pl: 'przeżywalność', en: 'survivorship bias' },
    { pl: 'samodobór', en: 'self-selection' },
    { pl: 'utrata logów przy awarii', en: 'crash log loss' },
    { pl: 'obcięcie', en: 'truncation' },
    { pl: 'cenzurowanie', en: 'censoring' },
    { pl: 'paradoks inspekcji', en: 'inspection paradox' },
    { pl: 'próba wygodna', en: 'convenience sample' },
  ],
  python: [
    { title: 'Utrata logów i skład tabeli wobec źródła pełnego (pd.crosstab)', code: PY_LOSS, note: 'Wydruk (liczby zapisane tu z przecinkiem): awarie 14,98% naprawdę i 3,49% w tabeli; udziały sprzętu w źródle pełnym 0,246 / 0,446 / 0,307, w tabeli 0,219 / 0,450 / 0,331. Słabego sprzętu (najwięcej awarii) jest w tabeli za mało.' },
    { title: 'Flaga cenzurowania i waga dla inspekcji', code: PY_CENSOR, note: 'Wydruk (z przecinkiem): 27,8% uciętych; średnio 18,2 min naprawdę, 13,0 min z cenzurowaniem, 12,1 min z obcięciem; 40,1 min z 1 440 chwil i 18,1 min po wadze 1 / długość.' },
  ],
  sql: [
    { title: 'Kontrola utraty logów (BigQuery)', code: SQL_LOSS, note: 'Serwer logowania widzi każdą sesję; spadek odsetka w dniach z awariami zdradza utratę logów.' },
    { title: 'Cenzurowanie przy eksporcie (BigQuery)', code: SQL_CENSOR, note: '@eksport to parametr zapytania (TIMESTAMP chwili eksportu).' },
  ],
  links: [
    { label: 'Obciążenie doboru', lessonId: '2.4' },
    { label: 'Paradoks inspekcji', lessonId: '2.15' },
    { label: 'Populacja i operat', lessonId: '5.1' },
    { label: 'Błąd losowy a obciążenie', lessonId: '5.2' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Czy próba jest reprezentatywna', lessonId: '5.23' },
    { label: 'Diagramy przyczynowe (dobór jako ścieżka)', lessonId: '11.5' },
    { label: 'Zachowanie w sesji: krzywa przeżycia', lessonId: '12.10' },
    { label: 'Jakość danych', lessonId: '12.11' },
  ],
};
