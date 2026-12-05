/**
 * CAPHE Website - Recordings Page Logic
 * Keeps public embedded webinars accessible to all visitors while loading
 * any additional member-portal recordings when signed in.
 */

document.addEventListener('DOMContentLoaded', async () => {
  // Always enable filter tabs for public visitors
  setupFilterTabs();

  const logoutLink = document.getElementById('logout-link');
  if (logoutLink) {
    logoutLink.addEventListener('click', async (e) => {
      e.preventDefault();
      await logout();
    });
  }

  if (await initSupabase()) {
    try {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (session) {
        await loadRecordings();
      }
    } catch (err) {
      console.log('Member recordings check skipped:', err.message);
    }
  }
});

// Set up filter tab clicks
function setupFilterTabs() {
  const tabs = document.querySelectorAll('.filter-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const filter = tab.dataset.filter;
      filterRecordings(filter);
    });
  });
}

// Load member recordings from database and append non-duplicate entries
async function loadRecordings() {
  try {
    const { data: recordings, error } = await supabaseClient
      .from('recordings')
      .select('*')
      .order('date', { ascending: false });

    if (error) throw error;

    if (recordings && recordings.length > 0) {
      renderRecordings(recordings);
    }
  } catch (error) {
    console.log('Recordings not loaded:', error.message);
  }
}

function escapeRecHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Render recordings grid (preserving existing static public webinars)
function renderRecordings(recordings) {
  const grid = document.getElementById('recordings-grid');
  if (!grid) return;

  const existingHtml = grid.innerHTML;
  const appended = recordings
    .filter(rec => {
      const ytId = getYouTubeId(rec.video_url);
      return !ytId || !existingHtml.includes(ytId);
    })
    .map(rec => {
      const ytId = escapeRecHtml(getYouTubeId(rec.video_url));
      const safeTitle = escapeRecHtml(rec.title);
      const safeDesc = escapeRecHtml(rec.description || '');
      const safeCat = escapeRecHtml(rec.category || 'webinar');
      const safeDate = rec.date
        ? new Date(rec.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
        : '';
      return `
        <div class="card recording-card" data-category="${safeCat}" data-video-url="${escapeRecHtml(rec.video_url)}" data-video-title="${safeTitle}">
          <div class="recording-thumbnail">
            <img src="https://img.youtube.com/vi/${ytId}/hqdefault.jpg" alt="${safeTitle}">
            <div class="play-overlay">&#9658;</div>
          </div>
          <div class="recording-info">
            <span class="recording-category">${safeCat}</span>
            <h3 class="recording-title">${safeTitle}</h3>
            <p class="recording-description">${safeDesc}</p>
            <div class="recording-meta">${escapeRecHtml(safeDate)}</div>
            <a href="#" class="btn btn-outline-dark mt-md js-watch-recording">Watch Recording</a>
          </div>
        </div>
      `;
    }).join('');

  if (appended) {
    grid.insertAdjacentHTML('beforeend', appended);
    grid.querySelectorAll('.js-watch-recording').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const card = btn.closest('.recording-card');
        if (card) {
          openRecording(card.dataset.videoUrl, card.dataset.videoTitle);
        }
      });
    });
  }
}

// Extract YouTube video ID from URL
function getYouTubeId(url) {
  if (!url) return '';
  const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\s]+)/);
  return match ? match[1] : '';
}

// Filter recordings by category
function filterRecordings(category) {
  const cards = document.querySelectorAll('.recording-card');
  cards.forEach(card => {
    const cardCat = card.dataset.category || 'webinar';
    if (category === 'all' || cardCat === category) {
      card.style.display = '';
    } else {
      card.style.display = 'none';
    }
  });
}

// Open recording in modal
function openRecording(videoUrl, title) {
  const youtubeId = getYouTubeId(videoUrl);
  if (youtubeId) {
    const modal = document.createElement('div');
    modal.className = 'video-modal';
    modal.innerHTML = `
      <div class="video-modal-overlay"></div>
      <div class="video-modal-content">
        <button class="video-modal-close" aria-label="Close video">&times;</button>
        <h3 class="video-modal-title"></h3>
        <div class="video-embed">
          <iframe src="https://www.youtube.com/embed/${encodeURIComponent(youtubeId)}?autoplay=1" frameborder="0" allowfullscreen allow="autoplay"></iframe>
        </div>
      </div>
    `;
    modal.querySelector('.video-modal-title').textContent = title || 'Recording';
    modal.querySelector('.video-modal-overlay').addEventListener('click', () => modal.remove());
    modal.querySelector('.video-modal-close').addEventListener('click', () => modal.remove());
    document.body.appendChild(modal);
  }
}
