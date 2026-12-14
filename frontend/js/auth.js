import { apiRequest, showToast, escapeHtml, refreshIcons } from './api.js';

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
          <img src="${basePrefix}assets/logo.png" alt="SkillSwap logo" class="brand-logo" />
          <span class="brand-text">
            <span class="brand-title">SkillSwap</span>
            <span class="brand-subtitle">STUDENT SKILL EXCHANGE</span>
          </span>
        </a>
        <nav class="nav-links" id="primary-nav" aria-label="Primary">
          <a href="${basePrefix}index.html" class="${active === 'home' ? 'active' : ''}">
            <i data-lucide="home"></i><span>Home</span>
          </a>
          <a href="${basePrefix}explore.html" class="${active === 'explore' ? 'active' : ''}">
            <i data-lucide="compass"></i><span>Explore Concepts</span>
          </a>
          ${user ? `
            <a href="${basePrefix}dashboards/student.html" class="${active === 'student' ? 'active' : ''}">
              <i data-lucide="graduation-cap"></i><span>Student Hub</span>
            </a>
          ` : ''}
          ${user && (user.role === 'teacher' || user.role === 'student') ? `
            <a href="${basePrefix}dashboards/teacher.html" class="${active === 'teacher' ? 'active' : ''}">
              <i data-lucide="book-open-check"></i><span>Teacher Studio</span>
            </a>
          ` : ''}
          ${user?.role === 'admin' ? `
            <a href="${basePrefix}dashboards/admin.html" class="${active === 'admin' ? 'active' : ''}">
              <i data-lucide="shield-check"></i><span>Admin Panel</span>
            </a>
          ` : ''}
        </nav>
        <div class="nav-actions">
          ${user ? `
            <a href="${dashboardHref}" class="btn btn-secondary btn-sm">
              <i data-lucide="user"></i>
              <span>${escapeHtml(user.full_name.split(' ')[0])} (${escapeHtml(user.role)})</span>
            </a>
            <button id="btn-logout" class="btn btn-primary btn-sm">
              <i data-lucide="log-out"></i>
              <span>Logout</span>
            </button>
          ` : `
            <a href="${basePrefix}auth.html" class="btn btn-primary btn-sm">
              <i data-lucide="log-in"></i>
              <span>Login / Register</span>
            </a>
          `}
          <button type="button" class="nav-toggle" id="nav-toggle-btn" aria-label="Toggle navigation" aria-expanded="false" aria-controls="primary-nav">
            <i data-lucide="menu"></i>
          </button>
        </div>
      </div>
    </header>
  `;

  refreshIcons();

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
