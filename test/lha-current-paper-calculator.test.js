'use strict';

const test = require('node:test');
const assert = require('node:assert');
const calc = require('../src/frontend/js/lha-calculator.js');

const TOLERANCE = 1e-6;

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= TOLERANCE, `expected ${actual} to be close to ${expected}`);
}

test('study data are frozen and hold the expected values', () => {
  assert.ok(Object.isFrozen(calc.STUDY));
  assert.strictEqual(calc.STUDY.point, 2.38);
  assert.strictEqual(calc.STUDY.lower, 0.86);
  assert.strictEqual(calc.STUDY.upper, 3.90);
  assert.strictEqual(calc.STUDY.spendingUnit, 10);
  assert.strictEqual(calc.STUDY.perResidentUnit, 100000);
  assert.strictEqual(calc.STUDY.counties, 57);
  assert.strictEqual(calc.STUDY.countyYears, 943);
  assert.ok(Object.isFrozen(calc.CONTEXT));
  assert.ok(Object.isFrozen(calc.CONTEXT.crossCountyChange));
});

test('main model point and interval match the paper for a known case', () => {
  const population = 1000000;
  const spending = 10000000;
  const result = calc.computeAssociation(spending, population);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.population, population);
  assert.strictEqual(result.spending, spending);
  close(result.spendingPerResident, 10);
  close(result.perHundredThousand.point, 2.38);
  close(result.perHundredThousand.lower, 0.86);
  close(result.perHundredThousand.upper, 3.90);
});

test('main model interval is ordered with fewer deaths on the lower bound', () => {
  const result = calc.computeAssociation(5000000, 2500000);
  assert.strictEqual(result.ok, true);
  assert.ok(result.perHundredThousand.lower < result.perHundredThousand.point);
  assert.ok(result.perHundredThousand.point < result.perHundredThousand.upper);
  assert.ok(result.count.lower < result.count.point);
  assert.ok(result.count.point < result.count.upper);
});

test('scaling with population and spending follows the documented formula', () => {
  const population = 1596281;
  const spending = 25000000;
  const result = calc.computeAssociation(spending, population);
  assert.strictEqual(result.ok, true);
  const perResident = spending / population;
  close(result.spendingPerResident, perResident);
  close(result.perHundredThousand.point, (perResident / 10) * 2.38);
  close(result.perHundredThousand.lower, (perResident / 10) * 0.86);
  close(result.perHundredThousand.upper, (perResident / 10) * 3.90);
  close(result.count.point, ((perResident / 10) * 2.38 * population) / 100000);
  close(result.count.lower, ((perResident / 10) * 0.86 * population) / 100000);
  close(result.count.upper, ((perResident / 10) * 3.90 * population) / 100000);
});

test('doubling spending doubles the rate difference', () => {
  const population = 1200000;
  const single = calc.computeAssociation(4000000, population);
  const double = calc.computeAssociation(8000000, population);
  close(double.perHundredThousand.point, single.perHundredThousand.point * 2);
  close(double.count.point, single.count.point * 2);
});

test('rate difference helper matches the study formula', () => {
  const rate = calc.rateDifference(10000000, 1000000, 2.38);
  close(rate, 2.38);
});

test('valid spending accepts digits and well-formed commas', () => {
  assert.strictEqual(calc.validateSpending('10000000').valid, true);
  assert.strictEqual(calc.validateSpending('10000000').value, 10000000);
  assert.strictEqual(calc.validateSpending('10,000,000').valid, true);
  assert.strictEqual(calc.validateSpending('10,000,000').value, 10000000);
  assert.strictEqual(calc.validateSpending('1').valid, true);
});

test('invalid spending is rejected', () => {
  const invalid = ['', ' ', '0', '-5', '10.5', '1,00', '10,00,000', '1e6', 'abc', '10,000,000.00', '1,2345', '1000,000', '+100'];
  invalid.forEach((value) => {
    assert.strictEqual(calc.validateSpending(value).valid, false, `expected ${JSON.stringify(value)} to be invalid`);
  });
});

test('unsafe integers are rejected', () => {
  assert.strictEqual(calc.validateSpending('9007199254740992').valid, false);
  assert.strictEqual(calc.validateSpending('99999999999999999999').valid, false);
});

test('excluded county San Francisco is rejected', () => {
  assert.strictEqual(calc.validateCounty('San Francisco').valid, false);
  assert.strictEqual(calc.validateCounty('Sacramento').valid, true);
  assert.strictEqual(calc.validateCounty('').valid, false);
});

