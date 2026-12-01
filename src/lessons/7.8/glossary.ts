import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'problem wielokrotnych porównań', pl: 'problem wielokrotnych porównań', en: 'multiple comparisons problem', definition: 'Im więcej testów robimy naraz, tym więcej fałszywych alarmów dostajemy w sumie, choć każdy test osobno myli się rzadko.', lessons: ['7.8'] },
  { id: 'rodzinny odsetek błędów', pl: 'rodzinny odsetek błędów', en: 'family-wise error rate', definition: 'Szansa, że wśród wszystkich testów robionych naraz pojawi się co najmniej jeden fałszywy alarm.', lessons: ['7.8'], symbol: { tex: '\\mathrm{FWER}', words: 'szansa choć jednego fałszywego alarmu w rodzinie testów' } },
  { id: 'poprawka bonferroniego', pl: 'poprawka Bonferroniego', en: 'Bonferroni correction', definition: 'Próg dla każdego testu to poziom istotności podzielony przez liczbę testów.', lessons: ['7.8'] },
  { id: 'procedura holma', pl: 'procedura Holma', en: 'Holm procedure', definition: 'Bonferroni wykonywany po kolei od najmniejszej wartości p, z progiem łagodniejącym po każdym odkryciu i zatrzymaniem na pierwszym teście, który nie przechodzi.', lessons: ['7.8'] },
  { id: 'odsetek fałszywych odkryć', pl: 'odsetek fałszywych odkryć', en: 'false discovery rate', definition: 'Jaka część ogłoszonych odkryć jest średnio fałszywa.', lessons: ['7.8'], symbol: { tex: '\\mathrm{FDR}', words: 'średni odsetek fałszywych wśród ogłoszonych odkryć' } },
  { id: 'procedura benjaminiego–hochberga', pl: 'procedura Benjaminiego–Hochberga', en: 'Benjamini–Hochberg procedure', definition: 'Przepis pilnujący odsetka fałszywych odkryć: k-tą najmniejszą wartość p porównujemy z k / liczba testów × poziom istotności i ogłaszamy wszystko do największego k, które przechodzi.', lessons: ['7.8'] },
];
export default entries;
