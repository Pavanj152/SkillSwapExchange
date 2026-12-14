import { initNavbar, requirePageAuth } from '../auth.js';
import { apiRequest, showToast, escapeHtml, setLoading, refreshIcons, subscribeRealtime } from '../api.js';

await initNavbar({ basePrefix: '../', active: 'teacher' });
refreshIcons();
const user = await requirePageAuth(null, '../');

let selectedConceptId = null;
let selectedConceptSlug = null;
let currentStep = 1;
let builderQuestions = [];

function goToStep(step) {
  const stepNum = Number(step);
  if (stepNum > 1 && !selectedConceptId) {
    showToast('Complete Step 1 (Concept Details) first.', 'info');
    return;
  }
  currentStep = stepNum;
  document.querySelectorAll('#wizard-stepper [data-step]').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.step) === stepNum);
  });
  const stepForms = {
    1: document.getElementById('form-step-1'),
    2: document.getElementById('form-video'),
    3: document.getElementById('form-written'),
    4: document.getElementById('form-quiz')
  };
  Object.entries(stepForms).forEach(([k, el]) => {
    if (el) el.classList.toggle('hidden', Number(k) !== stepNum);
  });

  const titles = {
    1: 'Concept Details',
    2: 'Video Lesson',
    3: 'Written Guide',
    4: 'Quiz & Publish'
  };
  const heading = document.getElementById('wizard-heading');
  if (heading) {
    heading.textContent = selectedConceptId
      ? `Editing Concept — Step ${stepNum} of 4: ${titles[stepNum]}`
      : `Create & Publish Concept — Step ${stepNum} of 4: ${titles[stepNum]}`;
  }
}

if (user) {
  const isVerified = user.role === 'admin' || (user.role === 'teacher' && user.is_verified_teacher);
  const badge = document.getElementById('teacher-badge');
  const banner = document.getElementById('teacher-status-banner');

  if (isVerified) {
    badge.className = 'badge badge-success';
    badge.textContent = 'Verified Teacher';
    banner.textContent = 'You are verified to create unified Concepts (Video + Written + Quiz).';
    document.getElementById('studio-unlocked').classList.remove('hidden');
    loadStudioMetadata();
    loadTeacherAnalytics();
    loadTeacherConversations();
    builderQuestions = [createEmptyQuestion()];
    renderQuizBuilder();

    setInterval(() => {
      if (!document.hidden) loadTeacherAnalytics();
    }, 10000);
    window.addEventListener('focus', loadTeacherAnalytics);

    subscribeRealtime('concept_view', (ev) => {
      if (ev.teacherId === user.id || user.role === 'admin') loadTeacherAnalytics();
    });
    subscribeRealtime('teacher_analytics_update', (ev) => {
      if (ev.teacherId === user.id || user.role === 'admin') loadTeacherAnalytics();
    });
  } else {
    badge.className = 'badge badge-warning';
    badge.textContent = 'Verification Pending / Required';
    banner.textContent = 'Apply for teacher verification to unlock Content Studio.';
    document.getElementById('studio-locked').classList.remove('hidden');
  }

  initTabs();
  loadApplications();
}

function switchMainTab(tabName) {
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
  ['studio', 'analytics', 'messages', 'verification'].forEach(t => {
    document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== tabName);
  });
}

function initTabs() {
  document.querySelectorAll('[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.tab));
  });

  document.querySelectorAll('#wizard-stepper [data-step]').forEach(btn => {
    btn.addEventListener('click', () => goToStep(btn.dataset.step));
  });

  document.querySelectorAll('.wizard-back-btn, .wizard-skip-btn').forEach(btn => {
    btn.addEventListener('click', () => goToStep(btn.dataset.target));
  });

  document.getElementById('btn-new-concept-wizard')?.addEventListener('click', () => {
    selectedConceptId = null;
    selectedConceptSlug = null;
    document.getElementById('form-step-1').reset();
    document.getElementById('form-video').reset();
    document.getElementById('form-written').reset();
    builderQuestions = [createEmptyQuestion()];
    renderQuizBuilder();
    goToStep(1);
  });
}

