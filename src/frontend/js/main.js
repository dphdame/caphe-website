/**
 * CAPHE Website - Main JavaScript
 */

function isPeerChipAvailablePT(isoStr, nowDate = new Date()) {
  if (typeof isoStr !== 'string') return false;
  const m = isoStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(nowDate);
  const pt = {};
  for (const p of parts) {
    if (p.type !== 'literal') pt[p.type] = Number(p.value);
  }
  const targetKey = year * 10000 + month * 100 + day;
  const nowKey = pt.year * 10000 + pt.month * 100 + pt.day;
  if (nowKey < targetKey) return true;
  if (nowKey > targetKey) return false;
  const hour = pt.hour === 24 ? 0 : pt.hour;
  return hour < 13;
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    const mobileToggle = document.querySelector('.nav-mobile-toggle');
    const navLinks = document.querySelector('.nav-links');

    if (mobileToggle && navLinks) {
      mobileToggle.setAttribute('aria-expanded', 'false');
      mobileToggle.addEventListener('click', () => {
        const open = navLinks.classList.toggle('active');
        mobileToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }

    // Keyboard accessibility for nav dropdowns: reflect open state via aria-expanded
    // (the menu is revealed by CSS :focus-within; Escape suppresses via .esc-closed and restores focus).
    document.querySelectorAll('.nav-dropdown').forEach((dropdown) => {
      const trigger = dropdown.querySelector('.nav-link');
      const menu = dropdown.querySelector('.nav-dropdown-menu');
      if (!trigger || !menu) return;
      trigger.setAttribute('aria-haspopup', 'true');
      trigger.setAttribute('aria-expanded', 'false');
      dropdown.addEventListener('focusin', (e) => {
        if (dropdown.classList.contains('esc-closed')) {
          if (e && e.target === trigger) {
            trigger.setAttribute('aria-expanded', 'false');
            return;
          }
          dropdown.classList.remove('esc-closed');
        }
        trigger.setAttribute('aria-expanded', 'true');
      });
      dropdown.addEventListener('focusout', (e) => {
        if (!dropdown.contains(e.relatedTarget)) {
          dropdown.classList.remove('esc-closed');
          trigger.setAttribute('aria-expanded', 'false');
        }
      });
      dropdown.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          dropdown.classList.add('esc-closed');
          trigger.setAttribute('aria-expanded', 'false');
          trigger.focus();
          trigger.setAttribute('aria-expanded', 'false');
        }
      });
    });

    // Prune any passed Peer Review session date chips on public pages
    const peerChips = document.querySelectorAll('[data-peer-date]');
    if (peerChips && peerChips.length > 0) {
      Array.from(peerChips).forEach((chip) => {
        const iso = chip.getAttribute('data-peer-date') || '';
        if (iso && !isPeerChipAvailablePT(iso)) {
          if (typeof chip.remove === 'function') chip.remove();
          else if (chip.parentNode) chip.parentNode.removeChild(chip);
        }
      });
      const dateContainers = document.querySelectorAll('.peer-dates, .peer-chip-list');
      if (dateContainers && dateContainers.length > 0) {
        Array.from(dateContainers).forEach((container) => {
          const remaining = typeof container.querySelectorAll === 'function'
            ? container.querySelectorAll('[data-peer-date]')
            : [];
          if (!remaining || remaining.length === 0) {
            container.textContent = 'Next session dates are being scheduled. Email info@caphegroup.org.';
          }
        });
      }
    }

    // Pre-select contact topic from ?topic=<key>
    const subjectSelect = document.getElementById('subject');
    if (subjectSelect && typeof window !== 'undefined' && window.location && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      const requestedTopic = params.get('topic');
      if (requestedTopic) {
        const opts = Array.from(subjectSelect.options || subjectSelect.querySelectorAll('option') || []);
        if (opts.some(opt => opt.value === requestedTopic && opt.value !== '')) {
          subjectSelect.value = requestedTopic;
        }
      }
    }

    // Contact form handling
    const contactForm = document.getElementById('contact-form');
    if (contactForm) {
      contactForm.addEventListener('submit', handleContactSubmit);
      ['name', 'email', 'organization', 'subject', 'message'].forEach((fieldName) => {
        const el = getContactField(contactForm, fieldName);
        if (el && typeof el.addEventListener === 'function') {
          const clearInvalid = () => {
            if (typeof el.removeAttribute === 'function') el.removeAttribute('aria-invalid');
          };
          el.addEventListener('input', clearInvalid);
          el.addEventListener('change', clearInvalid);
        }
      });
    }

    // Listserv form handling
    const listservForm = document.getElementById('listserv-form');
    if (listservForm) {
      listservForm.addEventListener('submit', handleListservSubmit);
    }
  });
}

function getContactField(form, fieldName) {
  if (form.elements && typeof form.elements.namedItem === 'function') {
    const named = form.elements.namedItem(fieldName);
    if (named) return named;
  }
  if (form.elements && form.elements[fieldName]) {
    return form.elements[fieldName];
  }
  return form[fieldName] || null;
}

