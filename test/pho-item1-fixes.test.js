'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const H = require('./_helpers');
const schedule = require('../data/peer-review-schedule.json');

const ORIGIN = 'https://www.caphegroup.org';
const LINKEDIN = 'https://www.linkedin.com/company/california-association-of-public-health-economists/';
const RETIRED_CALCULATOR = '/tools/lha-calculator';
const RETIRED_CALCULATOR_LABEL = 'Spending and Mortality Calculator';
const PEER_REVIEW_MODULE = path.join(H.ROOT, 'src/frontend/js/peer-review.js');
const ORG_PAGES = [
  'contact.html', 'programs.html', 'peer-review.html', 'membership.html',
  'membership/community.html', 'membership/professional.html',
];
const SCHEMA_PAGES = [...ORG_PAGES, 'resources.html', 'past-events.html'];

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : entry.isFile() ? [full] : [];
  });
}

function publicPages() {
  return files(H.PUBLIC).filter(file => file.endsWith('.html')).map(file => ({
    file: path.relative(H.PUBLIC, file),
    html: H.read(file),
  }));
}

function attr(tag, name) {
  return tag.match(new RegExp('\\s' + name + '\\s*=\\s*(["\'])(.*?)\\1', 'i'))?.[2];
}

function decode(html) {
  const named = { amp: '&', nbsp: ' ', ndash: '–', mdash: '—', quot: '"', apos: "'", lt: '<', gt: '>' };
  return html.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, key) => {
    if (key[0] !== '#') return named[key] ?? entity;
    return String.fromCodePoint(key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1)));
  });
}

