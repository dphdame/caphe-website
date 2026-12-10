'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const H = require('./_helpers');
const { computeFk } = require('../scripts/check_reading_level');

const STORY_PATH = path.join(H.PUBLIC, 'tools', 'chw-county-story', 'index.html');
const ACCESS_EXPLORER_PATH = path.join(H.PUBLIC, 'tools', 'access-explorer', 'index.html');
const STORY_SCRIPT_PATH = path.join(H.ROOT, 'scripts', 'build_chw_county_story.js');
const PACKAGE_PATH = path.join(H.ROOT, 'package.json');
const CHW_JSON_PATH = path.join(H.ROOT, 'data', 'chw_county_benchmarks_2024.json');
const POP_JSON_PATH = path.join(H.ROOT, 'data', 'california_counties.json');
const AUDIT_PATH = path.join(H.ROOT, 'scripts', 'audit_anti_cheat.js');

const chwData = JSON.parse(fs.readFileSync(CHW_JSON_PATH, 'utf8'));
const popData = JSON.parse(fs.readFileSync(POP_JSON_PATH, 'utf8'));
const storyHtml = () => fs.readFileSync(STORY_PATH, 'utf8');

// Independent from-raw-inputs county cost & offset oracle (never trusts precomputed chw_loaded_cost in JSON)
function independentCountyFromRawInputs(key, rawRow) {
  const stateWage = 1772;
  const statePqi92Rate = 715.3;
  const pv2Yr = (1 / 1.03) + (1 / Math.pow(1.03, 2));
  const twoYrQalyPerAdult = Number(((0.50 * 0.025 + 0.30 * 0.040 + 0.20 * 0.020) * pv2Yr).toFixed(4));
  const scen4Qalys = Number((150 * twoYrQalyPerAdult).toFixed(2));

  let base;
  if (key === 'San Francisco' || key === 'San Mateo') base = 64000;
  else if (key === 'Santa Clara') base = 59000;
  else base = Math.max(48000, Math.round((54000 * (0.65 + 0.35 * (rawRow.allind_weekly_wage_2024 / stateWage))) / 100) * 100);

  const benefits = Math.round(0.35 * base);
  const supervision = Math.round(19000 * (base / 59000));
  const directSubtotal = base + benefits + supervision + 4000;
  const loadedCost = Math.round(directSubtotal * 1.10);
  const ongoingCost = loadedCost - 2350;
  const promotoraCost = loadedCost - 5250;
  const visitHrs = Math.round(loadedCost / 53.32);
  const visitUnits = Math.round(loadedCost / 26.66);
  const scen1Net = 107006 - loadedCost;
  const scen4SocietalOffset = rawRow.pqi92_count === 0
    ? 0
    : Math.round((34900 * (rawRow.pqi92_rate / statePqi92Rate)) / 100) * 100;
  const scen4Net2Yr = Math.round(promotoraCost * pv2Yr) - Math.round(scen4SocietalOffset * pv2Yr);
  const scen4Icer = rawRow.pqi92_count === 0 ? null : Math.round(scen4Net2Yr / scen4Qalys);

  return {
    base,
    benefits,
    supervision,
    directSubtotal,
    loadedCost,
    ongoingCost,
    promotoraCost,
    visitHrs,
    visitUnits,
    scen1Net,
    scen4SocietalOffset,
    scen4Icer
  };
}

function stripTags(s) {
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function countHtmlWords(s) {
  return s
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, 'and')
    .replace(/&middot;/gi, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
}

function detailsDepthBefore(html, id) {
  const idx = html.indexOf(`id="${id}"`);
  assert.notStrictEqual(idx, -1, `missing element #${id}`);
  const before = html.slice(0, idx);
  const opens = (before.match(/<details\b/gi) || []).length;
  const closes = (before.match(/<\/details\b/gi) || []).length;
  return opens - closes;
}

test('Story-Map Diet generator is owned by scripts/build_chw_county_story.js and npm script', () => {
  assert.ok(fs.existsSync(STORY_SCRIPT_PATH), 'missing generator scripts/build_chw_county_story.js');
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_PATH, 'utf8'));
  assert.strictEqual(pkg.scripts['build:chw-story'], 'node scripts/build_chw_county_story.js');
});

test('Story-Map Diet enforces compact word budgets and a visible provenance key', () => {
  const html = storyHtml();
  const storybookSection = html.match(/<section[^>]*id="storybook-section"[\s\S]*?<\/section>/i)[0];
  const roleSection = html.match(/<section[^>]*id="role-infographic-section"[\s\S]*?<\/section>/i)[0];
  const storybookWords = countHtmlWords(storybookSection);
  const roleWords = countHtmlWords(roleSection);
  assert.ok(storybookWords <= 800, `#storybook-section has ${storybookWords} HTML words (max 800)`);
  assert.ok(roleWords <= 220, `#role-infographic-section has ${roleWords} HTML words (max 220)`);

  const provenance = storybookSection.match(/<div class="provenance-strip"[\s\S]*?<\/div>\s*(?:<!--[\s\S]*?-->\s*)*<div class="storybook-top-bar"/i);
  assert.ok(provenance, 'provenance strip must sit outside details immediately above .storybook-top-bar');
  assert.match(provenance[0], /Observed Data[\s\S]*Public records/);
  assert.match(provenance[0], /Assumed Input[\s\S]*Scenario settings/);
  assert.match(provenance[0], /Modeled Estimate[\s\S]*Simulated outputs/);
});

test('Story-Map Diet uses flat progressive disclosure with zero nested details', () => {
  const html = storyHtml();
  let depth = 0;
  let maxDepth = 0;
  for (const m of html.matchAll(/<\/?details\b[^>]*>/gi)) {
    if (/^<details\b/i.test(m[0])) depth += 1;
    else depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing </details>');
    maxDepth = Math.max(maxDepth, depth);
  }
  assert.strictEqual(depth, 0, 'unclosed <details> element');
  assert.ok(maxDepth <= 1, `nested <details> depth reached ${maxDepth}; max is 1`);

  assert.doesNotMatch(html, /id="county-studio-section"|id="countySelect"|id="scenarioDrawer"/, 'duplicate standalone County Lookup section must be omitted');
  assert.strictEqual(detailsDepthBefore(html, 'archetype-table-section'), 0, '#archetype-table-section outer section must not be wrapped in details');

  for (const id of ['archetype-table-section', 'reference-appendix', 'medi-cal-rules-section', 'faq', 'sources-endnotes']) {
    const section = html.match(new RegExp(`<section[^>]*id="${id}"[\\s\\S]*?<\\/section>`, 'i'))[0];
    const accordion = section.match(/<details class="section-accordion"[^>]*>/i);
    assert.ok(accordion, `#${id} must contain a .section-accordion`);
    assert.doesNotMatch(accordion[0], /\bopen\b/i, `#${id} accordion must be collapsed by default`);
  }
  const archSection = html.match(/<section[^>]*id="archetype-table-section"[\s\S]*?<\/section>/i)[0];
  assert.match(archSection, /Compare 8 Sample Counties Side by Side/);
  assert.ok(
    html.indexOf('id="archetype-table-section"') < html.indexOf('id="reference-appendix"'),
    '8-County Table accordion must appear ahead of Methods (#reference-appendix) below Storybook, matching footer link order'
  );
  assert.match(html, /<span class="answer-eyebrow">Key Takeaway<\/span>/, 'summary box above Storybook must display a Key Takeaway eyebrow');
  assert.doesNotMatch(html, /class="accordion-summary-pill"/, 'redundant count bubbles in accordion summaries must be absent');

  const rulesSection = html.match(/<section[^>]*id="medi-cal-rules-section"[\s\S]*?<\/section>/i)[0];
  assert.strictEqual((rulesSection.match(/<details\b/gi) || []).length, 2, '#medi-cal-rules-section must use two flat sibling details');
  assert.match(rulesSection, /<details class="section-accordion"[^>]*>[\s\S]*?id="medi-cal-rules-table"/i);
  assert.match(rulesSection, /<details class="tech-details"[^>]*>[\s\S]*?<ol class="policy-layers-list">/i);

  const faqSection = html.match(/<section[^>]*id="faq"[\s\S]*?<\/section>/i)[0];
  assert.match(faqSection, /<div class="section-accordion-body">[\s\S]*?<dl class="faq-dl">/i);

  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  const appScript = scripts.find(s => s.includes('STEP_CONFIGS'));
  assert.ok(appScript, 'missing inline storybook script');
  assert.match(appScript, /function openAncestorDetailsAndFocus\s*\(/);
});

test('chw-county-story exists outside /case-studies/* and preserves 23-URL tutorials sitemap', () => {
  assert.ok(fs.existsSync(STORY_PATH), 'missing public/tools/chw-county-story/index.html');
  const tutXml = fs.readFileSync(path.join(H.PUBLIC, 'sitemap-tutorials.xml'), 'utf8');
  const tutLocs = tutXml.match(/<loc>[^<]+<\/loc>/g) || [];
  assert.strictEqual(tutLocs.length, 23, `expected 23 tutorial locs, got ${tutLocs.length}`);

  const staticXml = fs.readFileSync(path.join(H.PUBLIC, 'sitemap-static.xml'), 'utf8');
  assert.match(staticXml, /<loc>https:\/\/www\.caphegroup\.org\/tools\/chw-county-story<\/loc>/);
});

test('all 58 county SVG paths match access-explorer geometry and chw_county_benchmarks_2024.json', () => {
  const html = storyHtml();
  const aeHtml = fs.readFileSync(ACCESS_EXPLORER_PATH, 'utf8');

  const aeMap = new Map();
  for (const m of aeHtml.matchAll(/<path\s+d="([^"]+)"\s+id="([^"]+)"\s+data-county="([^"]+)"\/>/g)) {
    aeMap.set(m[3], { d: m[1], id: m[2] });
  }
  assert.strictEqual(aeMap.size, 58, 'access-explorer should have 58 county paths');

  const storyPaths = [...html.matchAll(/<path\s+d="([^"]+)"\s+id="([^"]+)"\s+data-county="([^"]+)"[^>]*tabindex="0"\s+role="button"\s+aria-pressed="false"\s+aria-label="([^"]+)"\/>/g)];
  assert.strictEqual(storyPaths.length, 58, `expected 58 keyboard-focusable county paths, got ${storyPaths.length}`);

  for (const [, d, id, name, ariaLabel] of storyPaths) {
    assert.ok(aeMap.has(name), `unknown county path: ${name}`);
    assert.strictEqual(id, aeMap.get(name).id, `id mismatch for ${name}`);
    assert.strictEqual(d, aeMap.get(name).d, `SVG path geometry mismatch for ${name}`);

    const c = chwData.counties[name];
    assert.ok(c, `missing ${name} in chw_county_benchmarks_2024.json`);
    assert.ok(popData[name] && popData[name].population > 0, `missing ${name} in california_counties.json`);

    const ind = independentCountyFromRawInputs(name, c);
    const expectedAria = `${name} County: $${ind.loadedCost.toLocaleString('en-US')} modeled loaded worker cost (${ind.visitHrs.toLocaleString('en-US')} 1-on-1 visit hrs/yr at $26.66)`;
    assert.strictEqual(ariaLabel, expectedAria, `static aria-label mismatch for ${name}`);
  }
});

