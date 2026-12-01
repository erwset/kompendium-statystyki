/**
 * Lekcja 0.3 — ściąga: wzory słowne, widok w symbolach, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (pandas); wyniki w uwagach pod kodem są z tego uruchomienia.
 * SQL sprawdzony pod składnię BigQuery (LOGICAL_OR, IF, IFNULL, USING), bez uruchamiania.
 * Nazwy tabel `projekt.stacja.…` to przykład.
 */
import type { Sheet } from '../../engine/types';
import { Z3 } from './model';

const pyCollapse = [
  'import pandas as pd',
  '',
  '# tabela próbek pozycji: jeden wiersz = jedna próbka (zapis co 10 s)',
  'probki = pd.DataFrame({',
  '    "uzytkownik": ["U1"] * 6 + ["U2"] * 4 + ["U3"] * 2,',
  '    "sesja": ["S1"] * 3 + ["S2"] * 3 + ["S3"] * 4 + ["S4"] * 2,',
  '    "strefa": ["hol", "arena", "arena", "hol", "taras", "hol",',
  '               "arena", "arena", "arena", "tunel", "galeria", "hol"],',
  '})',
  'print("odsetek próbek w Arenie:", round((probki.strefa == "arena").mean(), 3))',
  '',
  '# zwiń do sesji (reguła „któryś”), potem do graczy',
  'na_sesje = probki.groupby(["uzytkownik", "sesja"]).strefa.agg(lambda s: (s == "arena").any())',
  'na_graczy = na_sesje.groupby(level="uzytkownik").any()',
  'print("odsetek sesji w Arenie:", na_sesje.mean())',
  'print("odsetek graczy w Arenie:", round(na_graczy.mean(), 3), "n =", len(na_graczy))',
].join('\n');

const pyJoin = [
  'import pandas as pd',
  '',
  `sesje = pd.DataFrame({"sesja": ["S1", "S2", "S3"], "dlugosc_min": [${Z3.map((s) => s.min).join(', ')}]})`,
  'zdarzenia = pd.DataFrame({',
  `    "sesja": ${Z3.map((s, i) => `["S${i + 1}"] * ${s.events}`).join(' + ')},`,
  '    "typ": ["blad", "interakcja", "interakcja", "teleport"] + ["blad"] + ["interakcja"] * 9 + ["interakcja"],',
  '})',
  '',
  'zlaczone = sesje.merge(zdarzenia, on="sesja", validate="one_to_many")',
  'print("wierszy:", len(sesje), "->", len(zlaczone))',
  'print("SUM po złączeniu:", zlaczone.dlugosc_min.sum(), "zamiast", sesje.dlugosc_min.sum())',
  '',
  '# poprawnie: najpierw zwiń zdarzenia do sesji, potem złącz',
  'na_sesje_z = zdarzenia.groupby("sesja").size().rename("zdarzenia").reset_index()',
  'print("SUM po zwinięciu:", sesje.merge(na_sesje_z, on="sesja", validate="one_to_one").dlugosc_min.sum())',
  '',
  '# błędy na sesję: sesje bez wiersza „blad” dostają 0',
  'bledy = zdarzenia[zdarzenia.typ == "blad"].groupby("sesja").size()',
  'print("tylko sesje z błędem:", bledy.mean())',
  'print("wszystkie sesje:", round(bledy.reindex(sesje.sesja, fill_value=0).mean(), 3))',
].join('\n');

const sqlUsers = [
  'WITH na_sesje AS (',
  '  SELECT uzytkownik, sesja,',
  "         LOGICAL_OR(strefa = 'arena') AS byla_w_arenie",
  '  FROM `projekt.stacja.probki_pozycji`',
  '  GROUP BY uzytkownik, sesja',
  '),',
  'na_graczy AS (',
  '  SELECT uzytkownik, LOGICAL_OR(byla_w_arenie) AS byl_w_arenie',
  '  FROM na_sesje',
  '  GROUP BY uzytkownik',
  ')',
  'SELECT AVG(IF(byl_w_arenie, 1, 0)) AS odsetek_graczy,',
  '       COUNT(*) AS n',
  'FROM na_graczy',
].join('\n');

const sqlErrors = [
  'WITH bledy AS (',
  '  SELECT sesja, COUNT(*) AS bledy',
  '  FROM `projekt.stacja.zdarzenia`',
  "  WHERE typ = 'blad'",
  '  GROUP BY sesja',
  ')',
  'SELECT AVG(IFNULL(b.bledy, 0)) AS bledy_na_sesje,',
  '       COUNT(*) AS n',
  'FROM `projekt.stacja.sesje` AS s',
  'LEFT JOIN bledy AS b USING (sesja)',
].join('\n');

