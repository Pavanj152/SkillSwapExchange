import { initNavbar, requirePageAuth } from '../auth.js';
import { apiRequest, showToast, escapeHtml, setLoading, refreshIcons, subscribeRealtime } from '../api.js';

await initNavbar({ basePrefix: '../', active: 'student' });
refreshIcons();
const user = await requirePageAuth(null, '../');

if (user) {
  document.getElementById('welcome-name').textContent = `Welcome, ${user.full_name}`;
  document.getElementById('welcome-meta').textContent = `${user.college_name || 'SkillSwap Member'} · ${user.department || 'Student'} · ${user.email}`;
  document.getElementById('streak-count').textContent = user.streak_count || 0;

  document.getElementById('p-name').value = user.full_name || '';
  document.getElementById('p-college').value = user.college_name || '';
  document.getElementById('p-dept').value = user.department || '';
  document.getElementById('p-bio').value = user.bio || '';

  initTabs();
  loadDashboard();
  loadNotificationsAndMessages();

  setInterval(() => {
    if (!document.hidden) {
      loadDashboard();
      loadNotificationsAndMessages();
    }
  }, 15000);
  window.addEventListener('focus', () => {
    loadDashboard();
    loadNotificationsAndMessages();
  });

  subscribeRealtime('streak_update', (ev) => {
    if (ev.userId === user.id) {
      document.getElementById('streak-count').textContent = ev.streak_count;
      loadDashboard();
    }
  });
}

function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      ['overview', 'certificates', 'messages', 'profile'].forEach(t => {
        document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== btn.dataset.tab);
      });
    });
  });
}

let quizChartInstance = null;

