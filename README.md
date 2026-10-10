# COOPBARAHONA — Sistema de Gestión de Cooperativa

**Proyecto académico de desarrollo de software | Grupo 2**  
**Versión declarada en `package.json`:** 1.0.0

COOPBARAHONA es una aplicación web para apoyar la administración de una cooperativa de ahorros y préstamos. Integra el registro de socios, las aportaciones, las cuentas de ahorro, los préstamos, las cuotas, los pagos, los reportes y la administración de usuarios, con autenticación y control de acceso por roles.

> **Estado de esta copia:** documentación elaborada a partir de los archivos incluidos en `SistemaCooperativaGrupo2(7).zip`. El repositorio contiene el código y el esquema SQL, pero se identificaron inconsistencias de rutas que deben corregirse antes de afirmar que la instalación funciona de principio a fin. Consulta [Verificaciones pendientes](#verificaciones-pendientes-antes-de-ejecutar).

## Contenido

1. [Objetivo y alcance](#objetivo-y-alcance)
2. [Módulos del sistema](#módulos-del-sistema)
3. [Tecnologías utilizadas](#tecnologías-utilizadas)
4. [Arquitectura y estructura](#arquitectura-y-estructura)
5. [Base de datos](#base-de-datos)
6. [Requisitos e instalación](#requisitos-e-instalación)
7. [Variables de entorno](#variables-de-entorno)
8. [Acceso y roles](#acceso-y-roles)
9. [Seguridad y recuperación de contraseña](#seguridad-y-recuperación-de-contraseña)
10. [API y funcionalidades](#api-y-funcionalidades)
11. [Pruebas](#pruebas)
12. [Documentación del proyecto](#documentación-del-proyecto)
13. [Trabajo colaborativo](#trabajo-colaborativo)
14. [Verificaciones pendientes](#verificaciones-pendientes-antes-de-ejecutar)

## Objetivo y alcance

Centralizar los procesos operativos de una cooperativa mediante una interfaz web y una API conectada a PostgreSQL. El sistema contempla operaciones de registro, consulta, actualización y seguimiento financiero, sujetas a los permisos del usuario autenticado.

Esta es una implementación académica: **no debe utilizarse con dinero real ni información personal real sin auditoría, pruebas integrales y medidas adicionales de seguridad y operación**.

## Módulos del sistema

| Módulo | Función principal | Interfaz |
| --- | --- | --- |
| Inicio de sesión | Autenticación y acceso al sistema | `public/login.html` |
| Panel principal | Vista general de la aplicación | `public/index.html` |
| Socios | Gestión y consulta de socios | `public/socios.html` |
| Aportaciones | Registro y consulta de aportaciones | `public/aportaciones.html` |
| Ahorros | Cuentas de ahorro, depósitos, retiros y movimientos | `public/ahorros.html` |
| Préstamos | Gestión, evaluación, amortización y cuotas | `public/prestamos.html` |
| Pagos | Registro y seguimiento de pagos de préstamos | `public/pagos.html` |
| Reportes | Consultas e indicadores del sistema | `public/reportes.html` |
| Mi perfil | Información de cuenta y cambio de contraseña | `public/perfil.html` |
| Usuarios | Administración de usuarios y roles | `public/usuarios.html` |
| Portal del socio | Consulta de información propia | `public/socio-portal.html` |

La presencia de estos módulos y sus rutas se verificó en el código fuente; no equivale a una validación funcional completa de cada pantalla.

## Tecnologías utilizadas

- **Frontend:** HTML, CSS y JavaScript, en `public/`.
- **Backend:** Node.js, Express 5 y API HTTP/JSON.
- **Base de datos:** PostgreSQL, mediante el paquete `pg`.
- **Autenticación:** `jsonwebtoken` (JWT).
- **Contraseñas:** `bcryptjs`.
- **Configuración:** `dotenv`.
- **Correo transaccional:** API HTTP de Brevo para códigos de recuperación.
- **Control de versiones:** Git y GitHub.
- **Dependencias adicionales declaradas:** `nodemailer`.

Las versiones concretas instaladas se encuentran en `package-lock.json`.

## Arquitectura y estructura

El proyecto separa una interfaz web estática, un servidor Node.js/Express y la persistencia en PostgreSQL:

```text
Navegador (HTML / CSS / JavaScript)
           |
           | HTTP / JSON
           v
Servidor Express (autenticación, reglas y API)
           |
           v
       PostgreSQL

Servicio externo opcional: API de Brevo (correo)
```

Estructura observada en el archivo comprimido:

```text
SistemaCooperativaGrupo2/
├── Docs/
│   ├── Configuración/
│   ├── Diseño/
│   ├── Plan Proyecto/
│   ├── Requerimientos/
│   └── README_ARTEFACTOS.md
├── database/
│   └── CooperativaDBfinal.sql
├── public/
│   ├── css/
│   ├── img/
│   ├── js/
│   └── *.html
├── scripts/
│   ├── server.js
│   ├── seed.js
│   └── test-correo.js
├── tests/
│   └── security.test.js
├── .env.example
├── .gitignore
├── .gitattributes
├── package.json
├── package-lock.json
└── README.md
```

**Importante:** la carpeta `.git/` y el archivo privado `.env` aparecen en la copia comprimida recibida; no deben distribuirse como parte de un paquete público del proyecto.

## Base de datos

**Motor:** PostgreSQL.  
**Nombre de base de datos usado en el script:** `CooperativaDBfinal`.  
**Archivo:** [`database/CooperativaDBfinal.sql`](database/CooperativaDBfinal.sql).

**Script oficial consolidado:** este archivo SQL es el esquema completo confirmado para el proyecto. 

El script incluye tipos `ENUM`, claves primarias y foráneas, restricciones de integridad, índices y funciones/triggers. Contiene definiciones para estas nueve tablas:

| Tabla | Propósito |
| --- | --- |
| `Usuario` | Credenciales, roles y datos de autenticación |
| `Socio` | Información de socios |
| `Aportacion` | Aportaciones de socios |
| `Cuenta_ahorro` | Cuentas de ahorro |
| `Movimiento_ahorro` | Movimientos de las cuentas |
| `Prestamo` | Préstamos registrados |
| `Cuota` | Cuotas de préstamos |
| `Pago` | Pagos de cuotas |
| `Reporte` | Registros de reportes |

**Creación inicial mediante pgAdmin:**

1. Instala PostgreSQL y abre pgAdmin.
2. Conéctate a la base administrativa `postgres`.
3. Abre `database/CooperativaDBfinal.sql` y ejecuta **únicamente la sección A**, que crea la base `CooperativaDBfinal`.
4. Conéctate a la nueva base `CooperativaDBfinal` y ejecuta **la sección B y las posteriores** del mismo archivo.
5. Comprueba las nueve tablas desde pgAdmin y configura `PGDATABASE=CooperativaDBfinal` en tu `.env`.
6. Desde la raíz del proyecto, instala dependencias y ejecuta `npm run seed` para crear los usuarios de demostración (solo en un entorno de pruebas).

**Automatizaciones de la base de datos:** `trg_validar_movimiento_ahorro` valida saldos y fondos suficientes antes de insertar movimientos; `trg_actualizar_saldo_ahorro` actualiza el saldo de la cuenta tras un movimiento; `trg_actualizar_estado_prestamo` marca el préstamo como pagado cuando se completan sus cuotas.

**Recuperación de contraseña:** la tabla `Usuario` incluye `reset_token_hash`, `reset_token_expira` y `reset_intentos` para la recuperación mediante código enviado por correo. El SQL describe el uso de HMAC-SHA256, una vigencia de 10 minutos y un máximo de cinco intentos; el comportamiento final debe verificarse también en el backend.

> **ADVERTENCIA — pérdida de datos:** la sección B contiene instrucciones `DROP TABLE ... CASCADE` y `DROP TYPE ... CASCADE` antes de recrear el esquema. Ejecutarla de nuevo **elimina tablas y datos existentes**. Realiza un respaldo y utiliza un procedimiento de migración para instalaciones con datos que deban conservarse. 

## Requisitos e instalación

### Requisitos previos

- Git (si vas a clonar el repositorio).
- Node.js **18 o posterior**, recomendado por el uso de `fetch` integrado para Brevo; verifica también la compatibilidad de Express 5 con tu versión.
- npm.
- PostgreSQL y, opcionalmente, pgAdmin.
- Navegador moderno.
- Cuenta Brevo y remitente verificado **solo si necesitas enviar correos reales**.

### Obtener el código

Clona el repositorio usando **su URL real de GitHub**:

```bash
git clone URL_REAL_DEL_REPOSITORIO
cd SistemaCooperativaGrupo2
```

Si descargaste un ZIP, descomprímelo y abre la carpeta del proyecto en VS Code o en una terminal.

### Instalar dependencias

```bash
npm install
```

### Configurar el entorno

En Windows (PowerShell):

```powershell
Copy-Item .env.example .env
```

En macOS/Linux:

```bash
cp .env.example .env
```

Edita `.env` con las credenciales de **tu propia instalación**. No publiques este archivo.

### Preparar la base de datos

Sigue el procedimiento de [Base de datos](#base-de-datos) y confirma que `PGDATABASE` coincide con el nombre creado.

### Inicializar usuarios de demostración

```bash
npm run seed
```

Este comando usa `scripts/seed.js`. **Advertencia:** al ejecutarlo nuevamente, actualiza las contraseñas y roles de los usuarios de demostración existentes. Úsalo solamente en una base de pruebas controlada.

### Iniciar el servidor

En la copia recibida, `package.json` declara `"start": "node server.js"`, pero el archivo real está en `scripts/server.js`. Además, el servidor calcula la ruta de archivos públicos desde su propia carpeta. **Antes de iniciar correctamente hay que resolver ambas rutas**; consulta [Verificaciones pendientes](#verificaciones-pendientes-antes-de-ejecutar).

Una vez corregidas y verificado el inicio, la URL prevista es:

```text
http://localhost:3000/login.html
```

El puerto se configura con `PORT` y su valor predeterminado en el servidor es `3000`.

## Variables de entorno

El archivo [`.env.example`](.env.example) proporciona una plantilla. Sus valores son ejemplos, **no credenciales para reutilizar**.

| Variable | Descripción |
| --- | --- |
| `PGHOST` | Servidor PostgreSQL, normalmente `localhost` |
| `PGPORT` | Puerto de PostgreSQL, normalmente `5432` |
| `PGUSER` | Usuario de PostgreSQL |
| `PGPASSWORD` | Contraseña de PostgreSQL |
| `PGDATABASE` | Nombre de la base de datos |
| `JWT_SECRET` | Secreto largo y aleatorio para firmar JWT |
| `BREVO_API_KEY` | Clave de API de Brevo |
| `MAIL_FROM_EMAIL` | Dirección del remitente verificado en Brevo |
| `MAIL_FROM_NAME` | Nombre visible del remitente |
| `SEED_ADMIN_EMAIL` | Correo opcional del administrador de prueba |
| `SEED_CAJERO_EMAIL` | Correo opcional del cajero de prueba |
| `SEED_SOCIO_EMAIL` | Correo opcional del socio de prueba |
| `PORT` | Puerto HTTP del servidor, por defecto `3000` |
| `JWT_EXPIRES_IN` | Vigencia del JWT, por defecto `8h` |

No incluyas claves reales en el código, las capturas, los commits ni la documentación. El código fuente contiene valores alternativos de desarrollo para ciertas configuraciones; deben eliminarse antes de desplegar el sistema.

## Acceso y roles

El script `scripts/seed.js` define usuarios **exclusivamente de demostración**:

| Rol | Usuario de prueba | Contraseña inicial de prueba |
| --- | --- | --- |
| Administrador | `admin` | `Admin123!` |
| Cajero | `cajero` | `Cajero123!` |
| Socio | `socio` | `Socio123!` |

Estas credenciales son públicas por estar en el script de inicialización. **Nunca deben conservarse en un despliegue real**. Las contraseñas se almacenan mediante hashes bcrypt, no en texto plano en la tabla de usuarios.

El backend contiene verificaciones de roles y restringe explícitamente las rutas de administración de usuarios al rol `admin`. También dispone de un endpoint específico para información del socio autenticado. El acceso de cada rol a las demás operaciones debe revisarse durante las pruebas de autorización.

## Seguridad y recuperación de contraseña

Las medidas implementadas en el código incluyen:

- Hash de contraseñas con `bcryptjs`.
- Emisión y verificación de JWT.
- Middleware de autenticación para rutas API protegidas.
- Verificaciones de roles en endpoints específicos.
- Recuperación mediante código temporal enviado por correo.
- Límite de intentos y de solicitudes de código.
- Consultas parametrizadas en distintas operaciones del backend.

### Recuperación por correo

El flujo previsto es:

1. El usuario solicita recuperar su contraseña con el correo registrado.
2. El servidor genera un código de **6 dígitos**.
3. Se envía al correo mediante la API de **Brevo**.
4. El usuario introduce el código en el formulario.
5. Tras validarlo, puede establecer una contraseña nueva.

Parámetros configurados en el servidor:

- Vigencia del código: **10 minutos**.
- Intentos de verificación: **máximo 5**.
- Intervalo mínimo entre reenvíos: **60 segundos**.

### Configurar Brevo

1. Crea una cuenta en [Brevo](https://www.brevo.com/).
2. Verifica una dirección remitente autorizada.
3. Genera una clave de API.
4. Coloca `BREVO_API_KEY`, `MAIL_FROM_EMAIL` y `MAIL_FROM_NAME` en `.env`.
5. Registra correos reales de prueba en los usuarios correspondientes.
6. Ejecuta la prueba de envío:

```bash
npm run test-correo -- destinatario@ejemplo.com
```

**Atención:** el código incluye comportamientos de diagnóstico en consola cuando el correo no está configurado. Evita exponer códigos de recuperación en registros accesibles y elimina estos comportamientos antes de producción.

## API y funcionalidades

El servidor define, entre otras, estas rutas HTTP:

| Método | Ruta | Uso |
| --- | --- | --- |
| `GET` | `/api/health` | Comprobación de salud |
| `POST` | `/api/auth/login` | Iniciar sesión |
| `GET` | `/api/auth/me` | Consultar sesión |
| `POST` | `/api/auth/logout` | Cerrar sesión |
| `POST` | `/api/auth/forgot-password` | Solicitar código |
| `POST` | `/api/auth/verify-code` | Verificar código |
| `POST` | `/api/auth/reset-password` | Restablecer contraseña |
| `POST` | `/api/auth/change-password/request-code` | Solicitar código para cambio autenticado |
| `POST` | `/api/auth/change-password` | Cambiar contraseña |
| `GET` | `/api/socio/me` | Datos del socio autenticado |
| `GET` | `/api/dashboard/stats` | Indicadores del panel |
| `GET` | `/api/Reporte/estadisticas` | Estadísticas de reportes |
| `GET` | `/api/Reporte` | Consultar reportes |
| `POST` | `/api/Reporte` | Registrar reporte |
| `GET` | `/api/Cuenta_ahorro/:id/movimientos` | Movimientos de ahorro |
| `POST` | `/api/Cuenta_ahorro/:id/deposito` | Registrar depósito |
| `POST` | `/api/Cuenta_ahorro/:id/retiro` | Registrar retiro |
| `GET` | `/api/Prestamo/:id/evaluar` | Evaluar préstamo |
| `GET` | `/api/Prestamo/:id/amortizacion` | Consultar amortización |
| `POST` | `/api/Prestamo/:id/generar_cuotas` | Generar cuotas |
| `POST` | `/api/Pago` | Registrar pago |
| `GET / POST / PUT / DELETE` | `/api/Usuario` y `/api/Usuario/:id` | Administración de usuarios (según método) |

También existen rutas genéricas `/api/:tabla` y `/api/:tabla/:id` para operaciones sobre entidades admitidas por el servidor. Esta tabla es una **referencia de rutas identificadas en el código**, no una especificación OpenAPI ni garantía de que cada petición haya superado pruebas funcionales.

## Pruebas

El proyecto incluye `tests/security.test.js`, con comprobaciones de seguridad basadas principalmente en **inspección de texto del código fuente y del SQL**. No debe confundirse con una suite integral de pruebas de integración, penetración o aceptación.

El comando declarado es:

```bash
npm test
```

**Pendiente:** la prueba busca `server.js` en la raíz, pero el servidor está en `scripts/server.js`; esta ruta debe corregirse para ejecutar el test correctamente.

Para probar la entrega de correos, una vez configurado Brevo:

```bash
npm run test-correo -- destinatario@ejemplo.com
```

Pruebas adicionales recomendadas antes de una entrega: autenticación por rol, autorización sobre registros de otros socios, depósitos y retiros, creación y amortización de préstamos, pagos duplicados o mayores al saldo, transacciones concurrentes, validación de entradas y recuperación de contraseña.

## Documentación del proyecto

La carpeta `Docs/` incluye artefactos académicos del sistema:

- **Plan de proyecto:** `Docs/Plan Proyecto/Plan_Proyecto_COOPBARAHONA.pdf`.
- **Requerimientos:** `Docs/Requerimientos/Requerimientos_COOPBARAHONA.pdf`.
- **Configuración:** `Docs/Configuración/Configuracion_COOPBARAHONA.pdf`.
- **Diseño:** diagramas de casos de uso, clases, componentes, paquetes y base de datos en `Docs/Diseño/`.
- **Índice de artefactos:** [`Docs/README_ARTEFACTOS.md`](Docs/README_ARTEFACTOS.md).

Estos documentos complementan el código y facilitan la evaluación académica y el mantenimiento.

## Trabajo colaborativo

Flujo recomendado para el equipo:

```bash
git pull origin main
# Crear o cambiar a una rama de trabajo
git checkout -b feature/nombre-del-cambio
# Modificar y comprobar los archivos
git add .
git commit -m "Descripción breve del cambio"
git push -u origin feature/nombre-del-cambio
```

Después, abrir un **pull request** para revisión y fusión en `main`. No subir `.env`, claves privadas, copias de bases con datos reales ni `node_modules/`.

## Verificaciones pendientes antes de ejecutar

Estas observaciones se detectaron en el ZIP recibido y **no se han corregido en el código original**:

1. **Inicio:** `package.json` usa `node server.js`, pero solo existe `scripts/server.js`. Ajustar el script `start` o reubicar el servidor de forma coherente.
2. **Frontend:** `scripts/server.js` contiene `express.static(path.join(__dirname, 'public'))`, que busca `scripts/public/`; la carpeta real es `public/` en la raíz. Ajustar la ruta estática.
3. **Pruebas:** `tests/security.test.js` intenta leer `server.js` desde la raíz. Corregir esa ruta o la ubicación del archivo.
4. **Actualizaciones SQL:** el README anterior aludía a `database/ACTUALIZACION_PAGOS.sql`, pero dicho archivo no está en el ZIP. Utilizar y revisar el esquema consolidado disponible; no asumir que una migración separada existe.
5. **Credenciales:** el código incluye valores de respaldo de desarrollo para PostgreSQL y JWT. Sustituirlos por configuración obligatoria segura antes de cualquier despliegue.
6. **Validación final:** ejecutar la aplicación, comprobar la conexión a PostgreSQL, recorrer los módulos, ejecutar pruebas y confirmar el envío real de correos. Esta validación no se ha realizado al redactar este documento.

---

**COOPBARAHONA · Grupo 2 · Proyecto académico de Ingeniería de Software**  
Documentación técnica construida a partir del código fuente y los artefactos incluidos en el proyecto.
