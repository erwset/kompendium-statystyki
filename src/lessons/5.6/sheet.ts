/**
 * Lekcja 5.6 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy 2, pandas, ziarno 7); wyniki stoją w PY_RUN.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabele według karty §7:
 * `projekt.stacja.zdarzenia` (wiersz = zdarzenie: `sesja_id`, `czas`, `typ`) i
 * `projekt.stacja.sesje` (wiersz = sesja: `sesja_id`, `uzytkownik`, `czas_startu`).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { FUNNEL_CHANCE, P_MAIN, USER_PLAN } from './model';

/** Wynik uruchomienia kodu Python (ziarno 7). */
const PY_RUN = {
  full: [0.498, 5.0],
  zdarzenia: [0.062, 4.99],
  sesje: [0.473, 1.52],
  uzytkownicy: [0.521, 5.3],
  hash: { users: 211, funnel: 0.506, spu: 5.18 },
};

const KS = USER_PLAN.map((c) => c.k).join(', ');
const NS = USER_PLAN.map((c) => c.n).join(', ');
const [CG, CW, CT] = FUNNEL_CHANCE;

const PY_MAIN =
  'import numpy as np\n' +
  'import pandas as pd\n\n' +
  'rng = np.random.default_rng(7)\n' +
  `# ${fmtInt(USER_PLAN.reduce((a, c) => a + c.n, 0))} użytkowników o rozkładzie sesji jak w lekcji\n` +
  `k = np.repeat([${KS}], [${NS}])\n` +
  'sesje = pd.DataFrame({"uzytkownik": np.repeat(np.arange(len(k)), k)})\n' +
  'sesje["sesja"] = np.arange(len(sesje))\n' +
  'n = len(sesje)\n' +
  `g = rng.random(n) < ${CG}           # wejście do Galerii\n` +
  `w = g & (rng.random(n) < ${CW})     # potem do Warsztatu\n` +
  `t = w & (rng.random(n) < ${CT})     # potem zadanie\n` +
  'zdarzenia = pd.concat([\n' +
  '    sesje.assign(typ="interakcja").loc[sesje.index.repeat(60)],  # zwykłe zdarzenia\n' +
  '    sesje[g].assign(typ="wejscie_galeria"),\n' +
  '    sesje[w].assign(typ="wejscie_warsztat"),\n' +
  '    sesje[t].assign(typ="zadanie_ukonczone"),\n' +
  '], ignore_index=True)\n\n' +
  'def lejek(z):\n' +
  '    s = z.pivot_table(index="sesja", columns="typ", aggfunc="size", fill_value=0) > 0\n' +
  '    s = s.reindex(columns=["wejscie_galeria", "wejscie_warsztat"], fill_value=False)\n' +
  '    return round((s.wejscie_galeria & s.wejscie_warsztat).sum() / s.wejscie_galeria.sum(), 3)\n\n' +
  'def sesji_na_uzytkownika(z):\n' +
  '    return round(z.groupby("uzytkownik").sesja.nunique().mean(), 2)\n\n' +
  `wybrane_sesje = sesje.sesja.sample(frac=${P_MAIN}, random_state=7)\n` +
  `wybrani = pd.Series(np.arange(len(k))).sample(frac=${P_MAIN}, random_state=7)\n` +
  'proby = {\n' +
  `    "zdarzenia": zdarzenia.sample(frac=${P_MAIN}, random_state=7),\n` +
  '    "sesje": zdarzenia[zdarzenia.sesja.isin(wybrane_sesje)],\n' +
  '    "uzytkownicy": zdarzenia[zdarzenia.uzytkownik.isin(wybrani)],\n' +
  '}\n' +
  'print("pełne dane:", lejek(zdarzenia), sesji_na_uzytkownika(zdarzenia))\n' +
  'for nazwa, z in proby.items():\n' +
  '    print(nazwa, lejek(z), sesji_na_uzytkownika(z))';

const PY_HASH =
  'import hashlib\n\n' +
  `def w_probie(uzytkownik, sol="u2026", co_ile=${fmtInt(1 / P_MAIN)}):\n` +
  '    skrot = hashlib.sha256(f"{sol}:{uzytkownik}".encode()).digest()\n' +
  '    return int.from_bytes(skrot[:8], "big") % co_ile == 0\n\n' +
  'wybrani_skrotem = [u for u in range(len(k)) if w_probie(u)]\n' +
  'proba = zdarzenia[zdarzenia.uzytkownik.isin(wybrani_skrotem)]\n' +
  'print(len(wybrani_skrotem), lejek(proba), sesji_na_uzytkownika(proba))';

