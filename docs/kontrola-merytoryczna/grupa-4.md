# Kontrola merytoryczna — grupa 4: Część 7 i 8.A–C: testowanie, katalog testów

# Recenzja merytoryczna — grupa 4 (część 7 oraz sekcje A, B, C części 8)

Recenzja oparta na tekstach lekcji (sheet.ts, traps.ts, glossary.ts, lesson.ts, tasks.ts; zrzuty w .check/teksty) i obliczeniach kontrolnych w Pythonie (numpy, scipy).

## 7.1 Test permutacyjny przed/po — uwagi
- [sugestia] lesson.ts, krok 9 „Jak duża jest zmiana”, uwaga do wzoru — „Węższy przedział można dostać tylko z większej liczby sesji.” — „tylko” jest za mocne: przedział zwęża też mniejszy rozrzut (pomiar w parach, wyrównanie składu, porównanie w obrębie klas sprzętu), czego kompendium samo uczy w 8.C0 i 11.11 — poprawnie: „Przy tym samym rozrzucie sesji węższy przedział daje tylko większa liczba sesji” — szerokość ≈ 2 × 1,96 × rozrzut × pierwiastek z (1/n₁ + 1/n₂), zależy od obu czynników.

## 7.2 Wartość p — czym jest, a czym nie — ok

## 7.3 Dwa rodzaje błędów i moc — ok

## 7.4 Jednostronnie czy dwustronnie — ok

## 7.5 Wielkość efektu — ok

## 7.6 Test i przedział to to samo — ok

## 7.7 Planowanie: moc, liczebność, najmniejszy wykrywalny efekt — ok

## 7.8 Wiele porównań naraz — ok

## 7.9 Ogród rozwidlających się ścieżek — uwagi
- [sugestia] sheet.ts, wzór słowny „szansa choć jednego »odkrycia« przy zerowym efekcie” (oraz krok 6 i podpowiedzi predykcji: „Powiązane ścieżki dają mniej niż niezależne”) — „najwyżej 1 − 0,95 do potęgi liczby ścieżek … Równość tylko dla niezależnych ścieżek” — to nie jest ogólne ograniczenie z góry: obowiązuje dla testów powiązanych dodatnio (typowy przypadek miar z tych samych sesji), ale przy zależności ujemnej szansa może być większa (dwa testy o rozłącznych obszarach odrzucenia: 0,05 + 0,05 = 0,10 > 1 − 0,95² = 0,0975) — poprawnie: „dla ścieżek z tych samych sesji (powiązanych dodatnio) zwykle mniej niż 1 − 0,95^k; pewna górna granica bez żadnych założeń to liczba ścieżek × 0,05 (Bonferroni)” — zgodne z zadaniem 3 w lekcji 7.8, które samo rozróżnia rachunek dla niezależnych od gwarancji Bonferroniego.

## 7.10 Podglądanie wyników — uwagi
- [nieścisłość] lesson.ts, krok 7 „Lekarstwa” (Po co) oraz tasks.ts, zadanie 3 (wyjaśnienie) — „spojrzenia są powiązane, a Bonferroni liczy je jak niezależne” — poprawka Bonferroniego niczego nie zakłada o zależności (to ograniczenie sumą szans, ważne przy dowolnym powiązaniu testów); lekcja 7.8 mówi to wprost („Bonferroni nie zakłada niezależności”), więc oba zdania sobie przeczą — poprawnie: „Bonferroni zabezpiecza się na najgorszy przypadek; przy niezależnych spojrzeniach byłby prawie dokładny (1 − 0,9975^20 = 4,9%), a im mocniej spojrzenia są powiązane, tym większy zapas zostawia (tu łącznie ok. 1,6%)” — nierówność Boole'a: P(choć jeden alarm) ≤ suma szans, bez założenia niezależności.

## 7.11 Założenia i ich sprawdzanie — ok

## 7.12 Testy równoważności i „nie gorzej niż” — ok

