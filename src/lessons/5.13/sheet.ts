/**
 * Lekcja 5.13 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, pandas 2, ziarno 13); wydruki w `note`.
 * SQL w składni BigQuery (przejrzany, nieuruchamiany), tabele według ustaleń spójności z karty autora:
 * `projekt.stacja.klatki` (sesja_id, czas, strefa, czas_klatki_ms) i `projekt.stacja.probki_pozycji`.
 */
import type { Sheet } from '../../engine/types';
import { DT_LIMIT, FREQ } from './model';
import { fHz, fLim } from './scene';

export const sheet: Sheet = {
  words: [
    { name: 'częstotliwość', formula: 'liczba pełnych cykli / liczba sekund (w hercach, Hz)' },
    { name: 'częstość próbkowania', formula: '1 / odstęp zapisu' },
    { name: 'obrót między próbkami', formula: 'częstotliwość × odstęp zapisu' },
    { name: 'pozorna częstotliwość', formula: 'częstotliwość − częstość próbkowania × (najbliższa liczba całkowita do wyniku: częstotliwość / częstość próbkowania)', note: 'Minus = ruch w przeciwną stronę. Przy obrocie: pozorny obrót na próbkę = obrót między próbkami − najbliższa liczba pełnych obrotów.' },
    { name: 'reguła Nyquista', formula: 'częstość próbkowania > 2 × najszybsza częstotliwość, czyli odstęp < 1 / (2 × częstotliwość)', note: `Karuzela ${fHz(FREQ)} Hz: odstęp < 1 / (2 × ${fHz(FREQ)}) = ${fLim(DT_LIMIT)} s. „Ponad”, nie „dokładnie” dwa razy.` },
    { name: 'zapis zagregowany', formula: 'dla każdego okna: średnia, maksimum (i liczba klatek) zamiast jednej próbki', note: 'Maksimum łapie krótkie szczyty; średnia mocno tłumi fałszywe rytmy.' },
  ],
  symbols: [
    { tex: 'f', words: 'częstotliwość (Hz): ile cykli na sekundę' },
    { tex: 'f_s', words: 'częstość próbkowania: ile próbek na sekundę' },
    { tex: '\\Delta t = 1 / f_s', words: 'odstęp zapisu = 1 / częstość próbkowania' },
    { tex: 'f_N = f_s / 2', words: 'częstotliwość Nyquista: połowa częstości próbkowania — najszybsza zmiana, którą zapis jeszcze odróżni' },
    { tex: 'f_{alias} = f - f_s \\cdot \\mathrm{round}(f / f_s)', words: 'pozorna częstotliwość = częstotliwość − częstość próbkowania × najbliższa całość z ich ilorazu' },
  ],
  english: [
    { pl: 'częstotliwość', en: 'frequency' },
    { pl: 'częstość próbkowania', en: 'sampling rate' },
    { pl: 'aliasing', en: 'aliasing' },
    { pl: 'reguła Nyquista', en: 'Nyquist(–Shannon) criterion' },
    { pl: 'zapis zagregowany', en: 'aggregated (windowed) logging' },
    { pl: 'filtr przed próbkowaniem', en: 'anti-aliasing filter' },
    { pl: 'widmo (część 10)', en: 'spectrum' },
  ],
  python: [
    {
      title: 'Pozorny obrót karuzeli z zapisu co 1 s',
      code:
        'import numpy as np\n\n' +
        'f = 0.9                       # częstotliwość karuzeli (obroty na sekundę)\n' +
        'dt = 1.0                      # odstęp zapisu (s)\n' +
        't = np.arange(0, 20, dt)      # chwile zapisu\n' +
        'ang = (360 * f * t) % 360     # zapisany kąt (°)\n' +
        'd = (np.diff(ang) + 180) % 360 - 180   # najkrótsza droga między próbkami (°)\n' +
        'print(np.round(d[:3], 1))              # pozorny obrót na próbkę\n' +
        'print(round(d.mean() / 360 / dt, 3))   # pozorna prędkość (obroty/s)\n' +
        'print("granica:", round(1 / (2 * f), 3), "s")',
      note: 'Wydruk: pozorny obrót −36° na każdą próbkę, pozorna prędkość −0,1 obrotu/s, granica 0,556 s (Python pisze kropkę dziesiętną). Przy dokładnie 180° ten wzór daje −180°, czyli drogę w lewo.',
    },
    {
      title: 'Pozorna częstotliwość dowolnego rytmu',
      code:
        'import numpy as np\n\n' +
        'def pozorna(f, fs):\n' +
        '    """Pozorna częstotliwość: f − fs × (najbliższa całość z f / fs)."""\n' +
        '    return f - fs * np.round(f / fs)\n\n' +
        'print(round(pozorna(0.9, 1.0), 3))       # karuzela, zapis co 1 s\n' +
        'print(round(pozorna(0.5, 1 / 1.5), 3))   # doczyt co 2 s, zapis co 1,5 s\n' +
        'print(round(pozorna(58 / 3, 2.0), 3))    # migotanie co 3 klatki, zapis co 0,5 s',
      note: 'Wydruk: −0,1, −0,167 i −0,667 Hz. Okres fałszywej fali = 1 / wynik bez znaku: 10 s, 6 s i 1,5 s.',
    },
    {
      title: 'Zapis zagregowany z gęstych danych (pandas)',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n\n' +
        'rng = np.random.default_rng(13)\n' +
        'sek = np.arange(1201) * 0.02                      # klatki co 0,02 s przez 24 s\n' +
        'u = np.abs(sek - 2 * np.round(sek / 2)) / 2       # miejsce w rytmie doczytu co 2 s\n' +
        'ksztalt = np.clip((0.25 - u) / 0.1, 0, 1)         # szczyt doczytu (0…1)\n' +
        'df = pd.DataFrame({\n' +
        '    "czas": pd.Timestamp("2026-11-01") + pd.to_timedelta(sek, unit="s"),\n' +
        '    "czas_klatki_ms": 18 + 6 * ksztalt + rng.normal(0, 0.5, sek.size),\n' +
        '})\n' +
        'okna = df.resample("1500ms", on="czas").czas_klatki_ms.agg(["mean", "max"])\n' +
        'print(okna.round(1).head(4))\n' +
        'print("punktowo co 1,5 s:", df.czas_klatki_ms.iloc[75::75].round(1).head(4).tolist())',
      note: 'Pierwsze cztery okna: średnie 19,7, 21,2, 21,2 i 19,5 ms; maksima 24,9, 25,0, 24,9 i 24,9 ms. Punktowo: 18,3, 18,0, 16,9 i 24,0 ms — szczyt widać tylko w co czwartej próbce.',
    },
  ],
  sql: [
    {
      title: 'Średnia i maksimum z każdej sekundy (z tabeli co klatkę)',
      code:
        'SELECT\n' +
        '  sesja_id,\n' +
        '  TIMESTAMP_TRUNC(czas, SECOND) AS sekunda,\n' +
        '  AVG(czas_klatki_ms) AS sredni_ms,\n' +
        '  MAX(czas_klatki_ms) AS max_ms,\n' +
        '  COUNT(*) AS klatek\n' +
        'FROM `projekt.stacja.klatki`\n' +
        "WHERE strefa = 'arena'\n" +
        'GROUP BY sesja_id, sekunda\n' +
        'ORDER BY sesja_id, sekunda;',
      note: 'Okno o innej długości, np. 1,5 s: TIMESTAMP_MILLIS(DIV(UNIX_MILLIS(czas), 1500) * 1500) zamiast TIMESTAMP_TRUNC (albo TIMESTAMP_BUCKET, gdy dostępny). Z tabeli już spróbkowanej punktowo aliasingu nie usuniemy — agregować trzeba dane gęste, przed zapisem.',
    },
    {
      title: 'Jak gęsty jest zapis pozycji (mediana odstępu w sesji)',
      code:
        'SELECT\n' +
        '  sesja_id,\n' +
        '  APPROX_QUANTILES(odstep_s, 2)[OFFSET(1)] AS mediana_odstepu_s\n' +
        'FROM (\n' +
        '  SELECT\n' +
        '    sesja_id,\n' +
        '    TIMESTAMP_DIFF(czas, LAG(czas) OVER (PARTITION BY sesja_id ORDER BY czas), MILLISECOND) / 1000 AS odstep_s\n' +
        '  FROM `projekt.stacja.probki_pozycji`\n' +
        ')\n' +
        'WHERE odstep_s IS NOT NULL\n' +
        'GROUP BY sesja_id;',
      note: 'Porównaj z regułą: odstęp musi być mniejszy niż 1 / (2 × najszybsza częstotliwość), którą chcesz zobaczyć.',
    },
  ],
  links: [
    { label: 'Opis danych w czasie (rytmy)', lessonId: '1.16' },
    { label: 'Próbkowanie systematyczne', lessonId: '5.4' },
    { label: 'Trajektoria z próbek', lessonId: '5.14' },
    { label: 'Co klatkę czy co czas', lessonId: '5.15' },
    { label: 'Próbkowanie okresowe a zdarzeniowe', lessonId: '5.16' },
    { label: 'Składniki szeregu (rytmy i okresy)', lessonId: '10.1' },
  ],
};
