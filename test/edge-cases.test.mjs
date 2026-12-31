import assert from 'node:assert/strict';
import test from 'node:test';
import { extractComments } from 'comment-lexer';

// Adapted from CNJ-Devs/ofidd@61a1555 tests/hygiene/{todo-anchors,review-notes}.test.mjs (MIT).
// Guillemets mark complete expected spans, including delimiters and any interior newlines.
function fixtures(extended) {
  let index = 0;
  return (names, ...lines) => {
    const marked = lines.join('\n');
    const source = marked.replace(/[«»]/g, '');
    const expected = [...marked.matchAll(/«([^»]*)»/g)].map((match, index) =>
      [match.index - 2 * index, match[1]]);
    for (const filename of names.split(' ')) {
      const family = extended ? 'extended' : 'native';
      test(family + ' fixture ' + ++index + ' — ' + filename, () => {
        const spans = extractComments(source, { filename, extended, fallback: 'mixed' });
        assert.deepEqual(spans.map(({ startOffset, raw }) => [startOffset, raw]), expected);
        let cursor = 0;
        for (const { startOffset, endOffset, startLine, endLine, raw, opener } of spans) {
          assert(startOffset >= cursor && endOffset > startOffset);
          assert.equal(source.slice(startOffset, endOffset), raw);
          assert(raw.startsWith(opener));
          assert.equal(startLine, source.slice(0, startOffset).split(/\r\n?|\n/).length);
          assert.equal(endLine, source.slice(0, endOffset).split(/\r\n?|\n/).length);
          cursor = endOffset;
        }
      });
    }
  };
}
const native = fixtures(false);
const extended = fixtures(true);

// comment families keep real comments separate from operators, globs and other delimiters
native('code.js',
  "#private = \"TODO: text\";",
  "while (i-- > 0) log(\"TODO: fixture\");",
  "«/*",
  " * TODO",
  " */»",
  "x(); «/* TODO */» «/* FIXME */»",
);
native('script.py',
  "x = n // 3 + len(\"TODO: text\")",
  "s = \"\"\"",
  "# TODO: fixture",
  "\"\"\"",
  "run()«#[p1] TODO: fix»",
);
native('data.sql',
  "SELECT '/* TODO */', 1«--[p1] FIXME: retry»",
  "«/* TODO */»",
);
native('file.xml',
  "<tag attr=\"<!-- TODO -->\">don't</tag>",
  "«<!--",
  "TODO: later",
  "-->»",
);
native('header.h',
  "#define EXAMPLE \"// TODO: fixture\"",
  "«// TODO»",
);
native('project.ini',
  "value = \"# TODO\"",
  "«; FIXME»",
);
native('example.el', "(print \"; TODO\") «; TODO»");
native('main.go', "x := `path\\` «// FIXME: retry»");
native('lib.rs',
  "fn consume<'a>(x: &'a str) {} «// TODO»",
  "fn read(x: &'a str) {} «// FIXME»",
);

// hash comments retain apostrophes and cannot be hidden by globs or foreign delimiters
native('a.sh a.yml a.yaml a.rb a.pl Makefile Dockerfile a.toml',
  "files=src/*",
  "run --help // text",
  "«# Don't merge yet; TODO: fix race; it's broken»",
  "«#[p1] FIXME»",
);

// shell parameters, literal backslashes and apostrophes do not change comment boundaries
native('run.sh',
  "if [ $# -eq 0 ]; then echo \"TODO: usage\"; fi",
  "echo ${#name} \"TODO: example\"",
  "echo 'abc\\' «# TODO: fix timeout»",
  "echo $# \"TODO: text\" «#[p1] FIXME: retry»",
);
native('data.yaml',
  "title: Don't panic",
  "«# TODO: fix retry»",
  "name: 'Don''t # TODO: fixture' «# FIXME»",
);
native('example.hs', "let x' = 1 «-- TODO: fix»");
native('script.sql', "«-- Don't deploy; TODO: fix race; it's broken»");
native('settings.ini', "«; Don't deploy; FIXME: fix race; it's broken»");

// Vue and Svelte switch between markup, script and style without losing source lines
native('app.vue App.svelte',
  "<template title=\"<script>\">// TODO: text</template>",
  "«<!-- <script> -->»",
  "<script setup",
  " lang=\"ts\">",
  "const example = \"// TODO: fixture\"; «// FIXME: retry»",
  "«/* TODO: guard */»",
  "</script><style scoped>.a { content: \"/* FIXME */\"; } «/* TODO: fix color */»",
  "// TODO: not CSS",
  "</style>«<!-- TODO: update markup -->»",
  "<script> «// TODO: retry»</script><p>// FIXME: text</p>",
);

// unquoted shell escapes and config contractions cannot hide real comments
native('Makefile Dockerfile a.conf .env',
  "NAME=Don't «# TODO: fix»",
  "TITLE=Can't",
  "«# FIXME»",
);
native('run.sh',
  "echo \\\"hello\\\" «# TODO»",
  "echo don\\'t",
  "«# FIXME»",
  "echo \\# TODO",
);

// properties comments start with a hash or exclamation after optional whitespace
native('app.properties',
  "page=https://example.org/#TODO",
  "title=hello ! FIXME",
  "name=Don't # TODO: example",
  "  «# TODO: change host»",
  "\t«! FIXME: change URL»",
  "\\# TODO=literal key",
  "message=first\\",
  "  ! TODO: continued value",
  "«# TODO: real»",
);

// YAML distinguishes plain text, quoted strings, URL fragments and indented block scalars
native('example.yaml',
  "url: https://example.com/docs#TODO",
  "title: Rock 'n roll «# TODO: retry»",
  "title: a '70s hit",
  "«# FIXME»",
  "message: |",
  "  # TODO: example",
  "",
  "  more # FIXME: example",
  "next: >- «# TODO: change wording»",
  "  # TODO: example",
  "list:",
  "  - |2",
  "    # TODO: text",
  "  «# TODO: update list»",
  "name: 'real # TODO: string' «# FIXME»",
  "nested: [\"# TODO\", {text: \"# FIXME\"}]",
  "«# TODO»",
);

// YAML punctuation in plain text and node properties preserve scalar boundaries
native('a.yml',
  "title: Rock, 'n roll",
  "«# TODO: fix»",
  "title: Best of the 60s - '70s",
  "«# TODO: fix»",
  "message: &msg |",
  "  # TODO: example",
  "message: !!str >-",
  "  # TODO: example",
  "alias: &value !!str \"text # TODO: example\" «# FIXME»",
  "- message: !!str &msg |2-",
  "    # TODO: example",
  "  «# TODO: outside»",
  "title: line one",
  "  '70s and up",
  "«# FIXME: next»",
);

// JS carries division and regex context across newlines and block comments
native('source.js',
  "const ratio = total",
  "  / count; «// TODO: guard zero»",
  "const ratio2 = total «/* comment */» / count; «// FIXME»",
  "const pattern =",
  "«/* c */» /['\"]/.test(value); «// TODO: retry»",
  "const other = «/* c */» /[/*]/; «// FIXME»",
  "const text = \"// TODO\";",
);

// Rust raw strings and nested comments preserve the outer comment and string boundaries
native('lib.rs',
  "let a = r\"ends in \\\"; «// TODO»",
  "let b = r##\"quoted \"# // TODO: text",
  "/* FIXME: raw */\"##; «// FIXME»",
  "let c = br#\" \" // TODO: bytes \"#;",
  "«/* outer /* inner */ TODO: outer",
  "/* TODO: nested */",
  "FIXME: still outer */»",
  "let d = \"TODO: text\"; «// FIXME»",
);

// quoted Lisp symbols, Go line boundaries and extensionless names respect their syntax
native('a.el a.clj a.scm a.lisp', "(use 'symbol) «; TODO: fix»");
native('main.go',
  "x := \"unfinished",
  "«// FIXME»",
);
native('src/js', "«# TODO: unknown syntax»");
native('.env.json', "# TODO: not a hash comment");

// JSX tags and rendered text are distinct from expression comments
native('app.jsx app.tsx',
  "const el = <span>hello</span>; «// TODO: fix»",
  "const frag = <>hello</>; «// FIXME: fix»",
  "<div><span>hello</span> {«/* TODO: fix */»}</div>;",
  "const text = <div>// TODO: example</div>;",
  "const view = <Box",
  "  title=\"// FIXME: sample\">",
  "  It's /* TODO: rendered */",
  "  {ok ? <Child value={{ text: \"// FIXME\" }} /> : <i>// TODO</i>}",
  "  {items.map(x => <b>{«/* FIXME: real */» x}</b>)}",
  "</Box>; «// TODO: after element»",
);

// TSX generic arrow parameters leave following code and JSX comments visible
native('app.tsx',
  "const identity = <T extends unknown>(x: T) => x; «// TODO: fix»",
  "«// FIXME: later»",
  "const component = <T,>(x: T) => <p>// TODO: text</p>; «// FIXME»",
  "const other = <const T extends {}>(x: T) => <p>{«/* TODO */» x}</p>;",
  "const multiline = <T",
  "  extends unknown>(x: T) => x; «// TODO: fix»",
  "«// FIXME: later»",
);

// TSX generic function signatures and typed JSX components have separate angle boundaries
native('types.tsx',
  "type Identity = <T>(x: T) => T;",
  "«// TODO: fix»",
  "interface Fn { <T>(x: T): T; } «// FIXME: signature»",
  "type Apply = <T>(cb: (v: T) => T) => T; «// TODO: callback»",
  "const a = <List<Item> items={xs} />; «// FIXME: page»",
  "const b = <List<Item>>// TODO: rendered</List>; «// TODO: after»",
  "const c = <List<Map<K, V>> items={xs}>/* TODO: text */</List>;",
  "const d = <span>(text) // TODO: example</span>;",
  "type Side = <T>(x: T, side: \")\") => T;",
  "«// FIXME: side»",
  "type Wrapped = <T>(x: T «/* ) */») «/* comment */» => T;",
  "«// TODO: wrapped»",
);

// TSX rendered signatures and quoted generic arguments preserve JSX boundaries
native('app.tsx',
  "const el = <span>(Note): It's fine</span>; «// TODO: fix»",
  "const note = <span>(Note): // TODO: rendered</span>;",
  "const code = <code>(x) => // TODO: rendered</code>;",
  "const route = <Route<`/users/${string}`> path=\"/users/1\" />; «// FIXME: route»",
  "const text = <Box<'it\\'s'> />; «// TODO: box»",
  "const nested = <Box<`x${`y${string}`}`>>// TODO: rendered</Box>; «// FIXME: real»",
  "type Fn = <T>(x: T) => T;",
  "«// TODO: type»",
  "const view = <T>(Note): // TODO: text</T>;",
);
native('tags.tsx',
  "const card = <span>(Note): {\"<span>\"} It's fine</span>; «// TODO: fix»",
  "const tip = <span>(Note): {\"<span>\"} // TODO: rendered</span>;",
  "const code = <code>(x) => {«/* <code> */»} // TODO: rendered</code>;",
  "type Render = <T>(x: T) => T; «// TODO: first»",
  "const closingTag = \"</T>\"; «// TODO: second»",
  "type Identity = <U>(x: U) => U; «/* </U> */» «// FIXME: last»",
  "const child = <Box>{<span>(Note): // TODO: text</span>}</Box>;",
  "const alt = ok ? render() : <span>(Note): // TODO: text</span>;",
  "type Factory = <T>() => T; «// TODO: factory»",
  "const fn: <T>() => T = create; «// TODO: callback»",
  "const name = \"</T>\"; «// TODO: label»",
  "function use(make: <T>() => T) {} «// TODO: factory»",
  "const time = <span>(10:30): // TODO: rendered</span>;",
  "const stamp = <span>(10:30): It's fine</span>; «// TODO: fix»",
  "interface Service { name: string; make: <T>() => T; } «// TODO: fix»",
  "const convert = (make: <T>() => T) => make(); «// TODO: fix»",
  "const wrapped = (ok ? value : <span>(Note): // TODO: example</span >);",
);

