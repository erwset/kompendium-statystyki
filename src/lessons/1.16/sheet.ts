/**
 * Lekcja 1.16 — ściąga: wzory słowne, symbole, terminy PL–EN, Python (pandas) i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona wstawia liczby z tych samych stałych co lekcja (rytm, poziom, skok, okna, współczynnik) i przy
 * obecnych stałych jest dokładnie tym, co uruchomiono; wyniki w uwagach liczone w TypeScripcie tymi samymi
 * funkcjami co lekcja. SQL przejrzany pod składnię BigQuery, nieuruchamiany: tabela `projekt.stacja.sesje`
 * (`czas_startu` TIMESTAMP, `czas_klatki_ms` FLOAT64, `strefa`) jak w lekcjach 1.12–1.14. Bez C#.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { HOURLY_RHYTHM, WEEKLY_PATTERN } from '../../world';
import {
  ALPHA_DEMO,
  DAYS,
  EXAMPLE_DAY,
  EXPECTED,
  HOURLY_DAYS,
  HOURS,
  LEVEL,
  LOW_HOUR,
  PEAK_HOUR,
  SHARE_90,
  SESSIONS_PER_HOUR,
  STEP_AT,
  STEP_SIZE,
  WEEK,
  WINDOW_DEMO,
  WINDOW_GOOD,
  daysTo90,
  futurePoints,
  hourlyTruth,
  smoothEW,
  smoothMA,
} from './model';

const py = (x: number): string => String(x);
const pyList = (xs: readonly number[]): string => `[${xs.map(py).join(', ')}]`;
const BEFORE = STEP_AT - 1;
const AFTER = STEP_AT + WINDOW_GOOD - 1;
const MA7 = smoothMA(EXPECTED, WINDOW_GOOD);
const MA7C = smoothMA(EXPECTED, WINDOW_GOOD, 'centered');
const FUT = futurePoints(WINDOW_GOOD, 'centered');
const C0 = STEP_AT - FUT - 1;
const EW = smoothEW(EXPECTED, ALPHA_DEMO);

/** Mały przykład z tabeli sesji (trzy dni po dwie sesje). */
const SESS = {
  start: ['2026-11-09 08:10', '2026-11-09 20:05', '2026-11-10 19:40', '2026-11-10 21:15', '2026-11-11 07:55', '2026-11-11 20:30'],
  ms: [18.9, 21.2, 20.4, 20.8, 19.1, 20.6],
};
const SESS_DAYS = [0, 2, 4].map((i) => (SESS.ms[i] + SESS.ms[i + 1]) / 2);

const HOURLY_SPLIT = 12;

