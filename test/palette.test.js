'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', 'public');
const tokens = fs.readFileSync(path.join(PUBLIC, 'tokens.css'), 'utf8');
const shell = fs.readFileSync(path.join(PUBLIC, 'shell.css'), 'utf8');

function declarations(block) {
  return Object.fromEntries([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function blockFor(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = tokens.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `missing token block ${selector}`);
  return declarations(match[1]);
}

const light = blockFor(':root');
const darkSystem = blockFor(':root:not([data-theme="light"])');
const darkExplicit = blockFor(':root[data-theme="dark"]');

const expectedLight = {
  '--bg': '#f5f7fc',
  '--surface': '#ffffff',
  '--border': '#dbe1ee',
  '--border-strong': '#c9d2e4',
  '--text': '#141c30',
  '--muted': '#4f5a73',
  '--primary': '#2f55e4',
  '--success': '#12784a',
  '--violet': '#6b4fd1',
  '--rail': '#eaeef7',
};
const expectedDark = {
  '--bg': '#0a0f1d',
  '--surface': '#151c30',
  '--border': '#253050',
  '--border-strong': '#33416a',
  '--text': '#e8ecf8',
  '--muted': '#a3adc6',
  '--primary': '#86a2ff',
  '--success': '#4fd196',
  '--violet': '#b9a3ff',
  '--rail': '#0f1628',
};

function luminance(hex) {
  const rgb = hex.slice(1).match(/.{2}/g).map((v) => parseInt(v, 16) / 255);
  const linear = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test('prototype C light and dark palette values stay pinned', () => {
  for (const [name, value] of Object.entries(expectedLight)) assert.equal(light[name], value, `light ${name}`);
  for (const [name, value] of Object.entries(expectedDark)) {
    assert.equal(darkSystem[name], value, `system dark ${name}`);
    assert.equal(darkExplicit[name], value, `explicit dark ${name}`);
  }
  assert.deepEqual(darkSystem, darkExplicit, 'system and explicit dark token blocks are identical');
  assert.match(shell, /\.sidebar\s*\{[^}]*background:\s*var\(--rail\)/, 'desktop sidebar uses the rail token');
});

test('prototype C palette pairs meet text and control contrast thresholds', () => {
  const themes = {
    light: { ...light, '--surface-2': light['--surface-2'] },
    dark: darkExplicit,
  };
  const pairs = [];
  for (const foreground of ['--text', '--muted', '--faint']) {
    for (const background of ['--bg', '--surface', '--surface-2', '--rail']) {
      pairs.push([foreground, background, 4.5]);
    }
  }
  pairs.push(
    ['--primary', '--surface', 4.5],
    ['--primary', '--bg', 4.5],
    ['--on-primary', '--primary', 4.5],
    ['--success', '--success-soft', 4.5],
    ['--warning', '--warning-soft', 4.5],
    ['--danger', '--danger-soft', 4.5],
    ['--violet', '--violet-soft', 4.5],
    ['--border-input', '--surface', 3],
  );

  for (const [themeName, palette] of Object.entries(themes)) {
    for (const [foreground, background, minimum] of pairs) {
      const ratio = contrast(palette[foreground], palette[background]);
      assert.ok(ratio >= minimum, `${themeName}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1; expected at least ${minimum}:1`);
    }
  }
});