// postfix assertions, ASI and generic constraints retain division and regex context
native('app.ts app.tsx',
  "const percent = completed! / total; «// TODO: guard zero»",
  "const ok = !/[\"']/.test(s); «// FIXME: prefix»",
  "const x = 1",
  "function reset() {}",
  "/[\"']/.test(s); «// TODO: fix»",
  "function register<T extends () => void>(fn: T) {}",
  "/[/*]/.test(s); «// TODO: fix»",
  "const sample = \"TODO: example\";",
  "const fn =",
  "function <T extends (x: number) => void>() {} / count; «// TODO: fix»",
);

// class declarations admit regexes and object property names do not leak declaration state
native('code.js code.ts',
  "class Matcher {}",
  "/[\"']/.test(value); «// TODO: retry»",
  "export default class Other extends Matcher {}",
  "/[/*]/.test(value); «// FIXME: test»",
  "const example = \"TODO: text\";",
  "const ratio = class {} / count; «// TODO: zero»",
  "const map = { function: { name: \"get\" } };",
  "if (ok) /[\"']/.test(s); «// FIXME: condition»",
  "const obj = { function: 0 };",
  "if (x < y) /[\"']/.test(s); «// TODO: compare»",
);
native('code.ts', "class Impl<T> implements A, B {} /[\"']/.test(s); «// TODO: fix»");

// TSX type keywords and generic trivia stay local to the declaration
native('a.tsx',
  "const fields = {",
  "  type: <span>(Note): // TODO: rendered</span>,",
  "  interface: <code>(x) => // TODO: rendered</code>,",
  "}; «// FIXME: real»",
  "type Alias = string",
  "render(<span>(Note): // TODO: rendered</span>); «// TODO: after»",
  "const id = <T «/* note */» extends string>(t: T) => t; «// TODO: generic»",
  "const other = <T «/* FIXME: real */»,>(t: T) => t; «// TODO: after»",
  "type Fn = <T «/* note */»> «/* note */» (x: T) => T;",
  "«// FIXME: later»",
);
native('a.ts',
  "type Alias = void",
  "class C {}",
  "/[\"']/.test(s); «// TODO: real»",
);
native('a.tsx',
  "type Alias = void",
  "render(<span>(Note): // TODO: rendered</span>); «// FIXME: real»",
);
native('a.ts',
  "type Alias = Promise<void>",
  "class C {}",
  "/[\"']/.test(s); «// TODO: real»",
);
native('a.tsx',
  "type Alias = Promise<void>",
  "render(<span>(Note): // TODO: rendered</span>); «// FIXME: real»",
);

// JSX opening tag comments stop before attribute values and rendered text
native('app.jsx app.tsx',
  "const view = <Button",
  "  «// don't remove > this»",
  "  «// TODO: remove prop»",
  "  «/* > FIXME: update",
  "     don't remove */»",
  "  title=\"// TODO: label\" disabled",
  "/>; «// TODO: after tag»",
  "const b = <Box «/* TODO: fix */»>// FIXME: example</Box>;",
);

// JS statement blocks permit a regex while expression braces retain division
native('source.js',
  "if (enabled) {} /['\"]/.test(s); «// TODO: fix»",
  "if (enabled) {} /[/*]/.test(s);",
  "const sample = \"TODO: example\";",
  "function reset() {}",
  "/[\"']/.test(s); «// FIXME: reset»",
  "const ratio = {} / count; «// TODO: zero»",
  "const value = function () {} / count; «// FIXME: zero»",
  "if (a) { if (b) {} } «/* note */» /[\"']/.test(s); «// TODO: retry»",
  "for await (const item of items) /[\"']/.test(item); «// FIXME: item»",
  "switch (value) {} /[\"']/.test(s); «// TODO: fix»",
  "try {} catch {} /[\"']/.test(s); «// FIXME: fix»",
  "const x = async function () {} / count; «// TODO: zero»",
  "switch (value) {} /[/*]/.test(s);",
  "const sample2 = \"TODO: example\";",
);
native('app.ts',
  "function reset(): void {}",
  "/[\"']/.test(s); «// TODO: fix»",
);

// optional calls and index expressions allow regex and JSX operands
native('index.tsx',
  "fn?.(/[\"']/.test(s)); «// TODO: fix»",
  "arr?.[/[\"']/.test(s) ? 0 : 1]; «// TODO: fix»",
  "render?.(<Box>hello</Box>); «// TODO: fix»",
  "render?.(<Box>// FIXME: rendered</Box>);",
  "const ratio = obj?.return / count; «// FIXME: zero»",
);

// component script language selects JSX and TSX without leaking into markup
native('app.vue',
  "<script lang=\"tsx\">",
  "const item = <b>// TODO: example</b>;",
  "render?.(<Box>text</Box>); «// FIXME: retry»",
  "</script>",
  "<p>// TODO: text</p>«<!-- TODO: markup -->»",
);
native('app.svelte',
  "<script lang=jsx>",
  "const item = <b>// TODO: example</b>;",
  "render?.(<Box>text</Box>); «// FIXME: retry»",
  "</script>",
  "<p>// TODO: text</p>«<!-- TODO: markup -->»",
);

// JS regexes after control heads and keywords differ from division after properties and calls
native('source.js',
  "if (ok) /['\"]/.test(s); «// TODO: retry»",
  "if (fn(x)) /['\"]/.test(s); «// TODO: retry»",
  "while (ready) /['\"]/.test(s); «// TODO: retry»",
  "for (;;) /['\"]/.test(s); «// TODO: retry»",
  "with (scope) /['\"]/.test(s); «// TODO: retry»",
  "export default /['\"]/.test(s); «// TODO: retry»",
  "if (x) a(); else /['\"]/.test(s); «// TODO: retry»",
  "do /['\"]/.test(s); «// TODO: retry»",
  "x in /['\"]/.test(s); «// TODO: retry»",
  "x instanceof /['\"]/.test(s); «// TODO: retry»",
  "for (const item of /['\"]/.test(s); «// TODO: retry»",
  "const ratio = obj.return / count; «// FIXME: zero»",
  "const ratio = obj?.default / count; «// FIXME: zero»",
  "const ratio = obj.of / count; «// FIXME: zero»",
  "const ratio = obj.if(x) / count; «// FIXME: zero»",
  "const ratio = fn(ok) / count; «// FIXME: zero»",
);
native('source.js',
  "if (x) /[/*] TODO:/.test(s);",
  "const x = \"TODO: example\";",
);

// shell heredocs ignore payloads and resume after each exact delimiter
native('script.sh',
  "cat <<'END' «# TODO: real»",
  "Don't panic",
  "# TODO: sample",
  "END",
  "cat <<A <<-\"B\"",
  "# TODO: first",
  "A",
  "\t# FIXME: second",
  "\tB",
  "cat <<\\STOP",
  "# TODO: sample",
  "STOP",
  "«# FIXME: after data»",
  "cat <<< \"# TODO: text\"",
  "«# TODO: after here-string»",
  "echo \"<<EOF\"",
  "«# TODO: after quoted operator»",
);

// heredoc delimiters concatenate quoted and unquoted word segments
native('run.sh',
  "cat <<E\"OF\"",
  "# TODO: fixture",
  "EOF",
  "«# FIXME: fix»",
);
native('run.sh',
  "cat <<'E'OF",
  "# TODO: fixture",
  "EOF",
  "«# FIXME: fix»",
);
native('run.sh',
  "cat <<E\\OF",
  "# TODO: fixture",
  "EOF",
  "«# FIXME: fix»",
);
native('run.sh',
  "cat <<E\"O\"\\F",
  "# TODO: fixture",
  "EOF",
  "«# FIXME: fix»",
);
native('run.sh',
  "cat <<$'EOF'",
  "# TODO: fixture",
  "EOF",
  "«# FIXME: fix»",
);
native('run.sh',
  "cat <<E$'\\x4f'F",
  "# TODO: fixture",
  "EOF",
  "«# FIXME: fix»",
);

// shell ANSI-C quotes interpret escapes only after an unescaped dollar
native('test.bash',
  "echo $'it\\'s fine' «# TODO: fix»",
  "sep=$'\\''",
  "«# TODO: fix»",
  "echo \\$'abc\\' «# FIXME: fix»",
  "echo $'example # TODO: inside'",
);

// shell command substitutions have their own quoting and escaped separators remain in words
native('run.sh',
  "value=\"$(echo start",
  "«# TODO: fix»",
  "echo \"$(echo inner",
  "«# FIXME: nested»",
  ")\"",
  "echo \"# TODO: text\"",
  ") # TODO: quoted\" «# TODO: real»",
  "echo foo\\ # TODO: part of the word",
  "echo foo\\  «# FIXME: separate word»",
  "echo \"\\$(not-a-command # TODO: text)\"",
  "echo '$(echo # TODO: text)'",
  "echo \"$(echo $(pwd)) # FIXME: quoted\" «# TODO: outside»",
  "echo $(pwd)# TODO: part of the word",
);

// shell case patterns and nested arithmetic keep their enclosing substitution open
native('run.sh',
  "out=\"$(case \"$env\" in",
  "  prod) echo esac ;; «# TODO: deploy»",
  "  (dev) echo no ;;",
  "  *) echo default ;;",
  "esac",
  "«# FIXME: before close»",
  ") # TODO: quoted\" «# TODO: real»",
  "echo \"$(if (( (a + (b)) << 1 )); then",
  "«# TODO: check»",
  "fi",
  "n=$(( ((1 + 2)) ))",
  "«# FIXME: after arithmetic»",
  ") # TODO: quoted\"",
  "echo \"$(( ((1 + 2)) )) # TODO: text\" «# TODO: actual»",
  "echo \"$(echo case) # TODO: text\"",
);

// shell case endings and nested extended globs preserve quoted command substitution
native('run.sh',
  "v=\"$(case \"$v\" in prod) esac",
  "«# TODO: inside»",
  ") # FIXME: quoted\" «# TODO: after»",
);
native('run.sh',
  "v=\"$(case \"$v\" in prod) run ;& dev) next ;; esac",
  "«# TODO: inside»",
  ") # FIXME: quoted\" «# TODO: after»",
);
native('run.sh',
  "v=\"$({ case \"$v\" in prod) run ;; esac; }",
  "«# TODO: inside»",
  ") # FIXME: quoted\" «# TODO: after»",
);
native('run.sh',
  "v=\"$(case \"$v\" in @(dev|staging)) run ;; esac",
  "«# TODO: inside»",
  ") # FIXME: quoted\" «# TODO: after»",
);
native('run.sh',
  "v=\"$(case \"$v\" in @(@(dev|qa)|staging)) run ;; esac",
  "«# TODO: inside»",
  ") # FIXME: quoted\" «# TODO: after»",
);

// C++ digit separators are numeric while character and string literals remain quoted
native('numbers.cpp',
  "auto timeout = 1'000; «// TODO: make configurable»",
  "auto mask = 0xff'ff; «// FIXME: mask»",
  "auto limit = 1'000'000; «/* TODO: tune */»",
  "char c = 'a'; auto s = \"// TODO: example\";",
  "auto c = u8'a'; «// FIXME: after literal»",
  "auto bits = 0b1010'0001; «// TODO: mask»",
  "auto scale = 1e1'0; «// TODO: tune»",
  "auto fraction = 0xff.a'bp5; «// FIXME: round»",
);

// Lua long strings and comments use the exact matching bracket width
native('lib.lua',
  "local example = [[-- TODO: sample]]",
  "local sample = [=[",
  "-- FIXME: fixture ]]",
  "]=] «-- TODO: after»",
  "«--[=[ comment",
  "TODO: inside ]]",
  "FIXME: still inside",
  "]=]» local text = \"-- TODO: fixture\"",
  "«--[[ TODO: first ]]» local more = [[-- FIXME: sample]] «-- TODO: second»",
  "local x = [==[-- TODO: fixture]==] «-- FIXME: end»",
);

// Haskell nested block comments preserve the outer scope and ignore quoted delimiters
native('lib.hs',
  "s = \"{- TODO: fixture -}\"",
  "«{- outer",
  "{- FIXME: nested -}",
  "TODO: still outer",
  "-}» x = \"-- TODO: fixture\" «-- TODO: after»",
  "«{- TODO: inline -}» «{- FIXME: next -}»",
);

