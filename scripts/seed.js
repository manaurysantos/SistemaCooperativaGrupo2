require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

const con = new Client({
  host: process.env.PGHOST || 'localhost',
  user: process.env.PGUSER || 'postgres',
  port: Number(process.env.PGPORT || 5432),
  password: process.env.PGPASSWORD || 'Angeury',
  database: process.env.PGDATABASE || 'CooperativaDBfinal'
});

const usuarios = [
  // Si defines SEED_ADMIN_EMAIL / SEED_CAJERO_EMAIL / SEED_SOCIO_EMAIL en el .env, se usan esos correos.
  // Si no, se usa uno de prueba y, en usuarios ya existentes, NO se sobrescribe el correo que tengan.
  { username: 'admin',   password: 'Admin123!',  email: 'admin@coopbarahona.local',  emailEnv: process.env.SEED_ADMIN_EMAIL,  rol: 'admin' },
  { username: 'cajero',  password: 'Cajero123!', email: 'cajero@coopbarahona.local', emailEnv: process.env.SEED_CAJERO_EMAIL, rol: 'cajero' },
  { username: 'socio',   password: 'Socio123!',  email: 'socio@coopbarahona.local',  emailEnv: process.env.SEED_SOCIO_EMAIL,  rol: 'socio' }
];

(async () => {
  try {
    await con.connect();
    for (const u of usuarios) {
      const hash = await bcrypt.hash(u.password, 12);
      await con.query(
        `INSERT INTO "Usuario" (username, password_hash, email, rol, estado)
         VALUES ($1,$2,COALESCE($5::text,$3::text),$4,'activo')
         ON CONFLICT (username)
         DO UPDATE SET password_hash = EXCLUDED.password_hash,
                       email = COALESCE($5::text, "Usuario".email),
                       rol = EXCLUDED.rol,
                       estado = 'activo'`,
        [u.username, hash, u.email, u.rol, u.emailEnv || null]
      );
    }

    const socioUser = await con.query(`SELECT id_usuario FROM "Usuario" WHERE username='socio'`);
    if (socioUser.rows.length) {
      await con.query(
        `INSERT INTO "Socio" (id_usuario, nombre, apellido, dni, email, telefono, direccion, estado)
         VALUES ($1,'Usuario','Socio','001-9999999-9','socio@coopbarahona.local','809-555-0199','Barahona, República Dominicana','activo')
         ON CONFLICT (dni) DO UPDATE SET id_usuario = EXCLUDED.id_usuario`,
        [socioUser.rows[0].id_usuario]
      );
    }

    console.log('✅ Usuarios de prueba creados/actualizados con bcrypt.');
    console.log('   admin  / Admin123!');
    console.log('   cajero / Cajero123!');
    console.log('   socio  / Socio123!');
  } catch (e) {
    console.error('❌ Error ejecutando seed:', e.message);
    process.exitCode = 1;
  } finally {
    await con.end().catch(() => {});
  }
})();
