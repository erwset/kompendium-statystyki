/**
 * Lekcja 5.15 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, pandas 2); wydruki w `note`.
 * SQL w składni BigQuery (przejrzany, nieuruchamiany); tabela `projekt.stacja.klatki` według ustaleń spójności,
 * z dodatkową kolumną `fps` (= 1000 / czas_klatki_ms) z tej lekcji.
 */
import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'czas w strefie', formula: 'suma czasów klatek w strefie', note: 'Nie: udział wierszy × długość sesji ani liczba wierszy / 60.' },
    { name: 'średnia ważona czasem', formula: 'suma (wartość × czas klatki) / suma czasów klatek', note: 'Przeciętna chwila gry. Średnia po wierszach to przeciętna klatka.' },
    { name: 'FPS sesji', formula: 'liczba klatek / czas sesji = 1 000 / średni czas klatki po wierszach', note: 'Nie średnia z kolumny fps.' },
    { name: 'wierszy na sekundę', formula: '1 000 / czas klatki w ms', note: 'Przy zapisie co klatkę to częstość próbkowania danego miejsca.' },
    { name: 'udział wierszy grupy', formula: '(czas grupy / czas klatki grupy) / suma tego samego po wszystkich grupach' },
  ],
  symbols: [
    { tex: '\\Delta t_i', words: 'czas trwania klatki numer i' },
    { tex: '\\bar{x}_{czas} = \\sum x_i \\Delta t_i / \\sum \\Delta t_i', words: 'średnia ważona czasem = suma (wartość × czas klatki) / suma czasów klatek' },
    { tex: 'FPS = n / \\sum \\Delta t_i', words: 'FPS sesji = liczba klatek / suma czasów klatek' },
  ],
  english: [
    { pl: 'zapis co klatkę', en: 'per-frame logging' },
    { pl: 'średnia ważona czasem', en: 'time-weighted average' },
    { pl: 'czas klatki', en: 'frame time' },
    { pl: 'liczba klatek na sekundę', en: 'frames per second (FPS)' },
    { pl: 'zapis co czas', en: 'fixed-interval logging' },
  ],
  python: [
    {
      title: 'Czas w strefach, dwie średnie i FPS (pandas)',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n\n' +
        'df = pd.DataFrame({\n' +
        '    "strefa": ["arena"] * 12000 + ["taras"] * 36000,\n' +
        '    "czas_klatki_ms": [20.0] * 12000 + [10.0] * 36000,\n' +
        '})\n' +
        'df["fps"] = 1000 / df.czas_klatki_ms\n\n' +
        'print(df.strefa.value_counts(normalize=True).to_dict())          # udział wierszy\n' +
        'print((df.groupby("strefa").czas_klatki_ms.sum() / 1000).to_dict())  # sekundy w strefach\n' +
        'print(df.czas_klatki_ms.mean())                                   # przeciętna klatka\n' +
        'print(np.average(df.czas_klatki_ms, weights=df.czas_klatki_ms))   # przeciętna chwila\n' +
        'print(df.fps.mean(), len(df) / (df.czas_klatki_ms.sum() / 1000))  # AVG(fps) i FPS sesji',
      note: 'Wydruk: udział wierszy taras 0,75, arena 0,25; sekundy arena 240, taras 360; 12,5 i 14,0 ms; 87,5 i 80,0 (Python pisze kropkę dziesiętną).',
    },
    {
      title: 'Udział wierszy według sprzętu',
      code:
        'import numpy as np\n\n' +
        'czas = np.array([0.25, 0.45, 0.30])     # udział czasu gry: słaby, średni, mocny\n' +
        'ms = np.array([25, 20, 16])             # czas klatki (ms)\n' +
        'wiersze = czas / ms\n' +
        'print(np.round(wiersze / wiersze.sum(), 3))   # udział wierszy',
      note: 'Wydruk: [0,195 0,439 0,366] — słaby sprzęt ma 19,5% wierszy przy 25% czasu gry.',
    },
  ],
  sql: [
    {
      title: 'Czas w strefach, czas klatki „na chwilę” i FPS',
      code:
        'SELECT\n' +
        '  strefa,\n' +
        '  SUM(czas_klatki_ms) / 1000 AS sekundy,\n' +
        '  COUNT(*) AS klatek,\n' +
        '  SUM(czas_klatki_ms * czas_klatki_ms) / SUM(czas_klatki_ms) AS czas_klatki_chwili_ms,\n' +
        '  1000 * COUNT(*) / SUM(czas_klatki_ms) AS fps\n' +
        'FROM `projekt.stacja.klatki`\n' +
        'WHERE sesja_id = @sesja\n' +
        'GROUP BY strefa;',
      note: 'COUNT(*) liczy klatki, SUM(czas_klatki_ms) liczy czas. Udział czasu strefy: sekundy / SUM(sekundy) OVER ().',
    },
    {
      title: 'Udział czasu gry według sprzętu w Arenie',
      code:
        'SELECT\n' +
        '  s.klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny\n' +
        '  COUNT(*) / SUM(COUNT(*)) OVER () AS udzial_wierszy,\n' +
        '  SUM(k.czas_klatki_ms) / SUM(SUM(k.czas_klatki_ms)) OVER () AS udzial_czasu\n' +
        'FROM `projekt.stacja.klatki` AS k\n' +
        'JOIN `projekt.stacja.sesje` AS s USING (sesja_id)\n' +
        "WHERE k.strefa = 'arena'\n" +
        'GROUP BY s.klasa_sprzetu\n' +
        'ORDER BY s.klasa_sprzetu;',
      note: 'Raportuj udzial_czasu; udzial_wierszy przechyla się ku mocnemu sprzętowi.',
    },
  ],
  links: [
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Częstość próbkowania', lessonId: '5.13' },
    { label: 'Próbkowanie okresowe a zdarzeniowe', lessonId: '5.16' },
    { label: 'FPS i czas klatki', lessonId: '12.8' },
  ],
};