async function loadStudioMetadata() {
  const [catData, skillData] = await Promise.all([
    apiRequest('/concepts/categories'),
    apiRequest('/concepts/skills')
  ]);

  const catSel = document.getElementById('c-cat');
  const skillSel = document.getElementById('c-skill');
  catSel.innerHTML = catData.categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  skillSel.innerHTML = skillData.skills.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
}

async function loadTeacherAnalytics() {
  try {
    const data = await apiRequest('/teacher/analytics');

    const list = document.getElementById('my-concepts-list');
    if (data.concepts.length === 0) {
      list.innerHTML = '<p>No concepts created yet. Complete Step 1 above to create your first concept!</p>';
    } else {
      list.innerHTML = data.concepts.map(c => `
        <div class="flex-between" style="padding:0.6rem 0; border-bottom:1px solid var(--color-border);">
          <div>
            <strong>${escapeHtml(c.title)}</strong>
            <div class="text-sm text-muted">
              <span class="badge ${c.approval_status === 'published' ? 'badge-success' : 'badge-warning'}">${escapeHtml(c.approval_status)}</span>
              · ${c.has_video ? 'Video ✓' : 'No Video'} · ${c.has_written ? 'Written ✓' : 'No Written'} · ${c.has_quiz ? 'Quiz ✓' : 'No Quiz'}
            </div>
          </div>
          <div class="flex-center">
            <button class="btn btn-secondary btn-sm edit-concept-btn" data-id="${c.id}" data-slug="${escapeHtml(c.slug)}" data-title="${escapeHtml(c.title)}">Edit in Wizard</button>
            <a href="../concept.html?slug=${encodeURIComponent(c.slug)}" class="btn btn-primary btn-sm">View</a>
          </div>
        </div>
      `).join('');

      list.querySelectorAll('.edit-concept-btn').forEach(btn => {
        btn.addEventListener('click', () => openConceptEditor(btn.dataset.id, btn.dataset.title, btn.dataset.slug));
      });
    }

    document.getElementById('teacher-kpis').innerHTML = `
      <div class="card kpi-card"><div class="kpi-label"><i data-lucide="book-open"></i><span>Concepts</span></div><div class="kpi-value">${data.totals.totalConcepts}</div></div>
      <div class="card kpi-card"><div class="kpi-label"><i data-lucide="eye"></i><span>Total Views</span></div><div class="kpi-value">${data.totals.totalViews}</div></div>
      <div class="card kpi-card"><div class="kpi-label"><i data-lucide="users"></i><span>Active Learners</span></div><div class="kpi-value">${data.totals.totalLearners}</div></div>
      <div class="card kpi-card"><div class="kpi-label"><i data-lucide="check-circle-2"></i><span>Completions</span></div><div class="kpi-value">${data.totals.totalCompletions}</div></div>
    `;
    refreshIcons();

    // Each Student Analysis Table
    const stuTable = document.getElementById('student-analytics-table');
    const students = data.studentAnalytics || [];
    if (students.length === 0) {
      stuTable.innerHTML = '<p>No student activity recorded on your concepts yet.</p>';
    } else {
      stuTable.innerHTML = `
        <table>
          <thead>
            <tr>
              <th>Student</th>
              <th>Concept</th>
              <th>Format</th>
              <th>Video</th>
              <th>Written</th>
              <th>Best Quiz</th>
              <th>Status</th>
              <th>Last Active</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${students.map(s => `
              <tr>
                <td>
                  <strong>${escapeHtml(s.student_name)}</strong>
                  <div class="text-sm text-muted">${escapeHtml(s.student_email)}</div>
                </td>
                <td>${escapeHtml(s.concept_title)}</td>
                <td><span class="badge badge-neutral">${escapeHtml(s.preferred_format)}</span></td>
                <td>${s.video_progress_percent || 0}%</td>
                <td>${s.written_completed ? '<span class="badge badge-success">Read</span>' : 'In progress'}</td>
                <td>${s.best_quiz_score_percent || 0}% ${s.quiz_passed ? '✓' : ''}</td>
                <td><span class="badge ${s.concept_status === 'completed' ? 'badge-success' : 'badge-primary'}">${escapeHtml(s.concept_status.replace('_', ' '))}</span></td>
                <td>${new Date(s.last_accessed_at).toLocaleDateString()}</td>
                <td>
                  <button class="btn btn-secondary btn-sm msg-student-btn" data-id="${s.student_id}" data-name="${escapeHtml(s.student_name)}">Message</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;

      stuTable.querySelectorAll('.msg-student-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          switchMainTab('messages');
          openTeacherChat(btn.dataset.id, btn.dataset.name);
        });
      });
    }

    // Per-Concept Engagement Table
    const cTable = document.getElementById('concept-analytics-table');
    if (data.concepts.length === 0) {
      cTable.innerHTML = '<p>No concepts yet.</p>';
    } else {
      cTable.innerHTML = `
        <table>
          <thead><tr><th>Concept</th><th>Learners</th><th>Completed</th><th>Avg Quiz</th><th>Views</th></tr></thead>
          <tbody>
            ${data.concepts.map(c => `
              <tr>
                <td>${escapeHtml(c.title)}</td>
                <td>${c.learners_count || 0}</td>
                <td>${c.completions_count || 0}</td>
                <td>${c.avg_quiz_score !== null ? `${c.avg_quiz_score}%` : '—'}</td>
                <td>${c.views_count || 0}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    }

    const fbEl = document.getElementById('teacher-feedback-list');
    fbEl.innerHTML = data.recentFeedback.length === 0
      ? '<p>No student reviews yet.</p>'
      : data.recentFeedback.map(r => `
        <div style="padding:0.6rem 0; border-bottom:1px solid var(--color-border);">
          <strong>${escapeHtml(r.student_name)}</strong> on <em>${escapeHtml(r.concept_title)}</em> · ${'★'.repeat(r.rating)}
          <p class="text-sm mt-1">${escapeHtml(r.review_text || '')}</p>
        </div>
      `).join('');
  } catch {}
}

