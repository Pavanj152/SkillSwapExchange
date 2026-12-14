import { API_BASE_URL } from './config.js';

export function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

const TOAST_ICONS = {
  success: 'check-circle-2',
  error: 'alert-circle',
  info: 'info'
};

export function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'status');
  toast.innerHTML = `<i data-lucide="${TOAST_ICONS[type] || 'info'}"></i><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  refreshIcons();

  setTimeout(() => {
    toast.remove();
  }, 4000);
}

export async function apiRequest(endpoint, { method = 'GET', body = null, isFormData = false } = {}) {
  const options = {
    method,
    credentials: 'include',
    headers: {}
  };

  if (body) {
    if (isFormData) {
      options.body = body;
    } else {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }

  const res = await fetch(`${API_BASE_URL}${endpoint}`, options);
  const contentType = res.headers.get('content-type') || '';

  if (contentType.includes('application/pdf')) {
    if (!res.ok) throw new Error('Failed to download PDF');
    return res.blob();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
}

export function setLoading(button, isLoading, loadingText = 'Processing...') {
  if (!button) return;
  if (isLoading) {
    button.dataset.origHtml = button.innerHTML;
    button.textContent = loadingText;
    button.disabled = true;
  } else {
    button.innerHTML = button.dataset.origHtml || button.textContent;
    button.disabled = false;
    refreshIcons();
  }
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let sharedEventSource = null;

export function subscribeRealtime(eventName, handler) {
  if (!sharedEventSource && typeof EventSource !== 'undefined') {
    sharedEventSource = new EventSource(`${API_BASE_URL}/events/stream`, { withCredentials: true });
  }
  if (!sharedEventSource) return;
  sharedEventSource.addEventListener(eventName, (e) => {
    try {
      handler(JSON.parse(e.data));
    } catch {}
  });
}
