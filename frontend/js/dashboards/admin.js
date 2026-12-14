import { initNavbar, requirePageAuth } from '../auth.js';
import { apiRequest, showToast, escapeHtml, refreshIcons } from '../api.js';

await initNavbar({ basePrefix: '../', active: 'admin' });
refreshIcons();
const user = await requirePageAuth(['admin'], '../');

if (user) {
  initTabs();
  loadAllAdminData();
}

function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      ['applications', 'concepts', 'users', 'catalog', 'logs'].forEach(t => {
        document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== btn.dataset.tab);
      });
    });
  });
}

async function loadAllAdminData() {
  await Promise.all([
    loadStats(),
    loadApplications(),
    loadConcepts(),
    loadUsers(),
    loadCategoriesForSkillForm(),
    loadLogs()
  ]);
}

async function loadStats() {
  const { stats } = await apiRequest('/admin/stats');
  document.getElementById('admin-stats').innerHTML = `
    <div class="card kpi-card"><div class="kpi-label"><i data-lucide="users"></i><span>Total Users</span></div><div class="kpi-value">${stats.totalUsers}</div></div>
    <div class="card kpi-card"><div class="kpi-label"><i data-lucide="shield-check"></i><span>Verified Teachers</span></div><div class="kpi-value">${stats.verifiedTeachers}</div></div>
    <div class="card kpi-card"><div class="kpi-label"><i data-lucide="book-open"></i><span>Published Concepts</span></div><div class="kpi-value">${stats.publishedConcepts} / ${stats.totalConcepts}</div></div>
    <div class="card kpi-card"><div class="kpi-label"><i data-lucide="alert-circle"></i><span>Pending Apps / Reports</span></div><div class="kpi-value">${stats.pendingApplications} / ${stats.openReports}</div></div>
  `;
  refreshIcons();
}

