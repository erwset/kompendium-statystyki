import { describe, expect, it } from 'vitest';
import { escapeHtml, renderRichHtml, richTerms, richToPlain, termId } from '../../src/engine/rich';

describe('renderRichHtml — znakowanie', () => {
  it('zwykły tekst trafia do akapitu', () => {
    expect(renderRichHtml('Wpuszczamy 10 awatarów.')).toBe('<p>Wpuszczamy 10 awatarów.</p>');
  });

  it('pogrubienie, wyróżnienie i kod', () => {
    expect(renderRichHtml('To jest **ważne**.')).toBe('<p>To jest <strong>ważne</strong>.</p>');
    expect(renderRichHtml('Prawo wielkich liczb (*law of large numbers*).')).toBe(
      '<p>Prawo wielkich liczb (<em>law of large numbers</em>).</p>',
    );
    expect(renderRichHtml('Wzór: `częstość = 3 / 10`')).toBe('<p>Wzór: <code>częstość = 3 / 10</code></p>');
  });

  it('znakowanie można zagnieżdżać', () => {
    expect(renderRichHtml('**bardzo *ważne* zdanie**')).toBe('<p><strong>bardzo <em>ważne</em> zdanie</strong></p>');
    expect(renderRichHtml('*wyróżnione **mocno** tutaj*')).toBe('<p><em>wyróżnione <strong>mocno</strong> tutaj</em></p>');
  });

  it('wnętrze kodu nie jest dalej przetwarzane', () => {
    expect(renderRichHtml('`a * b ** c [[x]]`')).toBe('<p><code>a * b ** c [[x]]</code></p>');
  });

  it('gwiazdka jako mnożenie zostaje gwiazdką', () => {
    expect(renderRichHtml('2 * 3 * 4 = 24')).toBe('<p>2 * 3 * 4 = 24</p>');
    expect(renderRichHtml('5 * x')).toBe('<p>5 * x</p>');
  });

  it('niedomknięte znaczniki zostają zwykłym tekstem', () => {
    expect(renderRichHtml('**bez końca')).toBe('<p>**bez końca</p>');
    expect(renderRichHtml('*bez końca')).toBe('<p>*bez końca</p>');
    expect(renderRichHtml('`bez końca')).toBe('<p>`bez końca</p>');
    expect(renderRichHtml('[[bez końca')).toBe('<p>[[bez końca</p>');
    expect(renderRichHtml('pusty [[]] termin i **** nic')).toBe('<p>pusty [[]] termin i **** nic</p>');
  });

  it('odnośnik do słownika: [[termin]]', () => {
    expect(renderRichHtml('To jest [[częstość]].')).toBe(
      '<p>To jest <a class="term" data-term="częstość" href="#/slownik/cz%C4%99sto%C5%9B%C4%87">częstość</a>.</p>',
    );
  });

  it('odnośnik z własnym tekstem: [[termin|tekst]]', () => {
    expect(renderRichHtml('Liczymy [[wartość p|wartości p]] dwa razy.')).toBe(
      '<p>Liczymy <a class="term" data-term="wartość p" href="#/slownik/warto%C5%9B%C4%87%20p">wartości p</a> dwa razy.</p>',
    );
    expect(renderRichHtml('[[mediana|**środek**]]')).toBe(
      '<p><a class="term" data-term="mediana" href="#/slownik/mediana"><strong>środek</strong></a></p>',
    );
  });

  it('klucz terminu to małe litery, ale tekst zostaje jak napisano', () => {
    expect(renderRichHtml('[[Mediana]] dzieli dane na pół.')).toBe(
      '<p><a class="term" data-term="mediana" href="#/slownik/mediana">Mediana</a> dzieli dane na pół.</p>',
    );
    expect(termId('  Prawdopodobieństwo   Warunkowe ')).toBe('prawdopodobieństwo warunkowe');
  });

  it('podpowiedź terminu trafia do atrybutu title', () => {
    const html = renderRichHtml('[[mediana]] i [[średnia]]', {
      termTitle: (id) => (id === 'mediana' ? 'Wartość środkowa "po posortowaniu" <b>' : undefined),
    });
    expect(html).toBe(
      '<p><a class="term" data-term="mediana" href="#/slownik/mediana" title="Wartość środkowa &quot;po posortowaniu&quot; &lt;b&gt;">mediana</a>' +
        ' i <a class="term" data-term="średnia" href="#/slownik/%C5%9Brednia">średnia</a></p>',
    );
  });
});

describe('renderRichHtml — akapity i wiersze', () => {
  it('pusta linia zaczyna nowy akapit', () => {
    expect(renderRichHtml('Pierwszy.\n\nDrugi.')).toBe('<p>Pierwszy.</p><p>Drugi.</p>');
    expect(renderRichHtml('Pierwszy.\n   \n\n\nDrugi.')).toBe('<p>Pierwszy.</p><p>Drugi.</p>');
    expect(renderRichHtml('Pierwszy.\r\n\r\nDrugi.')).toBe('<p>Pierwszy.</p><p>Drugi.</p>');
  });

  it('pojedynczy znak nowej linii łamie wiersz', () => {
    expect(renderRichHtml('częstość = 3 / 10\n= 0,30')).toBe('<p>częstość = 3 / 10<br>= 0,30</p>');
  });

  it('obcina puste brzegi i wcięcia', () => {
    expect(renderRichHtml('\n\n  Tekst.  \n\n')).toBe('<p>Tekst.</p>');
    expect(renderRichHtml('  wiersz 1  \n  wiersz 2  ')).toBe('<p>wiersz 1<br>wiersz 2</p>');
  });

  it('pusty tekst daje pusty wynik', () => {
    expect(renderRichHtml('')).toBe('');
    expect(renderRichHtml('  \n \n ')).toBe('');
    expect(renderRichHtml(undefined as unknown as string)).toBe('');
  });

  it('znakowanie nie przechodzi przez granicę akapitu', () => {
    expect(renderRichHtml('**pierwszy\n\ndrugi**')).toBe('<p>**pierwszy</p><p>drugi**</p>');
  });
});

