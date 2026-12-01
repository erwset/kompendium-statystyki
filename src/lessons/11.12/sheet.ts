import type { Sheet } from '../../engine/types';
import { TABLE3, decompose } from './model';
import { f2 } from './scene';

const P = decompose(TABLE3);

const PY = `import pandas as pd

# minuty gry i klatki w Galerii: wiersz = okres × klasa sprzętu (0 słaby, 1 średni, 2 mocny)
d = pd.DataFrame({
    'okres': ['przed'] * 3 + ['po'] * 3,
    'klasa': [0, 1, 2] * 2,
    'czas_gry': [2500, 4500, 3000, 3500, 4500, 2000],          # sekundy gry
    'klatki': [100000, 225000, 187500, 133000, 220500, 125000],
})
g = d.groupby(['okres', 'klasa']).agg(czas=('czas_gry', 'sum'), klatki=('klatki', 'sum'))
g['fps'] = g.klatki / g.czas                                    # FPS = klatki / czas, nie średnia FPS sesji
g['udzial'] = g.czas / g.groupby('okres').czas.transform('sum')  # udział w CZASIE gry
u, f = g.udzial.unstack(0), g.fps.unstack(0)

zmiana = (u.po * f.po).sum() - (u.przed * f.przed).sum()
sklad = ((u.po - u.przed) * (f.przed + f.po) / 2).sum()
wewnatrz = ((f.po - f.przed) * (u.przed + u.po) / 2).sum()
print(round(zmiana, 2), round(sklad, 2), round(wewnatrz, 2))`;

const SQL = `-- rozkład zmiany średniego FPS w Galerii: build 1.6 (przed) → 1.7 (po)
WITH s AS (
  SELECT
    IF(build = '1.7', 'po', 'przed') AS okres,
    klasa_sprzetu,                                              -- 0 słaby, 1 średni, 2 mocny
    dlugosc_min * 60 AS sekundy,
    dlugosc_min * 60 * 1000 / sredni_czas_klatki_ms AS klatki   -- czas gry / średni czas klatki
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'galeria' AND build IN ('1.6', '1.7')
),
g AS (
  SELECT
    okres,
    klasa_sprzetu,
    SUM(klatki) / SUM(sekundy) AS fps,
    SUM(sekundy) / SUM(SUM(sekundy)) OVER (PARTITION BY okres) AS udzial
  FROM s
  GROUP BY okres, klasa_sprzetu
)
SELECT
  SUM((a.udzial - b.udzial) * (a.fps + b.fps) / 2) AS czesc_sklad,
  SUM((a.fps - b.fps) * (a.udzial + b.udzial) / 2) AS czesc_wewnatrz
FROM g AS a
JOIN g AS b USING (klasa_sprzetu)
WHERE a.okres = 'po' AND b.okres = 'przed';`;

export const sheet: Sheet = {
  words: [
    { name: 'średnia całości', formula: 'suma (udział grupy × średnia grupy)', note: 'Przy FPS udziały liczymy w czasie gry, nie w sesjach.' },
    { name: 'część skład', formula: 'suma (zmiana udziału × (średnia przed + średnia po) / 2)' },
    { name: 'część wewnątrz grup', formula: 'suma (zmiana średniej grupy × (udział przed + udział po) / 2)' },
    { name: 'cała zmiana', formula: 'część skład + część wewnątrz grup', note: `Galeria: ${f2(P.compSum)} − ${f2(Math.abs(P.withinSum))} = ${f2(P.total)} FPS.` },
    { name: 'efekt przy składzie przed (lekcja 11.11)', formula: 'suma (udział przed × zmiana średniej grupy)', note: 'Część wewnątrz według Kitagawy leży w połowie między efektami przy składzie przed i po.' },
  ],
  symbols: [
    {
      tex: '\\Delta\\bar y = \\sum_g \\Delta p_g \\cdot \\tfrac{\\bar y_g^{przed} + \\bar y_g^{po}}{2} + \\sum_g \\Delta \\bar y_g \\cdot \\tfrac{p_g^{przed} + p_g^{po}}{2}',
      words: 'zmiana średniej (Δȳ) = część skład (suma po grupach g: zmiana udziału Δp razy przeciętna średnia grupy) + część wewnątrz (suma: zmiana średniej grupy Δȳ_g razy przeciętny udział p_g)',
    },
  ],
  english: [
    { pl: 'rozkład zmiany średniej', en: 'Kitagawa decomposition (shift-share analysis, mix/rate decomposition)' },
    { pl: 'część skład', en: 'composition (mix) effect' },
    { pl: 'część wewnątrz grup', en: 'within-group (rate) effect' },
    { pl: 'wykres wodospadowy', en: 'waterfall chart' },
  ],
  python: [
    { title: 'Część skład i część wewnątrz (pandas)', code: PY, note: 'Wydruk: `-3.4 -2.35 -1.05`. FPS grupy to suma klatek / suma czasu, udział — czas grupy / czas okresu.' },
  ],
  sql: [
    { title: 'Rozkład zmiany średniego FPS', code: SQL, note: 'JOIN zgubi klasę obecną tylko w jednym okresie — rozkład wymaga każdej grupy w obu okresach.' },
  ],
  links: [
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Efekt składu i paradoks Simpsona', lessonId: '1.14' },
    { label: 'Prawdopodobieństwo całkowite', lessonId: '2.5' },
    { label: 'Zagrożenia porównania przed/po', lessonId: '11.4' },
    { label: 'Diagramy przyczynowe', lessonId: '11.5' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Średni FPS: klatki / czas', lessonId: '12.8' },
  ],
};