function openConceptEditor(id, title, slug = null, step = 2) {
  selectedConceptId = id;
  selectedConceptSlug = slug;
  document.getElementById('c-title').value = title;
  document.getElementById('v-title').value = title;
  document.getElementById('w-title').value = title;
  document.getElementById('qz-title').value = `${title} Quiz`;
  if (builderQuestions.length === 0) {
    builderQuestions = [createEmptyQuestion()];
    renderQuizBuilder();
  }
  goToStep(step);
  document.getElementById('wizard-heading')?.scrollIntoView({ behavior: 'smooth' });
}

document.getElementById('form-step-1').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  setLoading(btn, true, 'Saving...');
  try {
    const payload = {
      category_id: document.getElementById('c-cat').value,
      skill_id: document.getElementById('c-skill').value,
      title: document.getElementById('c-title').value,
      summary: document.getElementById('c-summary').value,
      difficulty: document.getElementById('c-diff').value
    };

    let concept;
    if (selectedConceptId) {
      const res = await apiRequest(`/concepts/${selectedConceptId}`, { method: 'PUT', body: payload });
      concept = res.concept;
      showToast('Concept details updated! Moving to Step 2: Video.', 'success');
    } else {
      const res = await apiRequest('/concepts', { method: 'POST', body: { ...payload, approval_status: 'draft' } });
      concept = res.concept;
      showToast('Step 1 saved! Moving to Step 2: Video Lesson.', 'success');
    }

    await loadTeacherAnalytics();
    openConceptEditor(concept.id, concept.title, concept.slug, 2);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(btn, false);
  }
});

document.getElementById('form-video').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!selectedConceptId) return showToast('Complete Step 1 first.', 'error');
  const btn = e.target.querySelector('button[type="submit"]');
  setLoading(btn, true, 'Saving Video...');
  try {
    const fd = new FormData();
    fd.append('title', document.getElementById('v-title').value);
    const url = document.getElementById('v-url').value.trim();
    if (url) fd.append('video_url', url);
    const vFile = document.getElementById('v-file').files[0];
    if (vFile) fd.append('video', vFile);
    const cFile = document.getElementById('v-caption').files[0];
    if (cFile) fd.append('caption', cFile);

    await apiRequest(`/concepts/${selectedConceptId}/video`, { method: 'POST', body: fd, isFormData: true });
    showToast('Video saved! Moving to Step 3: Written Guide.', 'success');
    await loadTeacherAnalytics();
    goToStep(3);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(btn, false);
  }
});