test('archetype comparison table reconciles 100% against independent calculations from raw inputs', () => {
  const html = storyHtml();
  const tbodyMatch = html.match(/<table class="ledger-table" id="archetype-ledger-table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
  assert.ok(tbodyMatch, 'missing #archetype-ledger-table tbody');

  const rows = [...tbodyMatch[1].matchAll(/<tr>([\s\S]*?)<\/tr>/gi)];
  assert.ok(rows.length >= 9, `expected >=9 archetype rows, got ${rows.length}`);

  for (const r of rows) {
    const thMatch = r[1].match(/<th[^>]*scope="row"[^>]*>([\s\S]*?)<\/th>/i);
    assert.ok(thMatch, 'every tbody row must start with <th scope="row">');
    const rowLabel = stripTags(thMatch[1]);
    const key = rowLabel === 'California Statewide' ? 'STATEWIDE' : rowLabel.replace(/\s+County$/, '');
    const c = chwData.counties[key];
    assert.ok(c, `table row "${rowLabel}" does not map to a county in JSON`);

    const tds = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => stripTags(m[1]));
    assert.strictEqual(tds.length, 6, `expected 6 data cells for ${key}`);

    const ind = independentCountyFromRawInputs(key, c);
    const expectedCost = `$${ind.loadedCost.toLocaleString('en-US')}`;
    const expectedVisitHrs = `${ind.visitHrs.toLocaleString('en-US')} hrs (${ind.visitUnits.toLocaleString('en-US')})`;
    const expectedMcalPct = ((c.medi_cal_adults_2026 / c.adult_pop_2024) * 100).toFixed(1);
    const expectedMcalCell = `${expectedMcalPct}% (${c.medi_cal_adults_2026.toLocaleString('en-US')})`;
    const pqiRateFmt = Number.isInteger(c.pqi90_rate)
      ? `${c.pqi90_rate.toLocaleString('en-US')}.0`
      : c.pqi90_rate.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const expectedPqiCell = `${pqiRateFmt} (${c.pqi90_count.toLocaleString('en-US')})`;
    const expectedNet1 = `${ind.scen1Net >= 0 ? '+$' : '-$'}${Math.abs(ind.scen1Net).toLocaleString('en-US')}`;
    const expectedIcer4 = `$${ind.scen4Icer.toLocaleString('en-US')} / QALY`;

    assert.strictEqual(tds[0], expectedCost, `${key} loaded cost cell mismatch`);
    assert.strictEqual(tds[1], expectedVisitHrs, `${key} 1-on-1 visit hours cell mismatch`);
    assert.strictEqual(tds[2], expectedMcalCell, `${key} adult Medi-Cal cell mismatch`);
    assert.strictEqual(tds[3], expectedPqiCell, `${key} PQI 90 cell mismatch`);
    assert.strictEqual(tds[4], expectedNet1, `${key} Scenario 1 net cash cell mismatch`);
    assert.strictEqual(tds[5], expectedIcer4, `${key} Scenario 4 $/QALY cell mismatch`);
  }
});

test('inline JS LAYER_META bin counts and 5-page Storybook STEP_CONFIGS trace to JSON sources', () => {
  const html = storyHtml();
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  const appScript = scripts.find(s => s.includes('LAYER_META') && s.includes('STEP_CONFIGS'));
  assert.ok(appScript, 'missing inline storybook script');

  const startIdx = appScript.indexOf('var MODEL_CONSTANTS =');
  const endIdx = appScript.indexOf('var chwBenchmarks = null;');
  assert.ok(startIdx > 0 && endIdx > startIdx, 'could not slice LAYER_META block');
  const slice = appScript.slice(startIdx, endIdx) + '\nfunction fmtInt(n){return Math.round(n).toLocaleString("en-US");}\nthis.OUT = { MODEL_CONSTANTS, STEP_CONFIGS, LAYER_META };';
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(slice, ctx);

  const { LAYER_META, STEP_CONFIGS } = ctx.OUT;
  assert.strictEqual(Object.keys(STEP_CONFIGS).length, 5, 'expected 5 cohesive Storybook pages');
  assert.strictEqual(STEP_CONFIGS[1].scene, 'gap');
  assert.strictEqual(STEP_CONFIGS[2].scene, 'rules');
  assert.strictEqual(STEP_CONFIGS[3].scene, 'map');
  assert.strictEqual(STEP_CONFIGS[4].scene, 'incidence');
  assert.strictEqual(STEP_CONFIGS[5].scene, 'horizons');

  const countyEntries = Object.entries(chwData.counties).filter(([k]) => k !== 'STATEWIDE').map(([k, raw]) => {
    const ind = independentCountyFromRawInputs(k, raw);
    return [k, {
      ...raw,
      chw_base_salary: ind.base,
      chw_loaded_cost: ind.loadedCost,
      chw_ongoing_cost: ind.ongoingCost,
      chw_promotora_cost: ind.promotoraCost,
      scen4_gross_societal_offset: ind.scen4SocietalOffset
    }];
  });
  for (const [layerName, meta] of Object.entries(LAYER_META)) {
    const colorCounts = new Map();
    for (const [, c] of countyEntries) {
      const col = meta.colorFor(c);
      colorCounts.set(col, (colorCounts.get(col) || 0) + 1);
    }
    let sum = 0;
    for (const bin of meta.bins) {
      const declared = parseInt(bin.count, 10);
      const actual = colorCounts.get(bin.color) || 0;
      assert.strictEqual(declared, actual, `LAYER_META.${layerName} bin "${bin.label}" (${bin.color}) declares ${declared} counties, actual is ${actual}`);
      sum += declared;
    }
    assert.strictEqual(sum, 58, `LAYER_META.${layerName} bin counts must sum to 58`);
  }

  const expectedTotalPop = Object.values(popData).reduce((s, x) => s + x.population, 0);
  assert.ok(appScript.includes(String(expectedTotalPop)), `expected Census sum ${expectedTotalPop} in script`);
});

test('enforces provenance labels, budget purity, zero stacked bars, zero em-dashes, zero metaphors, and resolving endnotes', () => {
  const html = storyHtml();
  const mainHtml = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)[1];
  const visibleNoDetails = mainHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<details[\s\S]*?<\/details>/gi, ' ');
  const visibleText = stripTags(visibleNoDetails);

  assert.match(visibleText, /Observed Data/, 'must explicitly label Observed Data');
  assert.match(visibleText, /Assumed Input/, 'must explicitly label Assumed Input');
  assert.match(visibleText, /Modeled Estimate/, 'must explicitly label Modeled Estimate');

  assert.doesNotMatch(html, /budget-bar-(?:seg|track)/i, 'stacked bar classes are forbidden');
  assert.doesNotMatch(html, /<iframe\b/i, 'third-party iframes are forbidden');
  const barYs = [...html.matchAll(/id="gapBar(?:Rural|Selected|High)"[^>]*\by="(\d+)"/g)].map(m => Number(m[1]));
  assert.strictEqual(barYs.length, 3, 'expected 3 horizontal comparison bars on Page 1');
  assert.strictEqual(new Set(barYs).size, 3, 'horizontal bars must sit on 3 distinct y rows');

  assert.doesNotMatch(visibleText, /\$407,006|\$853,220|\$591,171|Total Annual Value\*/i);
  assert.doesNotMatch(html, /\u2014|&mdash;/i, 'em-dashes are forbidden');
  assert.doesNotMatch(stripTags(mainHtml), /`/, 'raw markdown backticks must not appear in rendered HTML');
  assert.doesNotMatch(visibleText, /\b(?:TWFE|2SLS|Long-Diff|ICER|NMB)\b|ΔR²|ΔCost|ΔE/, 'unexpanded econometric shorthand forbidden outside <details>');

  // Enforce CAPHE's literal plain-English metaphor ban across head, visible copy, and <details>
  const auditSrc = fs.readFileSync(AUDIT_PATH, 'utf8');
  const metaphorRe = eval(auditSrc.match(/const METAPHOR_BAN_RE = (\/.*\/gi);/)[1]);
  const headMeta = stripTags((html.match(/<title>([\s\S]*?)<\/title>/i) || ['', ''])[1]) + ' ' +
    ((html.match(/<meta\s+name="description"\s+content="([^"]*)"/i) || ['', ''])[1]);
  const detailsText = [...mainHtml.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/gi)]
    .map(m => stripTags(m[1].replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' ')))
    .join(' ');
  for (const [surface, txt] of [['head', headMeta], ['visible', visibleText], ['details', detailsText]]) {
    const hits = [...txt.matchAll(metaphorRe)].map(m => m[0]);
    assert.strictEqual(hits.length, 0, `banned metaphors in ${surface}: ${hits.join(', ')}`);
  }

  const refs = [...mainHtml.matchAll(/href="#endnote-(\d+)"/gi)].map(m => m[1]);
  assert.ok(refs.length >= 8, 'expected >= 8 superscript endnote citations');
  for (const n of new Set(refs)) {
    assert.match(mainHtml, new RegExp(`id="endnote-${n}"`), `unresolved #endnote-${n}`);
    assert.match(mainHtml, new RegExp(`id="fnref-${n}"`), `missing back-reference target #fnref-${n}`);
  }
});

