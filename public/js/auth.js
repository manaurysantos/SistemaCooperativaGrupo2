/**
 * Seguridad cliente COOPBARAHONA.
 * Agrega JWT automáticamente a las llamadas /api y protege páginas.
 */
(function () {
  const originalFetch = window.fetch.bind(window);

  window.fetch = async function (input, init = {}) {
    const url = typeof input === 'string' ? input : input.url;
    const token = localStorage.getItem('coop_token');

    if (url && url.startsWith('/api/') && token) {
      const headers = new Headers(init.headers || (typeof input !== 'string' ? input.headers : undefined) || {});
      headers.set('Authorization', `Bearer ${token}`);
      init = { ...init, headers };
    }

    const response = await originalFetch(input, init);

    if (url && url.startsWith('/api/') && response.status === 401) {
      localStorage.removeItem('coop_token');
      localStorage.removeItem('coop_user');
      localStorage.removeItem('user_id');
      localStorage.removeItem('coop_rol');
      if (!location.pathname.endsWith('/login.html')) {
        location.href = './login.html';
      }
    }

    return response;
  };

  window.COOPAuth = {
    token: () => localStorage.getItem('coop_token'),
    rol: () => localStorage.getItem('coop_rol'),
    usuario: () => localStorage.getItem('coop_user'),
    requireLogin() {
      if (!this.token()) {
        location.href = './login.html';
        return false;
      }
      return true;
    },
    requireRoles(...roles) {
      if (!this.requireLogin()) return false;
      const rol = this.rol();
      if (!roles.includes(rol)) {
        location.href = rol === 'socio' ? './socio-portal.html' : './index.html';
        return false;
      }
      return true;
    },
    async logout() {
      try { await fetch('/api/auth/logout', { method: 'POST' }); } catch (_) {}
      localStorage.clear();
      location.href = './login.html';
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    const page = location.pathname.split('/').pop() || 'index.html';
    if (page === 'login.html') return;
    if (!localStorage.getItem('coop_token')) {
      location.href = './login.html';
      return;
    }
    const rol = localStorage.getItem('coop_rol');
    if (rol === 'socio' && page !== 'socio-portal.html') {
      location.href = './socio-portal.html';
      return;
    }
    if (page === 'usuarios.html' && rol !== 'admin') {
      location.href = './index.html';
    }
  });
})();
