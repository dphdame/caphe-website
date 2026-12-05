'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const JS_DIR = path.join(ROOT, 'src', 'frontend', 'js');
const PUBLIC = path.join(ROOT, 'public');

test('every initSupabase() call across frontend scripts is awaited and no script calls bare supabase.auth or supabase.from', () => {
  const scripts = ['auth.js', 'dashboard.js', 'documents.js', 'recordings.js', 'settings.js', 'peer-review.js'];
  for (const name of scripts) {
    const src = fs.readFileSync(path.join(JS_DIR, name), 'utf8');
    // Match calls like initSupabase() that are NOT function declarations and NOT preceded by await
    const unawaited = [...src.matchAll(/(?<!function\s)(?<!await\s)\binitSupabase\s*\(/g)];
    assert.strictEqual(unawaited.length, 0, `${name} has unawaited initSupabase() call(s)`);
    assert.doesNotMatch(src, /\bsupabase\s*\.\s*(?:auth|from)\b/,
      `${name} calls bare supabase.auth or supabase.from instead of supabaseClient`);
  }
});

test('auth.js awaits lazy /api/config.js load, reuses single client, blocks open redirects, and escapes error messages', async () => {
  const authSrc = fs.readFileSync(path.join(JS_DIR, 'auth.js'), 'utf8');
  let createCount = 0;
  let signInArgs = null;

  const fakeClient = {
    auth: {
      async getSession() {
        return { data: { session: null } };
      },
      async signInWithPassword(creds) {
        signInArgs = creds;
        throw new Error('<img src=x onerror=alert(1)>Invalid login credentials');
      },
      async resetPasswordForEmail() {
        return { error: null };
      },
      async signOut() {
        return { error: null };
      },
    },
  };

  const statusNode = {
    textContent: '',
    innerHTML: '',
    style: {},
    classList: { remove() {}, add() {} },
  };
  const submitBtn = { disabled: false, textContent: 'Sign In' };

  const sandbox = {
    console: { log() {}, error() {} },
    URLSearchParams,
    window: {
      CAPHE_CONFIG: null,
      location: { pathname: '/login', search: '?redirect=//evil.example', origin: 'https://www.caphegroup.org', href: '/login' },
      supabase: {
        createClient(url, key) {
          assert.strictEqual(url, 'https://example.supabase.co');
          assert.strictEqual(key, 'anon-key-123');
          createCount += 1;
          return fakeClient;
        },
      },
    },
    document: {
      addEventListener() {},
      getElementById(id) {
        if (id === 'login-status') return statusNode;
        if (id === 'email') return { value: 'member@example.org' };
        return null;
      },
      createElement(tag) {
        assert.strictEqual(tag, 'script');
        return { src: '', onload: null, onerror: null };
      },
      head: {
        appendChild(scriptEl) {
          // Simulate asynchronous script load populating window.CAPHE_CONFIG on a microtask
          Promise.resolve().then(() => {
            sandbox.window.CAPHE_CONFIG = {
              supabaseUrl: 'https://example.supabase.co',
              supabaseAnonKey: 'anon-key-123',
            };
            if (scriptEl.onload) scriptEl.onload();
          });
        },
      },
    },
  };
  sandbox.globalThis = sandbox.window;

  vm.runInNewContext(authSrc, sandbox);

  // 1. checkAuth awaits async config load without throwing null.auth error
  const user = await sandbox.checkAuth();
  assert.strictEqual(user, null);
  assert.strictEqual(createCount, 1, 'should create exactly one Supabase client');

  // 2. handleLogin reuses the same client and sets textContent (no raw HTML injection)
  await sandbox.handleLogin({
    preventDefault() {},
    target: {
      email: { value: 'member@example.org' },
      password: { value: 'wrong-pass' },
      querySelector: () => submitBtn,
    },
  });
  assert.deepStrictEqual({ ...signInArgs }, { email: 'member@example.org', password: 'wrong-pass' });
  assert.strictEqual(createCount, 1, 'handleLogin must reuse existing supabaseClient');
  assert.ok(statusNode.textContent.includes('Invalid login credentials'), 'error rendered via textContent');
  assert.ok(!statusNode.innerHTML.includes('<img'), 'must never inject unescaped HTML into innerHTML');

  // 3. Successful login with //evil.example falls back to /dashboard
  fakeClient.auth.signInWithPassword = async () => ({ data: { user: { id: 'u1' } }, error: null });
  await sandbox.handleLogin({
    preventDefault() {},
    target: {
      email: { value: 'member@example.org' },
      password: { value: 'good-pass' },
      querySelector: () => submitBtn,
    },
  });
  assert.strictEqual(sandbox.window.location.href, '/dashboard', 'protocol-relative redirect must fall back to /dashboard');
});

test('recordings.js and peer-review.js keep public pages accessible without forcing unauthenticated /login redirect', () => {
  const recordingsSrc = fs.readFileSync(path.join(JS_DIR, 'recordings.js'), 'utf8');
  const peerSrc = fs.readFileSync(path.join(JS_DIR, 'peer-review.js'), 'utf8');

  assert.doesNotMatch(recordingsSrc, /window\.location\.href\s*=\s*['"]\/login/,
    'recordings.js must not redirect public visitors away from /recordings');
  assert.doesNotMatch(peerSrc, /window\.location\.href\s*=\s*['"]\/login/,
    'peer-review.js must show an inline login/membership prompt instead of bouncing visitors off /peer-review');
  assert.match(peerSrc, /\/login\?redirect=\/peer-review/,
    'peer-review.js should offer a direct /login?redirect=/peer-review link');
});

test('auth-callback.html guards redirect target against open redirects and missing config', () => {
  const html = fs.readFileSync(path.join(PUBLIC, 'auth-callback.html'), 'utf8');
  assert.match(html, /startsWith\(['"]\/['"]\)\s*&&\s*!\w+\.startsWith\(['"]\/\/['"]\)/,
    'auth-callback.html must validate next parameter as a single-slash relative path');
});

test('server.js checkSupabaseHealth performs a real database query on profiles when supabaseAdmin is configured', () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'src/backend/server.js'), 'utf8');
  const fnMatch = serverSrc.match(/async function checkSupabaseHealth\s*\([\s\S]*?\n\}/);
  assert.ok(fnMatch, 'missing checkSupabaseHealth in server.js');
  assert.match(fnMatch[0], /supabaseAdmin[\s\S]*\.from\(['"]profiles['"]\)\s*\.select\(/,
    'checkSupabaseHealth must run a lightweight SQL query on profiles to prevent Supabase free-tier auto-pause');
});