test('reconciles acute-care offset components, separates clinic vs. payer budgets, and verifies 0.0545 QALY derivation', () => {
  const html = storyHtml();

  const s1Ed = Math.round(55 * 2.23 * 0.22 * 600);
  const s1Ip = Math.round(55 * 0.70 * 0.30 * 7000);
  const s1Rem = 107006 - s1Ed - s1Ip;
  assert.strictEqual(s1Ed + s1Ip + s1Rem, 107006);
  assert.match(html, /\$16,190/);
  assert.match(html, /\$80,850/);
  assert.match(html, /\$9,966/);

  const s2Ed = Math.round(55 * 2.23 * 0.22 * 2100);
  const s2Ip = Math.round(55 * 0.70 * 0.30 * 18500);
  const s2Rem = 291171 - s2Ed - s2Ip;
  assert.strictEqual(s2Ed + s2Ip + s2Rem, 291171);
  assert.match(html, /\$56,664\.30/);
  assert.match(html, /\$213,675\.00/);
  assert.match(html, /\$20,831\.70/);

  const s3Ed = Math.round(75 * 1.40 * 0.22 * 2100);
  const s3Ip = Math.round(75 * 0.35 * 0.30 * 18500);
  const s3Adj = (s3Ed + s3Ip) - 182333;
  assert.strictEqual(s3Ed + s3Ip - s3Adj, 182333);
  assert.match(html, /\$48,510\.00/);
  assert.match(html, /\$145,687\.50/);
  assert.match(html, /\$11,864\.50/);

  assert.strictEqual(6.6 * 2100 + 1.10 * 18500 + 690, chwData.counties.STATEWIDE.scen4_gross_societal_offset);

  assert.doesNotMatch(html, /Year-1 Cash Balance\s*:/i);
  assert.doesNotMatch(html, /Bar 2 Minus Bar 1/, 'MAJOR-1: positive unfunded gap must be Bar 1 Minus Bar 2, never Bar 2 Minus Bar 1');
  assert.match(html, /Hiring Agency Fee-Only Gap \(Bar 1 Minus Bar 2\)/);
  assert.doesNotMatch(html, /System Hospital Offset Balance/, 'm1: replace leftover System Hospital Offset Balance label');
  assert.match(html, /Plan Claim Offset Balance \(Bar 3 Minus Bar 1; excludes Bar 2 fee transfers\)/);
  assert.match(html, /double-count payer outflows/i);

  const endnote4 = html.match(/<li id="endnote-4">([\s\S]*?)<\/li>/i)[1];
  const endnote7 = html.match(/<li id="endnote-7">([\s\S]*?)<\/li>/i)[1];
  assert.match(endnote4, /Neumann, Cohen &amp; Weinstein \(2014\)/);
  assert.doesNotMatch(endnote4, /0\.0545/, 'Endnote 4 (Neumann et al. 2014) must not claim 0.0545 QALYs');
  assert.match(endnote4, /illustrative planning scenarios rather than empirical threshold tests/i);
  assert.match(endnote7, /Sanders, Neumann, Basu et al\. \(2016\)/);
  assert.match(endnote7, /illustrative CAPHE planning assumptions rather than empirically estimated treatment effects/i);

  assert.doesNotMatch(html, /\$7,771|\$2,950|\$11,596|\$300,000|\$818,000/);

  const annualCompositeQaly = 0.50 * 0.025 + 0.30 * 0.040 + 0.20 * 0.020;
  const pvFactor2Yr3Pct = (1 / 1.03) + (1 / Math.pow(1.03, 2));
  const twoYrQalyPerAdult = Number((annualCompositeQaly * pvFactor2Yr3Pct).toFixed(4));
  assert.strictEqual(twoYrQalyPerAdult, 0.0545);
  assert.strictEqual((55 * twoYrQalyPerAdult).toFixed(2), '3.00');
  assert.strictEqual((75 * twoYrQalyPerAdult).toFixed(2), '4.09');
  assert.strictEqual((150 * twoYrQalyPerAdult).toFixed(2), '8.18');

  const stCost2Yr = Math.round(chwData.counties.STATEWIDE.chw_promotora_cost * pvFactor2Yr3Pct);
  const stOff2Yr = Math.round(chwData.counties.STATEWIDE.scen4_gross_societal_offset * pvFactor2Yr3Pct);
  assert.strictEqual(stCost2Yr, 188417);
  assert.strictEqual(stOff2Yr, 66780);
  assert.strictEqual(Math.round((stCost2Yr - stOff2Yr) / 8.18), 14870);
  assert.match(html, /\$188,417/);
  assert.match(html, /\$66,780/);
  assert.match(html, /\$14,870/);
});

