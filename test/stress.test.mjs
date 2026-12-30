import assert from 'node:assert/strict';
import test from 'node:test';
import { extractComments } from 'comment-lexer';

const cases = [
  ['unknown', '= /*' + '\n'.repeat(110000) + 'x', '// end', 1],
  ['js', 'const re = /[' + '\\]'.repeat(60000) + ']/;', '// end'],
  ['js', '/['.repeat(55000), '// end'],
  ['js', '/*x*/'.repeat(22000), '// end', 22000],
  ['tsx', 'const x = ' + '<X>'.repeat(16000) + '</X>'.repeat(16000), '// end'],
  ['shell', "cat <<E'OF'\n" + '# ignored\r\n'.repeat(10000) + 'EOF', '# end'],
  ['shell', 'echo ' + '\\#'.repeat(60000), '# end'],
  ['ruby', 'x = %q{' + '{'.repeat(55000) + '}'.repeat(55001), '# end'],
  ['ruby', 'x = <<END\n' + '# ignored\n'.repeat(11000) + 'END', '# end'],
  ['yaml', 'key: |2-\r\n' + '  # ignored\r\n'.repeat(10000), '# end'],
  ['yaml', 'key: ' + 'a: '.repeat(40000) + 'value', '# end'],
  ['css', 'a{background:url(' + '\\)'.repeat(60000) + ')}', '/* end */'],
  ['html', '<a title="' + '<!--'.repeat(30000) + '">', '<!-- end -->'],
  ['rust', '/*'.repeat(30000) + '*/'.repeat(30000), '// end', 1],
  ['cpp', 'auto s = R"tag(' + ')ta"'.repeat(30000) + ')tag";', '// end'],
  ['sql', 'SELECT $tag$' + '$ta$'.repeat(30000) + '$tag$;', '-- end'],
];
for (const [language, payload, tail, count = 0] of cases) {
  test(language + ' stress ' + JSON.stringify(payload.slice(0, 15)), () => {
    const source = payload + '\n' + tail;
    assert(source.length > 102400);
    const options = language === 'unknown' ? { fallback: 'mixed' } : { language };
    const start = performance.now();
    const spans = extractComments(source, options);
    const elapsed = performance.now() - start;
    assert.equal(spans.length, count + 1);
    assert.equal(spans.at(-1).raw, tail);
    assert(elapsed < 200, language + ' took ' + elapsed.toFixed(1) + ' ms');
  });
}