// markup comparisons and component CSS dialects preserve comment boundaries
native('example.vue example.svelte',
  "{#if count < 10}",
  "  It's low",
  "  «<!-- TODO: fix -->»",
  "{/if}",
  "<style lang=\"scss\">«// FIXME: scss»</style>",
  "<style scoped lang='less'>«// FIXME: less»</style>",
  "<style lang=SCSS>«// TODO: unquoted»</style>",
  "<style lang=css>// TODO: text</style>",
  "<style data-lang=\"scss\">// TODO: text</style>",
  "<style>«/* FIXME: CSS */»</style>",
  "<style title=\"use lang=css here\" lang=\"scss\">«// TODO: fix»</style>",
  "<style title=\"use lang=scss here\">// TODO: fixture</style>",
);
native('example.html',
  "{#if count < 10}",
  "  It's low",
  "  «<!-- TODO: fix -->»",
  "{/if}",
  "<style lang=\"scss\">// FIXME: scss</style>",
  "<style scoped lang='less'>// FIXME: less</style>",
  "<style lang=SCSS>// TODO: unquoted</style>",
  "<style lang=css>// TODO: text</style>",
  "<style data-lang=\"scss\">// TODO: text</style>",
  "<style>/* FIXME: CSS */</style>",
  "<style title=\"use lang=css here\" lang=\"scss\">// TODO: fix</style>",
  "<style title=\"use lang=scss here\">// TODO: fixture</style>",
);

// YAML flow anchors and document markers do not consume subsequent scalar boundaries
native('data.yaml',
  "a: [&x]",
  "message: |",
  "  # TODO: sample",
  "«# TODO: after scalar»",
  "--- |",
  "  # FIXME: sample",
  "--- \"foo # TODO\"",
  "--- 'bar # FIXME' «# TODO: real»",
  "---key: value «# FIXME: real»",
  "---",
  "next: !<tag:example.org,2025:x> >-",
  "  # FIXME: text",
);

// Java and Kotlin text blocks and C++ raw strings ignore apparent comments
native('Main.java Main.kt script.kts',
  "val x = \"\"\"",
  "// TODO: text",
  "/* FIXME: text */",
  "\"\"\"; «// TODO: real»",
);
native('a.cpp',
  "const auto x = R\"tag(",
  "\" // TODO: text",
  ")\" /* FIXME */",
  ")tag\"; «// FIXME: real»",
);
native('a.hpp',
  "auto y = u8R\"(\" // TODO: text",
  ")\"; «/* TODO: real */»",
);

// language-specific nested blocks, operators and multiline literals retain real comments
native('library.hs',
  "x = a /* b",
  "s = \"TODO: example\"",
  "«-- TODO: after»",
);
native('library.lua',
  "x = 1 /* TODO: not a comment */",
  "«-- TODO: after»",
);
native('query.sql', "SELECT 1 «/* TODO: SQL */»");
native('main.kt', "«/* outer /* inner */ TODO: outer */» val s = \"TODO: text\"");
native('main.swift',
  "«/* outer /* inner */ FIXME: outer */»",
  "let s = \"\"\"",
  "// TODO: text",
  "\"\"\" «// TODO: after»",
);
native('main.cs',
  "var s = \"\"\"",
  "// TODO: text",
  "\"\"\"; «// TODO: after»",
  "var t = \"\"\"\"",
  "\"\"\" // FIXME: text",
  "\"\"\"\"; «// FIXME: after»",
);

// comment-enabled JSON configs and unknown-file globs use separate comment boundaries
native('tsconfig.json src/tsconfig.app.json jsconfig.test.json .vscode/settings.json src/.devcontainer/devcontainer.json a.jsonc',
  "{\"a\":\"// TODO: text\"} «// TODO: config»",
  "«/* FIXME */»",
);
native('data.json', "// TODO: ignore");
native('.gitignore',
  "dist/*",
  "TODO.txt",
  "«# TODO: fix»",
  "/*",
  "TODO.txt",
  "foo#TODO",
);
native('example.rst',
  "path/*",
  "TODO.txt",
  "note «/* TODO: real */»",
);

// Swift raw delimiters and C# verbatim quotes protect examples and release trailing comments
native('a.swift',
  "let s = #\"say \" // TODO: example\"# «// TODO: actual»",
  "let two = ##\"x \"# // FIXME: text\"## «// FIXME: actual»",
  "let block = #\"\"\"",
  "\"\"\" // TODO: text",
  "// TODO: text",
  "\"\"\"# «// TODO: after»",
  "let plain = \"// FIXME: example\"",
  "let escaped = #\"say \\#\"# // TODO: example\"#",
  "let message = ##\"say \\##\"## // TODO: example\"## «// FIXME: real»",
  "let quote = #\"\"\"# «// TODO: real»",
  "let pair = ##\"\"\"\"## «// FIXME: real»",
);
native('a.cs',
  "var a = @\"\"\"hello\"; «// TODO: actual»",
  "var b = @\"one \"\"two\"\"",
  "// TODO: example",
  "end\"; «// FIXME: after»",
  "var c = $@\"{n}",
  "// TODO: text",
  "end\"; «// TODO: after»",
  "var d = @$\"path\\",
  "/* FIXME: example */",
  "end\"; «// TODO: after»",
  "var raw = \"\"\"",
  "// TODO: text",
  "\"\"\"; «// FIXME: raw»",
);

// known extensions override filename conventions and unknown syntax preserves URLs
native('.env.ini',
  "# TODO: ignored",
  "«; FIXME: real»",
);
native('Dockerfile.xml',
  "# TODO: ignored",
  "«<!-- TODO: real -->»",
);
native('README.rst',
  "See https://example.org/TODO for details.",
  "foo#TODO",
  "x--FIXME",
  "note «// TODO»",
  "note «# TODO»",
  "note «-- FIXME»",
);

// foreign comment syntax alone cannot produce findings in known languages
native('code.js code.ts code.c code.java code.go code.rs code.swift code.kt code.cs',
  "# TODO: note",
  "-- FIXME: task",
  "; TODO: example",
);
native('sample.py sample.sh sample.toml sample.yaml',
  "x // TODO: floor",
  "/* FIXME */",
  "-- TODO",
);
native('sample.sql sample.lua sample.hs',
  "x // TODO: text",
  "# FIXME",
  "; TODO",
);
native('sample.html sample.svg sample.xml',
  "<p>// TODO</p>",
  "# FIXME",
  "/* TODO */",
);

// operators and regular expressions do not turn code or quoted fixtures into comments
native('source.js',
  "while (i-- > 0) log(\"// TODO: example\");",
  "; (function () { return \"// TODO: example\" })();",
  "; console.log(\"// TODO: example\");",
  "const re = /[/*]/;",
  "const sample = \"TODO: example\";",
  "const pattern = /# FIXME: example/;",
);
native('source.js', "const quote = /[\"']/; «// TODO: fix»");

// JS regex expression contexts and nested template substitutions preserve comment state
native('source.js',
  "s => /['\"]/.test(s); «// FIXME: retry»",
  "return /['\"]/.test(s); «// FIXME: retry»",
  "[ /['\"]/.test(s); «// FIXME: retry»",
  "{ /['\"]/.test(s); «// FIXME: retry»",
  "? /['\"]/.test(s); «// FIXME: retry»",
  "; /['\"]/.test(s); «// FIXME: retry»",
  "&& /['\"]/.test(s); «// FIXME: retry»",
  "|| /['\"]/.test(s); «// FIXME: retry»",
  "( /['\"]/.test(s); «// FIXME: retry»",
  "= /['\"]/.test(s); «// FIXME: retry»",
  ": /['\"]/.test(s); «// FIXME: retry»",
  ", /['\"]/.test(s); «// FIXME: retry»",
  "! /['\"]/.test(s); «// FIXME: retry»",
);
native('source.js', "s => /# TODO:/.test(s)");
native('app.ts',
  "const a = `// TODO: fixture ${",
  "  «// TODO: retry»",
  "  { value: `nested ${",
  "    «/* FIXME */» 4",
  "  } // TODO: text` }",
  "} // TODO: fixture`; «// FIXME: later»",
);

// punctuation and tags may precede markers in comments
native('a.py', "«# - TODO: fix timeout»");
native('a.sql', "«-- [team] FIXME: add retries»");
native('a.ini', "«; [team] TODO(#4): fix crash»");

// code, identifiers and strings containing comment syntax are ignored, including these fixtures
native('code.js',
  "const TODO = \"fix\";",
  "todoAnchors(); todoList(); fixme_count++;",
  "«// TODOList TODO_count TODOs preFIXME FIXME_count»",
  "const a = \"// TODO: fixture\";",
  "const b = '/* FIXME */';",
  "const c = \"\\\" # FIXME\";",
  "const d = `<!-- TODO -->`;",
  "const e = `",
  "// TODO: example",
  "`;",
  "s = \"\"\"",
  "# FIXME: example",
  "\"\"\"",
  "const f = 1; const g = \"-- TODO\";",
  "counter--; print(\"// TODO\");",
);

// glued comment prefixes and punctuation cannot hide external markers
native('source.py',
  "«#TODO»",
  "«#TODO: fix»",
);
native('source.go',
  "«//TODO»",
  "«///TODO»",
  "«//!FIXME»",
);
native('source.sql', "«--TODO»");
native('source.ini', "«;TODO»");
native('source.java',
  "«/**",
  " *TODO: fix",
  " */»",
);
native('source.js',
  "«// TODO：»",
  "«// FIXME…»",
  "«// **TODO**»",
  "«// @TODO: fix»",
  "«// TODO/FIXME: fix»",
);

// exclamation comment openers preserve glued markers and allow separate references
native('source.js',
  "«//!TODO-123»",
  "«/*!TODO-123 */»",
);
native('source.ts', "«//!TODO-123»");
native('source.rs', "«/*!TODO-123 */»");
native('source.properties',
  "«!TODO-123»",
  "  «!TODO-123»",
  "«!!TODO-123»",
);
native('source.js',
  "«//! TODO-123»",
  "«// Done!TODO-123»",
);

// rejects malformed notes on every supported comment prefix with exact CRLF line numbers
extended('config',
  "header\r",
  "  «// @review-note»\r",
  "«#@review-note lowercase: Drops writes.»\r",
  "«-- @review-note 3RD: Drops writes.»\r",
  "«/* @review-note NO_UNDERSCORE: Drops writes. */»\r",
  " «/* @review-note TAG missing colon */»\r",
  "«; @review-note TAG:   »\r",
  "«<!-- @review-note TAG: -->»\r",
  "«/* @review-note TAG: */»\r",
  " «/** @review-note TAG: */»\r",
  " «// @review-note TAG-: Drops writes.»\r",
  " «// @review-note A--B: Drops writes.»",
);

// code or markup after a closed comment cannot supply a missing premise
extended('source',
  "«/* @review-note IO: */» flush();",
  "«/* @review-note IO: intentional */» flush(); «/* writes */»",
  " «/*! @review-note IO: hack */» flush();",
  "«<!-- @review-note IO: -->»<div></div>",
  "«<!-- @review-note IO: Legacy -->» «<!-- markup -->»",
  "«/* @review-note IO: Delaying flush loses pending writes. */» flush();",
);

// recognizes documentation and trailing comments, including multiple blocks per line
extended('source',
  "«/// @review-note bad»",
  "«//! @review-note bad»",
  "«/** @review-note bad */»",
  "«/*! @review-note bad */»",
  "«## @review-note bad»",
  "«;; @review-note bad»",
  "«--- @review-note bad»",
  "flush(); «// @review-note bad»",
  "x = 1 «# @review-note bad»",
  "select 1 «-- @review-note bad»",
  "remaining--; «// @review-note bad»",
  "const s = \"/* @review-note bad */\"; «/* @review-note bad */»",
  "«/* other */» «/** @review-note TAG: */» flush();",
  "«<!-- @review-note TAG: --!>»<span></span>",
  "«<!-- other --!>»«<!-- @review-note TAG: intentional -->»",
  "«/* @review-note IO: EOF drops data. */» «/* @review-note bad */»",
  "«/* @review-note bad */» «<!-- @review-note bad -->»",
);

