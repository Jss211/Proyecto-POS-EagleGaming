# VENT-17 a VENT-23 · Paquete local de instalación

Destino futuro, sujeto a autorización: `ixniekgyypunwpsuotbl`. La exportación y el verificador trabajan solo con archivos. El ensayo crea y detiene su propio PostgreSQL 17.12 en loopback, con roles y datos sintéticos. Requiere Node.js 20 o posterior y el directorio `bin` de PostgreSQL 17.12. El DDL sintético se generó desde Prisma y está incluido. No requiere npm, binarios del backend, credenciales, conexiones de Supabase ni archivos ignorados.

## Exportación y comprobación

Desde la raíz de este árbol local, exportar a un directorio nuevo cuyo directorio padre ya exista:

```powershell
node docs/architecture/hu-vent-23/paquete-local.mjs --export C:/ruta/paquete-vent23
Set-Location C:/ruta/paquete-vent23
node docs/architecture/hu-vent-23/paquete-local.mjs --verify
node docs/architecture/hu-vent-02/pruebas/confirmacion-transaccional.mjs "C:/Program Files/PostgreSQL/17/bin"
```

El [manifiesto de huellas](huellas-paquete.json) registra SHA-256 por archivo distribuido y sus dependencias. El exportador verifica la lista cerrada y normaliza los finales de línea a LF antes de comparar y copiar. El verificador comprueba los bytes de la copia. Si cambia una huella, detenerse y revisar el cambio antes de regenerar el manifiesto mediante `--lock` y repetir el ensayo. El manifiesto no se incluye en sus propias huellas. Las categorías separan instalaciones, la autorización de Caja, diagnósticos, consultas que requieren permiso expreso de datos (entre ellas la evidencia de catálogo, que cuenta filas de Ventas, Líneas y Caja), herramientas locales de restauración y reversa, y fixtures de prueba. El SQL base de Productos, Inventario y Storage incluido para ensayo sirve para reconstruir las precondiciones sintéticas.

## Orden de instalación y condiciones de detención

| Orden | Archivo | Éxito y detención |
|---|---|---|
| 0 | [Diagnóstico y precondiciones del destino](manifiesto-destino.md) | Confirmar evidencia y autorizaciones, versiones, catálogos, ACL, consumidores y recuperación. A y B fueron cero, y VENT-24 confirmó Ventas y Caja vacías en la captura reportada. Confirmar continuidad de ese estado y UTC explícito para nuevas escrituras. |
| 1 | [Contención de servicio](contencion-servicio.sql) | Cerrar grants de `service_role` y PUBLIC solo en Ventas, líneas y Caja. Abortar ante acceso residual, vista accesible o consumidor sin resolver. |
| 2 | [Instalación de Ventas](../hu-vent-02/instalacion-ventas.sql) | Cerrar ACL directas, crear el enlace nullable de Kardex y la idempotencia. `confirm_sale` queda cerrada a la API. Detener ante incompatibilidades de tipo, FK, rol o ACL. |
| 3 | [Instalación de Caja](../hu-vent-05/instalacion-caja.sql) | Crear el índice de turno y las cuatro RPC. `authenticated` solo obtiene las dos lecturas, `get_active_cash_shift` y `get_sale_request_result`. El instalador aborta si detecta duplicados o EXECUTE efectivo o alcanzable de apertura, cierre o confirmación de venta desde la API. |
| 4 | [Historial](../hu-vent-09/instalacion-historial.sql), [Dashboard](../hu-vent-10/instalacion-indicadores.sql), [Inventario–GTIN](../hu-vent-17/compatibilidad-kardex-gtin.sql), en ese orden | Verificar RLS y lectura acotada, semántica Lima y, si falta, el grant de GTIN de Inventario. Detener ante diferencia de permisos o procedencia temporal sin resolver. |
| 5 | [Protección de historial](../hu-vent-18/proteccion-historial.sql) | Conservar vínculos y registros. Exigir FK hacia Productos en RESTRICT y bloquear DELETE directo. |
| 6 | [Estado–GTIN](../hu-vent-19/permiso-gtin-estado.sql), [Edición–GTIN](../hu-vent-20/permiso-gtin-edicion.sql), [contención de la edición de `service_role`](contencion-edicion-servicio.sql), [SELECT de Edición](permiso-select-editor.sql), en ese orden | Añadir solo los grants requeridos por el catálogo y validar la RPC extendida. Detener ante deriva de propietarios, huellas o ACL. |

### Secuencia de Ventas validada contra un estado equivalente al original

Validada en PostgreSQL 17.12 desechable con [la fixture del original](../hu-vent-21/fixture-estado-original.sql), que reproduce los hallazgos de la evidencia del Supabase original. No se ejecutó en ningún Supabase.

