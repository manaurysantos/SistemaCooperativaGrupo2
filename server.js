const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || 'CAMBIA_ESTA_CLAVE_JWT_EN_PRODUCCION_COOPBARAHONA_2026';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';

app.use(express.json());
app.use(express.static(__dirname));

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

async function inicializarBaseDeDatos() {
  await con.query('SELECT 1');
  await asegurarEsquemaPagos();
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

app.post('/api/auth/forgot-password', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Correo electrónico inválido.' });
  }

  try {
    const result = await con.query(
      `SELECT id_usuario, username, email
         FROM "Usuario"
        WHERE LOWER(email) = $1 AND estado = 'activo'
        LIMIT 1`,
      [email]
    );

    // Respuesta uniforme para no revelar si un correo existe.
    if (result.rows.length === 0) {
      return res.json({ ok: true, message: 'Si el correo existe, se generaron instrucciones de recuperación.' });
    }

    const tokenPlano = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(tokenPlano);

    await con.query(
      `UPDATE "Usuario"
          SET reset_token_hash = $1,
              reset_token_expira = NOW() + INTERVAL '30 minutes'
        WHERE id_usuario = $2`,
      [tokenHash, result.rows[0].id_usuario]
    );

    console.log(`🔑 Recuperación ${result.rows[0].username}: token temporal ${tokenPlano}`);

    const respuesta = {
      ok: true,
      message: 'Se generó un código de recuperación válido por 30 minutos.'
    };

    // En modo académico/desarrollo se devuelve el token para poder probar
    // sin configurar un servidor SMTP. En producción NO se devuelve.
    if (process.env.NODE_ENV !== 'production') {
      respuesta.resetToken = tokenPlano;
    }

    res.json(respuesta);
  } catch (e) {
    respuestaError(res, e);
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const nueva = String(req.body?.nuevaContrasena || req.body?.password || '');

  if (!token || nueva.length < 8) {
    return res.status(400).json({ error: 'Token válido y contraseña de al menos 8 caracteres son obligatorios.' });
  }

  try {
    const tokenHash = hashResetToken(token);
    const result = await con.query(
      `SELECT id_usuario
         FROM "Usuario"
        WHERE reset_token_hash = $1
          AND reset_token_expira > NOW()
          AND estado = 'activo'
        LIMIT 1`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'El código de recuperación es inválido o expiró.' });
    }

    const passwordHash = await bcrypt.hash(nueva, 12);
    await con.query(
      `UPDATE "Usuario"
          SET password_hash = $1,
              reset_token_hash = NULL,
              reset_token_expira = NULL,
              sesion_activa = FALSE
        WHERE id_usuario = $2`,
      [passwordHash, result.rows[0].id_usuario]
    );

    res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
  } catch (e) {
    respuestaError(res, e);
  }
});

// Desde aquí todas las rutas /api requieren un JWT válido.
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

app.post('/api/auth/change-password', async (req, res) => {
  const actual = String(req.body?.contrasenaActual || '');
  const nueva = String(req.body?.nuevaContrasena || '');
  if (!actual || nueva.length < 8) {
    return res.status(400).json({ error: 'Indica la contraseña actual y una nueva de al menos 8 caracteres.' });
  }

  try {
    const result = await con.query(
      `SELECT password_hash FROM "Usuario" WHERE id_usuario = $1`,
      [req.usuario.id_usuario]
    );
    if (!result.rows.length || !(await bcrypt.compare(actual, result.rows[0].password_hash))) {
      return res.status(400).json({ error: 'La contraseña actual no es correcta.' });
    }

    const passwordHash = await bcrypt.hash(nueva, 12);
    await con.query(
      `UPDATE "Usuario" SET password_hash = $1 WHERE id_usuario = $2`,
      [passwordHash, req.usuario.id_usuario]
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

app.put('/api/Usuario/:id', soloRoles('admin'), async (req, res) => {
  const id = Number(req.params.id);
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
    if (nuevaPassword !== undefined && String(nuevaPassword).length) {
      if (String(nuevaPassword).length < 8) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres.' });
      }
      agregar('password_hash', await bcrypt.hash(String(nuevaPassword), 12));
    }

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

app.delete('/api/Usuario/:id', soloRoles('admin'), async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.usuario.id_usuario) {
    return res.status(400).json({ error: 'No puedes eliminar tu propio usuario mientras tienes la sesión iniciada.' });
  }
  try {
    const result = await con.query(
      `DELETE FROM "Usuario" WHERE id_usuario = $1 RETURNING id_usuario`,
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    res.json({ ok: true, id });
  } catch (e) {
    if (e.code === '23503') {
      return res.status(409).json({ error: 'Este usuario está relacionado con otros registros. Puedes cambiar su estado a inactivo.' });
    }
    respuestaError(res, e);
  }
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

app.delete('/api/:tabla/:id', async (req, res) => {
  const { tabla, id } = req.params;
  if (!tablaValida(tabla)) return res.status(404).json({ error: 'Recurso no válido.' });

  try {
    const pk = TABLES[tabla].pk; // ✅ Corrige id_cuenta para Cuenta_ahorro.
    const result = await con.query(
      `DELETE FROM "${tabla}" WHERE "${pk}" = $1 RETURNING "${pk}"`,
      [Number(id)]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Registro no encontrado.' });
    res.json({ ok: true, id: result.rows[0][pk] });
  } catch (e) {
    // 23503 = foreign_key_violation
    if (e.code === '23503') {
      return res.status(409).json({
        error: 'No se puede eliminar este registro porque tiene información relacionada en otros módulos.'
      });
    }
    respuestaError(res, e);
  }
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
