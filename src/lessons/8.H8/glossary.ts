import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'wypadkowa',
    pl: 'wypadkowa',
    en: 'resultant vector',
    definition: 'Strzałka będąca sumą wszystkich strzałek-kierunków, dodanych składowa po składowej; jej kierunek to średni kierunek.',
    lessons: ['8.H8'],
  },
  {
    id: 'średnia długość wypadkowej',
    pl: 'średnia długość wypadkowej',
    en: 'mean resultant length',
    definition: 'Długość wypadkowej podzielona przez liczbę strzałek: 1, gdy wszystkie wskazują to samo, blisko 0, gdy się znoszą.',
    lessons: ['8.H8'],
    symbol: { tex: '\\bar R = \\dfrac{\\lVert \\sum \\mathbf{u}_i \\rVert}{n}', words: 'R̄ — długość sumy strzałek podzielona przez ich liczbę' },
  },
  {
    id: 'test rayleigha',
    pl: 'test Rayleigha',
    en: 'Rayleigh test',
    definition: 'Sprawdza, czy średnia długość wypadkowej jest większa, niż dają kierunki całkiem losowe, czyli czy kierunki mają jeden wyróżniony zwrot.',
    lessons: ['8.H8'],
  },
  {
    id: 'dane osiowe',
    pl: 'dane osiowe',
    en: 'axial data',
    definition: 'Kierunki, w których zwrot i jego przeciwieństwo znaczą to samo (np. oś korytarza), analizowane po podwojeniu kątów.',
    lessons: ['8.H8'],
  },
];

export default entries;