| Paso | Archivo | Transacción | Resultado validado |
|---|---|---|---|
| 1 | [Evidencia v3](../hu-vent-21/evidencia-catalogo-original.sql) | Una sentencia de solo lectura | Guardar el JSON fuera del repositorio con su SHA-256. Es la base de la reversa. |
| 2 | Copia y [restauración aislada](restauracion-aislada.mjs) | Fuera del destino | Restauración comprobada antes de cambiar nada. |
| 3 | [Contención de servicio](contencion-servicio.sql) | Propia (`BEGIN`…`COMMIT`), bloqueo exclusivo de las tres tablas | Revoca `service_role` y PUBLIC. Sin este paso, el instalador se detiene en «Caja conserva ACL efectiva de service_role». |
| 4 | [Instalación de Ventas](../hu-vent-02/instalacion-ventas.sql) | Propia, todo o nada; bloqueo exclusivo de Ventas, líneas, Caja, perfiles, Productos y Kardex mientras dura | Retira las siete políticas abiertas de `authenticated` (tres ALL, dos INSERT, dos SELECT), cierra las ACL de API y crea `confirm_sale` cerrada. Aborta ante cualquier otra política en esas tablas. |
| 5 | [Verificación A–D](../hu-vent-21/precondiciones-cierre.sql) y evidencia v3 | Solo lectura | A lista solo las cinco políticas `eagle_sale_*` del instalador, con `coincide_con_retiro_vent17 = false` (esperado: ya no quedan retirables). B devuelve 0 filas. C indica `sales_private` y `eagle_sale_writer` presentes. D no cambia. |
| — | Reversa generada con [reversa-desde-evidencia.mjs](reversa-desde-evidencia.mjs) desde el JSON del paso 1 | Propia, con comprobación interna | Solo si hay que volver atrás antes de que `confirm_sale` escriba. Devolvió la evidencia a 0 diferencias. Se detiene si ya hay solicitudes o Kardex enlazado. |

Qué no cubre una transacción:

- Los pasos 3 y 4 son transacciones distintas. Entre ambos COMMIT, `service_role` ya no accede a esas tablas, mientras `anon` y `authenticated` conservan sus grants. Ejecutar el paso 4 inmediatamente después del 3.
- `CREATE ROLE` y `DROP ROLE` son transaccionales, pero los roles son globales del clúster.
- `public.sales` sigue en `supabase_realtime`. Tras el cierre, los suscriptores autenticados dejarían de recibir eventos de Ventas, porque RLS ya no les entrega filas. Las sesiones abiertas de clientes y sus cachés tampoco se revierten.
- Las ACL por defecto de `public` siguen concediendo EXECUTE y privilegios de tabla a `anon`, `authenticated` y `service_role` sobre todo objeto nuevo de `postgres`. Verificado: Ventas, Caja, Historial y Dashboard revocan explícitamente PUBLIC y `anon` en cada objeto nuevo, y tras instalarlos `anon` no tiene acceso a ninguno.
- La reversa y la restauración confían en el JSON que reciben, y la restauración también en el volcado. Registrar sus SHA-256 al guardarlos con [sha256-evidencia.mjs](sha256-evidencia.mjs); las herramientas exigen `--sha256` (y `--sha256-dump`) y se niegan a trabajar si no coinciden.

Los instaladores delimitan sus propias transacciones. Mantener los transportes REAL cerrados. Si una etapa falla, revertir su transacción y reconciliar cualquier etapa ya confirmada. Conservar las FK RESTRICT, los recibos, el vínculo nullable de Kardex, el índice de turno y los datos históricos. El [manifiesto del destino](manifiesto-destino.md) describe las reversiones acotadas.

## Procedimiento de la ventana de instalación de Ventas

