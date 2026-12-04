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
     amount ("$450", "$8.4 billion … $1tn", "US$1=$1.36", "CAD$5-CAD$6", "$5-$10-$20", "J$155:US$1", "$US5-$US6") is
     never one: its content has spaces and no TeX, or it follows a currency's letters, or it is the text between two
     prices joined with no space (an ion's charge before its shell, "Ce$3+$4f$^1$", is read); and a "$" with "\(" after
     it in a summary cut short opens no span (it is not shown before a word of notation, "a $9σ excess at \(\alpha\)…"
     is "a 9σ excess at α…"). Superscripts and subscripts take
     the Unicode forms where every character has one (³⁺, ₄), and are written on the line otherwise ("δCP", "m*").
     A span that only repeats the plain text just before it (Wiley sends "LiMn2O4${\rm LiMn}_2{\rm O}_4$") is
     dropped, and so is a span of TeX cut short by a summary's ellipsis ("Csp3${\rm…"); a number in notation cut the same way keeps its characters ("a $9σ…" is "a 9σ…").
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
  // The text between two prices joined with no space (4 December 2026): a number, perhaps a unit's letters, a joiner,
  // perhaps the second price's currency letters, with the second price's number straight after the closing sign
  // ("CAD$5-CAD$6" gives "5-CAD", "J$5/$6" gives "5/", "$5-$10-$20" gives "10-", "TT$1=US$0.15" gives "1=US"). Before
  // the rule, the letters of a currency the reader does not name ("CAD", "J", "TT") and the first price's dash in
  // "$5-$10-$20" were taken for a word the span hangs on, and the signs went. A rate or a peg joined by a colon is the
  // same ("J$155:US$1" gives "155:US", "CAD$1:US$0.73" gives "1:US").
  const JOINED = /^\d[\d.,]*[A-Za-z]{0,3}[-–—\/+=,:][A-Za-z]{0,4}$/;
  // An ion's charge has the same shape ("Se$2-$", "the U$4+$ ion"), and most often no digit follows its closing sign.
  // One can: the charge written straight before the ion's electron shell ("Ce$3+$4f$^1$", "Fe$2+$3d$^6$", "Eu$2+$4f$^7$5d$^0$",
  // "Fe$3+$/Fe$2+$3d", "Se$2–$4p$^6$") or its term symbol ("Nd$3+$4I$_{9/2}$", "Cr$3+$2E", "Cr$3+$2Eg", "Er$3+$2K15/2").
  // So, with a digit after the closing sign, the text is read as it was before 4 December:
  // - after an element's symbol (ION), standing as a word or ending a formula ("LaMn", "Al2O3:Cr", "LaB"), perhaps with
  //   a hyphen ("Er-"), or after a word standing for one (GENERIC: "Ln", "RE", "M", "TM", "An", "X"), whatever it holds
  //   and whatever follows: a charge ("Cr$3+$2Eg", "Cu$2+$2B1g", "N$3-$4 sites", "U$3-$2K state", "Mn$3.5+$3d",
  //   "M$3+$2E state"), shells ("O$2p-$3d", "Fe$3d-$4s"), "La$1-x$2". Unless the letters after its joiner are those
  //   before the sign: that is a pair of prices in one currency ("MOP$5/MOP$6", "Ar$5-Ar$6", "WS$5-WS$6"; repeats). A
  //   currency's letters that are an element's symbol or end in one, before a bare number or a unit ("N$5-$6M" Namibia,
  //   "B$5-$6bn" Brunei, "GDP of I$5-$6T" the international dollar, "SI$5-$6", "MOP$5-$6", "EC$2.7:US$1"), lose their
  //   signs, as they did before 4 December: the reader cannot tell "N$5-$6M" from "N$3-$2M state", nor "from N$5-$6 a
  //   head" from "N$3-$4 sites". After a currency's letters standing as a word ("US", "HK", "C", "S"; CURRENCY) nothing
  //   is read, as before.
  // - after any other word, a charge (CHARGE: one or two digits, perhaps with a decimal, "Fe$2.5+$", and "+", "-", "–"
  //   or "—") before a shell with no letter after it ("Q$3+$4f$^7$"), a term symbol with its script ("Q$3+$4I$_{15/2}$")
  //   or a term symbol with a digit, "g" or "u" after its capital ("Q$3+$4I15/2", "Q$3+$2Eg"), as no price's unit has
  //   one (SHELL_AFTER).
  // A price's second number is followed by more digits, a unit's letters, a space or a stop ("TT$1+$2 deal",
  // "$5-$10-$20", "J$5-$6M", "J$5-$6bn", "TT$1+$2E"); "J$1-$5s", a price followed by a shell's two characters, would be
  // read as notation, as it was before 4 December.
  const CHARGE = /^\d{1,2}(?:\.\d{1,2})?[+\-–—]$/;
  const SHELL_AFTER = /^(?:[1-7][spdf](?![A-Za-z])|\d[A-Z]\$[\^_{]|\d[A-Z][\dgu])/;
  // The test of the store (tests/science-briefing.test.mjs) holds both lists (LEFT_ELEMENTS, LEFT_GENERIC), and a test
  // there checks they are the same as these.
  const ION = /(?:H|He|Li|Be|B|C|N|O|F|Ne|Na|Mg|Al|Si|P|S|Cl|Ar|K|Ca|Sc|Ti|V|Cr|Mn|Fe|Co|Ni|Cu|Zn|Ga|Ge|As|Se|Br|Kr|Rb|Sr|Y|Zr|Nb|Mo|Tc|Ru|Rh|Pd|Ag|Cd|In|Sn|Sb|Te|I|Xe|Cs|Ba|La|Ce|Pr|Nd|Pm|Sm|Eu|Gd|Tb|Dy|Ho|Er|Tm|Yb|Lu|Hf|Ta|W|Re|Os|Ir|Pt|Au|Hg|Tl|Pb|Bi|Po|At|Rn|Fr|Ra|Ac|Th|Pa|U|Np|Pu|Am|Cm|Bk|Cf|Es|Fm|Md|No|Lr|Rf|Db|Sg|Bh|Hs|Mt|Ds|Rg|Cn|Nh|Fl|Mc|Lv|Ts|Og)-?$/u;
  const GENERIC = /(?:^|[^\p{L}])(?:Ln|RE|M|TM|An|X)-?$/u;
  const repeats = (body, before) => {
    const a = /[-–—\/+=,:]([A-Za-z]{1,4})$/.exec(body), b = /[A-Za-z]+$/.exec(before);
    return !!(a && b && a[1] === b[0]);
  };
  // The sign-first forms of Australian and New Zealand writing (4 December 2026): "$US5-$US6", "$A1=$US0.65",
  // "$NZ5-$NZ6", "from $NZ5-$6". The text between the two prices is the first's currency letters, its number and a
  // joiner, and the second's currency letters or number stand straight after the closing sign. Before, a span starting
  // with letters was read as a symbol ("rose US5-US6"). After "A" or "C" alone a symbol of a letter and a number has the
  // same shape ("the $A1-$A2 split", "the $C2-$C3 bond", "the $C2-$3 bond", "the $A1g-$2 split", "$A2+$1"), and the pair
  // is read as before 4 December, unless the second side is another currency's ("$A1=$US0.65") or one side is plainly a
  // price's: a number with a decimal or a unit ("from $A1.5-$2bn", "the $A5m-$6m fund", "$C1=$0.73"), or a bare number
  // before "billion", "million", "trillion", "thousand" or "a share" ("a $A5-$6 billion deal", "from $C5-$6 a share").
  // So "from $A5-$A6" and "$A5–$6" lose their signs, as they did before: the reader cannot tell them from "$A1-$A2" and
  // "$C2-$3".
  const SIGN_FIRST = /^(?:US|A|AU|NZ|C|HK)\d[\d.,]*[A-Za-z]{0,3}[-–—\/+=,:]$/;
  const SIGN_FIRST_AFTER = /^(?:US|A|AU|NZ|C|HK)?\d/;
  const SIGN_FIRST_SYMBOL = /^[AC]\d/;
  const SIGN_FIRST_CURRENCY = /^(?:US|AU|NZ|HK)\d/;
  const SIGN_FIRST_MONEY = /^[AC](?:\d+[.,]\d|\d[\d.,]*(?:m|bn|b|k|mn|tn)[-–—\/+=,:]$)/;
  const MONEY_AFTER = /^(?:\d+[.,]\d|\d[\d.,]*(?:(?:m|bn|b|k|mn|tn)(?![A-Za-z])|\s(?:billion|million|trillion|thousand|a share)(?![A-Za-z])))/;

  function isMath(body, before, after) {
    if (!body || body.length > 300) return false;
    // TeX never sets "\(" inside "$…$" (nor one "\(" inside another): a "$" whose span would hold one is a price's, as
    // when the span is cut short (below). Before, the second sign of a price pair that keeps its signs ("$US5-$US6 a
    // year, \(\alpha\) and Fe$3+$") opened a span running to the next notation's sign.
    if (body.includes('\\(')) return false;
    // A space at either end is a price pair's ("$5 and $6"), unless the span starts with TeX (a brace, a command, a
    // script), as Wiley's "${\mathrm{e}}_{{\mathrm{aq}}}^ - $" does. A price pair's starts with its number, and a lone
    // dollar's with a word, even when a command stands further on ("$5 and \(\alpha\) then $6").
    if (/^\s|\s$/.test(body) && !/^\s*[{\\^_]/.test(body)) return false;
    if (TEXISH.test(body)) return !/\b[A-Za-z]{3,}\s+[A-Za-z]{3,}\s+[A-Za-z]{3,}\b/.test(body.replace(/\\[A-Za-z]+\{[^}]*\}/g, '')); // not words between two prices
    // A short symbol with no spaces: "$α$", "$k$", "$1/2$" when it hangs on a word ("spin-$1/2$"), or a number in
    // notation ("$9σ$", "$1+1$"). A currency's letters are no such word: "US$1=$1.36" is two prices. Nor is the text
    // between two prices joined with no space ("CAD$5-CAD$6", "$5-$10-$20", "J$155:US$1", "$US5-$US6"; JOINED and
    // SIGN_FIRST above), unless it follows an element's symbol or is an ion's charge with its shell or term symbol after
    // it ("Ce$3+$4f$^1$", "Cr$3+$2Eg", "Q$3+$4f$^7$"; ION, GENERIC, CHARGE and SHELL_AFTER above).
    after = after || '';
    const charge = ((ION.test(before) || GENERIC.test(before)) && !repeats(body, before)) || (CHARGE.test(body) && SHELL_AFTER.test(after));
    if (JOINED.test(body) && /^\d/.test(after) && !charge) return false;
    if (SIGN_FIRST.test(body) && SIGN_FIRST_AFTER.test(after) && (!SIGN_FIRST_SYMBOL.test(body) || SIGN_FIRST_CURRENCY.test(after) ||
      (/^\d/.test(after) && (SIGN_FIRST_MONEY.test(body) || MONEY_AFTER.test(after))))) return false;
    const hangs = /[\p{L}-]$/u.test(before) && !CURRENCY.test(before);
    // A fraction, a shell or a count of dimensions ("$2/3$", "$4f$", "$2D$"), where no currency's letters stand before
    // the sign, no number stands straight before it and none follows the closing one ("up $1/2$4" is two prices).
    const whole = (FRACTION.test(body) || SHELL_MATH.test(body)) && !CURRENCY.test(before) && !/\d$/.test(before) && !/^\d/.test(after);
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
        // A span cut short at the end of a summary ("Csp3${\rm…"): drop it, keep the ellipsis. A dollar sign with
        // "\(" after it, and no TeX outside the "\(…\)" spans, opens no span, as TeX never sets one inside the other:
        // it is a price's, and the "\(…\)" is read on its own ("rose to $5 at \(\alpha\)…" is "rose to $5 at α…").
        // With TeX outside them ("Csp3${\rm Mn} \(x\)…", "$5 at \(\alpha\) and \beta…") the span goes, as before.
        // When the word after the sign is notation and no price (a number with a Greek letter, or Greek letters: "a $9σ
        // excess at \(\alpha\)…", "the $α and \(β\)…"), the word stays and the lone sign is not shown.
        const rest = s.slice(from), cut = /^(.*?)(…|\.\.\.)\s*$/s.exec(rest);
        if (cut && open === '$' && cut[1].includes('\\(') && !TEXISH.test(cut[1].replace(/\\\(.*?\\\)/gs, '').replace(/\\\(.*$/s, ''))) {
          const word = (/^\S+/.exec(rest)?.[0] || '').replace(/[,.;:!?)…]+$/, '');
          if (/^(?:\d+(?:\.\d+)?\p{Script=Greek}+|\p{Script=Greek}{1,3})$/u.test(word)) { i++; continue; }
          out += s[i++]; continue;
        }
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
      if (!isMath(body, out.slice(-8), s.slice(end + close.length, end + close.length + 16))) { out += s[i++]; continue; }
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