const sqlJoin = [
  'WITH zdarzenia_na_sesje AS (',
  '  SELECT sesja, COUNT(*) AS zdarzenia',
  '  FROM `projekt.stacja.zdarzenia`',
  '  GROUP BY sesja',
  ')',
  'SELECT SUM(s.dlugosc_min) AS laczny_czas_min,',
  '       SUM(IFNULL(z.zdarzenia, 0)) AS zdarzenia',
  'FROM `projekt.stacja.sesje` AS s',
  'LEFT JOIN zdarzenia_na_sesje AS z USING (sesja)',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'wiersze tabeli próbek', formula: 'łączny czas sesji / odstęp zapisu', note: 'Liczbę wierszy ustawia zapis, nie gracze: zapis dwa razy częstszy daje mniej więcej dwa razy więcej wierszy z tego samego ruchu.' },
    { name: 'odsetek jednostek z cechą', formula: 'jednostki z cechą / wszystkie jednostki', note: 'Liczony na tabeli zwiniętej do jednostki; n = liczba jednostek, nie wierszy.' },
    { name: 'jednostka „ma cechę”', formula: 'tak, jeśli ma ją choć jeden jej wiersz (reguła „któryś”)', note: 'Sesja była w Arenie, jeśli któraś jej próbka leży w Arenie; gracz — jeśli któraś jego sesja była.' },
    { name: 'udział jednostki w wierszach', formula: 'wiersze jednostki / wszystkie wiersze', note: 'Gracz z długimi sesjami ma duży udział w próbkach, a w graczach — taki sam jak każdy.' },
    { name: 'średnia na jednostkę z zerami', formula: 'suma po wszystkich jednostkach / liczba wszystkich jednostek', note: 'Jednostki bez wiersza w tabeli zdarzeń liczą się jako 0 (LEFT JOIN i IFNULL).' },
  ],
  symbols: [
    {
      tex: '\\hat{p} = \\frac{1}{n}\\sum_{j=1}^{n} \\max_{t} a_{jt}',
      words:
        'odsetek graczy w Arenie: a_jt to 1, gdy próbka t gracza j leży w Arenie, inaczej 0; max po t daje 1, jeśli gracz choć raz był w Arenie; suma po graczach j od 1 do n, podzielona przez n, to średnia z zer i jedynek. n = liczba graczy, nie wierszy',
    },
  ],
  english: [
    { pl: 'jednostka analizy', en: 'unit of analysis' },
    { pl: 'próbka (pomiaru)', en: 'sample point, record' },
    { pl: 'poziom szczegółowości tabeli', en: 'grain' },
    { pl: 'agregacja', en: 'aggregation' },
    { pl: 'złączenie powielające wiersze', en: 'join fan-out' },
    { pl: 'sesja', en: 'session' },
    { pl: 'zdarzenie z logu', en: 'logged event' },
  ],
  python: [
    { title: 'Zwijanie: próbki → sesje → gracze', code: pyCollapse, note: 'Wynik: odsetek próbek 0,417, sesji 0,5, graczy 0,667 przy n = 3. Trzy liczby z tych samych dwunastu wierszy.' },
    { title: 'Złączenie i brakujące zera', code: pyJoin, note: 'Wynik: 3 → 15 wierszy, suma 270 zamiast 60; po zwinięciu 60. Błędy: 1,0 na sesję wśród sesji z błędem, 0,667 po dopisaniu zera dla sesji bez błędu. `validate` zatrzyma złączenie, które powiela wiersze tam, gdzie nie powinno.' },
  ],
  sql: [
    { title: 'Odsetek graczy w Arenie (dwa GROUP BY)', code: sqlUsers, note: 'Pierwszy `GROUP BY` zwija próbki do sesji, drugi — sesje do graczy. `COUNT(*) AS n` to liczba graczy.' },
    { title: 'Średnia liczba błędów na sesję z zerami', code: sqlErrors, note: 'Zaczynamy od tabeli sesji, nie zdarzeń — inaczej sesje bez błędu znikają z mianownika.' },
    { title: 'Łączny czas bez powielania', code: sqlJoin, note: 'Zdarzenia zwinięte do sesji przed złączeniem: każda sesja jest w wyniku raz.' },
  ],
  links: [
    { label: 'Na jakim poziomie losować', lessonId: '5.6' },
    { label: 'Ile informacji niosą próbki z jednej sesji', lessonId: '5.8' },
    { label: 'Tasuj sesje, nie próbki', lessonId: '7.1' },
    { label: 'Średnia po próbkach, sesjach i użytkownikach', lessonId: '1.13' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
