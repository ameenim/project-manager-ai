'use strict';
// Contract value card: many currencies render as a bounded stacked list, one stays a plain number, none shows 0.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'public', 'app_org.js'), 'utf8');
const m = src.match(/function valueHtml\(by\) \{[\s\S]*?\n  \}\n/);
assert.ok(m, 'valueHtml helper exists');
const esc = (x) => String(x).replace(/[&<>"]/g, '');
const t = (k, p) => `${k}:${p ? p.n : ''}`;
const valueHtml = new Function('esc', 't', `${m[0]}; return valueHtml;`)(esc, t);

test('ORG-VAL-01 seven currencies show top 3 and fold the rest, sorted by amount', () => {
  const h = valueHtml({ AED: 5, USD: 900, SAR: 700, QAR: 600, KWD: 4, OMR: 3, JOD: 2 });
  assert.equal((h.match(/class="org-cur"/g) || []).length, 7);
  assert.match(h, /org_cur_more:4/);
  assert.ok(h.indexOf('USD') < h.indexOf('SAR') && h.indexOf('SAR') < h.indexOf('QAR'));
  assert.ok(!h.includes(', '), 'no comma joined string');
});
test('ORG-VAL-02 one currency stays a plain number and none shows 0', () => {
  assert.equal(valueHtml({ USD: 1234567 }), '1,234,567 USD');
  assert.equal(valueHtml({}), '0');
});
test('ORG-VAL-03 both renderers use the shared helper and the planned line is labeled', () => {
  assert.equal((src.match(/valueHtml\(T\.value_by_currency\)/g) || []).length, 2);
  assert.ok(!/T\.planned \+ '%'/.test(src));
});
