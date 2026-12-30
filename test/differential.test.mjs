import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'acorn';
import { extractComments } from 'comment-lexer';

const fixtures = {
  'of binding and separator': 'for (const of of /[/*]/.source) {} // after\n// next',
  'private keyword': 'class X { #return = 2; f() { return this.#return / 2; // real\n} }',
  'contextual of': 'const of = 6; const n = of / 2; // real\nof / 3; // after',
  'for-of regex': 'for (const item of /[/*]/.source) { /* inside */ } // after',
  'doc lines': "/// docs\n//! banner\n/** doc */",
  "contextual identifiers": "const control = 12; control / 2; // tail",
  "Acorn ESM distribution": readFileSync(new URL(import.meta.resolve("acorn")), "utf8"),
  'hashbang and EOLs': '#!/usr/bin/env node\r// one\r\nlet s="🙃"; /* two\nthree */ // last',
  'escaped slash and class': String.raw`const re = /[/*"']\/\/\w+/g; /* real */ re.test("//");`,
  'templates': 'const x = `// ${{ y: `/* ${ /}/.test(x) /* nested */ } //` }}`; // end',
  'division': 'const n = obj.return /* n */ / obj.if(x) / 2; // end\na++ / 2; /* OK */',
  'arrows and control': 'if (test(/[(]/)) /[/*]/.test(s); else /[//]/.test(x); // hi\nconst f = () => /[/*]/;',
  'blocks': 'function f() {} /[/*]/.test(x); class C {} /[//]/.test(s); // end',
  'expressions': 'const n = {} / 2, v = function(){} / 2, w = class {} / 2; /* OK */',
  'continuation': 'const n = total\n/*x*/ / count; // done\nconst p =\n /[/*]/; // pattern',
  'spread and optional call': 'const a = [...xs, .../["\']/.source]; f?.(/[/]/); // trailing',
  'adjacent blocks': '/**//** doc *//*one*//* two */ const a = 1; // final',
};
for (const dir of ['src', 'test']) {
  for (const file of readdirSync(new URL('../' + dir, import.meta.url)).filter(f => f.endsWith('.mjs'))) {
    const path = dir + '/' + file;
    fixtures[path] = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  }
}
for (const [label, source] of Object.entries(fixtures)) {
  test('Acorn parity — ' + label, () => {
    const expected = [];
    parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true,
      onComment(block, text, startOffset, endOffset, start, end) {
        expected.push({ kind: block ? 'block' : 'line', text, startOffset, endOffset,
          raw: source.slice(startOffset, endOffset), startLine: start.line, endLine: end.line });
      },
    });
    const result = extractComments(source, { language: 'js' }).map(({ opener, ...span }) => span);
    assert.deepEqual(result, expected);
  });
}
