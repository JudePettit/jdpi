/* VM readable notation: mathematics a feed sends as TeX ("$^{224}\mathrm{Ra}$", "${\rm LiMn}_2{\rm O}_4$",
   "${δ}_{CP}$") shown in plain characters ("²²⁴Ra", "LiMn₂O₄", "δCP"), so a headline or a summary never shows a reader
   markup to decode. Journals (the APS's Physical Review titles, Wiley's abstracts) and arXiv write their notation this
   way; the four briefings' pages and Highbrowse put every title and summary through PRPTex.plain before they show it.

   Plain script, no build step, no dependencies, like design/prp-access.js: a page loads it with
   <script src="../design/prp-tex.js"></script> (or imports it, from a module, for its side effect) and reads
   globalThis.PRPTex; Node tests import it the same way.

   PRPTex.plain(text)   the text with each TeX span written in plain characters; anything else is left as it was.
     A span is "$…$" (or "\(…\)") whose content is TeX: it has a command (\mathrm, \alpha…), a superscript or
     subscript, or braces; or it is a short symbol with no spaces ("$α$", "spin-$1/2$", "$9σ$", "$1+1$", "$2/3$", a
     shell of electrons "$4f$", a count of dimensions "$2D$"). A dollar
     amount ("$450", "$8.4 billion … $1tn", "US$1=$1.36") is never one: its content has spaces and no TeX, or it follows
     a currency's letters. Superscripts and subscripts take the Unicode forms where every character has one (³⁺, ₄), and
     are written on the line otherwise ("δCP", "m*"). A span that only repeats the plain text just before it (Wiley
     sends "LiMn2O4${\rm LiMn}_2{\rm O}_4$") is dropped, and so is a span of TeX cut short by a summary's ellipsis
     ("Csp3${\rm…"); a number in notation cut the same way keeps its characters ("a $9σ…" is "a 9σ…").
   PRPTex.hasTex(text)  whether the text holds a span PRPTex.plain would rewrite. */
