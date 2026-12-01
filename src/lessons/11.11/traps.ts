import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { CFG, CLIP_AFTER, CLIP_BEFORE, CLIP_MS, NEW_SHARE, ULTRA_AFTER, ULTRA_BEFORE, ULTRA_MS, r2, results, worldOf, type Cfg, type Result } from './model';
import { METHODS, METHOD_NAME, compactScene, methodValue, ms2 } from './scene';

interface D { on: boolean; res: Result }
const techReadouts = (r: Result): Readout[] => (['restd', 'strata', 'pairs', 'ipw'] as const).map((m) => {
  const v = methodValue(r, m);
  return { label: METHOD_NAME[m], text: v === null ? 'niemożliwe (brak nakładania się)' : ms2(v), value: v ?? undefined };
});
const truthReadout = (r: Result): Readout => ({ label: 'efekt buildu (tylko w symulacji)', text: ms2(r.truth.przed), value: r2(r.truth.przed), strong: true });

export const CFG_ULTRA: Cfg = { ...CFG, ultra: true };
export const CFG_CLIP: Cfg = { ...CFG, clip: true };
export const CFG_NEW: Cfg = { ...CFG, newClass: true };
export const ULTRA_SHIFT = r2(ULTRA_AFTER - ULTRA_BEFORE) * ULTRA_MS;
export const CLIP_PATH = CLIP_MS * (CLIP_AFTER - CLIP_BEFORE);   // część efektu idąca przez przycięcia

const demoUltra: Demo<D> = {
  params: [{ id: 'ultra', label: 'Ukryta cecha ultra', kind: 'toggle', default: false }],
  init: (env) => { const on = Boolean(env.params.ultra), cfg = on ? CFG_ULTRA : CFG; return { on, res: results(worldOf(cfg, env), cfg) }; },
  view: (d) => compactScene(d.res, METHODS, d.on ? 'Ultra częściej po buildzie i niewidoczne w tabeli: techniki przesunięte od prawdy.' : 'Bez ukrytej cechy: techniki trafiają w prawdę.'),
  readouts: (d) => [...techReadouts(d.res), truthReadout(d.res)],
};
const demoClip: Demo<D> = {
  params: [{ id: 'przyciecia', label: 'Wyrównaj też klasę przycięć', kind: 'toggle', default: false }],
  init: (env) => { const on = Boolean(env.params.przyciecia); return { on, res: results(worldOf(CFG_CLIP, env), CFG_CLIP, 'przed', on) }; },
  view: (d) => compactScene(d.res, METHODS, d.on ? 'Warstwy: sprzęt × przycięcia. Zostaje tylko część efektu, która nie idzie przez przycięcia.' : 'Warstwy: tylko klasa sprzętu.'),
  readouts: (d) => [...techReadouts(d.res), truthReadout(d.res), { label: 'część efektu przez przycięcia', text: ms2(CLIP_PATH), value: r2(CLIP_PATH) }],
};
const demoNew: Demo<D> = {
  params: [{ id: 'nowa', label: 'Nowa klasa tylko po', kind: 'toggle', default: false }],
  init: (env) => { const on = Boolean(env.params.nowa), cfg = on ? CFG_NEW : CFG; return { on, res: results(worldOf(cfg, env), cfg) }; },
  view: (d) => compactScene(d.res, METHODS, d.on ? 'Nowa klasa nie ma sesji „przed”: przeliczenie ją pomija, ważenie nie ma czym podzielić.' : 'Trzy klasy obecne w obu tygodniach.'),
  readouts: (d) => [...techReadouts(d.res), { label: 'sesje „po” bez pary', text: fmtInt(d.res.unmatched), value: d.res.unmatched }],
};

export const traps: Trap[] = [
  {
    id: '11.11-t-ukryta', title: 'Wyrównanie nie widzi tego, czego nie zapisano',
    claim: '„Wyrównałem skład sprzętu — mam czysty efekt buildu.”',
    body: `Kusi, bo surowy wynik zamienił się w „rozsądny”. Ale wyrównujemy tylko to, co jest w tabeli; inne różnice między tygodniami zostają. Jeśli po buildzie częściej grają gracze z ustawieniem ultra (przed ${fmtPct(ULTRA_BEFORE)}, po ${fmtPct(ULTRA_AFTER)} sesji, +${fmtNum(ULTRA_MS)} ms na sesję, jak w lekcji 11.3), każda technika pokaże efekt buildu + ${fmtNum(r2(ULTRA_AFTER - ULTRA_BEFORE))} × ${fmtNum(ULTRA_MS)} = efekt buildu + ${fmtFixed(ULTRA_SHIFT, 2)} ms. Ultra nie zależy tu od klasy sprzętu, więc wyrównanie sprzętu nie poprawia go nawet przypadkiem.`,
    watch: 'Włącz „Ukryta cecha ultra”. Wszystkie cztery słupki przesuwają się razem w prawo od kresek prawdy — zgoda technik nie oznacza poprawnego wyniku.',
    demo: demoUltra,
    fix: { lessonId: '11.14', text: 'analiza wrażliwości na ukrytą cechę' },
  },
  {
    id: '11.11-t-posrednik', title: 'Wyrównanie pośrednika zjada efekt',
    claim: '„Wyrównam też liczbę przycięć — im więcej kolumn, tym czyściej.”',
    body: `Kusi, bo przycięcia mocno wpływają na czas klatki. Ale przycięcia zmierzono po zmianie, a build działa właśnie przez nie: zmniejsza odsetek sesji z wieloma przycięciami z ${fmtPct(CLIP_BEFORE)} do ${fmtPct(CLIP_AFTER)}, a każda taka sesja ma klatkę dłuższą o ${fmtNum(CLIP_MS)} ms. To [[pośrednik]]. Po jego wyrównaniu zostaje tylko ta część efektu, która nie idzie przez przycięcia, i wygląda, jakby build prawie nie działał.`,
    watch: 'Przełącz „Wyrównaj też klasę przycięć”. Słupki technik skaczą w stronę zera, a kreski prawdy (efekt całkowity buildu) zostają na miejscu.',
    demo: demoClip,
    fix: { lessonId: '11.5', text: 'pośrednik i kontrolowanie zmiennej' },
  },
  {
    id: '11.11-t-nakladanie', title: 'Grupy, której nie było przed, nie wyrównasz',
    claim: '„W tygodniu po pojawiły się karty nowej generacji — dołożę je do mocnego.”',
    body: `Kusi, bo „to też mocny sprzęt”. Ale grupy, której nie ma przed zmianą, nie da się wyrównać — brak [[nakładanie się grup|nakładania się grup]]. Przeliczenie na skład przed jej nie widzi, ważenie dostaje szansę przynależności 1, czyli wagę przed 1 / (1 − 1) — dzielenie przez zero, a jej sesje nie mają par. Wrzucenie jej do „mocnego” po cichu zmienia tę klasę. Podaj wynik bez tej grupy i napisz w raporcie, ile sesji (tu ${fmtPct(NEW_SHARE)} sesji „po”) pominięto.`,
    watch: 'Włącz „Nowa klasa tylko po”: w tabeli pojawia się czwarta kolumna, przeliczenie zostaje bez zmian, ważenie zgłasza „niemożliwe”, a w odczytach rośnie liczba sesji bez pary.',
    demo: demoNew,
    fix: { lessonId: '12.11', text: 'jakość danych i braki' },
  },
];
