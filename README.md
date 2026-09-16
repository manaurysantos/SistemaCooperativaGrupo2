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
- Recuperación de contraseña con token aleatorio, guardado como SHA-256 y válido por 30 minutos.
- El backend nunca devuelve `password_hash`.

## Instalación desde cero

1. En pgAdmin crea la base `CooperativaDBfinal` usando la Sección A de `Base de Datos/CooperativaDBfinal.sql`.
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

## Recuperación de contraseña

En modo de desarrollo, después de ingresar el correo, el servidor devuelve el token temporal al formulario para poder probar la recuperación sin un servicio de correo. En `NODE_ENV=production` el token no se devuelve al navegador; se debe conectar un proveedor SMTP/email para enviarlo.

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
Base de Datos/ACTUALIZACION_PAGOS.sql
```

La migración añade `monto_cuota`, `mora_pagada` y `dias_mora` a `Pago`, y evita registrar dos pagos completos para la misma cuota.

## Lógica de pagos corregida

- El navegador ya no decide el monto definitivo del pago.
- El backend obtiene el monto real de la cuota desde PostgreSQL.
- La mora se calcula en el servidor a 0.1% diario, según la regla actual del proyecto.
- Se guardan por separado cuota, mora, días de mora y total pagado.
- `registrado_por` siempre proviene del usuario autenticado por JWT.
- La operación usa una transacción PostgreSQL aislada para evitar inconsistencias concurrentes.


