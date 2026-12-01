import type { Sheet } from '../../engine/types';

const Y = `y = np.array([20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7,
              20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
              19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2,
              18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0])`;

const PY_PLACEBO = `import numpy as np

# dzienny średni czas klatki w Arenie, dni 0–55 (dzień 0 = poniedziałek); build 1.6 od dnia 35
${Y}

def przerwany_szereg(y, t0):
    """Skok i zmiana nachylenia z rytmem tygodnia (model z 11.7); błąd z poprawką „z r”."""
    t = np.arange(len(y))
    X = np.column_stack([np.ones(len(y)), t, t >= t0, np.where(t >= t0, t - t0, 0)]
                        + [t % 7 == d for d in range(1, 7)]).astype(float)
    b = np.linalg.lstsq(X, y, rcond=None)[0]
    e = y - X @ b
    df = len(y) - X.shape[1]
    se = np.sqrt(e @ e / df * np.linalg.inv(X.T @ X)[2, 2])
    r = (e[1:] @ e[:-1]) / (e @ e)
    se *= np.sqrt((1 + r) / (1 - r)) if r > 0 else 1
    return b[2], se

# te same dni dla każdej metryki: dopisz 'ladowanie' i 'sesje' z zapytania SQL
metryki = {'klatka': y}
for nazwa, szereg in metryki.items():
    s, se = przerwany_szereg(szereg, 35)
    wyrazny = abs(s) > 2 * se          # dla metryki placebo: wyraźny skok = sprawdzian zawodzi
    print(f"{nazwa}: skok {s:+.2f}, błąd {se:.2f}, wyraźny skok: {wyrazny}")`;

const PY_WINDOWS = `import itertools
import numpy as np
from scipy import stats

${Y}

def skok(y, t0):
    """Sam skok z rytmem tygodnia; połowa przedziału 95% z poprawką „z r”."""
    t = np.arange(len(y))
    X = np.column_stack([np.ones(len(y)), t, t >= t0] + [t % 7 == d for d in range(1, 7)]).astype(float)
    b = np.linalg.lstsq(X, y, rcond=None)[0]
    e = y - X @ b
    df = len(y) - X.shape[1]
    se = np.sqrt(e @ e / df * np.linalg.inv(X.T @ X)[2, 2])
    r = (e[1:] @ e[:-1]) / (e @ e)
    se *= np.sqrt((1 + r) / (1 - r)) if r > 0 else 1
    return b[2], stats.t.ppf(0.975, df) * se

for przed, po in itertools.product([14, 21, 28, 35], [7, 14, 21]):
    s, pol = skok(y[35 - przed:35 + po], przed)
    print(f"przed {przed:2d}, po {po:2d}: {s:+.2f} ± {pol:.2f}")`;

const PY_DOSE = `import numpy as np
from scipy import stats

dawka = np.array([0.10, 0.25, 0.50, 0.75, 1.00])        # odsetek sesji z buildem 1.7, tygodnie 1–5
zmiana = np.array([-0.15, -0.28, -0.62, -0.88, -1.21])  # zmiana średniej względem okresu przed [ms]
r = stats.linregress(dawka, zmiana)
t = stats.t.ppf(0.975, len(dawka) - 2)
print(f"nachylenie {r.slope:.2f} ms na 100% [{r.slope - t * r.stderr:.2f}; {r.slope + t * r.stderr:.2f}]")
print(f"przy 0% wdrożenia: {r.intercept:.2f} ms")`;

const PY_HIDDEN = `import numpy as np

skok, blad, mnoznik = -1.20, 0.30, 2.01
prog = abs(skok) - mnoznik * blad                 # obciążenie, przy którym przedział dotyka zera
for sila in [3, 1]:                               # ultra +3 ms, cecha +1 ms
    print(f"siła {sila} ms: udział musi się zmienić o {prog / sila * 100:.0f} punktów")

rr = 1.5                                          # wartość E dotyczy ilorazów (np. szans awarii)
print(f"wartość E = {rr + np.sqrt(rr * (rr - 1)):.2f}")`;