document.getElementById('form-written').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!selectedConceptId) return showToast('Complete Step 1 first.', 'error');
  const btn = e.target.querySelector('button[type="submit"]');
  setLoading(btn, true, 'Saving Guide...');
  try {
    const fd = new FormData();
    fd.append('title', document.getElementById('w-title').value);
    fd.append('content_markdown', document.getElementById('w-markdown').value);
    fd.append('estimated_read_minutes', document.getElementById('w-read-mins').value);
    const nFile = document.getElementById('w-notes').files[0];
    if (nFile) fd.append('notes', nFile);

    await apiRequest(`/concepts/${selectedConceptId}/explanation`, { method: 'POST', body: fd, isFormData: true });
    showToast('Written guide saved! Moving to Step 4: Quiz & Publish.', 'success');
    await loadTeacherAnalytics();
    goToStep(4);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(btn, false);
  }
});

function createEmptyQuestion() {
  return {
    question_type: 'mcq',
    prompt: '',
    optionsRaw: 'Option A, Option B, Option C, Option D',
    correctRaw: 'Option A',
    explanation: '',
    marks: 2
  };
}

function renderQuizBuilder() {
  const container = document.getElementById('quiz-questions-builder');
  container.innerHTML = builderQuestions.map((q, idx) => `
    <div class="card mb-2" style="background: var(--color-surface-alt);">
      <div class="flex-between mb-1">
        <strong>Question ${idx + 1}</strong>
        <button type="button" class="btn btn-danger btn-sm remove-q-btn" data-idx="${idx}">Remove</button>
      </div>
      <div class="grid grid-2">
        <div class="form-group">
          <label>Type</label>
          <select class="form-control qb-type" data-idx="${idx}">
            <option value="mcq" ${q.question_type === 'mcq' ? 'selected' : ''}>MCQ</option>
            <option value="true_false" ${q.question_type === 'true_false' ? 'selected' : ''}>True / False</option>
            <option value="fill_blank" ${q.question_type === 'fill_blank' ? 'selected' : ''}>Fill in the Blank</option>
            <option value="short_answer" ${q.question_type === 'short_answer' ? 'selected' : ''}>Short Answer (Keywords)</option>
          </select>
        </div>
        <div class="form-group">
          <label>Marks</label>
          <input type="number" min="1" class="form-control qb-marks" data-idx="${idx}" value="${q.marks}" />
        </div>
      </div>
      <div class="form-group">
        <label>Prompt</label>
        <input type="text" class="form-control qb-prompt" data-idx="${idx}" value="${escapeHtml(q.prompt)}" required />
      </div>
      <div class="form-group">
        <label>Options (comma-separated for MCQ; ignored for Fill/Short)</label>
        <input type="text" class="form-control qb-options" data-idx="${idx}" value="${escapeHtml(q.optionsRaw)}" />
      </div>
      <div class="form-group">
        <label>Correct Answer (or comma-separated keywords for Short Answer)</label>
        <input type="text" class="form-control qb-correct" data-idx="${idx}" value="${escapeHtml(q.correctRaw)}" required />
      </div>
      <div class="form-group" style="margin-bottom:0;">
        <label>Explanation</label>
        <input type="text" class="form-control qb-exp" data-idx="${idx}" value="${escapeHtml(q.explanation)}" />
      </div>
    </div>
  `).join('');

  container.querySelectorAll('.qb-type').forEach(el => el.addEventListener('change', e => {
    builderQuestions[el.dataset.idx].question_type = e.target.value;
    if (e.target.value === 'true_false') {
      builderQuestions[el.dataset.idx].optionsRaw = 'True, False';
      builderQuestions[el.dataset.idx].correctRaw = 'True';
      renderQuizBuilder();
    }
  }));
  container.querySelectorAll('.qb-marks').forEach(el => el.addEventListener('input', e => builderQuestions[el.dataset.idx].marks = Number(e.target.value)));
  container.querySelectorAll('.qb-prompt').forEach(el => el.addEventListener('input', e => builderQuestions[el.dataset.idx].prompt = e.target.value));
  container.querySelectorAll('.qb-options').forEach(el => el.addEventListener('input', e => builderQuestions[el.dataset.idx].optionsRaw = e.target.value));
  container.querySelectorAll('.qb-correct').forEach(el => el.addEventListener('input', e => builderQuestions[el.dataset.idx].correctRaw = e.target.value));
  container.querySelectorAll('.qb-exp').forEach(el => el.addEventListener('input', e => builderQuestions[el.dataset.idx].explanation = e.target.value));
  container.querySelectorAll('.remove-q-btn').forEach(el => el.addEventListener('click', () => {
    builderQuestions.splice(Number(el.dataset.idx), 1);
    renderQuizBuilder();
  }));
}

