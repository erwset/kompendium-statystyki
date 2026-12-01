/** Lekcja 12.11 — ściąga (Python i SQL BigQuery). */
import type { Sheet } from '../../engine/types';

const PY_KOPIE = `import pandas as pd

df = pd.DataFrame({
    'zdarzenie_id': [1, 1, 2, 3, 3, 3, 4],
    'czas_serwera': pd.to_datetime([
        '2026-11-12 20:00:05', '2026-11-12 20:00:12', '2026-11-12 20:01:00',
        '2026-11-12 20:02:00', '2026-11-12 20:02:07', '2026-11-12 20:02:14',
        '2026-11-12 03:00:00']),
    'uzytkownik': ['ala', 'ala', 'bob', 'cyd', 'cyd', 'cyd', 'bot01'],
    'czy_test': [False, False, False, False, False, False, True],
})
print(len(df), len(df.drop_duplicates()))   # DISTINCT * nic nie usuwa: kopie mają inny czas serwera

df = df.sort_values('czas_serwera').drop_duplicates('zdarzenie_id', keep='first')
konta_testowe = {'tester07'}
df = df[~df.czy_test & ~df.uzytkownik.isin(konta_testowe)]
print(len(df))`;

const PY_BRAKI = `import numpy as np
import pandas as pd

rng = np.random.default_rng(1)
n = 10_000
sprzet = rng.choice([0, 1, 2], size=n, p=[0.25, 0.45, 0.30])   # 0 słaby, 1 średni, 2 mocny
czas = np.array([25.0, 20.0, 16.0])[sprzet] + rng.normal(0, 2, n)
pusty = rng.random(n) < np.array([0.30, 0.08, 0.02])[sprzet]
df = pd.DataFrame({'klasa_sprzetu': sprzet, 'czas_klatki_ms': np.where(pusty, np.nan, czas)})

print(round(df.czas_klatki_ms.isna().mean(), 3))                 # puste w całej kolumnie
print(df.groupby('klasa_sprzetu').czas_klatki_ms.apply(lambda s: round(s.isna().mean(), 3)).to_dict())
print(round(df.czas_klatki_ms.mean(), 2))                        # średnia z niepustych: za niska
udzial = df.klasa_sprzetu.value_counts(normalize=True).sort_index()
print(round((df.groupby('klasa_sprzetu').czas_klatki_ms.mean() * udzial).sum(), 2))   # w warstwach`;

const PY_ZEGARY = `import pandas as pd

df = pd.DataFrame({
    'czas_klienta': pd.to_datetime(['2026-11-12 20:00:00', '2026-11-12 22:01:00',
                                    '2026-11-12 18:30:00', '2026-11-12 19:59:30']),
    'czas_serwera': pd.to_datetime(['2026-11-12 20:00:02', '2026-11-12 20:01:03',
                                    '2026-11-12 18:30:01', '2026-11-12 20:00:01']),
})
rozjazd = df.czas_klienta - df.czas_serwera
print(rozjazd.abs().gt(pd.Timedelta('5min')).mean())   # odsetek z rozjazdem powyżej 5 min`;

const PY_WERSJE_SRM = `import numpy as np
from scipy import stats

udzial = 1 - (1 - 0.3) ** np.arange(1, 8)    # udział 1.7 w dniach 1–7 (dzień 1 = dzień wdrożenia)
print(udzial.round(2), round(udzial.mean(), 3))
print('efekt po dacie:', round(-2.0 * udzial.mean(), 2))

wynik = stats.chisquare([5200, 4800])        # oczekiwane: po połowie
print(round(wynik.statistic, 2), wynik.pvalue < 0.001)   # próg wstrzymania testu: 0,001`;

