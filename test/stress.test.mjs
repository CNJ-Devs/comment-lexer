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
  ['python', 'f"{'.repeat(22000) + 'x' + '}"'.repeat(22000), '# end'],
  ['yaml', 'key: |2-\r\n' + '  # ignored\r\n'.repeat(10000), '# end'],
  ['yaml', 'key: ' + 'a: '.repeat(40000) + 'value', '# end'],
  ['css', 'a{background:url(' + '\\)'.repeat(60000) + ')}', '/* end */'],
  ['html', '<a title="' + '<!--'.repeat(30000) + '">', '<!-- end -->'],
  ['rust', '/*'.repeat(30000) + '*/'.repeat(30000), '// end', 1],
  ['cpp', 'auto s = R"tag(' + ')ta"'.repeat(30000) + ')tag";', '// end'],
  ['sql', 'SELECT $tag$' + '$ta$'.repeat(30000) + '$tag$;', '-- end'],
  ['dotenv', '\uFEFFX = "' + '# hidden\n'.repeat(12000) + '"', '# end'],
  ['hash', 'https://a/Beyoncé\'s_law#frag;'.repeat(4000), '# end'],
  ['php', '<div ' + 'x="1" '.repeat(20000) + '><?php // end ?>', '<!-- tail -->', 1],
  ['unknown', 'x = /[ '.repeat(16000) + 're = /\'/;', '// end'],
];
for (const [language, payload, tail, count = 0] of cases) {
  test(language + ' stress ' + JSON.stringify(payload.slice(0, 15)), () => {
    const source = payload + '\n' + tail;
    assert(source.length > 102400);
    const options = language === 'unknown' ? { fallback: 'mixed' } : { language };
    const elapsed = measure(source, options, count + 1, tail);
    assert(elapsed < 1500, language + ' took ' + elapsed.toFixed(1) + ' ms');
  });
}

// Use the best of three runs to limit scheduling/GC noise, with a separate
// growth check for suffix rescans. Assert the result on every timed run.
function measure(source, options, count, tail) {
  let best = Infinity;
  let last;
  for (let run = 0; run < 3; run++) {
    const start = performance.now();
    const spans = extractComments(source, options);
    best = Math.min(best, performance.now() - start);
    assert.equal(spans.length, count);
    if (count) assert.equal(spans.at(-1).raw, tail);
    last = spans;
  }
  let cursor = 0;
  for (const span of last) {
    assert(span.startOffset >= cursor && span.endOffset > span.startOffset);
    assert.equal(source.slice(span.startOffset, span.endOffset), span.raw);
    cursor = span.endOffset;
  }
  return best;
}

const growthCases = [
  ['tsx', '(<X>//</Y>)+'],
  ['js', '(<X>//</Y>)+'],
  ['tsx', '(<X>/*</Y>)+'],
  ['tsx', '<T> //{'],
  ['tsx', '<span>//</span>+', 'type T = { a: ', ' 0 };'],
  ['tsx', '(<a /*\n/>)+', '', '', { recovered: 1 }],
  ['tsx', '<T extends A>(', '', '</T>', { marker: '' }],
  ['tsx', '(<T extends A>(</T>)+'],
  ['tsx', '<T extends unknown>(cb: () => void) => 1;\n'],
  ['tsx', '<T extends unknown>(cb: () => void) => 1;\n', '', 'const x = <T>// text</T>;'],
  ['php', "Don't forget https://example.com #1 src/*\n", '', '<?php'],
  ['php', 'echo "<?php "; '],
  ['php', ' ', 'class A extends B', '', { marker: '<!-- end -->' }],
  ['php', ' ', 'class A extends ', '', { marker: '<!-- end -->' }],
  ['php', '$5 ', 'Pricing (', ')\n', { marker: '<!-- end -->' }],
  ['php', '<!-- keep -->', 'echo "hello"; ?>\n', '', { recovered: 1, marker: '<!-- keep -->' }],
  ['php', 'x="1" ', '<div ', '><?php', { marker: '// end' }],
  ['php', 'x <?php /* ?> */ // keep ?>', '', '<?php', { recovered: 2, extended: false, marker: '/* <?' }],
  ['dotenv', 'X = " # hidden" # keep\n', '', '', { recovered: 1, marker: '# end' }],
  ['dotenv', '# hidden\n', '\uFEFFX = "', '" ', { marker: '# end' }],
  ['hash', "https://a/Beyoncé's_law#one;", '', '', { marker: '# end' }],
  ['unknown', 'x = /a; ', '', '', { marker: '# end' }],
  ['unknown', 'x = /opt, ', '', '', { marker: '# end' }],
  ['unknown', 'x = /[ ', '', "re = /'/;", { marker: '// end' }],
  ['unknown', 'x = /[ ', '', ']', { marker: '// end' }],
  ['unknown', 's', 'root = /opt # keep:/', '\n', { extra: 1, marker: '# end' }],
  ['unknown', '$0 ~ /foo # hidden/{print $0}\n# keep\n', '', '', { recovered: 1, marker: '# end' }],
  ['unknown', 'a/*', '', ' x */', { extra: 1, marker: '// end' }],
  ['unknown', 'a/* ', '', '\n*/5 * * * *', { marker: '// end' }],
  ['js', 'of /[ if(x) ', '', '', { extended: true }],
  ['rust', '/* /* /*\n*/*\n', '', '', { recovered: 2 }],
  ['yaml', '!<,', '[', ']'],
  ['yaml', '!<,', '[', ' >]'],
];
for (const [language, unit, prefix = '', suffix = '', options = {}] of growthCases) {
  test(language + ' scaling ' + JSON.stringify(unit + suffix), () => {
    const { recovered = 0, extra = 0, extended = recovered > 0, marker } = options;
    const tail = marker ?? (language === 'yaml' ? '# end' : '// end');
    function time(n) {
      const separator = !tail || unit.endsWith('\n') ? '' : ' ';
      const source = prefix + unit.repeat(n) + suffix + separator + tail;
      const count = recovered * n + extra + (tail ? 1 : 0);
      const extractOpts = language === 'unknown' ? { fallback: 'mixed', extended } : { language, extended };
      return measure(source, extractOpts, count, tail);
    }
    checkGrowth(time, language === 'yaml' ? 36000 : 16000);
  });
}

// These malformed probes can all reach the same '>' before a long run of
// whitespace. The final closing tag forces the JSX vs generic arrow check.
for (const language of ['tsx', 'js']) {
  for (const [unit, close, count] of [
    ['<T extends a={/[//]/}/>;', '\n>', 1],
    ['<T extends {/[/*]/, ', '*/>', 0],
    ["<T extends {/\\'/, ", "'>", 0],
  ]) {
    test(language + ' shared whitespace after ' + unit, () => {
      checkGrowth(n => {
        const source = unit.repeat(n) + close + ' '.repeat(32 * n) + '// tail\n</T>';
        return measure(source, { language }, count, '// tail');
      }, 4000);
    });
  }
}

function checkGrowth(time, size) {
  time(128);
  const small = time(size / 4);
  const large = time(size);
  // Four times the input costs ~4x for a single pass and ~16x for quadratic work.
  assert(large < 1500 && large < small * 10 + 40,
    '4x input grew from ' + small.toFixed(1) + ' ms to ' + large.toFixed(1) + ' ms');
}
