/**
 * Lekcja 4.12 — pułapki: reszta ze skrótu ze znakiem (MOD jak w BigQuery), reszta z identyfikatora
 * zamiast skrótu, sklejanie pól bez separatora.
 */
import { fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, SceneSpec, Trap } from '../../engine/types';
import { gcd } from '../../stats/generators';
import {
  MOD_BASE, N_PLAYERS, PAIRS, PCT, SALT_A, SEPARATOR, STEP_CHOICES, countOf, joined, mask, signedOf, hash, stringHash, typicalSpread,
  type SignedFix,
} from './model';
import { CAM, gridScene } from './scene';

const share = (k: number): string => fmtPct(k / N_PLAYERS, 1);
const EXPECTED = (N_PLAYERS * PCT) / MOD_BASE;
const SPREAD = Math.round(typicalSpread(N_PLAYERS, PCT));

// ───────────── 1. skrót ze znakiem ─────────────

const FIX_LABEL: Record<SignedFix, string> = { zle: `MOD(skrót, ${MOD_BASE}) < ${PCT}`, 'abs-mod': `ABS(MOD(skrót, ${MOD_BASE})) < ${PCT}`, 'mod-abs': `MOD(ABS(skrót), ${MOD_BASE}) < ${PCT}` };
export const signedCount = (fix: SignedFix): number => countOf(mask(N_PLAYERS, PCT, SALT_A, 'znak', 1, fix));
const negatives = (): number => {
  let c = 0;
  for (let i = 1; i <= N_PLAYERS; i++) if (signedOf(hash(i, SALT_A)) < 0) c++;
  return c;
};

const signedDemo: Demo<{ fix: SignedFix; count: number }> = {
  params: [{ id: 'wariant', label: 'Warunek w zapytaniu', kind: 'choice', default: 'zle', options: (['zle', 'abs-mod', 'mod-abs'] as const).map((v) => ({ value: v, label: FIX_LABEL[v] })) }],
  init: (env) => {
    const fix = String(env.params.wariant ?? 'zle') as SignedFix;
    return { fix, count: signedCount(fix) };
  },
  view: (s): SceneSpec => gridScene(
    { key: `t1|${s.fix}`, a: mask(N_PLAYERS, PCT, SALT_A, 'znak', 1, s.fix), colorA: s.fix === 'zle' ? 'orange' : 'blue', nameA: 'w próbie' },
    [{ key: 'a', text: `w próbie: ${fmtInt(s.count)} (${share(s.count)})`, color: s.fix === 'zle' ? 'orange' : 'blue' }],
    `Warunek ${FIX_LABEL[s.fix]}, skrót z solą ${SALT_A} czytany jako liczba ze znakiem.`,
  ),
  readouts: (s) => [
    { label: 'w próbie', text: fmtInt(s.count), value: s.count, strong: true },
    { label: 'odsetek', text: share(s.count), value: s.count / N_PLAYERS },
    { label: 'spodziewane przy 5%', text: fmtInt(EXPECTED), value: EXPECTED },
  ],
  intro: 'Przełączaj warunek w zapytaniu i patrz na liczbę graczy w próbie.',
};

// ───────────── 2. reszta z identyfikatora ─────────────

