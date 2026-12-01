/**
 * Lekcja 0.2 — ściąga: wzory słowne, symbole, terminy PL–EN, karta działań (w uwagach), kod Python i SQL.
 * Kod Pythona uruchomiony w tej postaci (pandas 2.2, scipy 1.18); wyniki w uwagach są z tego uruchomienia
 * (dane przykładu są wpisane w sam kod). SQL sprawdzony pod składnię BigQuery, nieuruchamiany.
 */
import type { Sheet } from '../../engine/types';
import { KINDS, KIND_NAME, OPS, RULES } from './model';

const PY_TYPES = `import pandas as pd
from scipy.stats import circmean

sesje = pd.DataFrame({
    "czas_klatki_ms": [18.3, 22.0, 14.9, 25.1, 19.6],
    "awaria": [1, 0, 0, 1, 0],
    "strefa_startu": ["Hol", "Hol", "Arena", "Galeria", "Hol"],
    "jakosc_grafiki": ["wysoka", "niska", "ultra", "średnia", "wysoka"],
    "start": pd.to_datetime(["2026-03-14 20:13", "2026-03-14 20:40", "2026-03-14 21:02",
                             "2026-03-14 22:15", "2026-03-14 23:50"], utc=True),
    "koniec": pd.to_datetime(["2026-03-14 20:36", "2026-03-14 21:05", "2026-03-14 21:20",
                              "2026-03-14 22:31", "2026-03-15 00:20"], utc=True),
    "kat_deg": [350, 355, 0, 5, 10],
})
print(sesje.dtypes)

# porządkowa: kolejność poziomów zapisana wprost, bez udawania liczb
jakosc = pd.Categorical(sesje.jakosc_grafiki,
                        categories=["niska", "średnia", "wysoka", "ultra"], ordered=True)
print(jakosc.min(), "<", jakosc.max())

print(sesje.strefa_startu.mode().tolist())      # dominanta kategorii
print(sesje.awaria.mean())                       # odsetek sesji z awarią
print((sesje.koniec - sesje.start).dt.total_seconds().tolist())  # czas trwania, s
print(sesje.kat_deg.mean())                      # zwykła średnia kątów: błąd
print(round(circmean(sesje.kat_deg, high=360, low=0), 6) % 360)  # średnia strzałek`;

const SQL_AVG = `-- typy kolumn: FLOAT64 (czas klatki), INT64 (przycięcia), BOOL (awaria),
-- STRING (strefa), TIMESTAMP (start, koniec), INT64 (kąt w stopniach)
SELECT
  AVG(czas_klatki_ms) AS sredni_czas_klatki_ms,             -- ciągła: wolno
  COUNTIF(awaria) / COUNT(*) AS odsetek_awarii,             -- tak/nie: odsetek
  AVG(IF(awaria, 1, 0)) AS odsetek_awarii_2,                -- to samo inaczej
  APPROX_TOP_COUNT(strefa_startu, 1) AS dominanta_strefy,   -- kategoria: najczęstsza
  AVG(TIMESTAMP_DIFF(czas_konca, czas_startu, SECOND)) AS sredni_czas_trwania_s,
  MOD(CAST(ROUND(ATAN2(AVG(SIN(kierunek_patrzenia_deg * ACOS(-1) / 180)),
                       AVG(COS(kierunek_patrzenia_deg * ACOS(-1) / 180)))
                 * 180 / ACOS(-1)) AS INT64) + 360, 360) AS kierunek_sredni_deg
FROM \`projekt.stacja.sesje\`;`;

const SQL_ORDINAL = `-- porządkowa: zamiast AVG(kodu) — ile sesji w każdej klasie
SELECT
  klasa_sprzetu,
  COUNT(*) AS sesje,
  ROUND(COUNT(*) / SUM(COUNT(*)) OVER (), 3) AS udzial
FROM \`projekt.stacja.sesje\`
GROUP BY klasa_sprzetu
ORDER BY klasa_sprzetu;`;

/** Karta dozwolonych działań w jednym akapicie na rodzaj (pełne zapisy). */
const CARD_NOTE = KINDS.map((k) => `**${KIND_NAME[k]}**: ${RULES[k].map((r, i) => `${OPS[i]} ${r.full}`).join(', ')}`).join('\n\n');

