import assert from 'node:assert/strict';
import test from 'node:test';
import { detectLanguage, extractComments, SUPPORTED_LANGUAGES } from 'comment-lexer';

const names = {
  js: ['main.cjs', 'a.ts', 'types.d.mts'], jsx: ['example.JSX'], tsx: ['app.tsx'],
  c: ['x.c'], cpp: ['x.hpp'], java: ['A.java'], csharp: ['Program.cs'], go: ['a.go'],
  kotlin: ['build.kts'], scala: ['main.scala'], groovy: ['build.gradle'], dart: ['x.dart'],
  rust: ['lib.rs'], swift: ['App.swift'], zig: ['main.zig'], powershell: ['x.ps1'],
  hash: ['Makefile', 'GNUmakefile.am', 'Dockerfile', 'Containerfile.dev', '.env', '.env.local'],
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
