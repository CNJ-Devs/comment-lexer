import assert from 'node:assert/strict';
import test from 'node:test';
import { detectLanguage, extractComments, SUPPORTED_LANGUAGES } from 'comment-lexer';

const names = {
  js: ['main.cjs', 'a.ts', 'types.d.mts'], jsx: ['example.JSX'], tsx: ['app.tsx'],
  c: ['x.c'], cpp: ['x.hpp'], java: ['A.java'], csharp: ['Program.cs'], go: ['a.go'],
  kotlin: ['build.kts'], scala: ['main.scala'], groovy: ['build.gradle'], dart: ['x.dart'],
  rust: ['lib.rs'], swift: ['App.swift'], zig: ['main.zig'], powershell: ['x.ps1'],
  hash: ['Makefile', 'GNUmakefile.am', 'Dockerfile', 'Containerfile.dev', 'app.conf'],
  dotenv: ['.env', '.env.local', 'config/.env.production', 'prod.env', 'config/APP.ENV'],
  yaml: ['x.yml'], toml: ['x.toml'], shell: ['x.sh'], ruby: ['Gemfile', 'Rakefile', 'x.rb'],
  perl: ['x.pm'], python: ['x.pyi'], php: ['x.php'], elixir: ['x.exs'], sql: ['x.sql'],
  css: ['x.css'], scss: ['x.scss', 'x.less'], lua: ['x.lua'], haskell: ['x.hs'], lisp: ['x.cljc'],
  vue: ['app.vue'], svelte: ['app.svelte'], html: ['Dockerfile.xml', 'x.svg'],
  ini: ['.env.ini'], properties: ['x.properties'], gitignore: ['.gitignore'],
  json: ['data.json', 'src/.env.json', 'tsconfig/app.json', 'other.vscode/x.json'],
  jsonc: ['tsconfig.build.json', 'jsconfig.json', 'src/.vscode/settings.json',
    'c:\\repo\\.devcontainer\\devcontainer.json', 'data.JSON5', 'data.jsonc'],
};
test('language IDs are unique, frozen and reachable', () => {
  assert(Object.isFrozen(SUPPORTED_LANGUAGES));
  assert.deepEqual([...SUPPORTED_LANGUAGES].sort(), Object.keys(names).sort());
  assert.equal(detectLanguage('src/js'), 'unknown');
});
for (const [id, paths] of Object.entries(names)) {
  test('detect ' + id, () => {
    for (const filename of paths) assert.equal(detectLanguage(filename), id, filename);
  });
}

for (const eol of ['\r\n', '\n', '\r']) {
  test('UTF-16 offsets and physical lines for ' + JSON.stringify(eol), () => {
    const a = '😀 /// first', b = '/*two' + eol + 'three*/';
    const source = a + eol + b + '/**/' + eol + '//!four' + eol;
    const pos = a.length + eol.length, end = pos + b.length, last = end + 4 + eol.length;
    assert.deepEqual(extractComments(source, { language: 'rust' }), [
      { kind: 'line', raw: '/// first', text: ' first', opener: '///',
        startOffset: 3, endOffset: a.length, startLine: 1, endLine: 1 },
      { kind: 'block', raw: b, text: 'two' + eol + 'three', opener: '/*',
        startOffset: pos, endOffset: end, startLine: 2, endLine: 3 },
      { kind: 'block', raw: '/**/', text: '', opener: '/*',
        startOffset: end, endOffset: end + 4, startLine: 3, endLine: 3 },
      { kind: 'line', raw: '//!four', text: 'four', opener: '//!',
        startOffset: last, endOffset: last + 7, startLine: 4, endLine: 4 },
    ]);
  });
}

test('unknown input is opt-in, explicit language wins and JSON stays strict', () => {
  const source = 'https://a/#frag\r\n// ok\n# yes\r/* block */';
  for (const options of [undefined, { filename: 'unknown' }, { language: 'toString' }, { fallback: 'none' },
    { filename: 'a.json', fallback: 'mixed' }, { filename: 'x.js', language: 'json' }]) {
    assert.deepEqual(extractComments(source, options), []);
  }
  assert.deepEqual(extractComments(source, { fallback: 'mixed' }).map(x => x.text), [' ok', ' yes', ' block ']);
  assert.deepEqual(extractComments('# x', { language: 'python', filename: 'x.js' }).map(x => x.raw), ['# x']);
});