export const sheet: Sheet = {
  words: [
    { name: 'duplikaty', formula: 'wiersze − różne klucze' },
    { name: 'odsetek pustych w grupie', formula: 'puste w grupie / wiersze grupy' },
    { name: 'rozjazd zegara', formula: 'czas klienta − czas serwera', note: 'Do kolejności w sesji wystarczy czas klienta, do kalendarza i okien bierzemy czas serwera.' },
    { name: 'efekt widoczny po dacie', formula: 'efekt prawdziwy × średni udział nowej wersji' },
    { name: 'udział nowej wersji w n-tym dniu od wdrożenia (dzień wdrożenia = dzień 1)', formula: '1 − (1 − dzienne tempo aktualizacji)^n', note: 'W 1. dniu (dzień wdrożenia): 1 − 0,7 = 0,3 przy tempie 30% dziennie.' },
    { name: 'chi-kwadrat proporcji próby', formula: 'suma po grupach (zaobserwowane − oczekiwane)² / oczekiwane', note: 'Lekcja 5.23.' },
    { name: 'średnia w warstwach', formula: 'suma po klasach (udział klasy × średnia z niepustych w klasie)', note: 'Pomaga, gdy w obrębie klasy braki są przypadkowe.' },
  ],
  symbols: [
    { tex: '\\hat\\Delta = s \\cdot \\Delta', words: 'widoczny efekt (delta z daszkiem) = udział nowej wersji s razy prawdziwy efekt Δ (delta)' },
    { tex: 's_n = 1 - (1 - a)^{n}', words: 'udział nowej wersji w n-tym dniu, licząc dzień wdrożenia jako 1.; a — dzienne tempo aktualizacji' },
  ],
  english: [
    { pl: 'duplikat', en: 'duplicate record' },
    { pl: 'klucz deduplikacji', en: 'deduplication key (idempotency key)' },
    { pl: 'ruch testowy', en: 'bot and tester traffic (non-human traffic)' },
    { pl: 'czas klienta / czas serwera', en: 'client / server timestamp' },
    { pl: 'przesunięcie zegara', en: 'clock skew' },
    { pl: 'brak danych', en: 'missing value' },
    { pl: 'mieszanie wersji klienta', en: 'client version mixing' },
    { pl: 'lista kontrolna jakości danych', en: 'data quality checklist' },
  ],
  python: [
    { title: 'Kopie po kluczu i ruch testowy', code: PY_KOPIE, note: 'Wydruk: 7 7, potem 3 (zostają zdarzenia 1, 2 i 3, każde raz).' },
    { title: 'Braki w całości i w grupach', code: PY_BRAKI, note: 'Wydruk: `0.113`, `{0: 0.292, 1: 0.075, 2: 0.023}`, `19.64`, `20.01` — średnia z niepustych jest za niska, w warstwach wraca blisko prawdy (bez losowania 20,05 ms).' },
    { title: 'Rozjazd zegarów', code: PY_ZEGARY, note: 'Wydruk: `0.25` (jedno z czterech zdarzeń ma zegar przesunięty o dwie godziny).' },
    { title: 'Mieszanie wersji i proporcje próby', code: PY_WERSJE_SRM, note: 'Wydruk: `[0.3  0.51 0.66 0.76 0.83 0.88 0.92] 0.694`, `efekt po dacie: -1.39`, potem `16.0 True` (wartość p ok. 0,00006, poniżej progu 0,001).' },
  ],
  sql: [
    { title: 'Kopie: zostaje pierwsza wysyłka zdarzenia', code: "-- zakładamy kolumny zdarzenie_id, czas_klienta i czas_serwera (w ustaleniach tabela zdarzenia ma jedną kolumnę czas)\nSELECT *\nFROM `projekt.stacja.zdarzenia`\nWHERE TRUE\nQUALIFY ROW_NUMBER() OVER (PARTITION BY zdarzenie_id ORDER BY czas_serwera) = 1;", note: 'BigQuery wymaga przy QUALIFY klauzuli WHERE, GROUP BY albo HAVING — stąd WHERE TRUE.' },
    { title: 'Wiersze, sesje i kopie bez ruchu testowego', code: "-- zakładamy kolumnę czy_test i tabelę konta_testowe(uzytkownik)\nSELECT\n  COUNT(*) AS wiersze,\n  COUNT(DISTINCT sesja_id) AS sesje,\n  COUNT(*) - COUNT(DISTINCT sesja_id) AS kopie\nFROM `projekt.stacja.sesje`\nWHERE NOT czy_test\n  AND uzytkownik NOT IN (SELECT uzytkownik FROM `projekt.stacja.konta_testowe`);" },
    { title: 'Odsetek zdarzeń z rozjazdem zegara', code: "-- zakładamy kolumny czas_klienta i czas_serwera (w ustaleniach tabela zdarzenia ma jedną kolumnę czas)\nSELECT\n  COUNTIF(ABS(TIMESTAMP_DIFF(czas_klienta, czas_serwera, MINUTE)) > 5) / COUNT(*) AS odsetek_rozjazdu\nFROM `projekt.stacja.zdarzenia`;" },
    { title: 'Braki w grupach sprzętu', code: "SELECT\n  klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny\n  COUNTIF(sredni_czas_klatki_ms IS NULL) / COUNT(*) AS odsetek_pustych\nFROM `projekt.stacja.sesje`\nGROUP BY klasa_sprzetu\nORDER BY klasa_sprzetu;", note: 'COUNT(*) liczy też wiersze z NULL — o to chodzi w mianowniku.' },
    { title: 'Wersja z rekordu zamiast daty wdrożenia', code: "-- źle: okres z kalendarza\nSELECT IF(DATE(czas_startu) >= DATE '2026-11-12', 'po', 'przed') AS okres, AVG(sredni_czas_klatki_ms) AS czas_ms\nFROM `projekt.stacja.sesje`\nGROUP BY okres;\n\n-- lepiej: wersja zapisana w rekordzie, porównana w tych samych dniach i w tej samej klasie sprzętu\nSELECT dzien, klasa_sprzetu, build, AVG(sredni_czas_klatki_ms) AS czas_ms, COUNT(DISTINCT sesja_id) AS sesje\nFROM `projekt.stacja.sesje`\nWHERE dzien BETWEEN DATE '2026-11-12' AND DATE '2026-11-18'\nGROUP BY dzien, klasa_sprzetu, build\nORDER BY dzien, klasa_sprzetu, build;", note: 'Data wdrożenia jest tylko przykładem. Wersja z rekordu usuwa rozcieńczenie, ale gracze sami wybierają moment aktualizacji (szybciej aktywniejsi i ci z mocniejszym sprzętem), więc samo GROUP BY build mieszałoby efekt buildu ze składem sprzętu i okresem. Różnice „wersja 1.7 minus stara wersja” w każdym dniu i klasie uśrednij potem z wagami liczby sesji.' },
  ],
  links: [
    { label: 'Co jest jednym wierszem', lessonId: '0.3' },
    { label: 'Wykres pudełkowy i wartości odstające', lessonId: '1.6' },
    { label: 'Obciążenia doboru (utrata logów przy awarii)', lessonId: '5.12' },
    { label: 'Czy próba jest reprezentatywna (niezgodność proporcji próby)', lessonId: '5.23' },
    { label: 'Duplikaty udają skupienie', lessonId: '8.H2' },
    { label: 'Higiena okien czasowych (dane spóźnione)', lessonId: '10.8' },
    { label: 'Lista zagrożeń porównania przed/po (niepełne przyjęcie)', lessonId: '11.4' },
    { label: 'Plan analizy przed spojrzeniem w dane', lessonId: '13.2' },
    { label: 'Dlaczego brakuje danych', lessonId: '14.4' },
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' },
  ],
};