document.getElementById('btn-add-question').addEventListener('click', () => {
  builderQuestions.push(createEmptyQuestion());
  renderQuizBuilder();
});

async function publishSelectedConcept() {
  await apiRequest(`/concepts/${selectedConceptId}`, {
    method: 'PUT',
    body: { approval_status: 'published' }
  });
  showToast('Concept published! It is now live on Home & Explore Concepts.', 'success');
  await loadTeacherAnalytics();
}

document.getElementById('btn-publish-no-quiz')?.addEventListener('click', async () => {
  if (!selectedConceptId) return showToast('Complete Step 1 first.', 'error');
  try {
    await publishSelectedConcept();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('form-quiz').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!selectedConceptId) return showToast('Complete Step 1 first.', 'error');
  const btn = e.target.querySelector('button[type="submit"]');
  setLoading(btn, true, 'Publishing...');
  const formattedQuestions = builderQuestions.map((q, idx) => {
    const opts = q.question_type === 'true_false'
      ? ['True', 'False']
      : (q.question_type === 'mcq' ? q.optionsRaw.split(',').map(s => s.trim()).filter(Boolean) : []);
    const correct = q.question_type === 'short_answer'
      ? { keywords: q.correctRaw.split(',').map(s => s.trim()).filter(Boolean) }
      : q.correctRaw.trim();
    return {
      question_type: q.question_type,
      prompt: q.prompt,
      options: opts,
      correct_answer: correct,
      explanation: q.explanation,
      marks: q.marks,
      order_index: idx + 1
    };
  });

  try {
    await apiRequest(`/quizzes/concept/${selectedConceptId}`, {
      method: 'POST',
      body: {
        title: document.getElementById('qz-title').value,
        time_limit_minutes: Number(document.getElementById('qz-time').value),
        passing_percentage: Number(document.getElementById('qz-pass').value),
        is_published: true,
        questions: formattedQuestions
      }
    });
    await publishSelectedConcept();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(btn, false);
  }
});