(function () {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;

  const SYMBOL = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ',
    iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ',
    varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    times: '×', cdot: '·', pm: '±', mp: '∓', div: '÷', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈',
    sim: '~', simeq: '≃', equiv: '≡', propto: '∝', ll: '≪', gg: '≫', to: '→', rightarrow: '→', leftarrow: '←',
    leftrightarrow: '↔', Rightarrow: '⇒', infty: '∞', partial: '∂', nabla: '∇', ell: 'ℓ', hbar: 'ħ', prime: '′', circ: '°',
    degree: '°', langle: '⟨', rangle: '⟩', in: '∈', sum: '∑', prod: '∏', int: '∫', sqrt: '√', dagger: '†', ast: '*', star: '⋆',
    perp: '⊥', parallel: '∥', otimes: '⊗', oplus: '⊕', cdots: '⋯', ldots: '…', dots: '…', AA: 'Å', textendash: '–',
    textemdash: '—', S: '§', percent: '%', lbrace: '{', rbrace: '}',
  };
  // Commands that only set a font or an accent: their argument stays, the command goes ("\mathrm{Ra}" is "Ra").
  const STYLE = new Set(['mathrm', 'text', 'textrm', 'textit', 'textbf', 'textsf', 'mathit', 'mathbf', 'mathsf', 'mathtt', 'mathcal',
    'mathbb', 'mathfrak', 'mathscr', 'boldsymbol', 'bm', 'mbox', 'operatorname', 'mathnormal', 'emph', 'hat', 'tilde', 'bar', 'vec',
    'dot', 'ddot', 'overline', 'underline', 'widehat', 'widetilde']);
  // Switches and sizes, which take no argument: they go, and what follows them stays ("{\rm O}" is "O", "\left(" is "(").
  const SWITCH = new Set(['rm', 'it', 'bf', 'sf', 'tt', 'cal', 'left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr',
    'displaystyle', 'textstyle', 'scriptstyle', 'quad', 'qquad', 'limits', 'nolimits']);
  // Operators and relations, which TeX sets with space around them.
  const BINARY = new Set(['times', 'cdot', 'pm', 'mp', 'div', 'le', 'leq', 'ge', 'geq', 'ne', 'neq', 'approx', 'sim', 'simeq', 'equiv',
    'propto', 'll', 'gg', 'to', 'rightarrow', 'leftarrow', 'leftrightarrow', 'Rightarrow', 'otimes', 'oplus', 'in']);
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
    n: 'ⁿ', i: 'ⁱ', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', o: 'ᵒ', p: 'ᵖ',
    r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ', '°': '°', '′': '′', '*': '*', '†': '†' };
  const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
    a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ' };
  const script = (s, table) => { const t = s.replace(/\s+/g, ''); return t && [...t].every(c => c in table) ? [...t].map(c => table[c]).join('') : null; };
  // TeX inside a span: a command, a ^ or _ script, or braces.
  const TEXISH = /\\[A-Za-z]+|\\[,;:! %{}]|[\^_]|[{}]/;

  // The argument after position i: a {group} (balanced), a \command, or one character. Returns [text, next index].
  function arg(s, i) {
    while (s[i] === ' ') i++;
    if (s[i] === '{') {
      let depth = 1, j = i + 1;
      for (; j < s.length && depth; j++) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; }
      return [s.slice(i + 1, j - 1), j];
    }
    if (s[i] === '\\') { const m = /^\\([A-Za-z]+|.)/.exec(s.slice(i)); return m ? [m[0], i + m[0].length] : ['', i + 1]; }
    return [s[i] ?? '', i + 1];
  }

  /** One span's content in plain characters. */
  function render(s) {
    let out = '', i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '\\') {
        const m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
        if (!m) { i++; continue; }
        const name = m[1], spaced = s[i - 1] === ' ' || s[i + m[0].length] === ' '; i += m[0].length;
        if (/^[A-Za-z]/.test(name)) while (s[i] === ' ') i++; // TeX drops the spaces after a command's name
        if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
          const [a, j] = arg(s, i), [b, k] = arg(s, j); i = k;
          const ra = render(a), rb = render(b);
          out += `${/^[\w.]+$/u.test(ra) ? ra : `(${ra})`}/${/^[\w.]+$/u.test(rb) ? rb : `(${rb})`}`;
        } else if (name === 'sqrt') {
          // An optional index: "\sqrt[3]{8}" is "∛8", "\sqrt[n]{x}" is "ⁿ√x".
          let n = '';
          if (s[i] === '[') { const k = s.indexOf(']', i); if (k > i) { n = render(s.slice(i + 1, k)).trim(); i = k + 1; } }
          const [a, j] = arg(s, i); i = j; const r = render(a);
          const sign = n === '3' ? '∛' : n === '4' ? '∜' : n ? `${script(n, SUP) ?? n}√` : '√';
          out += /^[\w.]$/u.test(r) ? `${sign}${r}` : `${sign}(${r})`;
        } else if (STYLE.has(name)) {
          const [a, j] = arg(s, i); i = j; out += render(a);
        } else if (SWITCH.has(name)) {
          if (name === 'quad' || name === 'qquad') out += ' ';
        } else if (name in SYMBOL) {
          // An operator or a relation the source spaced keeps a space on each side, as TeX sets it ("1.2 × 10⁵").
          out += BINARY.has(name) && spaced ? `${/\s$/.test(out) || !out ? '' : ' '}${SYMBOL[name]} ` : SYMBOL[name];
        }
        else if (name === ',' || name === ';' || name === ':' || name === ' ' || name === '!') out += name === '!' ? '' : ' ';
        else if (name.length === 1) out += name; // \% \{ \} \_ \$ \&
        else out += name; // an unknown command: its name, never a backslash
      } else if (c === '^' || c === '_') {
        const [a, j] = arg(s, i + 1); i = j;
        const r = render(a), u = script(r, c === '^' ? SUP : SUB);
        out += u ?? r;
      } else if (c === '{' || c === '}') i++;
      else if (c === '~') { out += ' '; i++; }
      else { out += c; i++; }
    }
    return out.replace(/\s{2,}/g, ' ');
  }

  // The same characters with scripts brought back on the line, for comparing a span with the plain text before it.
  const FLAT = Object.fromEntries([...Object.entries(SUP), ...Object.entries(SUB)].map(([k, v]) => [v, k === '−' ? '-' : k]));
  const flat = s => [...String(s)].map(c => FLAT[c] ?? c).join('').replace(/[\s−]/g, m => (m === '−' ? '-' : '')).toLowerCase();

  // A number with a Greek letter, or numbers joined by an operator ("$9σ$", "$1+1$"). Between two dollar signs of
  // prices stands a space or a word ("$5 to $6", "US$5 and US$6"), never one of these.
  const NUMBER_MATH = /^\d+(?:\.\d+)?(?:\p{Script=Greek}+|(?:[+=<>×±·−]\d+(?:\.\d+)?)+)$/u;
  // Three more that a whole span, closed by its second sign, may hold; a span cut short may not, because a price cut
  // by a summary's ellipsis can read the same ("Oil rose to $70/80…", "He swapped the $5s…").
  // A fraction of two numbers ("a Universal $2/3$ Mean-Variance Law", PRL 10.1103/mrqx-4nlv): the text between two
  // prices ends at the second price's sign, so it never ends in a number ("$5/$6" gives "5/").
  const FRACTION = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/;
  // A shell of electrons, alone or joined ("the intermetallic $4f$–$3d$–$5p$ compound", PRL 10.1103/67gw-6643;
  // "$4f/5d$", "$1s2s$"), or a count of dimensions ("$2D$", "$2.5D$"). A price's letters are a unit's ("$5m",
  // "$3bn"), and the text between two prices ends in a space, a dash or a currency's letters ("$5-US$6" gives "5-US").
  const SHELL = /^[1-7][spdf]$/;
  const SHELL_MATH = /^(?:[1-7][spdf](?:[–−/-]?[1-7][spdf])*|\d+(?:\.\d+)?D)$/;
  // The letters of a dollar's currency, standing as a word of their own before its sign ("US$", "A$", "C$", "HK$",
  // "NZ$", "S$", "NT$", "R$", "Mex$").
  const CURRENCY = /(?:^|[^\p{L}])(?:US|A|AU|C|CA|HK|NZ|S|SG|NT|R|Mex)$/u;

  function isMath(body, before, after) {
    if (!body || body.length > 300) return false;
    // A space at either end is a price pair's ("$5 and $6"), unless the span starts with TeX (a brace, a command, a
    // script), as Wiley's "${\mathrm{e}}_{{\mathrm{aq}}}^ - $" does. A price pair's starts with its number, and a lone
    // dollar's with a word, even when a command stands further on ("$5 and \(\alpha\) then $6").
    if (/^\s|\s$/.test(body) && !/^\s*[{\\^_]/.test(body)) return false;
    if (TEXISH.test(body)) return !/\b[A-Za-z]{3,}\s+[A-Za-z]{3,}\s+[A-Za-z]{3,}\b/.test(body.replace(/\\[A-Za-z]+\{[^}]*\}/g, '')); // not words between two prices
    // A short symbol with no spaces: "$α$", "$k$", "$1/2$" when it hangs on a word ("spin-$1/2$"), or a number in
    // notation ("$9σ$", "$1+1$"). A currency's letters are no such word: "US$1=$1.36" is two prices.
    const hangs = /[\p{L}-]$/u.test(before) && !CURRENCY.test(before);
    // A fraction, a shell or a count of dimensions ("$2/3$", "$4f$", "$2D$"), where no currency's letters stand before
    // the sign, no number stands straight before it and none follows the closing one ("up $1/2$4" is two prices).
    const whole = (FRACTION.test(body) || SHELL_MATH.test(body)) && !CURRENCY.test(before) && !/\d$/.test(before) && !/^\d/.test(after || '');
    return body.length <= 12 && !/\s/.test(body) && (!/^\d/.test(body) || hangs || NUMBER_MATH.test(body) || whole);
  }

  function plain(text) {
    const s = String(text ?? '');
    if (!s.includes('$') && !s.includes('\\(')) return s;
    let out = '', i = 0, shellEnd = -1; // shellEnd: where the text stood when a span holding a shell had just been read
    while (i < s.length) {
      const open = s.startsWith('\\(', i) ? '\\(' : s[i] === '$' ? '$' : null;
      if (!open) { out += s[i++]; continue; }
      const close = open === '$' ? '$' : '\\)', from = i + open.length, end = s.indexOf(close, from);
      if (end < 0) {
        // A span cut short at the end of a summary ("Csp3${\rm…"): drop it, keep the ellipsis.
        const rest = s.slice(from), cut = /^(.*?)(…|\.\.\.)\s*$/s.exec(rest);
        if (cut && TEXISH.test(cut[1])) { out += cut[2]; break; }
        // Or a number in notation, or a Greek symbol, cut the same way ("a $9σ…"): it stays, without its sign, unless it
        // repeats the plain text just before it. So does a shell joined by one dash to a span of shells this reader has
        // just read ("the intermetallic $4f$–$3d…"). Any other shell keeps its sign, as a price cut the same way would
        // read ("the $5s…", "tips in $1s–$5s…", where no span was read), and so does a fraction ("$70/80…").
        if (cut && (NUMBER_MATH.test(cut[1]) || /^\p{Script=Greek}{1,3}$/u.test(cut[1]) || (SHELL.test(cut[1]) && shellEnd >= 0 && /^[–−-]$/.test(out.slice(shellEnd))))) {
          const word = /(\S+)$/.exec(out)?.[1] || '';
          out += (flat(word).endsWith(flat(cut[1])) ? '' : cut[1]) + cut[2]; break;
        }
        out += s[i++]; continue;
      }
      const body = s.slice(from, end);
      if (!isMath(body, out.slice(-8), s.slice(end + close.length, end + close.length + 1))) { out += s[i++]; continue; }
      const r = render(body).trim(), f = flat(r), word = /(\S+)$/.exec(out)?.[1] || '';
      // A span that repeats, with no space between, the plain text just before it ("LiMn2O4${\rm LiMn}_2{\rm O}_4$",
      // "Mn3+${\rm Mn}^{3+}$") adds nothing.
      if (f.length >= 2 && flat(word).endsWith(f)) { i = end + close.length; continue; }
      out += r; i = end + close.length;
      if (/^[1-7][spdf]/.test(body) && SHELL_MATH.test(body)) shellEnd = out.length;
    }
    return out;
  }
  const hasTex = text => plain(text) !== String(text ?? '');

  root.PRPTex = { plain, hasTex, render };
})();
