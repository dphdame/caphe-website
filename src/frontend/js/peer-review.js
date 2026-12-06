/**
 * CAPHE Website - Peer Review Page Logic
 */

const SHORT_MONTHS = Object.freeze([
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
]);

const PEER_REVIEW_CUTOFF_HOUR_PT = 13;

function parseIsoDateParts(isoStr) {
  if (typeof isoStr !== 'string') return null;
  const m = isoStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatIsoDateMonthDay(isoStr) {
  const raw = typeof isoStr === 'string' ? isoStr.trim() : '';
  const dateOnly = /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(raw) ? raw.slice(0, 10) : raw;
  const parts = parseIsoDateParts(dateOnly);
  if (!parts) return String(isoStr || '');
  return `${SHORT_MONTHS[parts.month - 1]} ${parts.day}`;
}

function getPacificCalendarParts(nowDate = new Date()) {
  const d = nowDate instanceof Date ? nowDate : new Date(nowDate);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(d);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute || 0
  };
}

function isPeerSessionAvailablePT(isoStr, nowDate = new Date()) {
  const target = parseIsoDateParts(isoStr);
  if (!target) return false;
  const pt = getPacificCalendarParts(nowDate);
  const targetKey = target.year * 10000 + target.month * 100 + target.day;
  const nowKey = pt.year * 10000 + pt.month * 100 + pt.day;
  if (nowKey < targetKey) return true;
  if (nowKey > targetKey) return false;
  return pt.hour < PEER_REVIEW_CUTOFF_HOUR_PT;
}

function pruneExpiredPeerReviewElements(root, nowDate = new Date()) {
  if (!root || typeof root.querySelectorAll !== 'function') {
    return { chipsRemaining: 0, primaryOptionsRemaining: 0, secondaryOptionsRemaining: 0 };
  }

  let chipsRemaining = 0;
  const chips = Array.from(root.querySelectorAll('[data-peer-date]'));
  for (const chip of chips) {
    const dateVal = chip.getAttribute('data-peer-date') || '';
    if (!isPeerSessionAvailablePT(dateVal, nowDate)) {
      if (typeof chip.remove === 'function') chip.remove();
      else if (chip.parentNode) chip.parentNode.removeChild(chip);
    } else {
      chipsRemaining += 1;
    }
  }

  function pruneSelect(selectEl) {
    if (!selectEl) return 0;
    let validCount = 0;
    const options = Array.from(selectEl.querySelectorAll('option'));
    for (const opt of options) {
      const val = (opt.getAttribute('value') ?? opt.value ?? '').trim();
      if (!val) continue;
      if (!isPeerSessionAvailablePT(val, nowDate)) {
        if (typeof opt.remove === 'function') opt.remove();
        else if (opt.parentNode) opt.parentNode.removeChild(opt);
      } else {
        validCount += 1;
      }
    }
    return validCount;
  }

  const select1 = typeof root.getElementById === 'function'
    ? root.getElementById('meeting-date')
    : root.querySelector('#meeting-date');
  const select2 = typeof root.getElementById === 'function'
    ? root.getElementById('meeting-date-2')
    : root.querySelector('#meeting-date-2');

  const primaryOptionsRemaining = pruneSelect(select1);
  const secondaryOptionsRemaining = pruneSelect(select2);

  if (select2 && secondaryOptionsRemaining <= 1) {
    if (typeof select2.removeAttribute === 'function') select2.removeAttribute('required');
    select2.required = false;
  }

  if (select1 && primaryOptionsRemaining === 0) {
    const form = (typeof root.getElementById === 'function' ? root.getElementById('peer-review-form') : null) ||
                 (typeof root.querySelector === 'function' ? root.querySelector('#peer-review-form') : null);
    const submitBtn = form && typeof form.querySelector === 'function'
      ? form.querySelector('button[type="submit"]')
      : (typeof root.querySelector === 'function' ? root.querySelector('button[type="submit"]') : null);
    if (submitBtn) {
      submitBtn.disabled = true;
      if (typeof submitBtn.setAttribute === 'function') submitBtn.setAttribute('disabled', 'disabled');
    }
    const statusEl = (typeof root.getElementById === 'function' ? root.getElementById('form-status') : null) ||
                     (typeof root.querySelector === 'function' ? root.querySelector('#form-status') : null);
    if (statusEl) {
      statusEl.textContent = 'Next session dates are being scheduled. Email info@caphegroup.org.';
      if (statusEl.classList && typeof statusEl.classList.remove === 'function') {
        statusEl.classList.remove('hidden');
      }
    }
  }

  return { chipsRemaining, primaryOptionsRemaining, secondaryOptionsRemaining };
}

function escapePeerHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', async () => {
    pruneExpiredPeerReviewElements(document);

    const logoutLink = document.getElementById('logout-link');
    if (logoutLink) {
      logoutLink.addEventListener('click', async (e) => {
        e.preventDefault();
        await logout();
      });
    }

    if (!await checkDashboardAuth()) {
      showSignInRequiredMessage();
      return;
    }

    const isProfessional = await checkProfessionalMember();
    if (!isProfessional) {
      showProfessionalOnlyMessage();
      return;
    }

    const form = document.getElementById('peer-review-form');
    if (form) {
      form.addEventListener('submit', handleSubmitRequest);
    }

    await loadMyRequests();
  });
}

// Check if user is a professional member
async function checkProfessionalMember() {
  try {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return false;

    const membershipTier = user.user_metadata?.membership_tier;
    return membershipTier === 'professional' || membershipTier === 'member';
  } catch (error) {
    console.error('Error checking membership:', error);
    return false;
  }
}

function showSignInRequiredMessage() {
  const formContainer = document.querySelector('.peer-review-form-container');
  if (formContainer) {
    formContainer.innerHTML = `
      <div class="card" style="text-align: center; padding: var(--space-2xl);">
        <h2 style="margin-bottom: var(--space-md);">Request a Peer Review Slot or Submit a Policy Question</h2>
        <p class="text-muted" style="max-width: 480px; margin: 0 auto var(--space-lg);">
          Monthly Peer Review meets on the last Wednesday of each month (12:00 – 1:00 PM PT). Public health leaders can submit a county policy question directly, and Economist Members can sign in to request an analysis presentation slot.
        </p>
        <div style="display: flex; gap: var(--space-md); justify-content: center; flex-wrap: wrap;">
          <a href="/contact?topic=county-question" class="btn btn-outline-dark">Submit a Policy Question</a>
          <a href="/login?redirect=/peer-review" class="btn btn-primary">Economist Sign In</a>
          <a href="/membership/professional" class="btn btn-outline-dark">Apply as Economist Member</a>
        </div>
      </div>
    `;
  }
}

// Show message for non-professional members
function showProfessionalOnlyMessage() {
  const formContainer = document.querySelector('.peer-review-form-container');
  if (formContainer) {
    formContainer.innerHTML = `
      <div class="card" style="text-align: center; padding: var(--space-2xl);">
        <img src="/assets/images/icons/icon-present.png" alt="" style="width: 64px; height: 64px; margin-bottom: var(--space-lg); opacity: 0.5;">
        <h2 style="margin-bottom: var(--space-md);">Submit a Policy Question or Apply as an Economist Member</h2>
        <p class="text-muted" style="max-width: 440px; margin: 0 auto var(--space-lg);">
          Public health leaders can submit a 10-minute county policy or budget question directly. Analysis presentation slots are open to Economist Members.
        </p>
        <div style="display: flex; gap: var(--space-md); justify-content: center; flex-wrap: wrap;">
          <a href="/contact?topic=county-question" class="btn btn-outline-dark">Submit a Policy Question</a>
          <a href="/membership/professional" class="btn btn-primary">Apply as Economist Member</a>
        </div>
      </div>
    `;
  }

  const infoContainer = document.querySelector('.peer-review-info');
  if (infoContainer) {
    infoContainer.innerHTML = `
      <div class="card">
        <h3>Peer Review Participation</h3>
        <ul style="list-style: disc; padding-left: var(--space-lg); margin-top: var(--space-md);">
          <li>Public health leaders submit 10-minute county policy and budget questions</li>
          <li>Economist Members present study designs and empirical models in progress</li>
          <li>Collaborative feedback from practitioners and economists across California</li>
        </ul>
      </div>
    `;
  }
}