## 8.A1 Test z (znany rozrzut) — ok

## 8.A2 Test t dla jednej próby — ok

## 8.A3 Test znaków (jedna próba) — ok

## 8.A4 Test Wilcoxona (rangowanych znaków) — ok

## 8.A5 Test dwumianowy dokładny — ok

## 8.A6 Test z dla odsetka — ok

## 8.A7 Test tempa Poissona — ok

## 8.A8 Test chi-kwadrat dla wariancji — uwagi
- [sugestia] traps.ts, pułapka 1 (treść) — „skacze bardziej i z liczbą sesji nie dochodzi do dzwonu — błąd nie maleje, tylko rośnie” — dosłownie to nieprawda: wariancja z próby też podlega centralnemu twierdzeniu granicznemu (to średnia kwadratów odchyleń), więc przy wielu sesjach ma kształt dzwonu; kłopot w tym, że ten dzwon jest szerszy, niż zakłada rozkład chi-kwadrat, i ta różnica szerokości nie znika z liczbą sesji. Odsetek alarmów nie rośnie też bez końca, tylko dochodzi do stałego poziomu ponad 5% — poprawnie: „z liczbą sesji jej rozrzut nie schodzi do tego, który zakłada chi-kwadrat: zostaje większy o stały czynnik zależny od ogonów, więc odsetek alarmów nie wraca do 5%, tylko rośnie do stałego poziomu (tu ok. 28%)” — dla dużych prób wariancja z próby ma wariancję (kurtoza − 1) × σ⁴ / n zamiast 2 × σ⁴ / n; odsetek alarmów dąży do 2 × szansa dzwonu powyżej 1,96 × pierwiastek z (2 / (kurtoza − 1)): przy 5% sesji z 3-krotnym rozrzutem kurtoza = 7,65 i granica to 28% (lekcja podaje 13% → 20% → 26%), przy ogonie t o 5 stopniach swobody kurtoza = 9 i granica to 33%.

## 8.B1 Test permutacyjny (dwie grupy) — ok

## 8.B2 Test bootstrapowy (dwie grupy) — ok

## 8.B3 Test t Welcha — ok

## 8.B4 Test t Studenta — ok

## 8.B5 Test Manna–Whitneya — ok

## 8.B6 Test Brunnera–Munzela — ok

## 8.B7 Test mediany Mooda — uwagi
- [nieścisłość] lesson.ts, krok 5 „Założenia” (b), krok 3 i krok 8 „Co dostajemy” (oraz reguła karty, glossary.ts „pyta tylko o medianę, nie o kształt”) — „obie grupy mają tę samą medianę — kształty i rozrzuty mogą się różnić” / „różny rozrzut go nie zwodzi” — rozkład hipergeometryczny tabeli jest dokładny tylko wtedy, gdy bez efektu obie grupy mają ten sam rozkład (wymienialność, jak w 8.B1 i 8.B12). Sama równość median nie wystarcza: tabelę liczymy względem wspólnej mediany Z PRÓBY, a ta chwieje się inaczej, gdy grupy mają różną gęstość wartości przy medianie (różny rozrzut to właśnie taki przypadek). Liczba „przed powyżej” ma wtedy większy rozrzut niż hipergeometryczny i test alarmuje za często; w świecie z kroku 8 (60 + 20 sesji) tego nie widać tylko dlatego, że przy małych liczbach test dokładny ma duży zapas (przy jednakowych rozkładach alarmuje w ok. 2%) — poprawnie: „bez efektu obie grupy mają ten sam rozkład; przy równych medianach i różnych rozrzutach Mood myli się mniej niż Mann–Whitney w układzie »mała grupa szeroka«, ale 5% nie gwarantuje — przy większych próbach alarmuje za często”; regułę karty lepiej oprzeć na bootstrapie różnicy median (8.B2), a nie na „Mood, gdy rozrzuty mogą się różnić” — rachunek dla dużych prób: wariancja liczby „przed powyżej” jest większa od hipergeometrycznej o czynnik N × (n₁f₁² + n₂f₂²) / (n₁f₁ + n₂f₂)² ≥ 1 (f — gęstość przy medianie; równość tylko dla f₁ = f₂); symulacja kontrolna (dzwony o tej samej medianie, odchylenia 1 i 3, test Mooda z p Fishera, 6–20 tys. światów): 60 + 20 → 2,6%, 40 + 40 → 7,1%, 400 + 400 → 7,1%, 200 (wąska) + 600 (szeroka) → 7,2%, 600 (wąska) + 200 (szeroka) → 6,0%. Lekcja sama sygnalizuje to zjawisko w zadaniu 2 (s4) i w 8.B5, pułapka 1 („nie trzyma 5% idealnie”), ale tylko dla „kształtu przy medianie”, a krok 5 i krok 8 obiecują odporność właśnie na różny rozrzut.