// Teacher Application
async function loadApplications() {
  try {
    const { applications } = await apiRequest('/teacher/application-status');
    const el = document.getElementById('applications-list');
    if (applications.length === 0) {
      el.innerHTML = '<p>No applications submitted yet.</p>';
      return;
    }
    el.innerHTML = applications.map(app => `
      <div class="card mb-2">
        <div class="flex-between mb-1">
          <strong>${escapeHtml(app.qualifications)}</strong>
          <span class="badge ${app.status === 'approved' ? 'badge-success' : app.status === 'rejected' ? 'badge-danger' : 'badge-warning'}">${escapeHtml(app.status)}</span>
        </div>
        <p class="text-sm">${escapeHtml(app.description)}</p>
        ${app.admin_feedback ? `<p class="text-sm mt-1"><strong>Admin Feedback:</strong> ${escapeHtml(app.admin_feedback)}</p>` : ''}
        ${(app.certificates || []).map(c => `
          <button class="btn btn-secondary btn-sm mt-1 view-own-cert-btn" data-id="${c.id}">View Uploaded Certificate (${escapeHtml(c.title)})</button>
        `).join('')}
      </div>
    `).join('');

    el.querySelectorAll('.view-own-cert-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const res = await apiRequest(`/teacher/certificates/${btn.dataset.id}/signed-url`);
          window.open(res.signedUrl, '_blank', 'noopener');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  } catch {}
}

document.getElementById('form-teacher-apply').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  setLoading(btn, true, 'Uploading...');
  try {
    const fd = new FormData();
    fd.append('contact_phone', document.getElementById('ta-phone').value);
    fd.append('qualifications', document.getElementById('ta-qual').value);
    fd.append('experience_years', document.getElementById('ta-exp').value);
    fd.append('description', document.getElementById('ta-desc').value);
    fd.append('certificate_title', document.getElementById('ta-cert-title').value);
    fd.append('issuing_authority', document.getElementById('ta-cert-auth').value);
    fd.append('certificate', document.getElementById('ta-cert-file').files[0]);

    const res = await apiRequest('/teacher/apply', { method: 'POST', body: fd, isFormData: true });
    showToast(res.message, 'success');
    e.target.reset();
    loadApplications();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(btn, false);
  }
});

let activeStudentPartnerId = null;

async function loadTeacherConversations() {
  const listEl = document.getElementById('teacher-conversations-list');
  if (!listEl) return;
  try {
    const { conversations } = await apiRequest('/interactions/messages/conversations');
    if (conversations.length === 0) {
      listEl.innerHTML = '<p>No student messages yet.</p>';
      return;
    }
    listEl.innerHTML = conversations.map(c => `
      <div class="flex-between" style="padding:0.6rem 0; border-bottom:1px solid var(--color-border);">
        <div>
          <strong>${escapeHtml(c.partner_name)}</strong>
          <div class="text-sm text-muted">${escapeHtml(c.last_message)}</div>
        </div>
        <button class="btn btn-secondary btn-sm open-tchat-btn" data-id="${c.partner_id}" data-name="${escapeHtml(c.partner_name)}">Open</button>
      </div>
    `).join('');

    listEl.querySelectorAll('.open-tchat-btn').forEach(btn => {
      btn.addEventListener('click', () => openTeacherChat(btn.dataset.id, btn.dataset.name));
    });
  } catch (err) {
    listEl.innerHTML = `<p>Could not load messages: ${escapeHtml(err.message)}</p>`;
  }
}

async function openTeacherChat(partnerId, partnerName) {
  activeStudentPartnerId = partnerId;
  document.getElementById('teacher-chat-partner').textContent = `Chat with ${partnerName}`;
  const msgBox = document.getElementById('teacher-chat-messages');
  try {
    const { messages } = await apiRequest(`/interactions/messages/${partnerId}`);
    if (messages.length === 0) {
      msgBox.innerHTML = '<p class="text-muted text-sm">No messages yet. Send the first message below!</p>';
    } else {
      msgBox.innerHTML = messages.map(m => `
        <div class="mb-1 text-sm">
          <strong>${escapeHtml(m.sender_name)}:</strong> ${escapeHtml(m.content)}
          <span class="text-muted" style="font-size:0.75rem; margin-left:0.4rem;">${new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      `).join('');
      msgBox.scrollTop = msgBox.scrollHeight;
    }
  } catch (err) {
    msgBox.innerHTML = `<p class="text-muted text-sm">${escapeHtml(err.message)}</p>`;
  }
}

document.getElementById('btn-refresh-msgs')?.addEventListener('click', loadTeacherConversations);

document.getElementById('form-teacher-chat-reply')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!activeStudentPartnerId) return showToast('Select a student conversation first.', 'info');
  const input = document.getElementById('teacher-chat-input');
  try {
    await apiRequest(`/interactions/messages/${activeStudentPartnerId}`, {
      method: 'POST',
      body: { content: input.value }
    });
    input.value = '';
    const partnerName = document.getElementById('teacher-chat-partner').textContent.replace('Chat with ', '');
    await openTeacherChat(activeStudentPartnerId, partnerName);
    loadTeacherConversations();
  } catch (err) {
    showToast(err.message, 'error');
  }
});
