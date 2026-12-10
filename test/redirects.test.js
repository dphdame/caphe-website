'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');

// Behavioral gate: boot the real server and assert the canonicalization redirects
// and robots policy actually behave (REG-2026-07-04 redirect class + GSC cleanup).
// Tests the running artifact, not source strings.

const PORT = 3987;
const BASE = `http://127.0.0.1:${PORT}`;
let srv;

function get(pathname) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${BASE}${pathname}`, { headers: { Host: 'www.caphegroup.org' } }, (res) => {
      let body = '';
      res.on('data', c => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location, body }));
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('timeout')));
  });
}

before(async () => {
  srv = spawn('node', ['src/backend/server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  // Poll until the server answers.
  for (let i = 0; i < 50; i++) {
    try { await get('/'); return; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  throw new Error('server did not start');
});

after(() => { if (srv) srv.kill('SIGKILL'); });

test('canonical clean URLs serve 200', async () => {
  for (const p of ['/', '/about', '/case-studies', '/case-studies/chw-health-outcomes', '/tools/access-explorer', '/tools/lha-calculator/methodology', '/tools/pfl-simulator', '/tools/chw-county-story']) {
    assert.equal((await get(p)).status, 200, `${p} should be 200`);
  }
});

test('retired /tools/lha-calculator single-hop 301s to /case-studies/reverse-causation-feedback', async () => {
  for (const p of ['/tools/lha-calculator', '/tools/lha-calculator/', '/tools/lha-calculator/index.html']) {
    assert.deepEqual(
      await get(p).then(r => [r.status, r.location]),
      [301, '/case-studies/reverse-causation-feedback'],
      p
    );
  }
  assert.deepEqual(
    await get('/tools/lha-calculator?utm_source=deck').then(r => [r.status, r.location]),
    [301, '/case-studies/reverse-causation-feedback?utm_source=deck'],
    'query string preserved on redirect'
  );
});

test('/pfl-calculator and /pfl-simulator aliases single-hop 301 to /tools/pfl-simulator', async () => {
  for (const p of ['/pfl-calculator', '/pfl-calculator/', '/pfl-simulator', '/pfl-simulator/', '/tools/pfl-calculator', '/tools/pfl-calculator/']) {
    assert.deepEqual(await get(p).then(r => [r.status, r.location]), [301, '/tools/pfl-simulator'], p);
  }
});

test('/home 301-redirects to / (was a GSC 404)', async () => {
  const r = await get('/home');
  assert.equal(r.status, 301);
  assert.equal(r.location, '/');
});

test('.html, trailing-slash, and legacy /methods-lab variants single-hop 301 to canonical', async () => {
  assert.deepEqual(await get('/about.html').then(r => [r.status, r.location]), [301, '/about']);
  assert.deepEqual(await get('/case-studies/').then(r => [r.status, r.location]), [301, '/case-studies']);
  assert.deepEqual(await get('/methods-lab').then(r => [r.status, r.location]), [301, '/case-studies']);
  assert.deepEqual(await get('/methods-lab/').then(r => [r.status, r.location]), [301, '/case-studies']);
  assert.deepEqual(await get('/methods-lab/chw-health-outcomes').then(r => [r.status, r.location]), [301, '/case-studies/chw-health-outcomes']);
  assert.deepEqual(await get('/methods-lab/chw-health-outcomes/').then(r => [r.status, r.location]), [301, '/case-studies/chw-health-outcomes']);
});

test('consolidated Methods Lab & Case Study slugs single-hop 301 to canonical partner modules', async () => {
  const expected = {
    '/methods-lab/counterfactual-basics': '/case-studies/before-after-trap',
    '/case-studies/counterfactual-basics': '/case-studies/before-after-trap',
    '/methods-lab/control-groups-not-enough': '/case-studies/selection-into-treatment',
    '/methods-lab/threat-maturation-trends': '/case-studies/before-after-trap',
    '/methods-lab/threat-history-events': '/case-studies/before-after-trap',
    '/methods-lab/threat-history-maturation': '/case-studies/before-after-trap',
    '/methods-lab/regression-tables-confounding': '/case-studies/observational-to-experimental',
    '/methods-lab/confounding-assessment-checklist': '/case-studies/reverse-causation-feedback',
    '/methods-lab/correlation-causation-interactive': '/case-studies/collider-bias',
    '/methods-lab/threat-confounding-selection': '/case-studies/collider-bias',
    '/methods-lab/why-it-works-isnt-enough': '/case-studies/cost-effectiveness-ratio',
    '/methods-lab/comparator-choice': '/case-studies/cost-effectiveness-ratio',
    '/methods-lab/decision-thresholds': '/case-studies/cost-effectiveness-ratio',
    '/methods-lab/comparing-two-programs': '/case-studies/chw-health-outcomes',
    '/methods-lab/cea-uncertain-effects': '/case-studies/sensitivity-analysis-cea',
  };
  for (const [src, dest] of Object.entries(expected)) {
    assert.deepEqual(await get(src).then(r => [r.status, r.location]), [301, dest], src);
    assert.deepEqual(await get(`${src}/`).then(r => [r.status, r.location]), [301, dest], `${src}/`);
  }
});

test('GET /api/counties/:countyName/roi is offline (503, no estimate payload)', async () => {
  const r = await get('/api/counties/Alameda/roi?investmentAmount=1000000');
  assert.equal(r.status, 503, 'legacy ROI endpoint must be offline');
  const payload = JSON.parse(r.body);
  assert.equal(typeof payload.error, 'string');
  assert.match(payload.error, /offline/i, 'error message must state the calculator is offline');
  assert.equal('results' in payload, false, 'must not return estimate results');
  assert.equal('methodology' in payload, false, 'must not return methodology');
});

test('robots.txt disallows /api/ for the default user-agent', async () => {
  const r = await get('/robots.txt');
  assert.equal(r.status, 200);
  // The "User-agent: *" group must contain Disallow: /api/
  const starGroup = r.body.split(/User-agent:/i)[1] || '';
  assert.match(starGroup, /Disallow:\s*\/api\//i, 'robots.txt * group must Disallow /api/');
});

