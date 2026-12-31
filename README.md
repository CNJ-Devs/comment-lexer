# comment-lexer

Extract comments with exact source positions from 40 language families. The synchronous ESM API runs on Node.js 20+ with no runtime dependencies. Use it to build a linter, preserve license headers, or highlight comments in an editor.

## Quickstart

```sh
npm install comment-lexer
```

```js
import { detectLanguage, extractComments, SUPPORTED_LANGUAGES } from 'comment-lexer';

const source = 'fetch("https://api"); // retry\r\n/* log */';
const filename = 'client.ts';
detectLanguage(filename);               // 'js'
SUPPORTED_LANGUAGES.includes('tsx');     // true
const spans = extractComments(source, { filename });
spans.map(s => s.text);                  // [' retry', ' log ']
source.slice(spans[0].startOffset, spans[0].endOffset); // '// retry'
```

`extractComments(source, options = {})` returns non-overlapping spans in source order. Each span has these fields.

| Field | Meaning |
| --- | --- |
| `kind` | `'line'` or `'block'`, including single-line blocks |
| `startOffset`, `endOffset` | Zero-based UTF-16 indices, end exclusive. Slicing the original source at these indices gives `raw`. |
| `startLine`, `endLine` | One-based physical lines at the two offsets. CRLF, CR and LF each advance one line. |
| `raw` | Exact source including delimiters. Line comments stop before CR or LF. |
| `opener` | Matched prefix, including variable-width Lua fences. JavaScript uses `//` even on doc lines. Rust and Zig distinguish `///` and `//!`. |
| `text` | Remove the opener and any matched outer closer. Preserve whitespace, newlines, decorative stars and nested delimiters. |

Pass `filename` or its alias `path` to detect the language. For example, `extractComments(source, { path: "lib/a.js" })` selects JavaScript. An explicit `language` wins, followed by `filename` and then `path`. Passing `null` for options is equivalent to omitting them.

The `js` family uses a TypeScript filename to distinguish angle casts from JSX. Ordinary unterminated JS strings recover at the next unescaped newline. Open multiline literals hide the rest of the input. Unclosed blocks run through EOF.

Unknown or missing languages return `[]`. Set `fallback: 'mixed'` to try common delimiters at conservative boundaries in unrecognized files. This mode skips common URLs, globs and operators and recovers unclosed C and HTML blocks at EOL. Strict JSON always returns `[]`.

For tools that accept additional comment forms, `extended: true` enables `//` in CSS (including component styles), C blocks in Lua and Haskell, and EOL recovery for unmatched C and HTML openers. It also recognizes isolated `of /pattern/.method(...)` loop fragments. A leading `*` by itself never opens a mixed-mode comment.

## Where boundaries matter

| Source | Naive delimiter search | comment-lexer |
| --- | --- | --- |
| JS `fetch("https://api"); // retry` | Starts inside the URL | `// retry` |
| TSX `<p>// label{/* note */}</p>` | Consumes rendered text | `/* note */` |
| Bash `cat <<EOF` followed by a line starting with `#` | Reports the payload | Skips the payload through the terminator |
| Rust `/* one /* two */ three */` | Stops at the first closer | One complete nested span |

Two related tools have different output contracts. This comparison uses their published examples and rules. The false-positive examples above were checked here only for comment-lexer.