## 8.B8 Test Kołmogorowa–Smirnowa (2 próby) — ok

## 8.B9 Test dla percentyli — ok

## 8.B10 Test dwóch odsetków — ok

## 8.B11 Test chi-kwadrat 2×2 — ok

## 8.B12 Test dokładny Fishera — ok

## 7.13 Alternatywy bayesowskie — ok

## 7.14 Drzewo wyboru testu — uwagi
- [nieścisłość] model.ts, LEVELS.miara i tabela liści CONT (gałąź drzewa na scenie i w piaskownicy, pytanie 4 „Miara i kształt”) — „»zwykle większe« albo mediana” — drzewo łączy w jedną gałąź dwa różne pytania i dla mediany prowadzi do testów rangowych: 8.B5 Manna–Whitneya (dwie grupy), 8.C2 Wilcoxona (pary), 8.A4 (jedna próba), 8.D3 (wiele grup); karta 8.B7 („Czy mediany się różnią?”) nie jest liściem żadnej ścieżki. Tymczasem 8.B5 mówi wprost, że „zwykle krócej” to nie „mediana niższa” („o medianę — test mediany Mooda (8.B7) albo bootstrap (8.B2); Mann–Whitney odpowiada na trzecie pytanie”), a 8.C2 i 8.A4 — że test Wilcoxona mówi o medianie tylko przy symetrycznych różnicach (inaczej o pseudomedianie). Kto wybierze w drzewie „mediana”, dostanie test, który na pytanie o medianę nie odpowiada — poprawnie: gałąź nazwać samym „»zwykle większe« (kolejność wartości)”, a medianę dołączyć do gałęzi percentyli („mediana lub inny percentyl: p50, p95, p99”), która już prowadzi do 8.B9 dla dwóch grup i do 8.A3 (test znaków) dla jednej próby; dla par mediana różnic to 8.C3 albo 8.C4 z medianą jako miarą; przy liściu 8.B9 można dopisać 8.B7 i 8.B2 jako alternatywy — uzasadnienie: test Manna–Whitneya reaguje na szansę przewagi, nie na różnicę median. W piaskownicy 8.B5 suwak „mnożnik ładowań powyżej mediany po” wydłuża tylko górną połowę grupy: mediana świata zostaje, a szansa przewagi i p testu się zmieniają (alarm przy równych medianach). W drugą stronę też: przy różnych kształtach grupy o różnych medianach mogą mieć szansę przewagi równą ½ i test różnicy median nie zobaczy. Symulacja kontrolna do pierwszego przypadku: „przed” z dzwonu (0; 1), „po” z medianą 0 i górną połową rozciągniętą 3 razy, po 200 sesji — Mann–Whitney alarmuje w ok. 73% światów, choć mediany są równe.

## 8.B13 Test ilorazu temp Poissona — ok

