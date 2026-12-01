// Lekcja 10.8 — ściąga: wzory słowne, symbole, PL–EN, Python (uruchomiony), SQL (BigQuery).
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { HOURLY_RHYTHM } from '../../world';
import { AFTER3, IMMEDIATE, MEAN_DELAY, SUM_HOURLY, completenessAfter } from './model';

const PY_COMPLETENESS = `import numpy as np

rytm = np.array([0.25, 0.15, 0.1, 0.08, 0.08, 0.1, 0.2, 0.35, 0.5, 0.6, 0.7, 0.8,
                 0.9, 0.95, 1.0, 1.1, 1.25, 1.45, 1.7, 1.95, 2.0, 1.7, 1.1, 0.55])

def kompletnosc(T, od_razu=0.85, opoznienie_h=24):
    """Część doby w bazie T godzin po jej końcu (ważona rytmem dobowym)."""
    wiek = T + 24 - (np.arange(24) + 0.5)          # wiek środka każdej godziny
    c = od_razu + (1 - od_razu) * (1 - np.exp(-wiek / opoznienie_h))
    return (rytm * c).sum() / rytm.sum()

for T in [0, 10, 34, 58]:
    print(T, round(kompletnosc(T), 4))
print(round(2813.8 / kompletnosc(10), 1))   # szacunek: obserwowane / kompletność`;

const PY_WINDOWS = `import pandas as pd

czas = pd.date_range("2026-01-09 00:00", "2026-01-19 09:00", freq="h")   # pt 00:00 … pn 09:00
df = pd.DataFrame({"czas": czas, "sesje": 100})
pelne = df[(df.czas >= df.czas.min().ceil("D")) & (df.czas < df.czas.max().floor("D"))]
dni = pelne.groupby(pelne.czas.dt.date).sesje.sum()
print(len(dni), dni.index.min(), dni.index.max())

dzien_zmiany = pd.Timestamp("2026-01-16")          # piątek wdrożenia
k = 1                                              # liczba pełnych tygodni
start = dzien_zmiany - pd.Timedelta(weeks=k)
przed = df[(df.czas >= start) & (df.czas < dzien_zmiany)]
print(przed.czas.dt.dayofweek.value_counts().sort_index().tolist())   # pn…nd: po 24 godziny`;

const PY_ZONE = `import pandas as pd

czas = pd.Series(pd.to_datetime(["2026-01-12 01:30", "2026-01-12 23:30"]))   # zapis w UTC
lokalnie = czas.dt.tz_localize("UTC").dt.tz_convert("America/New_York")
print([str(d) for d in czas.dt.date], [str(d) for d in lokalnie.dt.date])`;

const PY_HISTORY = `import pandas as pd

df = pd.DataFrame({
    "czas_zdarzenia": pd.to_datetime(["2026-01-11 10:00", "2026-01-11 20:00", "2026-01-11 22:00", "2026-01-12 09:00"]),
    "czas_przyjecia": pd.to_datetime(["2026-01-11 10:00", "2026-01-11 20:01", "2026-01-13 08:00", "2026-01-12 09:00"]),
})
T = 10                                                 # godziny po końcu doby
koniec_doby = df.czas_zdarzenia.dt.normalize() + pd.Timedelta(days=1)
df["na_czas"] = df.czas_przyjecia <= koniec_doby + pd.Timedelta(hours=T)
print(df.groupby(df.czas_zdarzenia.dt.date).na_czas.mean().round(3).tolist())`;

const PY_DST = `import pandas as pd

doba = pd.date_range("2026-10-25", "2026-10-26", freq="h", tz="Europe/Warsaw", inclusive="left")
print(len(doba))   # doba zmiany czasu na zimowy`;

const SQL_LOCAL = `SELECT
  DATE(czas_startu, "America/New_York") AS dzien_lokalny,   -- zamiast DATE(czas_startu), czyli doby UTC
  COUNT(DISTINCT sesja_id) AS sesje
FROM \`projekt.stacja.sesje\`
WHERE DATE(czas_startu, "America/New_York") < CURRENT_DATE("America/New_York")   -- tylko pełne dni
GROUP BY dzien_lokalny
ORDER BY dzien_lokalny;`;

const SQL_WEEKS = `SELECT
  DATE_TRUNC(DATE(czas_startu, "America/New_York"), WEEK(FRIDAY)) AS tydzien,   -- tygodnie od piątku wdrożenia
  COUNT(DISTINCT sesja_id) / 7 AS sesje_na_dobe
FROM \`projekt.stacja.sesje\`
WHERE DATE(czas_startu, "America/New_York") BETWEEN DATE "2026-01-09" AND DATE "2026-01-22"
GROUP BY tydzien
ORDER BY tydzien;`;

const SQL_COMPLETENESS = `SELECT
  dzien,
  COUNTIF(czas_przyjecia <= TIMESTAMP_ADD(TIMESTAMP(DATE_ADD(dzien, INTERVAL 1 DAY)), INTERVAL 10 HOUR))
    / COUNT(*) AS kompletnosc_10h
FROM (
  SELECT DATE(czas_startu) AS dzien, czas_przyjecia
  FROM \`projekt.stacja.sesje\`
)
WHERE dzien < DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY)   -- tylko dni, które już dawno są kompletne
GROUP BY dzien
ORDER BY dzien;`;

