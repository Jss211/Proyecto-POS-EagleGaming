# VENT-22 · Auditoría manual en SQL Editor

Verifica que el selector y la URL del Dashboard correspondan a `ixniekgyypunwpsuotbl`. Una vez confirmada la referencia, copia el bloque A completo en una pestaña nueva del SQL Editor. Conserva sus tres filas para la comparación. Los bloques B, C y D quedan preparados para revisión posterior y pueden copiarse individualmente, sin depender de la ejecución de A.

La selección se basa en los diagnósticos de esquema y acceso de VENT-15, el cierre de VENT-17, las FK de VENT-18, las comprobaciones GTIN de VENT-19 y VENT-20, y las condiciones de VENT-21. Cada archivo contiene una sola consulta de catálogo, incluso cuando la sesión de SQL Editor es administrativa. Los bloques usan funciones integradas de inspección, carecen de escritura y de cambios de sesión, y no acceden a filas comerciales ni a registros de usuarios. Los nombres de roles que aparecen son metadatos de autorización. Si una definición contiene un literal sensible, conserva el resultado en el destino y omite ese literal al compartirlo.

## Bloque A · Funciones

[Copiar bloque A completo](bloque-a-funciones.sql). Devuelve tres filas, una por firma esperada, incluso cuando falta alguna. `existe = false` significa que no se encontró la firma exacta. `definicion` es la reconstrucción de PostgreSQL del DDL instalado e incluye el cuerpo de la función. El texto que empieza por `CREATE OR REPLACE FUNCTION` es el **resultado** de la consulta de catálogo.

- `update_product` debe ser `SECURITY DEFINER` de `eagle_product_editor`, y `set_product_active`, `SECURITY DEFINER` de `eagle_product_status`. Ambos deben fijar `search_path` en `pg_catalog, pg_temp` y conservar las comprobaciones de autorización y versión.
- `canonical_gtin` debe coincidir con HU-PROD-02, ser `IMMUTABLE`, `STRICT` y `SECURITY INVOKER`, y fijar el mismo `search_path`. Su propietario debe permitir cumplir el requisito de titularidad de los ajustes de GTIN. Verificarlo con el rol de instalación previsto después de la auditoría.
- Si `update_product` lee los valores existentes de `imageUrl`, `brand`, `specs` y `minStock`, es la condición de la variante extendida que requiere comprobar el SELECT efectivo en B. Una firma ausente, un propietario o modo inesperado, una ruta vacía o un cuerpo incompatible bloquean la decisión de instalación.

## Bloques preparados para revisión posterior

| Bloque | Resultado | Condiciones de detención |
|---|---|---|
| [B · Editor](bloque-b-editor.sql) | Una fila con atributos del editor, privilegios de esquema, EXECUTE y delegación de GTIN, ACL efectivas de columnas, rutas API y hasta 50 aristas de membresía. | Editor ausente o privilegiado, membresía API hacia el editor, EXECUTE indebido de GTIN o falta de SELECT en columnas leídas por la variante de A. La falta de EXECUTE del editor puede ser el cambio previsto de VENT-20 y exige cotejar sus precondiciones. |
| [C · Integridad](bloque-c-integridad.sql) | Una fila con presencia de GTIN y `saleItemId`, hasta 25 índices y 50 FK, sus definiciones, dependencias y estados. Incluye índices parciales de Caja aunque tengan otro nombre. | Índice GTIN distinto, inválido o sin dependencia; FK histórica inesperada, no validada o con triggers deshabilitados. Una cascada compatible es una diferencia que VENT-18 trata. La falta del índice de Caja es una diferencia prevista antes de VENT-17 y la consulta de catálogo no permite inferir si hay turnos duplicados. |
| [D · Ventas y Caja](bloque-d-ventas-caja.sql) | Una fila con las firmas previstas y sus propietarios, hasta 25 variantes, configuración de RLS, hasta 50 políticas y permisos efectivos de `authenticated` y `service_role`. `polcmd = '*'` equivale a ALL; `r`, `a`, `w` y `d` equivalen a SELECT, INSERT, UPDATE y DELETE. | RLS ausente, variantes inesperadas, una política que no cumpla el criterio ampliado de VENT-17 (permisiva, solo `authenticated`, comando ALL, SELECT, INSERT, UPDATE o DELETE, `USING (true)` y WITH CHECK nulo o `true`; INSERT no tiene USING), permisos efectivos incompatibles que persistan tras el cierre o acceso de `service_role` a Caja. Una firma prevista ausente o la ACL histórica de `authenticated` son evidencia preliminar para el plan de VENT-17, según el estado del destino. |

Los campos `total_aristas`, `total_indices`, `total_fk`, `total_variantes` y `total_politicas` cuentan objetos de catálogo para detectar truncamiento. Si superan el límite del bloque, revisar el conjunto completo antes de cerrar esa comprobación. B y D muestran permisos efectivos de los roles nombrados, y la comprobación final de rutas indirectas sigue el [informe de VENT-21](../hu-vent-21/informe-auditoria.md). Las consultas se prepararon para PostgreSQL 17.

La auditoría queda pendiente de los resultados reales del proyecto autorizado. Los recuentos de datos de negocio y cualquier cambio del destino mantienen su autorización separada.
