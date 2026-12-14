import { initNavbar } from './auth.js';
import { apiRequest, showToast, escapeHtml, setLoading, refreshIcons, subscribeRealtime } from './api.js';

const user = await initNavbar({ active: 'explore' });
refreshIcons();

const params = new URLSearchParams(window.location.search);
const slugOrId = params.get('slug') || params.get('id');

if (!slugOrId) {
  showToast('No concept specified.', 'error');
  window.location.href = 'explore.html';
}

const workspace = document.getElementById('concept-workspace');
const videoEl = document.getElementById('lesson-video');
let currentConcept = null;
let currentProgress = null;
let isBookmarked = false;

async function syncProgress(payload) {
  if (!user || !currentConcept) return;
  try {
    const res = await apiRequest(`/progress/${currentConcept.id}`, {
      method: 'PUT',
      body: payload
    });
    currentProgress = res.progress;
    renderProgressUI();
  } catch {}
}

function renderProgressUI() {
  if (!currentProgress) return;
  const statusEl = document.getElementById('c-status');
  const barEl = document.getElementById('c-progress-bar');
  const vLabel = document.getElementById('v-progress-label');

  statusEl.textContent = currentProgress.concept_status.replace('_', ' ').toUpperCase();
  vLabel.textContent = `${currentProgress.video_progress_percent || 0}% watched`;

  let pct = 0;
  if (currentProgress.concept_status === 'completed') pct = 100;
  else {
    const vidPart = (currentProgress.video_progress_percent || 0) * 0.4;
    const textPart = (currentProgress.written_completed ? 40 : (currentProgress.written_scroll_percent || 0) * 0.4);
    const quizPart = currentProgress.quiz_passed ? 20 : 0;
    pct = Math.min(100, Math.round(vidPart + textPart + quizPart));
  }
  barEl.style.width = `${pct}%`;
}

function setMode(mode, persist = true) {
  workspace.className = `workspace mode-${mode}`;
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  if (persist) syncProgress({ preferred_format: mode });
}

document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode, true));
});

// Community Tabs
document.querySelectorAll('[data-ctab]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-ctab]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    ['comments', 'reviews', 'message', 'report'].forEach(t => {
      document.getElementById(`ctab-${t}`).classList.toggle('hidden', t !== btn.dataset.ctab);
    });
  });
});