function visibleText(html) {
  return decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function* objects(value) {
  if (value === null || typeof value !== 'object') return;
  if (!Array.isArray(value)) yield value;
  for (const child of Object.values(value)) yield* objects(child);
}

function schemaNodes(html, file) {
  return H.jsonLdBlocks(html).flatMap(({ json }) => {
    assert.ok(json, file + ' has unparseable JSON-LD');
    return [...objects(json)];
  });
}

function normalizeLocalUrl(value, base = ORIGIN) {
  if (typeof value !== 'string' || !value.trim()) return null;
  if (!URL.canParse(value, base)) return null;
  const url = new URL(value, base);
  if (!/^https?:$/.test(url.protocol) || !/^(?:www\.)?caphegroup\.org$/i.test(url.hostname)) {
    return null;
  }
  return url.pathname.replace(/\/index\.html$/i, '/').replace(/\.html$/i, '')
    .replace(/\/+$/, '') || '/';
}

function noindexSchemaReferences({ itemListsOnly = false } = {}) {
  const pages = publicPages();
  const excluded = new Set([RETIRED_CALCULATOR, '/tools/pfl-simulator']);
  for (const { file, html } of pages) {
    if ((html.match(/<meta\b[^>]*>/gi) || []).some(tag =>
      /^(?:robots|googlebot)$/i.test(attr(tag, 'name') || '') &&
      /\bnoindex\b/i.test(attr(tag, 'content') || ''))) {
      excluded.add(normalizeLocalUrl('/' + file));
    }
  }
  const offenders = [];
  for (const { file, html } of pages) {
    const base = ORIGIN + normalizeLocalUrl('/' + file);
    const nodes = schemaNodes(html, file);
    const candidates = itemListsOnly
      ? nodes.filter(node => H.typeList(node).includes('ItemList')).flatMap(node => [...objects(node)])
      : nodes;
    for (const node of new Set(candidates)) {
      for (const key of ['url', 'item', '@id', 'mainEntityOfPage']) {
        const values = Array.isArray(node[key]) ? node[key] : [node[key]];
        for (const value of values) {
          const target = normalizeLocalUrl(value, base);
          if (excluded.has(target)) offenders.push(file + ' → ' + target + ' (' + key + ')');
        }
      }
    }
  }
  return [...new Set(offenders)];
}

function staleLinkedinFiles() {
  const targets = [
    ...files(H.PUBLIC), path.join(H.ROOT, 'scripts/schedule_caphe_posts.js'),
    path.join(H.ROOT, 'docs/CAPHE_24_CASE_STUDY_SOCIAL_POSTS.md'),
  ];
  return targets.filter(file => /linkedin\.com\/company\/caphe\b/i.test(H.read(file)))
    .map(file => path.relative(H.ROOT, file));
}

// Run the CLI against byte-for-byte input copies. On the red baseline the CLI
// ignores --check and writes HTML, so it must never run against the real pages.
function withSchemaCopy(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'caphe-schema-check-'));
  try {
    for (const file of ['scripts/apply-org-schema.js', 'data/events.json',
      ...SCHEMA_PAGES.map(page => 'public/' + page)]) {
      const destination = path.join(directory, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(path.join(H.ROOT, file), destination);
    }
    return run(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function assertSchemaCheck({ drift = false } = {}) {
  withSchemaCopy((directory) => {
    const contact = path.join(directory, 'public/contact.html');
    if (drift) {
      const html = H.read(contact);
      assert.match(html, /<!-- schema:org:start -->/);
      fs.writeFileSync(contact, html.replace('<!-- schema:org:start -->',
        '<!-- schema:org:start -->\n<!-- synthetic marker drift -->'));
    }
    const inputs = SCHEMA_PAGES.map(page => path.join(directory, 'public', page));
    const before = inputs.map(file => ({ bytes: fs.readFileSync(file), modified: fs.statSync(file).mtimeMs }));
    const result = spawnSync(process.execPath, ['scripts/apply-org-schema.js', '--check'], {
      cwd: directory, encoding: 'utf8', timeout: 5000,
    });
    assert.ifError(result.error);
    assert.strictEqual(result.status, drift ? 1 : 0, result.stdout + result.stderr);
    for (const [index, file] of inputs.entries()) {
      assert.ok(fs.readFileSync(file).equals(before[index].bytes), '--check rewrote ' + file);
      assert.strictEqual(fs.statSync(file).mtimeMs, before[index].modified, '--check touched ' + file);
    }
  });
}

function hasClass(tag, name) {
  return (attr(tag, 'class') || '').split(/\s+/).includes(name);
}

function assertLandmarks(html) {
  const skip = (html.match(/<a\b[^>]*>/gi) || []).find(tag => hasClass(tag, 'skip-link'));
  assert.strictEqual(attr(skip || '', 'href'), '#main-content', 'skip link must target #main-content');
  assert.ok(/<main\b[^>]*\bid=["']main-content["']/i.test(html), 'missing main landmark with id main-content');
}

function assertHomepageCard() {
  const home = H.read(path.join(H.PUBLIC, 'index.html'));
  const models = home.match(/<section\b[^>]*\bid=["']interactive-models["'][^>]*>([\s\S]*?)<\/section>/i)?.[1];
  assert.ok(models, 'missing #interactive-models');
  const stale = decode(models).match(/Temporarily offline|Updating Data|opacity:\s*0\.85|ROI Calculator|Spending and Mortality Calculator|Explore a County Scenario|Lewbel|return[\s-]+on[\s-]+investment/gi);
  assert.deepStrictEqual(stale, null, 'interactive models section contains retired calculator or offline copy');
  assert.doesNotMatch(models, /href=["']\/tools\/lha-calculator["']/i, 'homepage must not spotlight retired /tools/lha-calculator');
  const cards = models.split(/<div\b[^>]*\bclass=["'](?:[^"']*\s)?card(?:\s[^"']*)?["'][^>]*>/i).slice(1);
  assert.strictEqual(cards.length, 1, '#interactive-models should spotlight Access Explorer as CAPHE’s single interactive county tool');
  const card = cards[0];
  assert.match(card, /href=["']\/tools\/access-explorer["']/i, 'featured interactive model must link to /tools/access-explorer');
  const copy = visibleText(card);
  assert.ok(copy.includes('Medi-Cal Provider Access Explorer'), 'featured card missing Medi-Cal Provider Access Explorer title');
  assert.ok(copy.includes('Open Access Explorer'), 'featured card missing Open Access Explorer CTA');
}

function assertSchemaEntities() {
  for (const page of ['index.html', 'about.html', ...ORG_PAGES]) {
    const nodes = schemaNodes(H.read(path.join(H.PUBLIC, page)), page);
    const orgs = nodes.filter(node =>
      (H.typeList(node).includes('Organization') || node.additionalType === 'https://schema.org/Organization') &&
      /^(?:CAPHE|(?:CAPHE - )?California Association of Public Health Economists)$/.test(node.name || ''));
    assert.ok(orgs.length, page + ' lacks CAPHE Organization schema');
    for (const org of orgs) {
      assert.ok(org.sameAs?.includes(LINKEDIN), page + ' lacks CAPHE LinkedIn sameAs');
      if (ORG_PAGES.includes(page)) assert.strictEqual(org.email, 'info@caphegroup.org', page);
      if (page === 'index.html' || page === 'about.html') {
        assert.ok(Array.isArray(org.knowsAbout), page + ' lacks knowsAbout');
        assert.ok(org.knowsAbout.includes('Public Health Spending and Mortality'), page);
        assert.ok(!org.knowsAbout.includes('Public Health ROI'), page);
      }
    }
  }

  const lists = schemaNodes(H.read(path.join(H.PUBLIC, 'index.html')), 'index.html')
    .filter(node => H.typeList(node).includes('ItemList'));
  const tools = lists.find(list => list.name === 'CAPHE Analytics Tools');
  assert.ok(tools, 'missing CAPHE Analytics Tools ItemList');
  assert.strictEqual(tools.numberOfItems, 1);
  assert.strictEqual(tools.itemListElement.length, 1);
  const [entry] = tools.itemListElement;
  assert.strictEqual(entry.position, 1);
  const item = entry.item && typeof entry.item === 'object' ? entry.item : entry;
  assert.ok(H.typeList(item).includes('WebApplication'));
  assert.strictEqual(item.name, 'CAPHE Medi-Cal Provider Access Explorer');
  assert.strictEqual(normalizeLocalUrl(item.url || entry.item), '/tools/access-explorer');
}

function assertSitemapExclusion() {
  const source = H.read(path.join(H.ROOT, 'scripts/generate-sitemap.js'));
  const match = source.match(/\b(?:const|let|var)\s+EXCLUDE_PATTERNS\s*=\s*(\[[\s\S]*?^\s*\])/m);
  assert.ok(match, 'missing EXCLUDE_PATTERNS');
  const patterns = vm.runInNewContext(match[1], {}, { timeout: 1000 });
  assert.ok(patterns.some(pattern => pattern.test('tools/lha-calculator/methodology.html')),
    'missing explicit sitemap exclusion for tools/lha-calculator/methodology.html');
}

function assertCalendarPage(file) {
  const html = H.read(path.join(H.PUBLIC, file));
  assert.ok(!/2026-11-25|\bNov(?:ember)?\.?\s+25\b/i.test(html), file + ' still lists Nov 25');
  const copy = visibleText(html);
  assert.ok(/last Wednesday of (?:each|every) month/i.test(copy), file + ' is missing the recurrence');
  assert.ok(/12:00\s*(?:PM\s*)?[-–]\s*1:00\s*PM\s*PT/.test(copy), file + ' is missing the Pacific time range');
  if (file === 'peer-review.html') {
    for (const id of ['meeting-date', 'meeting-date-2']) {
      const select = html.match(new RegExp('<select\\b[^>]*\\bid=["\']' + id + '["\'][^>]*>([\\s\\S]*?)<\\/select>', 'i'))?.[1];
      assert.ok(select, 'missing #' + id);
      const options = [...select.matchAll(/(<option\b[^>]*>)([\s\S]*?)<\/option>/gi)]
        .map(([, tag, label]) => ({ iso: attr(tag, 'value'), label }))
        .filter(({ iso }) => iso !== '');
      assert.deepStrictEqual(options.map(({ iso }) => iso), schedule.bookingSelectDates, '#' + id);
      for (const { iso, label } of options) assertDateLabel(label, iso, '#' + id);
    }
    return;
  }
  const dateTags = [...html.matchAll(/<([\w-]+)\b[^>]*\bdata-peer-date=["']([^"']+)["'][^>]*>([\s\S]*?)<\/\1>/gi)];
  assert.deepStrictEqual(dateTags.map(([, , iso]) => iso), schedule.homepageAndProgramsDates, file);
  for (const [, , iso, label] of dateTags) assertDateLabel(label, iso, file);
  if (file === 'programs.html') {
    const peerDatesBlock = html.match(/<span\b[^>]*\bclass=["'][^"']*\bpeer-dates\b[^"']*["'][^>]*>([\s\S]*?)<\/span>\s*\)/i)?.[0] || '';
    assert.ok(peerDatesBlock, 'programs.html must wrap date spans in .peer-dates');
    assert.doesNotMatch(peerDatesBlock.replace(/<span\b[^>]*\bdata-peer-date=[^>]*>[\s\S]*?<\/span>/gi, ''), /;/,
      'programs.html must not leave literal semicolons outside data-peer-date spans');
    const css = H.read(path.join(H.ROOT, 'src/frontend/css/style.css'));
    assert.match(css, /\.peer-dates\s+\[data-peer-date\]\s*\+\s*\[data-peer-date\]::before/);
  }
}

function assertDateLabel(label, iso, context) {
  const date = new Date(iso + 'T00:00:00Z');
  const text = visibleText(label).replace(/,/g, '');
  const matches = ['short', 'long'].some(month => {
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month, day: 'numeric', year: 'numeric' });
    return text.includes(formatter.format(date).replace(/,/g, ''));
  });
  assert.ok(matches, context + ' has the wrong label for ' + iso);
}

function peerExport(name) {
  let peer;
  try {
    peer = require(PEER_REVIEW_MODULE);
  } catch (error) {
    if (!(error instanceof ReferenceError && /^(?:document|window) is not defined$/.test(error.message))) {
      throw error;
    }
  }
  const fn = peer?.[name];
  assert.strictEqual(typeof fn, 'function', 'missing ' + name + ' CommonJS export (guard browser-only initialization)');
  return fn;
}

function pruningFixture() {
  const removeFrom = (list, node) => list.splice(list.indexOf(node), 1);
  const chips = schedule.homepageAndProgramsDates.map(iso => ({
    dataset: { peerDate: iso },
    getAttribute: name => name === 'data-peer-date' ? iso : null,
    remove() { removeFrom(chips, this); },
  }));
  function makeSelect() {
    const options = ['', ...schedule.bookingSelectDates].map(value => ({
      value, getAttribute: name => name === 'value' ? value : null,
      remove() { removeFrom(options, this); },
    }));
    const select = {
      options, value: '', required: true, disabled: false,
      querySelectorAll(selector) {
        return options.filter(option => !selector.includes('value=""') || option.value);
      },
      removeAttribute(name) { if (name === 'required') this.required = false; },
      remove(index) { options.splice(index, 1); },
    };
    for (const option of options) option.parentNode = option.parentElement = select;
    return select;
  }
  const first = makeSelect();
  const second = makeSelect();
  const submit = { disabled: false, setAttribute(name) { if (name === 'disabled') this.disabled = true; } };
  const status = { textContent: '', classList: { remove() {} } };
  const form = { querySelector: selector => selector.includes('submit') ? submit : null };
  const nodes = {
    '#meeting-date': first, '#meeting-date-2': second,
    '#peer-review-form': form, '#form-status': status,
  };
  const root = {
    getElementById: id => nodes['#' + id] || null,
    querySelector: selector => nodes[selector] || form.querySelector(selector),
    querySelectorAll(selector) {
      if (selector === '[data-peer-date]') return [...chips];
      return selector.split(/\s*,\s*/).flatMap(part => {
        const [id, child] = part.split(/\s+/, 2);
        if (!nodes[id]) return [];
        return child ? nodes[id].querySelectorAll(child) : [nodes[id]];
      });
    },
  };
  return { root, chips, first, second, submit, status };
}

function registerTests() {
  test('homepage spotlights Medi-Cal Provider Access Explorer without retired calculator card', assertHomepageCard);
  test('all public JSON-LD omits same-origin noindex targets', () => {
    assert.deepStrictEqual(noindexSchemaReferences(), []);
  });
  test('CAPHE schema uses the current LinkedIn entity, topic, and indexable tool', assertSchemaEntities);
  test('resources ItemList contains the three indexable resources in order', () => {
    const nodes = schemaNodes(H.read(path.join(H.PUBLIC, 'resources.html')), 'resources.html');
    const list = nodes.find(node => H.typeList(node).includes('CollectionPage'))?.mainEntity;
    assert.ok(H.typeList(list).includes('ItemList'));
    assert.deepStrictEqual(list.itemListElement.map(entry => [
      entry.position, entry.name, normalizeLocalUrl(entry.url || entry.item),
    ]), [
      [1, 'Case Studies', '/case-studies'],
      [2, 'Access Explorer', '/tools/access-explorer'],
      [3, 'Health Economics Data Sources', '/resources/health-economics-data-sources'],
    ]);
  });
  test('organization schema --check accepts the checked-in inputs without writing', () => assertSchemaCheck());
  test('organization schema --check rejects marker drift without repairing it', () => assertSchemaCheck({ drift: true }));
  test('published and generated contact addresses and LinkedIn links are current', () => {
    const staleEmail = ['public', 'src', 'scripts'].flatMap(folder => files(path.join(H.ROOT, folder)))
      .filter(file => /research@caphegroup\.org/i.test(H.read(file)))
      .map(file => path.relative(H.ROOT, file));
    assert.deepStrictEqual(staleEmail, []);
    assert.deepStrictEqual(staleLinkedinFiles(), []);
    assert.match(H.read(path.join(H.PUBLIC, 'llms.txt')), /info@caphegroup\.org/);
  });
  test('no public page or Option C template uses the retired ROI Calculator label', () => {
    const pages = [...publicPages(), {
      file: 'scripts/render_option_c.js',
      html: H.read(path.join(H.ROOT, 'scripts/render_option_c.js')),
    }];
    assert.deepStrictEqual(pages.filter(({ html }) => />\s*ROI Calculator\s*</i.test(html)).map(({ file }) => file), []);
  });
  test('no public page or Option C template links to the retired calculator or removed External Resources anchor', () => {
    const pages = [...publicPages(), {
      file: 'scripts/render_option_c.js',
      html: H.read(path.join(H.ROOT, 'scripts/render_option_c.js')),
    }];
    const offenders = pages.filter(({ html }) =>
      /href=["']\/tools\/lha-calculator\/?(?:["'?#])/i.test(html) ||
      new RegExp('>\\s*' + RETIRED_CALCULATOR_LABEL + '\\s*<', 'i').test(html) ||
      /href=["']\/resources#external-resources["']/i.test(html) ||
      />\s*External Resources\s*</i.test(html)
    ).map(({ file }) => file);
    assert.deepStrictEqual(offenders, []);
  });
  test('resources.html showcases the three core CAPHE resources without the legacy External Resources grid', () => {
    const html = H.read(path.join(H.PUBLIC, 'resources.html'));
    assert.doesNotMatch(html, /id=["']external-resources["']/i);
    const body = H.bodyMinusChrome(html);
    for (const target of ['/case-studies', '/tools/access-explorer', '/resources/health-economics-data-sources']) {
      assert.ok(new RegExp('href=["\']' + target + '["\']', 'i').test(body), 'resources.html missing card for ' + target);
    }
  });
  test('data-sources hub includes accessible related reference directories note', () => {
    const html = H.bodyMinusChrome(H.read(path.join(H.PUBLIC, 'resources/health-economics-data-sources/index.html')));
    for (const domain of ['ispor.org', 'tuftsmedicalcenter.org', 'countyhealthrankings.org']) {
      assert.ok(html.includes(domain), 'data-sources hub missing reference link to ' + domain);
    }
  });
  test('pages with shared navigation expose a mobile toggle and its script', () => {
    const missing = publicPages().filter(({ html }) => {
      if (!/\bclass=["'][^"']*\bnav-links\b/.test(html)) return false;
      const buttons = [...html.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/gi)];
      const toggle = buttons.find(([, tag]) => hasClass(tag, 'nav-mobile-toggle'));
      return !toggle || (toggle[2].match(/<span\b/gi) || []).length !== 3 ||
        !/<script\b[^>]*\bsrc=["']\/src\/frontend\/js\/main\.js(?:\?[^"']*)?["']/i.test(html);
    });
    assert.deepStrictEqual(missing.map(({ file }) => file), []);
  });
  test('Access Explorer and the data sources hub route spending/mortality readers to Case Studies and Access Explorer', () => {
    const explorerHtml = H.bodyMinusChrome(H.read(path.join(H.PUBLIC, 'tools/access-explorer/index.html')));
    const sourcesHtml = H.bodyMinusChrome(H.read(path.join(H.PUBLIC, 'resources/health-economics-data-sources/index.html')));
    const explorer = visibleText(explorerHtml);
    const sources = visibleText(sourcesHtml);
    for (const copy of [explorer, sources]) {
      assert.ok(!copy.includes(RETIRED_CALCULATOR_LABEL));
      assert.doesNotMatch(copy, /Public Health ROI Calculator/);
    }
    assert.match(explorerHtml, /href=["']\/case-studies\/reverse-causation-feedback["']/i);
    assert.match(sourcesHtml, /href=["']\/tools\/access-explorer["']/i);
  });
  test('sitemap exclusions explicitly cover the methodology note', assertSitemapExclusion);

  test('schedule manifest records the approved last-Wednesday dates and time', () => {
    const confirmed = ['2027-01-27', '2027-02-24', '2027-03-31', '2027-04-28', '2027-05-26'];
    assert.deepStrictEqual(schedule, {
      pattern: 'last_wednesday', time: '12:00 PM - 1:00 PM PT', cutoffHourPT: 13,
      homepageAndProgramsDates: confirmed.slice(0, 4), bookingSelectDates: confirmed,
    });
    for (const iso of confirmed) {
      const date = new Date(iso + 'T00:00:00Z');
      assert.strictEqual(date.getUTCDay(), 3, iso);
      const month = date.getUTCMonth();
      date.setUTCDate(date.getUTCDate() + 7);
      assert.notStrictEqual(date.getUTCMonth(), month, iso);
    }
  });
  for (const file of ['index.html', 'programs.html', 'peer-review.html']) {
    test(file + ' uses the confirmed Peer Review schedule', () => assertCalendarPage(file));
  }
  test('Homepage includes 58-county SVG map preview, clickable Case Study topic links, and SVG social icons', () => {
    const home = H.read(path.join(H.PUBLIC, 'index.html'));
    const countyPaths = home.match(/<path\b[^>]*\bdata-county=["'][^"']+["'][^>]*\/>/g) || [];
    assert.strictEqual(countyPaths.length, 58, 'Homepage map preview must render all 58 California counties');
    for (const topic of ['medi-cal', 'budget', 'food', 'chw']) {
      assert.match(home, new RegExp('href=["\']/case-studies\\?topic=' + topic + '["\']'), 'missing Homepage topic link for ' + topic);
    }
    const footerSocial = home.match(/<div\b[^>]*\bclass=["'][^"']*\bfooter-social\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
    assert.doesNotMatch(footerSocial, />\s*BS\s*</, 'Homepage footer must use SVG icon rather than literal BS text');
    assert.ok((footerSocial.match(/<svg\b/gi) || []).length >= 2, 'Homepage footer should render LinkedIn and Bluesky SVG icons');
    const caseStudies = H.read(path.join(H.PUBLIC, 'case-studies/index.html'));
    assert.match(caseStudies, /URLSearchParams\(window\.location\.search\)\.get\(['"]topic['"]\)/, 'case-studies hub must honor ?topic= query filter');
    assert.doesNotMatch(home, /hero-proof-strip|All 58 California counties mapped|open-access California briefs|\b22\b\s+(?:Policy\s+)?Case|(?:\d+)\s+briefs/i, 'Homepage must omit aggregate enumeration tallies');
    assert.doesNotMatch(caseStudies, /Twenty-two open briefs/i, 'case-studies hub must omit hardcoded brief-count enumeration');
  });
  test('Peer Review has working landmark targets and versioned scripts', () => {
    const html = H.read(path.join(H.PUBLIC, 'peer-review.html'));
    assertLandmarks(html);
    for (const name of ['main', 'peer-review']) {
      assert.match(html, new RegExp('/src/frontend/js/' + name + '\\.js\\?v=\\d+'), 'missing cache bust for ' + name);
    }
  });
  test('formatIsoDateMonthDay renders calendar dates in both local and UTC environments', () => {
    peerExport('formatIsoDateMonthDay');
    for (const zone of ['America/Los_Angeles', 'UTC', 'Asia/Tokyo']) {
      const result = spawnSync(process.execPath, ['-e', [
        "const assert = require('node:assert/strict');",
        'const { formatIsoDateMonthDay } = require(process.argv[1]);',
        "assert.strictEqual(formatIsoDateMonthDay('2027-01-27'), 'Jan 27');",
        "assert.strictEqual(formatIsoDateMonthDay('2027-01-27T00:00:00Z'), 'Jan 27');",
        "assert.strictEqual(formatIsoDateMonthDay('2027-03-31'), 'Mar 31');",
      ].join('\n'), PEER_REVIEW_MODULE], {
        env: { ...process.env, TZ: zone }, encoding: 'utf8', timeout: 5000,
      });
      assert.ifError(result.error);
      assert.strictEqual(result.status, 0, zone + '\n' + result.stderr);
    }
  });
  test('isPeerSessionAvailablePT uses the Pacific calendar and a 13:00 PST/PDT cutoff', () => {
    const isPeerSessionAvailablePT = peerExport('isPeerSessionAvailablePT');
    for (const [iso, instant, available] of [
      ['2026-12-30', '2026-12-04T20:00:00Z', true],
      ['2026-12-30', '2026-12-30T07:30:00Z', true],
      ['2026-12-30', '2026-12-30T12:30:00-08:00', true],
      ['2026-12-30', '2026-12-30T21:00:00Z', false],
      ['2026-12-30', '2026-12-30T13:30:00-08:00', false],
      ['2027-03-31', '2027-03-31T19:30:00Z', true],
      ['2027-03-31', '2027-03-31T20:00:00Z', false],
      ['2027-03-31', '2027-03-31T20:30:00Z', false],
      ['2027-03-31', '2027-04-01T08:00:00Z', false],
    ]) assert.strictEqual(isPeerSessionAvailablePT(iso, new Date(instant)), available, iso + ' at ' + instant);
  });
  test('pruneExpiredPeerReviewElements removes only expired nodes and handles one or zero options', () => {
    const pruneExpiredPeerReviewElements = peerExport('pruneExpiredPeerReviewElements');
    const { root, chips, first, second, submit, status } = pruningFixture();
    const initialOptions = [first, second].map(select => [...select.options]);
    const initialChips = [...chips];
    for (const [instant, expired] of [
      ['2026-12-04T20:00:00Z', 0], ['2027-01-27T12:30:00-08:00', 0],
      ['2027-01-27T13:30:00-08:00', 1], ['2027-04-28T19:30:00Z', 3],
      ['2027-04-28T20:30:00Z', 4], ['2027-07-01T20:00:00Z', 5],
    ]) {
      pruneExpiredPeerReviewElements(root, new Date(instant));
      assert.deepStrictEqual(chips, initialChips.slice(expired), instant);
      chips.forEach((chip, index) => assert.strictEqual(chip, initialChips[expired + index]));
      for (const [index, select] of [first, second].entries()) {
        const expected = [initialOptions[index][0], ...initialOptions[index].slice(1 + expired)];
        assert.deepStrictEqual(select.options.map(option => option.value), expected.map(option => option.value), instant);
        select.options.forEach((option, position) => assert.strictEqual(option, expected[position]));
      }
      assert.strictEqual(second.required, expired < 4, instant);
      assert.strictEqual(submit.disabled, expired === 5, instant);
    }
    assert.match(status.textContent, /Next session dates are being scheduled/i);
  });
}

if (require.main === module) registerTests();

module.exports = { assertLandmarks, assertSchemaCheck, attr, hasClass, noindexSchemaReferences, staleLinkedinFiles, visibleText };
