/**
 * CAPHE Website - Authentication
 * Uses Supabase for member authentication
 */

let SUPABASE_URL = (window.CAPHE_CONFIG && window.CAPHE_CONFIG.supabaseUrl) || '';
let SUPABASE_ANON_KEY = (window.CAPHE_CONFIG && window.CAPHE_CONFIG.supabaseAnonKey) || '';

let supabaseClient = null;
let configLoadPromise = null;

// Lazy-load /api/config.js once if not yet present, then populate the keys
async function ensureConfigLoaded() {
  if (window.CAPHE_CONFIG) {
    SUPABASE_URL = window.CAPHE_CONFIG.supabaseUrl || '';
    SUPABASE_ANON_KEY = window.CAPHE_CONFIG.supabaseAnonKey || '';
    return;
  }
  if (!configLoadPromise) {
    configLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/api/config.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load /api/config.js'));
      document.head.appendChild(s);
    }).catch((e) => {
      console.error('CAPHE config load failed:', e);
      configLoadPromise = null;
    });
  }
  await configLoadPromise;
  SUPABASE_URL = (window.CAPHE_CONFIG && window.CAPHE_CONFIG.supabaseUrl) || '';
  SUPABASE_ANON_KEY = (window.CAPHE_CONFIG && window.CAPHE_CONFIG.supabaseAnonKey) || '';
}

// Initialize Supabase client (singleton)
async function initSupabase() {
  if (supabaseClient) {
    return true;
  }
  await ensureConfigLoaded();
  if (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase) {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return true;
  }
  return false;
}

function safeRedirectTarget(rawRedirect, fallback = '/dashboard') {
  if (typeof rawRedirect === 'string' && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')) {
    return rawRedirect;
  }
  return fallback;
}

function setStatusMessage(el, message, colorVar) {
  if (!el) return;
  el.textContent = message;
  el.style.color = colorVar || '';
  el.classList.remove('hidden');
}

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('login-form');
  const forgotPassword = document.getElementById('forgot-password');

  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
  }

  if (forgotPassword) {
    forgotPassword.addEventListener('click', handleForgotPassword);
  }

  if (window.location.pathname === '/login') {
    checkAuth();
  }
});

// Check authentication status
async function checkAuth() {
  if (!await initSupabase()) {
    return null;
  }

  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session) {
      if (window.location.pathname === '/login') {
        const params = new URLSearchParams(window.location.search);
        window.location.href = safeRedirectTarget(params.get('redirect'), '/dashboard');
      }
      return session.user || null;
    }
  } catch (err) {
    console.error('Auth session check failed:', err);
  }
  return null;
}

// Handle login
async function handleLogin(e) {
  e.preventDefault();

  const form = e.target;
  const statusDiv = document.getElementById('login-status');
  const submitBtn = form.querySelector('button[type="submit"]');

  const email = form.email.value;
  const password = form.password.value;

  if (!await initSupabase()) {
    setStatusMessage(
      statusDiv,
      'Member login is not yet configured. Please contact info@caphegroup.org to join.',
      'var(--color-warning)'
    );
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Signing in...';

  try {
    const { error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    const params = new URLSearchParams(window.location.search);
    window.location.href = safeRedirectTarget(params.get('redirect'), '/dashboard');
  } catch (error) {
    console.error('Login error:', error);
    let msg = (error && error.message) ? String(error.message) : 'Sign-in failed.';
    if (msg === 'Failed to fetch' || msg.includes('fetch failed') || msg.includes('NetworkError')) {
      msg = 'Member login database is currently waking up or offline. Please try again in a couple of minutes or email info@caphegroup.org.';
    }
    setStatusMessage(statusDiv, msg, 'var(--color-error)');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign In';
  }
}

// Handle forgot password
async function handleForgotPassword(e) {
  e.preventDefault();

  const emailInput = document.getElementById('email');
  const email = emailInput ? emailInput.value.trim() : '';
  const statusDiv = document.getElementById('login-status');

  if (!email) {
    setStatusMessage(statusDiv, 'Please enter your email address above first.', 'var(--color-warning)');
    return;
  }

  if (!await initSupabase()) {
    setStatusMessage(statusDiv, 'Password reset is not configured. Please email info@caphegroup.org.', 'var(--color-warning)');
    return;
  }

  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + '/reset-password'
    });

    if (error) throw error;

    setStatusMessage(statusDiv, 'Password reset email sent! Check your inbox.', 'var(--color-success)');
  } catch (error) {
    let msg = (error && error.message) ? String(error.message) : 'Could not send reset email.';
    if (msg === 'Failed to fetch' || msg.includes('fetch failed') || msg.includes('NetworkError')) {
      msg = 'Member login database is currently waking up or offline. Please try again shortly or email info@caphegroup.org.';
    }
    setStatusMessage(statusDiv, msg, 'var(--color-error)');
  }
}

// Logout function (for use on dashboard and portal pages)
async function logout() {
  try {
    if (!supabaseClient) {
      await initSupabase();
    }
    if (supabaseClient) {
      await supabaseClient.auth.signOut();
    }
  } catch (error) {
    console.error('Logout error:', error);
  }
  window.location.href = '/login';
}

// Check session for protected pages (used by admin.js, dashboard.js)
async function checkSession() {
  if (!await initSupabase()) {
    return null;
  }

  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    return session || null;
  } catch (error) {
    console.error('Session check failed:', error);
    return null;
  }
}