export const sheet: Sheet = {
  words: [
    { name: 'średnia krocząca', formula: 'suma wartości z ostatnich k punktów / k', note: `Liczona od nowa dla każdego punktu. Okno ${fmtInt(WINDOW_DEMO)} dni dla soboty z lekcji: (czwartek + piątek + sobota) / ${fmtInt(WINDOW_DEMO)}.` },
    { name: 'okno, które usuwa rytm', formula: `pełny okres rytmu (${fmtInt(WEEK)} dni, ${fmtInt(HOURS)} godziny) albo jego wielokrotność`, note: 'Wtedy każda faza rytmu jest w oknie tyle samo razy, a rytm sumuje się w okresie do zera.' },
    { name: 'wygładzanie wykładnicze', formula: 'wygładzona dziś = współczynnik × pomiar dziś + (1 − współczynnik) × wygładzona wczoraj', note: 'Start: wygładzona w pierwszym punkcie = pierwszy pomiar.' },
    { name: `dni do ${fmtInt(SHARE_90 * 100)}% zmiany`, formula: `logarytm z ${fmtNum(1 - SHARE_90, 2)} / logarytm z (1 − współczynnik)`, note: `Przy współczynniku ${fmtNum(ALPHA_DEMO, 2)}: ${fmtNum(daysTo90(ALPHA_DEMO), 1)}.` },
    { name: 'profil dobowy dla godziny h', formula: 'średnia ze wszystkich pomiarów o godzinie h', note: 'Najlepiej z pełnych tygodni — wtedy rytm tygodnia się znosi.' },
  ],
  symbols: [
    { tex: '\\bar{x}_t^{(k)} = \\frac{1}{k}\\sum_{j=0}^{k-1} x_{t-j}', words: 'średnia krocząca w chwili t z k ostatnich punktów: x z kreską to średnia, x z indeksem t − j to pomiar sprzed j kroków, znak sumy dodaje k ostatnich pomiarów' },
    { tex: 's_t = \\alpha x_t + (1-\\alpha)\\, s_{t-1}', words: 'wygładzanie wykładnicze: s to wartość wygładzona, x — pomiar, α (alfa) — współczynnik wygładzania, t — bieżący punkt, t − 1 — poprzedni' },
  ],
  english: [
    { pl: 'szereg czasowy', en: 'time series' },
    { pl: 'średnia krocząca', en: 'moving average (rolling mean)' },
    { pl: 'okno', en: 'window' },
    { pl: 'okno wsteczne / wyśrodkowane', en: 'trailing / centered window' },
    { pl: 'wygładzanie wykładnicze', en: 'exponential smoothing (EWMA)' },
    { pl: 'współczynnik wygładzania', en: 'smoothing factor (alpha)' },
    { pl: 'rytm tygodniowy / dobowy', en: 'weekly / daily seasonality' },
    { pl: 'profil dobowy', en: 'daily profile' },
  ],
  python: [
    {
      title: 'Średnia krocząca, mediana krocząca i wygładzanie wykładnicze (pandas)',
      code:
        'import pandas as pd\n\n' +
        `# część przewidywalna z lekcji: ${fmtInt(DAYS / WEEK)} tygodni od poniedziałku, rytm tygodnia, skok od dnia ${STEP_AT}\n` +
        `rytm = ${pyList(WEEKLY_PATTERN)}\n` +
        `dni = pd.date_range("2026-09-07", periods=${DAYS}, freq="D")\n` +
        `s = pd.Series([${py(LEVEL)} + rytm[d % ${WEEK}] + (${py(STEP_SIZE)} if d >= ${STEP_AT} else 0) for d in range(${DAYS})], index=dni)\n\n` +
        `ma7 = s.rolling(${WINDOW_GOOD}).mean()                     # okno wsteczne\n` +
        `ma7c = s.rolling(${WINDOW_GOOD}, center=True).mean()       # okno wyśrodkowane\n` +
        `med7 = s.rolling(${WINDOW_GOOD}).median()                  # mediana krocząca\n` +
        `ew = s.ewm(alpha=${py(ALPHA_DEMO)}, adjust=False).mean()    # wzór z lekcji\n\n` +
        `print(round(s.rolling(${WINDOW_DEMO}).mean().iloc[${EXAMPLE_DAY}], 2))         # okno ${WINDOW_DEMO}, sobota\n` +
        `print(ma7.iloc[[${BEFORE}, ${AFTER}]].round(2).tolist())            # poziom przed i po\n` +
        `print(ma7c.iloc[${C0}:${C0 + 3}].round(2).tolist())               # wyśrodkowane spada przed wdrożeniem\n` +
        `print(round(ew.iloc[${STEP_AT}], 2))`,
      note: `Wynik: ${fmtFixed(smoothMA(EXPECTED, WINDOW_DEMO)[EXAMPLE_DAY], 2)}; poziomy ${fmtFixed(MA7[BEFORE], 2)} i ${fmtFixed(MA7[AFTER], 2)}; okno wyśrodkowane ${[0, 1, 2].map((j) => fmtFixed(MA7C[C0 + j], 2)).join(', ')} — spada już od dnia ${fmtInt(C0 + 1)}; wykładnicze w dniu ${fmtInt(STEP_AT)}: ${fmtFixed(EW[STEP_AT], 2)} (pandas pisze liczby z kropką). Bez \`adjust=False\` pandas liczy wagi inaczej i początek szeregu wychodzi inny niż w lekcji.`,
    },
    {
      title: `Profil dobowy i średnia krocząca z ${fmtInt(HOURS)} godzin`,
      code:
        'import pandas as pd\n\n' +
        `# ${HOURLY_DAYS} dni liczby sesji co godzinę: ${py(SESSIONS_PER_HOUR)} na godzinę razy rytm doby (bez losowania)\n` +
        `rytm_doby = ${pyList(HOURLY_RHYTHM.slice(0, HOURLY_SPLIT)).slice(0, -1)},\n             ${pyList(HOURLY_RHYTHM.slice(HOURLY_SPLIT)).slice(1)}\n` +
        `sredni = sum(rytm_doby) / ${HOURS}\n` +
        `df = pd.DataFrame({"czas": pd.date_range("2026-11-02", periods=${HOURLY_DAYS} * ${HOURS}, freq="h")})\n` +
        `df["sesje"] = [${py(SESSIONS_PER_HOUR)} * rytm_doby[t.hour] / sredni for t in df.czas]\n\n` +
        'profil = df.groupby(df.czas.dt.hour).sesje.mean()\n' +
        `print(profil.loc[[${LOW_HOUR}, ${PEAK_HOUR}]].round(1).tolist())\n` +
        `print(df.sesje.rolling(${HOURS}).mean().iloc[${HOURS - 1}:].round(1).unique())`,
      note: `Wynik: ${fmtFixed(hourlyTruth(LOW_HOUR), 1)} i ${fmtFixed(hourlyTruth(PEAK_HOUR), 1)} sesji na godzinę; średnia krocząca z ${fmtInt(HOURS)} godzin wszędzie równa ${fmtFixed(SESSIONS_PER_HOUR, 1)} — okno równe dobie usuwa rytm doby. Na prawdziwych danych zamiast listy weź kolumnę z liczbą sesji w godzinie.`,
    },
    {
      title: 'Z tabeli sesji do szeregu dziennego',
      code:
        'import pandas as pd\n\n' +
        'sesje = pd.DataFrame({\n' +
        `    "czas_startu": pd.to_datetime([${SESS.start.map((x) => `"${x}"`).join(', ')}]),\n` +
        `    "czas_klatki_ms": ${pyList(SESS.ms)},\n` +
        '})\n' +
        'dzienne = sesje.resample("D", on="czas_startu").czas_klatki_ms.mean()\n' +
        'print(dzienne.round(2).tolist())',
      note: `Wynik: ${SESS_DAYS.map((x) => fmtFixed(x, 2)).join('; ')}. Dzień bez sesji dostaje pustą wartość (\`NaN\`), a nie znika — dzięki temu \`rolling(7)\` liczy naprawdę 7 dni kalendarza.`,
    },
  ],
  sql: [
    {
      title: `Średnia krocząca z ${fmtInt(WINDOW_GOOD)} dni`,
      code:
        'WITH dni AS (\n' +
        '  SELECT DATE(czas_startu) AS dzien,\n' +
        '         AVG(czas_klatki_ms) AS sr_czas\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'arena'\n" +
        '    AND DATE(czas_startu) < CURRENT_DATE()   -- bez dzisiejszego, niepełnego dnia\n' +
        '  GROUP BY dzien\n' +
        ')\n' +
        'SELECT dzien, sr_czas,\n' +
        '       AVG(sr_czas) OVER okno AS srednia_7_dni,\n' +
        '       COUNT(*) OVER okno AS dni_w_oknie\n' +
        'FROM dni\n' +
        `WINDOW okno AS (ORDER BY UNIX_DATE(dzien) RANGE BETWEEN ${WINDOW_GOOD - 1} PRECEDING AND CURRENT ROW)\n` +
        'ORDER BY dzien;',
      note: `\`RANGE\` na numerze dnia (\`UNIX_DATE\`) bierze ${fmtInt(WINDOW_GOOD)} dni kalendarza, nawet gdy któregoś dnia brakuje w danych; \`ROWS BETWEEN ${WINDOW_GOOD - 1} PRECEDING AND CURRENT ROW\` wziąłby ${fmtInt(WINDOW_GOOD)} wierszy i przy dziurze sięgnąłby dalej wstecz. Pokazuj tylko wiersze z \`dni_w_oknie = ${WINDOW_GOOD}\`. Wygładzanie wykładnicze w SQL jest niewygodne — licz je w Pythonie.`,
    },
    {
      title: 'Profil dobowy: średnia liczba sesji w każdej godzinie',
      code:
        'SELECT EXTRACT(HOUR FROM czas_startu AT TIME ZONE "Europe/Warsaw") AS godzina,\n' +
        "       COUNT(*) / (DATE_DIFF(DATE '2026-11-15', DATE '2026-11-02', DAY) + 1) AS sesje_na_godzine\n" +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE DATE(czas_startu, \"Europe/Warsaw\") BETWEEN DATE '2026-11-02' AND DATE '2026-11-15'\n" +
        'GROUP BY godzina\n' +
        'ORDER BY godzina;',
      note: `${fmtInt(HOURLY_DAYS)} dni od poniedziałku do niedzieli to dwa pełne tygodnie. Dzielimy przez liczbę dni okresu, a nie przez liczbę dni z sesją o tej godzinie — godzina bez sesji ma liczyć się jako zero. Bez strefy czasowej godziny byłyby w UTC.`,
    },
  ],
  links: [
    { label: 'Histogram i szum', lessonId: '0.4' },
    { label: 'Miary odporne: mediana zamiast średniej', lessonId: '1.3' },
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Czy zmiana po wdrożeniu jest prawdziwa', lessonId: '7.1' },
    { label: 'Składniki szeregu czasowego', lessonId: '10.1' },
    { label: 'Opóźnienie wygładzania', lessonId: '10.3' },
    { label: 'Anomalie w szeregach', lessonId: '10.6' },
    { label: 'Punkt zmiany', lessonId: '10.7' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Efekt wdrożenia z niepewnością', lessonId: '11.7' },
  ],
};
