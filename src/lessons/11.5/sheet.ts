import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { MEM_EFFECT, MEM_MOVE, MEM_OLD } from './model';

const memNew = MEM_OLD - MEM_MOVE;

const PY_LAYERS = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
n = 1200
klasa = rng.choice(3, n, p=[0.25, 0.45, 0.30])           # 0 słaby, 1 średni, 2 mocny
wysokie = rng.random(n) < np.array([0.2, 0.5, 0.8])[klasa]
czas = np.array([25, 20, 16])[klasa] + 2 * wysokie + rng.normal(0, 2, n)
df = pd.DataFrame({'klasa_sprzetu': klasa, 'cienie': np.where(wysokie, 'wysokie', 'niskie'), 'czas_klatki': czas})

naiwnie = df.groupby('cienie').czas_klatki.mean()
print('bez kontroli:', round(naiwnie['wysokie'] - naiwnie['niskie'], 2))
roznice = df.groupby(['klasa_sprzetu', 'cienie']).czas_klatki.mean().unstack().diff(axis=1)['wysokie']
udzialy = df.klasa_sprzetu.value_counts(normalize=True).sort_index()
print('po kontroli:', round((roznice * udzialy).sum(), 2))`;

const PY_MEDIATOR = `import numpy as np

rng = np.random.default_rng(7)
n = 1000
nowy = np.repeat([0, 1], n // 2)
pamiec = 4.0 - 1.0 * nowy + rng.normal(0, 0.5, n)        # GB
czas = 12 + 2 * pamiec + rng.normal(0, 1.5, n)            # ms

calkowity = czas[nowy == 1].mean() - czas[nowy == 0].mean()
X = np.column_stack([np.ones(n), nowy, pamiec])         # to samo: ols('czas ~ nowy + pamiec') w statsmodels
bezposredni = np.linalg.lstsq(X, czas, rcond=None)[0][1]
print('efekt całkowity:', round(calkowity, 2))
print('efekt bezpośredni (pamięć ustalona):', round(bezposredni, 2))`;

const PY_COLLIDER = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
n = 2000
df = pd.DataFrame({'czas_ladowania': rng.normal(6, 1.5, n), 'czas_klatki': rng.normal(20, 3, n)})
df['zgloszenie'] = (df.czas_ladowania > 8) | (df.czas_klatki > 24)

print('wszystkie:', round(df.czas_ladowania.corr(df.czas_klatki), 2))
zg = df[df.zgloszenie]
print('tylko zgłoszone:', round(zg.czas_ladowania.corr(zg.czas_klatki), 2), 'z', len(zg), 'sesji')`;

const PY_GRAPH = `import networkx as nx

g = nx.DiGraph([('sprzęt', 'cienie'), ('sprzęt', 'klatka'), ('cienie', 'klatka')])
wspolne_przyczyny = [z for z in g if g.has_edge(z, 'cienie') and g.has_edge(z, 'klatka')]
print('kontroluj:', wspolne_przyczyny)`;

const SQL_LAYERS = `-- kontrola sprzętu: różnica w każdej warstwie, potem średnia ważona liczbą sesji
WITH warstwy AS (
  SELECT
    klasa_sprzetu,                                        -- 0 słaby, 1 średni, 2 mocny
    AVG(IF(cienie = 'wysokie', sredni_czas_klatki_ms, NULL))
      - AVG(IF(cienie = 'niskie', sredni_czas_klatki_ms, NULL)) AS roznica,
    COUNT(DISTINCT sesja_id) AS n
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
  GROUP BY klasa_sprzetu
)
SELECT SUM(roznica * n) / SUM(n) AS efekt_po_kontroli_ms
FROM warstwy;`;

const SQL_COLLIDER = `-- korelacja we wszystkich sesjach i wśród zgłoszonych
SELECT
  CORR(czas_ladowania_s, sredni_czas_klatki_ms) AS korelacja_wszystkie,
  CORR(IF(zgloszenie, czas_ladowania_s, NULL), IF(zgloszenie, sredni_czas_klatki_ms, NULL)) AS korelacja_zgloszone
FROM \`projekt.stacja.sesje\`;`;

export const sheet: Sheet = {
  words: [
    { name: 'efekt po kontroli zmiennej zakłócającej', formula: 'suma po warstwach (udział warstwy × różnica w warstwie)', note: 'Udział warstwy liczony ze wszystkich sesji, a nie tylko z sesji ze zmianą.' },
    { name: 'efekt całkowity', formula: 'efekt bezpośredni + efekt przez pośrednika' },
    { name: 'efekt przez pośrednika', formula: 'wpływ zmiany na pośrednika × wpływ pośrednika na wynik',
      note: `Świat 2: (${fmtFixed(memNew, 1)} − ${fmtFixed(MEM_OLD, 1)}) × ${fmtNum(MEM_EFFECT)} = ${fmtFixed((memNew - MEM_OLD) * MEM_EFFECT, 1)} ms.` },
    { name: 'reguła dla zmiennej zakłócającej (wspólnej przyczyny)', formula: 'kontroluj' },
    { name: 'reguła dla pośrednika', formula: 'nie kontroluj, gdy pytasz o efekt całkowity' },
    { name: 'reguła dla zderzaka (wspólnego skutku)', formula: 'nie kontroluj i nie filtruj', note: 'Zmienne zmierzone po zmianie są podejrzane z zasady.' },
  ],
  symbols: [
    { tex: 'X \\leftarrow Z \\to Y', words: 'Z wpływa na X i na Y: Z to zmienna zakłócająca' },
    { tex: 'X \\to M \\to Y', words: 'X działa na Y przez M: M to pośrednik' },
    { tex: 'X \\to C \\leftarrow Y', words: 'X i Y wpływają na C: C to zderzak' },
    { tex: 'E[Y \\mid X, Z]', words: 'średni wynik przy ustalonym Z, czyli kontrola zmiennej Z' },
  ],
  english: [
    { pl: 'diagram przyczynowy', en: 'causal diagram (DAG, directed acyclic graph)' },
    { pl: 'zmienna zakłócająca', en: 'confounder' },
    { pl: 'pośrednik', en: 'mediator' },
    { pl: 'zderzak', en: 'collider' },
    { pl: 'kontrolowanie zmiennej', en: 'adjusting / conditioning on a variable' },
    { pl: 'efekt całkowity / bezpośredni', en: 'total / direct effect' },
  ],
  python: [
    { title: 'Świat 1: różnica bez kontroli i po kontroli sprzętu', code: PY_LAYERS, note: 'Wydruk: `bez kontroli: -1.02` i `po kontroli: 2.01`. Model z warstwami w statsmodels: ols(\'czas_klatki ~ cienie + C(klasa_sprzetu)\', df).fit().' },
    { title: 'Świat 2: efekt całkowity i bezpośredni', code: PY_MEDIATOR, note: 'Wydruk: `efekt całkowity: -1.84` i `efekt bezpośredni (pamięć ustalona): 0.09`.' },
    { title: 'Świat 3: korelacja we wszystkich i wśród zgłoszonych', code: PY_COLLIDER, note: 'Wydruk: `wszystkie: 0.01` i `tylko zgłoszone: -0.61 z 339 sesji`.' },
    { title: 'Diagram jako kod', code: PY_GRAPH, note: 'Wydruk: kontroluj: [\'sprzęt\']. Pełniejsze narzędzie: biblioteka dowhy, CausalModel(data, treatment, outcome, graph=...).' },
  ],
  sql: [
    { title: 'Kontrola sprzętu w warstwach', code: SQL_LAYERS, note: 'Kolumna cienie (STRING: \'wysokie\' / \'niskie\') to przykład spoza wspólnego schematu tabeli sesje.' },
    { title: 'Korelacja we wszystkich i wśród zgłoszonych', code: SQL_COLLIDER, note: 'Kolumny czas_ladowania_s i zgloszenie (BOOL) to przykład spoza wspólnego schematu. CORR pomija wiersze z NULL, więc IF(zgloszenie, …, NULL) działa jak filtr.' },
  ],
  links: [
    { label: 'Efekt składu', lessonId: '1.14' },
    { label: 'Paradoks Berksona', lessonId: '2.15' },
    { label: 'Obciążenie doboru', lessonId: '5.12' },
    { label: 'Regresja wieloraka', lessonId: '9.4' },
    { label: 'Wiele wyjaśnień jednej zależności', lessonId: '11.1' },
    { label: 'Zagrożenia porównania przed/po', lessonId: '11.4' },
    { label: 'Wyrównanie składu', lessonId: '11.11' },
    { label: 'Pomiar sprzed zmiany', lessonId: '11.13' },
  ],
};