describe('renderRichHtml — bezpieczeństwo', () => {
  /** W wyniku nie może być żadnego znacznika spoza dozwolonej listy ani żadnego atrybutu zdarzenia. */
  function expectSafe(html: string): void {
    const tags = html.match(/<[^>]*>/g) ?? [];
    for (const tag of tags) {
      expect(tag, html).toMatch(
        /^<\/?(p|strong|em|code|br)>$|^<a class="term" data-term="[^"<>]*" href="#\/slownik\/[^"<>\s]*"( title="[^"<>]*")?>$|^<\/a>$/,
      );
    }
  }

  it('escapuje znaczniki HTML w tekście', () => {
    const html = renderRichHtml('<script>alert(1)</script> & <img src=x onerror=alert(1)>');
    expect(html).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; &lt;img src=x onerror=alert(1)&gt;</p>');
    expectSafe(html);
  });

  it('escapuje HTML wewnątrz pogrubienia, wyróżnienia i kodu', () => {
    const html = renderRichHtml('**<b onclick="x()">a</b>** *<i>b</i>* `<u>c</u>`');
    expect(html).not.toContain('<b');
    expect(html).not.toContain('<i>');
    expect(html).not.toContain('<u>');
    expect(html).toContain('<code>&lt;u&gt;c&lt;/u&gt;</code>');
    expectSafe(html);
  });

  it('nie da się uciec z atrybutu odnośnika', () => {
    const attacks = [
      '[[x" onmouseover="alert(1)]]',
      '[[x"><script>alert(1)</script>]]',
      "[[x' onclick='alert(1)|kliknij]]",
      '[[javascript:alert(1)|kliknij]]',
      '[[a|<img src=x onerror=alert(1)>]]',
      '[[a|"><svg onload=alert(1)>]]',
      '[[../../admin|tu]]',
    ];
    for (const attack of attacks) {
      const html = renderRichHtml(attack);
      expectSafe(html);
      expect(html, attack).not.toMatch(/<script|<img|<svg/i);
      expect(html, attack).toMatch(/href="#\/slownik\//); // adres zawsze zaczyna się od słownika
      expect(html.match(/<a /g), attack).toHaveLength(1);
    }
  });

  it('podpowiedź terminu nie może wstrzyknąć atrybutu', () => {
    const html = renderRichHtml('[[x]]', { termTitle: () => '" onfocus="alert(1)' });
    expectSafe(html);
    expect(html).toContain('title="&quot; onfocus=&quot;alert(1)"');
  });

  it('escapuje apostrofy, cudzysłowy i ampersandy', () => {
    expect(escapeHtml(`a & b < c > d " e ' f`)).toBe('a &amp; b &lt; c &gt; d &quot; e &#39; f');
    expect(renderRichHtml('&lt; zostaje dosłownie')).toBe('<p>&amp;lt; zostaje dosłownie</p>');
  });

  it('losowe śmieci nie psują struktury', () => {
    const junk = ['*[[`**', '[[|]]', '[[a|]]', '[[|b]]', '` `` ```', '***', '** **', '[[a]]]]', '[[[[a]]]]', '*a**b*c**'];
    for (const text of junk) {
      const html = renderRichHtml(text);
      expectSafe(html);
      // każdy otwarty znacznik jest zamknięty
      for (const tag of ['p', 'strong', 'em', 'code', 'a']) {
        const open = (html.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length;
        const close = (html.match(new RegExp(`</${tag}>`, 'g')) ?? []).length;
        expect(open, `${text} → ${html}`).toBe(close);
      }
    }
  });
});

describe('richToPlain', () => {
  it('zdejmuje znakowanie', () => {
    expect(richToPlain('To **ważna** i *ciekawa* `częstość`.')).toBe('To ważna i ciekawa częstość.');
    expect(richToPlain('[[mediana]] oraz [[wartość p|wartości p]]')).toBe('mediana oraz wartości p');
  });

  it('zachowuje podział na akapity i wiersze', () => {
    expect(richToPlain('Pierwszy.\n\n\nDrugi,\nciąg dalszy.')).toBe('Pierwszy.\n\nDrugi,\nciąg dalszy.');
  });

  it('nie escapuje — to nie jest HTML', () => {
    expect(richToPlain('a < b & c')).toBe('a < b & c');
    expect(richToPlain('')).toBe('');
  });
});

describe('richTerms', () => {
  it('wypisuje użyte terminy bez powtórek', () => {
    expect(richTerms('[[Mediana]] i [[średnia]], potem znów [[mediana|mediany]] i **[[kwartyl]]**.')).toEqual([
      'mediana',
      'średnia',
      'kwartyl',
    ]);
    expect(richTerms('bez terminów, `[[kod]]` się nie liczy')).toEqual([]);
  });
});