async function loadConcept() {
  try {
    const data = await apiRequest(`/concepts/${encodeURIComponent(slugOrId)}`);
    currentConcept = data.concept;
    currentProgress = data.progress;
    isBookmarked = Boolean(data.bookmark);

    document.title = `${currentConcept.title} — SkillSwap`;
    document.getElementById('c-category').textContent = currentConcept.category_name;
    document.getElementById('c-skill').textContent = currentConcept.skill_name;
    document.getElementById('c-difficulty').textContent = currentConcept.difficulty;
    document.getElementById('c-title').textContent = currentConcept.title;
    document.getElementById('c-summary').textContent = currentConcept.summary || '';
    document.getElementById('c-teacher').innerHTML = `Taught by <strong>${escapeHtml(currentConcept.teacher_name)}</strong> ${currentConcept.is_verified_teacher ? '<span class="badge badge-success">✅ Verified Teacher</span>' : ''} · ⭐ ${Number(currentConcept.average_rating).toFixed(1)} (${currentConcept.ratings_count} reviews) · <span id="c-views-count">${currentConcept.views_count || 0}</span> views`;

    const quizBtn = document.getElementById('btn-take-quiz');
    if (data.quiz && data.quiz.is_published) {
      quizBtn.href = `quiz.html?conceptId=${currentConcept.id}`;
    } else {
      quizBtn.textContent = 'No Quiz Yet';
      quizBtn.classList.add('disabled');
      quizBtn.href = '#';
      quizBtn.addEventListener('click', (e) => {
        e.preventDefault();
        showToast('No quiz has been published for this concept yet.', 'info');
      });
    }

    // Video (Supports YouTube URLs AND direct MP4/WebM uploads)
    if (data.video) {
      document.getElementById('v-title').textContent = data.video.title;
      document.getElementById('v-desc').textContent = data.video.description || '';

      const extractYouTubeId = (rawUrl) => {
        try {
          const u = new URL(rawUrl);
          const host = u.hostname.replace(/^www\./, '');
          if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0];
          if (host.endsWith('youtube.com')) {
            if (u.searchParams.get('v')) return u.searchParams.get('v');
            const parts = u.pathname.split('/').filter(Boolean);
            if (['embed', 'shorts', 'live'].includes(parts[0]) && parts[1]) return parts[1];
          }
        } catch {}
        return null;
      };

      const ytId = extractYouTubeId(data.video.video_url);

      if (ytId) {
        document.getElementById('video-wrapper').innerHTML = `
          <div class="video-embed-frame">
            <iframe
              src="https://www.youtube.com/embed/${encodeURIComponent(ytId)}?rel=0"
              title="${escapeHtml(data.video.title)}"
              referrerpolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowfullscreen>
            </iframe>
          </div>
        `;
        const descEl = document.getElementById('v-desc');
        const controlsDiv = document.createElement('div');
        controlsDiv.className = 'flex-between mt-2';
        controlsDiv.innerHTML = `
          <button id="btn-mark-video-watched" class="btn btn-success btn-sm">
            <i data-lucide="check-circle-2"></i>
            <span>Mark Video as Watched</span>
          </button>
          <a href="https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}" target="_blank" rel="noopener" class="text-sm text-muted">Open on YouTube &rarr;</a>
        `;
        descEl.insertAdjacentElement('afterend', controlsDiv);
        document.getElementById('btn-mark-video-watched').addEventListener('click', async () => {
          if (!user) return showToast('Please sign in to save your progress.', 'info');
          await syncProgress({ video_progress_percent: 100, video_completed: true });
          showToast('Video marked as watched!', 'success');
        });
      } else {
        videoEl.src = data.video.video_url;
        if (data.video.captions?.length > 0) {
          document.getElementById('video-captions').src = data.video.captions[0].url;
        }
        if (currentProgress?.video_watched_seconds > 0) {
          videoEl.addEventListener('loadedmetadata', () => {
            if (currentProgress.video_watched_seconds < videoEl.duration) {
              videoEl.currentTime = currentProgress.video_watched_seconds;
            }
          }, { once: true });
        }
      }
    } else {
      document.getElementById('video-wrapper').innerHTML = '<div class="state-box">No video uploaded for this concept yet. Switch to Read Explanation.</div>';
    }

    // Written Explanation
    if (data.writtenExplanation) {
      const we = data.writtenExplanation;
      document.getElementById('w-title').textContent = we.title;
      document.getElementById('w-read-time').textContent = `${we.estimated_read_minutes} min read`;

      const rawHtml = window.marked ? window.marked.parse(we.content_markdown || '') : escapeHtml(we.content_markdown);
      document.getElementById('explanation-content').innerHTML = window.DOMPurify ? window.DOMPurify.sanitize(rawHtml) : rawHtml;

      const snippetsArea = document.getElementById('code-snippets-area');
      if (Array.isArray(we.code_snippets) && we.code_snippets.length > 0) {
        snippetsArea.innerHTML = we.code_snippets.map((snip, idx) => `
          <div class="code-snippet-box">
            <div class="code-snippet-header">
              <span>${escapeHtml(snip.title || snip.language || 'Code')}</span>
              <button class="btn btn-secondary btn-sm copy-code-btn" data-idx="${idx}">Copy</button>
            </div>
            <pre><code>${escapeHtml(snip.code)}</code></pre>
          </div>
        `).join('');
        snippetsArea.querySelectorAll('.copy-code-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            navigator.clipboard.writeText(we.code_snippets[btn.dataset.idx].code);
            showToast('Code copied to clipboard!', 'success');
          });
        });
      }

      const notesArea = document.getElementById('downloadable-notes');
      if (Array.isArray(we.downloadable_notes) && we.downloadable_notes.length > 0) {
        notesArea.innerHTML = `<h4 class="mb-1">Downloadable Notes</h4>` + we.downloadable_notes.map(n => `
          <a href="${escapeHtml(n.url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Download ${escapeHtml(n.title || 'Notes')}</a>
        `).join(' ');
      }
    } else {
      document.getElementById('explanation-content').innerHTML = '<div class="state-box">No written explanation added yet.</div>';
    }

    // Related Concepts
    if (data.relatedConcepts?.length > 0) {
      document.getElementById('related-section').classList.remove('hidden');
      document.getElementById('related-grid').innerHTML = data.relatedConcepts.map(rc => `
        <a href="concept.html?slug=${encodeURIComponent(rc.slug)}" class="card card-clickable">
          <strong>${escapeHtml(rc.title)}</strong>
          <div class="text-sm text-muted mt-1">${escapeHtml(rc.difficulty)} · ⭐ ${Number(rc.average_rating).toFixed(1)}</div>
        </a>
      `).join('');
    }

    updateBookmarkBtn();
    renderProgressUI();

    if (currentProgress?.preferred_format) {
      setMode(currentProgress.preferred_format, false);
    } else if (!data.video && data.writtenExplanation) {
      setMode('written', false);
    }

    refreshIcons();
    loadComments();
    loadReviews();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

let lastSync = 0;
videoEl.addEventListener('timeupdate', () => {
  const now = Date.now();
  if (now - lastSync > 10000 && videoEl.duration) {
    lastSync = now;
    const percent = Math.round((videoEl.currentTime / videoEl.duration) * 100);
    syncProgress({
      video_watched_seconds: Math.floor(videoEl.currentTime),
      video_progress_percent: percent,
      video_completed: percent >= 90
    });
  }
});

videoEl.addEventListener('ended', () => {
  syncProgress({
    video_watched_seconds: Math.floor(videoEl.duration || 0),
    video_progress_percent: 100,
    video_completed: true
  });
});

