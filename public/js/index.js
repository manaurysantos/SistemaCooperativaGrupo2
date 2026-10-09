/**
 * Dashboard Principal - COOPBARAHONA
 */

document.addEventListener('DOMContentLoaded', () => {
  verificarAcceso();
  cargarEstadisticas();
  cargarActividadReciente();
});

function verificarAcceso() {
  const token = localStorage.getItem('coop_token');
  const user = localStorage.getItem('coop_user');

  if (!token) {
    window.location.href = './login.html';
    return;
  }

  const display = document.getElementById('user-display');
  if (display) display.textContent = `Bienvenido, ${user || 'usuario'} (${localStorage.getItem('coop_rol') || ''})`;
  const moduloUsuarios = document.getElementById('modulo-usuarios');
  if (moduloUsuarios && localStorage.getItem('coop_rol') === 'admin') moduloUsuarios.style.display = '';

}

async function cargarEstadisticas() {
  try {
    const res = await fetch('/api/dashboard/stats');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudieron cargar las estadísticas.');

    document.getElementById('stat-socios').textContent = data.socios;
    document.getElementById('stat-prestamos').textContent = formatMonto(data.prestamos);
    document.getElementById('stat-ahorros').textContent = formatMonto(data.ahorros);
    document.getElementById('stat-capital').textContent = formatMonto(data.capital);
  } catch (err) {
    console.error('Error cargando estadísticas:', err);
    document.getElementById('stat-socios').textContent = '—';
    document.getElementById('stat-prestamos').textContent = '—';
    document.getElementById('stat-ahorros').textContent = '—';
    document.getElementById('stat-capital').textContent = '—';
  }
}

async function cargarActividadReciente() {
  const list = document.getElementById('activity-list');
  if (!list) return;

  try {
    const [sociosRes, prestamosRes, pagosRes, reportesRes] = await Promise.all([
      fetch('/api/Socio'),
      fetch('/api/Prestamo'),
      fetch('/api/Pago'),
      fetch('/api/Reporte')
    ]);

    const [socios, prestamos, pagos, reportes] = await Promise.all([
      sociosRes.json(), prestamosRes.json(), pagosRes.json(), reportesRes.json()
    ]);

    const actividades = [];

    if (socios.length) {
      const s = socios[socios.length - 1];
      actividades.push({ desc: `Socio registrado: ${s.nombre} ${s.apellido}`, hora: formatearFechaHora(s.fecha_ingreso) });
    }
    if (prestamos.length) {
      const p = prestamos[prestamos.length - 1];
      actividades.push({ desc: `Préstamo #${p.id_prestamo}: ${p.estado}`, hora: formatearFechaHora(p.fecha_solicitud) });
    }
    if (pagos.length) {
      const p = pagos[pagos.length - 1];
      actividades.push({ desc: `Pago registrado para préstamo #${p.id_prestamo}`, hora: formatearFechaHora(p.fecha_pago) });
    }
    if (reportes.length) {
      const r = reportes[0];
      actividades.push({ desc: `Reporte ${r.tipo} generado`, hora: formatearFechaHora(r.fecha_generacion) });
    }

    list.innerHTML = actividades.length
      ? actividades.map(a => `
          <div class="activity-item">
            <span><strong>•</strong> ${escHtml(a.desc)}</span>
            <span class="activity-time">${escHtml(a.hora)}</span>
          </div>`).join('')
      : '<div class="activity-item"><span>No hay actividad registrada todavía.</span></div>';
  } catch (err) {
    console.error('Error cargando actividad:', err);
    list.innerHTML = '<div class="activity-item"><span>No se pudo cargar la actividad reciente.</span></div>';
  }
}

async function cerrarSesion() {
  const idUsuario = Number(localStorage.getItem('user_id'));
  try {
    if (idUsuario) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idUsuario })
      });
    }
  } catch (_) {}

  localStorage.removeItem('coop_token');
  localStorage.removeItem('coop_user');
  localStorage.removeItem('user_id');
  localStorage.removeItem('coop_rol');
  window.location.href = './login.html';
}

function formatMonto(v) {
  return 'RD$ ' + Number(v || 0).toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatearFechaHora(valor) {
  if (!valor) return '—';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return String(valor);
  return fecha.toLocaleDateString('es-DO');
}

function escHtml(valor) {
  return String(valor ?? '').replace(/[&<>'"]/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[c]));
}