for (const [language, source, opener, text] of [
  ['js', '/*/', '/*', '/'], ['rust', '/* a /* b */', '/*', ' a /* b */'],
  ['haskell', '{- outer {- inner -} -}', '{-', ' outer {- inner -} '],
  ['lua', '--[==[ hello ]==]', '--[==[', ' hello '], ['html', '<!--abc--!>', '<!--', 'abc'],
  ['powershell', '<#hello\rworld#>', '<#', 'hello\rworld'], ['js', '/* left\r\n', '/*', ' left\r\n'],
]) {
  test('strip only matched delimiters in ' + JSON.stringify(source), () => {
    const [span] = extractComments(source, { language });
    assert.equal(span.opener, opener);
    assert.equal(span.kind, 'block');
    assert.equal(span.raw, source);
    assert.equal(span.text, text);
    assert.equal(span.endLine, source.split(/\r\n?|\n/).length);
  });
}
test('ordinary strings recover at EOL while open multiline literals hide the remainder', () => {
  for (const [language, source] of [['js', '`\n// no'], ['python', '"""\n# no'], ['rust', 'r#"\n// no'],
    ['shell', 'cat <<EOF\n# no'], ['sql', '$x$\n-- no'], ['cpp', 'R"word(\n// no']]) {
    assert.deepEqual(extractComments(source, { language }), []);
  }
  assert.deepEqual(extractComments('"oops\r// yes', { language: 'js' }).map(x => x.startLine), [2]);
});

test('path aliases filename, explicit options take precedence and null is safe', () => {
  const raw = options => extractComments('// real', options).map(span => span.raw);
  assert.deepEqual(raw({ path: 'lib/a.js' }), ['// real']);
  assert.deepEqual(raw({ path: 'lib/a.js', filename: 'data.json' }), []);
  assert.deepEqual(raw({ path: 'data.json', language: 'js' }), ['// real']);
  assert.deepEqual(raw({ filename: null, path: 'lib/a.js' }), ['// real']);
  assert.deepEqual(raw(null), []);
  assert.deepEqual(extractComments('const x = <Foo>bar; // cast', { path: 'lib/a.ts' })
    .map(span => span.raw), ['// cast']);
});

test('mixed mode ignores list bullets with and without extended syntax', () => {
  const input = '* item\n  * next\n; keep\n# keep';
  for (const extended of [false, true]) {
    assert.deepEqual(extractComments(input, { fallback: 'mixed', extended }).map(x => x.raw),
      ['; keep', '# keep']);
  }
});

test('extended recovery accounts for unmatched outer nested blocks', () => {
  const input = '/* outer /* inner */\r\n// real';
  assert.equal(extractComments(input, { language: 'rust' })[0].raw, input);
  const spans = extractComments(input, { language: 'rust', extended: true });
  assert.deepEqual(spans.map(x => [x.startLine, x.raw, x.text]), [
    [1, '/* outer /* inner */', ' outer /* inner */'], [2, '// real', ' real'],
  ]);
});

function assertSpanContract(source, spans) {
  let cursor = 0;
  for (const span of spans) {
    assert(span.startOffset >= cursor, `overlapping span at ${span.startOffset} < ${cursor}`);
    assert(span.endOffset > span.startOffset);
    assert.equal(source.slice(span.startOffset, span.endOffset), span.raw);
    assert(span.raw.startsWith(span.opener));
    assert.equal(span.startLine, source.slice(0, span.startOffset).split(/\r\n?|\n/).length);
    assert.equal(span.endLine, source.slice(0, span.endOffset).split(/\r\n?|\n/).length);
    cursor = span.endOffset;
  }
}