document.getElementById('btn-mark-read').addEventListener('click', async () => {
  if (!user) return showToast('Please sign in to save your progress.', 'info');
  await syncProgress({ written_scroll_percent: 100, written_completed: true });
  showToast('Written explanation marked as read!', 'success');
});

function updateBookmarkBtn() {
  const btn = document.getElementById('btn-bookmark');
  btn.innerHTML = `<i data-lucide="bookmark"></i><span>${isBookmarked ? 'Bookmarked' : 'Bookmark Concept'}</span>`;
  btn.classList.toggle('btn-primary', isBookmarked);
  btn.classList.toggle('btn-secondary', !isBookmarked);
  refreshIcons();
}

document.getElementById('btn-bookmark').addEventListener('click', async () => {
  if (!user) return showToast('Please sign in to bookmark concepts.', 'info');
  try {
    if (isBookmarked) {
      await apiRequest(`/progress/bookmarks/${currentConcept.id}`, { method: 'DELETE' });
      isBookmarked = false;
      showToast('Bookmark removed.', 'info');
    } else {
      await apiRequest(`/progress/bookmarks/${currentConcept.id}`, {
        method: 'POST',
        body: { saved_format: currentProgress?.preferred_format || 'written' }
      });
      isBookmarked = true;
      showToast('Concept bookmarked!', 'success');
    }
    updateBookmarkBtn();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

async function loadComments() {
  const list = document.getElementById('comments-list');
  const { comments } = await apiRequest(`/interactions/comments/${currentConcept.id}`);
  if (comments.length === 0) {
    list.innerHTML = '<div class="state-box text-sm">No comments or questions yet. Start the discussion.</div>';
    return;
  }
  list.innerHTML = comments.map(c => `
    <div class="list-row">
      <div class="flex-between">
        <div class="flex-center flex-wrap">
          <strong>${escapeHtml(c.full_name)}</strong>
          ${c.is_verified_teacher ? '<span class="badge badge-success">✅ Teacher</span>' : ''}
          <span class="badge badge-neutral">${escapeHtml(c.type)}</span>
          ${c.is_resolved ? '<span class="badge badge-success">Resolved</span>' : ''}
        </div>
        <span class="text-sm text-muted">${new Date(c.created_at).toLocaleDateString()}</span>
      </div>
      <p class="mt-1">${escapeHtml(c.body)}</p>
    </div>
  `).join('');
  refreshIcons();
}

document.getElementById('form-comment').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!user) return showToast('Please sign in to post.', 'info');
  const btn = e.target.querySelector('button[type="submit"]');
  setLoading(btn, true, 'Posting...');
  try {
    await apiRequest(`/interactions/comments/${currentConcept.id}`, {
      method: 'POST',
      body: {
        type: document.getElementById('comment-type').value,
        body: document.getElementById('comment-body').value
      }
    });
    document.getElementById('comment-body').value = '';
    showToast('Posted!', 'success');
    loadComments();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(btn, false);
  }
});

async function loadReviews() {
  const list = document.getElementById('reviews-list');
  const { reviews } = await apiRequest(`/interactions/reviews/${currentConcept.id}`);
  if (reviews.length === 0) {
    list.innerHTML = '<div class="state-box text-sm">No reviews yet.</div>';
    return;
  }
  list.innerHTML = reviews.map(r => `
    <div class="list-row">
      <div class="flex-between">
        <strong>${escapeHtml(r.full_name)} · ⭐ ${r.rating} / 5</strong>
        <span class="text-sm text-muted">${new Date(r.created_at).toLocaleDateString()}</span>
      </div>
      <p class="mt-1 text-sm">${escapeHtml(r.review_text || '')}</p>
    </div>
  `).join('');
  refreshIcons();
}

document.getElementById('form-review').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!user) return showToast('Please sign in to submit a review.', 'info');
  try {
    await apiRequest(`/interactions/reviews/${currentConcept.id}`, {
      method: 'POST',
      body: {
        rating: Number(document.getElementById('review-rating').value),
        review_text: document.getElementById('review-text').value
      }
    });
    showToast('Review saved!', 'success');
    loadReviews();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('form-message-teacher').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!user) return showToast('Please sign in to message the teacher.', 'info');
  try {
    await apiRequest(`/interactions/messages/${currentConcept.teacher_id}`, {
      method: 'POST',
      body: {
        concept_id: currentConcept.id,
        content: document.getElementById('msg-teacher-body').value
      }
    });
    document.getElementById('msg-teacher-body').value = '';
    showToast('Message sent to teacher!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('form-report').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!user) return showToast('Please sign in to report content.', 'info');
  try {
    await apiRequest('/interactions/reports', {
      method: 'POST',
      body: {
        target_table: 'concepts',
        target_id: currentConcept.id,
        reason: document.getElementById('report-reason').value
      }
    });
    document.getElementById('report-reason').value = '';
    showToast('Report submitted to moderators.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

loadConcept();

subscribeRealtime('concept_view', (ev) => {
  if (currentConcept && ev.conceptId === currentConcept.id) {
    const el = document.getElementById('c-views-count');
    if (el) el.textContent = ev.views_count;
  }
});