Requiere autorización expresa de la ventana. Lo ejecuta un operador en el SQL Editor del original como `postgres`, con cada archivo completo en una sola ejecución, y en un equipo local con Node.js 20 y PostgreSQL 17.12. Todos los artefactos se guardan fuera del repositorio, en una carpeta propia de la ventana, por ejemplo `%USERPROFILE%\EagleGaming-respaldos\AAAAMMDD-HHMM\`. Ningún paso usa `service_role` ni credenciales guardadas en archivos.

### Antes de la ventana

- Paquete exportado y `paquete-local.mjs --verify` correcto en la copia que se usará.
- Ensayo completo en clúster temporal con la evidencia y el volcado más recientes: restauración aislada comprobada y secuencia contención, instalación y verificación sobre la base restaurada.
- Transportes REAL cerrados, consumidores externos de `service_role` confirmados y usuarios avisados. Durante la ventana no debe haber escrituras de la aplicación.

### 1. Evidencia fresca y volcado definitivo, justo antes de cambiar nada

```powershell
$v = "$env:USERPROFILE\EagleGaming-respaldos\$(Get-Date -Format yyyyMMdd-HHmm)"
New-Item -ItemType Directory -Force $v | Out-Null
# a) SQL Editor: ejecutar docs/architecture/hu-vent-21/evidencia-catalogo-original.sql (v3) y guardar la
#    celda completa en "$v\evidencia-pre.json".
node docs/architecture/hu-vent-23/sha256-evidencia.mjs "$v\evidencia-pre.json" > "$v\evidencia-pre.sha256"
# b) Volcado definitivo (host y usuario del Session pooler del Dashboard; la contraseña se pide al ejecutar).
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" `
  --dbname="host=aws-1-<REGION>.pooler.supabase.com port=5432 dbname=postgres user=postgres.ixniekgyypunwpsuotbl sslmode=require" `
  --password --format=custom --schema=public --schema=product_registration_private `
  --no-publications --no-subscriptions --file="$v\original-pre.dump"
node docs/architecture/hu-vent-23/sha256-evidencia.mjs --volcado "$v\original-pre.dump" > "$v\original-pre.dump.sha256"
```

Añadir con `--schema` cualquier esquema propio que liste `esquemas` en la evidencia. Si `tablas_volcables` contiene una tabla con `usuario_puede_leer = false`, el volcado fallará: detenerse y resolverlo antes.

### 2. Verificación de hashes y restauración aislada

```powershell
node docs/architecture/hu-vent-23/restauracion-aislada.mjs --bin "C:/Program Files/PostgreSQL/17/bin" `
  --dump "$v\original-pre.dump" --sha256-dump (Get-Content "$v\original-pre.dump.sha256") `
  --evidencia "$v\evidencia-pre.json" --sha256 (Get-Content "$v\evidencia-pre.sha256") --trabajo $v
```

Continuar solo con `RESTAURACION COMPROBADA`: 0 errores no esperados de `pg_restore` y 0 diferencias en el alcance del volcado (esquemas volcados, roles, membresías y ACL por defecto globales). La herramienta ignora los prefijos de esquema, las comillas de `rolconfig` y el orden de las listas de ACL, que dependen de la sesión y de la collation. Los objetos de plataforma que no se vuelcan (`auth`, `storage`, `graphql`, `realtime`, `extensions`, `vault`, `pgbouncer` y las membresías internas `pg_*`) se registran como fuera del alcance en el archivo de diferencias, que queda junto a la evidencia; revisarlo antes de continuar. Cualquier diferencia en el alcance detiene la ventana.

### 3. Puntos de decisión sobre la evidencia fresca

| Sección | Continuar si | Si no |
|---|---|---|
| `meta` | `server_version_num` en la serie 17 | Detener |
| `bloque_a` | Todas las filas con `coincide_con_retiro_vent17 = true` | Detener: el instalador abortaría |
| `bloque_b` | Ninguna fila con `aborta_instalador = true` | Detener |
| `bloque_c` | `postgres_17`, `identidad_vent17` y `puede_conceder_create` verdaderos; todos los `existe_*` falsos | Detener: estado parcial |
| `bloque_d` | `update_product` con variante HU-PROD-03 y `cumple_preflight_gtin = true` | Detener |
| `complementaria` | Sin triggers activos y sin escrituras de API en Productos o Kardex | Detener |
| `rpc_ventas_caja` | Todas con `existe = false` | Detener: instalación previa o parcial |
| `fks` | Todas validadas y con triggers activos; `sale_items.productId` e `inventory_movements.productId` hacia `products` en RESTRICT o NO ACTION | **Decisión de FK**, abajo |

**Decisión de FK.** Si cualquiera de esas dos FK está en CASCADE o SET NULL, `delete_product` puede borrar líneas de venta y Kardex de un ADMIN (demostrado en ensayo). No instalar Ventas hasta elegir, con autorización separada:

- **A, recomendada:** aplicar [Protección de historial](../hu-vent-18/proteccion-historial.sql) (VENT-18), que pasa ambas FK a RESTRICT y sustituye `delete_product`, tras ensayarla sobre la base restaurada en el paso 2. Ensayada sobre la restauración del original: debe ir **después** del instalador de Ventas (su preflight exige `saleItemId`) y de [contencion-borrado-servicio.sql](contencion-borrado-servicio.sql); su reversa es [proteccion-historial-reversa.sql](../hu-vent-18/proteccion-historial-reversa.sql). Secuencia y comandos en el [guion de la ventana](guion-ventana-hoy.md).
- **B, provisional:** cerrar el borrado revocando el EXECUTE de `authenticated` sobre `delete_product` con el rol propietario. Es reversible y deja VENT-18 para después.

El retiro del EXECUTE de `anon` ([revocar-anon-delete-product.sql](../hu-vent-21/revocar-anon-delete-product.sql), con su [reversa](../hu-vent-21/revocar-anon-delete-product-reversa.sql)) es independiente y tiene su propia autorización. VENT-18 también lo incluye.

### 4. Contención, instalación y verificación

1. Ejecutar [contencion-servicio.sql](contencion-servicio.sql). Debe terminar en COMMIT.
2. Inmediatamente después, ejecutar [instalacion-ventas.sql](../hu-vent-02/instalacion-ventas.sql). Debe terminar en COMMIT.
3. Ejecutar [precondiciones-cierre.sql](../hu-vent-21/precondiciones-cierre.sql) y la evidencia v3. Guardar la evidencia en `"$v\evidencia-post.json"` con su SHA-256. Resultado esperado: A lista solo las cinco políticas `eagle_sale_*`; B, 0 filas; C, `existe_sales_private` y `existe_escritor_ventas` verdaderos; D sin cambios; en `rpc_ventas_caja` solo `confirm_sale` existe; `funciones_public` no muestra `confirm_sale` ejecutable por `anon`, `authenticated` ni PUBLIC.

### 5. Criterios para revertir

| Situación | Acción |
|---|---|
| Falla la contención | Su transacción se revierte sola. Detener la ventana; no hay nada que revertir |
| Falla el instalador | Su transacción se revierte sola, pero la contención ya está confirmada. Revertir con la reversa si la ventana no puede completarse |
| La verificación del paso 4.3 difiere de lo esperado | Revertir con la reversa |
| Un consumidor legítimo falla por el cierre, antes de que `confirm_sale` escriba | Revertir con la reversa y revisar el consumidor |
| `confirm_sale` ya escribió (solicitudes en `sales_private.requests` o Kardex con `saleItemId`) | No revertir: la reversa se niega para no perder recibos. Corregir hacia delante con autorización separada |

### 6. Cómo ejecutar la reversa

```powershell
node docs/architecture/hu-vent-23/reversa-desde-evidencia.mjs --evidencia "$v\evidencia-pre.json" `
  --sha256 (Get-Content "$v\evidencia-pre.sha256") --salida "$v\reversa.sql"
```

