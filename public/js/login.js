/**
 * Autenticación segura - COOPBARAHONA
 * JWT + recuperación de contraseña.
 */
let authState = { usuario: '', token: null, sesionActiva: false, intentosFallidos: 0 };
const API_AUTH = '/api/auth';
let emailRecuperacion = '';   //correo al que se envio el codigo
let permisoReset = '';        //permiso de un solo uso que entrega el servidor tras validar el codigo
let temporizadorReenvio = null;
const SEGUNDOS_REENVIO = 60;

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

function mostrarPaso(paso) {
  ['paso-email', 'paso-codigo', 'paso-reset'].forEach(id => {
    document.getElementById(id).style.display = (id === paso) ? 'block' : 'none';
  });
}

function mensajeModal(texto, tipo = 'error') {
  const el = document.getElementById('msg-recuperar');
  if (!texto) { el.style.display = 'none'; return; }
  el.textContent = texto;
  el.className = `mensaje ${tipo}`;
  el.style.display = 'block';
}

function abrirModalRecuperar(e) {
  e?.preventDefault();
  emailRecuperacion = '';
  permisoReset = '';
  detenerTemporizadorReenvio();
  ['email-recuperar', 'codigo-recuperar', 'nueva-contrasena', 'confirmar-contrasena']
    .forEach(id => { document.getElementById(id).value = ''; });
  mensajeModal('');
  mostrarPaso('paso-email');
  document.getElementById('modal-recuperar').style.display = 'flex';
  document.getElementById('email-recuperar').focus();
}

function cerrarModalRecuperar() {
  document.getElementById('modal-recuperar').style.display = 'none';
  detenerTemporizadorReenvio();
  permisoReset = '';
}

// --- Boton "Reenviar codigo" con cuenta regresiva de 60 s ---
function iniciarTemporizadorReenvio() {
  detenerTemporizadorReenvio();
  const btn = document.getElementById('btn-reenviar');
  let restante = SEGUNDOS_REENVIO;
  btn.disabled = true;
  btn.textContent = `Reenviar en ${restante}s`;
  temporizadorReenvio = setInterval(() => {
    restante--;
    if (restante <= 0) {
      detenerTemporizadorReenvio();
      btn.disabled = false;
      btn.textContent = 'Reenviar código';
    } else {
      btn.textContent = `Reenviar en ${restante}s`;
    }
  }, 1000);
}

function detenerTemporizadorReenvio() {
  if (temporizadorReenvio) clearInterval(temporizadorReenvio);
  temporizadorReenvio = null;
}

// --- Paso 1: pedir el código al correo ---
async function solicitarCodigo(email) {
  const res = await fetch(`${API_AUTH}/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'No se pudo enviar el código.');
  return data;
}

async function enviarRecuperacion() {
  const email = document.getElementById('email-recuperar').value.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    mensajeModal('Introduce un correo válido.');
    return;
  }

  const btn = document.getElementById('btn-enviar-codigo');
  btn.disabled = true;
  btn.textContent = '⌛ Enviando...';
  try {
    await solicitarCodigo(email);
    emailRecuperacion = email;
    document.getElementById('email-destino').textContent = email;
    document.getElementById('codigo-recuperar').value = '';
    mensajeModal('Si el correo está registrado, te enviamos el código. Revisa también la carpeta de spam.', 'exito');
    mostrarPaso('paso-codigo');
    iniciarTemporizadorReenvio();
    document.getElementById('codigo-recuperar').focus();
  } catch (err) {
    mensajeModal(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enviar código';
  }
}

async function reenviarCodigo() {
  if (!emailRecuperacion) return;
  try {
    await solicitarCodigo(emailRecuperacion);
    mensajeModal('Te enviamos un código nuevo. El anterior ya no sirve.', 'exito');
    iniciarTemporizadorReenvio();
  } catch (err) {
    mensajeModal(err.message);
  }
}

// --- Paso 2: validar el codigo en el servidor ---
async function verificarCodigo() {
  const codigo = document.getElementById('codigo-recuperar').value.trim();
  if (!/^\d{6}$/.test(codigo)) {
    mensajeModal('El código tiene 6 dígitos.');
    return;
  }

  const btn = document.getElementById('btn-verificar');
  btn.disabled = true;
  btn.textContent = '⌛ Verificando...';
  try {
    const res = await fetch(`${API_AUTH}/verify-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailRecuperacion, codigo })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo verificar el código.');

    permisoReset = data.resetToken;
    detenerTemporizadorReenvio();
    mensajeModal('');
    mostrarPaso('paso-reset');
    document.getElementById('nueva-contrasena').focus();
  } catch (err) {
    mensajeModal(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Verificar código';
  }
}

// --- Paso 3: fijar la nueva contraseña (requiere el codigo ya verificado) ---
async function restablecerContrasena() {
  const nueva = document.getElementById('nueva-contrasena').value;
  const confirmar = document.getElementById('confirmar-contrasena').value;

  if (nueva.length < 8) {
    mensajeModal('La nueva contraseña debe tener al menos 8 caracteres.');
    return;
  }
  if (nueva !== confirmar) {
    mensajeModal('Las contraseñas no coinciden.');
    return;
  }

  const btn = document.getElementById('btn-cambiar');
  btn.disabled = true;
  try {
    const res = await fetch(`${API_AUTH}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetToken: permisoReset, nuevaContrasena: nueva })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo cambiar la contraseña.');

    cerrarModalRecuperar();
    mostrarMensaje('Contraseña restablecida. Ya puedes iniciar sesión.', 'exito');
  } catch (err) {
    mensajeModal(err.message);
  } finally {
    btn.disabled = false;
  }
}

function mostrarMensaje(texto, tipo) {
  const el = document.getElementById('mensaje');
  el.textContent = texto;
  el.className = `mensaje ${tipo}`;
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 5000);
}