test('population validation rejects missing and unsafe populations', () => {
  assert.strictEqual(calc.validatePopulation(1596281).valid, true);
  assert.strictEqual(calc.validatePopulation(0).valid, false);
  assert.strictEqual(calc.validatePopulation(-1).valid, false);
  assert.strictEqual(calc.validatePopulation(1.5).valid, false);
  assert.strictEqual(calc.validatePopulation(undefined).valid, false);
});

test('computeAssociation refuses invalid spending and populations', () => {
  assert.strictEqual(calc.computeAssociation(0, 1000000).ok, false);
  assert.strictEqual(calc.computeAssociation(-5, 1000000).ok, false);
  assert.strictEqual(calc.computeAssociation(1000, 0).ok, false);
  assert.strictEqual(calc.computeAssociation(1000, undefined).ok, false);
});

test('normalizeCounties keeps valid shapes and drops the excluded county later', () => {
  const normalized = calc.normalizeCounties({
    Sacramento: { state: 'CA', population: 1596281 },
    'San Francisco': { state: 'CA', population: 873965 },
    Bad: { state: 'CA', population: 0 }
  });
  assert.ok(normalized);
  assert.strictEqual(normalized.Sacramento.population, 1596281);
  assert.strictEqual(normalized.Bad, undefined);
  assert.ok(Object.isFrozen(normalized));
});

test('spending cap rejects implausible extrapolation and accepts exactly $100 per resident', () => {
  const smallPopulation = 1200;
  const tenMillion = calc.computeAssociation(10000000, smallPopulation);
  assert.strictEqual(tenMillion.ok, false);
  assert.strictEqual(tenMillion.reason, 'spending-above-scenario-limit');
  assert.strictEqual(tenMillion.perHundredThousand, undefined);

  const scenario = calc.computeAssociation(10 * smallPopulation, smallPopulation);
  assert.strictEqual(scenario.ok, true);
  assert.strictEqual(scenario.spendingPerResident, 10);

  const atCap = calc.computeAssociation(100 * smallPopulation, smallPopulation);
  assert.strictEqual(atCap.ok, true);
  assert.strictEqual(atCap.spendingPerResident, 100);
  assert.ok(atCap.perHundredThousand);

  const aboveCap = calc.computeAssociation(100 * smallPopulation + 1, smallPopulation);
  assert.strictEqual(aboveCap.ok, false);
  assert.strictEqual(aboveCap.reason, 'spending-above-scenario-limit');
});

test('context findings are fixed and never used by the model', () => {
  const result = calc.computeAssociation(10000000, 1000000);
  assert.notStrictEqual(result.perHundredThousand.point, calc.CONTEXT.crossCountyChange.point);
  assert.notStrictEqual(result.perHundredThousand.point, calc.CONTEXT.emergencyPeriod.point);
  assert.notStrictEqual(result.perHundredThousand.point, calc.CONTEXT.preventableComposite.point);
});

test('methodology and calculator markup expose required ids and labels', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'tools', 'lha-calculator', 'index.html'), 'utf8');
  assert.ok(html.includes('id="lha-county"'));
  assert.ok(html.includes('id="lha-spending"'));
  assert.ok(html.includes('id="lha-result"'));
  assert.ok(html.includes('id="lha-message"'));
  assert.ok(html.includes('for="lha-county"'));
  assert.ok(html.includes('for="lha-spending"'));
  assert.ok(html.includes('aria-live'));
  for (const result of [calc.STUDY.point, calc.STUDY.lower, calc.STUDY.upper]) {
    assert.ok(html.includes(result.toFixed(2)));
  }
});

const { PUBLIC, read } = require('./_helpers');
const { join } = require('node:path');

for (const file of ['index.html', 'methodology.html']) {
  test('calculator ' + file + ' exposes a mobile menu with three bars and main.js', () => {
    const html = read(join(PUBLIC, 'tools/lha-calculator', file));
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
  });

  test('calculator ' + file + ' links to methods inquiries and stays an unindexed preview', () => {
    const html = read(join(PUBLIC, 'tools/lha-calculator', file));
    assert.ok(/<a\b[^>]*\bhref=["']\/contact\?topic=methods["']/i.test(html), 'missing methods contact link');
    const robots = (html.match(/<meta\b[^>]*>/gi) || [])
      .find(tag => /\bname=["']robots["']/i.test(tag));
    assert.ok(robots, 'missing robots meta');
    const directives = robots.match(/\bcontent=["']([^"']+)["']/i)?.[1].split(/\s*,\s*/);
    assert.ok(directives?.includes('noindex') && directives.includes('nofollow'));
    assert.doesNotMatch(html, /\bLewbel\b|\breturn[\s-]+on[\s-]+investment\b/i);
  });
}
