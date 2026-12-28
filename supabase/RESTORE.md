# Copias de seguridad y restauración (Garra)

## Copia diaria
- Se hace con el MCP de Supabase (solo lectura), ejecutando `supabase/backup-query.sql`
  en producción (`owehvuzuqmewcnyxkzbf`). Devuelve un único JSON con, por cada tabla de
  `public`: `create_sql`, índices, RLS, políticas, triggers, permisos, `row_count` y `rows`;
  además todas las funciones de `public` y `auth_users` (id, email, created_at).
- Se guarda como `backups/garra/<AAAA-MM-DD>/backup.json` + `manifest.json` (recuentos)
  en el almacén del bot y en `/workspace/backups/garra/`. Se borran las de más de 30 días.
- Las copias contienen datos personales: no se suben al repositorio. Los archivos SQL
  generados también contienen datos personales y deben guardarse en un directorio privado
  fuera del repositorio y eliminarse al terminar.

## Restaurar (primero SIEMPRE en el proyecto de prueba `rtownuughpkrlgkvnerf`)

### 1. Comprobar el destino antes de tocar nada
- Consultar los datos del proyecto con `get_project` y comprobar que su ID es exactamente
  `rtownuughpkrlgkvnerf` y su nombre es `app-finanzas-test`.
- Ejecutar `SELECT 1;` en ese mismo proyecto. Si falla, **detenerse sin borrar ni crear nada**.
  Que el proyecto figure como activo no garantiza que su base de datos responda.
  Si está en reposo por inactividad, una lectura de `/auth/v1/health` del proyecto de pruebas
  puede despertarlo; después hay que repetir `SELECT 1;`.
- PostgreSQL no guarda por sí mismo el ID del proyecto de Supabase. Por eso, en cada llamada
  al conector o al editor SQL hay que comprobar manualmente el ID de destino.

### 2. Generar los lotes
Para crear también el esquema desde cero (destino sin las tablas de la copia):

```bash
python3 supabase/restore-from-backup.py /ruta/backup.json \
  --target-project rtownuughpkrlgkvnerf \
  --output-dir /ruta/privada/restauracion \
  --create-schema
```

Si el esquema ya existe y coincide con la copia, omitir `--create-schema`.
El directorio de salida debe ser nuevo. El script comprueba la copia contra el
`manifest.json` de la misma carpeta, si existe, y rechaza cualquier destino distinto del
proyecto de pruebas. Restaurar en producción requiere autorización expresa y añadir
`--allow-production`.

Cada lote ocupa como máximo 900.000 bytes por defecto (configurable con `--max-bytes`
hasta 1.400.000). `index.json` indica el destino y el orden de los archivos.

### 3. Ejecutar en orden
**Con el conector o el editor SQL:**
1. Ejecutar primero `000-preflight.sql`, que es de solo lectura: hace `SELECT 1` y comprueba
   si el estado del esquema permite continuar. Verificar de nuevo el ID del proyecto.
2. Solo si funciona, ejecutar los archivos numerados en orden, uno por llamada.
   Detenerse ante cualquier error y no continuar con los siguientes.

**Con SQL directo:** añadir `--execute` al generar y definir la variable de entorno
`GARRA_RESTORE_DB_URL` con la conexión de PostgreSQL (no escribirla en el repositorio).
El script verifica que la dirección o el usuario de esa conexión corresponden al ID indicado,
ejecuta `SELECT 1` y la comprobación previa, y solo entonces restaura. Si el ID no coincide
o la lectura falla, no modifica nada.

### Orden de restauración
- Tablas ordenadas por dependencias: cada tabla se crea después de aquellas a las que apunta
  (por ejemplo, `categories` antes de `budgets`). Al crear cada tabla se activa su protección
  por filas y se retiran los permisos predeterminados.
- Funciones, antes de las políticas RLS, porque algunas políticas usan funciones como
  `is_garra_admin`.
- Índices y políticas RLS.
- Datos: se vacían las tablas de la copia (**se borra lo que haya**), se crean los usuarios
  provisionales y se insertan las filas respetando sus identificadores.
- Al final: secuencias, comprobación de recuentos y de todas las claves foráneas,
  triggers y permisos de las tablas.

Cada lote es una transacción. Durante la carga se desactivan temporalmente las claves
foráneas y los triggers solo dentro de esa transacción (`set local session_replication_role = replica`),
y se reactivan al terminar. Los lotes distintos no forman una única transacción:
si uno falla, los anteriores permanecen y hay que corregir el error antes de continuar.
No repetir a ciegas un lote de datos, porque podría duplicar filas o fallar por claves duplicadas.
Si ya se creó el esquema, se puede generar una nueva restauración sin `--create-schema`;
esa nueva restauración vuelve a vaciar y cargar los datos, pero no crea los triggers ni los
permisos pendientes de una creación inicial, que habrá que completar.

### 4. Verificar
Ejecutar el último archivo, `*-verify.sql`, y comparar los recuentos con `manifest.json`,
incluidos usuarios y funciones. Si el destino ya tenía otros usuarios, el total de
`auth.users` será mayor; el lote final comprueba que estén todos los usuarios de la copia.

### Limitaciones de la copia
- La copia no guarda las columnas de identidad. Al crear el esquema desde cero, el script
  recupera `app_errors.id` como identidad, según las migraciones. Si se añaden otras columnas
  de identidad, hay que actualizar el script.
- La copia no guarda los permisos de las funciones. El script aplica los permisos conocidos
  de las migraciones y deja las funciones desconocidas disponibles solo para el propietario
  y `service_role`. Revisar estos permisos si cambian las funciones.
- Si el destino tiene un esquema antiguo, no usar `--create-schema` encima de él.
  Primero hay que conservar o apartar ese esquema, únicamente en el destino autorizado.

## Usuarios (auth)
`auth_users` solo contiene el identificador, el correo y la fecha de creación de cada usuario.
La restauración crea **usuarios provisionales sin contraseña**, con el mismo identificador
y un correo ficticio `restore+<inicio del id>@example.invalid`. No se restauran contraseñas,
sesiones ni identidades de acceso con proveedores externos. Estos usuarios provisionales
mantienen enlazados los datos, pero no permiten iniciar sesión.

- En un ensayo, dejar los usuarios provisionales como están y no enviar correos.
- Si se restaura sobre el mismo proyecto y los usuarios ya existen, el script conserva
  los usuarios existentes sin cambiar su correo ni su contraseña.
- En una recuperación real en un proyecto nuevo, cambiar en Supabase
  (Authentication → Users) el correo de cada usuario provisional por el correo real que
  figura para su mismo `id` en `auth_users` de la copia, sin cambiar el `id`.
  Confirmar ese correo y pedir a cada persona que use «¿Olvidaste la contraseña?»
  («Recupera tu acceso a Garra») para crear una contraseña nueva.
  Comprobar antes que el envío de correos y las direcciones de retorno del proyecto
  están configurados. Si la persona entraba con Google u otro proveedor, debe volver
  a vincular ese acceso o entrar con el correo recuperado.
- Después de recuperar el acceso, revisar que la persona ve sus datos y retirar la marca
  `restore_placeholder` de sus metadatos.

## Simulacros
- 4 nov 2026: copia de producción restaurada en el proyecto de prueba; los 15 recuentos coinciden.
- 28 dic 2026: copia del 27 dic 2026 restaurada desde cero en el proyecto de prueba
  `rtownuughpkrlgkvnerf`: 31 tablas, 6.866 filas, 75 usuarios de la copia y 9 funciones.
  Coincidieron los recuentos y las claves foráneas.