| Tool | Practical difference |
| --- | --- |
| [multilang-extract-comments](https://github.com/nknapp/multilang-extract-comments#readme) | Its JavaScript example groups consecutive line comments and associates them with following code. Here each line retains its own raw span. |
| [leasot](https://github.com/pgilad/leasot#readme) | Its documented tag rules require a comment on its own line. Here a trailing comment such as `flush(); // retry` is returned without any keyword requirement. |

## Language matrix

`SUPPORTED_LANGUAGES` is a frozen array of these canonical IDs. `detectLanguage(path)` accepts either path separator, ignores case and returns `'unknown'` for unrecognized names.

| IDs | Extensions in the same order |
| --- | --- |
| `js` · `jsx` · `tsx` | js mjs cjs ts mts cts · jsx mjsx cjsx · tsx mtsx ctsx |
| `vue` · `svelte` · `html` | vue · svelte · html htm xhtml xml svg |
| `c` · `cpp` · `csharp` | c m mm · cc cpp cxx h hh hpp hxx · cs |
| `java` · `kotlin` · `swift` · `go` | java · kt kts · swift · go |
| `rust` · `zig` · `scala` · `dart` · `groovy` | rs · zig · scala sc · dart · groovy gradle |
| `php` · `python` · `ruby` · `perl` · `elixir` | php phtml · py pyw pyi · rb · pl pm · ex exs |
| `shell` · `powershell` | sh bash zsh ksh fish · ps1 psm1 psd1 |
| `yaml` · `toml` · `css` · `scss` | yaml yml · toml · css · scss less |
| `sql` · `lua` · `haskell` · `lisp` | sql · lua · hs lhs · lisp lsp el clj cljc cljs scm rkt |
| `ini` · `properties` · `gitignore` | ini asm · properties · gitignore |
| `dotenv` · `hash` | env · mk mak tcl conf r dockerfile |
| `json` · `jsonc` | json · jsonc json5 |

Makefile (including GNUmakefile and BSDmakefile), Dockerfile and Containerfile select `hash`. `.env` (and `.env.*`) selects `dotenv`. Gemfile and Rakefile select `ruby`. Known extensions take precedence over these names and their dotted variants. The JSONC exceptions are `tsconfig*.json`, `jsconfig*.json`, `.vscode/*.json` and `.devcontainer/devcontainer.json`.

HTML scans markup comments and skips script, style, textarea and CDATA contents. Vue and Svelte also scan script and style sections using their `lang` attributes. PHP (`.php`, `.phtml`) scans both HTML `<!-- ... -->` comments outside PHP tags and PHP comments inside `<? ... ?>` tags (including tags inside HTML attributes and `<script>`, `<style>`, and `<textarea>` sections) in non-overlapping ascending source order. When an HTML comment encloses a PHP tag (`<!-- ... <?php // inner ?> ... -->`), the outer HTML comment owns the span verbatim and ends at the first `-->` (even inside an embedded PHP string) without emitting an overlapping inner PHP span. Tagless PHP snippets are distinguished from HTML templates and prose using lexical cues and return to HTML mode after `?>`. `dotenv` follows Docker/Compose-style `.env` syntax: optional UTF-8 BOM, `export` prefixes, multiline quoted values (raw single quotes without backslash escapes; an unclosed quote runs to EOF), literal unquoted apostrophes, and `#` comments at start of line or after whitespace. `hash` and `mixed` skip `://` URLs (including `#fragment` tails) and Unicode intra-word apostrophes. Python f-string replacement fields can contain nested f-strings and comments. This is a lexer. Ambiguous slash expressions, JSX versus generics, dialect-specific interpolation and malformed input use heuristics. It does not validate syntax or evaluate preprocessing directives.

## Verification and size

Run `npm ci && npm test`. The suite covers direct spans, cases adapted from [OFIDD](https://github.com/CNJ-Devs/ofidd/tree/61a1555/tests/hygiene), Acorn differential checks and 100 KiB+ stress inputs. Scaling tests compare fourfold input growth and use repeated runs to reduce timing noise. Acorn is a development dependency only.

At this revision `wc -lc src/*.mjs` reports **1,062 lines, 47,068 bytes**. On an Apple M4 Pro running Node 22.20.0, scanning Acorn 8.19.2's ESM file (236,458 bytes, 1,005 comments) took a median **11.59 ms**, or **20.4 MB/s**. This measures only `extractComments(source, { language: 'js' })` on the in-memory UTF-8 source, with 10 warm-ups followed by 51 timed calls. Throughput depends on the language, comment density and host.

[MIT](LICENSE)
