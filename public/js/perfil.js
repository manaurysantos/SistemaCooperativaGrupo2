document.addEventListener('DOMContentLoaded', async () => {
  if (!COOPAuth.requireLogin()) return;
  if (COOPAuth.rol() === 'socio') { location.href = './socio-portal.html'; return; }
  try {
    const r = await fetch('/api/auth/me');
    const u = await r.json();
    document.getElementById('perfil-datos').innerHTML =
      `<p><b>Usuario:</b> ${esc(u.username)}</p><p><b>Correo:</b> ${esc(u.email || '—')}</p><p><b>Rol:</b> ${esc(u.rol)}</p>`;
  } catch (e) {}
  document.getElementById('perfil-enviar-codigo').addEventListener('click', enviarCodigo);
  document.getElementById('perfil-pass').addEventListener('submit', cambiar);
});

function msg(texto) { document.getElementById('perfil-msg').textContent = texto; }

async function enviarCodigo() {
  const a = document.getElementById('perfil-actual').value;
  const n = document.getElementById('perfil-nueva').value;
  const c = document.getElementById('perfil-conf').value;
  if (!a || n.length < 8) return msg('Escribe tu contraseña actual y una nueva de al menos 8 caracteres.');
  if (n !== c) return msg('Las contraseñas no coinciden.');

  const btn = document.getElementById('perfil-enviar-codigo');
  btn.disabled = true;
  msg('Enviando código...');
  try {
    const r = await fetch('/api/auth/change-password/request-code', { method: 'POST' });
    const d = await r.json();
    msg(d.message || d.error);
    if (r.ok) {
      document.getElementById('perfil-codigo-box').style.display = 'block';
      document.getElementById('perfil-cambiar').style.display = 'inline-block';
      document.getElementById('perfil-codigo').focus();
      btn.textContent = '📧 Reenviar código';
      setTimeout(() => { btn.disabled = false; }, 60000);
      return;
    }
  } catch (e) {
    msg('No se pudo conectar con el servidor.');
  }
  btn.disabled = false;
}

async function cambiar(e) {
  e.preventDefault();
  const a = document.getElementById('perfil-actual').value;
  const n = document.getElementById('perfil-nueva').value;
  const c = document.getElementById('perfil-conf').value;
  const codigo = document.getElementById('perfil-codigo').value.trim();
  if (n !== c) return msg('Las contraseñas no coinciden.');
  if (!/^\d{6}$/.test(codigo)) return msg('Introduce el código de 6 dígitos.');

  const r = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contrasenaActual: a, nuevaContrasena: n, codigo })
  });
  const d = await r.json();
  msg(d.message || d.error);
  if (r.ok) {
    e.target.reset();
    document.getElementById('perfil-codigo-box').style.display = 'none';
    document.getElementById('perfil-cambiar').style.display = 'none';
    document.getElementById('perfil-enviar-codigo').textContent = '📧 Enviar código a mi correo';
    document.getElementById('perfil-enviar-codigo').disabled = false;
  }
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