test('meets WCAG 2.1 AA landmarks, WAI-ARIA Storybook tabs, ARIA live, reduced motion, and Article + FAQPage JSON-LD', () => {
  const html = storyHtml();
  assert.match(html, /<link\s+rel="icon"\s+type="image\/png"\s+href="\/assets\/images\/logo-icon\.png">/i);
  assert.match(html, /<a\s+href="#main-content"\s+class="skip-link">/i);
  assert.match(html, /<main\s+id="main-content"\s+tabindex="-1">/i);
  assert.match(html, /id="primary-nav-links"/i);
  assert.match(html, /aria-controls="primary-nav-links"/i);
  assert.match(html, /id="ca-map-svg"\s+focusable="false"\s+tabindex="-1"/i);
  assert.match(html, /<nav[^>]*aria-label="Breadcrumb"/i);
  assert.match(html, /id="sr-step-announcer"[^>]*aria-live="polite"/i);
  assert.match(html, /role="tablist"/);
  for (let i = 1; i <= 5; i++) {
    assert.match(html, new RegExp(`role="tab"[^>]*id="story-tab-${i}"[^>]*aria-controls="story-panel-${i}"`));
    assert.match(html, new RegExp(`role="tabpanel"[^>]*id="story-panel-${i}"[^>]*aria-labelledby="story-tab-${i}"`));
  }
  assert.match(html, /id="btnStoryPrev"/);
  assert.match(html, /id="btnStoryNext"/);
  assert.match(html, /e\.key === 'ArrowRight'/);
  assert.match(html, /e\.key === 'ArrowLeft'/);
  assert.match(html, /id="topCountySelect"/);
  assert.match(html, /function syncResponsiveScenePlacement\(\)/);
  assert.match(html, /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/i);
  assert.match(html, /focus-visible/i);
  assert.match(html, /id="mobile-gap-card"/);
  assert.match(html, /function applyBenchmarkFailureState\(\)/);
  assert.match(html, /california_counties\.json'\)\.then[\s\S]*?\.catch\(function\s*\(\)\s*\{\s*return null;\s*\}\)/);

  const strippedAriaHiddenGlyphs = html.replace(/<span aria-hidden="true">&#(?:9679|9670|9650);<\/span>/g, '');
  assert.doesNotMatch(strippedAriaHiddenGlyphs, /&#(?:9679|9670|9650);|\\u25CF|\\u25C6|\\u25B2/, 'bare geometric glyphs must be wrapped in aria-hidden="true"');

  const blocks = H.jsonLdBlocks(html);
  assert.ok(blocks.length >= 3, 'expected Article, FAQPage, and BreadcrumbList JSON-LD blocks');
  for (const b of blocks) {
    assert.ok(b.json !== null, 'invalid JSON-LD block');
  }
  const types = blocks.flatMap(b => H.typeList(b.json));
  assert.ok(types.includes('Article'), 'missing Article JSON-LD');
  assert.ok(types.includes('FAQPage'), 'missing FAQPage JSON-LD');
  assert.ok(types.includes('BreadcrumbList'), 'missing BreadcrumbList JSON-LD');

  const faqNode = blocks.map(b => b.json).find(j => H.typeList(j).includes('FAQPage'));
  assert.ok(Array.isArray(faqNode.mainEntity) && faqNode.mainEntity.length >= 5, 'expected >=5 FAQ questions');

  const visibleDds = [...html.match(/<dl class="faq-dl">[\s\S]*?<\/dl>/i)[0].matchAll(/<dd>([\s\S]*?)<\/dd>/gi)].map(m => stripTags(m[1]));
  assert.strictEqual(faqNode.mainEntity.length, visibleDds.length, 'FAQPage JSON-LD count must match visible <dd> count');
  faqNode.mainEntity.forEach((q, idx) => {
    assert.strictEqual(q.acceptedAnswer.text, visibleDds[idx], `FAQPage JSON-LD answer #${idx + 1} must match visible <dd>`);
  });
});

test('enforces approved title, 5-tab Storybook, modeled break-even visit-hour Page 1, denied-application rule, Calculator Option 1, <= 35 SVG words, and <= 6.5 FK spreads', () => {
  const html = storyHtml();

  // Exact user-approved H1 without leading scenario numbers or advocacy
  const cleanProse = s => s.replace(/<sup[\s\S]*?<\/sup>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const h1 = cleanProse(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)[1]);
  assert.strictEqual(h1, 'Medi-Cal Per-Visit Reimbursement Cannot Sustain Full-Time Community Health Worker Roles');

  // Zero duplicate nav bars, scatter plots, duplicate beat-vignette boxes, or unverified percentages on observed surfaces
  assert.doesNotMatch(html, /class="stage-scene-tabs"/, 'duplicate bottom scene switcher must be absent');
  assert.doesNotMatch(html, /class="beat-vignette"/, 'duplicate beat-vignette summary boxes must be absent');
  assert.doesNotMatch(html, /id="scene-scatter-svg"/, 'non-6th-grade 4-variable scatter plot must be absent');
  assert.doesNotMatch(html, /36 hrs unpaid travel|4%-33%|4% urban to 33% rural|Clinic \(0-travel\)|Hospital field|Unenrolled care/i);

  // Verify Opening Icon-First Role & Medi-Cal Billability Infographic (#role-continuum-svg + #mobile-role-card) has zero -30% badge
  const roleSvg = html.match(/<svg[^>]*id="role-continuum-svg"[\s\S]*?<\/svg>/i)[0];
  assert.doesNotMatch(roleSvg, /-30%/, 'opening role infographic must not display -30% scenario badge');
  assert.match(roleSvg, /CLINICAL CARE/);
  assert.match(roleSvg, /DAILY NEEDS/);
  assert.match(roleSvg, /Community Health Worker/);
  assert.match(roleSvg, /CPT 98960-62: &ge;16m member visit/);
  assert.match(roleSvg, /CPT 98960-62 \(\$0\): Outreach, travel/);
  assert.match(roleSvg, /CPT 98960-62 \(\$0\): &lt;16m calls, notes/);
  assert.match(html, /Community Health Representatives/);
  assert.match(html, /Promotores/);

  // Verify duplicate standalone County Lookup (#county-studio-section) is omitted while 58-county picker lives in Storybook stage header and links to full 4-model case study
  const storybookSection = html.match(/<section[^>]*id="storybook-section"[\s\S]*?<\/section>/i)[0];
  assert.doesNotMatch(html, /id="county-studio-section"|id="countySelect"|id="scenarioDrawer"|id="storyLedgerBarsSvg"/, 'standalone duplicate County Lookup section must be omitted');
  assert.match(storybookSection, /id="topCountySelect"/, '#topCountySelect must live inside #storybook-section');
  assert.match(storybookSection, /href="#archetype-table-section"/, 'Storybook footer must link directly to 8-County Table');
  assert.match(html, /href="\/case-studies\/chw-health-outcomes"/, 'must link to the full 4-model case study');
  assert.match(html, /\.sidecar-container,\s*\.prose-section \.container\s*\{\s*max-width:\s*1360px;/);

  // Verify Page 1 (#scene-gap-svg) uses 100% Observed Visit-Hour Math ($26.66 / 30m = $53.32/hr vs 2,080 paid hrs/yr) + 4 Non-Billable Cards
  const gapSvg = html.match(/<svg[^>]*id="scene-gap-svg"[\s\S]*?<\/svg>/i)[0];
  assert.doesNotMatch(gapSvg, /45\.9%|6\.5%-9\.8%|3\.4%-6\.4%|#FEE2E2/, 'Page 1 bar chart must not nest orange-on-red or show modeled caseload percentages');
  assert.match(gapSvg, /Visit Hours Needed \(\$26\.66\/30m\)/);
  assert.match(gapSvg, /2,080 paid hrs/);
  assert.match(gapSvg, /id="gapBreakevenLine"\s+x1="628"/);
  assert.match(gapSvg, /id="gapBarRural"[^>]*width="348"/);
  assert.match(gapSvg, /1,738 hrs \(\$92,684\)/);
  assert.match(gapSvg, /id="gapBarSelected"[^>]*width="389"/);
  assert.match(gapSvg, /1,945 hrs \(\$103,719\)/);
  assert.match(gapSvg, /id="gapBarHigh"[^>]*width="458"/);
  assert.match(gapSvg, /2,290 hrs \(\$122,111\)/);
  assert.match(gapSvg, /Visit Codes \(\$0\)/);
  assert.match(gapSvg, /Short calls\/texts/);
  assert.match(gapSvg, /Notes, no-shows/);
  assert.match(gapSvg, /Denied applications/);
  assert.match(gapSvg, /Home travel/);

  // Policy-Foil & Direct-Language Gate: ban inaccurate premises, false binary contract foils, employer-pay assumptions, and lazy metaphors across all surfaces
  assert.doesNotMatch(html, /first 60 minutes/i, 'must not misstate G0019 as first 60 minutes per month when DHCS Billing FAQ Q7 permits one 60-minute unit daily');
  assert.doesNotMatch(html, /Care calls:\s*\$0|pay[s]?\s+\$0\s+separately\s+for\s+phone\s+navigation/i, 'must not claim direct >=16-min phone navigation pays $0 under CPT 98960');
  assert.doesNotMatch(html, /fund the whole job|Covers worker pay|Monthly Plan Contract Covers Pay|cover what visit fees miss/i, 'must never claim plan or county contracts automatically cover worker pay or what visit fees exclude');
  assert.doesNotMatch(html, /what visit fees miss|skip county wage tiers|Trusted care bridge|Shines on One Appointment|Missing the Bridge/i, 'must use direct literal payment verbs instead of metaphors');
  assert.doesNotMatch(html, /Cover Under Half|\$18 to \$50\+/i, 'must not contradict rural clinic coverage or cite unverified national rate ranges');
  assert.doesNotMatch(html, /Who Pays vs\. Who Saves|Care teams owe full wages|Employer Living-Wage Cost|Shortfall:\s*-\$/i, 'Card 4 must never assume employers pay full wages when visits leave a gap');

  // Verify all 5 compact 1-line Storybook tab titles, stage-header County picker, 1-line footer, 36-county floor note, & Card 4 unfunded-gap labels
  const topBarHtml = html.match(/<div class="storybook-top-bar">[\s\S]*?<\/div>\s*<div class="storybook-card"/i)[0];
  assert.doesNotMatch(topBarHtml, /id="topCountySelect"/, '#topCountySelect must sit in .stage-chrome-top so all 5 tabs fit on 1 line');
  const stageChromeHtml = html.match(/<div class="stage-chrome-top">[\s\S]*?<div class="storybook-panel"/i)[0];
  assert.match(stageChromeHtml, /id="topCountySelect"/, '#topCountySelect must sit inside .stage-chrome-top');

  const tablistHtml = html.match(/<div class="storybook-tablist"[\s\S]*?<\/div>/i)[0];
  assert.doesNotMatch(tablistHtml, /Visit Math|Medi-Cal Rules|58-County Map|Split Budgets|2-Yr Health/i, 'must use plain-English main-point tab titles rather than widget or jargon labels');
  assert.match(tablistHtml, /1\. Visit Pay Gap/);
  assert.match(tablistHtml, /2\. Program Limits/);
  assert.match(tablistHtml, /3\. Need vs\. Cost/);
  assert.match(tablistHtml, /4\. Unshared Savings/);
  assert.match(tablistHtml, /5\. 2-Year Outreach/);

  assert.match(html, /\.storybook-footer\s*\{[^}]*flex-wrap:\s*nowrap;/, '.storybook-footer must stay on one line on desktop/tablet');
  assert.doesNotMatch(html, /\?\s*\('Next:\s*'[\s\S]*?:\s*'Page 5 of 5'/, 'disabled Next button on Page 5 must not duplicate "Page 5 of 5"');
  assert.match(html, /shared 36-county \$48K minimum/, 'County Lookup must explain when a county sits on the shared 36-county $48K living-wage minimum');
  const incSvg = html.match(/<svg[^>]*id="scene-incidence-svg"[\s\S]*?<\/svg>/i)[0];
  assert.match(incSvg, /1\. Full-Time Role Cost/);
  assert.match(incSvg, /Full-time role: \$103,719/);
  assert.match(incSvg, /Visit claims: \$8,531 max/);
  assert.match(incSvg, /Unfunded: \$95,188/);

  // Verify Page 2 Medi-Cal Rules Scoreboard, denied-application rule, & statutory comparison table (#medi-cal-rules-table)
  const rulesSvg = html.match(/<svg[^>]*id="scene-rules-svg"[\s\S]*?<\/svg>/i)[0];
  assert.match(rulesSvg, /Standalone CHW/);
  assert.match(rulesSvg, /Visit codes/);
  assert.match(rulesSvg, /G-codes only/);
  assert.match(rulesSvg, /No local/);
  assert.match(rulesSvg, /CalAIM ECM/);
  assert.match(rulesSvg, /High-need only/);
  assert.match(rulesSvg, /County CMAA\/TCM/);
  assert.match(rulesSvg, /Counties only/);
  assert.match(rulesSvg, /Clinic PPS\/Peers/);
  assert.match(rulesSvg, /Restricted/);
  assert.match(rulesSvg, /\$0 new/);
  assert.match(rulesSvg, />Outreach</);
  assert.match(rulesSvg, />Indirect</);
  assert.match(rulesSvg, />Local Pay</);

  const rulesSection = html.match(/<section[^>]*id="medi-cal-rules-section"[\s\S]*?<\/section>/i)[0];
  assert.match(rulesSection, /did not mandate specific codes or flat statewide pricing/);
  assert.match(rulesSection, /DHCS chose CPT 98960 to 98962/);
  assert.match(rulesSection, /up to one 60-minute unit daily per DHCS Billing FAQ Q7/);
  assert.match(rulesSection, /up to four 30-minute units, or two hours, monthly/);
  assert.match(rulesSection, /built into CMS's national HCPCS code definition and cannot be removed without CMS approval/);
  assert.match(rulesSection, /SPA 25-0016/);
  assert.match(rulesSection, /same-month.*G0022|G0022.*alongside G0019/i);
  assert.match(rulesSection, /Populations of Focus/);
  assert.match(rulesSection, /private clinics and independent CBOs cannot claim directly/);
  assert.match(rulesSection, /\$0 new PPS revenue/);
  assert.match(rulesSection, /explicitly excludes Peer Support Services/);

  // Verify CPT 98960 clinic capacity calculation (1,467 visits = 733.5 hrs/yr across 75 clinic patients -> $39,110 vs $101,369 ongoing cost)
  const ongoingClinicCost = chwData.counties.STATEWIDE.chw_ongoing_cost;
  assert.strictEqual(ongoingClinicCost, 101369);
  assert.strictEqual(Math.round(1467 * 26.66), 39110);

  const rulesTbody = html.match(/<table class="ledger-table" id="medi-cal-rules-table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
  assert.ok(rulesTbody, 'missing #medi-cal-rules-table tbody');
  const rulesRows = [...rulesTbody[1].matchAll(/<tr>([\s\S]*?)<\/tr>/gi)];
  assert.strictEqual(rulesRows.length, 4, `expected 4 Medi-Cal program rows in #medi-cal-rules-table, got ${rulesRows.length}`);
  assert.match(rulesTbody[1], /SPA 22-0001 &amp; SPA 25-0016/);
  assert.match(rulesTbody[1], /Provider Manual pp\. 4 to 5, 21/);
  assert.match(rulesTbody[1], /regardless of individual approval/);
  assert.match(rulesTbody[1], /16-min member sessions/);
  assert.match(rulesTbody[1], /CMS-defined initiating E\/M visit/);
  assert.match(rulesTbody[1], /G9008 and G9012/);
  assert.match(rulesTbody[1], /Certified Public Expenditure \(CPE\)/);
  assert.match(rulesTbody[1], /42 U\.S\.C\. Section 1396a\(bb\)/);
  const endnote8 = html.match(/<li id="endnote-8">([\s\S]*?)<\/li>/i)[1];
  assert.match(endnote8, /42 CFR Section 440\.130\(c\)/);
  assert.match(endnote8, /faqs-for-medi-cal-community-health-worker-services-billing/);
  assert.match(endnote8, /community-health-worker-faqs-for-hcpcs-codes-g0019-and-g0022/);
  assert.match(endnote8, /SPA-25-0016-Approval\.pdf/);
  assert.match(endnote8, /Provider Manual: Community Health Worker \(CHW\) Preventive Services \(pp\. 4 to 5 and 21\)/);
  const endnote9 = html.match(/<li id="endnote-9">([\s\S]*?)<\/li>/i)[1];
  assert.match(endnote9, /Haldar &amp; Hinton \(2023\)/);
  assert.match(endnote9, /29 of 48 responding state Medicaid programs/);
  assert.match(html, /body\.is-compact-rem table\.ledger-table tbody th\[scope="row"\]\s*\{\s*position:\s*static;/);
  assert.doesNotMatch(html, /id="selectedSpotlightTitle"|class="stage-county-pill"/, 'redundant yellow county pill under top dropdown must be absent');
  assert.doesNotMatch(html, /loaded cost \| /, 'county select options must use clean county names without inline stat clutter');
  assert.match(html, /\.role-context-grid\s*\{\s*display:\s*flex;\s*flex-direction:\s*column;/);
  assert.doesNotMatch(html, /<strong>What visits pay:<\/strong>/, 'opening role notes must not repeat visit-fee rules already shown in diagram and summary block');
  assert.doesNotMatch(html, /<ul class="appendix-summary-list"|class="appendix-summary-card"/, 'redundant 4-item benchmark recap inside #reference-appendix must be omitted');
  assert.match(rulesSection, /<details class="tech-details"[\s\S]*?<ol class="policy-layers-list">/);

  // Enforce Post-Period Enumerated Endnote Placement Standard everywhere
  assert.doesNotMatch(html, /<\/sup>\s*[.,;:]/i, 'enumerated endnotes must always follow closing punctuation, never precede [.,;:]');
  for (const supMatch of html.matchAll(/(.{1,3})<sup\b[^>]*>\s*<a\s+href="#endnote-/gi)) {
    assert.ok(supMatch[1].endsWith('.'), `enumerated endnote must follow a sentence-ending period, found: "${supMatch[1]}"`);
  }

  // Verify rem-based media queries & native rem-scaled HTML/CSS visual cards for WCAG 1.4.4 (200% text resize) and >= 12px 320px/375px legibility
  assert.match(html, /@media\s*\(\s*max-width:\s*67\.5rem\s*\)/);
  assert.match(html, /@media\s*\(\s*max-width:\s*48rem\s*\)/);
  assert.match(html, /window\.matchMedia\('\(max-width:\s*67\.5rem\)'\)/);
  for (const cardId of ['mobile-role-card', 'mobile-gap-card', 'mobile-rules-card', 'mobile-map-callouts', 'mobile-incidence-card', 'mobile-horizons-card']) {
    assert.match(html, new RegExp(`id="${cardId}"`), `missing rem-scaled responsive visual card #${cardId}`);
  }

  // Verify <= 35 words total and <= 6 words per <text> node across all desktop visual SVGs
  for (const svgId of ['role-continuum-svg', 'scene-gap-svg', 'scene-rules-svg', 'ca-map-svg', 'scene-incidence-svg', 'scene-horizons-svg']) {
    const svgMatch = html.match(new RegExp(`<svg[^>]*id="${svgId}"[\\s\\S]*?<\\/svg>`, 'i'));
    assert.ok(svgMatch, `missing visual SVG #${svgId}`);
    const textNodes = [...svgMatch[0].matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)].map(m => stripTags(m[1]));
    let totalWords = 0;
    for (const t of textNodes) {
      const wc = t.split(/\s+/).filter(Boolean).length;
      assert.ok(wc <= 6, `SVG #${svgId} <text> exceeds 6 words (${wc}): "${t}"`);
      totalWords += wc;
    }
    assert.ok(totalWords <= 35, `SVG #${svgId} exceeds 35 total words (${totalWords})`);
  }

  // Verify approved Option 3 analytical scope subtitle (16 words, zero dollar figures) and <= 6.5 FK on all 5 Storybook spreads
  const sub = cleanProse(html.match(/<p class="story-subtitle">([\s\S]*?)<\/p>/i)[1]);
  assert.strictEqual(sub, "Comparing local living-wage costs, unpaid daily care work, and preventable hospital stays across California's 58 counties.");
  assert.doesNotMatch(sub, /\$/, 'masthead subtitle must remain free of dollar figures');

  const beatH3s = [
    'Flat $26.66 visit rates leave few paid hours for unbilled work.',
    'Other Medi-Cal rules pay for outreach only in strict cases.',
    'Hospital stays peak inland, while role costs peak on the coast.',
    'Plans and risk hospitals keep stay savings, while visit fees leave a gap.',
    'Year 1 outreach cash stays separate from two-year health costs.'
  ];
  for (let s = 1; s <= 5; s++) {
    const stepBlock = html.match(new RegExp(`<article[^>]*id="step-${s}"[\\s\\S]*?<\\/article>`, 'i'))[0];
    const h3 = cleanProse(stepBlock.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)[1]);
    const causalP = cleanProse(stepBlock.match(/<p>([\s\S]*?)<\/p>/i)[1]);
    const cue = cleanProse(stepBlock.match(/<p class="visual-cue">([\s\S]*?)<\/p>/i)[1]);
    const fkH3 = computeFk(h3);
    const fkCausal = computeFk(causalP);
    const causalWords = causalP.split(/\s+/).filter(Boolean).length;
    const cueWords = cue.split(/\s+/).filter(Boolean).length;
    assert.strictEqual(h3, beatH3s[s - 1], `Page ${s} H3 must use the approved connected beat title`);
    assert.ok(fkH3.fk <= 6.5, `Page ${s} H3 FK ${fkH3.fk.toFixed(2)} exceeds 6.5`);
    assert.ok(fkCausal.fk <= 6.5, `Page ${s} prose FK ${fkCausal.fk.toFixed(2)} exceeds 6.5`);
    assert.ok(causalWords <= 42, `Page ${s} prose exceeds 42 whitespace words (${causalWords})`);
    assert.match(cue, /^On the (?:chart|map):/, `Page ${s} visual cue must start with "On the chart:" or "On the map:"`);
    assert.ok(cueWords <= 28, `Page ${s} visual cue exceeds 28 whitespace words (${cueWords})`);
  }
  assert.match(html, /\.visual-cue\s*\{[\s\S]*?margin:\s*0\.45rem 0 0\.55rem;[\s\S]*?padding:\s*0\.45rem 0\.7rem;[\s\S]*?background:\s*#EFF6FF;[\s\S]*?border-left:\s*3px solid var\(--story-teal\);[\s\S]*?font-size:\s*0\.9rem;/);
});

test('Schwabish data-viz gates enforce Start-with-Gray hierarchy, zero boxed bar troughs or 12-pill cages, >=3:1 pin contrast, single active title, and people-first labels', () => {
  const html = storyHtml();

  // SV01: #stageTitle is visually-hidden so sighted readers never face stacked passive + active double titles
  assert.match(html, /id="stageTitle"[^>]*class="[^"]*visually-hidden[^"]*"|class="[^"]*visually-hidden[^"]*"[^>]*id="stageTitle"/i);

  // SV02 & SV03 (F-01, F-02): Page 1 starts with slate gray (#475569) on baseline Rural bar, zero stroked #94A3B8 bar troughs, and +210 hrs overrun callout
  const gapSvg = html.match(/<svg[^>]*id="scene-gap-svg"[\s\S]*?<\/svg>/i)[0];
  assert.match(gapSvg, /id="gapBarRural"[^>]*fill="#475569"/);
  assert.doesNotMatch(gapSvg, /width="480"\s+height="34"[^>]*stroke="#94A3B8"/, 'Page 1 must not draw stroked empty bar trough cages');
  assert.match(gapSvg, /id="gapOverTxt"[^>]*>\+210 hrs<\/text>/);
  const step1Html = html.match(/<article[^>]*id="step-1"[\s\S]*?<\/article>/i)[0];
  assert.match(step1Html, /342 paid hours[\s\S]*Statewide leaves 135/);

  // SV04: Tab 2 (#scene-rules-svg) uses a clean Schwabish hairline matrix rather than 12 stroked pill boxes
  const rulesSvg = html.match(/<svg[^>]*id="scene-rules-svg"[\s\S]*?<\/svg>/i)[0];
  assert.doesNotMatch(rulesSvg, /width="120"\s+height="44"\s+rx="8"/, 'Tab 2 must not draw 12 stroked pill cages');

  // SV02, SV03 & DV03 (F-03, F-04): Page 5 replaces heavy #002255 rule banner with hairline divider, upgrades pin fill to #B45309 (>=5:1), and avoids /QALY clash on gauge strip
  const horSvg = html.match(/<svg[^>]*id="scene-horizons-svg"[\s\S]*?<\/svg>/i)[0];
  assert.doesNotMatch(horSvg, /Never Combine Separate Budgets/, 'heavy navy non-data rule banner must be replaced by subtle hairline divider');
  assert.match(horSvg, /Separate budget below/);
  assert.doesNotMatch(horSvg, /id="horGaugePin"[\s\S]*?fill="#F59E0B"/, 'low-contrast #F59E0B pin fill must be upgraded to #B45309');
  assert.match(horSvg, /id="horGaugePin"[\s\S]*?fill="#B45309"/);
  assert.match(horSvg, />Butte \$5,645<\/text>/);
  assert.match(horSvg, />San Mateo \$22,190<\/text>/);

  // SV07 (F-05, F-06): People-first phrasing on Beat 4 and explicit one-third role-cost ratio on Beat 5
  assert.doesNotMatch(html, /post-discharge patients/i, 'must use people-first phrasing instead of clinical shorthand');
  assert.match(html, /For 55 patients home from the hospital/);
  assert.match(html, /cover about a third of ongoing outreach role cost \(\$98,469\)/);

  // SV02 Cohesive CAPHE Institutional Palette: ban traffic-light red/yellow/mint-green bubbles and rainbow icon circles
  assert.doesNotMatch(
    html,
    /#FEE2E2|#FFF1F2|#DC2626|#FCA5A5|#991B1B|#7F1D1D|#ECFDF5|#6EE7B7|#A7F3D0|#065F46/i,
    'must not mix crimson/pink red or mint/forest green stoplight fills with the CAPHE navy/blue/slate/teal palette'
  );
  assert.match(html, /\.prov-assumed\s*\{[\s\S]*?background:\s*#F0FDFA;[\s\S]*?color:\s*#115E59;/i, '.prov-assumed must use CAPHE teal tint rather than yellow bubble');
  assert.match(html, /\.mrule-warn\s*\{[\s\S]*?background:\s*#F1F5F9;[\s\S]*?color:\s*#334155;/i, '.mrule-warn must use calm slate rather than yellow stoplight bubble');
  const roleSvg = html.match(/<svg[^>]*id="role-continuum-svg"[\s\S]*?<\/svg>/i)[0];
  assert.doesNotMatch(roleSvg, /fill="#F59E0B"/i, 'opening role continuum billable pill must use CAPHE blue/navy rather than bright orange bubble');
  const unbilledCircles = [...gapSvg.matchAll(/<circle cx="82" cy="40" r="20" fill="([^"]+)" stroke="([^"]+)"/g)];
  assert.strictEqual(unbilledCircles.length, 4, 'expected 4 Not Billable ($0) icon circles on Page 1');
  for (const [, cFill, cStroke] of unbilledCircles) {
    assert.strictEqual(cFill, '#F1F5F9', 'all 4 Not Billable ($0) icon circles must share unified #F1F5F9 slate fill');
    assert.strictEqual(cStroke, '#475569', 'all 4 Not Billable ($0) icon circles must share unified #475569 slate stroke');
  }

  // Schwabish Pass 2 (F-01 to F-08): mobile unstroked tracks + 2,080h tick, mobile Row 4 $0 parity & hairline rows, people-first labels, thead units, Tulare mcal callout, scoped benchmark shading, and derived QALY constants
  assert.doesNotMatch(html, /\.mgap-solid-track\s*\{[^}]*border:\s*1px/i, 'F-01: mobile gap bar tracks must not draw stroked empty trough cages');
  assert.match(html, /\.mgap-solid-track::after[\s\S]*?left:\s*86\.67%/i, 'F-01: mobile gap tracks must draw the 2,080h (86.67%) full-time reference line');
  assert.match(html, /\+210h over 2,080h/, 'F-01: mobile SF & San Mateo bar label must show +210h overrun');
  const mobRulesCard = html.match(/<div id="mobile-rules-card"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<\/div>/i)[0];
  assert.match(mobRulesCard, /mrule-no[\s\S]*?&#10005;[\s\S]*?FQHC PPS:\s*\$0 new CHW visit/, 'F-02: mobile Row 4 FQHC $0 item must use mrule-no and X mark to match desktop');
  assert.match(html, /#mobile-rules-card\s+\.mrule-pill[\s\S]*?border:\s*0;[\s\S]*?border-bottom:\s*1px solid #E2E8F0/i, 'F-02: mobile rule cards must use clean hairlines instead of 12 stroked pill boxes');
  const archThead = html.match(/<table class="ledger-table" id="archetype-ledger-table">[\s\S]*?<thead>([\s\S]*?)<\/thead>/i)[1];
  assert.match(archThead, /1-on-1 Visit Hrs \(30m Visits\)[\s\S]*?Modeled Cost \/ \$53\.32 hr; \$26\.66 per 30m/, 'F-03/N4: archetype Col 3 header must match both hours (/ $53.32 hr) and 30m visits ($26.66 per 30m)');
  assert.match(archThead, /Adult Medi-Cal % \(Adults\)[\s\S]*?2026 DHCS \/ 2024 18\+ Pop/, 'F-03/M2: archetype Col 4 header must disclose 2026 DHCS over 2024 18+ pop');
  assert.match(archThead, /PQI 90 Stays \/ 100K \(Stays\)/, 'F-03: archetype Col 5 header must label parenthetical stay count');
  assert.match(archThead, /\$107,006 IMPaCT-informed modeled plan savings minus cost; wage-driven, excl\. fees/, 'M5/MAJOR-A: archetype Col 6 header must clarify savings are IMPaCT-informed modeled plan savings');
  assert.doesNotMatch(html, /High-need enrollees only|75 chronic-care patients/i, 'F-04: replace residual condition-first labels with people-first phrasing');
  assert.match(html, /Members with complex needs only/);
  assert.match(html, /75 patients with chronic conditions/);
  assert.doesNotMatch(horSvg, /fill="#0D9488"/i, 'F-05: upgrade #0D9488 bar/gauge fills on #E2E8F0 to #0F766E (4.14:1)');
  assert.match(html, /Tulare:\s*48\.2% adults/, 'F-06: Adult Medi-Cal % map callout must spotlight Tulare (48.2%, #1 in CA)');
  assert.doesNotMatch(html, /table\.ledger-table tbody tr:first-child/, 'F-07: first-row benchmark shading must be scoped to #archetype-ledger-table only');
  assert.match(html, /#archetype-ledger-table tbody tr:first-child/);
  assert.match(html, /<td class="num num-neg">-\$15,105<\/td>/, 'F-07: negative Plan Offset Balances must carry .num-neg outlier styling');
  const endnote7Text = stripTags(html.match(/<li id="endnote-7">([\s\S]*?)<\/li>/i)[1]);
  assert.match(endnote7Text, /0\.054534[\s\S]*55, 75, and 150 adults/i, 'F-08: Endnote 7 must state unrounded 0.054534 -> 0.0545 and cohort sizes 55, 75, and 150 adults');
  assert.match(html, /TWO_YR_QALY_PER_ADULT/, 'F-08: MODEL_CONSTANTS must derive cohort QALY totals from shared TWO_YR_QALY_PER_ADULT');
});

test('separates observed 2024 BLS weekly wages from modeled CHW base salaries and verifies the exact line-item cost bridge across all 58 counties', () => {
  const html = storyHtml();

  // 1. Independent line-item cost bridge from stated assumptions (NOT regression-fitted 1.83912 + 4406.2):
  //    Direct subtotal = base_salary + round(35% * base_salary) + round($19,000 * (base_salary / $59,000)) + $4,000 training/equipment
  //    10% shared overhead applies to the full direct subtotal: loaded_cost = round(direct_subtotal * 1.10)
  //    Verify exact $0 agreement for all 57 entries ($48,000-$59,000) and the documented -$9 tabulated residual at $64,000,
  //    plus dependent break-even visit hours and county comparisons.
  const stateWage = chwData.counties.STATEWIDE.allind_weekly_wage_2024;
  assert.strictEqual(stateWage, 1772);

  // Explicit statewide ($54,000), 36-county min ($48,000), Santa Clara ($59,000), and SF/San Mateo ($64,000) pocket-calculator checks ($0 residual everywhere):
  assert.strictEqual(54000 + 18900 + 17390 + 4000, 94290, 'Statewide direct subtotal must equal $94,290');
  assert.strictEqual(94290 + 9429, 103719, 'Statewide $94,290 + $9,429 (10% overhead) must equal $103,719');
  assert.strictEqual(Math.round((48000 + 16800 + 15458 + 4000) * 1.10), 92684, '36-county min $84,258 * 1.10 must equal $92,684');
  assert.strictEqual(Math.round((59000 + 20650 + 19000 + 4000) * 1.10), 112915, 'Santa Clara $102,650 * 1.10 must equal $112,915');
  assert.strictEqual(Math.round((64000 + 22400 + 20610 + 4000) * 1.10), 122111, 'SF/San Mateo $111,010 * 1.10 must equal $122,111');
  assert.doesNotMatch(html, /\$122,102|-\$15,096|\$22,188/, 'unreconciled $122,102 / -$15,096 / $22,188 values must be completely absent');

  let minTierCount = 0;
  for (const [key, c] of Object.entries(chwData.counties)) {
    const expectedIdx = Number(((100 * c.allind_weekly_wage_2024) / stateWage).toFixed(1));
    assert.ok(Math.abs(c.wage_index_state100 - expectedIdx) <= 0.1, `${key} wage_index_state100 mismatch`);
    const ind = independentCountyFromRawInputs(key, c);
    if (key !== 'STATEWIDE' && ind.base === 48000) minTierCount += 1;
    assert.strictEqual(ind.loadedCost - ind.ongoingCost, 2350, `${key} ongoing clinic deduction`);
    assert.strictEqual(ind.ongoingCost - ind.promotoraCost, 2900, `${key} Promotora outreach deduction`);
  }
  assert.strictEqual(minTierCount, 36, 'expected 36 counties at the $48,000 minimum base salary');
  assert.strictEqual(independentCountyFromRawInputs('Butte', chwData.counties.Butte).visitHrs, 1738);
  assert.strictEqual(independentCountyFromRawInputs('STATEWIDE', chwData.counties.STATEWIDE).visitHrs, 1945);
  assert.strictEqual(independentCountyFromRawInputs('San Francisco', chwData.counties['San Francisco']).visitHrs, 2290);

  // 2. Zero misclassified "Observed" claims AND zero inconsistent component numbers ($4,406 or "$19,000 statewide" or 1.83912)
  assert.doesNotMatch(
    html,
    /Observed full-time|\(Observed BLS\)|Annual Loaded CHW Cost \(2024 BLS\)|observed full-time living-wage|Observed 1-on-1 Medi-Cal visit hours needed/i,
    'loaded role costs and break-even visit hours must never be labeled Observed'
  );
  assert.doesNotMatch(
    html,
    /\$4,406|1\.83912|\$19,000\s+(?:at\s+the\s+)?statewide/i,
    'must not state $4,406 post-overhead intercept or $19,000 as statewide supervision (which yields $105,937 instead of $103,719)'
  );

  // 3. Reference Appendix provenance legend ("Observed Data" vs "Assumed Input" vs "Modeled Estimate") + exact cost bridge
  const appendix = html.match(/<section[^>]*id="reference-appendix"[\s\S]*?<\/section>/i)[0];
  const provItems = [...appendix.matchAll(/<div class="provenance-item">([\s\S]*?)<\/div>/gi)].map(m => stripTags(m[1]));
  assert.strictEqual(provItems.length, 3, 'expected 3 provenance-legend items');
  const [obsKey, assumedKey, modeledKey] = provItems;

  assert.match(obsKey, /Observed Data/);
  assert.match(obsKey, /\$932 to \$3,789|weekly wages/i, 'Observed Data key must cite observed BLS weekly wages');
  assert.doesNotMatch(obsKey, /\$92,684|\$122,111|\$103,719|role cost/i, 'Observed Data key must NOT include modeled loaded role costs');

  assert.match(assumedKey, /Assumed Input/);
  assert.match(assumedKey, /\$54,000/, 'Assumed Input key must state the $54,000 statewide base salary assumption');
  assert.match(assumedKey, /\$48,000/, 'Assumed Input key must state the $48,000 minimum salary assumption');
  assert.match(assumedKey, /0\.65\s*\+\s*0\.35/, 'Assumed Input key must state how BLS weekly wages adjust base salary');
  assert.match(assumedKey, /35%[\s\S]*\$17,390[\s\S]*\$4,000[\s\S]*10% shared overhead on the direct subtotal/i, 'Assumed Input key must state exact statewide supervision ($17,390), $4,000 training, and 10% overhead on direct subtotal');

  assert.match(modeledKey, /Modeled Estimate/);
  assert.match(modeledKey, /\$92,684 to \$122,111/, 'Modeled Estimate key must classify $92,684-$122,111 role costs as modeled');
  assert.match(modeledKey, /1,738 to 2,290/, 'Modeled Estimate key must classify break-even visit hours as modeled');
  assert.match(appendix, /\$94,290[\s\S]*\$9,429[\s\S]*\$103,719/, 'Reference appendix must show the exact $94,290 + $9,429 = $103,719 statewide bridge');
  assert.match(appendix, /\$111,010[\s\S]*\$122,111/, 'Reference appendix must show the exact $111,010 -> $122,111 bridge at the $64,000 cap');

  const appendixLeadGroup = appendix.match(/<div class="appendix-lead-group">([\s\S]*?)<\/div>/i)[1];
  const appendixLeadParas = [...appendixLeadGroup.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(m => stripTags(m[1].replace(/<sup[\s\S]*?<\/sup>/gi, ' ')))
    .filter(t => !/^Read the full 4-model case study/i.test(t));
  assert.ok(appendixLeadParas.length >= 4, `expected >= 4 focused lead paragraphs in #reference-appendix, found ${appendixLeadParas.length}`);
  for (const [pIdx, pTxt] of appendixLeadParas.entries()) {
    const sentences = pTxt.replace(/U\.S\./g, 'US').split(/(?<=[.!?])\s+/).filter(Boolean);
    assert.ok(sentences.length >= 2, `appendix lead paragraph #${pIdx + 1} must be broken into >= 2 short sentences`);
    for (const sent of sentences) {
      const wCount = sent.split(/\s+/).filter(Boolean).length;
      assert.ok(wCount <= 42, `appendix lead paragraph #${pIdx + 1} has a ${wCount}-word sentence (max 42): "${sent}"`);
    }
  }

  // 4. Storybook Beats 1 & 3, single stage-header provenance badge, Map Toolbar, LAYER_META.cost, and syncMapStageBadge
  const step1 = html.match(/<article[^>]*id="step-1"[\s\S]*?<\/article>/i)[0];
  const step3 = html.match(/<article[^>]*id="step-3"[\s\S]*?<\/article>/i)[0];
  assert.doesNotMatch(html, /<div class="step-meta-row">/, 'duplicate per-column .step-meta-row badges must be omitted because #stageProvBadge carries tab provenance');
  assert.doesNotMatch(step1, /<details\b/i, 'duplicate mini cost-math drawer on Beat 1 must be omitted');
  assert.match(html, /id="stageProvBadge"[\s\S]*?Observed[\s\S]*?Modeled/, 'stage header must display the single dynamic provenance badge');
  assert.match(step1, /Modeled role cost/i, 'Beat 1 prose must call role cost modeled');
  assert.match(step3, /modeled role cost/i, 'Beat 3 prose must call role cost modeled');

  const mapToolbar = html.match(/<div class="map-scene-toolbar"[\s\S]*?<\/div>/i)[0];
  const modeledLabelIdx = mapToolbar.indexOf('Modeled:');
  const costBtnIdx = mapToolbar.indexOf('data-layer="cost"');
  assert.ok(modeledLabelIdx > 0 && costBtnIdx > modeledLabelIdx, 'map toolbar must group data-layer="cost" under Modeled:, not Observed:');
  assert.match(html, /heading:\s*'Modeled Loaded CHW Cost \(BLS-Scaled\)'/);
  assert.match(html, /activeLayer === 'cost'\s*\|\|\s*activeLayer === 'netcash'\s*\|\|\s*activeLayer === 'icer'/);

  // 5. Archetype Table thead, FAQs (DOM + JSON-LD), and Endnote 2
  assert.doesNotMatch(html, /id="county-studio-section"/, 'duplicate County Lookup section must remain omitted');

  const archThead = html.match(/<table class="ledger-table" id="archetype-ledger-table">[\s\S]*?<thead>([\s\S]*?)<\/thead>/i)[1];
  assert.match(archThead, /Modeled; BLS-Scaled/);
  assert.match(archThead, /Modeled Cost \/ \$53\.32 hr; \$26\.66 per 30m/);

  const faqSection = stripTags(html.match(/<section[^>]*id="faq"[\s\S]*?<\/section>/i)[0]);
  assert.match(faqSection, /0\.65 \+ 0\.35/, 'FAQ must explain how 2024 BLS weekly wages scale base salary');
  assert.match(faqSection, /\$18,900[\s\S]*\$17,390[\s\S]*\$4,000[\s\S]*\$94,290[\s\S]*\$9,429[\s\S]*\$103,719/, 'FAQ 1 must state the exact arithmetic bridge to $103,719');
  assert.match(faqSection, /\$111,010[\s\S]*\$122,111/, 'FAQ 1 must state the exact $111,010 + $11,101 = $122,111 cap arithmetic');
  assert.match(faqSection, /modeled \$92,684 to \$122,111 loaded CHW role costs/i, 'FAQ 5 must label $92,684-$122,111 as modeled');

  const faqJson = H.jsonLdBlocks(html).map(b => b.json).find(j => H.typeList(j).includes('FAQPage'));
  assert.match(faqJson.mainEntity[0].acceptedAnswer.text, /\$94,290[\s\S]*\$9,429[\s\S]*\$103,719/);
  assert.match(faqJson.mainEntity[4].acceptedAnswer.text, /modeled \$92,684 to \$122,111 loaded CHW role costs/i);

  const endnote2 = stripTags(html.match(/<li id="endnote-2">([\s\S]*?)<\/li>/i)[1]);
  assert.match(endnote2, /observed 58-county weekly wages/i);
  assert.match(endnote2, /\$17,390[\s\S]*\$4,000[\s\S]*10% shared overhead on the direct subtotal/i);
});

test('FAQ answers follow 7th-grade clear-connected-writing: multi-paragraph <dd><p> structure, direct point-first openings, 14-22 ASL, <= 7.9 FK on every Q&A, and zero code-like round() calls', () => {
  const html = storyHtml();
  const faqSectionHtml = html.match(/<section[^>]*id="faq"[\s\S]*?<\/section>/i)[0];
  const dts = [...faqSectionHtml.matchAll(/<dt>([\s\S]*?)<\/dt>/gi)].map(m => stripTags(m[1]));
  const dds = [...faqSectionHtml.matchAll(/<dd>([\s\S]*?)<\/dd>/gi)].map(m => m[1]);
  assert.strictEqual(dts.length, 5, 'expected 5 FAQ <dt> questions');
  assert.strictEqual(dds.length, 5, 'expected 5 FAQ <dd> answers');

  assert.doesNotMatch(stripTags(faqSectionHtml), /\bround\s*\(/i, 'FAQ prose must use natural English rather than code-style round() syntax');

  const expectedOpenings = [
    /^Medi-Cal pays one flat fee per 30-minute visit/,
    /^They stay separate because Year-1 care bills/,
    /^Northern rural and Central Valley counties have/,
    /^Each Medi-Cal program limits who qualifies/,
    /^California joined most reporting states/
  ];

  dts.forEach((dtText, idx) => {
    const dtFk = computeFk(dtText);
    assert.ok(dtFk.fk <= 7.9, `FAQ #${idx + 1} question FK grade ${dtFk.fk.toFixed(2)} exceeds 7.9: "${dtText}"`);
  });

  dds.forEach((ddHtml, idx) => {
    const paragraphs = [...ddHtml.matchAll(/<p>([\s\S]*?)<\/p>/gi)].map(m => stripTags(m[1]));
    assert.ok(paragraphs.length >= 2, `FAQ #${idx + 1} must organize distinct explanatory jobs into >= 2 <p> paragraphs (found ${paragraphs.length})`);
    assert.match(paragraphs[0], expectedOpenings[idx], `FAQ #${idx + 1} must state the main answer in its opening sentence`);

    const fullText = stripTags(ddHtml);
    const fk = computeFk(fullText);
    assert.ok(fk.asl >= 14 && fk.asl <= 22, `FAQ #${idx + 1} average sentence length ${fk.asl.toFixed(1)} must stay between 14 and 22 words`);
    assert.ok(fk.fk <= 7.9, `FAQ #${idx + 1} Flesch-Kincaid grade ${fk.fk.toFixed(2)} exceeds 7th-grade ceiling (7.9)`);
  });

  const overallFaqFk = computeFk(stripTags(faqSectionHtml));
  assert.ok(overallFaqFk.fk <= 7.9, `Overall #faq section FK grade ${overallFaqFk.fk.toFixed(2)} exceeds 7.9`);
});

test('Adversarial review gates enforce official DHCS group rates ($12.66/$9.46), exact $26.66 unit math, HCAI suppression handling, accurate savings perspectives, 36 lower-wage county labels, and visible acronym expansion', () => {
  const html = storyHtml();

  // B1 & B2: Zero $31.74 group rate misstatements; exact $12.66 (98961) / $9.46 (98962) group rates and exact CPT 98960 ($26.66) unit math across EVERY public HTML/txt/xml file (including /case-studies/*)
  assert.doesNotMatch(html, /\$31\.74|\$6,775|\$10,162|\$46,561|\$3,388|\$6,348|\$93,557/, 'B1/B2: erroneous $31.74 group rate and derived caseload totals must be completely removed');
  function walkAllPublicTextFiles(dir, out = []) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      const rel = path.relative(H.PUBLIC, full).replace(/\\/g, '/');
      if (ent.isDirectory()) walkAllPublicTextFiles(full, out);
      else if (/\.(?:html|txt|xml)$/i.test(ent.name)) out.push({ rel: `public/${rel}`, full });
    }
    return out;
  }
  const allPublicFiles = walkAllPublicTextFiles(H.PUBLIC);
  assert.ok(allPublicFiles.length >= 55, `expected >= 55 public text files, found ${allPublicFiles.length}`);
  for (const f of allPublicFiles) {
    const src = fs.readFileSync(f.full, 'utf8');
    assert.doesNotMatch(src, /\$31\.74|\$122,102/, `${f.rel} must not publish superseded $31.74 rate or $122,102 cap cost`);
  }
  for (const inboundRel of ['public/resources.html', 'public/llms.txt', 'public/tools/access-explorer/index.html', 'public/case-studies/chw-health-outcomes/index.html']) {
    const inboundSrc = fs.readFileSync(path.join(H.ROOT, inboundRel), 'utf8');
    assert.match(inboundSrc, /\$26\.66/, `${inboundRel} must cite the $26.66 1-on-1 rate`);
    assert.match(inboundSrc, /\/tools\/chw-county-story/, `${inboundRel} must cross-link /tools/chw-county-story`);
  }
  assert.match(html, /\$12\.66/);
  assert.match(html, /\$9\.46/);
  assert.strictEqual(Math.round(213 * 26.66), 5679);
  assert.strictEqual(Math.round(320 * 26.66), 8531);
  assert.strictEqual(Math.round(1467 * 26.66), 39110);
  assert.strictEqual(Math.round(107 * 26.66), 2853);
  assert.strictEqual(Math.round(200 * 26.66), 5332);
  assert.match(html, /\$5,679 to \$8,531/);
  assert.match(html, /\$39,110/);
  assert.match(html, /\$2,853 to \$5,332/);

  // B3 & B4: Suppressed HCAI small-cell counts (<11) in Alpine & Sierra explicitly labeled and withheld from 2-Yr Health outreach modeling
  assert.doesNotMatch(html, /0 stays \(pop < 3K\)|0 stays recorded|logged 0 stays in 2024/i, 'B3: suppressed HCAI small-cell counts must never be called 0 stays or pop < 3K');
  assert.match(html, /Suppressed \(<11 stays\)/);
  assert.match(html, /Suppressed \(not modeled\)/);
  assert.match(html, /279,899/);

  // B5 & B6: Accurate savings perspectives (Health Plan Claim Savings for Scenario 1; Bed & societal offset + $10,600 / $20,554 medical-offset disclosure for Scenario 4)
  assert.doesNotMatch(html, /3\. System Hospital Offset\*/, 'B5: Scenario 1 Bar 3 must be labeled Health Plan Claim Savings*, not System Hospital Offset*');
  assert.match(html, /3\. Health Plan Claim Savings\*/);
  assert.match(html, /Bed &amp; societal offset: \$34,900|Bed & societal offset: \$34,900/);
  assert.match(html, /\$10,600[\s\S]*\$20,554/);

  // M1, M3, M4, M6, M7, N2, N3: Ongoing 2-yr cost disclosure, 36 lower-wage counties, Yuba $94,155, IMPaCT calibration fencing, visible acronym expansion, and 26.98 / 11.55 precision
  assert.doesNotMatch(html, /Rural counties|rural tier|rural minimum|Trial Benchmark \(100% peer-reviewed trial effect\)|trial rates project|Avoids 27\.0/i);
  assert.match(html, /Lower-wage \(36\)/);
  assert.match(html, /Yuba sits near it at \$94,155/);
  assert.match(html, /Modeled to avoid/);
  assert.match(html, /26\.98/);
  assert.match(html, /11\.55/);
  assert.match(html, /Community Health Workers \(CHWs\)/, 'M7: expand CHW on first visible sentence');
  assert.match(html, /U\.S\. Bureau of Labor Statistics \(BLS\)/, 'M7: expand BLS in visible County Lookup');
  assert.match(html, /Prevention Quality Indicator \(PQI\) 90/, 'M7: expand PQI 90 in visible County Lookup');
  assert.match(html, /Quality-Adjusted Life Year \(QALY\)|Quality-Adjusted Life Years \(QALYs\)/, 'M7: expand QALY in visible text');

  // Pass 2 adversarial gates (MAJOR-1 to MAJOR-4): visible 60-120w .answer-block, visible CPT/ECM/CMAA/TCM/CPE/FQHC/PPS definitions, and p = 0.17 IMPaCT disclosure
  const mainHtml = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)[1];
  const visibleNoDetails = stripTags(
    mainHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<details[\s\S]*?<\/details>/gi, ' ')
  );
  for (const reqTerm of [
    /Current Procedural Terminology \(CPT\)/,
    /California Advancing and Innovating Medi-Cal/,
    /Enhanced Care Management/,
    /County Medi-Cal Administrative Activities/,
    /Targeted Case Management/,
    /Certified Public Expenditure/,
    /Federally Qualified Health Center/,
    /Prospective Payment System/
  ]) {
    assert.match(visibleNoDetails, reqTerm, `MAJOR-2: missing visible acronym definition matching ${reqTerm}`);
  }

  assert.doesNotMatch(html, /IMPaCT-backed|randomized IMPaCT CHW trials|trial mean|\$73,937|\$59,000 to \$74,000|\$59K to \$74K/i, 'MAJOR-3/A/B: never label modeled savings as trial mean or quote standalone G0022 ceiling');
  assert.match(html, /p = 0\.17/);
  assert.match(html, /not powered for/);

  const answerBlocks = [...html.matchAll(/<p class="answer-block">([\s\S]*?)<\/p>/gi)];
  assert.strictEqual(answerBlocks.length, 1, 'MAJOR-4: expected exactly 1 .answer-block');
  assert.strictEqual(detailsDepthBefore(html, 'analytical-summary'), 0, 'MAJOR-4: .answer-block (#analytical-summary) must sit outside collapsed <details>');
  const abPlain = stripTags(answerBlocks[0][1].replace(/<sup[\s\S]*?<\/sup>/gi, ' '));
  const abWords = abPlain.split(/\s+/).filter(Boolean).length;
  assert.ok(abWords >= 60 && abWords <= 120, `MAJOR-4: .answer-block must be 60-120 words, found ${abWords}`);
  const abFk = computeFk(abPlain);
  assert.ok(abFk.fk <= 8.0, `.answer-block FK grade ${abFk.fk.toFixed(2)} must stay <= 8.0 for Grade 7-8 cold-reader accessibility`);

  // Execute reconcileBenchmarkCosts, updateAllVisualScenes & selectCounty in vm to verify complete suppression (Alpine & Sierra) and exact $122,111 formula reconciliation (SF & San Mateo)
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  const appScript = scripts.find(s => s.includes('function updateAllVisualScenes'));
  const fnSlice = appScript.slice(appScript.indexOf('var MODEL_CONSTANTS ='), appScript.indexOf('function initInteractions')) + '\n' +
    appScript.slice(appScript.indexOf('function reconcileBenchmarkCosts'), appScript.indexOf('function loadData')) +
    '\nchwBenchmarks = JSON.parse(JSON.stringify(BENCH)); reconcileBenchmarkCosts(chwBenchmarks); censusPop = CENSUS;\nthis.API = { selectCounty };';
  const domEls = new Map();
  function getEl(id) {
    if (!domEls.has(id)) {
      domEls.set(id, {
        id,
        value: '',
        textContent: '',
        innerHTML: '',
        style: {},
        attrs: {},
        classList: { toggle() {}, add() {}, remove() {} },
        appendChild() {},
        setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k] || ''; }
      });
    }
    return domEls.get(id);
  }
  const vmCtx = {
    BENCH: chwData,
    CENSUS: popData,
    document: {
      getElementById: getEl,
      createElementNS: () => ({ setAttribute() {} }),
      querySelectorAll: () => [],
      activeElement: null
    },
    window: { matchMedia: () => ({ matches: false }) },
    setTimeout: () => 0,
    clearTimeout: () => {}
  };
  vm.createContext(vmCtx);
  vm.runInContext(fnSlice, vmCtx);

  for (const suppCounty of ['Alpine', 'Sierra']) {
    getEl('topCountySelect').value = suppCounty;
    vmCtx.API.selectCounty(suppCounty, false);
    assert.match(getEl('selectedSpotlightBody').innerHTML, /Suppressed \(&lt;11 stays\)|Suppressed \(<11 stays\)/, `${suppCounty} spotlight stays must be suppressed`);
    assert.match(getEl('selectedSpotlightBody').innerHTML, /Suppressed \(not modeled\)/, `${suppCounty} spotlight 2-Yr must be withheld`);
    assert.strictEqual(getEl('horYr1OffTxt').textContent, 'Bed & societal offset: Suppressed', `${suppCounty} Page 5 horYr1OffTxt must be suppressed`);
    assert.strictEqual(getEl('hor2YrIcerBig').textContent, 'Suppressed (not modeled)', `${suppCounty} Page 5 hor2YrIcerBig must be withheld`);
    assert.doesNotMatch(getEl('hor2YrQalySub').textContent, /8\.18/, `${suppCounty} Page 5 hor2YrQalySub must not show +8.18`);
    assert.strictEqual(getEl('horGaugePin').style.display, 'none', `${suppCounty} Page 5 gauge pin must be hidden`);
  }
  // Confirm San Mateo runtime reconciles to $122,111 ($116,861 ongoing outreach -> $22,190 / healthy year, -$15,105 plan net)
  getEl('topCountySelect').value = 'San Mateo';
  vmCtx.API.selectCounty('San Mateo', false);
  assert.strictEqual(getEl('incWorkerCostTxt').textContent, 'Full-time role: $122,111');
  assert.strictEqual(getEl('incPlanNetTxt').textContent, 'Plan net: -$15,105');
  assert.strictEqual(getEl('hor2YrIcerBig').textContent, '$22,190 / healthy year');
  assert.match(getEl('selectedSpotlightBody').innerHTML, /\$22,190 \/ Quality-Adjusted Life Year \(QALY\)/);

  // Confirm non-suppressed lower-wage county (Butte) renders shared 36-county $48K minimum note, +8.18 healthy years, and $5,645 / healthy year
  getEl('topCountySelect').value = 'Butte';
  vmCtx.API.selectCounty('Butte', false);
  assert.match(getEl('selectedSpotlightBody').innerHTML, /shared 36-county \$48K minimum/);
  assert.strictEqual(getEl('hor2YrQalySub').textContent, '+8.18 assumed healthy years');
  assert.strictEqual(getEl('hor2YrIcerBig').textContent, '$5,645 / healthy year');
});
