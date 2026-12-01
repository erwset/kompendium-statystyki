import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test chi-kwadrat dla wariancji',
    pl: 'test chi-kwadrat dla wariancji',
    en: 'chi-squared test for variance',
    definition: 'Test rozrzutu jednej próby względem normy: porównuje sumę kwadratów odchyleń podzieloną przez wariancję normy z rozkładem chi-kwadrat o liczbie sesji minus 1 stopniach swobody; poprawny tylko dla danych z rozkładu normalnego.',
    lessons: ['8.A8'],
    symbol: { tex: '\\chi^2 = \\dfrac{(n-1)\\,s^2}{\\sigma_0^2}', words: 'miara = (liczba sesji − 1) × wariancja z próby / wariancja normy' },
  },
];

export default entries;