async function loadApplications() {
  const { applications } = await apiRequest('/admin/applications');
  const queue = document.getElementById('apps-queue');
  if (applications.length === 0) {
    queue.innerHTML = '<div class="card text-muted">No teacher applications found.</div>';
    return;
  }

  queue.innerHTML = applications.map(app => `
    <div class="card">
      <div class="flex-between mb-1">
        <div>
          <strong>${escapeHtml(app.full_name)}</strong> (${escapeHtml(app.email)})
          <div class="text-sm text-muted">${escapeHtml(app.college_name || '')} · ${escapeHtml(app.qualifications)} · ${app.experience_years} yrs exp</div>
        </div>
        <span class="badge ${app.status === 'approved' ? 'badge-success' : app.status === 'rejected' ? 'badge-danger' : 'badge-warning'}">${escapeHtml(app.status)}</span>
      </div>
      <p class="text-sm mb-2">${escapeHtml(app.description)}</p>
      <div class="flex-between" style="flex-wrap:wrap; gap:0.5rem;">
        <div>
          ${(app.certificates || []).map(c => `
            <button class="btn btn-secondary btn-sm preview-cert-btn" data-id="${c.id}" data-title="${escapeHtml(c.title)}">
              Preview Certificate (${escapeHtml(c.title)})
            </button>
          `).join('')}
        </div>
        <div class="flex-center">
          <input type="text" class="form-control feedback-input" id="fb-${app.id}" placeholder="Feedback (optional)" style="width:220px;" />
          <button class="btn btn-success btn-sm app-action-btn" data-id="${app.id}" data-status="approved">Approve</button>
          <button class="btn btn-secondary btn-sm app-action-btn" data-id="${app.id}" data-status="resubmission_requested">Resubmit</button>
          <button class="btn btn-danger btn-sm app-action-btn" data-id="${app.id}" data-status="rejected">Reject</button>
        </div>
      </div>
    </div>
  `).join('');

  queue.querySelectorAll('.preview-cert-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiRequest(`/admin/certificates/${btn.dataset.id}/signed-url`);
        const modal = document.getElementById('cert-modal');
        document.getElementById('cert-modal-title').textContent = `${btn.dataset.title} (Signed URL, expires in 5 min)`;
        const body = document.getElementById('cert-preview-body');
        if (res.mimeType === 'application/pdf') {
          body.innerHTML = `<iframe src="${res.signedUrl}" style="width:100%; height:480px; border:none;"></iframe>`;
        } else {
          body.innerHTML = `<img src="${res.signedUrl}" alt="Certificate" style="max-width:100%; border-radius:8px;" />`;
        }
        modal.classList.add('open');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  queue.querySelectorAll('.app-action-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const feedback = document.getElementById(`fb-${btn.dataset.id}`)?.value || '';
      try {
        const res = await apiRequest(`/admin/applications/${btn.dataset.id}`, {
          method: 'PUT',
          body: { status: btn.dataset.status, admin_feedback: feedback }
        });
        showToast(res.message, 'success');
        loadAllAdminData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

document.getElementById('btn-close-cert-modal').addEventListener('click', () => {
  document.getElementById('cert-modal').classList.remove('open');
});

async function loadConcepts() {
  const { concepts } = await apiRequest('/admin/concepts');
  document.getElementById('admin-concepts-table').innerHTML = `
    <table>
      <thead><tr><th>Title</th><th>Teacher</th><th>Skill</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>
        ${concepts.map(c => `
          <tr>
            <td><a href="../concept.html?slug=${encodeURIComponent(c.slug)}">${escapeHtml(c.title)}</a></td>
            <td>${escapeHtml(c.teacher_name)}</td>
            <td>${escapeHtml(c.skill_name)}</td>
            <td><span class="badge badge-neutral">${escapeHtml(c.approval_status)}</span></td>
            <td>
              <button class="btn btn-success btn-sm mod-concept-btn" data-id="${c.id}" data-status="published">Publish</button>
              <button class="btn btn-danger btn-sm mod-concept-btn" data-id="${c.id}" data-status="rejected">Reject</button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  document.querySelectorAll('.mod-concept-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiRequest(`/admin/concepts/${btn.dataset.id}/moderate`, {
          method: 'PUT',
          body: { approval_status: btn.dataset.status }
        });
        showToast(res.message, 'success');
        loadConcepts();
        loadStats();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function loadUsers() {
  const { users } = await apiRequest('/admin/users');
  document.getElementById('admin-users-table').innerHTML = `
    <table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Verified Teacher</th><th>Status</th><th>Action</th></tr></thead>
      <tbody>
        ${users.map(u => `
          <tr>
            <td>${escapeHtml(u.full_name)}</td>
            <td>${escapeHtml(u.email)}</td>
            <td>${escapeHtml(u.role)}</td>
            <td>${u.is_verified_teacher ? 'Yes' : 'No'}</td>
            <td><span class="badge ${u.account_status === 'active' ? 'badge-success' : 'badge-danger'}">${escapeHtml(u.account_status)}</span></td>
            <td>
              <button class="btn btn-secondary btn-sm toggle-ban-btn" data-id="${u.id}" data-next="${u.account_status === 'active' ? 'suspended' : 'active'}">
                ${u.account_status === 'active' ? 'Suspend' : 'Activate'}
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  document.querySelectorAll('.toggle-ban-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await apiRequest(`/admin/users/${btn.dataset.id}`, {
          method: 'PUT',
          body: { account_status: btn.dataset.next }
        });
        showToast('User status updated.', 'success');
        loadUsers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function loadCategoriesForSkillForm() {
  const { categories } = await apiRequest('/concepts/categories');
  document.getElementById('sk-cat').innerHTML = categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
}

document.getElementById('form-add-cat').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiRequest('/admin/categories', {
      method: 'POST',
      body: {
        name: document.getElementById('cat-name').value,
        description: document.getElementById('cat-desc').value
      }
    });
    showToast('Category added!', 'success');
    e.target.reset();
    loadCategoriesForSkillForm();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('form-add-skill').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiRequest('/admin/skills', {
      method: 'POST',
      body: {
        category_id: document.getElementById('sk-cat').value,
        name: document.getElementById('sk-name').value,
        description: document.getElementById('sk-desc').value
      }
    });
    showToast('Skill added!', 'success');
    e.target.reset();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

async function loadLogs() {
  const { logs } = await apiRequest('/admin/logs');
  document.getElementById('admin-logs-table').innerHTML = `
    <table>
      <thead><tr><th>Action</th><th>Table</th><th>Reason</th><th>Status</th><th>Date</th><th>Resolve</th></tr></thead>
      <tbody>
        ${logs.map(l => `
          <tr>
            <td><span class="badge badge-neutral">${escapeHtml(l.action_type)}</span></td>
            <td>${escapeHtml(l.target_table)}</td>
            <td>${escapeHtml(l.reason || '')}</td>
            <td>${escapeHtml(l.status)}</td>
            <td>${new Date(l.created_at).toLocaleString()}</td>
            <td>
              ${l.status === 'open' ? `<button class="btn btn-success btn-sm resolve-log-btn" data-id="${l.id}">Resolve</button>` : '—'}
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  document.querySelectorAll('.resolve-log-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await apiRequest(`/admin/reports/${btn.dataset.id}`, { method: 'PUT', body: { status: 'resolved' } });
      showToast('Report resolved.', 'success');
      loadLogs();
      loadStats();
    });
  });
}