## 8.B14 Testy F, Levene’a i Browna–Forsythe’a — uwagi
- [sugestia] sheet.ts, wzór słowny „przedział dla stosunku odchyleń” (i uwaga „Granica to kwantyl 97,5% rozkładu F”) — „od pierwiastka z (F / granica rozkładu F) do pierwiastka z (F × granica rozkładu F)” — jedna „granica” w obu końcach jest poprawna tylko przy równych grupach (w krokach 10 + 10, więc tam liczby 1,23 … 4,96 się zgadzają); ściąga podaje wzór jako ogólny, a przy nierównych liczebnościach górny koniec wymaga kwantyla z zamienionymi stopniami swobody — poprawnie: „dolny koniec = pierwiastek z (F / kwantyl 97,5% rozkładu F o (po − 1) i (przed − 1) stopniach swobody), górny koniec = pierwiastek z (F × kwantyl 97,5% rozkładu F o (przed − 1) i (po − 1) stopniach swobody); przy równych grupach to ta sama liczba” — przedział dla ilorazu wariancji to [F / F₀,₉₇₅(d₁, d₂); F / F₀,₀₂₅(d₁, d₂)], a 1 / F₀,₀₂₅(d₁, d₂) = F₀,₉₇₅(d₂, d₁); np. dla 30 sesji po i 10 przed: kwantyle 3,56 (29 i 9) oraz 2,59 (9 i 29), więc wzór ze ściągi zawyża górny koniec o ok. 17%.

## 8.C1 Test t dla par — ok

## 8.C2 Test Wilcoxona dla par — ok

## 8.C3 Test znaków dla par — uwagi
- [sugestia] lesson.ts, krok 6 „Wielkość efektu” (Po co) — „Wartość p mówi, że kierunek nie jest przypadkiem” — wartość p tego nie mówi: podaje, jak często świat bez efektu dałby podział co najmniej tak skrajny (tu 1,1%), a nie że przypadek jest wykluczony; to skrót, przed którym ostrzega lekcja 7.2 — poprawnie: „Wartość p mówi, że taką przewagę sam przypadek dałby rzadko (w ok. 1% światów bez efektu); odsetek mówi, jak wyraźna jest przewaga” — p = P(wynik co najmniej tak skrajny | brak efektu), nie P(przypadek | dane).
- [sugestia] sheet.ts, wzór słowny „wartość p dwustronna” i symbole p = 2 P(S ≤ min(n₊, n₋)) — „2 × szansa co najwyżej tylu zmian, ile wynosi mniejsza z dwóch liczb” — przy równym albo prawie równym podziale wzór daje liczbę większą od 1 (np. 18 do 18: 2 × 0,566 = 1,13), a wartość p nie może przekroczyć 1 — poprawnie: „… ale nie więcej niż 1” (p = min(1, 2 × ogon)) — środkowy słupek liczy się wtedy w obu ogonach; `scipy.stats.binomtest(18, 36, 0.5).pvalue` zwraca 1.

## 8.C4 Test permutacyjny dla par — ok

## 8.C5 Test McNemara — ok

## 8.C0 Pary kontra grupy — ok