const MOD = fmtInt(1 / P_MAIN);
const hashOf = (col: string): string => `MOD(ABS(FARM_FINGERPRINT(CONCAT('u2026:', ${col}))), ${MOD}) = 0`;
const HASH = hashOf('uzytkownik');

const SQL_FUNNEL =
  `-- lejek z próby ${fmtPct(P_MAIN)} użytkowników (skrót identyfikatora), liczony na sesji\n` +
  '-- tabela zdarzeń nie ma kolumny uzytkownik: bierzemy ją z tabeli sesji\n' +
  'WITH na_sesje AS (\n' +
  '  SELECT\n' +
  '    sesja_id,\n' +
  "    LOGICAL_OR(z.typ = 'wejscie_galeria') AS galeria,\n" +
  "    LOGICAL_OR(z.typ = 'wejscie_warsztat') AS warsztat,\n" +
  "    LOGICAL_OR(z.typ = 'zadanie_ukonczone') AS zadanie\n" +
  '  FROM `projekt.stacja.zdarzenia` AS z\n' +
  '  JOIN `projekt.stacja.sesje` AS s USING (sesja_id)\n' +
  '  WHERE DATE(z.czas) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n' +
  `    AND ${hashOf('s.uzytkownik')}\n` +
  '  GROUP BY sesja_id\n' +
  ')\n' +
  'SELECT\n' +
  '  COUNTIF(galeria) AS sesje_z_galeria,\n' +
  '  SAFE_DIVIDE(COUNTIF(galeria AND warsztat), COUNTIF(galeria)) AS przejscie_do_warsztatu,\n' +
  '  SAFE_DIVIDE(COUNTIF(warsztat AND zadanie), COUNTIF(warsztat)) AS przejscie_do_zadania\n' +
  'FROM na_sesje;';

const SQL_USERS =
  '-- sesje na użytkownika i powroty następnego dnia z tej samej próby użytkowników\n' +
  'WITH dni AS (\n' +
  '  SELECT uzytkownik, DATE(czas_startu) AS dzien, COUNT(*) AS sesje\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  `  WHERE ${HASH}\n` +
  '  GROUP BY uzytkownik, dzien\n' +
  ')\n' +
  'SELECT\n' +
  '  d.dzien,\n' +
  '  COUNT(*) AS uzytkownicy,\n' +
  '  AVG(d.sesje) AS sesji_na_uzytkownika,\n' +
  '  COUNTIF(j.uzytkownik IS NOT NULL) / COUNT(*) AS powroty_nastepnego_dnia\n' +
  'FROM dni AS d\n' +
  'LEFT JOIN dni AS j\n' +
  '  ON j.uzytkownik = d.uzytkownik AND j.dzien = DATE_ADD(d.dzien, INTERVAL 1 DAY)\n' +
  'GROUP BY d.dzien\n' +
  'ORDER BY d.dzien;';

const r = (x: number, d: number): string => fmtFixed(x, d);

