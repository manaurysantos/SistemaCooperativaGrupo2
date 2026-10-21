require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || 'CAMBIA_ESTA_CLAVE_JWT_EN_PRODUCCION_COOPBARAHONA_2026';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ================================================================
// CONEXIÓN POSTGRESQL
// Puedes definir estas variables en Windows antes de ejecutar:
//   set PGHOST=localhost
//   set PGPORT=5432
//   set PGUSER=postgres
//   set PGPASSWORD=TU_PASSWORD
//   set PGDATABASE=CooperativaDB
// Si no existen, usa los valores por defecto indicados abajo.
// ================================================================
const con = new Pool({
  host: process.env.PGHOST || 'localhost',
  user: process.env.PGUSER || 'postgres',
  port: Number(process.env.PGPORT || 5432),
  password: process.env.PGPASSWORD || 'Angeury',
  database: process.env.PGDATABASE || 'CooperativaDBfinal'
});

async function asegurarEsquemaPagos() {
  // Compatibilidad automática con bases creadas con versiones anteriores.
  // No elimina datos y evita que el módulo de pagos dependa de ejecutar una migración manual.
  await con.query(`ALTER TABLE "Pago" ADD COLUMN IF NOT EXISTS monto_cuota NUMERIC(12,2)`);
  await con.query(`ALTER TABLE "Pago" ADD COLUMN IF NOT EXISTS mora_pagada NUMERIC(12,2) NOT NULL DEFAULT 0`);
  await con.query(`ALTER TABLE "Pago" ADD COLUMN IF NOT EXISTS dias_mora INTEGER NOT NULL DEFAULT 0`);
  await con.query(`UPDATE "Pago"
                     SET monto_cuota = GREATEST(0, monto_pagado - COALESCE(mora_pagada, 0))
                   WHERE monto_cuota IS NULL`);
}

async function asegurarEsquemaRecuperacion() {
  //Contador de intentos fallidos del codigo de recuperación.
  await con.query(`ALTER TABLE "Usuario" ADD COLUMN IF NOT EXISTS reset_intentos INTEGER NOT NULL DEFAULT 0`);
  // Instalar la tabla de autorización sin borrar usuarios ni ejecutar el esquema destructivo.
  await con.query(`CREATE TABLE IF NOT EXISTS "AdminPasswordReset" (
    id_admin INTEGER NOT NULL REFERENCES "Usuario"(id_usuario) ON DELETE CASCADE,
    id_objetivo INTEGER NOT NULL REFERENCES "Usuario"(id_usuario) ON DELETE CASCADE,
    codigo_hash VARCHAR(64) NOT NULL,
    expira_en TIMESTAMPTZ NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    intentos INTEGER NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 5),
    PRIMARY KEY(id_admin,id_objetivo)
  )`);
}

async function inicializarBaseDeDatos() {
  await con.query('SELECT 1');
  await asegurarEsquemaPagos();
  await asegurarEsquemaRecuperacion();
  console.log('✅ PostgreSQL conectado y esquema de pagos verificado');
}

// ================================================================
// CONFIGURACIÓN DEL CRUD
// Solo se permiten tablas reales del proyecto.
// ================================================================
const TABLES = {
  Usuario: { pk: 'id_usuario' },
  Socio: { pk: 'id_socio' },
  Aportacion: { pk: 'id_aportacion' },
  Cuenta_ahorro: { pk: 'id_cuenta' },
  Movimiento_ahorro: { pk: 'id_movimiento' },
  Prestamo: { pk: 'id_prestamo' },
  Cuota: { pk: 'id_cuota' },
  Pago: { pk: 'id_pago' },
  Reporte: { pk: 'id_reporte' }
};

function tablaValida(nombre) {
  return Object.prototype.hasOwnProperty.call(TABLES, nombre);
}

function toSnakeCase(obj) {
  const snake = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value !== undefined) {
      snake[key.replace(/([A-Z])/g, '_$1').toLowerCase()] = value;
    }
  }
  return snake;
}

function validarNumeroPositivo(valor, nombre = 'monto') {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`${nombre} debe ser mayor que cero.`);
  }
  return n;
}

function respuestaError(res, error, status = 500) {
  console.error(error);
  return res.status(status).json({ error: error.message || String(error) });
}

// ================================================================
// SALUD DEL SERVIDOR
// ================================================================
app.get('/api/health', async (_req, res) => {
  try {
    const r = await con.query('SELECT NOW() AS ahora');
    res.json({ ok: true, database: 'CooperativaDB', ahora: r.rows[0].ahora });
  } catch (e) {
    respuestaError(res, e);
  }
});