// Check if user is authenticated
async function checkDashboardAuth() {
  if (!await initSupabase()) {
    return false;
  }

  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    return Boolean(session);
  } catch (err) {
    console.error('Peer review auth check failed:', err);
    return false;
  }
}

// Handle form submission
async function handleSubmitRequest(e) {
  e.preventDefault();

  const form = e.target;
  const statusDiv = document.getElementById('form-status');
  const submitBtn = form.querySelector('button[type="submit"]');
  const originalLabel = submitBtn ? submitBtn.textContent : 'Submit Request';

  const meetingDate = form.meeting_date.value;
  const meetingDate2 = form.meeting_date_2.value;
  const slotsRequested = parseInt(form.slots_requested.value, 10);
  const topic = form.topic.value;
  const description = form.description.value;

  if (!isPeerSessionAvailablePT(meetingDate) || (meetingDate2 && !isPeerSessionAvailablePT(meetingDate2))) {
    pruneExpiredPeerReviewElements(document);
    if (statusDiv) {
      statusDiv.textContent = 'One of your selected dates has passed. Please choose an upcoming session date.';
      statusDiv.classList.remove('hidden');
    }
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Submitting...';

  try {
    const { data: { user } } = await supabaseClient.auth.getUser();

    const { error } = await supabaseClient
      .from('peer_review_requests')
      .insert({
        user_id: user.id,
        meeting_date: meetingDate,
        meeting_date_2: meetingDate2 || null,
        slots_requested: slotsRequested,
        topic: topic,
        description: description,
        status: 'pending'
      });

    if (error) throw error;

    statusDiv.textContent = 'Request submitted. You will receive confirmation via email.';
    statusDiv.classList.remove('hidden');
    form.reset();

    await loadMyRequests();
  } catch (error) {
    statusDiv.textContent = error.message || 'Could not submit request. Please try again.';
    statusDiv.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalLabel;
  }
}

// Load user's peer review requests
async function loadMyRequests() {
  const container = document.getElementById('my-requests');
  if (!container) return;

  try {
    const { data: { user } } = await supabaseClient.auth.getUser();

    const { data: requests, error } = await supabaseClient
      .from('peer_review_requests')
      .select('*')
      .eq('user_id', user.id)
      .order('meeting_date', { ascending: true });

    if (error) throw error;

    if (requests && requests.length > 0) {
      container.innerHTML = requests.map(req => `
        <div class="request-item ${escapePeerHtml(req.status)}">
          <div class="request-date">
            ${escapePeerHtml(formatIsoDateMonthDay(req.meeting_date))}
          </div>
          <div class="request-details">
            <strong>${escapePeerHtml(req.topic)}</strong>
            <span class="request-status status-${escapePeerHtml(req.status)}">${escapePeerHtml(req.status)}</span>
          </div>
        </div>
      `).join('');
    } else {
      container.innerHTML = '<p class="text-muted">No pending requests</p>';
    }
  } catch (error) {
    console.log('Requests not loaded:', error.message);
    container.innerHTML = '<p class="text-muted">No pending requests</p>';
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    formatIsoDateMonthDay,
    isPeerSessionAvailablePT,
    pruneExpiredPeerReviewElements
  };
}
