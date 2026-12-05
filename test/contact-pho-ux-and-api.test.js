'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const express = require('express');
const H = require('./_helpers');
const { assertLandmarks, attr, hasClass, visibleText } = require('./pho-item1-fixes.test');

const SERVER = path.join(H.ROOT, 'src/backend/server.js');
const TOPICS = ['county-question', 'speaking-workshop', 'methods', 'membership', 'research', 'other'];
const VALID = Object.freeze({
  name: 'Avery Example', email: 'avery@example.gov', organization: 'Santa Clara County PHD',
  subject: 'county-question', message: 'Where can I find the published county data?', website: '',
});
const FIXED_TIME = Date.parse('2026-12-05T20:00:00Z');
const WINDOW = 15 * 60 * 1000;
const TRANSPORT_ERROR = 'Private provider diagnostic for test';
const SERVICE_ENV = ['BREVO_API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY'];

function tagWithId(html, tagName, id) {
  const tags = html.match(new RegExp('<' + tagName + '\\b[^>]*>', 'gi')) || [];
  const tag = tags.find(candidate => attr(candidate, 'id') === id);
  assert.ok(tag, 'missing #' + id);
  return tag;
}

function elementText(html, tagName, id) {
  const tag = tagWithId(html, tagName, id);
  return visibleText(html.slice(html.indexOf(tag) + tag.length).split('</' + tagName + '>')[0]);
}

function contactMarkup() {
  return H.read(path.join(H.PUBLIC, 'contact.html'));
}

