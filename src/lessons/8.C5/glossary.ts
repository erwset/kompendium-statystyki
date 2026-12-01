import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'tabela zmian',
    pl: 'tabela zmian',
    en: 'paired 2 × 2 table',
    definition: 'Tabela 2 × 2 dla tych samych jednostek: wiersz to stan jednostki przed, kolumna to stan tej samej jednostki po, a brzegi tabeli to odsetki przed i po.',
    lessons: ['8.C5'],
    symbol: { tex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', words: 'a to tak → tak, b to tak → nie, c to nie → tak, d to nie → nie; wiersz to stan przed, kolumna to stan po' },
  },
  {
    id: 'pary niezgodne',
    pl: 'pary niezgodne',
    en: 'discordant pairs',
    definition: 'Jednostki, które zmieniły stan między pomiarami (tak → nie albo nie → tak); tylko one mówią o kierunku zmiany.',
    lessons: ['8.C5'],
  },
  {
    id: 'test McNemara',
    pl: 'test McNemara',
    en: "McNemar's test",
    definition: 'Test dla danych tak/nie u tych samych jednostek przed i po: porównuje liczbę zmian tak → nie z liczbą zmian nie → tak, jak test znaków.',
    lessons: ['8.C5'],
    symbol: { tex: '\\chi^2 = \\frac{(|b - c| - 1)^2}{b + c}', words: 'kwadrat różnicy liczby zmian tak → nie (b) i nie → tak (c), pomniejszonej o 1, podzielony przez liczbę wszystkich zmian' },
  },
];

export default entries;