// each file family recognizes only its own comment delimiters
extended('src/example.py src/example.sh src/example.bash src/example.zsh src/example.yml src/example.yaml src/example.rb src/example.pl src/example.toml src/example.env src/example.conf src/example.properties .env src/Makefile Dockerfile example.YAML',
  "«# @review-note bad»",
  "// @review-note bad",
  "/* @review-note bad */",
  "-- @review-note bad",
  "<!-- @review-note bad -->",
  "; @review-note bad",
);
extended('src/example.js src/example.mjs src/example.cjs src/example.ts src/example.mts src/example.cts src/example.jsx src/example.tsx src/example.java src/example.c src/example.cc src/example.cpp src/example.h src/example.hpp src/example.cs src/example.go src/example.rs src/example.swift src/example.kt src/example.css src/example.scss',
  "# @review-note bad",
  "«// @review-note bad»",
  "«/* @review-note bad */»",
  "-- @review-note bad",
  "<!-- @review-note bad -->",
  "; @review-note bad",
);
extended('src/example.sql src/example.lua src/example.hs',
  "# @review-note bad",
  "// @review-note bad",
  "«/* @review-note bad */»",
  "«-- @review-note bad»",
  "<!-- @review-note bad «-->»",
  "; @review-note bad",
);
extended('src/example.html src/example.htm src/example.xml src/example.svg src/example.vue src/example.svelte',
  "# @review-note bad",
  "// @review-note bad",
  "/* @review-note bad */",
  "-- @review-note bad",
  "«<!-- @review-note bad -->»",
  "; @review-note bad",
);
extended('src/example.ini src/example.el src/example.clj src/example.scm src/example.lisp src/example.asm',
  "# @review-note bad",
  "// @review-note bad",
  "/* @review-note bad */",
  "-- @review-note bad",
  "<!-- @review-note bad -->",
  "«; @review-note bad»",
);

// hash comments survive globs, paths and floor division without interpreting foreign delimiters
extended('config.yaml',
  "paths: src/**",
  "paths: src/**/*.test.js",
  "path: /tmp «# @review-note bad»",
  "path: /tmp «# @review-note bad /home»",
  "ratio = size // 2  «# @review-note bad»",
  "src/** «# @review-note bad»",
  "echo -- /* «# @review-note bad»",
  "ignored: \"text # @review-note literal\"",
  "«#NOTE: see /*»",
  "«# @review-note bad»",
  "*/",
);
extended('script.sh source.py',
  "paths: src/**",
  "paths: src/**/*.test.js",
  "path: /tmp «# @review-note bad»",
  "path: /tmp «# @review-note bad /home»",
  "ratio = size // 2  «# @review-note bad»",
  "src/** «# @review-note bad»",
  "echo -- /* «# @review-note bad»",
  "ignored = \"text # @review-note literal\"",
  "«#NOTE: see /*»",
  "«# @review-note bad»",
  "*/",
);
extended('values.yml',
  "url: https://example.com/path#fragment «# @review-note bad»",
  "description: it's ready «# @review-note bad»",
  "description: users' sessions «# @review-note bad»",
  "description: 'text # @review-note literal'",
);
extended('args.sh', "echo $# «# @review-note bad»");
extended('sample.py',
  "doc = \"\"\"",
  "# @review-note literal",
  "\"\"\"",
  "«# @review-note bad»",
);

// slash comments end at newline and closed blocks after identifiers are not globs
extended('source.ts source.js',
  "const a = 1 «// see #42 for /* delimiters»",
  "«// @review-note bad»",
  "const value = foo«/*",
  " * @review-note bad",
  " */»;",
  "count --; «// @review-note bad»",
  "return flush() «// see #418 for `»",
  "«// @review-note bad»",
  "const text = prefix + /`/.source; «// @review-note bad»",
  "«// @review-note bad»",
  "const s = \"/* @review-note literal */\";",
  "«// prose # @review-note example»",
);

// script division and expression-start regexes preserve trailing comments
extended('input.js input.ts',
  "items[0] / 2; «// @review-note bad»",
  "i++ / 2; «// @review-note bad»",
  "const n = { x: 3 } / 2; «// @review-note bad»",
  "export default /`/.test(x); «// @review-note bad»",
  "else /`/.test(x); «// @review-note bad»",
  "do /`/.test(x); «// @review-note bad»",
  "await /`/.test(x); «// @review-note bad»",
  "typeof /`/.test(x); «// @review-note bad»",
  "void /`/.test(x); «// @review-note bad»",
  "delete /`/.test(x); «// @review-note bad»",
  "in /`/.test(x); «// @review-note bad»",
  "of /`/.test(x); «// @review-note bad»",
  "prefix + /`/.test(x); «// @review-note bad»",
  "value < /`/.test(x); «// @review-note bad»",
);
extended('input.js input.ts', "const pattern = /[/*] @review-note literal/;");

// template interpolation tracks nested templates, braces, escapes and changed lines
extended('view.ts',
  "const a = `literal // @review-note bad`;",
  "const b = `${value «/* @review-note bad */»}`;",
  "const c = `${`nested /* @review-note literal */`} end // @review-note literal`;",
  "const d = `${format({ key: \"}\" }, `nested ${",
  "  value «// @review-note bad»",
  "} // @review-note literal`)} tail /* @review-note literal */`;",
  "const e = `\\${ /* @review-note literal */ }`;",
  "const f = `${ /}/.test(s) «/* @review-note bad */» }`; «// @review-note bad»",
);

// JSX text and quoted attributes are separate from JavaScript expressions
extended('view.jsx view.tsx',
  "const el = <p>Don't close</p>; «// @review-note bad»",
  "<Button onClick={save} /> {«/* @review-note bad */»}",
  "const view = <><p title=\"// @review-note literal\">Don't // @review-note text</p>",
  "  {ok && <Button title={`text /* @review-note literal */`} /> «/* @review-note bad */»}",
  "  <em>{«/* @review-note bad */»}</em></>;",
  "const label = 'value // @review-note literal'; «// @review-note bad»",
);
extended('view.tsx',
  "const id = <T,>(x: T) => x; «// @review-note bad»",
  "const show = <T extends unknown>(x: T) => x; «// @review-note bad»",
  "const el = <Table<Row> label=\"// @review-note literal\" />; «// @review-note bad»",
);

// TypeScript generics stay in code even with JSX-like strings and nested TSX type arguments
extended('view.ts view.mts view.cts',
  "const text = \"</div>\"; const id = <T>(x: T) => x; «// @review-note bad»",
);
extended('view.tsx',
  "type Fn = <T>(x: T) => T; «// @review-note bad»",
  "type Obj = <T>(x: { a: T; b: T }) => T; «// @review-note bad»",
  "interface Fn { <T>(x: T): T } «// @review-note bad»",
  "const id = <const T,>(x: T) => x; «// @review-note bad»",
  "const a = <Table<Record<string, unknown>> data={rows} />; «// @review-note bad»",
  "const b = <Table<() => void> data={rows} />; «// @review-note bad»",
  "const c = <Text>(title) // @review-note literal</Text>; «// @review-note bad»",
  "const d = <T>(Example): // @review-note literal</T>; «// @review-note bad»",
);
extended('view.tsx',
  "type Fn = <T>(",
  "  value: T, «// @review-note bad»",
  "  cb: (arg: T) => \")\",",
  ") => T;",
  "«// @review-note bad»",
);

// JSX tag comments hide punctuation and quoted props hide markers
extended('a.jsx a.tsx a.js a.mjs a.cjs',
  "const el = <Button",
  "  «// @review-note bad»",
  "  «// Don't disable >»",
  "  «/* @review-note bad */» label=\"// @review-note literal\"",
  "/>; «// @review-note bad»",
  "const p = <p>Don't // @review-note literal</p>; «// @review-note bad»",
  "const example = <p>(Example): // @review-note literal</p>;",
  "const more = <Label>(Details): // @review-note literal",
  "</Label>; «// @review-note bad»",
);

// member division and regex statements after conditions retain trailing comments
extended('mod.js',
  "mod.default / 2; «// @review-note bad»",
  "bytes.in / seconds; «// @review-note bad»",
  "call(ok) / 2; «// @review-note bad»",
  "if (ok) /`/.test(s); «// @review-note bad»",
  "if (ready(x)) /[/*] @review-note literal/.test(s); «// @review-note bad»",
  "if (text.includes(')')) /`/.test(s); «// @review-note bad»",
  "if (test(/[(]/, value) «/* ) */») /`/.test(s); «// @review-note bad»",
  "«// @review-note bad»",
);

// division on a continuation line preserves comments without exposing expression-start regexes
extended('ratio.js ratio.ts ratio.tsx',
  "const ratio = total",
  "  / count; «// @review-note bad»",
  "const avg = compute() «// cached»",
  "",
  "  «/* denominator */»",
  "  / size; «// @review-note bad»",
  "const other = values[0]",
  "  / n; «/* @review-note bad */»",
  "const pattern =",
  "  /[/*] @review-note literal/.test(s); «// @review-note bad»",
  "if (ok)",
  "  /`/.test(s); «// @review-note bad»",
  "const label = \"123\"",
  "  / n; «// @review-note bad»",
  "const ratio2 = mod.",
  "  default",
  "  / count; «// @review-note bad»",
  "function done() {}",
  "/`/.test(s); «// @review-note bad»",
  "if (ok) { done(); }",
  "/`/.test(s); «// @review-note bad»",
  "const obj = { value: 3 }",
  "  / count; «// @review-note bad»",
  "const circumference = π",
  "  / count; «// @review-note bad»",
  "const unit = 1.",
  "  / count; «// @review-note bad»",
);

// TypeScript non-null assertions preserve division while unary negation allows a regex
extended('n.ts n.mts n.cts n.tsx',
  "const ratio = total!",
  "  / count; «// @review-note bad»",
  "const mean = compute()!",
  "  / count; «// @review-note bad»",
  "const noMatch = !",
  "  /`/.test(s); «// @review-note bad»",
  "compute()",
  "!/`/.test(s); «// @review-note bad»",
  "compute()",
  "«/* comment */» !/`/.test(s); «// @review-note bad»",
);

// Rust and Ruby ordinary multiline strings protect markers until the closing quote
extended('src.rs',
  "let s = \"open",
  "// @review-note literal",
  "/* @review-note literal */",
  "end\\\" still open",
  "end\"; «// @review-note bad»",
  "let c = 'x'; «// @review-note bad»",
);
extended('src.rb',
  "s = \"open",
  "# @review-note literal",
  "end\" «# @review-note bad»",
  "s = 'open",
  "# @review-note literal",
  "end' «# @review-note bad»",
);

// Ruby heredocs respect quoting, exact terminators, indentation and shift expressions
extended('app.rb',
  "msg = <<EOF «# @review-note bad»",
  "  EOF",
  "# @review-note literal",
  "EOF",
  "«# @review-note bad»",
  "msg = <<~TEXT",
  "  # @review-note literal",
  "  TEXT",
  "«# @review-note bad»",
  "msg = <<-TEXT",
  "# @review-note literal",
  "    TEXT",
  "«# @review-note bad»",
  "msg = <<'RAW'",
  "# @review-note literal",
  "RAW",
  "«# @review-note bad»",
  "warn <<~\"END\"",
  "# @review-note literal",
  "  END",
  "«# @review-note bad»",
  "mask = 1 << bits",
  "«# @review-note bad»",
  "mask = 1<<bits",
  "«# @review-note bad»",
  "bits",
  "msg=<<DOC",
  "# @review-note literal",
  "DOC",
  "«# @review-note bad»",
);

// Ruby and Perl regexes do not expose markers or hide real hash comments
extended('filter.rb filter.pl',
  "re = /'/ «# @review-note bad»",
  "re = /[`\"]/.match(s) «# @review-note bad»",
  "re = %r{[\"']{1,2}} «# @review-note bad»",
  "if /# @review-note literal/.match?(value)",
  "re = %r{# @review-note literal}",
  "value = \"text # @review-note literal\"",
);

// triple and raw quotes respect TOML, Python and shell boundaries
extended('settings.toml',
  "path = 'dir\\' «# @review-note bad»",
  "multi = '''",
  "# @review-note literal",
  "dir\\''' «# @review-note bad»",
  "message = \"\"\"",
  "# @review-note literal",
  "\"\"\" «# @review-note bad»",
);
extended('module.py',
  "s = '''",
  "# @review-note literal",
  "''' «# @review-note bad»",
);
extended('env.sh',
  "msg=\"\"\"$var\"",
  "«# @review-note bad»",
  "x=''''",
  "«# @review-note bad»",
);