function assertContactHeader() {
  const html = contactMarkup();
  assertLandmarks(html);
  assert.ok(!/white-space\s*:\s*nowrap|section-eyebrow[^>]*>\s*Contact\s*</i.test(html),
    'contact page contains nowrap styling or a duplicate Contact eyebrow');
  const header = html.match(/<section\b[^>]*\bclass=["'][^"']*\bpage-header\b[^"']*["'][^>]*>([\s\S]*?)<\/section>/i)?.[1];
  assert.ok(header, 'missing contact page header');
  const copy = visibleText(header);
  assert.match(copy, /volunteers.*\b3 business days\b/i);
  assert.match(copy, /published California case studies/i);
  assert.match(copy, /does not prepare custom analyses for agencies.*(?:contracts or data agreements) with public agencies/i);
  const meta = html.match(/<meta\b[^>]*>/gi) || [];
  const descriptions = ['description', 'og:description', 'twitter:description'].map(name => {
    const tag = meta.find(candidate => (attr(candidate, 'name') || attr(candidate, 'property')) === name);
    assert.ok(tag, 'missing ' + name);
    return attr(tag, 'content');
  });
  const [description] = descriptions;
  assert.ok(description && description.length >= 50 && description.length <= 160);
  assert.deepStrictEqual(descriptions, [description, description, description]);
}

function assertContactForm() {
  const html = contactMarkup();
  const form = tagWithId(html, 'form', 'contact-form');
  assert.strictEqual(attr(form, 'method')?.toLowerCase(), 'post');
  assert.strictEqual(attr(form, 'action'), '/api/contact');
  const body = html.slice(html.indexOf(form) + form.length).split('</form>')[0];
  const honeypot = tagWithId(body, 'input', 'website');
  assert.strictEqual(attr(honeypot, 'name'), 'website');
  assert.strictEqual(attr(honeypot, 'tabindex'), '-1');
  assert.strictEqual(attr(honeypot, 'autocomplete'), 'off');
  const hpWrapper = [...body.matchAll(/(<div\b[^>]*>)([\s\S]*?)<\/div>/gi)]
    .find(([, tag, contents]) => hasClass(tag, 'hp-field') && contents.includes(honeypot));
  assert.ok(hpWrapper, 'honeypot needs an offscreen wrapper');
  assert.strictEqual(attr(hpWrapper[1], 'aria-hidden'), 'true');
  const css = H.read(path.join(H.ROOT, 'src/frontend/css/style.css'));
  const hpStyle = css.match(/\.hp-field\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(hpStyle, /(?:position\s*:\s*absolute|display\s*:\s*none)/);
  assert.match(hpStyle, /(?:-\d{3,}px|clip(?:-path)?\s*:|display\s*:\s*none)/);
  const org = tagWithId(body, 'input', 'organization');
  const orgHint = attr(org, 'aria-describedby');
  assert.ok(orgHint, '#organization needs a routing hint');
  assert.match(elementText(body, 'p', orgHint), /outside your agency|home.jurisdiction|recus/i);
  const subject = tagWithId(body, 'select', 'subject');
  const options = body.slice(body.indexOf(subject) + subject.length).split('</select>')[0];
  assert.deepStrictEqual([...options.matchAll(/<option\b[^>]*>/gi)]
    .map(([tag]) => attr(tag, 'value')).filter(value => value !== ''), TOPICS);
  const message = tagWithId(body, 'textarea', 'message');
  assert.strictEqual(attr(message, 'aria-describedby'), 'message-guidance');
  const guidance = elementText(body, 'p', 'message-guidance');
  for (const phrase of [/\bPHI\b/, /personnel/i, /confidential/i, /cannot keep messages confidential/i]) {
    assert.match(guidance, phrase);
  }
  const disclaimer = [...body.matchAll(/(<p\b[^>]*>)([\s\S]*?)<\/p>/gi)]
    .find(([, tag]) => hasClass(tag, 'contact-disclaimer'));
  assert.ok(disclaimer, 'missing Article IX §9.4 individual-capacity disclaimer');
  assert.match(body.slice(0, disclaimer.index), /<button\b[^>]*type=["']submit["'][^>]*>\s*Send message\s*<\/button>/);
  const disclaimerText = visibleText(disclaimer[2]);
  assert.match(disclaimerText, /individual professional capacity/i);
  assert.match(disclaimerText, /does not speak for.*employer/i);
  assert.match(disclaimerText, /not official (?:agency or regulatory )?guidance/i);
  const status = tagWithId(body, '[\\w-]+', 'form-status');
  assert.strictEqual(attr(status, 'role'), 'status');
  assert.strictEqual(attr(status, 'aria-live'), 'polite');
  assert.ok(!hasClass(status, 'hidden'), '#form-status must remain mounted and visible to assistive tech');
  assert.doesNotMatch(status, /\shidden(?=[\s=>])|display\s*:\s*none/i);
}

function assertContactLinksAndPrivacy() {
  const html = contactMarkup();
  const icons = [...html.matchAll(/<([\w-]+)\b[^>]*class=["'][^"']*\bcontact-method-icon\b[^"']*["'][^>]*>/gi)];
  assert.ok(icons.length, 'missing contact method icons');
  for (const [icon] of icons) assert.strictEqual(attr(icon, 'aria-hidden'), 'true', icon);
  const links = [...html.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/gi)];
  const linkedin = links.find(([, tag, label]) =>
    attr(tag, 'href') === 'https://www.linkedin.com/company/california-association-of-public-health-economists/' &&
    /Follow us on LinkedIn/i.test(label));
  assert.ok(linkedin, 'missing current LinkedIn sidebar link');
  assert.strictEqual(attr(linkedin[1], 'target'), '_blank');
  assert.match(attr(linkedin[1], 'rel') || '', /\bnoopener\b/);
  assert.match(linkedin[2], /class=["'][^"']*\bvisually-hidden\b[^"']*["'][^>]*>\s*\(opens in a new tab\)/i);
  assert.ok(/href=["']\/src\/frontend\/css\/style\.css\?v=13["']/.test(html), 'style.css must use v=13');
  assert.ok(/src=["']\/src\/frontend\/js\/main\.js\?v=13["']/.test(html), 'main.js must use v=13');
  const privacy = H.read(path.join(H.PUBLIC, 'privacy.html'));
  const disclosures = [...privacy.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(([, body]) => visibleText(body));
  assert.match(disclosures.find(line => /^Contact Forms:/i.test(line)) || '', /(?:county or )?organization.*\btopic\b/i);
  const privacyText = visibleText(privacy);
  assert.match(privacyText, /Brevo[\s\S]*outside your agency[\s\S]*cannot keep messages confidential[\s\S]*15-minute rate-limit window/i);
}

function eventTarget(properties = {}) {
  const listeners = new Map();
  const attributes = new Map();
  const classes = new Set();
  return {
    ...properties,
    setAttribute: (name, value) => attributes.set(name, String(value)),
    getAttribute: name => attributes.get(name) ?? null,
    removeAttribute: name => attributes.delete(name),
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(callback);
    },
    emit(name, event = {}) {
      return Promise.all((listeners.get(name) || []).map(callback =>
        callback({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...event })));
    },
    classList: {
      add: (...names) => names.forEach(name => classes.add(name)),
      remove: (...names) => names.forEach(name => classes.delete(name)),
      contains: name => classes.has(name),
    },
  };
}

async function browser({ topic, statusCode = 200, fetchError = false, badJson200 = false, validation } = {}) {
  const elements = Object.fromEntries(Object.entries(VALID).map(([name, value]) => [name, eventTarget({ value })]));
  elements.namedItem = name => elements[name] || null;
  elements.subject.options = ['', ...TOPICS].map(value => ({ value }));
  elements.subject.querySelectorAll = () => elements.subject.options;
  elements.subject.value = topic === undefined ? VALID.subject : '';
  const button = eventTarget({ textContent: 'Ask CAPHE a question', disabled: false });
  const status = eventTarget({ textContent: '', htmlWrites: [] });
  Object.defineProperty(status, 'innerHTML', { set(value) { this.htmlWrites.push(value); } });
  let resets = 0;
  const form = eventTarget({
    ...elements, elements,
    querySelector: selector => selector.includes('submit') ? button : null,
    reset() { resets++; for (const name of Object.keys(VALID)) elements[name].value = ''; },
  });
  const trigger = eventTarget({ focusCalled: false });
  const menu = eventTarget();
  const dropdown = eventTarget({
    querySelector: selector => selector === '.nav-link' ? trigger : menu,
    contains: node => [trigger, menu, dropdown].includes(node),
  });
  trigger.focus = () => { trigger.focusCalled = true; void dropdown.emit('focusin', { target: trigger }); };
  const ids = { 'contact-form': form, 'form-status': status, subject: elements.subject };
  const document = eventTarget({
    getElementById: id => ids[id] || null,
    querySelector: selector => ids[selector.slice(1)] || null,
    querySelectorAll: selector => selector === '.nav-dropdown' ? [dropdown] : [],
  });
  const location = new URL('https://www.caphegroup.org/contact' +
    (topic === undefined ? '' : '?topic=' + encodeURIComponent(topic)));
  const requests = [];
  vm.runInNewContext(H.read(path.join(H.ROOT, 'src/frontend/js/main.js')), {
    document, window: { document, location, URLSearchParams }, location, URLSearchParams,
    FormData: class {
      get(name) { return elements[name]?.value ?? null; }
      entries() { return Object.keys(VALID).map(name => [name, this.get(name)])[Symbol.iterator](); }
      [Symbol.iterator]() { return this.entries(); }
    },
    async fetch(url, options) {
      requests.push({ url, ...options, json: JSON.parse(options.body) });
      assert.ok(button.disabled, 'submit must be disabled while sending');
      if (fetchError) throw new Error(TRANSPORT_ERROR);
      return {
        ok: statusCode === 200, status: statusCode,
        json: async () => {
          if (badJson200) throw new SyntaxError('Unexpected token < in JSON');
          return statusCode === 200 ? { success: true }
            : validation || { error: TRANSPORT_ERROR, details: '<img src=x>' };
        },
      };
    },
  }, { filename: 'main.js', timeout: 1000 });
  await document.emit('DOMContentLoaded');
  return { form, elements, button, status, requests, dropdown, trigger, resets: () => resets };
}

let safetyResult;
function assertSafeImport() {
  // Run the real import as CommonJS in a child. Intercept listen() before it
  // can bind a socket, and use async_hooks because active handles omit timers.
  const env = { ...process.env };
  for (const name of SERVICE_ENV) delete env[name];
  safetyResult ??= spawnSync(process.execPath, ['-e', [
    "const assert = require('node:assert/strict');",
    "const net = require('node:net');",
    "const asyncHooks = require('node:async_hooks');",
    "const baseline = new Set([process.stdin, process.stdout, process.stderr, ...process._getActiveHandles()]);",
    "const scheduled = [];",
    "const hook = asyncHooks.createHook({ init(id, type) { if (type === 'Timeout') scheduled.push(type); } });",
    "net.Server.prototype.listen = () => assert.fail('server.js import called listen(); guard bootstrap with require.main === module');",
    "hook.enable();",
    "require(process.argv[1]);",
    "hook.disable();",
    "assert.deepStrictEqual(scheduled, [], 'server.js import scheduled timers');",
    "assert.deepStrictEqual(process._getActiveHandles().filter(handle => !baseline.has(handle)), [], 'server.js import opened handles');",
  ].join('\n'), SERVER], {
    cwd: H.ROOT, env,
    encoding: 'utf8', timeout: 5000,
  });
  assert.ifError(safetyResult.error);
  assert.strictEqual(safetyResult.status, 0, safetyResult.stderr || 'server.js import probe failed');
}

function contactServer() {
  assertSafeImport();
  // Force the production transport into its unconfigured path regardless of
  // the invoking shell. Import is synchronous. Restore the environment at once.
  const savedEnv = new Map(SERVICE_ENV.map(name => [name, process.env[name]]));
  for (const name of SERVICE_ENV) delete process.env[name];
  let api;
  try {
    api = require(SERVER);
  } finally {
    for (const [name, value] of savedEnv) {
      if (value !== undefined) process.env[name] = value;
    }
  }
  const { app, createContactHandler, escapeHtml, CONTACT_TOPICS } = api;
  assert.strictEqual(typeof app, 'function', 'missing app export');
  assert.strictEqual(typeof createContactHandler, 'function', 'missing createContactHandler export');
  assert.strictEqual(typeof escapeHtml, 'function', 'missing escapeHtml export');
  assert.ok(CONTACT_TOPICS && typeof CONTACT_TOPICS === 'object', 'missing CONTACT_TOPICS export');
  for (const topic of TOPICS) assert.strictEqual(typeof CONTACT_TOPICS[topic], 'string', topic);
  assert.strictEqual(app.get('trust proxy'), 1);
  return api;
}

function invoke(app, handler, body, forwardedFor = '198.51.100.22') {
  // Using Express's request prototype also exercises its actual req.ip getter
  // with a synthetic single-hop router address. No socket bind is needed.
  const req = Object.assign(Object.create(app.request), {
    app, method: 'POST', url: '/api/contact', originalUrl: '/api/contact', body,
    socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': forwardedFor },
  });
  return new Promise((resolve, reject) => {
    const result = { status: 200, headers: {} };
    const res = {
      locals: {},
      status(code) { result.status = code; return this; },
      set(name, value) {
        for (const [header, entry] of Object.entries(typeof name === 'string' ? { [name]: value } : name)) {
          result.headers[header.toLowerCase()] = String(entry);
        }
        return this;
      },
      header(name, value) { return this.set(name, value); },
      setHeader(name, value) { this.set(name, value); },
      json(value) { result.body = value; resolve(result); return this; },
      send(value) { return this.json(value); },
      sendStatus(code) { return this.status(code).send(http.STATUS_CODES[code]); },
      end(value) { return this.json(value); },
    };
    const next = error => reject(error || new Error('contact middleware fell through'));
    Promise.resolve(handler(req, res, next)).catch(reject);
  });
}

function assertUnavailable(response) {
  assert.strictEqual(response.status, 503);
  assert.strictEqual(typeof response.body?.error, 'string');
  assert.ok(response.body.error.trim(), 'missing safe error text');
  assert.ok(!Object.hasOwn(response.body, 'details'), 'provider diagnostics leaked into the response');
  assert.doesNotMatch(JSON.stringify(response.body), /Private provider diagnostic|BREVO_API_KEY|stack trace/i);
}

async function assertTransportContract() {
  const { app, createContactHandler, CONTACT_TOPICS } = contactServer();
  assertUnavailable(await invoke(app, createContactHandler({ now: () => FIXED_TIME }), VALID));
  const mails = [];
  const handler = createContactHandler({
    sendContactMail: async mail => { mails.push(mail); return { messageId: 'test-accepted' }; },
    now: () => FIXED_TIME,
  });
  const organization = VALID.organization + ' <District>';
  const response = await invoke(app, handler, {
    ...VALID, organization, name: "Avery O'Example", message: ' caseload < 50 & "cost"\nLine 2 > 10 ',
  });
  assert.strictEqual(response.status, 200);
  assert.strictEqual(mails.length, 1);
  const [mail] = mails;
  assert.ok(mail.subject.includes(CONTACT_TOPICS[VALID.subject]), 'email needs the canonical subject label');
  assert.doesNotMatch(mail.subject, /Santa Clara County PHD|District/);
  const html = mail.html ?? mail.htmlContent;
  assert.match(html, /Organization:\s*(?:<\/[^>]+>\s*)?Santa Clara County PHD &lt;District&gt;/i);
  assert.match(html, /Avery O(?:&#0*39;|&#x0*27;|&apos;)Example/i);
  assert.match(html, /caseload &lt; 50 &amp; &quot;cost&quot;<br\s*\/?>\s*Line 2 &gt; 10/i);
  assert.strictEqual(mail.replyTo?.email ?? mail.replyTo, VALID.email);
  const failing = createContactHandler({
    sendContactMail: async () => { throw new Error(TRANSPORT_ERROR); },
    now: () => FIXED_TIME,
  });
  assertUnavailable(await invoke(app, failing, VALID));
  let voidSends = 0;
  const voidTransport = createContactHandler({
    sendContactMail: async () => { voidSends += 1; },
    now: () => FIXED_TIME,
  });
  assert.strictEqual((await invoke(app, voidTransport, VALID)).status, 200);
  assert.strictEqual(voidSends, 1);
}

async function listenLoopback(t, app) {
  const server = http.createServer(app);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
  } catch (error) {
    if (!['EPERM', 'EACCES'].includes(error.code)) throw error;
    t.skip('loopback listen unavailable (' + error.code + '); in-memory contact tests still run');
    return null;
  }
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  return 'http://127.0.0.1:' + server.address().port + '/api/contact';
}

async function nativePost(url, data) {
  const response = await fetch(url, {
    method: 'POST', headers: { Connection: 'close', Host: 'www.caphegroup.org' },
    body: new URLSearchParams(data), signal: AbortSignal.timeout(5000),
  });
  return { status: response.status, body: await response.json() };
}

function registerTests() {
  test('contact header and search metadata explain CAPHE scope', assertContactHeader);
  test('contact form defaults to POST and exposes accessible guardrails', assertContactForm);
  test('contact links, decorative icons, cache versions, and privacy disclosures agree', assertContactLinksAndPrivacy);

  test('main.js preselects known topics and ignores unrecognized topic queries', async () => {
    for (const [query, expected] of [['methods', 'methods'], ['county-question', 'county-question'], ['unrecognized', '']]) {
      assert.strictEqual((await browser({ topic: query })).elements.subject.value, expected, query);
    }
  });
  test('main.js serializes the complete form and uses a safe success status', async () => {
    const fixture = await browser();
    fixture.elements.website.value = 'test-honeypot-value';
    await fixture.form.emit('submit');
    assert.strictEqual(fixture.requests.length, 1);
    const [request] = fixture.requests;
    assert.strictEqual(request.url, '/api/contact');
    assert.strictEqual(request.method, 'POST');
    assert.deepStrictEqual(request.json, { ...VALID, website: 'test-honeypot-value' });
    assert.deepStrictEqual(fixture.status.htmlWrites, []);
    assert.match(fixture.status.textContent, /received your message/i);
    assert.strictEqual(fixture.button.textContent, 'Ask CAPHE a question');
    assert.strictEqual(fixture.button.disabled, false);
    assert.strictEqual(fixture.resets(), 1);
  });
  for (const [statusCode, fetchError, expected] of [
    [400, false, /Enter a valid email address/i],
    [429, false, /too many messages.*15 minutes/i],
    [500, false, /could not be sent.*text is still in the form/i],
    [503, false, /could not be sent.*text is still in the form/i],
    [200, true, /could not be sent.*text is still in the form/i],
  ]) {
    test('main.js preserves contact drafts and uses textContent on ' + (fetchError ? 'network failure' : statusCode), async () => {
      const fixture = await browser({
        statusCode, fetchError,
        validation: statusCode === 400 ? { error: 'Enter a valid email address.', field: 'email' } : undefined,
      });
      await fixture.form.emit('submit');
      assert.strictEqual(fixture.resets(), 0);
      for (const [key, value] of Object.entries(VALID)) assert.strictEqual(fixture.elements[key].value, value, key);
      assert.strictEqual(fixture.button.textContent, 'Ask CAPHE a question');
      assert.strictEqual(fixture.button.disabled, false);
      assert.deepStrictEqual(fixture.status.htmlWrites, []);
      assert.match(fixture.status.textContent, expected);
      assert.doesNotMatch(fixture.status.textContent, /Private provider diagnostic|<img/i);
      if (statusCode === 400) assert.strictEqual(fixture.elements.email.getAttribute('aria-invalid'), 'true');
    });
  }
    test('main.js preserves contact drafts when a 200 response has an unreadable body', async () => {
      const fixture = await browser({ statusCode: 200, badJson200: true });
      await fixture.form.emit('submit');
      assert.strictEqual(fixture.resets(), 0);
      assert.match(fixture.status.textContent, /could not be sent.*text is still in the form/i);
    });
    test('Escape suppresses the focus-within dropdown and restores focus', async () => {
    const { dropdown, trigger } = await browser();
    await dropdown.emit('focusin', { target: trigger });
    assert.strictEqual(trigger.getAttribute('aria-expanded'), 'true');
    await dropdown.emit('keydown', { key: 'Escape' });
    assert.ok(trigger.focusCalled);
    assert.ok(dropdown.classList.contains('esc-closed'));
    assert.strictEqual(trigger.getAttribute('aria-expanded'), 'false');
    await dropdown.emit('mouseleave');
    assert.ok(dropdown.classList.contains('esc-closed'));
    assert.strictEqual(trigger.getAttribute('aria-expanded'), 'false');
    const css = H.read(path.join(H.ROOT, 'src/frontend/css/style.css'));
    assert.match(css, /\.nav-dropdown\.esc-closed\s+\.nav-dropdown-menu\s*\{[^}]*display\s*:\s*none/i);
    await dropdown.emit('focusout', { relatedTarget: null });
    assert.ok(!dropdown.classList.contains('esc-closed'), 'leaving the dropdown should clear Escape state');
    await dropdown.emit('focusin', { target: trigger });
    assert.strictEqual(trigger.getAttribute('aria-expanded'), 'true');
  });

  test('server.js can be imported without listeners or timers', assertSafeImport);
  test('contact middleware fails closed and preserves escaped organization data', assertTransportContract);
  test('escapeHtml escapes the five characters that can change HTML meaning', () => {
    const { escapeHtml } = contactServer();
    assert.match(escapeHtml('<>&"\''), /^&lt;&gt;&amp;&quot;(?:&#0*39;|&#x0*27;|&apos;)$/i);
  });
  test('contact validation rejects malformed input without attempting delivery', async () => {
    const { app, createContactHandler } = contactServer();
    let sent = 0;
    const handler = createContactHandler({
      now: () => FIXED_TIME, rateLimitMax: 100,
      sendContactMail: async () => { sent++; return { messageId: 'unexpected' }; },
    });
    for (const [label, payload] of [
      ['null payload', null], ['array payload', [VALID]], ['array name', { ...VALID, name: ['x'] }],
      ['numeric email', { ...VALID, email: 17 }], ['numeric message', { ...VALID, message: 123 }],
      ['null topic', { ...VALID, subject: null }], ['object organization', { ...VALID, organization: {} }],
      ['boolean website', { ...VALID, website: false }],
      ...['name', 'email', 'subject', 'message'].map(field => ['whitespace ' + field, { ...VALID, [field]: '   ' }]),
      ['invalid email', { ...VALID, email: 'not-an-address' }],
      ['email CRLF', { ...VALID, email: 'a@example.gov\r\nSynthetic: test' }],
      ['raw name CRLF', { ...VALID, name: '\r\nAvery' }],
      ['organization CRLF', { ...VALID, organization: 'County\r\nSynthetic' }],
      ['unknown subject', { ...VALID, subject: 'test-unknown' }],
      ['prototype subject', { ...VALID, subject: 'constructor' }],
      ['long name', { ...VALID, name: 'n'.repeat(121) }],
      ['long email', { ...VALID, email: 'e'.repeat(243) + '@example.gov' }],
      ['long organization', { ...VALID, organization: 'o'.repeat(201) }],
      ['long message', { ...VALID, message: 'm'.repeat(5001) }],
    ]) {
      assert.strictEqual((await invoke(app, handler, payload)).status, 400, label);
    }
    assert.strictEqual(sent, 0);
  });
  test('contact honeypot drops a bot submission without sending', async () => {
    const { app, createContactHandler } = contactServer();
    let sent = 0;
    const handler = createContactHandler({
      now: () => FIXED_TIME, sendContactMail: async () => { sent++; return { messageId: 'synthetic' }; },
    });
    const result = await invoke(app, handler, { ...VALID, website: 'https://example.test' });
    assert.ok([200, 400].includes(result.status), 'expected silent drop or rejection');
    assert.strictEqual(sent, 0);
    assert.strictEqual((await invoke(app, handler, VALID)).status, 200);
    assert.strictEqual(sent, 1);
  });
  test('contact limiter uses the rightmost forwarded IP and resets after 15 minutes', async () => {
    const { app, createContactHandler } = contactServer();
    let time = FIXED_TIME;
    let sent = 0;
    const handler = createContactHandler({
      now: () => time, sendContactMail: async () => { sent++; return { messageId: 'synthetic' }; },
    });
    for (let i = 0; i < 10; i++) {
      assert.strictEqual((await invoke(app, handler, VALID, '192.0.2.' + (i + 1) + ', 198.51.100.22')).status, 200, 'request ' + (i + 1));
    }
    time += WINDOW - 1200;
    const limited = await invoke(app, handler, VALID, '203.0.113.10, 198.51.100.22');
    assert.strictEqual(limited.status, 429);
    assert.match(limited.headers['retry-after'] || '', /^\d+$/);
    assert.strictEqual(Number(limited.headers['retry-after']), 2);
    assert.strictEqual(sent, 10);
    assert.strictEqual((await invoke(app, handler, VALID, '203.0.113.10, 198.51.100.99')).status, 200);
    time = FIXED_TIME + WINDOW;
    assert.strictEqual((await invoke(app, handler, VALID, '198.51.100.22')).status, 200);
  });
  test('contact limiter evicts the oldest live bucket at the 2,000-IP default cap', async () => {
    const { app, createContactHandler } = contactServer();
    const handler = createContactHandler({
      now: () => FIXED_TIME, rateLimitMax: 1, rateLimitWindowMs: WINDOW,
      sendContactMail: async () => ({ messageId: 'synthetic' }),
    });
    const ip = index => '10.10.' + Math.floor(index / 256) + '.' + (index % 256);
    for (let i = 0; i <= 2000; i++) {
      assert.strictEqual((await invoke(app, handler, VALID, ip(i))).status, 200, ip(i));
    }
    assert.strictEqual((await invoke(app, handler, VALID, ip(1))).status, 429, 'second-oldest bucket must remain');
    assert.strictEqual((await invoke(app, handler, VALID, ip(0))).status, 200, 'oldest bucket must have been evicted');
  });
  test('contact limiter honors an injected IP cap and rate window', async () => {
    const { app, createContactHandler } = contactServer();
    let time = FIXED_TIME;
    const handler = createContactHandler({
      now: () => time, rateLimitMax: 1, rateLimitWindowMs: 1500, maxTrackedIps: 2,
      sendContactMail: async () => ({ messageId: 'synthetic' }),
    });
    for (const ip of ['192.0.2.1', '192.0.2.2', '192.0.2.3']) {
      assert.strictEqual((await invoke(app, handler, VALID, ip)).status, 200);
    }
    assert.strictEqual((await invoke(app, handler, VALID, '192.0.2.2')).status, 429);
    assert.strictEqual((await invoke(app, handler, VALID, '192.0.2.1')).status, 200);
    time += 1500;
    assert.strictEqual((await invoke(app, handler, VALID, '192.0.2.3')).status, 200);
  });
  test('real contact route accepts native form POST and fails closed with no Brevo configuration', async t => {
    const { app } = contactServer();
    const url = await listenLoopback(t, app);
    if (!url) return;
    assertUnavailable(await nativePost(url, VALID));
    assert.strictEqual((await nativePost(url, { ...VALID, subject: 'unknown' })).status, 400);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Connection: 'close', Host: 'www.caphegroup.org' },
      body: JSON.stringify({ ...VALID, message: 'x'.repeat(33 * 1024) }),
      signal: AbortSignal.timeout(5000),
    });
    assert.strictEqual(response.status, 413);
    await response.text();
  });
  test('loopback native form sends the decoded organization through the injectable middleware', async t => {
    const { createContactHandler } = contactServer();
    const mails = [];
    const app = express();
    app.set('trust proxy', 1);
    app.use(express.urlencoded({ extended: false }));
    app.post('/api/contact', createContactHandler({
      now: () => FIXED_TIME,
      sendContactMail: async mail => { mails.push(mail); return { messageId: 'synthetic' }; },
    }));
    const url = await listenLoopback(t, app);
    if (!url) return;
    assert.strictEqual((await nativePost(url, { ...VALID, organization: 'A & B County' })).status, 200);
    assert.strictEqual(mails.length, 1);
    assert.match(mails[0].html ?? mails[0].htmlContent, /A &amp; B County/);
  });
}

if (require.main === module) registerTests();

module.exports = { assertTransportContract };
