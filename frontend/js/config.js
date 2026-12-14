const isLocalDev =
  window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

export const API_BASE_URL =
  !isLocalDev || window.location.port === '5000' ? '/api' : 'http://localhost:5000/api';