// YAML block scalars preserve indentation and resume comments on dedent
extended('settings.yml',
  "steps:",
  "  - run: |-",
  "      # @review-note literal",
  "",
  "      text",
  "    «# @review-note bad»",
  "message: >+ «# @review-note bad»",
  "  # @review-note literal",
  "«# @review-note bad»",
  "values:",
  "  - |2",
  "    # @review-note literal",
  "  «# @review-note bad»",
  "path: 'C:\\' «# @review-note bad»",
  "normal: \"not |\"",
  "  «# @review-note bad»",
);

// YAML node properties and quotes in plain scalars do not change comment boundaries
extended('example.yaml',
  "script: &default |",
  "  # @review-note literal",
  "«# @review-note bad»",
  "tagged: !!str &message >-",
  "  # @review-note literal",
  "«# @review-note bad»",
  "description: Use a single quote ' here",
  "«# @review-note bad»",
  "description: Use a double quote \" here",
  "«# @review-note bad»",
  "quoted: &q 'it''s # @review-note literal",
  "still quoted' «# @review-note bad»",
);

// punctuation in YAML plain scalars does not start quoted nodes or flow collections
extended('config.yml',
  "description: A double quote, \", must be escaped",
  "«# @review-note bad»",
  "description: A single quote, ', is allowed",
  "«# @review-note bad»",
  "example: text [ \" unmatched",
  "«# @review-note bad»",
  "example: text - ' unmatched",
  "«# @review-note bad»",
  "list: [one, \"a # @review-note literal",
  "  # @review-note literal",
  "  end\"] «# @review-note bad»",
  "mapping: {x: 1, y: \"value # @review-note literal\"} «# @review-note bad»",
  "  - &label \"a",
  "    # @review-note literal",
  "    b\" «# @review-note bad»",
);

// multiline shell and SQL strings, parameter expansions and non-escaping attributes
extended('run.sh run.zsh run.bash',
  "value=\"before",
  "# @review-note literal",
  "after\" «# @review-note bad»",
  "value='before",
  "# @review-note literal",
  "dir\\' «# @review-note bad»",
  "echo ${path##*/} «# @review-note bad»",
  "echo ${file#*.} «# @review-note bad»",
  "echo \"${file#*.} # @review-note literal\"",
  "echo $# «# @review-note bad»",
);
extended('q.sql',
  "select 'can''t",
  "-- @review-note literal",
  "/* @review-note literal */",
  "dir\\'; «-- @review-note bad»",
);
extended('a.html b.vue', "<div title=\"dir\\\">«<!-- @review-note bad -->»</div>");

// quoted YAML mapping keys allow hash characters before block scalars
extended('a.yml',
  "\"docs#example\": |",
  "  # @review-note literal",
  "«# @review-note bad»",
  "  - 'docs''#sample': >- «# @review-note bad»",
  "      # @review-note literal",
  "    «# @review-note bad»",
  "«# \"ignored#key\": |»",
  "  «# @review-note bad»",
);

// shell ANSI quotes, escaped dollars and Perl array indices preserve hash comments
extended('run.sh',
  "q=$'\\''",
  "«# @review-note bad»",
  "q=\\$'dir\\' «# @review-note bad»",
  "q=$'# @review-note literal'",
);
extended('filter.pl', "my $last = $#items; «# @review-note bad»");

// heredocs suppress literal markers until each exact delimiter
extended('a.bash',
  "cat <<'END' «# @review-note bad»",
  "END extra",
  "# @review-note literal",
  "END",
  "«# @review-note bad»",
  "cat <<-EOF <<\"TWO\"",
  "\t# @review-note literal",
  "\tEOF",
  "# @review-note literal",
  "TWO",
  "cat <<<\"word\" «# @review-note bad»",
  "echo $((1 << bits)) «# @review-note bad»",
  "«# @review-note bad»",
);

// shell shifts cannot open heredocs even when an operand later appears by itself
extended('run.sh run.bash run.zsh',
  "n=$((1 << shift))",
  "«# @review-note bad»",
  "shift",
  "(( mask = (1 + 2) << bits )) «# @review-note bad»",
  "«# @review-note bad»",
  "bits",
  "(( n =",
  "   1 << limit ))",
  "«# @review-note bad»",
  "limit",
  "n=$((1 << shift)); cat <<END",
  "# @review-note literal",
  "END",
  "«# @review-note bad»",
);

// Ruby character and percent literals protect quotes without hiding subsequent comments
extended('value.rb',
  "value = %(don't) «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %q{a \" quote} «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %Q(nested (don't)) «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %w(can't won't ') «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %W[\"] «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %i{a b '} «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %I<\"> «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %x!don't! «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %s(:\") «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %q|a \" # @review-note literal| «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = %q{escaped \\} don't} «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = ?' «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = ?\" «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = ?\\' «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "value = ?\\\" «# @review-note bad»",
  "«# @review-note bad»",
);
extended('value.rb',
  "msg = %Q{start {nested}",
  "# @review-note literal",
  "end} «# @review-note bad»",
  "mask = value % 4 «# @review-note bad»",
  "re = %r{[\"']{1,2}} «# @review-note bad»",
  "counter %= 4 «# @review-note bad»",
  "«# @review-note bad»",
  "value = %=don't= «# @review-note bad»",
);

// Rust raw C strings match their exact closing hashes
extended('main.rs',
  "let path = cr\"dir\\\"; «// @review-note bad»",
  "let message = cr##\"before \" // @review-note literal",
  "\"# /* @review-note literal */",
  "\"##; «// @review-note bad»",
  "let bytes = br#\"quote \" // @review-note literal\"#; «// @review-note bad»",
);

// C# verbatim multiline literals use doubled quotes and literal backslashes
extended('App.cs',
  "var s = @\"first \"\"quoted\"\"",
  "// @review-note literal",
  "/* @review-note literal */",
  "dir\\\"; «// @review-note bad»",
  "var t = $@\"{name}",
  "// @review-note literal",
  "\"\"end\"\"\"; «/* @review-note bad */»",
  "var u = @$\"more",
  "// @review-note literal",
  "text\"; «// @review-note bad»",
  "var ch = '\"'; «// @review-note bad»",
);

// multiline raw delimiters close exactly and resume scanning the same line
extended('a.sql',
  "SELECT $$",
  "-- @review-note bad",
  "$tag$",
  "-- @review-note bad",
  "$$; «-- @review-note bad»",
  "«-- @review-note bad»",
);
extended('a.sql',
  "SELECT $body$",
  "-- @review-note bad",
  "$$ $BODY$",
  "-- @review-note bad",
  "$body$; «-- @review-note bad»",
  "«-- @review-note bad»",
);
extended('a.lua',
  "local a = [[",
  "-- @review-note bad",
  "]=]",
  "-- @review-note bad",
  "]] «-- @review-note bad»",
  "«-- @review-note bad»",
);
extended('a.lua',
  "local a = [=[",
  "-- @review-note bad",
  "]]",
  "-- @review-note bad",
  "]=] «-- @review-note bad»",
  "«-- @review-note bad»",
);
extended('a.cpp',
  "auto a = R\"delim(",
  "// @review-note bad",
  ")\"",
  "// @review-note bad",
  ")delim\"; «// @review-note bad»",
  "«// @review-note bad»",
);
extended('a.hpp',
  "auto a = u8R\"(",
  "// @review-note bad",
  ")other\"",
  "// @review-note bad",
  ")\"; «// @review-note bad»",
  "«// @review-note bad»",
);

// stylesheet URLs, recursive globs and unclosed comments preserve one finding per anchor
extended('x.css x.scss',
  ".hero { background: url(https://example.com/bg.png); «/* @review-note bad */» }",
  ".icon { background: url(\"https://example.com/a\"); } «// @review-note bad»",
  ".item { content: \"/* @review-note literal */\"; }",
);
extended('unknown',
  "src/**",
  "«# @review-note bad»",
  "«/* unrelated */»",
);
extended('input.js',
  "«/* @review-note bad // @review-note bad»",
  "«// @review-note bad»",
);
extended('switch.c', "case 1:«// @review-note bad»");
extended('component.vue',
  "<style>.hero { background: url(https://example.com/bg.png); «/* @review-note bad */» }",
  ".icon { background: url(\"https://example.com/a\"); } «// @review-note bad»",
  ".item { content: \"/* @review-note literal */\"; }</style>",
);

// C++ numeric separators do not consume character quotes or trailing comments
extended('n.cpp n.hpp',
  "constexpr int timeout = 30'000; «// @review-note bad»",
  "auto bits = 0xCA'FE; «/* @review-note bad */»",
  "auto n = 1'000'000; char c = '/'; «// @review-note bad»",
  "auto text = u8'1'; «// @review-note bad»",
  "auto freq = 1e1'0; «// @review-note bad»",
  "auto factor = 0x1.F'0p2; «// @review-note bad»",
  "auto text = \"30'000 // @review-note literal\";",
);

// protocol-relative stylesheet URLs preserve subsequent comments and quoted content
extended('a.css a.scss',
  ".a{background:url(//cdn.example.com/x)} «/* @review-note bad */»",
  ".b{background:URL( //cdn.example.com/x )} «// @review-note bad»",
  ".c{background:url(\"//cdn.example.com/x /* @review-note literal */\")}",
  "«// @review-note bad»",
  ".d{background:url(",
  "  //cdn.example.net/bg.svg)} «/* @review-note bad */»",
  ".e{background:url(",
  "  \"a)b /* @review-note literal */\")} «/* @review-note bad */»",
);
extended('a.vue',
  "<style>.a{background:url(//cdn.example.com/x)} «/* @review-note bad */»",
  ".b{background:URL( //cdn.example.com/x )} «// @review-note bad»",
  ".c{background:url(\"//cdn.example.com/x /* @review-note literal */\")}",
  "«// @review-note bad»",
  ".d{background:url(",
  "  //cdn.example.net/bg.svg)} «/* @review-note bad */»",
  ".e{background:url(",
  "  \"a)b /* @review-note literal */\")} «/* @review-note bad */»</style>",
);

// Lua long comments check notes until the matching closer while long strings stay literal
extended('a.lua',
  "«--[[",
  "  @review-note bad",
  "]]»",
  "«--[=[ @review-note bad",
  "]]",
  "-- @review-note bad",
  "@review-note bad",
  "]=]» «-- @review-note bad»",
  "local text = [=[",
  "-- @review-note literal",
  "]=] «--[[ @review-note bad ]]»",
  "«--[==[ @review-note IO: EOF drops the last write. ]==]»",
  "«--[[ @review-note IO: ]]»",
);

// Lua decorative long-comment closers cannot supply a rationale
extended('x.lua',
  "«--[[ @review-note IO: --]]»",
  "«--[=[ @review-note IO: intentional ---]=]»",
  "«--[[ @review-note IO: EOF drops the last write. --]]» «-- @review-note bad»",
  "local s = [[ @review-note IO: --]]",
);

// numeric dots and spread syntax do not turn subsequent keywords into JS properties
extended('a.js',
  "const n = 1.",
  "typeof /`/.test(s); «// @review-note bad»",
  "«// @review-note bad»",
);
extended('a.js',
  "const args = [...",
  "typeof /`/.test(s); «// @review-note bad»",
  "«// @review-note bad»",
);
extended('a.js',
  "const ratio = obj1.",
  "default / 2; «// @review-note bad»",
);

// JSX expressions after block comments retain text and expression boundaries
extended('view.js view.jsx view.tsx',
  "const el = «/* comment */» <div>text // @review-note literal</div>;",
  "const next = «/* one */» «/* two */» <p>Don't /* @review-note literal */</p>; «// @review-note bad»",
  "const inner = <Box>{«/* hint */» <span> // @review-note literal</span>}</Box>; «// @review-note bad»",
  "const value = `${«/* hint */» <div> // @review-note literal</div>}`; «// @review-note bad»",
  "if (ok) {}",
  "<div> // @review-note literal </div>;",
  "if (ok) «/* hi */» <p> // @review-note literal</p>;",
  "const cmp = x «/* compare */» <limit; «// @review-note bad»",
);