export const sheet: Sheet = {
  words: [
    { name: 'p fałszywej daty', formula: '(1 + liczba fałszywych dat ze skokiem co najmniej tak dużym) / (1 + liczba fałszywych dat)' },
    { name: 'efekt po grupie placebo', formula: 'skok w grupie ze zmianą − skok w grupie placebo', note: 'Gdy to samo inne zdarzenie dotknęło obu grup tak samo.' },
    { name: 'obciążenie od ukrytej cechy', formula: 'siła cechy × zmiana jej udziału między okresami' },
    { name: 'próg wywrócenia', formula: '|efekt| − mnożnik × błąd', note: 'Obciążenie większe od progu: przedział dotyka zera, wniosek upada.' },
    { name: 'nachylenie dawki', formula: '(efekt przy dawce 2 − efekt przy dawce 1) / (dawka 2 − dawka 1)' },
    { name: 'szansa, że co najmniej jeden z k niezależnych sprawdzianów zawiedzie z samego szumu', formula: '1 − 0,95 do potęgi k', note: 'Dla pięciu: 1 − 0,95⁵ = 23%.' },
  ],
  symbols: [
    { tex: 'b = \\gamma \\cdot \\delta', words: 'obciążenie = siła × nierównowaga' },
    { tex: '|\\hat\\tau| - z \\cdot \\mathrm{SE}', words: 'próg: |efekt| − mnożnik × błąd' },
    { tex: '\\Delta(d) = a + \\beta d', words: 'efekt przy dawce d = wartość przy zerowej dawce + nachylenie × dawka' },
  ],
  english: [
    { pl: 'sprawdzian wiarygodności', en: 'validity check (w literaturze też robustness / falsification check)' },
    { pl: 'metryka placebo', en: 'placebo metric (w literaturze też negative control outcome)' },
    { pl: 'grupa placebo', en: 'placebo group (w literaturze też negative control group)' },
    { pl: 'analiza wrażliwości', en: 'sensitivity analysis' },
    { pl: 'zależność dawka–efekt', en: 'dose–response relationship' },
    { pl: 'obciążenie przez pominiętą zmienną', en: 'omitted variable bias' },
    { pl: 'wartość E', en: 'E-value' },
  ],
  python: [
    { title: 'Metryki placebo: ten sam model na każdej kolumnie', code: PY_PLACEBO, note: 'Wydruk: skok −1,20, błąd 0,30, wyraźny skok: True. Dla Areny to sam efekt; metryki placebo powinny dać False. W statsmodels to samo z błędami Neweya–Westa: smf.ols(f"{m} ~ dzien + po + dni_od + C(dzien_tyg)", d).fit(cov_type="HAC", cov_kwds={"maxlags": 3}).' },
    { title: 'Siatka okien przed × po', code: PY_WINDOWS, note: 'Wydruk: 12 wierszy, skoki od −1,12 (okna 28 i 21 dni) do −1,40 (okna 14 i 7 dni); tylko ta ostatnia para ma przedział z zerem: −1,40 ± 1,53.' },
    { title: 'Dawka–efekt: prosta przez tygodnie wdrożenia', code: PY_DOSE, note: 'Wydruk: nachylenie −1,19 ms na 100% [−1,30; −1,07], przy 0% wdrożenia −0,01 ms.' },
    { title: 'Ukryta cecha i wartość E', code: PY_HIDDEN, note: 'Wydruk: 20 punktów dla 3 ms, 60 punktów dla 1 ms; wartość E = 2,37.' },
  ],
  sql: [
    {
      title: 'Szeregi placebo jednym zapytaniem',
      code: "SELECT\n  dzien,\n  strefa,\n  AVG(sredni_czas_klatki_ms) AS klatka_ms,\n  AVG(czas_ladowania_s) AS ladowanie_s,\n  COUNT(DISTINCT sesja_id) AS sesje\nFROM `projekt.stacja.sesje`\nWHERE strefa IN ('arena', 'hol')\nGROUP BY dzien, strefa\nORDER BY strefa, dzien;",
      note: 'Kolumna czas_ladowania_s nie należy do wspólnego schematu tabeli sesje; dopisana na potrzeby tego zapytania. Arena to grupa ze zmianą, Hol grupa placebo; ładowanie i liczba sesji to metryki placebo.',
    },
    {
      title: 'Dawka: odsetek sesji z nowym buildem w każdym tygodniu',
      code: "SELECT\n  DATE_TRUNC(dzien, WEEK(MONDAY)) AS tydzien,\n  COUNTIF(build = '1.7') / COUNT(*) AS dawka,\n  AVG(sredni_czas_klatki_ms) AS klatka_ms\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'taras'\nGROUP BY tydzien\nORDER BY tydzien;",
      note: 'Wiersz tabeli to sesja, więc COUNT(*) liczy sesje.',
    },
  ],
  links: [
    { label: 'Co najmniej raz', lessonId: '2.6' },
    { label: 'Wiele porównań', lessonId: '7.8' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Losowy przydział', lessonId: '11.3' },
    { label: 'Zagrożenia porównania przed/po', lessonId: '11.4' },
    { label: 'Test A/A w czasie', lessonId: '11.6' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Wdrożenie zaprojektowane pod wnioskowanie', lessonId: '11.15' },
    { label: 'Uczciwe zdanie w raporcie', lessonId: '11.17' },
    { label: 'Plan analizy zapisany z góry', lessonId: '13.2' },
  ],
};