export const sheet: Sheet = {
  words: [
    { name: 'zmiana', formula: 'średnia w oknie porównania po / średnia w oknie przed − 1' },
    { name: 'przesunięcie od składu dni', formula: 'średnia rytmu tygodniowego w oknie po − średnia rytmu w oknie przed', note: 'Pełne tygodnie → 0.' },
    { name: 'szacunek całości', formula: 'obserwowane / kompletność', note: `Np. ${fmtFixed(AFTER3.values[2], 1)} / ${fmtNum(completenessAfter(10), 4)} ≈ ${fmtInt(AFTER3.values[2] / completenessAfter(10))} sesji niedzieli.` },
    { name: 'doba UTC dla graczy przesuniętych o kilka godzin', formula: 'część doby lokalnej przed granicą + część doby sąsiedniej po granicy', note: 'Udziały z profilu dobowego, nie z liczby godzin.' },
    { name: 'udział niepełnego dnia', formula: 'suma rytmu godzin, które już minęły / suma rytmu całej doby' },
  ],
  symbols: [
    { tex: '\\Delta = \\bar y_{\\text{po}} / \\bar y_{\\text{przed}} - 1', words: 'zmiana = średnia w oknie po / średnia w oknie przed − 1 (kreska nad y = średnia)' },
    { tex: '\\hat N = N_{\\text{obs}} / c(T)', words: 'szacunek liczby sesji = obserwowane / kompletność po T godzinach (daszek = szacunek)' },
    { tex: 'c(T) = 0{,}85 + 0{,}15\\,(1 - e^{-T/24})', words: `kompletność jednej godziny po T godzinach w modelu lekcji: ${fmtPct(IMMEDIATE)} od razu, reszta dochodzi z opóźnieniem średnio ${fmtInt(MEAN_DELAY)} h; e ≈ 2,718, a e do potęgi −T/24 maleje od 1 (T = 0) do 0 (długo po)` },
  ],
  english: [
    { pl: 'okno porównania', en: 'comparison window (analysis window)' },
    { pl: 'niepełny dzień', en: 'partial day' },
    { pl: 'pełny tydzień', en: 'full week' },
    { pl: 'dane spóźnione', en: 'late-arriving data' },
    { pl: 'kompletność danych', en: 'data completeness' },
    { pl: 'strefa czasowa', en: 'time zone' },
    { pl: 'czas UTC', en: 'UTC (Coordinated Universal Time)' },
    { pl: 'zmiana czasu', en: 'daylight saving time' },
    { pl: 'dzień wolny / święto', en: 'holiday' },
  ],
  python: [
    { title: 'Kompletność doby w modelu lekcji', code: PY_COMPLETENESS, note: 'Wydruk: kompletność 0,8889, 0,9268, 0,9731 i 0,9901 dla T równego 0, 10, 34 i 58 godzin, potem szacunek niedzieli 3036,1.' },
    { title: 'Pełne dni i pełne tygodnie (pandas)', code: PY_WINDOWS, note: 'Wydruk: 10 2026-01-09 2026-01-18 (niepełny poniedziałek odpada), potem [24, 24, 24, 24, 24, 24, 24].' },
    { title: 'Doba lokalna graczy zamiast doby UTC', code: PY_ZONE, note: 'Wydruk: [\'2026-01-12\', \'2026-01-12\'] [\'2026-01-11\', \'2026-01-12\'] — sesja z 1:30 UTC to jeszcze niedziela w Nowym Jorku.' },
    { title: 'Kompletność z historii: co dotarło w 10 h po końcu doby', code: PY_HISTORY, note: 'Wydruk: odsetki 0,667 (11 stycznia: jedna z trzech sesji dotarła za późno) i 1,0 (12 stycznia). Licz na dniach, które już są kompletne. Święta: pakiet holidays albo własna tabela dni wolnych dla każdego rynku.' },
    { title: 'Zmiana czasu: doba z 25 godzinami', code: PY_DST, note: `Wydruk: 25. Dodatkowa godzina to godzina nocna (ok. ${fmtPct(HOURLY_RHYTHM[2] / SUM_HOURLY, 1)} sesji doby); większy kłopot to przesunięcie profilu dobowego o godzinę w danych liczonych w UTC.` },
  ],
  sql: [
    { title: 'Sesje na dobę lokalną graczy, tylko pełne dni', code: SQL_LOCAL },
    { title: 'Pełne tygodnie zaczynane w dniu wdrożenia', code: SQL_WEEKS, note: 'Okno przed i okno po: po tyle samo pełnych tygodni.' },
    { title: 'Kompletność po 10 godzinach z historii', code: SQL_COMPLETENESS, note: 'Wymaga kolumny czas_przyjecia (kiedy wiersz trafił do bazy). Tabela partycjonowana po czasie przyjęcia (_PARTITIONTIME) a filtr po czasie zdarzenia: uważaj, żeby filtr partycji nie uciął spóźnionych wierszy.' },
  ],
  links: [
    { label: 'Rytm tygodniowy i dobowy, niepełny dzień', lessonId: '1.16' },
    { label: 'Utrata logów i obcięcie', lessonId: '5.12' },
    { label: 'Rozkład szeregu na składniki', lessonId: '10.1' },
    { label: 'Świat bez zmiany: prognoza', lessonId: '10.5' },
    { label: 'Lista zagrożeń przed/po', lessonId: '11.4' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Projekt wdrożenia', lessonId: '11.15' },
    { label: 'Jakość danych', lessonId: '12.11' },
  ],
};