export const sheet: Sheet = {
  words: [
    {
      name: 'szansa, że łańcuch k zdarzeń jednej sesji przeżyje losowanie zdarzeń',
      formula: 'szansa zachowania do potęgi k',
      note: `Dwa zdarzenia przy ${fmtPct(P_MAIN)}: ${fmtNum(P_MAIN, 2)} × ${fmtNum(P_MAIN, 2)} = ${fmtNum(P_MAIN * P_MAIN, 3)}.`,
    },
    {
      name: 'pozorne przejście w lejku (próba zdarzeń)',
      formula: 'prawdziwe przejście × szansa zachowania',
      note: `W lekcji: ${fmtPct(CW)} × ${fmtNum(P_MAIN, 2)} = ${fmtPct(CW * P_MAIN)}. Dla łańcucha trzech zdarzeń — × szansa dwa razy.`,
    },
    { name: 'reguła wyboru poziomu', formula: 'poziom losowania ≥ poziom, na którym liczona jest metryka', note: 'Zdarzenie < sesja < użytkownik. Wybieraj najniższy poziom, który spełnia regułę dla każdej metryki raportu — wyższy daje większy rozrzut.' },
    {
      name: 'sesji na użytkownika z próby sesji',
      formula: 'sesje w próbie / użytkownicy z choć jedną sesją w próbie',
      note: `Zaniżone: użytkownik z k sesjami jest widoczny z szansą 1 − (1 − szansa) do potęgi k, a zostaje mu średnio k × szansa sesji.`,
    },
  ],
  symbols: [
    { tex: 'p', words: `szansa zachowania (np. ${fmtNum(P_MAIN, 2)} dla próby ${fmtPct(P_MAIN)})` },
    { tex: 'p^k', words: '„p do potęgi k”: p pomnożone przez siebie k razy — szansa, że przeżyje k niezależnie losowanych zdarzeń' },
    { tex: '1 - (1 - p)^k', words: 'szansa, że z k sesji użytkownika zostanie choć jedna' },
  ],
  english: [
    { pl: 'poziom losowania', en: 'sampling level' },
    { pl: 'jednostka losowania', en: 'sampling unit' },
    { pl: 'lejek', en: 'funnel' },
    { pl: 'powrót następnego dnia', en: 'next-day return (retention)' },
    { pl: 'próbkowanie przez skrót', en: 'hash-based sampling' },
  ],
  python: [
    {
      title: `Ten sam raport z trzech prób ${fmtPct(P_MAIN)} (pandas)`,
      code: PY_MAIN,
      note: `Wynik (lejek Galeria → Warsztat, sesje na użytkownika): pełne dane ${r(PY_RUN.full[0], 3)} i ${r(PY_RUN.full[1], 2)}; próba zdarzeń ${r(PY_RUN.zdarzenia[0], 3)} i ${r(PY_RUN.zdarzenia[1], 2)}; próba sesji ${r(PY_RUN.sesje[0], 3)} i ${r(PY_RUN.sesje[1], 2)}; próba użytkowników ${r(PY_RUN.uzytkownicy[0], 3)} i ${r(PY_RUN.uzytkownicy[1], 2)}. Kontrola lejka to \`pivot_table\` po \`sesja\` przed i po losowaniu. Sesje na użytkownika z próby zdarzeń wychodzą dobrze tylko dlatego, że każda sesja ma tu kilkadziesiąt zdarzeń.`,
    },
    {
      title: 'Losowanie użytkowników przez skrót',
      code: PY_HASH,
      note: `Dopisz pod poprzednim kodem. Wynik: ${fmtInt(PY_RUN.hash.users)} użytkowników, lejek ${r(PY_RUN.hash.funnel, 3)}, sesji na użytkownika ${r(PY_RUN.hash.spu, 2)}. Ta sama funkcja użyta w każdej tabeli wybiera tych samych użytkowników — bez zapamiętywania listy.`,
    },
  ],
  sql: [
    {
      title: 'Lejek z próby użytkowników',
      code: SQL_FUNNEL,
      note: `\`FARM_FINGERPRINT\` daje z identyfikatora i soli stałą liczbę; reszta z dzielenia przez ${MOD} równa 0 to ${fmtPct(P_MAIN)} użytkowników. Użyj tego samego wyrażenia w KAŻDEJ tabeli. \`LOGICAL_OR\` zbiera zdarzenia sesji w jeden wiersz na sesję.`,
    },
    {
      title: 'Sesje na użytkownika i powroty',
      code: SQL_USERS,
      note: 'Złączenie tabeli z samą sobą po użytkowniku i dniu następnym. Działa na próbie, bo próba zawiera wszystkie sesje wybranych użytkowników z obu dni. `/` w BigQuery daje liczbę zmiennoprzecinkową.',
    },
  ],
  links: [
    { label: 'Co jest jednym wierszem (jednostka i poziomy tabel)', lessonId: '0.3' },
    { label: 'Lejek jako łańcuch warunków', lessonId: '2.4' },
    { label: 'Próbkowanie procentowe i przez skrót', lessonId: '5.5' },
    { label: 'Grupowe i wielostopniowe: ile informacji w próbie grupami', lessonId: '5.8' },
    { label: 'Trajektoria z próbek', lessonId: '5.14' },
    { label: 'Podpróbka z dużej bazy', lessonId: '5.21' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
