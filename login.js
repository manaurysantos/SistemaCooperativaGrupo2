/**
 * Autenticación segura - COOPBARAHONA
 * JWT + recuperación de contraseña.
 */
let authState = { usuario: '', token: null, sesionActiva: false, intentosFallidos: 0 };
const API_AUTH = '/api/auth';
let tokenRecuperacionActual = '';

async function ejecutarLogin(e) {
  e.preventDefault();
  const userInp = document.getElementById('usuario').value.trim();
  const passInp = document.getElementById('contrasena').value;
  const btn = document.getElementById('btn-entrar');

  btn.disabled = true;
  btn.textContent = '⌛ Verificando...';

  try {
    const res = await fetch(`${API_AUTH}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: userInp, contrasena: passInp })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No fue posible iniciar sesión.');

    authState.usuario = data.usuario.username;
    authState.token = data.token;
    authState.sesionActiva = true;

    localStorage.setItem('coop_token', data.token);
    localStorage.setItem('coop_user', data.usuario.username);
    localStorage.setItem('user_id', data.usuario.id_usuario);
    localStorage.setItem('coop_rol', data.usuario.rol);

    mostrarMensaje('Acceso concedido. Redirigiendo...', 'exito');
    setTimeout(() => {
      window.location.href = data.usuario.rol === 'socio' ? './socio-portal.html' : './index.html';
    }, 500);
  } catch (err) {
    mostrarMensaje(err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Entrar al Sistema';
  }
}

function abrirModalRecuperar(e) {
  e?.preventDefault();
  document.getElementById('modal-recuperar').style.display = 'flex';
  document.getElementById('paso-reset').style.display = 'none';
  document.getElementById('paso-email').style.display = 'block';
}

function cerrarModalRecuperar() {
  document.getElementById('modal-recuperar').style.display = 'none';
}

async function enviarRecuperacion() {
  const email = document.getElementById('email-recuperar').value.trim();
  if (!email || !email.includes('@')) {
    mostrarMensaje('Introduce un correo válido.', 'error');
    return;
  }

  try {
    const res = await fetch(`${API_AUTH}/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo generar la recuperación.');

    tokenRecuperacionActual = data.resetToken || '';
    document.getElementById('token-recuperar').value = tokenRecuperacionActual;
    document.getElementById('paso-email').style.display = 'none';
    document.getElementById('paso-reset').style.display = 'block';

    const nota = document.getElementById('nota-token');
    nota.textContent = tokenRecuperacionActual
      ? 'Modo de prueba: el código fue colocado automáticamente. En producción debe enviarse por correo.'
      : 'Revisa tu correo para obtener el código de recuperación.';
  } catch (err) {
    mostrarMensaje(err.message, 'error');
  }
}

async function restablecerContrasena() {
  const token = document.getElementById('token-recuperar').value.trim();
  const nueva = document.getElementById('nueva-contrasena').value;
  const confirmar = document.getElementById('confirmar-contrasena').value;

  if (nueva.length < 8) {
    mostrarMensaje('La nueva contraseña debe tener al menos 8 caracteres.', 'error');
    return;
  }
  if (nueva !== confirmar) {
    mostrarMensaje('Las contraseñas no coinciden.', 'error');
    return;
  }

  try {
    const res = await fetch(`${API_AUTH}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, nuevaContrasena: nueva })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo cambiar la contraseña.');

    cerrarModalRecuperar();
    mostrarMensaje('Contraseña restablecida. Ya puedes iniciar sesión.', 'exito');
  } catch (err) {
    mostrarMensaje(err.message, 'error');
  }
}

function mostrarMensaje(texto, tipo) {
  const el = document.getElementById('mensaje');
  el.textContent = texto;
  el.className = `mensaje ${tipo}`;
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 5000);
}
