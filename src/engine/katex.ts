/**
 * Zapis „w symbolach": KaTeX ładowany dopiero wtedy, gdy ktoś o niego poprosi
 * (ściąga, słownik) — razem z jego arkuszem stylów.
 */

type Katex = typeof import('katex').default;

let loading: Promise<Katex> | null = null;

function loadKatex(): Promise<Katex> {
  if (!loading) {
    loading = Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([mod]) => mod.default);
  }
  return loading;
}

/** Wstawia wzór TeX do elementu. W razie błędu składni pokazuje sam zapis TeX. */
export async function renderTex(el: HTMLElement, tex: string, display = false): Promise<void> {
  try {
    const katex = await loadKatex();
    katex.render(tex, el, { throwOnError: false, displayMode: display });
  } catch (err) {
    console.error('Nie udało się wczytać KaTeX:', err);
    el.textContent = tex;
  }
}