async function loadDashboard() {
  try {
    const [dash, recData] = await Promise.all([
      apiRequest('/progress/dashboard'),
      apiRequest('/concepts/recommendations')
    ]);

    if (dash.streak_count !== undefined) {
      document.getElementById('streak-count').textContent = dash.streak_count;
    }

    // Recent Progress
    const recentEl = document.getElementById('recent-list');
    if (dash.recentProgress.length === 0) {
      recentEl.innerHTML = '<p>No concepts started yet. <a href="../explore.html">Explore concepts</a>!</p>';
    } else {
      recentEl.innerHTML = dash.recentProgress.map(lp => `
        <div style="border-bottom:1px solid var(--color-border); padding:0.6rem 0;">
          <div class="flex-between">
            <a href="../concept.html?slug=${encodeURIComponent(lp.slug)}"><strong>${escapeHtml(lp.title)}</strong></a>
            <span class="badge ${lp.concept_status === 'completed' ? 'badge-success' : 'badge-primary'}">${lp.concept_status.replace('_', ' ')}</span>
          </div>
          <div class="text-sm text-muted">Video: ${lp.video_progress_percent}% · Quiz: ${lp.best_quiz_score_percent}%</div>
        </div>
      `).join('');
    }

    // Quiz Chart
    const ctx = document.getElementById('quiz-chart');
    if (window.Chart && dash.quizHistory.length > 0) {
      const reversed = [...dash.quizHistory].reverse();
      if (quizChartInstance) {
        quizChartInstance.destroy();
      }
      quizChartInstance = new window.Chart(ctx, {
        type: 'line',
        data: {
          labels: reversed.map(q => q.concept_title.slice(0, 16)),
          datasets: [{
            label: 'Quiz Score (%)',
            data: reversed.map(q => Number(q.percentage)),
            borderColor: '#4F6B55',
            backgroundColor: 'rgba(79, 107, 85, 0.14)',
            fill: true,
            tension: 0.3
          }]
        },
        options: { scales: { y: { min: 0, max: 100 } } }
      });
    }

    // Recommendations
    const recEl = document.getElementById('recommended-list');
    recEl.innerHTML = recData.recommendations.length === 0
      ? '<p>You are all caught up!</p>'
      : recData.recommendations.map(c => `
        <div style="border-bottom:1px solid var(--color-border); padding:0.55rem 0;">
          <a href="../concept.html?slug=${encodeURIComponent(c.slug)}"><strong>${escapeHtml(c.title)}</strong></a>
          <div class="text-sm text-muted">${escapeHtml(c.skill_name)} · ${escapeHtml(c.difficulty)}</div>
        </div>
      `).join('');

    // Bookmarks
    const bmEl = document.getElementById('bookmarks-list');
    bmEl.innerHTML = dash.bookmarks.length === 0
      ? '<p>No bookmarks yet.</p>'
      : dash.bookmarks.map(b => `
        <div class="flex-between" style="border-bottom:1px solid var(--color-border); padding:0.55rem 0;">
          <a href="../concept.html?slug=${encodeURIComponent(b.slug)}"><strong>${escapeHtml(b.title)}</strong></a>
          <span class="badge badge-neutral">${escapeHtml(b.saved_format)}</span>
        </div>
      `).join('');

    // Skill Tracks & Claim Certificate
    const trackEl = document.getElementById('skill-tracks-list');
    trackEl.innerHTML = dash.skillTracks.length === 0
      ? '<p class="text-muted text-sm">Start learning concepts in a skill to unlock track certificates.</p>'
      : dash.skillTracks.map(st => {
        const pct = Math.round((Number(st.completed_concepts) / Math.max(1, Number(st.total_concepts))) * 100);
        const eligible = Number(st.completed_concepts) >= Number(st.total_concepts);
        return `
          <div class="card">
            <div class="flex-between mb-1">
              <strong>${escapeHtml(st.skill_name)}</strong>
              <span class="text-sm">${st.completed_concepts}/${st.total_concepts} completed</span>
            </div>
            <div class="progress-track mb-2"><div class="progress-fill" style="width:${pct}%"></div></div>
            ${eligible ? `<button class="btn btn-success btn-sm claim-cert-btn" data-skill="${st.skill_id}">Claim Certificate</button>` : ''}
          </div>
        `;
      }).join('');

    trackEl.querySelectorAll('.claim-cert-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const res = await apiRequest(`/progress/certificates/claim/${btn.dataset.skill}`, { method: 'POST' });
          showToast(res.message, 'success');
          loadDashboard();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Earned Certificates
    const certsEl = document.getElementById('certs-list');
    certsEl.innerHTML = dash.certificates.length === 0
      ? '<p>No course-completion certificates yet.</p>'
      : dash.certificates.map(cert => `
        <div class="flex-between" style="border-bottom:1px solid var(--color-border); padding:0.65rem 0;">
          <div>
            <strong>${escapeHtml(cert.title)}</strong>
            <div class="text-sm text-muted">Code: <code>${escapeHtml(cert.verification_code)}</code></div>
          </div>
          <button class="btn btn-primary btn-sm download-cert-btn" data-id="${cert.id}" data-code="${escapeHtml(cert.verification_code)}">Download PDF</button>
        </div>
      `).join('');

    certsEl.querySelectorAll('.download-cert-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const blob = await apiRequest(`/progress/certificates/${btn.dataset.id}/download`);
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `SkillSwap-Certificate-${btn.dataset.code}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Badges
    const badgesEl = document.getElementById('badges-list');
    badgesEl.innerHTML = dash.achievements.length === 0
      ? '<p>No badges earned yet.</p>'
      : dash.achievements.map(a => `
        <div class="list-row">
          <span class="badge badge-success">🏆 ${escapeHtml(a.title)}</span>
          <p class="text-sm text-muted mt-1">${escapeHtml(a.description || '')}</p>
        </div>
      `).join('');
    refreshIcons();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

let activePartnerId = null;

async function loadNotificationsAndMessages() {
  try {
    const [notifData, convoData] = await Promise.all([
      apiRequest('/interactions/notifications'),
      apiRequest('/interactions/messages/conversations')
    ]);

    const notifEl = document.getElementById('notifications-list');
    notifEl.innerHTML = notifData.notifications.length === 0
      ? '<p>No notifications.</p>'
      : notifData.notifications.map(n => `
        <div style="padding:0.5rem 0; border-bottom:1px solid var(--color-border); opacity:${n.is_read ? 0.65 : 1};">
          <strong>${escapeHtml(n.title)}</strong>
          <p class="text-sm">${escapeHtml(n.message)}</p>
        </div>
      `).join('');

    const convoEl = document.getElementById('conversations-list');
    convoEl.innerHTML = convoData.conversations.length === 0
      ? '<p>No messages yet.</p>'
      : convoData.conversations.map(c => `
        <div class="flex-between" style="padding:0.5rem 0; border-bottom:1px solid var(--color-border);">
          <div>
            <strong>${escapeHtml(c.partner_name)}</strong>
            <div class="text-sm text-muted">${escapeHtml(c.last_message)}</div>
          </div>
          <button class="btn btn-secondary btn-sm open-chat-btn" data-id="${c.partner_id}" data-name="${escapeHtml(c.partner_name)}">Open</button>
        </div>
      `).join('');

    convoEl.querySelectorAll('.open-chat-btn').forEach(btn => {
      btn.addEventListener('click', () => openChat(btn.dataset.id, btn.dataset.name));
    });
  } catch {}
}

async function openChat(partnerId, partnerName) {
  activePartnerId = partnerId;
  document.getElementById('chat-box').classList.remove('hidden');
  document.getElementById('chat-partner-name').textContent = `Chat with ${partnerName}`;
  const { messages } = await apiRequest(`/interactions/messages/${partnerId}`);
  const msgBox = document.getElementById('chat-messages');
  msgBox.innerHTML = messages.map(m => `
    <div class="mb-1 text-sm">
      <strong>${escapeHtml(m.sender_name)}:</strong> ${escapeHtml(m.content)}
    </div>
  `).join('');
  msgBox.scrollTop = msgBox.scrollHeight;
}

document.getElementById('form-chat-reply').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!activePartnerId) return;
  const input = document.getElementById('chat-reply-input');
  await apiRequest(`/interactions/messages/${activePartnerId}`, {
    method: 'POST',
    body: { content: input.value }
  });
  input.value = '';
  openChat(activePartnerId, document.getElementById('chat-partner-name').textContent.replace('Chat with ', ''));
});

document.getElementById('btn-read-all').addEventListener('click', async () => {
  await apiRequest('/interactions/notifications/read-all', { method: 'PUT' });
  showToast('All notifications marked as read.', 'success');
  loadNotificationsAndMessages();
});

document.getElementById('form-profile').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  setLoading(btn, true, 'Saving...');
  try {
    await apiRequest('/auth/me', {
      method: 'PUT',
      body: {
        full_name: document.getElementById('p-name').value,
        college_name: document.getElementById('p-college').value,
        department: document.getElementById('p-dept').value,
        bio: document.getElementById('p-bio').value
      }
    });
    showToast('Profile updated!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(btn, false);
  }
});