// ================================================================
// AUTENTICACIÓN, JWT, BCRYPT Y RECUPERACIÓN DE CONTRASEÑA
// ================================================================
function crearToken(usuario) {
  return jwt.sign(
    { id_usuario: usuario.id_usuario, username: usuario.username, rol: usuario.rol },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function autenticarToken(req, res, next) {
  const header = req.headers.authorization || '';
  const [tipo, token] = header.split(' ');
  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Debes iniciar sesión.' });
  }

  try {
    req.usuario = jwt.verify(token, JWT_SECRET);
    next();
  } catch (_) {
    return res.status(401).json({ error: 'Sesión inválida o expirada. Inicia sesión nuevamente.' });
  }
}

function soloRoles(...roles) {
  return (req, res, next) => {
    if (!req.usuario || !roles.includes(req.usuario.rol)) {
      return res.status(403).json({ error: 'No tienes permisos para realizar esta operación.' });
    }
    next();
  };
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}




function hashCodigo(idUsuario, codigo) {
  return crypto.createHmac('sha256', JWT_SECRET).update(`${idUsuario}:${codigo}`).digest('hex');
}

function hashesIguales(a, b) {
  const ba = Buffer.from(String(a || ''), 'hex');
  const bb = Buffer.from(String(b || ''), 'hex');
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

// ----------------------------------------------------------------
// ENViO DE CORREO (API de Brevo). Se configura en el archivo .env



// ----------------------------------------------------------------
const BREVO_API_KEY = process.env.BREVO_API_KEY;
const MAIL_FROM_EMAIL = process.env.MAIL_FROM_EMAIL;
const MAIL_FROM_NAME = process.env.MAIL_FROM_NAME || 'COOPBARAHONA';

const mailer = (BREVO_API_KEY && MAIL_FROM_EMAIL)
  ? {
      async sendMail({ to, subject, text, html }) {
        const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': BREVO_API_KEY,
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({
            sender: { name: MAIL_FROM_NAME, email: MAIL_FROM_EMAIL },
            to: [{ email: to }],
            subject,
            textContent: text,
            htmlContent: html
          })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.message || `Brevo respondió ${resp.status}`);
        return data;
      }
    }
  : null;

if (!mailer) {
  console.warn('⚠️  Correo NO configurado: se requiere BREVO_API_KEY y MAIL_FROM_EMAIL en .env.');
} else {
  console.log(`📧 Correo listo: se enviará con Brevo desde ${MAIL_FROM_EMAIL}`);
}

async function enviarCodigoRecuperacion(destino, username, codigo, minutos) {
  if (!mailer) {
    throw new Error('Correo no configurado: BREVO_API_KEY y MAIL_FROM_EMAIL son obligatorios.');
  }
  await mailer.sendMail({
    to: destino,
    subject: `Tu código de verificación: ${codigo}`,
    text:
      `Hola ${username},\n\n` +
      `Tu código para restablecer la contraseña es: ${codigo}\n\n` +
      `Es válido por ${minutos} minutos. Si no lo solicitaste, ignora este mensaje: tu contraseña no cambiará.\n\n` +
      `COOPBARAHONA`,
    html:
      `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:10px">` +
      `<h2 style="color:#2d3748;margin-top:0">COOPBARAHONA</h2>` +
      `<p>Hola <b>${username}</b>,</p>` +
      `<p>Usa este código para restablecer tu contraseña:</p>` +
      `<p style="font-size:34px;letter-spacing:10px;font-weight:700;text-align:center;background:#edf2f7;padding:14px;border-radius:8px;color:#2b6cb0">${codigo}</p>` +
      `<p style="color:#4a5568">Es válido por <b>${minutos} minutos</b>. Si no lo solicitaste, ignora este mensaje: tu contraseña no cambiará.</p>` +
      `</div>`
  });
  console.log(`📧 Código de recuperación enviado a ${destino}`);
}

app.post('/api/auth/login', async (req, res) => {
  const { usuario, username, contrasena, password } = req.body || {};
  const user = String(usuario || username || '').trim();
  const pass = String(contrasena || password || '');

  if (!user || !pass) {
    return res.status(400).json({ error: 'Usuario y contraseña son obligatorios.' });
  }

  try {
    const result = await con.query(
      `SELECT id_usuario, username, password_hash, email, rol, estado, intentos_fallidos
         FROM "Usuario"
        WHERE LOWER(username) = LOWER($1) OR LOWER(COALESCE(email,'')) = LOWER($1)
        LIMIT 1`,
      [user]
    );

    if (result.rows.length === 0 || result.rows[0].estado !== 'activo') {
      return res.status(401).json({ error: 'Credenciales incorrectas.' });
    }

    const usuarioDb = result.rows[0];
    const passwordOk = await bcrypt.compare(pass, usuarioDb.password_hash);

    if (!passwordOk) {
      await con.query(
        `UPDATE "Usuario"
            SET intentos_fallidos = intentos_fallidos + 1
          WHERE id_usuario = $1`,
        [usuarioDb.id_usuario]
      );
      return res.status(401).json({ error: 'Credenciales incorrectas.' });
    }

    await con.query(
      `UPDATE "Usuario"
          SET sesion_activa = TRUE,
              intentos_fallidos = 0,
              ultimo_acceso = NOW()
        WHERE id_usuario = $1`,
      [usuarioDb.id_usuario]
    );

    const usuarioSeguro = {
      id_usuario: usuarioDb.id_usuario,
      username: usuarioDb.username,
      email: usuarioDb.email,
      rol: usuarioDb.rol,
      estado: usuarioDb.estado
    };

    res.json({ ok: true, token: crearToken(usuarioSeguro), usuario: usuarioSeguro });
  } catch (e) {
    respuestaError(res, e);
  }
});

// ----------------------------------------------------------------
// RECUPERACIÓN DE CONTRASEÑA CON CDIGO ENVIADO POR CORREO



// ----------------------------------------------------------------
const RESET_CODIGO_MINUTOS = 10;
const RESET_MAX_INTENTOS = 5;
const RESET_REENVIO_SEGUNDOS = 60;

app.post('/api/auth/forgot-password', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Correo electrónico inválido.' });
  }

  console.log(`🔑 Recuperación solicitada para: ${email}`);

  // Respuesta uniforme para no revelar si un correo esta registrado.
  const uniforme = {
    ok: true,
    message: 'Si el correo está registrado, enviamos un código de verificación. Revisa tu bandeja de entrada (y la carpeta de spam).'
  };

  try {
    const result = await con.query(
      `SELECT id_usuario, username, email, reset_token_expira
         FROM "Usuario"
        WHERE LOWER(email) = $1 AND estado = 'activo'
        LIMIT 1`,
      [email]
    );
    if (result.rows.length === 0) {
      // Solo se ve en esta consola; al navegador se le responde lo mismo siempre
      console.log(`ℹ️  ${email} NO pertenece a ningún usuario activo. No se envió nada. (Revisa la columna email de la tabla Usuario)`);
      return res.json(uniforme);
    }

    const u = result.rows[0];

    // Anti-spam: no se genera un codigo nuevo si el anterior se pidio hace menos de 60s.
    if (u.reset_token_expira) {
      const creado = new Date(u.reset_token_expira).getTime() - RESET_CODIGO_MINUTOS * 60 * 1000;
      const transcurrido = Date.now() - creado;
      // (transcurrido < 0 ocurre con códigos de una versión anterior: no se tratan como "recientes")
      if (transcurrido >= 0 && transcurrido < RESET_REENVIO_SEGUNDOS * 1000) {
        const faltan = Math.ceil((RESET_REENVIO_SEGUNDOS * 1000 - transcurrido) / 1000);
        console.log(`ℹ️  Ya se pidió un código para ${email} hace menos de ${RESET_REENVIO_SEGUNDOS} s (faltan ${faltan} s). Mira unas líneas más arriba: ahí está si ese envío salió bien o falló.`);
        return res.json(uniforme);
      }
    }

    const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await con.query(
      `UPDATE "Usuario"
          SET reset_token_hash = $1,
              reset_token_expira = NOW() + make_interval(mins => $2),
              reset_intentos = 0
        WHERE id_usuario = $3`,
      [hashCodigo(u.id_usuario, codigo), RESET_CODIGO_MINUTOS, u.id_usuario]
    );

    // Se responde primero y el correo se envia aparte, asi el tiempo de respuesta no delata si el correo existe.
    res.json(uniforme);
    enviarCodigoRecuperacion(u.email, u.username, codigo, RESET_CODIGO_MINUTOS)
      .catch(async (err) => {
        console.error(`❌ No se pudo enviar el correo a ${u.email}: ${err.message}`);
        // El codigo no llego a nadie: se borra para que se pueda reintentar de inmediato.
        await con.query(
          `UPDATE "Usuario" SET reset_token_hash = NULL, reset_token_expira = NULL, reset_intentos = 0 WHERE id_usuario = $1`,
          [u.id_usuario]
        ).catch(() => {});
      });
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/auth/verify-code', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const codigo = String(req.body?.codigo || '').trim();
  const invalido = { error: 'El código es incorrecto o ya expiró.' };

  if (!email || !/^\d{6}$/.test(codigo)) {
    return res.status(400).json({ error: 'Introduce el código de 6 dígitos que recibiste por correo.' });
  }

  try {
    const result = await con.query(
      `SELECT id_usuario, reset_token_hash, reset_intentos
         FROM "Usuario"
        WHERE LOWER(email) = $1
          AND estado = 'activo'
          AND reset_token_hash IS NOT NULL
          AND reset_token_expira > NOW()
        LIMIT 1`,
      [email]
    );
    if (result.rows.length === 0) return res.status(400).json(invalido);

    const u = result.rows[0];

    if (u.reset_intentos >= RESET_MAX_INTENTOS) {
      await con.query(`UPDATE "Usuario" SET reset_token_hash = NULL, reset_token_expira = NULL, reset_intentos = 0 WHERE id_usuario = $1`, [u.id_usuario]);
      return res.status(429).json({ error: 'Demasiados intentos fallidos. Solicita un código nuevo.' });
    }

    if (!hashesIguales(u.reset_token_hash, hashCodigo(u.id_usuario, codigo))) {
      const intentos = u.reset_intentos + 1;
      if (intentos >= RESET_MAX_INTENTOS) {
        await con.query(`UPDATE "Usuario" SET reset_token_hash = NULL, reset_token_expira = NULL, reset_intentos = 0 WHERE id_usuario = $1`, [u.id_usuario]);
        return res.status(429).json({ error: 'Demasiados intentos fallidos. Solicita un código nuevo.' });
      }
      await con.query(`UPDATE "Usuario" SET reset_intentos = $1 WHERE id_usuario = $2`, [intentos, u.id_usuario]);
      return res.status(400).json({ error: `Código incorrecto. Te quedan ${RESET_MAX_INTENTOS - intentos} intento(s).` });
    }

    //Codigo correcto: se consume y se entrega un permiso de un solo uso para cambiar la clave.
    const permiso = crypto.randomBytes(32).toString('hex');
    await con.query(
      `UPDATE "Usuario"
          SET reset_token_hash = $1,
              reset_token_expira = NOW() + make_interval(mins => $2),
              reset_intentos = 0
        WHERE id_usuario = $3`,
      [hashResetToken(permiso), RESET_CODIGO_MINUTOS, u.id_usuario]
    );
    res.json({ ok: true, resetToken: permiso, message: 'Código verificado. Ya puedes crear tu nueva contraseña.' });
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  const permiso = String(req.body?.resetToken || '').trim();
  const nueva = String(req.body?.nuevaContrasena || '');

  if (!permiso || nueva.length < 8) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres y el código debe estar verificado.' });
  }

  try {
    const result = await con.query(
      `SELECT id_usuario
         FROM "Usuario"
        WHERE reset_token_hash = $1
          AND reset_token_expira > NOW()
          AND estado = 'activo'
        LIMIT 1`,
      [hashResetToken(permiso)]
    );
    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'La verificación expiró. Solicita un código nuevo.' });
    }

    const passwordHash = await bcrypt.hash(nueva, 12);
    await con.query(
      `UPDATE "Usuario"
          SET password_hash = $1,
              reset_token_hash = NULL,
              reset_token_expira = NULL,
              reset_intentos = 0,
              intentos_fallidos = 0,
              sesion_activa = FALSE
        WHERE id_usuario = $2`,
      [passwordHash, result.rows[0].id_usuario]
    );

    res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
  } catch (e) {
    respuestaError(res, e);
  }
});