// unquoted YAML keys may contain embedded hashes while comments cannot open scalars
extended('docs.yml',
  "docs#example: |",
  "  # @review-note literal",
  "«# @review-note bad»",
  "  - a#b#c: >- «# @review-note bad»",
  "      # @review-note literal",
  "    «# @review-note bad»",
  "docs «#example: |»",
  "  «# @review-note bad»",
  "«#ignored: |»",
  "  «# @review-note bad»",
);

// component script language applies only to its own section
extended('panel.vue panel.svelte',
  "<script lang=\"ts\">const avg = total! / count; «// @review-note bad»</script>",
  "<script setup",
  "  lang='tsx'>",
  "const id = <T,>(x: T) => x; «// @review-note bad»",
  "const view = <Box<string>> // @review-note literal</Box>; «// @review-note bad»",
  "</script>",
  "<script lang=jsx>const el = <div> // @review-note literal</div>; «// @review-note bad»</script>",
  "<script data-lang=\"jsx\">const pair = a < b; «// @review-note bad»</script>",
  "<script>const check = !/`/.test(s); «// @review-note bad»</script>",
  "<script setup lang=",
  "  \"ts\"> const avg = total! / count; «// @review-note bad»</script>",
  "<script data-note=\"lang=tsx\">const cmp = x<limit; «// @review-note bad»</script>",
);

// raw Go and Rust strings and Rust lifetimes preserve subsequent comments
extended('src.rs',
  "fn keep<T: Send + 'static>() {} «// @review-note bad»",
  "fn keep<'a, 'b>() where 'a: 'b {} «// @review-note bad»",
  "let x: &'a str = value; «// @review-note bad»",
  "let path = r\"dir\\\"; «// @review-note bad»",
  "let raw = r##\"text \" // @review-note literal",
  "/* @review-note literal */",
  "\"##; «// @review-note bad»",
  "let c = '/'; «// @review-note bad»",
);
extended('src.go',
  "s := `dir\\` «// @review-note bad»",
  "s = `raw",
  "// @review-note literal",
  "` «// @review-note bad»",
);

// component markup switches syntax only inside script and style sections
extended('component.vue component.svelte',
  "<template>// @review-note text</template>",
  "«<!-- @review-note bad -->»",
  "<script lang=\"ts\">",
  "const x = \"// @review-note literal\"; «// @review-note bad»",
  "# @review-note foreign",
  "</script>",
  "// @review-note text",
  "<style scoped>«/* @review-note bad */»</style>",
  "/* @review-note text */",
  "<script>«// @review-note bad»</script>",
  "// @review-note text",
  "<style>",
  "«// @review-note bad»",
  "</style>",
  "«<!--@review-note bad-->»",
);
extended('index.html',
  "<template>// @review-note text</template>",
  "«<!-- @review-note bad -->»",
  "<script lang=\"ts\">",
  "const x = \"// @review-note literal\"; // @review-note bad",
  "# @review-note foreign",
  "</script>",
  "// @review-note text",
  "<style scoped>/* @review-note bad */</style>",
  "/* @review-note text */",
  "<script>// @review-note bad</script>",
  "// @review-note text",
  "<style>",
  "// @review-note bad",
  "</style>",
  "«<!--@review-note bad-->»",
);
extended('page.htm',
  "<div title=\"<!-- @review-note literal -->\">",
  "It's visible «<!-- @review-note bad -->»",
);

// unknown files recover from unclosed blocks and avoid duplicate findings on a line
extended('source',
  "«/* @review-note bad // @review-note bad»",
  "«# @review-note bad»",
  "«;; @review-note bad»",
);

// component sections require exact tag names and support multiline opening attributes
extended('page.vue page.svelte',
  "<script-setup>// @review-note text</script-setup>",
  "<style-guide>/* @review-note text */</style-guide>",
  "<script",
  "  data-test=\"> // @review-note attribute\"",
  "  lang=\"ts\">",
  "«// @review-note bad»",
  "</script>",
  "<style",
  "  scoped",
  ">«/* @review-note bad */»</style>",
  "<script src=\"bundle.js\" />",
  "// @review-note text",
  "«<!-- @review-note bad -->»",
);

// code tokens resembling comments do not hide trailing notes or multiline literals
extended('source',
  "class Queue {",
  "  #field = 1; «// @review-note bad»",
  "  #example = `",
  "  // @review-note literal",
  "  `;",
  "  drain() { --this.#field; «/* @review-note bad */» }",
  "}",
);
extended('styles',
  "a { color: #fff; «/* @review-note bad */» }",
  "b { --color: #fff; «/* @review-note bad */» }",
);

// tracks block and literal state across unchanged lines in a diff
extended('source.txt',
  "«/*",
  "  @review-note bad",
  " * @review-note TAG: hack */»",
  "«<!--",
  " @review-note TAG: --!>»",
  "const text = `",
  " // @review-note bad",
  "/* @review-note bad */",
  "`;",
  "doc = \"\"\"",
  "# @review-note bad",
  "\"\"\"",
  "doc = '''",
  "@review-note bad",
  "'''",
  "const escaped = \"quote \\\" // @review-note bad\";",
  "const quoted = '# @review-note bad'; «// @review-note bad»",
  "* @review-note bad",
  "@review-note bad",
  "«// @review-note-helper»",
  "«// user@review-note.com»",
  "pattern = r'# @review-note bad'",
  "data = b'text // @review-note bad'",
  "const examples = ['first', 'count-- // @review-note bad'];",
  "const sample = { text: 'value # @review-note bad' };",
  "const lines = \"first\\",
  "/* @review-note bad */",
  "last\";",
);

// ordinary quotes reset at EOL while escaped newlines retain literal state
extended('source',
  "x = \"unfinished",
  "«// @review-note bad»",
  "x = 'unfinished",
  "«# @review-note bad»",
  "x = \"continued\\",
  "// @review-note literal\"; «// @review-note bad»",
  "x = 'continued\\",
  "# @review-note literal'",
  "«// @review-note bad»",
);

// regex literals, lifetimes and comment prose cannot hide subsequent anchors
extended('source',
  "const re = /'/;",
  "«// @review-note bad»",
);
extended('source',
  "const re = /[\\r\\n\"`'\\\\]/g;",
  "«// @review-note bad»",
);
extended('source',
  "return /`/;",
  "«// @review-note bad»",
);
extended('source',
  "const re = /[/*]`/;",
  "«// @review-note bad»",
);
extended('source',
  "value.match?(/[\"'`]/)",
  "«// @review-note bad»",
);
extended('source',
  "re = %r{[^\"'`]+}",
  "«// @review-note bad»",
);
extended('source',
  "if /`/.match?(s)",
  "«// @review-note bad»",
);
extended('source',
  "unless /[`]/.match?(s)",
  "«// @review-note bad»",
);
extended('source',
  "while /`/ =~ line",
  "«// @review-note bad»",
);
extended('source',
  "let s: &'static str = name;",
  "«// @review-note bad»",
);
extended('source',
  "fn read<'a>(s: &'a str) -> &'a str {}",
  "«// @review-note bad»",
);
extended('source',
  "«#NOTE: users' sessions»",
  "«// @review-note bad»",
);
extended('source',
  "«;; users' sessions»",
  "«// @review-note bad»",
);
extended('source',
  "«#NOTE: `unfinished»",
  "«// @review-note bad»",
);
extended('source',
  "«;; `unfinished»",
  "«// @review-note bad»",
);
extended('source',
  "users' sessions aren't shared",
  "«// @review-note bad»",
);
extended('source',
  "x = 1 «# users’ sessions»",
  "«// @review-note bad»",
);
extended('source',
  "const re = /'/; «// @review-note bad»",
  "const re = /[\"`]/; «// @review-note bad»",
  "fn read<'a>() {} «// @review-note bad»",
  "let s: &'static str = name; «// @review-note bad»",
);

// unclosed openers, path globs and comment prose do not start multiline blocks
extended('source',
  "«/*»",
  "«// @review-note bad»",
);
extended('source',
  "«<!--»",
  "«// @review-note bad»",
);
extended('source',
  "dir/*",
  "«// @review-note bad»",
);
extended('source',
  "for file in src/*.js; do",
  "«// @review-note bad»",
);
extended('source',
  "if [[ \"$bin\" = /* && -x \"$bin\" ]]; then",
  "«// @review-note bad»",
);
extended('source',
  "dir/*",
  "«// @review-note bad»",
  "«/* unrelated */»",
  "«<!-- unrelated -->»",
);
extended('source',
  "paths: dir/*.js",
  "«// @review-note bad»",
  "«/* unrelated */»",
  "«<!-- unrelated -->»",
);
extended('source',
  "x = /* && ok",
  "«// @review-note bad»",
  "«/* unrelated */»",
  "«<!-- unrelated -->»",
);
extended('source',
  "«#NOTE: /*»",
  "«// @review-note bad»",
  "«/* unrelated */»",
  "«<!-- unrelated -->»",
);
extended('source',
  "«;; example /*»",
  "«// @review-note bad»",
  "«/* unrelated */»",
  "«<!-- unrelated -->»",
);
extended('source',
  "«# comment <!--»",
  "«// @review-note bad»",
  "«/* unrelated */»",
  "«<!-- unrelated -->»",
);
extended('source',
  "const size = «/*",
  " * @review-note bad",
  " */» 42;",
);
extended('source',
  "const size = «/* explanation",
  " * @review-note bad",
  " */» 42;",
);
extended('shell',
  "x = /*",
  "«# @review-note bad»",
  "«/* unrelated */»",
);
extended('source',
  "dir/* «# @review-note bad»",
  "x = /* «# @review-note bad»",
  "dir/* «/* @review-note bad */»",
);
extended('source',
  "«/* @review-note bad»",
  "«// @review-note bad»",
);
extended('source',
  "«<!-- @review-note bad»",
  "«// @review-note bad»",
);

// decorative block closers cannot supply a premise or extend a platitude
extended('source',
  "«/** @review-note TAG: **/»",
  "«/*! @review-note TAG: hack ****/»",
  "«<!-- @review-note TAG: intentional --->»",
  "«<!--@review-note TAG: ----!>»",
  "«/**",
  " * @review-note TAG: workaround **/»",
);

// URLs, floor division and postfix decrement preserve trailing comments
extended('source',
  "url: https://example.com «# @review-note bad»",
  "https://example.com/path#fragment «# @review-note bad»",
  "n = size // 2  «# @review-note bad»",
  "n = (size + 1) // step «# @review-note bad»",
  "count-- «// @review-note bad»",
  "if (i-- > 0) «// @review-note bad»",
  "count-- «/* @review-note bad */»",
  "a[i]-- «// @review-note bad»",
  "get()-- «// @review-note bad»",
);

// external compact comment openers allow markers but still exclude lookalikes
extended('source',
  "«<!--@review-note IO: EOF drops writes. -->»",
  "«--@review-note bad»",
  "select 1 «--@review-note bad»",
  "«<!--@review-note-->»",
  "«<!--@review-note--!>»",
  "«<!--@review-note--->»",
  "«<!--@review-note----!>»",
  "«<!--@review-note-helper-->»",
  "«--@review-note-helper»",
  "user@review-note.com",
  "prefix-@review-note",
);

// Additional dialects and exact fences.
native('app.php', '<?php #[Route("/#x")] «# attribute»', "echo '//'; «/* hi */» «// end»");
native('app.php', "$s = <<<'RAW'", '# hidden', '// hidden', '  RAW; «# done»');
native('main.zig', 'const s = "//"; «// yes»', '  \\\\// literal', '«//! module»', '«/// doc»');
native('app.ex app.exs', 'str = """', '# hidden', '""" «# yes»', "s = '# literal' «# real»");
native('x.scala x.dart', 'val s = """', '// hidden', '""" «/* a /* b */ c */» «// done»');
native('build.gradle x.groovy x.dart', "s = '''", '// hidden', "''' «// done»");
native('data.jsonc config.json5', '{ "path": "//", «/* block */» "url": "https://x" } «// end»');
native('test.ps1', '$a = @"', '# literal', '"@', '«<# block', 'line #>» «# tail»', "'can''t # see' «# yes»");
native('test.psm1', "$b = @'", '# literal', "'@", '`#escaped «# note»');
native('x.scm', '«#| a #| b |# c |#» «; done»');
native('main.vue', '<script>«// x»</script>«<!-- y -->»<style>«/* z */»</style>');
native('main.tsx', 'const x = <Foo>{`${«/* expression */» value}`}</Foo>; «// done»');
native('sigil.exs', 're = ~r/# ignored/ «# real»', 's = ~S(hello # ignored) «# tail»');
native('x.groovy', 'def s = $/ http://example.com /* text */ /$ «// tail»');
native('x.dart', "var s = r'path\\' «// tail»");
native('x.ts', 'const a = <string>value; «// cast»', 'const b = <Array<number>>items; «// cast»');
native('x.rb', 'puts <<A, <<~B «# head»', '# hidden', 'A', '# hidden', ' B', '«# done»');
native('x.sh', "cat <<$'\\u0045OF'", '# ignored', 'EOF', '«# done»');
native('x.vue', '<script lang=ts>const a = <string>b; «// ok»</script>');
native('raw.html', '<script>const s = "<!-- hidden -->";</script>«<!-- real -->»',
  '<STYLE>.x { content: "<!-- hidden -->" }</STYLE>«<!-- after -->»');
