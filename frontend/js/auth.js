import { apiRequest, showToast, escapeHtml } from './api.js';

let cachedUser = null;

export async function getCurrentUser(forceRefresh = false) {
  if (cachedUser && !forceRefresh) return cachedUser;
  try {
    const data = await apiRequest('/auth/me');
    cachedUser = data.user;
    return cachedUser;
  } catch {
    cachedUser = null;
    return null;
  }
}

export async function requirePageAuth(allowedRoles = null, basePrefix = '') {
  const user = await getCurrentUser(true);
  if (!user) {
    window.location.href = `${basePrefix}auth.html`;
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    showToast('You do not have permission to view that page.', 'error');
    setTimeout(() => {
      window.location.href = `${basePrefix}dashboards/student.html`;
    }, 1000);
    return null;
  }
  return user;
}

export async function initNavbar({ basePrefix = '', active = '' } = {}) {
  const navRoot = document.getElementById('navbar-root');
  if (!navRoot) return null;

  const user = await getCurrentUser();

  let dashboardHref = `${basePrefix}dashboards/student.html`;
  if (user?.role === 'teacher') dashboardHref = `${basePrefix}dashboards/teacher.html`;
  if (user?.role === 'admin') dashboardHref = `${basePrefix}dashboards/admin.html`;

  navRoot.innerHTML = `
    <header class="navbar">
      <div class="container navbar-inner">
        <a href="${basePrefix}index.html" class="brand">
          <span class="brand-badge" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
              <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
            </svg>
          </span>
          <span>SkillSwap</span>
        </a>
        <nav class="nav-links" id="primary-nav" aria-label="Primary">
          <a href="${basePrefix}index.html" class="${active === 'home' ? 'active' : ''}">Home</a>
          <a href="${basePrefix}explore.html" class="${active === 'explore' ? 'active' : ''}">Explore Concepts</a>
          ${user ? `<a href="${basePrefix}dashboards/student.html" class="${active === 'student' ? 'active' : ''}">Student Hub</a>` : ''}
          ${user && (user.role === 'teacher' || user.role === 'student') ? `<a href="${basePrefix}dashboards/teacher.html" class="${active === 'teacher' ? 'active' : ''}">Teacher Studio</a>` : ''}
          ${user?.role === 'admin' ? `<a href="${basePrefix}dashboards/admin.html" class="${active === 'admin' ? 'active' : ''}">Admin Panel</a>` : ''}
        </nav>
        <div class="nav-actions">
          ${user ? `
            <a href="${dashboardHref}" class="btn btn-secondary btn-sm">
              ${escapeHtml(user.full_name.split(' ')[0])} (${escapeHtml(user.role)})
            </a>
            <button id="btn-logout" class="btn btn-primary btn-sm">Logout</button>
          ` : `
            <a href="${basePrefix}auth.html" class="btn btn-primary btn-sm">Login / Register</a>
          `}
          <button type="button" class="nav-toggle" id="nav-toggle-btn" aria-label="Toggle navigation" aria-expanded="false" aria-controls="primary-nav">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <line x1="3" y1="6" x2="21" y2="6"/>
              <line x1="3" y1="12" x2="21" y2="12"/>
              <line x1="3" y1="18" x2="21" y2="18"/>
            </svg>
          </button>
        </div>
      </div>
    </header>
  `;

  const toggleBtn = document.getElementById('nav-toggle-btn');
  const navLinks = document.getElementById('primary-nav');
  if (toggleBtn && navLinks) {
    toggleBtn.addEventListener('click', () => {
      const isOpen = navLinks.classList.toggle('open');
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
    });
  }

  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await apiRequest('/auth/logout', { method: 'POST' });
        cachedUser = null;
        showToast('Logged out.', 'success');
        window.location.href = `${basePrefix}index.html`;
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  return user;
}