// Contact form submission
async function handleContactSubmit(e) {
  e.preventDefault();

  const form = e.currentTarget || e.target;
  const statusDiv = document.getElementById('form-status');
  const submitBtn = form.querySelector('button[type="submit"]');
  const originalLabel = submitBtn ? submitBtn.textContent : 'Send message';

  const trackedFields = ['name', 'email', 'organization', 'subject', 'message'];
  for (const fieldName of trackedFields) {
    const el = getContactField(form, fieldName);
    if (el && typeof el.removeAttribute === 'function') {
      el.removeAttribute('aria-invalid');
    }
  }

  const formData = {
    name: getContactField(form, 'name')?.value ?? '',
    email: getContactField(form, 'email')?.value ?? '',
    organization: getContactField(form, 'organization')?.value ?? '',
    subject: getContactField(form, 'subject')?.value ?? '',
    message: getContactField(form, 'message')?.value ?? '',
    website: getContactField(form, 'website')?.value ?? ''
  };

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';
  }

  try {
    const response = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData)
    });

    let result = null;
    let parsedJson = false;
    try {
      result = await response.json();
      parsedJson = result !== null && typeof result === 'object' && !Array.isArray(result);
    } catch (_) {
      result = null;
      parsedJson = false;
    }

    if (response.ok) {
      if (!parsedJson || result.success !== true) {
        if (statusDiv) {
          statusDiv.textContent = 'Your message could not be sent right now. Your text is still in the form. Please try again or email info@caphegroup.org.';
          statusDiv.classList.remove('hidden', 'status-success');
          statusDiv.classList.add('status-error');
        }
        return;
      }
      if (statusDiv) {
        statusDiv.textContent = 'Thank you. CAPHE received your message, and volunteers reply within 3 business days.';
        statusDiv.classList.remove('hidden', 'status-error');
        statusDiv.classList.add('status-success');
      }
      form.reset();
      return;
    }

    if (response.status === 400) {
      const safeError = typeof result.error === 'string' && result.error.trim()
        ? result.error.trim()
        : 'Please review the highlighted field and try again.';
      if (typeof result.field === 'string' && trackedFields.includes(result.field)) {
        const badField = getContactField(form, result.field);
        if (badField && typeof badField.setAttribute === 'function') {
          badField.setAttribute('aria-invalid', 'true');
        }
        if (badField && typeof badField.focus === 'function') {
          badField.focus();
        }
      }
      if (statusDiv) {
        statusDiv.textContent = safeError;
        statusDiv.classList.remove('hidden', 'status-success');
        statusDiv.classList.add('status-error');
      }
      return;
    }

    if (response.status === 429) {
      if (statusDiv) {
        statusDiv.textContent = 'Too many messages were sent from this connection. Please wait 15 minutes or email info@caphegroup.org. Your text is still in the form.';
        statusDiv.classList.remove('hidden', 'status-success');
        statusDiv.classList.add('status-error');
      }
      return;
    }

    if (statusDiv) {
      statusDiv.textContent = 'Your message could not be sent right now. Your text is still in the form. Please try again or email info@caphegroup.org.';
      statusDiv.classList.remove('hidden', 'status-success');
      statusDiv.classList.add('status-error');
    }
  } catch (_) {
    if (statusDiv) {
      statusDiv.textContent = 'Your message could not be sent right now. Your text is still in the form. Please try again or email info@caphegroup.org.';
      statusDiv.classList.remove('hidden', 'status-success');
      statusDiv.classList.add('status-error');
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  }
}

// Listserv form submission
async function handleListservSubmit(e) {
  e.preventDefault();

  const form = e.target;
  const statusDiv = document.getElementById('listserv-status');
  const submitBtn = form.querySelector('button[type="submit"]');
  const originalLabel = submitBtn ? submitBtn.textContent : 'Subscribe to Updates';

  const formData = {
    email: document.getElementById('listserv-email').value,
    firstName: document.getElementById('listserv-firstName').value,
    lastName: document.getElementById('listserv-lastName').value,
    organization: document.getElementById('listserv-organization').value
  };

  submitBtn.disabled = true;
  submitBtn.textContent = 'Subscribing...';

  try {
    const response = await fetch('/api/listserv/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData)
    });

    const result = await response.json();

    if (response.ok && result.success) {
      statusDiv.textContent = result.message || 'Successfully subscribed to CAPHE updates.';
      statusDiv.classList.remove('hidden');
      form.reset();
    } else {
      throw new Error(result.error || 'Failed to subscribe');
    }
  } catch (error) {
    statusDiv.textContent = `Error: ${error.message}`;
    statusDiv.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalLabel;
  }
}

// Utility: Format currency
function formatCurrency(value) {
  if (value >= 1e9) {
    return '$' + (value / 1e9).toFixed(1) + 'B';
  } else if (value >= 1e6) {
    return '$' + (value / 1e6).toFixed(1) + 'M';
  } else if (value >= 1e3) {
    return '$' + (value / 1e3).toFixed(0) + 'K';
  }
  return '$' + value.toLocaleString();
}

// Utility: Format number with commas
function formatNumber(value) {
  return value.toLocaleString();
}
