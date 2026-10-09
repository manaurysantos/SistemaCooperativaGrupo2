# COOPBARAHONA - Proyecto Final

Sistema web de gestión de cooperativa con PostgreSQL, Node.js y Express.

## Seguridad implementada

- Contraseñas con bcrypt (`bcryptjs`, costo 12).
- Autenticación con JWT.
- Protección de todas las rutas `/api`.
- Roles: `admin`, `cajero`, `socio`.
- Administración de usuarios solo para `admin`.
- Portal privado para el socio, limitado a sus propios datos.
- Cambio de contraseña autenticado.
- Recuperación de contraseña con código de 6 dígitos enviado por correo (válido 10 min, máximo 5 intentos, reenvío cada 60 s).
- El backend nunca devuelve `password_hash`.

## Instalación desde cero

1. En pgAdmin crea la base `CooperativaDBfinal` usando la Sección A de `database/CooperativaDBfinal.sql`.
2. Abre Query Tool dentro de `CooperativaDBfinal` y ejecuta desde la Sección B hasta el final.
3. Abre CMD/PowerShell en la carpeta del proyecto y ejecuta:

```bash
npm install
npm run seed
npm test
npm start
```

4. Abre:

```text
http://localhost:3000/login.html
```

## Usuarios de prueba

| Rol | Usuario | Contraseña |
|---|---|---|
| Administrador | `admin` | `Admin123!` |
| Cajero | `cajero` | `Cajero123!` |
| Socio | `socio` | `Socio123!` |

El comando `npm run seed` genera hashes bcrypt; las claves anteriores no se guardan en texto plano en PostgreSQL.

## PostgreSQL

Valores predeterminados del proyecto:

```text
host: localhost
port: 5432
user: postgres
password: Angeury
database: CooperativaDBfinal
```

Puedes cambiarlos con variables de entorno: `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`.

## JWT

Para una presentación local funcionará con la clave de desarrollo incluida. Para producción configura:

```text
JWT_SECRET=una_clave_larga_aleatoria
```

## Recuperación de contraseña por correo

Flujo: **correo → código de 6 dígitos recibido por email → nueva contraseña**.

- El código se genera en el servidor, se envía al correo del usuario y **nunca** se devuelve al navegador.
- Se guarda cifrado (HMAC-SHA256), expira a los 10 minutos y se bloquea tras 5 intentos fallidos.
- Solo después de validar el código se habilita el formulario de nueva contraseña.
- Para enviar correos se usa la API de **Brevo** (https://www.brevo.com), que envía a cualquier correo sin dominio propio:

1. Copia `.env.example` como `.env`.
2. Crea una cuenta gratis en Brevo y verifica tu correo como remitente (*Senders, Domains & Dedicated IPs → Senders*).
3. Genera una API key (*SMTP & API → API Keys*) y ponla en `BREVO_API_KEY`. Pon el correo verificado en `MAIL_FROM_EMAIL`.
4. Cada usuario debe tener registrado su correo real (desde `usuarios.html`, o con `SEED_ADMIN_EMAIL` en el `.env` antes de `npm run seed`).
5. Prueba con `npm run test-correo -- tucorreo@gmail.com` (solo es una prueba) y reinicia con `npm start`.

Si Brevo no está configurado, el servidor avisa y muestra el código **solo en la consola** (útil para pruebas locales).

## Pruebas

```bash
npm test
```

## Administración

- `usuarios.html`: crear usuarios, cambiar roles, activar/inactivar cuentas y cambiar claves.
- `perfil.html`: cambio de contraseña del usuario conectado.
- `socio-portal.html`: portal restringido al rol socio.


## Actualizar una base existente

Si ya tienes `CooperativaDBfinal` creada y no quieres perder datos, ejecuta en pgAdmin:

```text
database/ACTUALIZACION_PAGOS.sql
```

La migración añade `monto_cuota`, `mora_pagada` y `dias_mora` a `Pago`, y evita registrar dos pagos completos para la misma cuota.

## Lógica de pagos corregida

- El navegador ya no decide el monto definitivo del pago.
- El backend obtiene el monto real de la cuota desde PostgreSQL.
- La mora se calcula en el servidor a 0.1% diario, según la regla actual del proyecto.
- Se guardan por separado cuota, mora, días de mora y total pagado.
- `registrado_por` siempre proviene del usuario autenticado por JWT.
- La operación usa una transacción PostgreSQL aislada para evitar inconsistencias concurrentes.


