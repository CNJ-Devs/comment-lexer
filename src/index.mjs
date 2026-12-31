// Each row selects a token stream. Only syntax with context-dependent boundaries needs a hook.
const slash = /\/\/[/!]?|\/\*|["']/g;
const triple = /#|"""|'''|["']/g;
const markup = /<!\[CDATA\[|<!--|<[a-z!?][\w:.-]*/gi;
const rubyTokens = new RegExp([
  /\r\n?|\n|\b[a-z_]\w*(?=[ \t]*=(?![=>~]))/,
  /(?<![<\w)\]"'])<<([~-]?)(?:'([^']+)'|"([^"]+)"|(\w+))/,
  /\?\\?["']|%[qQwWiIxsr]?[^\w\s]|[/#"'\x60]/,
].map(pattern => pattern.source).join('|'), 'g');
const languages = {
  js: ['js mjs cjs ts mts cts'],
  jsx: ['jsx mjsx cjsx'],
  tsx: ['tsx mtsx ctsx'],
  vue: ['vue', markup],
  svelte: ['svelte', markup],
  html: ['html htm xhtml xml svg', markup],
  c: ['c m mm', slash],
  cpp: ['cc cpp cxx h hh hpp hxx', /\/\/[/!]?|\/\*|R"([^\s()\\]{0,16})\(|\b\d(?:[eEpP][+-]|'\w|[\w.])*|["']/g],
  csharp: ['cs', /\/\/[/!]?|\/\*|@\$?"|"{3,}|["']/g],
  java: ['java', slash],
  kotlin: ['kt kts', slash],
  swift: ['swift', /\/\/[/!]?|\/\*|(#+)("""(?=[\r\n]|$)|")|#+|["']/g],
  go: ['go', /\/\/[/!]?|\/\*|["'`]/g],
  rust: ['rs', /\/\/[/!]?|\/\*|\b[bc]?r(#*)"|'[\p{L}_][\p{L}\d_]*(?![\p{L}\d_'])|["']/gu],
  zig: ['zig', /\/\/[/!]?|\\\\[^\r\n]*|["']/g],
  scala: ['scala sc', slash],
  dart: ['dart', slash],
  groovy: ['groovy gradle', /\/\/[/!]?|\/\*|\$\/|[/"']/g],
  php: ['php phtml'],
  python: ['py pyw pyi', triple],
  ruby: ['rb', rubyTokens],
  perl: ['pl pm', /(?<!\$)#|%r\{|[/"'\x60]/g],
  elixir: ['ex exs', /~[a-zA-Z](?:"""|'''|[\/|"'([{<])|#|"""|'''|["']/g],
  shell: ['sh bash zsh ksh fish'],
  powershell: ['ps1 psm1 psd1', /<#|#|@["'](?=[\r\n])|`[\s\S]|["']/g],
  yaml: ['yaml yml'],
  toml: ['toml', triple],
  css: ['css', /\burl\(|\/\*|["']/gi],
  scss: ['scss less', /\burl\(|\/\/|\/\*|["']/gi],
  sql: ['sql', /--|\/\*|(?<![\w$])\$(?:[a-z_]\w*)?\$|["'`]/gi],
  lua: ['lua', /(?:--)?\[(=*)\[|--|["']/g],
  haskell: ['hs lhs', /\{-|--|"|(?<![\w'])'/g],
  lisp: ['lisp lsp el clj cljc cljs scm rkt', /;|"|#\|/g],
  ini: ['ini asm', /;|["']/g],
  properties: ['properties'],
  gitignore: ['gitignore'],
  dotenv: ['env', /^\uFEFF?[ \t]*(?:export[ \t]+)?[\w.-]+[ \t]*=[ \t]*(["'`])|(?<!\S)#/gm],
  hash: ['mk mak tcl conf r dockerfile', /:\/\/|#|["']/g],
  json: ['json'],
  jsonc: ['jsonc json5', slash],
};
const mixedTokens = /:\/\/|<!--|\/\*|\/\/[/!]?|--+|#+|;+|%r\{|"""|'''|[/"'\x60]/g;
export const SUPPORTED_LANGUAGES = Object.freeze(Object.keys(languages));
const extensions = new Map(SUPPORTED_LANGUAGES.flatMap(id => languages[id][0].split(' ').map(ext => [ext, id])));

export function detectLanguage(filename = '') {
  const path = filename.toLowerCase().replaceAll('\\', '/');
  const name = path.slice(path.lastIndexOf('/') + 1);
  const id = name.includes('.') && extensions.get(name.split('.').pop());
  if (id === 'json' && (/^[jt]sconfig/.test(name) ||
      /(?:^|\/)(?:\.vscode\/[^/]+|\.devcontainer\/devcontainer)\.json$/.test(path))) return 'jsonc';
  if (id) return id;
  if (/^(gemfile|rakefile)(\.|$)/.test(name)) return 'ruby';
  if (/^\.env(\.|$)/.test(name)) return 'dotenv';
  return /^(?:(?:gnu|bsd)?makefile|dockerfile|containerfile)(\.|$)/.test(name) ? 'hash' : 'unknown';
}

const physicalRow = /[^\r\n]*(?:\r\n?|\n|$)/y;
const newline = /\r\n?|\n/g;
const urlTail = /(?:[^\s;,"'`]|(?<=[\p{L}\p{M}\p{N}_])')*/uy;
const wordEnd = /[\p{L}\p{M}\p{N}_]$/u;
const mixedStringPrefix = /(?:^|[^\p{L}\p{M}\p{N}_])(?:[brfunex]|rb|br|rf|fr)$/iu;
const regexFlags = /[dgimsuvy]{0,8}(?=[\s),;.\]{}]|$)/y;
const phpTokens = /\?>|\r\n?|\n|\/\/[/!]?|\/\*|#(?!\[)|<<<[ \t]*['"]?(\w+)['"]?|["'`]/g;
const phpHtmlTokens = /<\?|<!\[CDATA\[|<!--|<[a-z!][\w:.-]*/gi;
const phpRawClose = {
  '<script': /<\?|<\/script\s*>/gi,
  '<style': /<\?|<\/style\s*>/gi,
  '<textarea': /<\?|<\/textarea\s*>/gi,
};
const pairs = { '/*': '*/', '<!--': '-->', '{-': '-}', '<#': '#>', '#|': '|#' };
const nestedC = new Set(['rust', 'swift', 'kotlin', 'scala', 'dart']);
const brackets = { '(': ')', '[': ']', '{': '}', '<': '>' };

function matchAt(pattern, source, offset) {
  pattern.lastIndex = offset;
  return pattern.exec(source);
}

function after(source, offset, close) {
  const end = source.indexOf(close, offset);
  return end < 0 ? source.length : end + close.length;
}

// Only called at delimiters, so the preceding backslash runs are disjoint.
function escaped(s, index) {
  let start = index;
  while (s[start - 1] === '\\') start--;
  return (index - start) % 2 === 1;
}

// Stop ordinary strings at EOL for recovery. Raw strings can span lines and use exact fences.
function quoted(s, i, close, multiline = false, escape = '\\', doubled = false, open) {
  if (!escape && multiline && !doubled) return after(s, i, close);
  let depth = 1;
  while (i < s.length) {
    if (escape && s.startsWith(escape, i)) i += escape.length + (s.startsWith('\r\n', i + escape.length) ? 2 : 1);
    else if (doubled && s.startsWith(close + close, i)) i += 2;
    else if (s.startsWith(close, i)) {
      i += close.length;
      if (!--depth) return i;
    } else if (!multiline && /[\r\n]/.test(s[i])) break;
    else {
      if (s[i] === open) depth++;
      i++;
    }
  }
  return i;
}

// A reverse stack indexes every possible body start, even across overlapping
// delimiters. A closer pushes its end offset, which links to the next closer.
function nestedEnds(s, open, close) {
  const top = new Uint32Array(s.length + 1);
  for (let i = s.length - 2; i >= 0; i--) {
    if (s.startsWith(close, i)) top[i] = i + 2;
    else if (s.startsWith(open, i)) {
      const end = top[i + 2];
      top[i] = end ? top[end] : 0;
    } else top[i] = top[i + 1];
  }
  return top;
}

function pythonPrefix(s, start) {
  return /\b(?:fr?|rf)$/i.exec(s.slice(Math.max(0, start - 3), start))?.[0];
}

// Keep nested f-strings on the same stack as replacement fields. A format
// spec is literal text (e.g. #x), but can contain fields of its own.
function pythonString(s, i, fence, prefix, comment) {
  const stack = [{ fence, raw: /r/i.test(prefix) }];
  while (i < s.length && stack.length) {
    const context = stack.at(-1);
    if (context.fence && s.startsWith(context.fence, i)) {
      i += context.fence.length;
      stack.pop();
      continue;
    }
    const ch = s[i++];
    if (ch === '\\') {
      if (s[i] === '{' || context === 'format' && s[i] === '}') continue;
      const named = context.fence && !context.raw && matchAt(/N\{[\w -]+\}/y, s, i);
      i += named ? named[0].length : s.startsWith('\r\n', i) ? 2 : 1;
    } else if (context.fence || context === 'format') {
      if (context.fence && ch === '{' && s[i] === '{') i++;
      else if (ch === '{') stack.push('field');
      else if (context === 'format' && ch === '}') stack.pop();
      else if (context.fence?.length === 1 && /[\r\n]/.test(ch)) stack.pop();
    } else if (context === 'field' && ch === ':') stack[stack.length - 1] = 'format';
    else if ('({['.includes(ch)) stack.push(ch);
    else if (')}]'.includes(ch)) stack.pop();
    else if (ch === '#') i = comment(i - 1, '#');
    else if (/["']/.test(ch)) {
      const nested = pythonPrefix(s, i - 1);
      const delimiter = s.startsWith(ch + ch, i) ? ch.repeat(3) : ch;
      i += delimiter.length - 1;
      if (nested) stack.push({ fence: delimiter, raw: /r/i.test(nested) });
      else i = quoted(s, i, delimiter, delimiter.length === 3);
    }
  }
  return i;
}

// A URL can contain intra-word apostrophes, but stops before separators and quotes.
function urlEnd(s, offset) {
  matchAt(urlTail, s, offset);
  return urlTail.lastIndex;
}

function slashProbe(s, start, noBracketThrough) {
  let i = start + 1, inClass = false, classEnd = 0;
  for (; i < s.length && s[i] !== '\r' && s[i] !== '\n'; i++) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < s.length && s[i + 1] !== '\r' && s[i + 1] !== '\n') i++;
    else if (ch === '[' && !inClass) {
      if (i < noBracketThrough) return { end: i };
      inClass = true;
    } else if (ch === ']' && inClass) {
      inClass = false;
      classEnd = i;
    } else if (!inClass && ch === '/') {
      // Reject comment openers and standalone slashes in paths or prose.
      if (s[i + 1] === '/' || s[i + 1] === '*' || s[i - 1] === ' ' || s[i - 1] === '\t') return { end: i, classEnd };
      const flags = matchAt(regexFlags, s, i + 1);
      if (!flags || /(.).*\1/.test(flags[0])) return { end: i, classEnd };
      return { end: i + 1 + flags[0].length, closed: true };
    }
  }
  return inClass ? { end: i, unclosedClass: true } : { end: i, eol: true };
}

// A delimiter inside a string does not close a call or a returned array.
function phpGroup(s, start, control, nested) {
  const open = s[start], close = open === '[' ? ']' : ')';
  const multiline = open === '[' || !!matchAt(/[ \t]*[\r\n]/y, s, start + 1);
  let depth = 1;
  for (let i = start + 1; i < s.length; i++) {
    const ch = s[i];
    if (!multiline && (ch === '\r' || ch === '\n')) return false;
    if (ch === '"' || ch === "'" || ch === '`') i = quoted(s, i + 1, ch, multiline) - 1;
    else if (ch === open) depth++;
    else if (ch === close && !--depth) {
      if (matchAt(multiline ? /[ \t]*;/y : /[ \t]*[;{]/y, s, i + 1)) return true;
      return !!(control && !nested && !multiline && phpSnippet(s, i + 1, true));
    }
  }
  return false;
}

function phpCall(s, offset, nested) {
  const call = matchAt(/([a-z_\\][\w\\]*)[ \t]*\(/iy, s, offset);
  return !!call && phpGroup(s, offset + call[0].length - 1, /^(?:if|elseif|while|for|foreach)$/i.test(call[1]), nested);
}

// Recognize tagless PHP fragments without mistaking HTML or prose for code.
function phpSnippet(s, offset = 0, nested = false) {
  offset += matchAt(/\s*/y, s, offset)[0].length;
  if (offset >= s.length || s.startsWith('<?', offset)) return false;
  const staticCall = /[a-z_\\][\w\\]*::[a-z_]\w*[ \t]*\(/iy;
  if (matchAt(/\$[a-z_\x80-\xff]|\/[/*]/iy, s, offset) || matchAt(staticCall, s, offset)) return true;
  if (!nested) {
    const branch = matchAt(/else\b[ \t]*/iy, s, offset);
    if (branch) {
      const next = offset + branch[0].length;
      return s[next] === '{' || phpSnippet(s, next, true);
    }
  }
  const statement = matchAt(/(?:echo|print|return|yield|throw|include(?:_once)?|require(?:_once)?)\b[ \t]*/iy, s, offset);
  if (statement) {
    const expr = offset + statement[0].length;
    if (s[expr] === '[') return phpGroup(s, expr);
    if (s[expr] === '"' || s[expr] === "'" || s[expr] === '`') {
      const end = quoted(s, expr + 1, s[expr], true);
      return !!matchAt(/[ \t]*(?:[.,][^;\r\n]+)?;/y, s, end);
    }
    return !!matchAt(/\$|<<<|(?:true|false|null|\d+|\([^)\r\n]*\))[ \t]*(?:;|(?:#|\/\/)[^\r\n]*[\r\n][ \t]*;)/iy, s, expr) ||
      phpCall(s, expr, true) || !!matchAt(staticCall, s, expr);
  }
  return phpCall(s, offset, nested) || !!matchAt(
    /(?:(?:final|abstract|readonly)\s+)*(?:class|interface|trait)\s+\w+\b\s*(?:(?:extends|implements)\s+[\w\\][\w\\,\s]*)?\{|enum\s+\w+(?:\s*:\s*(?:string|int))?\s*\{|namespace\s+[\w\\]+\s*[;{]|use\s+(?:function\s+|const\s+)?[\w\\]+(?:\s+as\s+\w+)?\s*;|function\s+&?\w+\s*\([^)\r\n]*\)\s*(?::\s*\??[\w\\|&]+\s*)?\{|declare\s*\(\s*\w+\s*=|(?:const|static|public|private|protected)\s+(?:\$|function\b|const\b|readonly\b|\??[\w\\|&]+\s+\$|[a-z_]\w*\s*=)/iy,
    s, offset,
  );
}

function scanPhpIsland(s, i, comment, lastClose) {
  const pending = [];
  let match;
  while ((match = matchAt(phpTokens, s, i))) {
    const [token, word] = match;
    const start = match.index;
    i = start + token.length;
    if (pending.length && (token[0] === '\r' || token[0] === '\n')) {
      for (const doc of pending) i = heredoc(s, i, doc);
      pending.length = 0;
    } else if (token === '?>') {
      return i;
    } else if (word) {
      pending.push({ word, indent: true, php: true });
    } else if (token === '"' || token === "'" || token === '`') {
      i = quoted(s, i, token, true);
    } else if (token[0] === '/' || token === '#') {
      if (comment) i = comment(start, token, pairs[token], true);
      else if (token === '/*' && (!lastClose || lastClose['/*'] >= i)) i = after(s, i, '*/');
      else i = matchAt(/[\r\n]|\?>/g, s, i)?.index ?? s.length;
    }
  }
  return s.length;
}

// Single-pass HTML + PHP scan. Outer HTML comments own their full span,
// while PHP islands inside attributes or raw-text tags still emit in order.
function php(s, comment, lastClose) {
  const lastGt = s.lastIndexOf('>');
  let nextPhp = s.indexOf('<?');
  let i = phpSnippet(s) ? scanPhpIsland(s, 0, comment, lastClose) : 0;
  let match;
  while ((match = matchAt(phpHtmlTokens, s, i))) {
    const [token] = match;
    const start = match.index;
    i = start + token.length;
    if (token === '<?') {
      i = scanPhpIsland(s, i, comment, lastClose);
    } else if (token === '<!--') {
      i = comment(start, token);
    } else if (token === '<![CDATA[') {
      i = after(s, i, ']]>');
    } else {
      if (i > lastGt) continue;
      const islands = [];
      let j = i, floor = i, closed = false, selfClosing = false;
      while (j <= lastGt) {
        const delim = matchAt(/[><"']/g, s, j);
        if (!delim) break;
        const ch = delim[0];
        j = delim.index + 1;
        if (ch === '>') {
          let k = delim.index;
          while (k > floor && /\s/.test(s[k - 1])) k--;
          selfClosing = k > floor && s[k - 1] === '/';
          closed = true;
          break;
        }
        if (ch === '<') {
          if (s[j] !== '?') break;
          islands.push(j + 1);
          j = floor = scanPhpIsland(s, j + 1, null, lastClose);
        } else {
          let close = s.indexOf(ch, j);
          while (close >= 0) {
            if (nextPhp >= 0 && nextPhp < j) nextPhp = s.indexOf('<?', j);
            if (nextPhp >= 0 && nextPhp < close) {
              islands.push(nextPhp + 2);
              j = scanPhpIsland(s, nextPhp + 2, null, lastClose);
              if (close < j) close = s.indexOf(ch, j);
            } else {
              j = floor = close + 1;
              break;
            }
          }
          if (close < 0) break;
        }
      }
      if (!closed) {
        if (islands.length) nextPhp = islands[0] - 2;
        continue;
      }
      for (const phpStart of islands) scanPhpIsland(s, phpStart, comment, lastClose);
      i = j;
      const rawClose = !selfClosing && phpRawClose[token.toLowerCase()];
      if (rawClose) {
        let raw;
        while ((raw = matchAt(rawClose, s, i))) {
          i = raw.index + raw[0].length;
          if (raw[0] === '<?') i = scanPhpIsland(s, i, comment, lastClose);
          else break;
        }
        if (!raw) i = s.length;
      }
    }
  }
}

export function extractComments(source, options) {
  const opts = options ?? {};
  const file = opts.filename ?? opts.path ?? '';
  const { fallback = 'none', extended = false } = opts;
  let language = opts.language ?? detectLanguage(file);
  if (!Object.hasOwn(languages, language)) {
    if (fallback !== 'mixed') return [];
    language = 'mixed';
  }
  const spans = [];
  let line = 1, cursor = 0;
  function lineAt(offset) {
    line += source.slice(cursor, offset).match(newline)?.length ?? 0;
    cursor = offset;
    return line;
  }
  function scan(s, lang, base = 0) {
    const mixed = lang === 'mixed';
    let nested;
    const lastClose = mixed || extended ? {
      '/*': s.lastIndexOf('*/'), '<!--': Math.max(s.lastIndexOf('-->'), s.lastIndexOf('--!>')),
    } : null;
    function comment(start, token, close = pairs[token], phpLine = false) {
      const body = start + token.length;
      let end, closed = false;
      if (!close || (lastClose && Object.hasOwn(lastClose, token) && lastClose[token] < body)) {
        end = matchAt(phpLine ? /[\r\n]|\?>/g : /[\r\n]/g, s, body)?.index ?? s.length;
      } else if (token === '<!--') {
        const terminator = matchAt(/--!?>/g, s, body);
        close = terminator?.[0] ?? close;
        closed = !!terminator;
        end = terminator ? terminator.index + close.length : s.length;
      } else if (token === '{-' || token === '#|' || (token === '/*' && nestedC.has(lang))) {
        nested ??= nestedEnds(s, token, close);
        end = nested[body];
        closed = end !== 0;
        if (!closed && extended && token === '/*') end = matchAt(/[\r\n]/g, s, body)?.index ?? s.length;
        else if (!closed) end = s.length;
      } else {
        const index = s.indexOf(close, body);
        closed = index >= 0;
        end = closed ? index + close.length : s.length;
      }
      const startOffset = base + start, endOffset = base + end;
      const raw = s.slice(start, end);
      const text = s.slice(body, closed ? end - close.length : end);
      spans.push({ kind: close ? 'block' : 'line', raw, text, opener: token, startOffset, endOffset,
        startLine: lineAt(startOffset), endLine: lineAt(endOffset) });
      return end;
    }
    if (lang === 'json') return;
    if (/^(js|jsx|tsx|ts)$/.test(lang)) return script(s, lang, comment, base, extended);
    if (/^(yaml|shell|properties|gitignore)$/.test(lang)) return rows(s, lang, comment);
    if (lang === 'php') return php(s, comment, lastClose);
    if (extended && lang === 'css') lang = 'scss';
    let tokens = mixed ? mixedTokens : languages[lang][1];
    if (extended && /^(lua|haskell)$/.test(lang)) tokens = new RegExp('/\\*|' + tokens.source, 'g');
    let i = 0, failedUntil = 0, noBracketThrough = 0, match;
    const pending = [];
    const rubyLocals = lang === 'ruby' ? new Set() : null;
    let rubyTerminators;
    while ((match = matchAt(tokens, s, i))) {
      const [token, a, b] = match;
      const start = match.index;
      i = start + token.length;
      const before = s[start - 1] ?? '';
      if (pending.length && /^[\r\n]/.test(token)) {
        for (const doc of pending) i = heredoc(s, i, doc);
        pending.length = 0;
      } else if (rubyLocals && /^[a-z_]/.test(token)) {
        registerLocals(s, i, rubyLocals);
      } else if (token === '://') i = urlEnd(s, i);
      else if (token === '<!--') i = comment(start, token);
      else if (token === '<![CDATA[') i = after(s, i, ']]>');
      else if (tokens === markup) {
        const tag = matchAt(/(?:[^<>"']|"[^"]*"|'[^']*')*>/y, s, i);
        if (!tag) continue;
        i += tag[0].length;
        if (tag[0].endsWith('/>')) continue;
        if (token.toLowerCase() === '<textarea') {
          const close = matchAt(/<\/textarea\s*>/gi, s, i);
          i = close ? close.index + close[0].length : s.length;
          continue;
        }
        if (!/^<(script|style)$/i.test(token)) continue;
        const scriptTag = token.toLowerCase() === '<script';
        const end = matchAt(scriptTag ? /<\/script\s*>/gi : /<\/style\s*>/gi, s, i);
        const attrs = /"[^"]*"|'[^']*'|(?<!\S)lang\s*=\s*(['"]?)(jsx|tsx?|scss|less)\1(?=\s|>|$)/gi;
        const dialect = [...tag[0].matchAll(attrs)].find(m => m[2])?.[2].toLowerCase();
        const inner = scriptTag ? (/^(jsx|tsx?)$/.test(dialect) ? dialect : 'js')
          : (/^(scss|less)$/.test(dialect) ? 'scss' : 'css');
        if (lang !== 'html') scan(s.slice(i, end?.index), inner, base + i);
        i = end ? end.index + end[0].length : s.length;
      } else if (lang === 'dotenv' && a) i = quoted(s, i, a, true, a === "'" ? '' : '\\');
      else if (lang === 'lua' && a !== undefined) {
        const close = ']' + a + ']';
        i = token.startsWith('--') ? comment(start, token, close) : after(s, i, close);
      } else if (lang === 'swift' && b) i = quoted(s, i, b + a, true, '\\' + a);
      else if (lang === 'rust' && a !== undefined) i = after(s, i, '"' + a);
      else if (lang === 'cpp' && a !== undefined) i = after(s, i, ')' + a + '"');
      else if (lang === 'sql' && token[0] === '$') i = after(s, i, token);
      else if (token.startsWith('<<')) {
        const [, modifier, single, double, bare] = match;
        // A local value followed by <<word is a shift. For ambiguous method
        // calls, index lowercase terminators once instead of searching per word.
        if (!modifier && bare && /[\w)\]]$/.test(prefix(s, start))) {
          const { word, member } = previousWord(s, start);
          if (!member && rubyLocals.has(word)) continue;
          if (/^[a-z_]/.test(bare)) {
            rubyTerminators ??= new Map(Array.from(s.matchAll(/^\w+$/gm), row => [row[0], row.index]));
            if ((rubyTerminators.get(bare) ?? -1) < i) continue;
          }
        }
        pending.push({ word: single ?? double ?? bare, indent: modifier !== '' });
      } else if (lang === 'powershell' && token[0] === '@') {
        const close = matchAt(token === '@"' ? /^"@/gm : /^'@/gm, s, i);
        i = close ? close.index + 2 : s.length;
      } else if (token.toLowerCase() === 'url(') {
        while (i < s.length && s[i] !== ')') {
          const ch = s[i++];
          if (ch === '\\') i++;
          if (ch === '"' || ch === "'") i = quoted(s, i, ch, true);
        }
        i++;
      } else if (token === '$/') i = after(s, i, '/$');
      else if (token[0] === '~' && token.length === 5) i = quoted(s, i, token.slice(2), true);
      else if (token[0] === '%' || token[0] === '~' || token === '/') {
        const beforeToken = prefix(s, start);
        const operand = /(?:^$|[\r\n=(:,!&|?;~{\[<>]|\b(?:return|if|unless|while|when|until|yield))$/.test(beforeToken);
        if (token === '/' && operand) {
          if (mixed) {
            if (start >= failedUntil) {
              // Overlapping probes converge inside a class. An unmatched bracket
              // rules out later classes on this row, but leaves plain regexes viable.
              const probe = slashProbe(s, start, noBracketThrough);
              if (probe.closed) i = probe.end;
              else if (probe.eol) failedUntil = probe.end;
              else noBracketThrough = Math.max(noBracketThrough, probe.unclosedClass ? probe.end : probe.classEnd ?? 0);
            }
          } else i = regexEnd(s, start);
        }
        if (token !== '/' && (token !== '%=' || operand)) {
          const open = token.at(-1);
          i = quoted(s, i, brackets[open] ?? open, true, '\\', false, open);
        }
      } else if (lang === 'csharp' && token.startsWith('@')) i = quoted(s, i, '"', true, '', true);
      else if (/^["'`]+$/.test(token)) {
        if (token === "'" && lang === 'hash' && wordEnd.test(s.slice(Math.max(0, start - 2), start))) continue;
        if (token === "'" && mixed && (/[&<]/.test(before) ||
            wordEnd.test(s.slice(Math.max(0, start - 2), start)) &&
            !mixedStringPrefix.test(s.slice(Math.max(0, start - 4), start)))) continue;
        const triple = /^(java|kotlin|swift|scala|groovy|dart)$/.test(lang) && s.startsWith(token.repeat(3), start);
        const fence = triple ? token.repeat(3) : token;
        const multi = fence.length > 1 || token === '`' || /^(ruby|sql|rust|lua|powershell|lisp)$/.test(lang);
        const raw = (lang === 'dart' && before === 'r') || (lang === 'go' && token === '`') ||
          (token[0] === "'" && /^(sql|toml|powershell)$/.test(lang)) ||
          (multi && /^(kotlin|scala|csharp)$/.test(lang));
        const escape = raw ? '' : lang === 'powershell' ? '`' : '\\';
        const formatted = lang === 'python' && pythonPrefix(s, start);
        i = formatted ? pythonString(s, i, fence, formatted, comment)
          : quoted(s, i, fence, multi, escape, lang === 'powershell');
      } else if (lang === 'swift' && token[0] === '#') continue;
      else if (/^(\/[/!*]|#|--|;|\{-|<#)/.test(token)) {
        if (token === '--' && s.startsWith('<!', start - 2)) continue;
        if (mixed && !mixedBoundary(s, start, token, lastClose)) continue;
        if (lang === 'hash' && /[$\{]/.test(before)) continue;
        i = comment(start, token);
      }
    }
  }
  const ts = language === 'js' && /\.[cm]?ts$/i.test(file);
  scan(source, ts ? 'ts' : language);
  return spans;
}

function skipSpaceLeft(s, end) {
  while (end && /[ \t]/.test(s[end - 1])) end--;
  return end;
}

function previousWord(s, offset) {
  const end = skipSpaceLeft(s, offset);
  let start = end;
  while (start && /\w/.test(s[start - 1])) start--;
  const before = skipSpaceLeft(s, start);
  const dot = s[before - 1] === '.' && s[before - 2] !== '.';
  const member = dot || s.endsWith('::', before);
  return { word: s.slice(start, end), before, member };
}

// Walk a simple parallel assignment backwards from the name before '='.
function registerLocals(s, offset, locals) {
  const names = [];
  const last = offset;
  while (offset > 0) {
    let target = previousWord(s, offset);
    if (!target.word) break;
    if (!target.member && /^[a-z_]/.test(target.word) && !/[@$]/.test(s[target.before - 1] ?? '')) {
      // In a call like f(a, b = 1), only b is assigned.
      if (offset === last) locals.add(target.word);
      names.push(target.word);
    }
    while (target.member) {
      const width = s[target.before - 1] === '.' ? 1 : 2;
      target = previousWord(s, target.before - width);
    }
    const before = target.before - 1;
    if (before < 0 || /[;\r\n]/.test(s[before])) {
      for (const name of names) locals.add(name);
      return;
    }
    if (s[before] !== ',') break;
    offset = before;
  }
}

// Only the previous word or operator matters. Whitespace runs are disjoint.
function prefix(s, offset) {
  const end = skipSpaceLeft(s, offset);
  return s.slice(Math.max(0, end - 10), end);
}

function mixedBoundary(s, start, token, lastClose) {
  const before = s[start - 1] ?? '';
  const body = start + token.length;
  const prev = prefix(s, start);
  if (token === '/*') {
    if (start && !/\s/.test(before)) {
      if (/[\w./*-]/.test(before)) {
        if (body > lastClose['/*'] || s.startsWith('*/', body) ||
            matchAt(/\/\*|\*\/|[\r\n]/g, s, body)?.[0] !== '*/') return false;
      } else if (body > lastClose['/*'] || matchAt(/\/\*|\*\//g, s, body)?.[0] !== '*/') return false;
    }
    return !prev.endsWith('=') || !matchAt(/[ \t]*(?:[&#;|]|[\r\n]\s*#)/y, s, body);
  }
  if (token[0] === '#') {
    if (start && !/[\s;,]/.test(before)) return false;
    return token !== '#' || !matchAt(/(?:(?:define|include|ifdef|ifndef|elif|else|endif|undef|pragma)\b|[\w-]+[ \t]*[=;({.])/y, s, body);
  }
  if (token.startsWith('//')) {
    if (start && !/[\s;,)\]}"']/.test(before)) return false;
    if (token === '//' && (before === ')' || before === ']') && matchAt(/[\w($]/y, s, body)) return false;
    return token !== '//' || !/[\w)\]]$/.test(prev) || !matchAt(/[ \t]*[\w.]+[ \t]+#(?!\d)/y, s, body);
  }
  if (start && !/\s/.test(before)) return false;
  if (token[0] === ';') return !prev || /[\r\n]$/.test(prev);
  return token !== '--' || !matchAt(/[\w-]/y, s, body);
}

function heredoc(s, offset, { word, indent, php, tabs, join }) {
  let partial = null;
  while (offset < s.length) {
    const row = matchAt(physicalRow, s, offset)[0];
    let value = row.replace(/[\r\n]+$/, '');
    if (indent && !partial) value = value.replace(tabs ? /^\t+/ : /^[ \t]+/, '');
    offset += row.length;
    if (join) {
      let end = value.length;
      while (value[end - 1] === '\\') end--;
      if ((value.length - end) % 2 && /[\r\n]$/.test(row)) {
        partial = (partial ?? '') + value.slice(0, -1);
        continue;
      }
      value = (partial ?? '') + value;
      partial = null;
    }
    if (php && value.startsWith(word) && !/\w/.test(value[word.length] ?? '')) {
      return offset - row.trimStart().length + word.length;
    }
    if (value === word) break;
  }
  return offset;
}

function shellWord(s, start) {
  const part = /\$'((?:\\.|[^'\\])*)'|'([^']*)'|\$?"((?:\\.|[^"\\])*)"|\\(.)|([^\s\\;|&<>()'"$]+|\$)/y;
  const escapes = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
  let word = '', match;
  let end = start;
  while ((match = matchAt(part, s, end))) {
    const [, ansi, single, double, escaped, plain] = match;
    word += single ?? double?.replace(/\\(["$`\\])/g, '$1') ?? escaped ?? plain ??
      ansi.replace(/\\(x[\da-fA-F]{1,2}|u[\da-fA-F]{1,4}|U[\da-fA-F]{1,8}|[0-7]{1,3}|.)/g, (_, code) => {
        if (code.length === 1 && !/\d/.test(code)) return escapes[code] ?? code;
        const n = /^\d/.test(code) ? parseInt(code, 8) : parseInt(code.slice(1), 16);
        return n <= 0x10ffff ? String.fromCodePoint(n) : _;
      });
    end = part.lastIndex;
  }
  return { word, end, join: !/['"\\]/.test(s.slice(start, end)) };
}

// Line-oriented syntaxes retain only the scalar, quote or substitution state that crosses a newline.
function rows(s, lang, comment) {
  const stack = [], docs = [];
  let quote, ansi, continued, block, plainIndent, flow = 0;
  for (let offset = 0; offset < s.length;) {
    const start = offset;
    const row = matchAt(physicalRow, s, offset)[0];
    offset += row.length;
    const line = row.replace(/[\r\n]+$/, '');
    const indent = line.search(/\S/);
    if (lang === 'properties' || lang === 'gitignore') {
      if (lang === 'gitignore' ? line[0] === '#' : !continued && /^[#!]$/.test(line[indent])) {
        comment(start + indent, line[indent]);
      } else {
        let end = line.length;
        while (line[end - 1] === '\\') end--;
        continued = (line.length - end) % 2;
      }
      continue;
    }
    if (indent < 0) continue;
    if (lang === 'yaml') {
      if (block && indent > block.parent) {
        block.width ??= indent;
        if (indent >= block.width) continue;
      }
      block = null;
      let plain = indent > plainIndent, parent = plain ? plainIndent : indent;
      const mapping = /^ *(?:- +)*/.exec(line)[0].length;
      let tagBoundary = -1;
      const first = /^---(?:\s|$)/.test(line) ? 3 : indent;
      for (let i = first; i < line.length; i++) {
        const ch = line[i], next = line[i + 1];
        if (quote) {
          if (quote === '"' && ch === '\\' || quote === "'" && ch === "'" && next === "'") i++;
          else if (ch === quote) quote = null;
        } else if (ch === '#' && (!i || /\s/.test(line[i - 1]))) {
          comment(start + i, '#');
          plain = false;
          break;
        } else if (/\s/.test(ch)) continue;
        else if (ch === ':' && (!next || /\s/.test(next) || flow && !plain)) {
          parent = mapping;
          plain = false;
        } else if (flow && ',]}'.includes(ch)) {
          if (ch !== ',') flow--;
          plain = false;
        } else if (!plain && '[{'.includes(ch)) flow++;
        else if (!plain && '-?'.includes(ch) && (!next || /\s/.test(next))) parent = i;
        else if (!plain && '!&'.includes(ch)) {
          // A failed verbatim tag probe covers the rest of this non-whitespace run.
          if (ch === '!' && next === '<' && i >= tagBoundary) {
            tagBoundary = matchAt(/[>\s]/g, line, i + 2)?.index ?? line.length;
            if (line[tagBoundary] === '>') {
              i = tagBoundary;
              continue;
            }
          }
          i += matchAt(/[!&][^\s,[\]{}]*/y, line, i)[0].length - 1;
        } else if (!plain && /["']/.test(ch)) quote = ch;
        else if (!plain && !flow && '|>'.includes(ch)) {
          const width = Number(matchAt(/[|>][+-]?([1-9])?/y, line, i)[1]);
          block = { parent, width: width ? parent + width : null };
        } else if (!block) plain = true;
      }
      plainIndent = plain && !flow ? parent : undefined;
      continue;
    }
    let boundary = true;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i], frame = stack.at(-1), word = boundary;
      boundary = false;
      if (ch === '\\' && (quote !== "'" || ansi)) i++;
      else if (quote !== "'" && line.startsWith('$(', i)) {
        stack.push({ quote, substitution: true, math: line[i + 2] === '(' });
        quote = null;
        boundary = true;
        i++;
      } else if (quote) {
        if (ch === quote) quote = ansi = null;
      } else if (line.startsWith("$'", i)) {
        quote = "'";
        ansi = true;
        i++;
      } else if (/["']/.test(ch)) quote = ch;
      else if (ch === '#' && word) {
        comment(start + i, '#');
        break;
      } else if (word && matchAt(/case\s/y, line, i) && /(?:^|[;&|(){]|\b(?:then|else|do|if))$/.test(prefix(line, i))) {
        stack.push({ case: true });
      } else if (frame?.case && word && matchAt(/esac(?=[\s;)|&]|$)/y, line, i) &&
          /(?:^|[;&|)]|\bin)$/.test(prefix(line, i))) stack.pop();
      else if (ch === '(') {
        stack.push({ math: frame?.math || line[i + 1] === '(' });
        boundary = true;
      } else if (ch === ')') {
        if (!frame?.case) quote = stack.pop()?.quote;
        boundary = !frame?.substitution;
      } else if (!frame?.math && ch === '<' && line[i - 1] !== '<' && line[i + 1] === '<' && line[i + 2] !== '<') {
        const prefix = matchAt(/<<-?[ \t]*/y, line, i)[0];
        const doc = shellWord(line, i + prefix.length);
        if (doc.end > i + prefix.length) docs.push({ ...doc, indent: prefix[2] === '-', tabs: true });
        i = doc.end - 1;
      } else boundary = /[\s;&|<>]/.test(ch);
    }
    for (const doc of docs) offset = heredoc(s, offset, doc);
    docs.length = 0;
  }
}

// Consume a malformed character class once. Retrying every slash inside it can be quadratic.
function regexEnd(s, start, fragment = false) {
  let inClass = false;
  for (let i = start + 1; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\r' || ch === '\n') return i;
    if (fragment && !inClass) {
      const groupedQuote = i === start + 2 && s[i - 1] === '(' && s[i + 1] === ')';
      const stringOperand = !groupedQuote && /["'\x60]/.test(ch) && /[(,=+?:\s]/.test(s[i - 1]);
      if (ch === ';' || stringOperand) return i;
    }
    if (ch === '\\' && !/[\r\n]/.test(s[i + 1])) i++;
    else if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) return i + 1;
  }
  return s.length;
}

function ofFragment(s, offset, probe) {
  // A malformed character class may contain many more apparent fragments.
  if (offset < probe.end) return false;
  const open = matchAt(/[ \t]*\/(?![/*])/y, s, offset);
  if (!open) return false;
  const slash = offset + open[0].length - 1;
  const end = regexEnd(s, slash, true);
  probe.end = end;
  if (s[end - 1] !== '/' || !matchAt(/\.[a-z_$][\w$]*\s*\(/iy, s, end)) return false;
  // A grouped quote can also start a string operand containing the apparent
  // method call. Stop at the next slash to keep successive probes disjoint.
  const quote = s[slash + 2];
  if (s[slash + 1] !== '(' || !/["'\x60]/.test(quote)) return true;
  const boundary = matchAt(/["'\x60/;\r\n]/g, s, end);
  return boundary?.[0] !== quote || s[boundary.index - 1] !== ')';
}

// JSX text can contain arbitrarily many overlapping apparent comments. Build a
// suffix table once so every speculative trivia skip is a single indexed read.
function triviaEnds(s) {
  const next = new Uint32Array(s.length + 1);
  let lineEnd = s.length;
  let blockEnd = -1;
  next[s.length] = s.length;
  for (let i = s.length - 1; i >= 0; i--) {
    const ch = s[i];
    if (ch === '\r' || ch === '\n') lineEnd = i;
    // A closer must begin after both opener characters, including in /*/ sequences.
    if (s.startsWith('*/', i + 2)) blockEnd = i + 2;
    if (/\s/.test(ch)) next[i] = next[i + 1];
    else if (ch === '/' && s[i + 1] === '/') next[i] = next[lineEnd];
    else if (ch === '/' && s[i + 1] === '*' && blockEnd >= i + 2) next[i] = next[blockEnd + 2];
    else next[i] = i;
  }
  return next;
}

// Carry the token before each run of trivia to its end. The first token
// wins over punctuation inside a comment. Still inspect apparent line comments
// because rendered JSX text can precede another signature on the same line.
function signatureRegexStarts(s, trivia) {
  const starts = new Uint8Array(s.length);
  const keyword = /^(return|throw|case|typeof|void|delete|yield|await|else|do|in|instanceof|of)$/;
  const operand = /^(?:=>|return|[=({\[,!?:;])$/;
  const tokens = /=>|[\p{ID_Continue}$]+|\S/gu;
  const before = new Map();
  let resume = trivia[0];
  let previous = '', match;
  while ((match = tokens.exec(s))) {
    const [token] = match;
    // A quote or nested opener in a comment cannot extend its boundary.
    const inTrivia = match.index < resume;
    if (before.has(match.index)) {
      previous = before.get(match.index);
      before.delete(match.index);
    }
    if (operand.test(previous)) {
      if (token === '/' && trivia[match.index] === match.index) {
        starts[match.index] = 1;
        if (!inTrivia) tokens.lastIndex = regexEnd(s, match.index);
      } else if (!inTrivia && /["'\x60]/.test(token)) tokens.lastIndex = quoted(s, tokens.lastIndex, token);
    }
    const member = previous === '.' || previous === '#';
    const postfix = token === '!' && /[\p{ID_Continue}$)\]}"'\x60]$/u.test(previous) && !keyword.test(previous);
    previous = postfix || (member && keyword.test(token)) ? 'value' : token;
    const next = trivia[tokens.lastIndex];
    if (!inTrivia) resume = next;
    if (next > tokens.lastIndex && next <= resume && !before.has(next)) before.set(next, previous);
  }
  return starts;
}

// Every position can start a probe, including positions after rendered JSX
// quotes or slashes. Work backwards, jumping over each balanced group once.
function signatureEnds(s, trivia) {
  const close = new Uint32Array(s.length + 1);
  const group = new Uint32Array(s.length + 1);
  const arrow = new Uint8Array(s.length + 1);
  const lineComment = new Uint8Array(s.length + 1);
  const quotes = {};
  const regexStarts = signatureRegexStarts(s, trivia);
  let literalEnd = 0, classEnd = 0;
  close[s.length] = group[s.length] = s.length;
  for (let i = s.length - 1; i >= 0; i--) {
    const ch = s[i];
    lineComment[i] = /\s/.test(ch) ? lineComment[i + 1] : s.startsWith('//', i);
    let next = i + 1;
    // For each suffix, track the next regex terminator starting outside
    // or inside a character class. Slashes within [...] cannot close it.
    if (ch === '\r' || ch === '\n') literalEnd = classEnd = 0;
    else if (ch === ']' && !escaped(s, i)) classEnd = literalEnd;
    else if (ch === '[' && !escaped(s, i)) literalEnd = classEnd;
    else if (ch === '/' && !escaped(s, i)) {
      if (literalEnd && regexStarts[i]) next = literalEnd;
      literalEnd = i + 1;
    }
    if (s.startsWith('=>', i)) {
      arrow[i] = 1;
      close[i] = close[i + 2];
      group[i] = group[i + 2];
      continue;
    }
    if (')}]>'.includes(ch) || (next === i + 1 && s.startsWith('/>', i))) {
      close[i] = i;
      // A greater-than comparison inside a default expression cannot end its parameter list.
      group[i] = ')}]'.includes(ch) ? i : group[next];
      continue;
    }
    if (trivia[i] > i) next = trivia[i];
    else if (brackets[ch]) {
      const end = ch === '<' ? close[next] : group[next];
      if (s[end] === brackets[ch]) next = end + 1;
    } else if (/["'\x60]/.test(ch) && !escaped(s, i)) {
      next = quotes[ch] ?? next;
      quotes[ch] = i + 1;
    }
    close[i] = close[next];
    group[i] = group[next];
    if (ch !== ';') arrow[i] = arrow[next];
  }
  return { close, group, arrow, lineComment };
}

// A closing tag distinguishes rendered parentheses from a generic signature.
function genericProbe(s) {
  const closes = new Map();
  for (const tag of s.matchAll(/<\/([\w$]+)\s*>/g)) closes.set(tag[1], tag.index);
  let trivia, ends;
  return function generic(start, typed) {
    function next(pattern) {
      if (s[start] === '/' || /\s/.test(s[start] ?? '')) {
        trivia ??= triviaEnds(s);
        start = trivia[start];
      }
      const match = matchAt(pattern, s, start);
      if (match) start = pattern.lastIndex;
      return match?.[0];
    }
    const name = next(/[\w$]+/y);
    if (!name) return false;
    const tail = next(/extends\b|[,=>]|[\w$]+/y);
    const hasTag = !typed && (closes.get(name) ?? -1) >= start;
    if (tail === '>') return !hasTag && !!next(/\(/y);
    if (tail === 'extends') {
      if (next(/=|\/?>/y)) return false;
      const constraint = start;
      const word = next(/[\w$]+/y);
      if ((word && next(/-/y)) || next(/\{\s*\.\.\./y)) return false;
      const modifier = /^(keyof|readonly|typeof|unique|infer|abstract|new)$/.test(word);
      if (word && !modifier && next(/(?!extends\b)[\w$]+/y)) return false;
      trivia ??= triviaEnds(s);
      ends ??= signatureEnds(s, trivia);
      start = ends.close[constraint];
      if (s[start] !== '>') return false;
      start++;
      if (typed) return true;
      // A line comment here is rendered JSX, even if the next line is an arrow.
      if (hasTag && ends.lineComment[start]) return false;
      if (!next(/\(/y)) return false;
      if (!hasTag) return true;
      start = ends.group[start];
      if (s[start] !== ')') return false;
      start++;
      return !!next(/=>/y) || !!next(/:/y) && !!ends.arrow[start];
    }
    return (name === 'const' && !!tail) || tail === ',' || tail === '=';
  };
}

function script(s, lang, comment, base, extended) {
  const code = /\/\/|\/\*|=>|\.\.\.|\?\.|\+\+|--|\d+\.(?!\.)|[\p{ID_Continue}$]+|\S/gu;
  const modes = {
    code, template: /\\[\s\S]|`|\$\{/g, text: /<\/[\w.$:-]*\s*>|[<{]/g,
    tag: /\/\/|\/\*|=>|\/>|[<>"'`{]/g,
  };
  const generic = lang === 'js' || lang === 'tsx' ? genericProbe(s) : null;
  const fragmentProbe = { end: 0 };
  // Braces and substitutions resume their enclosing mode. Parentheses remember
  // whether a closing head can precede a regex statement or completes a value.
  const stack = [];
  const parens = [];
  let mode = 'code';
  let previous = ';';
  let operand = true;
  let tagDepth = 0;
  let pendingFunction, classParens, returnTypeDepth;
  let constraintDepth = 0;
  let typeDepth, annotation, declarationName;
  let i = 0, last = 0, match;
  while ((match = matchAt(modes[mode], s, i))) {
    let [token] = match;
    const start = match.index;
    i = start + token.length;
    if (token.startsWith('//') || token === '/*' || base + start === 0 && s.startsWith('#!')) {
      i = comment(start, token === '#' ? '#!' : token);
      continue;
    }
    const newLine = /[\r\n]/.test(s.slice(last, start));
    last = i;
    const statement = /^(;|:block|:control|:declaration|else|do|try|catch|finally)$/.test(previous);
    if (mode === 'template' && token[0] === '\\') continue;
    if (token === '`' && mode !== 'template') {
      stack.push(mode);
      mode = 'template';
      continue;
    }
    if (mode === 'tag' && token === '<') tagDepth++;
    else if (mode === 'tag' && token === '>') {
      if (tagDepth) tagDepth--;
      else mode = 'text';
    } else if (token === '<' && (mode === 'text' || lang !== 'ts' && operand && /[a-z_$>]/i.test(s[i] ?? '') &&
        !generic?.(i, typeDepth != null || annotation))) {
      stack.push(mode);
      tagDepth = 0;
      mode = 'tag';
    } else if (token === '{' || token === '${') {
      const body = !constraintDepth && classParens === parens.length;
      const typed = returnTypeDepth === stack.length && !/^[:|&<,]$/.test(previous);
      if (body) classParens = undefined;
      if (typed) returnTypeDepth = undefined;
      const block = mode === 'code' && (statement || typed || body);
      stack.push(block ? ':block' : mode);
      mode = 'code';
      previous = block ? ':block' : '{';
      operand = true;
    } else if (token === '}' || token === '`' || token === '/>' || token.startsWith('</')) {
      if (token === '/>') tagDepth = 0;
      const parent = stack.pop();
      operand = parent === ':block';
      mode = operand ? 'code' : parent ?? 'code';
      previous = operand ? ':block' : 'value';
      if (typeDepth === stack.length) typeDepth = undefined;
    } else if (token === '"' || token === "'") {
      const attr = mode === 'tag' && !tagDepth;
      i = quoted(s, i, token, attr, attr ? '' : '\\');
      previous = 'value';
      operand = false;
    } else if (mode === 'code') {
      if (token === '/' && operand) {
        i = regexEnd(s, start);
        token = 'value';
      }
      // A member named "return" or "if" is a value. A control head admits a statement.
      if ((previous === '.' || previous === '?.' || previous === '#') && /^[\p{ID_Start}$_]/u.test(token)) token = 'value';
      if (typeDepth === stack.length && (token === ';' || newLine && !operand)) typeDepth = undefined;
      if (/^(type|interface)$/.test(token) && (statement || newLine || previous === 'export') &&
          matchAt(/\s+[\w$]/y, s, i)) typeDepth = stack.length;
      annotation = token === ':' && (declarationName || previous === ':declaration');
      declarationName = /^[\p{ID_Start}$_]/u.test(token) &&
        (/^(const|let|var)$/.test(previous) || parens.length && /^[,(]$/.test(previous));
      if (token === ':' && previous === ':declaration') returnTypeDepth = stack.length;
      if (!constraintDepth && /^[:,;]$/.test(token)) {
        pendingFunction = undefined;
        if (token !== ',') classParens = undefined;
        if (token === ';') returnTypeDepth = undefined;
      }
      if ((pendingFunction || classParens != null) && token === '<') constraintDepth++;
      if (constraintDepth && token === '>') constraintDepth--;
      const declaration = statement || newLine && !operand || /^(export|default|:asyncDecl|abstract|declare)$/.test(previous);
      if (token === 'function') pendingFunction = declaration ? ':declaration' : ')';
      if (token === 'class' && declaration) classParens = parens.length;
      if (token === 'async' && declaration) token = ':asyncDecl';
      if (token === '(') {
        const control = /^(if|while|with|catch|switch)$/.test(previous);
        const head = previous === 'for' ? ':for' : control ? ':control' : ')';
        parens.push(constraintDepth ? ')' : pendingFunction ?? head);
        if (!constraintDepth) pendingFunction = undefined;
      }
      if (token === ')') {
        const head = parens.pop();
        token = head === ':for' ? ':control' : head ?? ')';
      }
      if (token === 'of') {
        const binding = /^(const|let|var)$/.test(previous);
        const separator = parens.at(-1) === ':for' && !operand && !binding;
        // Extended scanning also accepts an isolated 'of /pattern/.method' loop fragment.
        const fragment = extended && statement && ofFragment(s, i, fragmentProbe);
        if (separator || fragment) token = ':of';
      }
      if (parens.at(-1) === ':for' && (token === ';' || token === ':of')) parens[parens.length - 1] = ':control';
      const postfix = token === '!' && !newLine && !operand;
      const typeEnd = typeDepth === stack.length && (token === '>' || token === 'void');
      operand = !postfix && !typeEnd &&
        /^(:control|return|throw|case|typeof|void|delete|yield|await|default|else|do|in|instanceof|:of|=>|\.\.\.|[([?;=:,!&|+*/%<>~^-])$/.test(token);
      previous = previous === 'for' && token === 'await' ? 'for' : token;
    }
  }
}