export const sheet: Sheet = {
  words: [
    { name: 'sprawdzian przekodowania', formula: 'zapisz kolumnę inaczej, równie poprawnie → jeśli wynik działania zmienia znaczenie, działanie jest niedozwolone', note: 'Przykłady równie poprawnych zapisów: inne numery stref, inna strefa czasowa, inne miejsce „zera” kąta, sekundy zamiast milisekund.' },
    { name: 'średnia z kolumny tak/nie', formula: 'liczba „tak” / liczba wierszy = odsetek' },
    { name: 'czas trwania', formula: 'koniec − start', note: 'Różnica dwóch znaczników czasu jest zmienną ciągłą — wolno z nią wszystko.' },
    { name: 'średnia pozycja', formula: '(średnia z x, średnia z y, średnia z z)', note: 'Poprawny rachunek, ale punkt może wypaść tam, gdzie nikt nie stał.' },
    { name: 'kierunek średni', formula: 'dodaj strzałki o długości 1 jedna za drugą i odczytaj kierunek wypadkowej', note: 'Zwykła średnia kątów zależy od miejsca zera.' },
    { name: 'karta dozwolonych działań', formula: `${OPS.join(' · ')}`, note: CARD_NOTE },
  ],
  symbols: [
    { tex: '\\bar{x} = \\hat{p}', words: 'dla kolumny z zerami i jedynkami średnia (x z kreską) to oszacowanie odsetka (p z daszkiem): liczba jedynek / liczba wierszy' },
    {
      tex: '\\operatorname{atan2}\\left(\\overline{\\sin\\theta},\\ \\overline{\\cos\\theta}\\right)',
      words: 'kierunek średniej strzałki: θ (theta) to kąt; średnia z sinusów i średnia z cosinusów kątów to końcówka średniej strzałki, a atan2 odczytuje jej kierunek. Tylko do odczytu — metoda w lekcji 12.9',
    },
  ],
  english: [
    { pl: 'zmienna', en: 'variable' },
    { pl: 'rodzaj zmiennej', en: 'data type / level of measurement' },
    { pl: 'zmienna ciągła', en: 'continuous' },
    { pl: 'zliczenie', en: 'count' },
    { pl: 'zmienna tak/nie', en: 'binary' },
    { pl: 'zmienna kategoryczna', en: 'categorical (nominal)' },
    { pl: 'zmienna porządkowa', en: 'ordinal' },
    { pl: 'znacznik czasu', en: 'timestamp' },
    { pl: 'dane kołowe', en: 'circular data' },
    { pl: 'dominanta', en: 'mode' },
    { pl: 'odsetek', en: 'proportion' },
    { pl: 'sprawdzian przekodowania', en: "invariance check (Stevens' levels of measurement)" },
  ],
  python: [
    {
      title: 'Rodzaje kolumn w pandas',
      code: PY_TYPES,
      note: 'Wynik: jakość „niska < ultra”, dominanta strefy [\'Hol\'], odsetek awarii 0,4, czasy trwania od 960 do 1 800 s. Zwykła średnia kątów od 350° do 10° wychodzi 144° — kierunek prawie odwrotny; `circmean` daje 0°, czyli północ.',
    },
  ],
  sql: [
    { title: 'Działania dozwolone dla każdego rodzaju', code: SQL_AVG, note: '`APPROX_TOP_COUNT` zwraca tablicę par (wartość, liczba). Kąt średni: średnia z sinusów i cosinusów, potem `ATAN2` i przeliczenie na stopnie 0…359.' },
    { title: 'Zmienna porządkowa: rozkład zamiast średniej', code: SQL_ORDINAL },
  ],
  links: [
    { label: 'Najczęstsza wartość liczby ciągłej: koszyki i histogram', lessonId: '0.4' },
    { label: 'Wartość środkowa (mediana)', lessonId: '1.2' },
    { label: 'Odsetki w tabelach', lessonId: '1.12' },
    { label: 'Opis pozycji', lessonId: '1.15' },
    { label: 'Kierunki i pory doby', lessonId: '12.9' },
  ],
};