native('raw.vue raw.svelte', '<script>const s = "<!-- hidden -->"; «// real»</script>«<!-- real -->»',
  '<style>.x { content: "<!-- hidden -->" } «/* css */»</style>');

// JSX tag state and generic constraints.
native('tags.tsx', 'const a = <Box<T />;', 'const b = <Div>// rendered</Div>; «// real»');
native('attrs.tsx attrs.js', 'const x = <X extends={true}>// rendered</X>; «// real»',
  'const y = <X extends = "string">/* rendered */</X>; «// after»');
native('types.tsx', 'const f = <T «/* type */» extends object>(x: T) => x; «// end»');
native('header.vue header.svelte', '<script>#!foo', '«// real»</script>');
extended('extra.hs', '«/* a /* b */» x «-- real»', '«{- a {- b -} outer -}»');
native('raw.html', '<textarea title=">"><!-- hidden --></TEXTAREA>«<!-- real -->»');
native('raw.xml raw.svg', '<![CDATA[<!-- literal -->]]>«<!-- real -->»');
native('a.lisp a.scm a.clj', '(def s "first', '; hidden', 'last") «; real»');
native('a.ex a.exs', 's = ~S"""', '# hidden', '""" «# real»', 's = ~H"""', '# hidden', '""" «# real»',
  "s = ~s'''", '# hidden', "''' «# real»");
native('a.sh', 'cat <<EOF', 'payload\\', 'EOF', '# hidden', 'EOF', '«# real»');
native('a.sh', "cat <<'EOF'", 'payload\\', 'EOF', '«# quoted»', 'cat <<EOF', 'payload\\\\', 'EOF', '«# even»');
native('a.sh', 'cat <<EOF', 'EO\\', 'F', '«# joined»');
native('a.php', '<p>// html</p><?php echo 1; «// real »?> <b># text</b>',
  "<?= '?>' «/* ?> */» «# short »?> // outside", '<?php «// final»');
native('fragment.php', 'echo 1; «// real»', '«# next»');
native('a.rb', 'x = 1', 'y = 2', 'mask = x <<y', '«# real»');
native('a.py', 's = f"{data["#key"]}" «# real»', "s = f'{row['#id']}' «# next»");
native('a.rb', 'puts <<text', '# hidden', 'text', '«# real»');
native('x.tsx', 'type F = <T «/*/ trivia */»> «/*/ more */» (v: T) => T; «// ok»');
extended('of.js', 'const of = 2; of / 2; «// division»');
native('shift.rb', 'x = 1', 'mask = x <<y', '«# still code»', 'y', '«# after»');
native('boolean.tsx', 'const node = <X extends>// rendered</X>; «// real»',
  'const empty = <X extends />; «// after»');

// Unmatched outer blocks recover to EOL, even when a closer overlaps a new opener.
extended('a.rs a.swift a.kt a.scala a.dart', '«/* /* /*»', '*«/*»', '«/* /* /*»', '*«/*»', '«// end»');
extended('a.rs', '«/* outer /* inner */»', '«/* matched /* nested */ end */» «// real»');
native('a.py', 's = rf"\\{row["#key"]}" «# real»');
native('a.py', 's = f"hello \\\r\n# still inside" «# real»');
native('a.py', "s = f\"{'''don't'''}\" «# real»", "s = f\"{'''", '# inside', "'''}\" «# real»");
native('a.py', 's = f"{data["#key"]  «# lookup»', '}" «# real»');
native('fragment.php', "«// Note: closing »?> isn't needed", '// outside', '«<!-- html -->»');
native('fragment.php', "«/* Note: closing ?> isn't needed */»", '«// next»');
native('fragment.php', 'echo "<?php "; «// real»');
native('fragment.php', "echo '<?= 1 ?>'; «// real»", '«/* <?php */» «# next»');
for (const check of [native, extended]) {
  check('of.js', 'const of = 12; of / 2; load("src/.env"); «// real»');
}
native('boolean.js boolean.jsx boolean.tsx', 'const x = <X extends disabled>// rendered</X>; «// real»');
native('locals.rb', 'obj.puts = 1', 'puts <<EOF', '# hidden', 'EOF', '«# real»');
native('locals.rb', 'x, y = 1, 2', 'x <<y', '«# real»', 'y');
native('join.sh', 'cat <<-EOF', 'EO\\', '\tF', '# hidden', 'EOF', '«# real»');
native('join.sh', 'cat <<-EOF', '\\', '\tEOF', '«# real»');
native('regions.php', 'Welcome "guest" <?php «// real »?> // outside');
native('same-name.tsx', 'const id = <T extends unknown>(x: T) => x; «// real»',
  'const view = <T extends disabled title="attr">// rendered</T>; «// after»');
native('formats.py', 's = f"{value:#x}" «# real»', 's = f"{a[1:3] «# slice»', ':#>{width}}" «# after»',
  's = f"{value:{width «# nested»', '}#x}" «# end»');
native('args.rb', 'foo(puts, x = 1)', 'puts <<EOF', '# hidden', 'EOF', '«# real»');
native('args.rb', 'foo(puts, x, y = 1)', 'puts <<EOF', '# hidden', 'EOF', '«# real»');
native('label.js label.jsx label.tsx', 'const x = <X extends disabled>(label) // rendered</X>; «// real»');
native('return.tsx', 'const f = <T extends unknown>(x: T): T => x; «// first»',
  'const view = <T>// text</T>; «// last»');

// Markup before a PHP island is text, even when it resembles PHP syntax.
for (const prefix of ["Don't forget ", "Don't forget\n", "It's ", "Don't <p>hi</p> ",
  'See https://example.com ', 'Item #1 ', '#1 ', 'Paths: src/*\n', 'Unfinished "quote ']) {
  native('prose.php', prefix + '<?php «// real »?> // outside');
}
native('attribute.php', '<input value="<?php «// real »?>">');
native('fragment.php', "$s = <<<'HTML'", '<p>hi</p>', 'HTML;', 'echo "<?php "; «// real»');
native('fragment.php', 'if ($a <MAX) echo "<?php "; «// real»');
native('fragment.php', '$s = <<<TEXT', '<?php // hidden', 'TEXT; «// real»');

// A later matching JSX tag must not change a generic arrow's interpretation.
for (const signature of [
  '<T extends unknown = any>(x: T)',
  '<T extends keyof U>(x: T)',
  '<T extends readonly string[]>(x: T)',
  '<T extends typeof value>(x: T)',
  '<T extends unknown>(cb: (x: T) => void)',
  '<T extends unknown>(x: T = init())',
  '<T extends unknown>(x: T): { a: T; b: T }',
  '<T extends unknown>(x: T): (arg: T) => void',
  '<T extends Record<string, Array<number>>>(x: T = init(")"))',
]) {
  native('constraints.tsx', 'const f = ' + signature + ' => x; «// first»',
    'const view = <T>// rendered</T>; «// last»');
}
for (const attrs of ['data-testid="1"', 'aria-hidden', 'disabled {...props}', 'disabled title="a"']) {
  native('attributes.tsx attributes.js', 'const x = <X extends ' + attrs + '>// rendered</X>; «// real»',
    'const y = <X extends ' + attrs + '>(a) => a // rendered</X>; «// end»');
}
native('self.tsx self.js', 'const x = <X extends disabled title="line1', '// not comment', 'line2" />; «// real»');
native('text.tsx text.js', 'const x = <X extends disabled>// rendered', '(a) => a;', '</X>; «// real»');

native('nested.py', 's = f"{f"{row["#key"]}"}" «# real»');
native('nested.py', "s = f\"{f'{d['#k']}'}\" «# real»");
native('nested.py', 's = f"{f\'{x «# inner»', '}\'}" «# real»');
native('nested.py', 's = F"{Rf"{row["#key"]}"}" «# real»');
native('nested.py', 's = f"{Fr\'\'\'{row["#key"]}\'\'\'}" «# real»');
native('format.py', 's = rf"{1:\\}" «# real»', 's = f"{1:\\}" «# real»');

for (const expr of ['cond ? a : x = 1', 'foo(bar: x = 1)', '{ a: x = 1 }', 'x, obj.y = 1, 2']) {
  native('local.rb', expr, 'x <<y', '«# real»', 'y');
}
native('receiver.rb', 'x, y = 1, 2', 'obj.x <<EOF', '# hidden', 'EOF', '«# real»');
native('receiver.rb', 'x = 1', 'obj::x <<EOF', '# hidden', 'EOF', '«# real»');
native('receiver.rb', 'x, obj.y = 1, 2', 'y <<EOF', '# hidden', 'EOF', '«# real»');

for (const expr of ['const of = 12; of / 2 + load("src/.env");', 'of / 2, load("src/.env");',
  'of / foo("a/.b");', 'of / foo("a/.bar(x)");']) {
  extended('division.js', expr + ' «// real»');
}
extended('division.js', '{', '  of / 2 + load("src/.env") «// real»', '}');
extended('fragment.js', "of /'{2}/.test(x); «// real»", "of /['/]/.exec(x); «// next»");
native('join.sh', 'cat <<-EOF', '\tEO\\', 'F', '«# real»');
native('join.sh', 'cat <<-EOF', 'EO\\\r\n\tF', '# hidden', 'EOF', '«# real»');
native('inline.tsx', 'const z = <T>// label</T>; const f = <T extends unknown>(x:T) => x; «// real»');
native('args.rb', 'foo(puts, obj.y = 1)', 'puts <<EOF', '# hidden', 'EOF', '«# real»');
native('fragment.php', 'namespace Foo; echo "<?php "; «// real»');
native('fragment.php', 'final class A { const TAG = "<?php "; } «// real»');
native('attribute.php', '"See" <input value="<?php «// real »?>">');
native('constraints.tsx', 'const f = <T extends -1>(x: T) => x; «// real»');
native('constraints.tsx', 'const f = <T extends unknown>(x: T = a > b) => x; «// real»',
  'const view = <T>// hidden</T>; «// end»');
native('attributes.tsx', 'const z = <X extends a b c="abc">(a) => a // hidden</X>; «// real»');
extended('fragment.js', "of /a'b/.test(x); «// real»");
native('fragment.php', "echo'foo <?php '; «// real»");
native('fragment.php', 'echo 1 «# <?php example»', '; «// real»');
native('fragment.php', '$value = 1 «# <?php example»', '; «// real»');

// A later JSX tag with the same name forces a full signature check.
for (const pattern of ['/\\"/', '/[}]/', '/[)]/', '/[//]/', '/[/*]/', '/[\\]]/']) {
  native('pattern.tsx pattern.js', 'const f = <T extends unknown>(r = ' + pattern + ') => "ok"; «// first»',
    'const view = <T>// rendered</T>; «// last»');
}
native('pattern.tsx', 'const f = <T extends unknown>(r = /[}]/) => 1; «// real»',
  'const v = <T></T>; «// end»');
native('pattern.tsx', 'const f = <T extends unknown>(x: T = /\\"/) => "ok"; «// first»',
  'const view = <T>// rendered</T>; «// last»');
