const fs = require('fs');
const assert = require('assert');

const server = fs.readFileSync(require('path').join(__dirname, '..', 'server.js'), 'utf8');
const sql = fs.readFileSync(require('path').join(__dirname, '..', 'database', 'CooperativaDBfinal.sql'), 'utf8');

assert(server.includes("require('bcryptjs')"), 'Falta bcryptjs');
assert(server.includes('bcrypt.hash'), 'Falta hash de contraseñas');
assert(server.includes('bcrypt.compare'), 'Falta comparación bcrypt');
assert(server.includes("require('jsonwebtoken')"), 'Falta jsonwebtoken');
assert(server.includes('jwt.verify'), 'Falta validación JWT');
assert(server.includes("app.use('/api', autenticarToken)"), 'Las rutas API no están protegidas');
assert(server.includes("'/api/auth/forgot-password'"), 'Falta recuperación de contraseña');
assert(server.includes("'/api/auth/reset-password'"), 'Falta restablecimiento de contraseña');
assert(server.includes("'/api/auth/change-password'"), 'Falta cambio de contraseña');
assert(server.includes("['admin', 'cajero', 'socio']"), 'Faltan roles');
assert(sql.includes('reset_token_hash'), 'Faltan columnas de recuperación');
assert(sql.includes('reset_intentos'), 'Falta el contador de intentos del código');
assert(server.includes("'/api/auth/verify-code'"), 'Falta la verificación del código por correo');
assert(server.includes('api.brevo.com/v3/smtp/email'), 'Falta el envío de correo (API de Brevo)');
assert(server.includes('crypto.randomInt'), 'El código debe generarse con un generador seguro');
assert(server.includes('RESET_MAX_INTENTOS'), 'Falta el límite de intentos del código');
assert(!server.includes('respuesta.resetToken'), 'El código/token NO debe devolverse al navegador desde forgot-password');
assert(!/forgot-password[\s\S]{0,1800}res\.json\(\{[^}]*codigo/.test(server), 'forgot-password no debe devolver el código');
assert(!sql.includes("'admin123'"), 'SQL contiene contraseña antigua en texto plano');

assert(server.includes("'/api/auth/change-password/request-code'"), 'Falta el envío de código para cambiar la contraseña');
console.log('✅ Pruebas estáticas de seguridad completadas.');

assert(server.includes('req.usuario.id_usuario'), 'Los pagos deben registrar el usuario autenticado');
assert(server.includes('mora_pagada'), 'El backend debe registrar la mora pagada');
assert(server.includes('dias_mora'), 'El backend debe registrar los días de mora');
assert(sql.includes('CONSTRAINT uq_pago_cuota UNIQUE (id_cuota)'), 'Debe impedirse más de un pago completo por cuota');
assert(sql.includes('mora_pagada'), 'La tabla Pago debe separar la mora');