//Desde aqui todas las rutas .
app.use('/api', autenticarToken);

app.use('/api', (req, res, next) => {
  const rol = req.usuario?.rol;
  if (rol === 'admin') return next();

  if (rol === 'cajero') {
    if (req.path.startsWith('/Usuario')) {
      return res.status(403).json({ error: 'Solo un administrador puede gestionar usuarios.' });
    }
    return next();
  }

  if (rol === 'socio') {
    const permitidas = [
      '/auth/me',
      '/auth/change-password',
      '/auth/logout',
      '/socio/me'
    ];
    if (permitidas.some(p => req.path === p || req.path.startsWith(p + '/'))) {
      return next();
    }
    return res.status(403).json({ error: 'El rol socio solo puede consultar su propia información.' });
  }

  return res.status(403).json({ error: 'Rol no autorizado.' });
});

app.get('/api/auth/me', async (req, res) => {
  try {
    const result = await con.query(
      `SELECT id_usuario, username, email, rol, estado, fecha_creacion, ultimo_acceso
         FROM "Usuario" WHERE id_usuario = $1`,
      [req.usuario.id_usuario]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    res.json(result.rows[0]);
  } catch (e) {
    respuestaError(res, e);
  }
});

// Cambio de contraseña con sesión iniciada: requiere un codigo enviado al correo del usuario.


function enmascararCorreo(email) {
  const [u, d] = String(email).split('@');
  return `${u.slice(0, 2)}${'*'.repeat(Math.max(1, u.length - 2))}@${d}`;
}

app.post('/api/auth/change-password/request-code', async (req, res) => {
  try {
    const r = await con.query(
      `SELECT id_usuario, username, email, reset_token_expira
         FROM "Usuario" WHERE id_usuario = $1 AND estado = 'activo'`,
      [req.usuario.id_usuario]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const u = r.rows[0];

    if (!u.email) {
      return res.status(400).json({ error: 'Tu usuario no tiene un correo registrado. Pide al administrador que lo agregue.' });
    }
    if (!mailer) {
      console.error('❌ Se pidió un código pero falta BREVO_API_KEY o MAIL_FROM_EMAIL en el .env.');
      return res.status(503).json({ error: 'El servidor no tiene el correo configurado. Revisa BREVO_API_KEY y MAIL_FROM_EMAIL en el archivo .env.' });
    }

    if (u.reset_token_expira) {
      const creado = new Date(u.reset_token_expira).getTime() - RESET_CODIGO_MINUTOS * 60 * 1000;
      const transcurrido = Date.now() - creado;
      if (transcurrido >= 0 && transcurrido < RESET_REENVIO_SEGUNDOS * 1000) {
        const faltan = Math.ceil((RESET_REENVIO_SEGUNDOS * 1000 - transcurrido) / 1000);
        return res.status(429).json({ error: `Espera ${faltan} s antes de pedir otro código.` });
      }
    }

    const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await con.query(
      `UPDATE "Usuario"
          SET reset_token_hash = $1,
              reset_token_expira = NOW() + make_interval(mins => $2),
              reset_intentos = 0
        WHERE id_usuario = $3`,
      [hashCodigo(u.id_usuario, codigo), RESET_CODIGO_MINUTOS, u.id_usuario]
    );

    try {
      await enviarCodigoRecuperacion(u.email, u.username, codigo, RESET_CODIGO_MINUTOS);
    } catch (err) {
      console.error(`❌ No se pudo enviar el correo a ${u.email}: ${err.message}`);
      await con.query(
        `UPDATE "Usuario" SET reset_token_hash = NULL, reset_token_expira = NULL, reset_intentos = 0 WHERE id_usuario = $1`,
        [u.id_usuario]
      ).catch(() => {});
      return res.status(502).json({ error: `No se pudo enviar el correo (${err.message}). Revisa BREVO_API_KEY y MAIL_FROM_EMAIL en el .env.` });
    }

    res.json({ ok: true, message: `Enviamos un código a ${enmascararCorreo(u.email)}. Es válido por ${RESET_CODIGO_MINUTOS} minutos.` });
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/auth/change-password', async (req, res) => {
  const actual = String(req.body?.contrasenaActual || '');
  const nueva = String(req.body?.nuevaContrasena || '');
  const codigo = String(req.body?.codigo || '').trim();
  if (!actual || nueva.length < 8) {
    return res.status(400).json({ error: 'Indica la contraseña actual y una nueva de al menos 8 caracteres.' });
  }
  if (!/^\d{6}$/.test(codigo)) {
    return res.status(400).json({ error: 'Introduce el código de 6 dígitos que enviamos a tu correo.' });
  }

  try {
    const result = await con.query(
      `SELECT id_usuario, password_hash, reset_token_hash, reset_token_expira, reset_intentos
         FROM "Usuario" WHERE id_usuario = $1`,
      [req.usuario.id_usuario]
    );
    const u = result.rows[0];
    if (!u || !(await bcrypt.compare(actual, u.password_hash))) {
      return res.status(400).json({ error: 'La contraseña actual no es correcta.' });
    }

    const vigente = u.reset_token_hash && u.reset_token_expira && new Date(u.reset_token_expira) > new Date();
    if (!vigente) {
      return res.status(400).json({ error: 'El código expiró o no se ha solicitado. Pide uno nuevo.' });
    }
    if (!hashesIguales(u.reset_token_hash, hashCodigo(u.id_usuario, codigo))) {
      const intentos = u.reset_intentos + 1;
      if (intentos >= RESET_MAX_INTENTOS) {
        await con.query(`UPDATE "Usuario" SET reset_token_hash = NULL, reset_token_expira = NULL, reset_intentos = 0 WHERE id_usuario = $1`, [u.id_usuario]);
        return res.status(400).json({ error: 'Demasiados intentos. Pide un código nuevo.' });
      }
      await con.query(`UPDATE "Usuario" SET reset_intentos = $1 WHERE id_usuario = $2`, [intentos, u.id_usuario]);
      return res.status(400).json({ error: `Código incorrecto. Te quedan ${RESET_MAX_INTENTOS - intentos} intento(s).` });
    }

    const passwordHash = await bcrypt.hash(nueva, 12);
    await con.query(
      `UPDATE "Usuario"
          SET password_hash = $1, reset_token_hash = NULL, reset_token_expira = NULL, reset_intentos = 0
        WHERE id_usuario = $2`,
      [passwordHash, u.id_usuario]
    );
    res.json({ ok: true, message: 'Contraseña cambiada correctamente.' });
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    await con.query(
      `UPDATE "Usuario" SET sesion_activa = FALSE WHERE id_usuario = $1`,
      [req.usuario.id_usuario]
    );
    res.json({ ok: true });
  } catch (e) {
    respuestaError(res, e);
  }
});

// Cuentas de socio existentes, consultables por administrador y cajero.
app.get('/api/socios/usuarios-disponibles', soloRoles('admin', 'cajero'), async (_req, res) => {
  try {
    const r = await con.query(`SELECT u.id_usuario, u.username, u.email, s.id_socio
      FROM "Usuario" u LEFT JOIN "Socio" s ON s.id_usuario = u.id_usuario
      WHERE u.rol = 'socio' AND u.estado = 'activo' ORDER BY u.username`);
    res.json(r.rows);
  } catch (e) { respuestaError(res, e); }
});

// Vista privada para el rol socio: solamente sus propios datos.
app.get('/api/socio/me', soloRoles('socio'), async (req, res) => {
  try {
    const socioRes = await con.query(
      `SELECT * FROM "Socio" WHERE id_usuario = $1 LIMIT 1`,
      [req.usuario.id_usuario]
    );
    if (!socioRes.rows.length) {
      return res.json({ socio: null, cuentas: [], aportaciones: [], prestamos: [], pagos: [] });
    }
    const socio = socioRes.rows[0];
    const [cuentas, aportaciones, prestamos, pagos] = await Promise.all([
      con.query(`SELECT * FROM "Cuenta_ahorro" WHERE id_socio = $1 ORDER BY id_cuenta`, [socio.id_socio]),
      con.query(`SELECT * FROM "Aportacion" WHERE id_socio = $1 ORDER BY fecha DESC`, [socio.id_socio]),
      con.query(`SELECT * FROM "Prestamo" WHERE id_socio = $1 ORDER BY fecha_solicitud DESC`, [socio.id_socio]),
      con.query(`SELECT p.*
                   FROM "Pago" p
                   JOIN "Prestamo" pr ON pr.id_prestamo = p.id_prestamo
                  WHERE pr.id_socio = $1
                  ORDER BY p.fecha_pago DESC`, [socio.id_socio])
    ]);
    res.json({ socio, cuentas: cuentas.rows, aportaciones: aportaciones.rows, prestamos: prestamos.rows, pagos: pagos.rows });
  } catch (e) {
    respuestaError(res, e);
  }
});

// ================================================================
// DASHBOARD
// ================================================================
app.get('/api/dashboard/stats', async (_req, res) => {
  try {
    const [socios, prestamos, ahorros, capital] = await Promise.all([
      con.query(`SELECT COUNT(*)::int AS total FROM "Socio" WHERE estado = 'activo'`),
      con.query(`SELECT COALESCE(SUM(monto),0)::numeric AS total FROM "Prestamo" WHERE estado::text IN ('aprobado','desembolsado','activo')`),
      con.query(`SELECT COALESCE(SUM(saldo),0)::numeric AS total FROM "Cuenta_ahorro" WHERE estado = 'activa'`),
      con.query(`SELECT COALESCE(SUM(monto),0)::numeric AS total FROM "Aportacion" WHERE estado = 'validada'`)
    ]);

    res.json({
      socios: socios.rows[0].total,
      prestamos: Number(prestamos.rows[0].total),
      ahorros: Number(ahorros.rows[0].total),
      capital: Number(capital.rows[0].total)
    });
  } catch (e) {
    respuestaError(res, e);
  }
});

// ================================================================
// REPORTES
// ================================================================
app.get('/api/Reporte/estadisticas', async (_req, res) => {
  try {
    const total = await con.query(`SELECT COUNT(*) FROM "Reporte"`);
    const pdf = await con.query(`SELECT COUNT(*) FROM "Reporte" WHERE LOWER(formato::text) = 'pdf'`);
    const excel = await con.query(`SELECT COUNT(*) FROM "Reporte" WHERE LOWER(formato::text) = 'excel'`);

    res.json({
      generados: Number(total.rows[0].count),
      pdf: Number(pdf.rows[0].count),
      excel: Number(excel.rows[0].count)
    });
  } catch (e) {
    respuestaError(res, e);
  }
});

app.get('/api/Reporte', async (req, res) => {
  const { tipo, inicio, fin } = req.query;

  try {
    if (!tipo) {
      const result = await con.query(`SELECT * FROM "Reporte" ORDER BY fecha_generacion DESC`);
      return res.json(result.rows);
    }

    if (!inicio || !fin) {
      return res.status(400).json({ error: 'Debe indicar fecha de inicio y fecha de fin.' });
    }

    let result = { rows: [] };

    if (tipo === 'socios') {
      result = await con.query(`
        SELECT id_socio,
               nombre || ' ' || apellido AS nombre_completo,
               dni, email, fecha_ingreso, estado
          FROM "Socio"
         WHERE fecha_ingreso BETWEEN $1::date AND $2::date
         ORDER BY fecha_ingreso, id_socio
      `, [inicio, fin]);
    } else if (tipo === 'prestamos') {
      result = await con.query(`
        SELECT p.id_prestamo,
               p.id_socio,
               p.monto,
               p.plazo_meses,
               p.tasa_interes,
               p.estado,
               COALESCE((
                 SELECT SUM(c.monto_total)
                   FROM "Cuota" c
                  WHERE c.id_prestamo = p.id_prestamo
                    AND c.estado <> 'pagada'
               ), p.monto) AS saldo_pendiente
          FROM "Prestamo" p
         WHERE p.fecha_solicitud BETWEEN $1::date AND $2::date
         ORDER BY p.fecha_solicitud, p.id_prestamo
      `, [inicio, fin]);
    } else if (tipo === 'aportaciones') {
      result = await con.query(`
        SELECT id_aportacion, id_socio, monto, fecha, tipo, estado
          FROM "Aportacion"
         WHERE fecha::date BETWEEN $1::date AND $2::date
         ORDER BY fecha, id_aportacion
      `, [inicio, fin]);
    } else if (tipo === 'financiero') {
      const [aportaciones, pagos, prestamos, depositos, retiros] = await Promise.all([
        con.query(`SELECT COALESCE(SUM(monto),0) AS total FROM "Aportacion" WHERE estado = 'validada' AND fecha::date BETWEEN $1::date AND $2::date`, [inicio, fin]),
        con.query(`SELECT COALESCE(SUM(monto_pagado),0) AS total FROM "Pago" WHERE fecha_pago::date BETWEEN $1::date AND $2::date`, [inicio, fin]),
        con.query(`SELECT COALESCE(SUM(monto),0) AS total FROM "Prestamo" WHERE estado::text IN ('aprobado','desembolsado','activo') AND fecha_solicitud BETWEEN $1::date AND $2::date`, [inicio, fin]),
        con.query(`SELECT COALESCE(SUM(monto),0) AS total FROM "Movimiento_ahorro" WHERE tipo = 'deposito' AND fecha::date BETWEEN $1::date AND $2::date`, [inicio, fin]),
        con.query(`SELECT COALESCE(SUM(monto),0) AS total FROM "Movimiento_ahorro" WHERE tipo = 'retiro' AND fecha::date BETWEEN $1::date AND $2::date`, [inicio, fin])
      ]);

      const totApo = Number(aportaciones.rows[0].total);
      const totPag = Number(pagos.rows[0].total);
      const totPre = Number(prestamos.rows[0].total);
      const totDep = Number(depositos.rows[0].total);
      const totRet = Number(retiros.rows[0].total);

      result.rows = [
        { Concepto: 'Aportaciones (Capital Social)', Ingresos: totApo, Egresos: 0, Balance: totApo },
        { Concepto: 'Pagos Recibidos (Préstamos)', Ingresos: totPag, Egresos: 0, Balance: totPag },
        { Concepto: 'Depósitos de Ahorro', Ingresos: totDep, Egresos: 0, Balance: totDep },
        { Concepto: 'Préstamos Desembolsados', Ingresos: 0, Egresos: totPre, Balance: -totPre },
        { Concepto: 'Retiros de Ahorro', Ingresos: 0, Egresos: totRet, Balance: -totRet },
        {
          Concepto: 'TOTAL BALANCE GENERAL',
          Ingresos: totApo + totPag + totDep,
          Egresos: totPre + totRet,
          Balance: (totApo + totPag + totDep) - (totPre + totRet)
        }
      ];
    } else {
      return res.status(400).json({ error: 'Tipo de reporte no válido.' });
    }

    res.json(result.rows);
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/Reporte', async (req, res) => {
  const { tipo, fechaInicio, fechaFin, formato, generadoPor } = req.body || {};
  try {
    const result = await con.query(
      `INSERT INTO "Reporte" (tipo, fecha_inicio, fecha_fin, formato, generado_por, fecha_generacion)
       VALUES ($1, $2, $3, $4, $5, NOW()) RETURNING *`,
      [tipo, fechaInicio || null, fechaFin || null, formato || 'pantalla', generadoPor || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (e) {
    respuestaError(res, e);
  }
});

// ================================================================
// AHORROS
// ================================================================
app.get('/api/Cuenta_ahorro/:id/movimientos', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID de cuenta inválido.' });

  try {
    const result = await con.query(
      `SELECT * FROM "Movimiento_ahorro" WHERE id_cuenta = $1 ORDER BY fecha DESC, id_movimiento DESC`,
      [id]
    );
    res.json(result.rows);
  } catch (e) {
    respuestaError(res, e);
  }
});

async function registrarMovimientoAhorro(req, res, tipo) {
  const id = Number(req.params.id);
  const client = await con.connect();

  try {
    if (!Number.isInteger(id) || id <= 0) throw new Error('ID de cuenta inválido.');
    const montoNum = validarNumeroPositivo(req.body?.monto, 'El monto');
    const descripcion = String(req.body?.descripcion || (tipo === 'deposito' ? 'Depósito en caja' : 'Retiro en caja')).trim();

    await client.query('BEGIN');

    const cuentaRes = await client.query(
      `SELECT saldo, estado FROM "Cuenta_ahorro" WHERE id_cuenta = $1 FOR UPDATE`,
      [id]
    );

    if (cuentaRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Cuenta no encontrada.' });
    }

    if (cuentaRes.rows[0].estado !== 'activa') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'La cuenta no está activa.' });
    }

    const saldoAnterior = Number(cuentaRes.rows[0].saldo);
    if (tipo === 'retiro' && saldoAnterior < montoNum) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Fondos insuficientes.' });
    }

    const saldoPosterior = tipo === 'deposito'
      ? saldoAnterior + montoNum
      : saldoAnterior - montoNum;

    await client.query(
      `INSERT INTO "Movimiento_ahorro"
       (id_cuenta, tipo, monto, fecha, saldo_anterior, saldo_posterior, referencia)
       VALUES ($1, $2, $3, NOW(), $4, $5, $6)`,
      [id, tipo, montoNum, saldoAnterior, saldoPosterior, descripcion]
    );

    // El trigger SQL actualiza Cuenta_ahorro.saldo.
    await client.query('COMMIT');
    res.status(201).json({ ok: true, saldo: saldoPosterior });
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    respuestaError(res, e, 400);
  } finally {
    client.release();
  }
}

app.post('/api/Cuenta_ahorro/:id/deposito', (req, res) => registrarMovimientoAhorro(req, res, 'deposito'));
app.post('/api/Cuenta_ahorro/:id/retiro', (req, res) => registrarMovimientoAhorro(req, res, 'retiro'));

// ================================================================
// PRÉSTAMOS
// ================================================================
app.get('/api/Prestamo/:id/evaluar', async (req, res) => {
  const id = Number(req.params.id);
  try {
    const prestamoRes = await con.query(`SELECT * FROM "Prestamo" WHERE id_prestamo = $1`, [id]);
    if (prestamoRes.rows.length === 0) return res.status(404).json({ error: 'Préstamo no encontrado.' });

    const p = prestamoRes.rows[0];
    const monto = Number(p.monto);
    const tasa = Number(p.tasa_interes);
    const plazo = Number(p.plazo_meses);

    const tasaMensual = (tasa / 100) / 12;
    const cuota = tasaMensual === 0
      ? monto / plazo
      : (monto * tasaMensual * Math.pow(1 + tasaMensual, plazo)) /
        (Math.pow(1 + tasaMensual, plazo) - 1);

    let puntos = 100;
    const observaciones = ['Socio verificado.'];

    if (monto > 100000) {
      puntos -= 20;
      observaciones.push('Monto elevado. Requiere aprobación del comité.');
    } else if (monto > 50000) {
      puntos -= 10;
      observaciones.push('Monto moderado-alto.');
    }
    if (plazo > 24) {
      puntos -= 15;
      observaciones.push('Plazo extendido.');
    }

    const recomendacion = puntos < 70 ? 'RECHAZAR' : puntos <= 85 ? 'REVISAR' : 'APROBAR';

    res.json({
      monto,
      tasa,
      plazo,
      cuotaMensual: Number(cuota.toFixed(2)),
      puntos,
      recomendacion,
      observaciones
    });
  } catch (e) {
    respuestaError(res, e);
  }
});

app.get('/api/Prestamo/:id/amortizacion', async (req, res) => {
  try {
    const result = await con.query(
      `SELECT * FROM "Cuota" WHERE id_prestamo = $1 ORDER BY numero_cuota ASC`,
      [Number(req.params.id)]
    );
    res.json(result.rows);
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/Prestamo/:id/generar_cuotas', async (req, res) => {
  const id = Number(req.params.id);

  const client = await con.connect();

  try {
    await client.query('BEGIN');

    const prestamoRes = await client.query(
      `SELECT * FROM "Prestamo" WHERE id_prestamo = $1 FOR UPDATE`,
      [id]
    );

    if (prestamoRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Préstamo no encontrado.' });
    }

    const p = prestamoRes.rows[0];
    if (!['aprobado', 'desembolsado', 'activo'].includes(p.estado)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El préstamo debe estar aprobado o desembolsado para generar cuotas.' });
    }

    const countRes = await client.query(`SELECT COUNT(*) FROM "Cuota" WHERE id_prestamo = $1`, [id]);
    if (Number(countRes.rows[0].count) > 0) {
      await client.query('ROLLBACK');
      return res.json({ ok: true, message: 'Las cuotas ya fueron generadas.' });
    }

    const monto = Number(p.monto);
    const tasaMensual = (Number(p.tasa_interes) / 100) / 12;
    const plazo = Number(p.plazo_meses);

    let cuotaFija = tasaMensual === 0
      ? monto / plazo
      : (monto * tasaMensual * Math.pow(1 + tasaMensual, plazo)) /
        (Math.pow(1 + tasaMensual, plazo) - 1);

    let saldo = monto;
    const fechaBase = p.fecha_aprobacion ? new Date(p.fecha_aprobacion) : new Date();

    for (let i = 1; i <= plazo; i++) {
      const interes = saldo * tasaMensual;
      let capital = cuotaFija - interes;
      let totalCuota = cuotaFija;

      if (i === plazo) {
        capital = saldo;
        totalCuota = capital + interes;
      }

      saldo = Math.max(0, saldo - capital);
      const fecha = new Date(fechaBase);
      fecha.setMonth(fecha.getMonth() + i);

      await client.query(
        `INSERT INTO "Cuota"
         (id_prestamo, numero_cuota, montol_capital, monto_interes, monto_total, fecha_vencimiento, estado)
         VALUES ($1, $2, $3, $4, $5, $6, 'pendiente')`,
        [
          id,
          i,
          Number(capital.toFixed(2)),
          Number(interes.toFixed(2)),
          Number(totalCuota.toFixed(2)),
          fecha.toISOString().slice(0, 10)
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ ok: true, cuotasGeneradas: plazo });
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    respuestaError(res, e);
  } finally {
    client.release();
  }
});

// ================================================================
// PAGOS
// ================================================================
app.post('/api/Pago', async (req, res) => {
  const data = toSnakeCase(req.body);
  const idCuota = Number(data.id_cuota);
  const idPrestamo = Number(data.id_prestamo);

  if (!Number.isInteger(idCuota) || idCuota <= 0 || !Number.isInteger(idPrestamo) || idPrestamo <= 0) {
    return res.status(400).json({ error: 'Préstamo y cuota son obligatorios y deben ser válidos.' });
  }

  const metodosValidos = new Set(['efectivo', 'transferencia', 'cheque']);
  const metodo = String(data.metodo || 'efectivo').toLowerCase();
  if (!metodosValidos.has(metodo)) {
    return res.status(400).json({ error: 'Método de pago inválido.' });
  }

  const fechaPagoTexto = String(data.fecha_pago || '').trim();
  const fechaPago = fechaPagoTexto ? new Date(`${fechaPagoTexto}T12:00:00`) : new Date();
  if (Number.isNaN(fechaPago.getTime())) {
    return res.status(400).json({ error: 'Fecha de pago inválida.' });
  }

  const client = await con.connect();
  try {
    await client.query('BEGIN');

    const cuotaRes = await client.query(
      `SELECT c.*, c.fecha_vencimiento::text AS fecha_vencimiento_text, p.estado AS estado_prestamo
         FROM "Cuota" c
         JOIN "Prestamo" p ON p.id_prestamo = c.id_prestamo
        WHERE c.id_cuota = $1 AND c.id_prestamo = $2
        FOR UPDATE OF c`,
      [idCuota, idPrestamo]
    );

    if (cuotaRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'La cuota no pertenece al préstamo seleccionado.' });
    }

    const cuota = cuotaRes.rows[0];
    if (cuota.estado === 'pagada') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'La cuota ya está pagada.' });
    }
    if (!['aprobado', 'desembolsado', 'activo', 'mora'].includes(cuota.estado_prestamo)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `El préstamo en estado ${cuota.estado_prestamo} no admite pagos.` });
    }

    const montoCuota = Number(cuota.monto_total);
    if (!Number.isFinite(montoCuota) || montoCuota <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'La cuota seleccionada no tiene un monto válido.' });
    }
    const moraPrevia = Number(cuota.mora_acumulada || 0);
    const vencimiento = new Date(`${cuota.fecha_vencimiento_text}T12:00:00`);
    const pagoDia = new Date(fechaPago);
    pagoDia.setHours(12, 0, 0, 0);
    vencimiento.setHours(12, 0, 0, 0);

    const MS_DIA = 24 * 60 * 60 * 1000;
    const diasMora = pagoDia > vencimiento ? Math.floor((pagoDia - vencimiento) / MS_DIA) : 0;
    const moraCalculada = Number((montoCuota * 0.001 * diasMora).toFixed(2));
    const moraPagada = Number(Math.max(moraPrevia, moraCalculada).toFixed(2));
    const totalPagado = Number((montoCuota + moraPagada).toFixed(2));

    const result = await client.query(
      `INSERT INTO "Pago"
       (id_cuota, id_prestamo, monto_cuota, mora_pagada, dias_mora, monto_pagado,
        fecha_pago, metodo, referencia, registrado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        idCuota,
        idPrestamo,
        montoCuota,
        moraPagada,
        diasMora,
        totalPagado,
        fechaPago,
        metodo,
        data.referencia ? String(data.referencia).trim().slice(0, 100) : null,
        req.usuario.id_usuario
      ]
    );

    await client.query(
      `UPDATE "Cuota"
          SET estado = 'pagada', mora_acumulada = $2
        WHERE id_cuota = $1`,
      [idCuota, moraPagada]
    );

    await client.query('COMMIT');
    res.status(201).json({
      ...result.rows[0],
      message: 'Pago registrado correctamente.'
    });
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Esta cuota ya tiene un pago registrado.' });
    }
    respuestaError(res, e);
  } finally {
    client.release();
  }
});

// ================================================================
// GESTIÓN DE USUARIOS - SOLO ADMINISTRADOR
// Las contraseñas SIEMPRE se guardan con bcrypt.
// ================================================================
app.get('/api/Usuario', soloRoles('admin'), async (_req, res) => {
  try {
    const result = await con.query(
      `SELECT id_usuario, username, email, rol, sesion_activa, intentos_fallidos,
              fecha_creacion, ultimo_acceso, estado
         FROM "Usuario"
        ORDER BY id_usuario`
    );
    res.json(result.rows);
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/Usuario', soloRoles('admin'), async (req, res) => {
  const data = toSnakeCase(req.body);
  const username = String(data.username || '').trim();
  const password = String(data.password || data.contrasena || '');
  const email = data.email ? String(data.email).trim() : null;
  const rol = String(data.rol || 'cajero').toLowerCase();
  const estado = String(data.estado || 'activo').toLowerCase();

  if (!username || password.length < 8) {
    return res.status(400).json({ error: 'Usuario y contraseña de al menos 8 caracteres son obligatorios.' });
  }
  if (!['admin', 'cajero', 'socio'].includes(rol)) {
    return res.status(400).json({ error: 'Rol inválido. Use admin, cajero o socio.' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await con.query(
      `INSERT INTO "Usuario" (username, password_hash, email, rol, estado)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_usuario, username, email, rol, estado, fecha_creacion`,
      [username, passwordHash, email, rol, estado]
    );
    res.status(201).json(result.rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'El usuario o correo ya existe.' });
    respuestaError(res, e);
  }
});

// El restablecimiento de contraseñas desde Administración de Usuarios está deshabilitado.
// Los usuarios pueden usar los flujos personales de recuperación y perfil.

app.put('/api/Usuario/:id', soloRoles('admin'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'ID de usuario inválido.' });
  const data = toSnakeCase(req.body);
  const campos = [];
  const valores = [];

  function agregar(campo, valor) {
    valores.push(valor);
    campos.push(`"${campo}" = $${valores.length}`);
  }

  try {
    if (data.username !== undefined) agregar('username', String(data.username).trim());
    if (data.email !== undefined) agregar('email', data.email ? String(data.email).trim() : null);
    if (data.estado !== undefined) agregar('estado', String(data.estado).toLowerCase());
    if (data.rol !== undefined) {
      const rol = String(data.rol).toLowerCase();
      if (!['admin', 'cajero', 'socio'].includes(rol)) {
        return res.status(400).json({ error: 'Rol inválido.' });
      }
      agregar('rol', rol);
    }
    const nuevaPassword = data.password || data.contrasena;
    if (nuevaPassword !== undefined) return res.status(403).json({ error: 'No está permitido cambiar contraseñas desde Administración de Usuarios.' });


    if (!campos.length) return res.status(400).json({ error: 'No se recibieron cambios.' });
    valores.push(id);

    const result = await con.query(
      `UPDATE "Usuario"
          SET ${campos.join(', ')}
        WHERE id_usuario = $${valores.length}
        RETURNING id_usuario, username, email, rol, estado, sesion_activa, fecha_creacion, ultimo_acceso`,
      valores
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    res.json(result.rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'El usuario o correo ya existe.' });
    respuestaError(res, e);
  }
});

// Eliminación segura: conserva registros que tengan referencias financieras.
app.delete('/api/Usuario/:id', soloRoles('admin'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido.' });
  if (id === Number(req.usuario.id_usuario)) return res.status(403).json({ error: 'No puedes eliminar tu propia cuenta.' });
  const client = await con.connect();
  try {
    await client.query('BEGIN');
    // Serializa operaciones administrativas concurrentes sobre el último administrador.
    await client.query('SELECT pg_advisory_xact_lock(729001)');
    const usuario = await client.query('SELECT id_usuario, rol, estado FROM "Usuario" WHERE id_usuario=$1 FOR UPDATE', [id]);
    if (!usuario.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Usuario no encontrado.' }); }
    if (usuario.rows[0].rol === 'admin' && usuario.rows[0].estado === 'activo') {
      const activos = await client.query('SELECT COUNT(*)::int AS total FROM "Usuario" WHERE rol=$1 AND estado=$2', ['admin','activo']);
      if (activos.rows[0].total <= 1) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'No se puede eliminar el último administrador activo.' }); }
    }
    await client.query('SAVEPOINT intentar_borrar');
    let accion = 'eliminado';
    try {
      await client.query('DELETE FROM "Usuario" WHERE id_usuario=$1', [id]);
      await client.query('RELEASE SAVEPOINT intentar_borrar');
    } catch (e) {
      await client.query('ROLLBACK TO SAVEPOINT intentar_borrar');
      if (e.code !== '23503') throw e;
      await client.query('UPDATE "Usuario" SET estado=$1 WHERE id_usuario=$2', ['inactivo', id]);
      accion = 'desactivado';
    }
    await client.query('COMMIT');
    res.json({ ok: true, id, accion, mensaje: accion === 'desactivado' ? 'Usuario desactivado: conserva registros relacionados.' : 'Usuario eliminado definitivamente.' });
  } catch(e) { await client.query('ROLLBACK').catch(()=>{}); respuestaError(res,e); }
  finally { client.release(); }
});

// ================================================================
// CRUD GENÉRICO CONTROLADO
// ================================================================
app.get('/api/:tabla', async (req, res) => {
  const { tabla } = req.params;
  if (!tablaValida(tabla)) return res.status(404).json({ error: 'Recurso no válido.' });

  try {
    let text = `SELECT * FROM "${tabla}"`;
    const values = [];

    if (tabla === 'Pago' && req.query.prestamoId) {
      text += ' WHERE id_prestamo = $1';
      values.push(Number(req.query.prestamoId));
    }

    text += ` ORDER BY "${TABLES[tabla].pk}" ASC`;
    const result = await con.query(text, values);

    // Nunca exponer password_hash en listados de usuarios.
    if (tabla === 'Usuario') {
      return res.json(result.rows.map(({ password_hash, ...u }) => u));
    }

    res.json(result.rows);
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/:tabla', async (req, res) => {
  const { tabla } = req.params;
  if (!tablaValida(tabla)) return res.status(404).json({ error: 'Recurso no válido.' });
  if (['Pago', 'Reporte'].includes(tabla)) return res.status(405).json({ error: 'Use el endpoint específico de este recurso.' });

  try {
    const data = toSnakeCase(req.body);
    delete data[TABLES[tabla].pk];

    if (tabla === 'Socio') {
      if (!['admin', 'cajero'].includes(req.usuario.rol)) return res.status(403).json({ error: 'No tiene permiso para registrar socios.' });
      if (data.id_usuario != null && data.id_usuario !== '') {
        const valid = await con.query(`SELECT u.id_usuario FROM "Usuario" u
          WHERE u.id_usuario = $1 AND u.rol = 'socio' AND u.estado = 'activo'
          AND NOT EXISTS (SELECT 1 FROM "Socio" s WHERE s.id_usuario = u.id_usuario)`, [data.id_usuario]);
        if (!valid.rows.length) return res.status(409).json({ error: 'La cuenta no existe, no es socio o ya está vinculada.' });
      } else data.id_usuario = null;
    }
    const keys = Object.keys(data);
    if (keys.length === 0) return res.status(400).json({ error: 'No se recibieron datos.' });

    const columns = keys.map(k => `"${k}"`).join(', ');
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
    const result = await con.query(
      `INSERT INTO "${tabla}" (${columns}) VALUES (${placeholders}) RETURNING *`,
      keys.map(k => data[k])
    );

    res.status(201).json(result.rows[0]);
  } catch (e) {
    respuestaError(res, e);
  }
});

app.put('/api/:tabla/:id', async (req, res) => {
  const { tabla, id } = req.params;
  if (!tablaValida(tabla)) return res.status(404).json({ error: 'Recurso no válido.' });

  try {
    const data = toSnakeCase(req.body);
    const pk = TABLES[tabla].pk; // ✅ Cuenta_ahorro usa id_cuenta correctamente.
    delete data[pk];

    if (tabla === 'Socio') {
      if (!['admin', 'cajero'].includes(req.usuario.rol)) return res.status(403).json({ error: 'No tiene permiso para modificar socios.' });
      if (data.id_usuario != null && data.id_usuario !== '') {
        const valid = await con.query(`SELECT u.id_usuario FROM "Usuario" u
          WHERE u.id_usuario = $1 AND u.rol = 'socio' AND u.estado = 'activo'
          AND NOT EXISTS (SELECT 1 FROM "Socio" s WHERE s.id_usuario = u.id_usuario AND s.id_socio <> $2)`, [data.id_usuario, Number(id)]);
        if (!valid.rows.length) return res.status(409).json({ error: 'La cuenta no existe, no es socio o pertenece a otro socio.' });
      } else data.id_usuario = null;
    }
    const keys = Object.keys(data);
    if (keys.length === 0) return res.status(400).json({ error: 'No se recibieron cambios.' });

    const updates = keys.map((k, i) => `"${k}" = $${i + 1}`).join(', ');
    const values = keys.map(k => data[k]);
    values.push(Number(id));

    const result = await con.query(
      `UPDATE "${tabla}" SET ${updates} WHERE "${pk}" = $${values.length} RETURNING *`,
      values
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Registro no encontrado.' });
    res.json(result.rows[0]);
  } catch (e) {
    respuestaError(res, e);
  }
});

// La eliminación genérica se limita exclusivamente a socios.
app.delete('/api/:tabla/:id', soloRoles('admin', 'cajero'), async (req, res) => {
  const { tabla } = req.params;
  if (tabla !== 'Socio') return res.status(403).json({ error: 'La eliminación de este módulo no está autorizada por esta ruta.' });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido.' });
  const client = await con.connect();
  try {
    await client.query('BEGIN');
    const socio = await client.query('SELECT id_socio, estado FROM "Socio" WHERE id_socio=$1 FOR UPDATE', [id]);
    if (!socio.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Socio no encontrado.' }); }
    await client.query('SAVEPOINT intentar_borrar');
    let accion = 'eliminado';
    try {
      await client.query('DELETE FROM "Socio" WHERE id_socio=$1', [id]);
      await client.query('RELEASE SAVEPOINT intentar_borrar');
    } catch(e) {
      await client.query('ROLLBACK TO SAVEPOINT intentar_borrar');
      if (e.code !== '23503') throw e;
      await client.query('UPDATE "Socio" SET estado=$1 WHERE id_socio=$2', ['inactivo', id]);
      accion = 'desactivado';
    }
    await client.query('COMMIT');
    res.json({ ok:true, id, accion, mensaje: accion === 'desactivado' ? 'Socio desactivado: se conserva su historial financiero.' : 'Socio eliminado definitivamente.' });
  } catch(e) { await client.query('ROLLBACK').catch(()=>{}); respuestaError(res,e); }
  finally { client.release(); }
});

// ================================================================
// MANEJO DE RUTAS/API NO ENCONTRADAS
// ================================================================
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API no encontrado.' });
});

inicializarBaseDeDatos()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`🌐🚀 COOPBARAHONA: http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('❌ No se pudo inicializar PostgreSQL:', err.message);
    process.exit(1);
  });