test('dotenv handles BOM, export, multiline quotes, literal single-quote escapes and UTF-16 offsets', () => {
  const source = [
    '\uFEFFX = "🪴 # hidden" # first',
    "WIN_PATH='C:\\temp\\'",
    "NAME=Don't # second",
    'COLOR=#fff # third',
    'export MULTI = "a\\"\r# hidden\nb" # fourth',
    'TICK = `x\\`\n# hidden` # fifth',
    'OTHER=x" # sixth',
    'BARE="val"#not-comment',
    '#last',
  ].join('\r\n');
  for (const filename of ['.env', '.env.local', 'prod.env', 'config/APP.ENV']) {
    assert.equal(detectLanguage(filename), 'dotenv');
    const spans = extractComments(source, { filename });
    assertSpanContract(source, spans);
    assert.deepEqual(spans.map(s => [s.kind, s.opener, s.raw, s.text, s.startLine]), [
      ['line', '#', '# first', ' first', 1],
      ['line', '#', '# second', ' second', 3],
      ['line', '#', '# third', ' third', 4],
      ['line', '#', '# fourth', ' fourth', 7],
      ['line', '#', '# fifth', ' fifth', 9],
      ['line', '#', '# sixth', ' sixth', 10],
      ['line', '#', '#last', 'last', 12],
    ]);
  }
  const bom = '\uFEFFX = "🪴 # hidden" # keep';
  const [span] = extractComments(bom, { language: 'dotenv' });
  assertSpanContract(bom, [span]);
  assert.deepEqual(span, {
    kind: 'line', raw: '# keep', text: ' keep', opener: '#',
    startOffset: 19, endOffset: bom.length, startLine: 1, endLine: 1,
  });
});

test('hash skips URL fragments and Unicode intra-word apostrophes natively', () => {
  const source = [
    "RUN curl https://en.wikipedia.org/wiki/Main#Newton's_law # first",
    'x=https://example.com/#frag;y="a # hidden"',
    'proxy_pass https://example.com/#frag;# second',
    "x=https://example.com/#frag,y='a # hidden'",
    'x=https://example.com/#frag"a # hidden"',
    "url = https://example.org/Beyoncé's_discography#Albums # third",
    "url = https://example.org/Beyonce\u0301's#Albums # third-nfd",
    "url = https://example.org/数据's#frag # fourth",
    "url = https://example.org/𝟙's#frag",
    "NAME=Beyoncé's # fifth",
    "NFD=Beyonce\u0301's # fifth-nfd",
    "LABEL=𝟙's # sixth",
    'set $a https://a/#frag; set $b "start \\\r\nend"; # seventh',
    '# See https://example.com',
    'RUN echo `foo',
    '# eighth',
  ].join('\r\n');
  for (const filename of ['Makefile', 'Dockerfile', 'nginx.conf']) {
    const spans = extractComments(source, { filename });
    assertSpanContract(source, spans);
    assert.deepEqual(spans.map(s => [s.startLine, s.raw]), [
      [1, '# first'], [3, '# second'], [6, '# third'], [7, '# third-nfd'],
      [8, '# fourth'], [10, '# fifth'], [11, '# fifth-nfd'], [12, '# sixth'],
      [14, '# seventh'], [15, '# See https://example.com'], [17, '# eighth'],
    ]);
  }
});

test('php extracts HTML and PHP comments non-overlapping in ascending order', () => {
  const nested = '<!-- outer <?php // inner ?> still outer -->\n<?php // after ?>';
  const nestedSpans = extractComments(nested, { filename: 'view.php' });
  assertSpanContract(nested, nestedSpans);
  assert.deepEqual(nestedSpans.map(s => [s.kind, s.opener, s.raw]), [
    ['block', '<!--', '<!-- outer <?php // inner ?> still outer -->'],
    ['line', '//', '// after '],
  ]);

  const attr = '<div title="<?php /* attr */ echo 1; ?> <!-- not a comment -->"><!-- html --></div>';
  const attrSpans = extractComments(attr, { filename: 'view.phtml' });
  assertSpanContract(attr, attrSpans);
  assert.deepEqual(attrSpans.map(s => [s.kind, s.opener, s.raw]), [
    ['block', '/*', '/* attr */'],
    ['block', '<!--', '<!-- html -->'],
  ]);

  const rawText = '<script>const s = "<!-- hidden -->"; const x = <?php // script ?>;</script><!-- real -->';
  const rawSpans = extractComments(rawText, { filename: 'view.php' });
  assertSpanContract(rawText, rawSpans);
  assert.deepEqual(rawSpans.map(s => s.raw), ['// script ', '<!-- real -->']);

  const multiHeredoc = '<?php echo <<<A, <<<B\n?> <!-- hidden A -->\nA\n?> <!-- hidden B -->\nB;\n// after ?>\n<!-- html -->';
  const hdSpans = extractComments(multiHeredoc, { filename: 'hd.php' });
  assertSpanContract(multiHeredoc, hdSpans);
  assert.deepEqual(hdSpans.map(s => s.raw), ['// after ', '<!-- html -->']);

  const pureHtml = 'Pricing ($5)\nPrint (draft)\nNote (don\'t edit)\n<p>https://example.org/path</p>\n<!-- html -->';
  for (const filename of ['a.php', 'a.phtml']) {
    const htmlSpans = extractComments(pureHtml, { filename });
    assertSpanContract(pureHtml, htmlSpans);
    assert.deepEqual(htmlSpans.map(s => [s.startLine, s.raw]), [[5, '<!-- html -->']]);
  }

  const tagless = '$x = $a <MAX_N and $y;\rprintf("<?php // hidden ?>"); /* ?> */ // keep ?>\r<!-- html -->\r\n<?php # last ?>';
  const tlSpans = extractComments(tagless, { filename: 'a.phtml' });
  assertSpanContract(tagless, tlSpans);
  assert.deepEqual(tlSpans.map(s => [s.startLine, s.raw]), [
    [2, '/* ?> */'], [2, '// keep '], [3, '<!-- html -->'], [4, '# last '],
  ]);
});

