// Each row selects a token stream. Only syntax with context-dependent boundaries needs a hook.
const slash = /\/\/[/!]?|\/\*|["']/g;
const triple = /#|"""|'''|["']/g;
const markup = /<!--|<[a-z!?][\w:.-]*/gi;
const rubyTokens = /\r\n?|\n|(?<![<\w)\]"'])<<([~-]?)(?:'([^']+)'|"([^"]+)"|(\w+))|\?\\?["']|%[qQwWiIxsr]?[^\w\s]|[/#"'\x60]/g;
const languages = {
  js: ['js mjs cjs ts mts cts'], jsx: ['jsx mjsx cjsx'], tsx: ['tsx mtsx ctsx'],
  vue: ['vue', markup], svelte: ['svelte', markup],
  html: ['html htm xhtml xml svg', markup], c: ['c m mm', slash],
  cpp: ['cc cpp cxx h hh hpp hxx', /\/\/[/!]?|\/\*|R"([^\s()\\]{0,16})\(|\b\d(?:[eEpP][+-]|'\w|[\w.])*|["']/g],
  csharp: ['cs', /\/\/[/!]?|\/\*|@\$?"|"{3,}|["']/g],
  java: ['java', slash], kotlin: ['kt kts', slash],
  swift: ['swift', /\/\/[/!]?|\/\*|(#+)("""(?=[\r\n]|$)|")|#+|["']/g],
  go: ['go', /\/\/[/!]?|\/\*|["'`]/g],
  rust: ['rs', /\/\/[/!]?|\/\*|\b[bc]?r(#*)"|'[\p{L}_][\p{L}\d_]*(?![\p{L}\d_'])|["']/gu],
  zig: ['zig', /\/\/[/!]?|\\\\[^\r\n]*|["']/g],
  scala: ['scala sc', slash], dart: ['dart', slash],
  groovy: ['groovy gradle', /\/\/[/!]?|\/\*|\$\/|[/"']/g],
  php: ['php phtml', /\r\n?|\n|\/\/[/!]?|\/\*|#(?!\[)|<<<[ \t]*['"]?(\w+)['"]?|["'`]/g],
  python: ['py pyw pyi', triple], ruby: ['rb', rubyTokens],
  perl: ['pl pm', /(?<!\$)#|%r\{|[/"'\x60]/g],
  elixir: ['ex exs', /~[a-zA-Z][\/|"'([{<]|#|"""|'''|["']/g],
  shell: ['sh bash zsh ksh fish'],
  powershell: ['ps1 psm1 psd1', /<#|#|@["'](?=[\r\n])|`[\s\S]|["']/g],
  yaml: ['yaml yml'], toml: ['toml', triple],
  css: ['css', /\burl\(|\/\*|["']/gi],
  scss: ['scss less', /\burl\(|\/\/|\/\*|["']/gi],
  sql: ['sql', /--|\/\*|(?<![\w$])\$(?:[a-z_]\w*)?\$|["'`]/gi],
  lua: ['lua', /(?:--)?\[(=*)\[|--|["']/g],
  haskell: ['hs lhs', /\{-|--|"|(?<![\w'])'/g],
  lisp: ['lisp lsp el clj cljc cljs scm rkt', /;|"|#\|/g],
  ini: ['ini asm', /;|["']/g],
  properties: ['properties'], gitignore: ['gitignore'],
  hash: ['mk mak tcl env conf r dockerfile', /#|["']/g],
  json: ['json'], jsonc: ['jsonc json5', slash],
};
const mixedTokens = /<!--|\/\*|\/\/[/!]?|--+|#+|;+|\*(?!\/)|%r\{|"""|'''|[/"'\x60]/g;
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
  return /^(?:(?:gnu|bsd)?makefile|dockerfile|containerfile|\.env)(\.|$)/.test(name) ? 'hash' : 'unknown';
}

const physicalRow = /[^\r\n]*(?:\r\n?|\n|$)/y;
const newline = /\r\n?|\n/g;
const pairs = { '/*': '*/', '<!--': '-->', '{-': '-}', '<#': '#>', '#|': '|#' };
const nested = new Set(['rust', 'swift', 'kotlin', 'scala', 'dart', 'haskell', 'lisp']);
const brackets = { '(': ')', '[': ']', '{': '}', '<': '>' };

function matchAt(pattern, source, offset) {
  pattern.lastIndex = offset;
  return pattern.exec(source);
}

function after(source, offset, close) {
  const end = source.indexOf(close, offset);
  return end < 0 ? source.length : end + close.length;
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

export function extractComments(source, options = {}) {
  let { filename, language = detectLanguage(filename), fallback = 'none', extended = false } = options;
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
    const lastClose = (mixed || extended) && {
      '/*': s.lastIndexOf('*/'), '<!--': Math.max(s.lastIndexOf('-->'), s.lastIndexOf('--!>')),
    };
    function comment(start, token, close = pairs[token]) {
      const body = start + token.length;
      let end, closed = false;
      if (!close || lastClose[token] < body) {
        end = matchAt(/[\r\n]/g, s, body)?.index ?? s.length;
      } else if (token === '<!--') {
        const terminator = matchAt(/--!?>/g, s, body);
        close = terminator?.[0] ?? close;
        closed = !!terminator;
        end = terminator ? terminator.index + close.length : s.length;
      } else if (nested.has(lang) && pairs[token]) {
        const delimiters = token === '/*' ? /\/\*|\*\//g : token === '{-' ? /\{-|-\}/g : /#\||\|#/g;
        delimiters.lastIndex = body;
        let depth = 1, part;
        while (depth && (part = delimiters.exec(s))) depth += part[0] === token ? 1 : -1;
        closed = !depth;
        end = depth ? s.length : delimiters.lastIndex;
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
    if (/^(js|jsx|tsx|ts)$/.test(lang)) return script(s, lang, comment);
    if (/^(yaml|shell|properties|gitignore)$/.test(lang)) return rows(s, lang, comment);
    if (extended && lang === 'css') lang = 'scss';
    let tokens = mixed ? mixedTokens : languages[lang][1];
    if (extended && /^(lua|haskell)$/.test(lang)) tokens = new RegExp('/\\*|' + tokens.source, 'g');
    let i = 0, match;
    const pending = [];
    while ((match = matchAt(tokens, s, i))) {
      const [token, a, b] = match;
      const start = match.index;
      i = start + token.length;
      const before = s[start - 1] ?? '';
      if (pending.length && /^[\r\n]/.test(token)) {
        for (const doc of pending) i = heredoc(s, i, doc);
        pending.length = 0;
      } else if (token === '<!--') i = comment(start, token);
      else if (tokens === markup) {
        const tag = matchAt(/(?:[^<>"']|"[^"]*"|'[^']*')*>/y, s, i);
        if (!tag) continue;
        i += tag[0].length;
        if (!/^<(script|style)$/i.test(token) || tag[0].endsWith('/>')) continue;
        const scriptTag = token.toLowerCase() === '<script';
        const end = matchAt(scriptTag ? /<\/script\s*>/gi : /<\/style\s*>/gi, s, i);
        const attrs = /"[^"]*"|'[^']*'|(?<!\S)lang\s*=\s*(['"]?)(jsx|tsx?|scss|less)\1(?=\s|>|$)/gi;
        const dialect = [...tag[0].matchAll(attrs)].find(m => m[2])?.[2].toLowerCase();
        const inner = scriptTag ? (/^(jsx|tsx?)$/.test(dialect) ? dialect : 'js')
          : (/^(scss|less)$/.test(dialect) ? 'scss' : 'css');
        if (lang !== 'html') scan(s.slice(i, end?.index), inner, base + i);
        i = end ? end.index + end[0].length : s.length;
      } else if (lang === 'lua' && a !== undefined) {
        const close = ']' + a + ']';
        i = token.startsWith('--') ? comment(start, token, close) : after(s, i, close);
      } else if (lang === 'swift' && b) i = quoted(s, i, b + a, true, '\\' + a);
      else if (lang === 'rust' && a !== undefined) i = after(s, i, '"' + a);
      else if (lang === 'cpp' && a !== undefined) i = after(s, i, ')' + a + '"');
      else if (lang === 'sql' && token[0] === '$') i = after(s, i, token);
      else if (token.startsWith('<<')) {
        const word = match.slice(2).find(part => part !== undefined) ?? a;
        pending.push({ word, indent: !!a, php: lang === 'php' });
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
      else if (token[0] === '%' || token[0] === '~' || token === '/') {
        const beforeToken = prefix(s, start);
        const operand = /(?:^$|[\r\n=(:,!&|?;~{\[<>]|\b(?:return|if|unless|while|when|until|yield))$/.test(beforeToken);
        if (token === '/' && operand) i = regexEnd(s, start);
        if (token !== '/' && (token !== '%=' || operand)) {
          const open = token.at(-1);
          i = quoted(s, i, brackets[open] ?? open, true, '\\', false, open);
        }
      } else if (lang === 'csharp' && token.startsWith('@')) i = quoted(s, i, '"', true, '', true);
      else if (/^["'`]+$/.test(token)) {
        if (token === "'" && lang === 'hash' && /\w/.test(before)) continue;
        if (token === "'" && mixed && /[&<]/.test(before)) continue;
        const triple = /^(java|kotlin|swift|scala|groovy|dart)$/.test(lang) && s.startsWith(token.repeat(3), start);
        const fence = triple ? token.repeat(3) : token;
        const multi = fence.length > 1 || token === '`' || /^(ruby|sql|rust|lua|php|powershell)$/.test(lang);
        const raw = (lang === 'dart' && before === 'r') || (lang === 'go' && token === '`') ||
          (token[0] === "'" && /^(sql|toml|powershell)$/.test(lang)) ||
          (multi && /^(kotlin|scala|csharp)$/.test(lang));
        const escape = raw ? '' : lang === 'powershell' ? '`' : '\\';
        i = quoted(s, start + fence.length, fence, multi, escape, lang === 'powershell');
      } else if (lang === 'swift' && token[0] === '#') continue;
      else if (/^(\/[/!*]|#|--|;|\*|\{-|<#)/.test(token)) {
        if (token === '--' && s.startsWith('<!', start - 2)) continue;
        if (extended && token === '*') continue;
        if (mixed && !mixedBoundary(s, start, token)) continue;
        if (lang === 'hash' && /[$\{]/.test(before)) continue;
        i = comment(start, token);
      }
    }
  }
  const ts = language === 'js' && /\.[cm]?ts$/i.test(filename);
  scan(source, ts ? 'ts' : language);
  return spans;
}

// Only the previous word or operator matters. Whitespace runs are disjoint.
function prefix(s, end) {
  while (end && /[ \t]/.test(s[end - 1])) end--;
  return s.slice(Math.max(0, end - 10), end);
}

function mixedBoundary(s, start, token) {
  if (start && !/\s/.test(s[start - 1])) return false;
  const rest = s.slice(start + token.length);
  const prev = prefix(s, start);
  if (/^[;*]/.test(token)) return !prev || /[\r\n]$/.test(prev);
  if (token === '/*') return !prev.endsWith('=') || !/^[ \t]*(?:[&#;|]|[\r\n]\s*#)/.test(rest);
  if (token === '--') return !/^[\w-]/.test(rest);
  if (token === '#') return !/^\w+[ \t]*[=;({.]/.test(rest);
  return token !== '//' || !/[\w)\]]$/.test(prev) || !/^[^\r\n/]*#/.test(rest);
}

function heredoc(s, offset, { word, indent, php, tabs }) {
  while (offset < s.length) {
    const row = matchAt(physicalRow, s, offset)[0];
    let value = row.replace(/[\r\n]+$/, '');
    if (indent) value = value.replace(tabs ? /^\t+/ : /^[ \t]+/, '');
    offset += row.length;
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
  return { word, end };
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
        else if (!plain && '!&'.includes(ch)) i += matchAt(/[!&](?:<[^>\s]*>|[^\s,[\]{}]*)/y, line, i)[0].length - 1;
        else if (!plain && /["']/.test(ch)) quote = ch;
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
function regexEnd(s, start) {
  let inClass = false;
  for (let i = start + 1; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\r' || ch === '\n') return i;
    if (ch === '\\' && !/[\r\n]/.test(s[i + 1])) i++;
    else if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) return i + 1;
  }
  return s.length;
}

// In TSX a single <T> may introduce either a call signature or rendered text.
function generic(s, start, typed, closes) {
  const trivia = /\s+|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//y;
  function next(pattern) {
    while (matchAt(trivia, s, start)) start = trivia.lastIndex;
    const match = matchAt(pattern, s, start);
    if (match) start = pattern.lastIndex;
    return match?.[0];
  }
  const name = next(/[\w$]+/y);
  if (!name) return false;
  const tail = next(/extends\b|[,=>]|[\w$]+/y);
  if (tail === '>') return (typed || !(closes.get(name) >= start)) && next(/\(/y);
  return name === 'const' && !!tail || /^(extends|,|=)$/.test(tail);
}

function script(s, lang, comment) {
  const code = /\/\/|\/\*|=>|\.\.\.|\?\.|\+\+|--|\d+\.(?!\.)|[\p{ID_Continue}$]+|\S/gu;
  const modes = {
    code, template: /\\[\s\S]|`|\$\{/g, text: /<\/[\w.$:-]*\s*>|[<{]/g,
    tag: /\/\/|\/\*|=>|\/>|[<>"'`{]/g,
  };
  const closes = new Map();
  if (lang !== 'jsx' && lang !== 'ts') for (const m of s.matchAll(/<\/([\w$]+)\s*>/g)) closes.set(m[1], m.index);
  // Synthetic tokens start with ':' so an identifier cannot impersonate a closed control head.
  const stack = [], parens = [];
  let mode = 'code', previous = ';', operand = true, depth = 0;
  let fn, klass, constraint = 0, type, annotation, name, returnType;
  let i = 0, last = 0, match;
  while ((match = matchAt(modes[mode], s, i))) {
    let [token] = match;
    const start = match.index;
    i = start + token.length;
    if (token.startsWith('//') || token === '/*' || start === 0 && s.startsWith('#!')) {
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
    if (mode === 'tag' && token === '<') depth++;
    else if (mode === 'tag' && token === '>') {
      if (depth) depth--;
      else mode = 'text';
    } else if (token === '<' && (mode === 'text' || lang !== 'ts' && operand && /[a-z_$>]/i.test(s[i] ?? '') &&
        (lang === 'jsx' || !generic(s, i, type != null || annotation, closes)))) {
      stack.push(mode);
      mode = 'tag';
    } else if (token === '{' || token === '${') {
      const body = !constraint && klass === parens.length;
      const typed = returnType === stack.length && !/^[:|&<,]$/.test(previous);
      if (body) klass = undefined;
      if (typed) returnType = undefined;
      const block = mode === 'code' && (statement || typed || body);
      stack.push(block ? ':block' : mode);
      mode = 'code';
      previous = block ? ':block' : '{';
      operand = true;
    } else if (token === '}' || token === '`' || token === '/>' || token.startsWith('</')) {
      const parent = stack.pop();
      operand = parent === ':block';
      mode = operand ? 'code' : parent ?? 'code';
      previous = operand ? ':block' : 'value';
      if (type === stack.length) type = undefined;
    } else if (token === '"' || token === "'") {
      const attr = mode === 'tag' && !depth;
      i = quoted(s, i, token, attr, attr ? '' : '\\');
      previous = 'value';
      operand = false;
    } else if (mode === 'code') {
      if (token === '/' && operand) {
        i = regexEnd(s, start);
        token = 'value';
      }
      // A member named "return" or "if" is a value. A control head admits a statement.
      if ((previous === '.' || previous === '?.') && /^[\p{ID_Start}$_]/u.test(token)) token = 'value';
      if (type === stack.length && (token === ';' || newLine && !operand)) type = undefined;
      if (/^(type|interface)$/.test(token) && (statement || newLine || previous === 'export') &&
          matchAt(/\s+[\w$]/y, s, i)) type = stack.length;
      annotation = token === ':' && (name || previous === ':declaration');
      name = /^[\p{ID_Start}$_]/u.test(token) &&
        (/^(const|let|var)$/.test(previous) || parens.length && /^[,(]$/.test(previous));
      if (token === ':' && previous === ':declaration') returnType = stack.length;
      if (!constraint && /^[:,;]$/.test(token)) {
        fn = undefined;
        if (token !== ',') klass = undefined;
        if (token === ';') returnType = undefined;
      }
      if ((fn || klass != null) && token === '<') constraint++;
      if (constraint && token === '>') constraint--;
      const declaration = statement || newLine && !operand || /^(export|default|:asyncDecl|abstract|declare)$/.test(previous);
      if (token === 'function') fn = declaration ? ':declaration' : ')';
      if (token === 'class' && declaration) klass = parens.length;
      if (token === 'async' && declaration) token = ':asyncDecl';
      if (token === '(') {
        const control = /^(if|while|for|with|catch|switch)$/.test(previous);
        parens.push(constraint ? ')' : fn ?? (control ? ':control' : ')'));
        if (!constraint) fn = undefined;
      }
      if (token === ')') token = parens.pop() ?? ')';
      const postfix = token === '!' && !newLine && !operand;
      const typeEnd = type === stack.length && (token === '>' || token === 'void');
      operand = !postfix && !typeEnd &&
        /^(:control|return|throw|case|typeof|void|delete|yield|await|default|else|do|in|instanceof|of|=>|\.\.\.|[([?;=:,!&|+*/%<>~^-])$/.test(token);
      previous = previous === 'for' && token === 'await' ? 'for' : token;
    }
  }
}
