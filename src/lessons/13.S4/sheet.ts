/** Lekcja 13.S4 — ściąga: retencja z horyzontem, różnica w różnicach dla odsetków, Python (pandas) i SQL (BigQuery). */
import { fmtCount, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { D7_BASE, DEFAULT_CONFIG, trueD7 } from './model';

const A = trueD7('pc', true, DEFAULT_CONFIG), B = trueD7('vr', true, DEFAULT_CONFIG);
const EX = `(${fmtInt(A)} − ${fmtInt(D7_BASE.pc)}) − (${fmtInt(B)} − ${fmtInt(D7_BASE.vr)}) = ${fmtInt(A - D7_BASE.pc)} − ${fmtInt(B - D7_BASE.vr)} = ${fmtCount(A - D7_BASE.pc - B + D7_BASE.vr, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}`;

const PY_DID = `import numpy as np
import pandas as pd

rng = np.random.default_rng(4)
TAU = -7 / np.log(1 - 1 / 1.4)            # 5,59: do dnia 7 wraca D7
d7 = {('PC', 'przed'): .30, ('PC', 'po'): .36, ('VR', 'przed'): .24, ('VR', 'po'): .26}
czesci = []
for (platforma, okres), p in d7.items():
    n_tydz = 2000 if platforma == 'PC' else 1000
    for tydz in (range(-4, 0) if okres == 'przed' else range(0, 4)):
        pierwsza = 7 * tydz + np.arange(n_tydz) * 7 // n_tydz
        wroci = rng.random(n_tydz) < 1.4 * p
        czesci.append(pd.DataFrame({'platforma': platforma, 'okres': okres, 'pierwsza_sesja': pierwsza,
                                    'dni_do_powrotu': np.where(wroci, rng.exponential(TAU, n_tydz), np.inf)}))
gracze = pd.concat(czesci, ignore_index=True)

dzien_eksportu = 28
gracze['wrocil_do_dzis'] = gracze.dni_do_powrotu <= dzien_eksportu - gracze.pierwsza_sesja
print((100 * gracze.groupby(['platforma', 'okres']).wrocil_do_dzis.mean().unstack()).round(1))

g = gracze[gracze.pierwsza_sesja <= dzien_eksportu - 7].copy()      # dojrzali do D7
g['wrocil_7d'] = g.dni_do_powrotu <= 7
t = g.groupby(['platforma', 'okres']).wrocil_7d.mean().unstack()
n = g.groupby(['platforma', 'okres']).size().unstack()
d = (t.loc['PC', 'po'] - t.loc['PC', 'przed']) - (t.loc['VR', 'po'] - t.loc['VR', 'przed'])
se = np.sqrt((t * (1 - t) / n).sum().sum())
print(round(100 * d, 1), round(100 * 1.96 * se, 1))`;

const PY_KM = `import numpy as np

def km_wrocili(dni, wrocil, dzien):
    # Kaplan–Meier: gracz bez powrotu jest urwany w swoim wieku, nie liczy się jako niewracający
    s = 1.0
    for t in np.unique(dni[wrocil & (dni <= dzien)]):
        s *= 1 - np.sum((dni == t) & wrocil) / np.sum(dni >= t)
    return 1 - s

rng = np.random.default_rng(7)
TAU = -7 / np.log(1 - 1 / 1.4)
pierwsza = np.arange(8000) * 7 // 2000            # kohorty po: dni 0–27, eksport w dniu 28
wiek = 28 - pierwsza
powrot = np.where(rng.random(8000) < 1.4 * 0.36, rng.exponential(TAU, 8000), np.inf)
wrocil = powrot <= wiek                           # powrót widoczny w eksporcie
dni = np.where(wrocil, powrot, wiek)
dojrzali = wiek >= 7
print(round(100 * km_wrocili(dni, wrocil, 7), 1),
      round(100 * np.mean(wrocil[dojrzali] & (dni[dojrzali] <= 7)), 1),
      round(100 * np.mean(wrocil & (dni <= 7)), 1))`;

const SQL_D7 = `SELECT
  platforma,
  okres,
  COUNTIF(DATE_DIFF(druga_sesja, pierwsza_sesja, DAY) <= 7) / COUNT(*) AS d7,
  COUNT(*) AS n
FROM \`projekt.stacja.nowi_gracze\`
WHERE pierwsza_sesja <= DATE_SUB(@eksport, INTERVAL 7 DAY)
GROUP BY platforma, okres
ORDER BY platforma, okres;`;

const SQL_TRENDS = `SELECT
  DATE_TRUNC(pierwsza_sesja, WEEK(MONDAY)) AS tydzien,
  COUNTIF(platforma = 'PC' AND DATE_DIFF(druga_sesja, pierwsza_sesja, DAY) <= 7) / COUNTIF(platforma = 'PC')
    - COUNTIF(platforma = 'VR' AND DATE_DIFF(druga_sesja, pierwsza_sesja, DAY) <= 7) / COUNTIF(platforma = 'VR') AS roznica_pc_vr
FROM \`projekt.stacja.nowi_gracze\`
WHERE okres = 'przed'
  AND pierwsza_sesja <= DATE_SUB(@eksport, INTERVAL 7 DAY)
GROUP BY tydzien
ORDER BY tydzien;`;

export const sheet: Sheet = {
  words: [
    { name: 'retencja D7', formula: 'gracze, którzy wrócili w ciągu 7 dni / gracze z co najmniej 7 dniami obserwacji', note: 'Gracze bez pełnych 7 dni obserwacji nie wchodzą ani do licznika, ani do mianownika.' },
    { name: 'różnica w różnicach', formula: '(zmiana na platformie ze zmianą) − (zmiana na platformie bez zmiany)', note: `Przykład z lekcji (model): ${EX}.` },
    { name: 'błąd różnicy w różnicach (odsetki, niezależni gracze)', formula: '√(suma po czterech komórkach: odsetek × (1 − odsetek) / liczba graczy)', note: 'Połowa przedziału 95% = 1,96 × błąd.' },
    { name: 'PC bez samouczka', formula: 'VR po + (PC przed − VR przed)' },
    { name: 'kolejność studium', formula: 'cenzurowanie → horyzont i dojrzałość → co jeszcze się zmieniło → różnica w różnicach → równoległość i sprawdziany → wniosek' },
  ],
  symbols: [
    { tex: '\\hat\\tau = (\\hat p^{PC}_{po} - \\hat p^{PC}_{przed}) - (\\hat p^{VR}_{po} - \\hat p^{VR}_{przed})', words: 'efekt: zmiana odsetka na PC minus zmiana odsetka na VR; p z daszkiem = odsetek z danych' },
    { tex: 'SE = \\sqrt{\\sum_{k=1}^{4} \\hat p_k(1-\\hat p_k)/n_k}', words: 'błąd: pierwiastek z sumy po czterech komórkach k (platforma × okres) z odsetek × (1 − odsetek) / liczba graczy n' },
  ],
  english: [
    { pl: 'retencja D7', en: 'day-7 retention' },
    { pl: 'dojrzałość kohorty', en: 'cohort maturity' },
    { pl: 'cenzurowanie (prawostronne)', en: 'right censoring' },
    { pl: 'różnica w różnicach', en: 'difference-in-differences' },
    { pl: 'grupa placebo', en: 'placebo group' },
    { pl: 'założenie równoległych trendów', en: 'parallel trends assumption' },
  ],
  python: [
    { title: '„Wrócił do dziś”, D7 dojrzałych i różnica w różnicach', code: PY_DID,
      note: 'Wydruk: tabela „wrócił do dziś” (%) — PC: po 41,2, przed 42,4; VR: po 29,7, przed 33,3; potem różnica w różnicach 3,9 i połowa przedziału 95% 2,5 punktu procentowego (Python pisze liczby z kropką). Dojrzałość tu według reguły „co najmniej 7 dni” dla każdego gracza; lekcja bierze pełne tygodnie.' },
    { title: 'D7 z krzywej Kaplana–Meiera na wszystkich kohortach', code: PY_KM,
      note: 'Wydruk: 35,8 (Kaplan–Meier, wszyscy gracze), 36,1 (tylko dojrzali) i 32,8 (gracze bez powrotu liczeni jako niewracający — zaniżone). Z biblioteką: lifelines.KaplanMeierFitter().fit(dni, event_observed=wrocil), potem 1 − kmf.survival_function_at_times(7).' },
  ],
  sql: [
    { title: 'D7 na dojrzałych graczach (do różnicy w różnicach)', code: SQL_D7,
      note: 'Tabela `nowi_gracze`: wiersz = nowy gracz (uzytkownik, platforma, okres, pierwsza_sesja i druga_sesja jako DATE). druga_sesja = NULL dla niewracających — DATE_DIFF z NULL daje NULL, a COUNTIF liczy NULL jak fałsz, więc tacy gracze zostają w mianowniku.' },
    { title: 'Różnica PC − VR w tygodniach przed (równoległość)', code: SQL_TRENDS,
      note: 'Wynik jako ułamek; stała różnica tydzień po tygodniu nie przeczy założeniu równoległych trendów.' },
  ],
  links: [
    { label: 'Cenzurowanie', lessonId: '5.12' },
    { label: 'Przedział dla odsetka i różnicy', lessonId: '6.6' },
    { label: 'Test dwóch odsetków', lessonId: '8.B10' },
    { label: 'Krzywa Kaplana–Meiera', lessonId: '8.I1' },
    { label: 'Zagrożenia porównania przed/po', lessonId: '11.4' },
    { label: 'Test fałszywej daty', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Wyrównanie składu', lessonId: '11.11' },
    { label: 'Sprawdziany: grupa placebo', lessonId: '11.14' },
    { label: 'Skala pewności wniosku', lessonId: '11.17' },
    { label: 'Retencja i dojrzałość kohort', lessonId: '12.10' },
    { label: 'Raportowanie', lessonId: '13.3' },
  ],
};
