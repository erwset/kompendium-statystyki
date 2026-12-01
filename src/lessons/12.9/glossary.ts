/** Hasła słownika wprowadzane przez lekcję 12.9 „Kierunki”. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['12.9'];

const entries: GlossaryEntry[] = [
  {
    id: 'średni kierunek',
    pl: 'średni kierunek',
    en: 'mean direction',
    definition: 'Kierunek strzałki otrzymanej z uśrednienia strzałek wszystkich pomiarów: średnia z cosinusów i średnia z sinusów kątów dają jej składowe.',
    lessons: L,
    symbol: { tex: '\\bar\\theta', words: 'średni kierunek (teta z kreską)' },
  },
  {
    id: 'wariancja kołowa',
    pl: 'wariancja kołowa',
    en: 'circular variance',
    definition: 'Jeden minus średnia długość wypadkowej: 0, gdy wszyscy patrzą tak samo, a blisko 1, gdy kierunki się znoszą.',
    lessons: L,
  },
  {
    id: 'odchylenie kołowe',
    pl: 'odchylenie kołowe',
    en: 'circular standard deviation',
    definition: 'Rozrzut kierunków w stopniach liczony ze średniej długości wypadkowej; dla skupionych kierunków zachowuje się jak zwykłe odchylenie standardowe.',
    lessons: L,
  },
  {
    id: 'rozkład von misesa',
    pl: 'rozkład von Misesa',
    en: 'von Mises distribution',
    definition: 'Dzwon na okręgu: model kierunków skupionych wokół jednego zwrotu, odpowiednik rozkładu normalnego (na sferze nazywa się rozkładem von Misesa–Fishera).',
    lessons: L,
  },
  {
    id: 'parametr skupienia',
    pl: 'parametr skupienia',
    en: 'concentration parameter',
    definition: 'Liczba κ mówiąca, jak ciasno kierunki trzymają się średniego: 0 oznacza wszystkie równie częste, a im więcej, tym węższy dzwon.',
    lessons: L,
    symbol: { tex: '\\kappa', words: 'kappa — skupienie rozkładu von Misesa' },
  },
];

export default entries;