test('mixed mode upgrades paths, URLs, Unicode apostrophes, division, directives and adjacent punctuation', () => {
  const source = [
    'root = /opt # note',
    'root = /opt # see /srv',
    'root = /opt # see https://example.com/',
    '$0 ~ /foo # bar/ { print $1 }',
    '$0 !~ /foo # bar/gi{print $1}',
    'x = /a; msg = "["; re = /\'/; // after regex',
    'url = https://example.org/Beyoncé\'s#frag # url comment',
    'url = https://example.org/Beyonce\u0301\'s#frag # nfd url comment',
    'url = https://example.org/𝟙\'s#frag',
    'msg = Beyoncé\'s # unicode1',
    'msg = Beyonce\u0301\'s # unicode1-nfd',
    'msg = 𝟙\'s # unicode2',
    'pat = r\'# py-raw\' b\'// py-bytes\' f\'# py-fmt\' u\'# py-uni\' rb\'# py-rb\' br\'// py-br\' rf\'# py-rf\' fr\'// py-fr\'',
    'sql = N\'# sql-n\' E\'// sql-e\' X\'# sql-x\'',
    'count = 1 // see #22',
    'n = size // 2  # floor div',
    'x = (a+b)//2',
    'y = d[\'k\']//2',
    'z = (a+b)//2 # after tight floor',
    '#define FOO 1',
    '#include <stdio.h>',
    '#ifdef DEBUG',
    '#ifndef GUARD',
    '#elif 1',
    '#else',
    '#endif',
    '#undef FOO',
    '#pragma once',
    '#nav-bar { color: red; }',
    'proxy_pass https://example.com;# after semi',
    'x = 1,# after comma',
    'syntax = "proto3";// semi slash',
    'fn()// paren slash',
    'arr[0]// bracket slash',
    '{}// brace slash',
    '"str"// quote slash',
    'foo//bar',
    'message User/* adjacent doc */ {}',
    'include = src/**/*.ts',
    'glob = a/**/b',
    'cp dist/* out/',
    '*/5 * * * *',
    'src/**',
    '# after glob',
    '/* later block */',
    '* not a comment',
  ].join('\n');
  for (const extended of [false, true]) {
    const spans = extractComments(source, { fallback: 'mixed', extended });
    assertSpanContract(source, spans);
    assert.deepEqual(spans.map(s => [s.startLine, s.raw]), [
      [1, '# note'],
      [2, '# see /srv'],
      [3, '# see https://example.com/'],
      [6, '// after regex'],
      [7, '# url comment'],
      [8, '# nfd url comment'],
      [10, '# unicode1'],
      [11, '# unicode1-nfd'],
      [12, '# unicode2'],
      [15, '// see #22'],
      [16, '# floor div'],
      [19, '# after tight floor'],
      [30, '# after semi'],
      [31, '# after comma'],
      [32, '// semi slash'],
      [33, '// paren slash'],
      [34, '// bracket slash'],
      [35, '// brace slash'],
      [36, '// quote slash'],
      [38, '/* adjacent doc */'],
      [44, '# after glob'],
      [45, '/* later block */'],
    ]);
  }
  for (const glob of ['include = src/**/*.ts', 'a/**/b', 'cp dist/* out/\n*/5 * * * *', '(a+b)//2', "d['k']//2"]) {
    assert.deepEqual(extractComments(glob, { fallback: 'mixed' }), [], glob);
  }
});
