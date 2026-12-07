# VENT-19 · Permiso GTIN para el cambio de estado

Para auditar el destino, usar el [manifiesto VENT-17 a VENT-20](../hu-vent-20/manifiesto-seguridad.md), que incorpora el ajuste de Edición y las comprobaciones de la variante HU-PROD-03.

## Dependencia y alcance

`set_product_active` actualiza `isActive` y `updatedAt` como `eagle_product_status`. `record_inventory_entry` actualiza stock y versión como `eagle_inventory_entry`. `confirm_sale` actualiza stock y versión como `eagle_sale_writer`. Si la actualización es no-HOT, PostgreSQL puede reevaluar la expresión y el predicado parcial de `products_canonical_gtin_uidx` aunque el código de barras siga igual. El mismo camino explica el `42501` de VENT-17 para Inventario y el de VENT-18 para Estado.

La implementación de `canonical_gtin(text)` validada en HU-PROD-02 es `IMMUTABLE`, `STRICT` y `SECURITY INVOKER`, con `search_path` fijo. Comprueba entre 12 y 13 dígitos, valida el dígito de control y rellena hasta 14 posiciones. Opera sobre el argumento mediante funciones de catálogo. Su cuerpo carece de consultas a tablas, escritura y SQL dinámico. El ajuste exige esa definición y verifica en catálogo que el índice único válido usa el helper como clave y en el predicado.

| Rol | Antes del ajuste | Después |
|---|---|---|
| `eagle_product_status` | USAGE existente del esquema privado y EXECUTE de `session_uid()`. Falta EXECUTE de GTIN. | Se agrega solo EXECUTE de `canonical_gtin(text)`, sin opción de delegación. |
| `eagle_inventory_entry` | EXECUTE de GTIN de VENT-17. | Se conserva. |
| `eagle_product_registrar`, `eagle_sale_writer` | EXECUTE de GTIN por sus contratos existentes. | Se conserva. |
| `PUBLIC`, `anon`, `authenticated`, `authenticator`, `service_role` | El destino debe carecer de acceso efectivo. La fixture simula una ACL por defecto insegura para `service_role`. | El ajuste aborta ante ACL residuales o membresías alcanzables desde la API. |

El esquema privado ya concede USAGE específico a Estado para resolver `session_uid()`. La migración comprueba ese permiso y aborta si falta, si el rol puede crear objetos o si ejecuta otras rutinas privadas. La ejecución del índice utiliza la referencia de catálogo a la función. El cambio operativo es un solo GRANT por el propietario de la función. Las comprobaciones posteriores y el GRANT comparten una transacción.

## Orden de instalación y verificaciones

1. **Verificar el destino y obtener autorización de diagnóstico.** Ejecutar [diagnóstico VENT-19](diagnostico.sql), [diagnóstico VENT-18](../hu-vent-18/diagnostico.sql) y [diagnóstico de acceso VENT-15](../hu-vent-15/diagnostico-acceso.sql) en solo lectura. Confirmar versión, cuerpos, propietarios, ACL de rutinas, esquema y columnas, políticas RLS, membresías, índice, FK y rutas indirectas. La evidencia original informada en VENT-17 incluye el acceso directo a Ventas y Caja y la cascada de Kardex. La definición efectiva del helper, la titularidad de Estado, la ACL de servicio y la FK a líneas siguen pendientes de cotejo.
2. **Validar las dependencias de Productos e Inventario.** Confirmar HU-PROD-02, la RPC de Estado bajo su rol y la RPC existente de eliminación con el propietario de VENT-18. Comparar las RPC de Inventario y su dependencia de GTIN. Ante diferencias, detener la instalación y elaborar una corrección específica autorizada.
3. **Aplicar o verificar VENT-17.** Usar la variante definitiva local de Ventas, la instalación de Caja con unicidad de turno abierto y los pasos de Historial y Dashboard en el orden del [plan VENT-17](../hu-vent-17/plan-correccion.md). Confirmar que existe la relación de Kardex a la línea de venta y que el acceso directo a Ventas, líneas y Caja está cerrado. Aplicar [Kardex–GTIN](../hu-vent-17/compatibilidad-kardex-gtin.sql) solo si falta el permiso aprobado de Inventario. Mantener los transportes REAL cerrados.
4. **Aplicar o verificar VENT-18.** Confirmar las dos FK a Producto validadas con RESTRICT, la protección del vínculo a la línea y el DELETE directo denegado. La [protección del historial](../hu-vent-18/proteccion-historial.sql) contiene el reemplazo de `delete_product`. Reservar el despliegue de Productos hasta verificar Estado en el paso siguiente. Las variantes históricas de borrado y de Ventas que reinstalan los permisos o las cascadas quedan fuera del procedimiento.
5. **Aplicar VENT-19.** Con autorización específica, ejecutar [el ajuste de Estado](permiso-gtin-estado.sql) como propietario de `canonical_gtin`, en una ventana sin cambios concurrentes de roles ni DDL. Si el diagnóstico muestra un permiso residual o un objeto distinto, detenerse. El ajuste de Estado y el de Kardex son complementarios y cada uno afecta a un rol distinto. La función, el índice, las FK, las RPC y las políticas conservan sus definiciones.
6. **Verificar antes de publicar.** Repetir los diagnósticos y comparar los ACL previos y posteriores. Probar con fixtures autorizados el caso no-HOT de la RPC de Estado, historial, entradas y stock, unicidad GTIN, rechazo de borrado con referencias y falta de EXECUTE desde la API. Revisar también el camino de edición de Productos. Evaluar por separado cualquier habilitación de Ventas y Caja REAL.

## Riesgos residuales y reversión

- `update_product` escribe como `eagle_product_editor` y puede recorrer el mismo camino no-HOT. El ensayo local reproduce el `42501` en ese rol. Verificar su ACL y el caso no-HOT en el destino. Una corrección para edición requiere alcance y autorización separados.
- Una ACL por defecto hacia `service_role`, una membresía inesperada o una función equivalente con otro cuerpo detienen el ajuste. La diferencia se revisa antes de autorizar cualquier cambio adicional.
- Ante un fallo durante la transacción, el GRANT se revierte con ella. Tras confirmar, si la captura previa acredita que VENT-19 introdujo el permiso, el propietario puede revocar exclusivamente ese EXECUTE con autorización. La reversión preserva el GTIN, las FK RESTRICT y los datos históricos. El cambio de estado vuelve a quedar sujeto al fallo no-HOT.

## Ensayo local

Después de compilar el backend, ejecutar los ensayos de VENT-18 y VENT-19 al final del bloque `try` de una copia del arnés de VENT-17 en su mismo directorio. Pasar el directorio `bin` de PostgreSQL 17.12 a Node. El clúster desechable usa loopback y perfiles sintéticos.

```js
const { verifyProductHistory } = await import("../../../../../docs/architecture/hu-vent-18/ensayo-historial.mjs")
await verifyProductHistory({ query, sell, request, product, literal, state, bootstrap, repo, registered, movement })
const { verifyStatusGtin } = await import("../../../../../docs/architecture/hu-vent-19/ensayo-gtin.mjs")
await verifyStatusGtin({ query, sell, request, product, literal, state, bootstrap, repo, registered })
```
