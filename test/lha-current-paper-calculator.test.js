'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PUBLIC, read } = require('./_helpers');

const METHODOLOGY_PATH = path.join(PUBLIC, 'tools/lha-calculator/methodology.html');
const RETIRED_INDEX_PATH = path.join(PUBLIC, 'tools/lha-calculator/index.html');
const RETIRED_SCRIPT_PATH = path.join(__dirname, '..', 'src/frontend/js/lha-calculator.js');

test('retired interactive calculator HTML and client script are removed while methodology note stays online', () => {
  assert.strictEqual(fs.existsSync(RETIRED_INDEX_PATH), false, 'retired calculator index.html must be removed');
  assert.strictEqual(fs.existsSync(RETIRED_SCRIPT_PATH), false, 'retired lha-calculator.js must be removed');
  assert.strictEqual(fs.existsSync(METHODOLOGY_PATH), true, 'methodology.html must remain online for case-study citations');
});

test('methodology note preserves exact October 2026 working-paper estimates and limits without linking to retired calculator', () => {
  const html = read(METHODOLOGY_PATH);
  for (const expected of [
    'Victoria Cholette',
    'October 2026 working paper',
    '57 California counties',
    '943 county-years',
    '2003 to 2019',
    '2.38',
    '0.86 to 3.90',
    '2.84',
    '1.15',
    '4.32',
    '.0052',
    '.0674',
    '2.47',
    '$102.75',
  ]) {
    assert.ok(html.includes(expected), 'methodology note missing ' + expected);
  }
  assert.ok(/<a\b[^>]*\bhref=["']\/case-studies\/reverse-causation-feedback["']/i.test(html),
    'methodology note must link to /case-studies/reverse-causation-feedback');
  assert.ok(/<a\b[^>]*\bhref=["']\/contact\?topic=methods["']/i.test(html),
    'methodology note must link to /contact?topic=methods');
  assert.doesNotMatch(html, /href=["']\/tools\/lha-calculator["']/i,
    'methodology note must not link back to retired /tools/lha-calculator');
  assert.doesNotMatch(html, /\bLewbel\b|\breturn[\s-]+on[\s-]+investment\b/i);
});

test('methodology note exposes mobile menu toggle with three bars, deferred main.js?v=13, and noindex,nofollow', () => {
  const html = read(METHODOLOGY_PATH);
  const toggle = [...html.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/gi)]
    .find(([, tag]) => /\bclass=["'][^"']*\bnav-mobile-toggle\b/.test(tag));
  assert.ok(toggle, 'missing mobile menu toggle');
  assert.strictEqual((toggle[2].match(/<span\b/gi) || []).length, 3);
  assert.match(toggle[1], /\baria-label=["']Toggle menu["']/i);
  const controlled = toggle[1].match(/\baria-controls=["']([^"']+)["']/)?.[1];
  const navLinks = (html.match(/<[\w-]+\b[^>]*\bclass=["'][^"']*\bnav-links\b[^"']*["'][^>]*>/gi) || [])[0];
  assert.ok(controlled && navLinks, 'missing aria-controls or nav links');
  assert.strictEqual(navLinks.match(/\bid=["']([^"']+)["']/)?.[1], controlled);
  assert.ok(/<script\b(?=[^>]*\bdefer\b)[^>]*\bsrc=["']\/src\/frontend\/js\/main\.js\?v=13["']/i.test(html),
    'missing deferred main.js?v=13');

  const robots = (html.match(/<meta\b[^>]*>/gi) || [])
    .find(tag => /\bname=["']robots["']/i.test(tag));
  assert.ok(robots, 'missing robots meta');
  const directives = robots.match(/\bcontent=["']([^"']+)["']/i)?.[1].split(/\s*,\s*/);
  assert.ok(directives?.includes('noindex') && directives.includes('nofollow'));
});