## Uwagi przekrojowe
- Zakres: lekcja 8.C6 nie istnieje (w src/lessons/registry.ts sekcja C to 8.C0–8.C5), więc zamiast niej sprawdzona została nieopisana dotąd lekcja wprowadzająca 8.C0. Wszystkie wydruki Pythona ze ściąg lekcji 7.13, 7.14, 8.B13, 8.B14, 8.C0–8.C5 uruchomiono (scipy 1.18.1) i zgadzają się z komentarzami; liczby w krokach, pułapkach i zadaniach sprawdzono rachunkiem albo symulacją kontrolną.
- [nieścisłość, spójność] Mediana a testy rangowe. Karty części 8 konsekwentnie rozdzielają trzy pytania: średnia (8.B3, 8.C1), „zwykle większe” czyli szansa przewagi albo pseudomediana (8.B5, 8.B6, 8.A4, 8.C2) i mediana (8.B7, 8.B9, 8.B2, 8.A3, 8.C3). Wyłamuje się drzewo w 7.14: gałąź „»zwykle większe« albo mediana” prowadzi z pytania o medianę do Manna–Whitneya i Wilcoxona (szczegóły w sekcji 7.14). To ta sama rodzina kłopotów co uwaga do 8.B7 (Mood „odporny na różny rozrzut”): w obu miejscach test dostaje szersze pytanie, niż naprawdę obsługuje. Po poprawkach reguła powinna brzmieć jednakowo w 7.14, 8.B5 i 8.B7: mediana → 8.B9 albo bootstrap różnicy median (8.B2), z Moodem jako wariantem przy jednakowych kształtach.
- [sugestia, spójność] Wartość p dwustronna z rozkładu dwumianowego. 8.A5 i 8.B13 liczą „sumę słupków nie wyższych niż słupek wyniku”, a 8.A3, 8.C3 i 8.C5 — „2 × jeden ogon”. Przy szansie ½ obie reguły dają tę samą liczbę z jednym wyjątkiem: przy podziale równym albo prawie równym „2 × ogon” przekracza 1 (uwaga w sekcji 8.C3; ten sam wzór stoi w ściądze 8.C5 i w 8.A3: „szansa co najmniej tylu plusów, podwojona”). Wystarczy w tych trzech ściągach dopisać „ale nie więcej niż 1” albo odesłać do reguły z 8.A5.
- [sugestia, spójność] Bonferroni a niezależność (z sekcji 7.9 i 7.10 poprzedniego recenzenta). Lekcja 7.8 mówi, że poprawka Bonferroniego nie zakłada niezależności, 7.10 — że „liczy spojrzenia jak niezależne”, a 7.9 podaje 1 − 0,95 do potęgi liczby ścieżek jako ograniczenie z góry. W lekcjach 7.13 i 7.14 ten wątek wraca tylko w pułapce 2 lekcji 7.14 („testy na tych samych danych są powiązane, ale każdy dokłada swoje alarmy”; 8,0% wobec 4,6%) i tam jest ujęty poprawnie — po poprawkach 7.9 i 7.10 warto użyć tego samego sformułowania we wszystkich trzech miejscach.
- Sprawdzona zgodność między lekcjami (bez uwag): (1) dane 12 graczy w 8.C0–8.C4 — średnia różnic −0,8 ms, odchylenie różnic 0,6564, t = −4,22, p = 0,0014, Wilcoxon 0,0034, znaki 0,0386, odwracanie znaków 14 / 4 096; wariant z graczem 9 (+5,7 ms): t 0,54, Wilcoxon 0,041, znaki 0,039, średnia ucinana 0,0220 — te same liczby we wszystkich pięciu lekcjach i w kodzie; (2) wzór „(skrajne + 1) / (losowania + 1)” dla losowań i brak „+1” przy pełnym wyliczeniu układów — jednakowo w 7.1, 8.B1, 8.B13, 8.B14, 8.C1–8.C5; (3) „do porównania średnich Welch, bez wstępnego testu rozrzutów ani normalności” — jednakowo w 7.14, 8.B14 i 8.B4; (4) odsetki fałszywych alarmów przy złamanej niezależności w 7.14 (26–70%) zgodne z 7.11; (5) wrażliwość testów wariancji na brak dzwonu: 8.B14 opisuje ją poprawnie („rozkład F opisuje iloraz wariancji tylko wtedy, gdy dane pochodzą z dzwonu”) i tego samego sformułowania można użyć przy poprawce pułapki 1 w 8.A8; (6) 8.C5 i 8.C3 liczą ten sam test (dwumianowy na parach niezgodnych) i podają to wprost; (7) szansa poprawy z 7.13 jest odróżniona od wartości p (7.2) i od szansy przewagi (7.5, 8.B5) spójnie z tamtymi lekcjami.
