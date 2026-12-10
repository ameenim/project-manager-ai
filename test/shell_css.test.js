'use strict';
// Guards for the flat shell layer: solid token surfaces, responsive layout, and reduced-motion press feedback.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const PUBLIC = path.join(__dirname, '..', 'public');
const pub = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8');

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

test('pages load the solid shell and retired glass assets are absent', () => {
  const pages = filesUnder(PUBLIC).filter((file) => file.endsWith('.html'));
  for (const page of pages) {
    const html = fs.readFileSync(page, 'utf8');
    assert.doesNotMatch(html, /(?:glass\.css|live-bg\.js|glass-refract\.js)/, path.basename(page) + ' has no retired glass references');
  }
  for (const file of ['glass.css', 'live-bg.js', 'glass-refract.js']) {
    assert.equal(fs.existsSync(path.join(PUBLIC, file)), false, file + ' is absent');
  }
  for (const page of ['app.html', 'admin.html', 'index.html', 'login.html']) {
    assert.match(pub(page), /<link rel="stylesheet" href="shell\.css">/, page + ' links shell.css');
  }
});

test('public styles contain no glass blur or retired glass tokens', () => {
  const textFiles = filesUnder(PUBLIC).filter((file) => /\.(?:css|html|js|json|svg|txt)$/i.test(file));
  for (const file of textFiles) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /backdrop-filter|--glass|--lv-/i, path.relative(PUBLIC, file) + ' has no retired glass styling');
  }
});

test('shell.css uses token colors and keeps phone touch, wrapping and reduced-motion rules', () => {
  const css = pub('shell.css');
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b|\b(?:rgb|hsl)a?\s*\(/i, 'shell.css has no literal colors');
  const colorProperties = /(?:^|[;{])\s*(?:color|background(?:-color)?|border-color|box-shadow|outline(?:-color)?)\s*:\s*([^;}]+)/g;
  for (const match of css.matchAll(colorProperties)) assert.match(match[1], /var\(/, 'shell color values come from tokens.css');
  assert.match(css, /pointer:\s*coarse[\s\S]*?min-height:\s*44px/, 'phone controls keep 44px touch targets');
  assert.match(css, /\.dw-grip\s*\{[^}]*min-width:\s*44px/, 'the drag grip keeps a 44px touch target');
  assert.match(css, /\.lg-head\s*>\s*\.grow[^}]*flex:\s*1 1 100%/, 'the log heading wraps on phones');
  assert.match(css, /\.upd-head\s*>\s*\.grow[^}]*flex:\s*1 1 100%/, 'the update heading wraps on phones');
  assert.match(css, /\.wm-top\s*>\s*\.grow\s*\{\s*display:\s*none/, 'the widget heading spacer is hidden on phones');
  assert.match(css, /\.wm-top\s*>\s*label\s*\{\s*flex:\s*1 1 100%/, 'the widget heading label wraps on phones');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?:active[^}]*transform:\s*none/, 'reduced motion disables press feedback');
});