Revisar `"$v\reversa.sql"` y ejecutarlo completo en el SQL Editor como `postgres`. Es una única transacción: elimina los objetos del instalador, repone políticas, ACL de tabla y columna (también las que retiró la contención) y publicaciones de la evidencia previa, y comprueba el resultado antes del COMMIT. Si termina con «La reversa no reproduce la evidencia», no quedó ningún cambio: detenerse y revisar. Después, ejecutar la evidencia v3 de nuevo y compararla con `evidencia-pre.json`. Las acciones sobre `delete_product` (decisión de FK o retiro de `anon`) tienen sus propias reversas y no forman parte de esta. Si se instalaron Caja, Historial o Indicadores, ejecutar antes [reversa-caja-historial.sql](reversa-caja-historial.sql) (R0): la reversa de Ventas no retira sus roles ni sus RPC.

## Autorización de Caja fuera del paquete de instalación

[Activar escrituras de Caja](../hu-vent-05/activar-escrituras-caja.sql) es un paso independiente, solo con aprobación expresa. Autoriza `open_cash_shift(bigint)` y `close_cash_shift(text,bigint)` a `authenticated` bajo la autorización interna existente. Comprueba que `confirm_sale` siga cerrada y revierte toda la autorización si encuentra acceso adicional. Para desactivar Caja después de un COMMIT, el rol propietario puede revocar únicamente EXECUTE sobre esas dos firmas a `authenticated` con RESTRICT y comprobar que la API ya no las alcance. Las lecturas de Caja y el historial se conservan. La autorización de Ventas y cualquier operación fiscal quedan fuera de ese archivo.

## Verificaciones del original que siguen pendientes

- Inventario de consumidores desplegados o externos de `service_role` y PUBLIC, rutas indirectas, responsables e impacto del corte.
- Verificar el contrato UTC de futuras escrituras y los límites de Lima. La conciliación histórica se reabre si deja de acreditarse que Ventas y Caja están vacías.
- Cotejo completo y actualizado del catálogo efectivo, incluidos propietarios, enums, FK, triggers, políticas, índices, ACL y membresías.
- Copia previa autorizada y comprobable del original y ensayo de restauración aislado, con verificación de datos, definiciones, ACL y punto de corte.
