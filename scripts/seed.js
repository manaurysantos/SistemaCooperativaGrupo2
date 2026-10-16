require('dotenv').config({
  path: require('path').join(__dirname, '..', '.env'),
  quiet: true
});

const { Client } = require('pg');
const bcrypt = require('bcryptjs');

const con = new Client({
  host: process.env.PGHOST || 'localhost',
  user: process.env.PGUSER || 'postgres',
  port: Number(process.env.PGPORT || 5432),
  password: process.env.PGPASSWORD,
  database: process.env.PGDATABASE || 'CooperativaDBfinal'
});

// Usuarios iniciales de prueba.
// Solo se crean si no existen.
// No se modifican las contraseñas de usuarios existentes.
const usuarios = [
  {
    username: 'admin',
    password: 'Admin123!',
    email: process.env.SEED_ADMIN_EMAIL ||
      'admin@coopbarahona.local',
    rol: 'admin'
  },
  {
    username: 'cajero',
    password: 'Cajero123!',
    email: process.env.SEED_CAJERO_EMAIL ||
      'cajero@coopbarahona.local',
    rol: 'cajero'
  },
  {
    username: 'socio',
    password: 'Socio123!',
    email: process.env.SEED_SOCIO_EMAIL ||
      'socio@coopbarahona.local',
    rol: 'socio'
  }
];

async function crearUsuario(u) {
  const username = u.username.trim();
  const email = u.email.trim().toLowerCase();

  // Verificar si el username existe.
  const existente = await con.query(
    `SELECT id_usuario
     FROM "Usuario"
     WHERE username = $1`,
    [username]
  );

  if (existente.rows.length > 0) {
    console.log(
      `Usuario "${username}" ya existe. Se conserva sin cambios.`
    );
    return;
  }

  // Verificar si el correo ya pertenece a otro usuario.
  const correoExistente = await con.query(
    `SELECT id_usuario
     FROM "Usuario"
     WHERE LOWER(email) = $1`,
    [email]
  );

  if (correoExistente.rows.length > 0) {
    console.log(
      `No se creó "${username}": correo ${email} ya registrado.`
    );
    return;
  }

  // Cifrar contraseña únicamente para usuarios nuevos.
  const hash = await bcrypt.hash(u.password, 12);

  // Evitar conflictos con cualquier índice UNIQUE.
  const resultado = await con.query(
    `INSERT INTO "Usuario"
       (username, password_hash, email, rol, estado)
     VALUES ($1, $2, $3, $4, 'activo')
     ON CONFLICT DO NOTHING
     RETURNING id_usuario`,
    [username, hash, email, u.rol]
  );

  if (resultado.rowCount === 1) {
    console.log(`Usuario "${username}" creado correctamente.`);
  } else {
    console.log(
      `Usuario "${username}" omitido por conflicto de datos.`
    );
  }
}

async function verificarSocio() {
  const resultado = await con.query(
    `SELECT id_usuario
     FROM "Usuario"
     WHERE username = $1`,
    ['socio']
  );

  if (resultado.rows.length === 0) {
    console.log('No existe el usuario socio de prueba.');
    return;
  }

  const idUsuario = resultado.rows[0].id_usuario;

  // No duplicar perfiles asociados al mismo usuario.
  const socioExistente = await con.query(
    `SELECT id_usuario
     FROM "Socio"
     WHERE id_usuario = $1`,
    [idUsuario]
  );

  if (socioExistente.rows.length > 0) {
    console.log(
      'El usuario socio ya tiene su perfil vinculado.'
    );
    return;
  }

  const dni = '001-9999999-9';

  // No reasignar un socio existente a otro usuario.
  const dniExistente = await con.query(
    `SELECT id_usuario
     FROM "Socio"
     WHERE dni = $1`,
    [dni]
  );

  if (dniExistente.rows.length > 0) {
    console.log(
      'El DNI de prueba ya existe. No se modificó su vínculo.'
    );
    return;
  }

  // Crear únicamente el socio inicial faltante.
  const emailSocio = usuarios.find(
    u => u.username === 'socio'
  ).email.trim().toLowerCase();

  await con.query(
    `INSERT INTO "Socio"
       (id_usuario, nombre, apellido, dni, email,
        telefono, direccion, estado)
     VALUES
       ($1, 'Usuario', 'Socio', $2, $3,
        '809-555-0199',
        'Barahona, República Dominicana', 'activo')
     ON CONFLICT DO NOTHING`,
    [idUsuario, dni, emailSocio]
  );

  console.log('Verificación del perfil socio completada.');
}

async function ejecutarSeed() {
  try {
    await con.connect();

    console.log('Conexión con PostgreSQL establecida.');
    console.log('Iniciando verificación de usuarios...');

    for (const usuario of usuarios) {
      await crearUsuario(usuario);
    }

    await verificarSocio();

    console.log('------------------------------------');
    console.log('Proceso seed finalizado correctamente.');
    console.log('No se modificaron usuarios existentes.');
    console.log('No se restablecieron contraseñas.');
    console.log('------------------------------------');

  } catch (error) {
    console.error(
      'Error ejecutando seed:',
      error.message
    );

    process.exitCode = 1;

  } finally {
    await con.end().catch(() => {});
  }
}

ejecutarSeed();