const residueDemo: Demo<{ step: number; useHash: boolean; count: number }> = {
  params: [
    { id: 'krok', label: 'Krok numeracji identyfikatorów', help: 'Identyfikator gracza nr n = krok × n.', kind: 'slider', default: 4, min: 1, max: 10, step: 1, values: [...STEP_CHOICES], format: (v) => fmtInt(v) },
    { id: 'skrot', label: 'Skrót z identyfikatora zamiast reszty', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const step = Number(env.params.krok ?? 4), useHash = Boolean(env.params.skrot ?? false);
    return { step, useHash, count: countOf(mask(N_PLAYERS, PCT, SALT_A, useHash ? 'skrot' : 'reszta', step)) };
  },
  view: (s) => gridScene(
    { key: `t2|${s.step}|${s.useHash}`, a: mask(N_PLAYERS, PCT, SALT_A, s.useHash ? 'skrot' : 'reszta', s.step), colorA: s.useHash ? 'blue' : 'orange', nameA: 'w próbie' },
    [{ key: 'a', text: `w próbie: ${fmtInt(s.count)} (${share(s.count)})`, color: s.useHash ? 'blue' : 'orange' }],
    s.useHash ? `Skrót z identyfikatora (krok ${s.step}): gracze rozsiani po siatce.` : `MOD(identyfikator, ${MOD_BASE}) < ${PCT} przy numeracji co ${s.step}: pasy w kolumnach.`,
  ),
  readouts: (s) => [
    { label: 'w próbie', text: fmtInt(s.count), value: s.count, strong: true },
    { label: 'odsetek', text: share(s.count), value: s.count / N_PLAYERS },
    { label: 'możliwych reszt z 100', text: s.useHash ? fmtInt(MOD_BASE) : fmtInt(MOD_BASE / gcd(s.step, MOD_BASE)) },
  ],
  intro: 'Zmieniaj krok numeracji, potem włącz skrót.',
};
const residuePct = (step: number): string => share(countOf(mask(N_PLAYERS, PCT, SALT_A, 'reszta', step)));

// ───────────── 3. sklejanie bez separatora ─────────────

const concatDemo: Demo<{ sep: boolean }> = {
  params: [{ id: 'sep', label: `Separator „${SEPARATOR}” między polami`, kind: 'toggle', default: false }],
  init: (env) => ({ sep: Boolean(env.params.sep ?? false) }),
  view: (s): SceneSpec => {
    const texts = PAIRS.map((p) => joined(p, s.sep));
    const dup = (t: string): boolean => texts.filter((x) => x === t).length > 1;
    return {
      camera: CAM, actors: [],
      overlays: [{
        kind: 'table', id: 'pary', placement: 'full', title: s.sep ? 'Pola sklejone z separatorem' : 'Pola sklejone bez separatora',
        columns: ['para', 'napis', 'skrót napisu', `reszta z ${MOD_BASE}`],
        rows: PAIRS.map((p, i) => {
          const h = stringHash(texts[i]), d = dup(texts[i]);
          return { header: `gracz ${p[0]}, sesja ${p[1]}`, cells: [{ text: `'${texts[i]}'`, strong: d, tag: d ? 'kolizja' : undefined }, { text: fmtInt(h), strong: d }, { text: String(h % MOD_BASE), strong: d }] };
        }),
      }],
      caption: s.sep ? 'Każda para ma własny napis i własny skrót.' : 'Dwie różne pary dają ten sam napis, więc ten sam skrót i ten sam przydział (pogrubione).',
    };
  },
  readouts: (s) => {
    const texts = PAIRS.map((p) => joined(p, s.sep)), distinct = new Set(texts).size;
    return [{ label: 'różne napisy', text: `${distinct} z ${PAIRS.length}`, strong: true }];
  },
  intro: 'Włącz separator i porównaj napisy.',
};

export const traps: Trap[] = [
  {
    id: 'mod-ze-znakiem',
    title: 'Reszta ze skrótu ze znakiem',
    claim: `„\`MOD(FARM_FINGERPRINT(id), ${MOD_BASE}) < ${PCT}\` to próba ${PCT}%. Skrót jest równomierny, reszta z ${MOD_BASE} też, biorę reszty 0–${PCT - 1}.”`,
    body: `\`FARM_FINGERPRINT\` zwraca liczbę ze znakiem (INT64), a \`MOD\` w BigQuery zachowuje znak dzielnej. Mniej więcej połowa graczy ma ujemny skrót, więc resztę od −${MOD_BASE - 1} do 0 — i każda z nich spełnia warunek „mniejsza niż ${PCT}”. Model w lekcji: 32-bitowy skrót z solą ${SALT_A}, najwyższa lampka czytana jako znak; tak samo zachowuje się \`FARM_FINGERPRINT\` w BigQuery. Ujemnych skrótów jest ${fmtInt(negatives())}, a warunek przechodzi ${fmtInt(signedCount('zle'))} graczy (${share(signedCount('zle'))}; teoretycznie ok. ${fmtNum(50 + PCT / 2, 1)}%: wszystkie ujemne i ${PCT}% z dodatnich).\n\nObie poprawki — \`ABS(MOD(…))\` i \`MOD(ABS(…), ${MOD_BASE})\` — dają tych samych ${fmtInt(signedCount('abs-mod'))} graczy (${share(signedCount('abs-mod'))}): reszta z liczby ujemnej to reszta z jej wartości bezwzględnej ze znakiem minus. Spodziewane ${fmtInt(EXPECTED)}, typowy rozrzut ± ${SPREAD}: odchyłka ${fmtInt(Math.abs(EXPECTED - signedCount('abs-mod')))} to mniej niż dwa typowe rozrzuty, czyli zwykłe wahanie. \`ABS(MOD(…))\` jest nawet bezpieczniejsze: \`ABS\` z najmniejszej liczby INT64 kończy się w BigQuery błędem, a reszta z ${MOD_BASE} nigdy nie jest tak duża.`,
    watch: `Przy warunku \`${FIX_LABEL.zle}\` siatka zapala się w ponad połowie. Przełącz na jedną z poprawek.`,
    demo: signedDemo,
    fix: { lessonId: '4.3', text: 'Reszta z liczby ujemnej' },
  },
  {
    id: 'reszta-z-id',
    title: 'Reszta z identyfikatora zamiast skrótu',
    claim: `„\`MOD(id, ${MOD_BASE}) < ${PCT}\` jest prostsze i też daje ${PCT}%. Po co skrót?”`,
    body: `Identyfikatory nie są losowe. Gdy cztery węzły nadają je co 4 (identyfikator = 4 × n), reszty z ${MOD_BASE} to tylko 0, 4, 8, …, 96 — ${fmtInt(MOD_BASE / 4)} wartości — a warunek „mniejsza niż ${PCT}” łapie dwie z nich: 0 i 4. Wychodzi ${residuePct(4)} graczy zamiast ${PCT}%. Przy krokach numeracji ${fmtList(STEP_CHOICES.map(String))} odsetek wynosi ${fmtList(STEP_CHOICES.map(residuePct))}. Gdy identyfikatory rosną w czasie, próba zależy od pory rejestracji, a nie od losu. Skrót z identyfikatora rozrzuca graczy po wszystkich ${MOD_BASE} resztach niezależnie od numeracji.`,
    watch: 'Przy kroku 4 siatka świeci pasami w kolumnach. Włącz skrót: gracze rozsypują się po całej siatce, a odsetek wraca w okolice 5%.',
    demo: residueDemo,
    fix: { lessonId: '5.5', text: 'Próbkowanie przez skrót' },
  },
  {
    id: 'bez-separatora',
    title: 'Sklejanie pól bez separatora',
    claim: '„Skrót z gracza i sesji: `FARM_FINGERPRINT(CONCAT(id_gracza, id_sesji))`.”',
    body: `\`CONCAT('12', '3')\` i \`CONCAT('1', '23')\` dają ten sam napis \`'123'\`. Różne pary — gracz 12 z sesją 3 i gracz 1 z sesją 23 — dostają ten sam skrót i zawsze ten sam przydział. To [[kolizja]] wbudowana w zapytanie, a nie pech funkcji skrótu. Separator, którego nie ma w polach (na przykład \`':'\`), rozdziela napisy: \`'12:3'\` i \`'1:23'\`.`,
    watch: 'Bez separatora dwa wiersze tabeli mają ten sam napis i skrót. Włącz separator.',
    demo: concatDemo,
    fix: { lessonId: '12.11', text: 'Jakość danych' },
  },
];