for (const operator of ['..', '...']) {
  native('range.rb', 'x = 1', 'range = 0' + operator + 'x <<BITS', '«# real»');
}
extended('fragment.js', "of /(')/.test(x); «// real»");
for (const html of ['<!-- // -->', '<!-- # note -->']) {
  native('prose.php', '«' + html + '» <?php «// real »?> // outside');
}
for (const prose of ['$5 at https://example.com', 'Return to https://example.com', 'Include #1']) {
  native('prose.php', prose + ' <?php «// real »?> // outside');
}
native('fragment.php', "if ($ok) echo'hi <?php // hidden ?>'; «// real»");
native('prose.php', 'Unfinished "quote <?php «// real »?>\\"');
native('fragment.php', 'echo "tag <?php // hidden ?>\\\\"; «// real»');
extended('division.js', 'of /("a/.bar(x)"); «// real»');
native('pattern.tsx', 'const f = <T extends unknown>(r = () => /[}]/) => 1; «// real»',
  'const v = <T></T>; «// end»');
native('pattern.tsx', 'const f = <T extends unknown>(r = «/* note */» /[}]/) => 1; «// real»',
  'const v = <T></T>; «// end»');
native('pattern.tsx', 'const f = <T extends unknown>(r = a «/* note */» / 2) => 1; «// real»',
  'const v = <T></T>; «// end»');
for (const member of ['obj.return', 'obj?.return', 'obj. return']) {
  native('division.tsx', 'const f = <T extends unknown>(r = ' + member + ' / 2) => 1; «// first»',
    'const v = <T></T>; «// end»');
}
extended('division.js', 'of /(")/.bar(x)"); «// real»', "of /(')/.bar(x)'); «// next»");
extended('fragment.js', "of /(')/.test('text'); «// real»");
for (const expression of ['echo true', 'print false', 'return null']) {
  native('literal.php', expression + ' «# <?php fake»', '; «// real»');
}

// Signature lookahead must distinguish postfix assertions and member values from regex prefixes.
for (const value of ['n!', 'fn()!', 'arr[0]!', 'n!!', '$return', 'obj.«/* note */»return', 'obj. «/* note */» return']) {
  native('division.tsx', 'const f = <T extends unknown>(r = ' + value + ' / 2) => r; «// real»',
    'const v = <T></T>; «// end»', '«// tail»');
}
native('division.tsx', 'const f = <T extends unknown>(r = fn()! / 2) => <T>ok</T>; «// real»');
native('division.tsx', 'const f = <T extends unknown>(r = total «// ratio:»',
  '  / count) => 1; «// first»', 'const v = <T>// rendered</T>; «// last»');
native('pattern.tsx', 'const f = <T extends unknown>(u = "https://example.com", r = /[}]/) => r; «// first»',
  'const v = <T></T>; «// last»');
native('pattern.tsx', 'const f = <T extends unknown>(r = () => { return !/[}]/.test(x) }) => r; «// first»',
  'const v = <T></T>; «// last»');
for (const prose of ['Visit https://example.com to print "hello"', 'We include "header" #1',
  'Please include 1 link https://example.com', 'Please return (1) to https://example.com']) {
  native('prose.php', prose + ' <?php «// real »?> // outside');
}
native('prose.php', 'Don\'t include "a" <?php «// real »?> it\'s done');
native('fragment.php', "else echo'hi <?php // hidden ?>'; «// real»");
native('pattern.tsx', 'const z = <T>// label</T>; const f = <T extends unknown>(r = /[}]/) => 1; «// real»',
  'const v = <T></T>; «// end»');
for (const expression of ['!/[}]/.test(x)', '(() => { return /[}]/ })()', '«/* note */» /[}]/']) {
  native('pattern.tsx', 'const z = <T>// label</T>; const f = <T extends unknown>(r = ' + expression + ') => 1; «// first»',
    'const v = <T>// rendered</T>; «// last»');
}
native('division.tsx', 'const f = <T extends unknown>(u = "https://example.com", r = total «// ratio:»',
  '  / count) => 1; «// first»', 'const v = <T>// rendered</T>; «// last»');
native('pattern.tsx', "const f = <T extends unknown>(r = «/* quote: ' */» /[}]/) => 1; «// first»",
  'const v = <T>// rendered</T>; «// last»');
native('pattern.tsx', '«// /*»', 'const f = <T extends unknown>(r = /[}]/) => 1; «// first»',
  'const v = <T></T>; «/* last */»');

// v0.2.0: dotenv grammar, hash URL/Unicode, non-overlapping HTML+PHP, and generic mixed-mode upgrades
native('.env .env.local prod.env config/app.env',
  'COLOR=#fff «# real»',
  'COLOR=#not-a-comment',
  "WIN_PATH='C:\\temp\\'",
  "NAME=Don't «# real»",
  "NAME=O'Reilly-Media",
  '«# line»',
  'A="start',
  "NAME=Don't # hidden",
  'end" «# after»',
  'export KEY = `a\\`',
  '# hidden` «# backtick»',
  'OTHER=x" «# unquoted»',
  'DOCS_URL=https://example.com/#frag',
);
native('.env prod.env', '\uFEFFX = "🪴 # hidden" «# bom»');

native('Makefile Dockerfile nginx.conf app.conf',
  'RUN curl https://example.com/path#fragment «# real»',
  'RUN curl https://example.com/#frag',
  'x=https://a/#one https://b/wiki/Foo_(bar)#sec "# hidden" «# real»',
  'x=https://example.com/#frag;y="a # hidden"',
  'proxy_pass https://example.com/#frag;«# real»',
  "x=https://example.com/#frag,y='a # hidden'",
  'x=https://example.com/#frag"a # hidden"',
  "RUN curl https://en.wikipedia.org/wiki/Main#Newton's_law «# real»",
  "url = https://example.org/Beyoncé's#Albums «# real»",
  "url = https://example.org/数据's#frag «# real»",
  "url = https://example.org/𝟙's#frag",
  'x=`https://a/#url \\` «# real` # rest»',
);

native('a.php a.phtml',
  '«<!-- html 1 -->»<?php «/* php 1 */»',
  'echo "?> <!-- hidden -->"; «/* ?> */»',
  '$value = <<<TEXT', '?> <!-- hidden -->', 'TEXT;',
  '«# php 2 »?>«<!-- html 2 -->»',
  '<div title="<!-- hidden -->"></div>',
  '<div title="<?php echo 1; ?> <!-- hidden -->">x</div>',
  '<div title="<?php «// attr »?> <!-- hidden -->">x</div>',
  '«<!-- outer <?php // inner ?> end -->»',
  '<?php echo 1; ?>«<!-- html 3 -->»',
);
native('a.php a.phtml',
  '<script>const s = "<!-- hidden -->"; const x = <?php «// script »?>;</script>«<!-- real -->»',
  '<textarea><!-- hidden --><?php «/* ta */» ?></textarea>«<!-- after -->»',
);
for (const prose of [
  'Welcome <div>', 'Return to <a href="/">home</a> ', 'Print this page ', 'Include the details ',
  'Class schedule ', 'Copyright (c) 2026\n', 'Overview\n(beta)\n', 'Return 100% ', 'Print (draft) ',
  'Pricing ($5 per user)\n', 'Price ($10)\n', "Note (don't edit)\n", 'Warning (see "docs")\n',
  'Status (draft; WIP)\n', '"Notice"\n', '# Notice\n', 'Public notice\n', 'Private notice\n',
  'Protected content\n', 'Static page\n', 'Use this as a guide\n', 'Class A: Overview\n',
  'Return 1. Overview\n', 'Print "Draft"\n', 'Static page <?php echo $v; ?>\n',
]) {
  native('tpl.php tpl.phtml', prose + '«<!-- html -->»');
}
native('tpl.php tpl.phtml', '<p>See https://example.org/path</p>', 'Private notice: see https://example.org/path');
native('tpl.php tpl.phtml', '"<?php «// real »?>"', "Note (don't edit) <?php «// php »?>\n«<!-- html -->»");
native('tpl.php tpl.phtml', 'See //cdn.example.com <?php «/* ?> */» echo "<!-- hidden -->"; ?>');
native('tpl.php tpl.phtml', 'Notice: "<?php «/* ?> */» echo \'<!-- hidden -->\'; ?>"');
for (const code of [
  'printf("<?php // hidden ?>");',
  'printf ("<?php // hidden ?>");',
  '\\Lib\\emit("<!-- hidden -->");',
  'Logger::info("<?php // hidden ?>");',
  'Logger::info ("a"); printf("<?php // hidden ?>");',
  '$x = $a <MAX_N and $y;\nprintf("<?php // hidden ?>");',
  'return [];', 'return ["<?php // hidden ?>"];', 'return [["]"], ["<?php // hidden ?>"]];',
  'printf(\n  "<?php // hidden ?>"\n);', 'printf(\n  sprintf(")", "<?php // hidden ?>")\n);',
  'echo "a" . "<?php // hidden ?>";', 'echo "a", "<?php // hidden ?>";',
  'if (check($x)) { echo "ok"; }',
  'class A extends B implements C, D { const X = "<!-- hidden -->"; }',
  'enum A: string {}', 'enum B : int {}',
  'final readonly class A {}', 'abstract class A {}', 'interface A {}', 'trait A {}',
  'namespace Lib; use function Lib\\f as g; use const Lib\\ID; use Lib\\Foo as Bar;',
  'function &render($a): ?Foo { return $a; }',
  'declare(strict_types=1);',
  'const VALUE = 1;', 'static $val = 1;',
  'public readonly int $x;', 'private ?Foo $x;', 'protected static $x;',
  'return <<<\'TEXT\'\n<!-- hidden -->\nTEXT;',
  'yield "<!-- hidden -->";', 'throw fail("<!-- hidden -->");',
]) {
  native('code.php', code + ' «// real»');
}
native('code.php', 'echo "hello"; ?>', '«<!-- html -->»');
native('code.phtml', 'printf("<?php // hidden ?>"); «/* ?> */» «// keep »?>', '«<!-- html -->»', '<?php «# last »?>');

native('app.cfg',
  'root = /opt «# note: use /srv»',
  'root = /opt «# note: use /»',
  'root = /opt «# note: use / instead»',
  'root = /opt «# note (see https://example.com/)»',
  'root = /opt «# keep: mount:/sys»',
  'root = /opt «// real»',
  'base = /api «/* real */»',
  'paths = (/opt) «# use /srv»',
  'root = /opt; msg = "path /var # hidden"',
  'root = /opt; msg = "use /tmp" «// real»',
  'paths = /opt, "path /i # hidden"',
  'x = /a; msg = "["; re = /\'/; «// real»',
  're = /foo # hidden/;',
  're = /foo # hidden/gi;',
  '$0 ~ /foo # hidden/ { print $1 }',
  '$0 !~ /foo # hidden/gi{print $1}',
  're = /foo;\'/; «// real»',
  'url = https://example.com,"foo # hidden"',
  'url = https://example.com,"foo" «// real»',
  'proxy_pass https://example.com;«# real»',
  'proxy_pass https://example.com;«// real»',
  'url = https://example.com,«/* real */»',
  "url = https://example.com/Newton's_law#frag",
  "msg = it's ok «// real»",
  "msg = Beyoncé's «# real»",
  "msg = Beyonce\u0301's «# real-nfd»",
  "msg = 𝟙's «# real»",
  "pat = r'# hidden' b'// hidden' f'# hidden' u'# hidden' rb'# hidden' br'// hidden' rf'# hidden' fr'// hidden'",
  "sql = N'# hidden' E'// hidden' X'# hidden'",
  'count = 1 «// see #22»',
  'count = 1 «// ref(#22): retry»',
  'n = size // 2  «# floor»',
  'n = (size + 1) // step «# floor»',
  'x = (a+b)//2',
  "y = d['k']//2",
  '#define X 1',
  '#include <stdio.h>',
  '#ifdef DEBUG',
  '#ifndef GUARD',
  '#elif 1',
  '#else',
  '#endif',
  '#undef X',
  '#pragma once',
  '#nav-bar { content: "x"; }',
  'syntax = "proto3";«// real»',
  'syntax = "proto3";«/** doc',
  ' * line',
  ' */»',
  'message User«/* doc */» {}',
  'include = src/**/*.ts',
  'glob = a/**/b',
  'cp dist/* out/',
  '*/5 * * * *',
  'foo//bar',
  'glob = src/**x',
  '«// real»',
  '«/* ok */»',
  '* not a comment',
);
