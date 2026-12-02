# VENT-20 · Manifiesto de seguridad para auditoría del destino

## Edición y dependencias de índices

`update_product` escribe como `eagle_product_editor` y actualiza `updatedAt`. En un UPDATE no-HOT, PostgreSQL reevalúa la expresión y el predicado de `products_canonical_gtin_uidx`. El permiso que faltaba era EXECUTE sobre `product_registration_private.canonical_gtin(text)`, la misma dependencia de VENT-19. VENT-20 agrega ese permiso sin opción de delegación. Conserva la comprobación ADMIN, la versión optimista y las ACL de columnas. USAGE del esquema ya existe para `session_uid()`. La migración exige el cuerpo auditado del helper, `IMMUTABLE`, `STRICT`, `SECURITY INVOKER` y `search_path` fijo, además del índice válido y la ausencia de rutas de membresía desde la API.

Las dos variantes locales de `update_product` admiten nombre, precio y categoría. Sus listas de campos y ACL excluyen `costPrice` y `barcode`. Las pruebas verifican ese rechazo y prueban costo, código y duplicados por la RPC autorizada de registro. La variante extendida HU-PROD-03 referencia valores actuales de `imageUrl`, `brand`, `specs` y `minStock` en el UPDATE. Su instalador concede UPDATE sobre esos campos. El ensayo reprodujo un `42501` de tabla por falta de SELECT y confirmó el éxito cuando una transacción de prueba simuló la lectura de esas columnas. El rollback revirtió la simulación. Cotejar esa variante y sus ACL en el original antes de autorizar la edición.

`register_product` evalúa el mismo índice al insertar y su rol ya tiene EXECUTE desde HU-PROD-02. `set_product_active`, `record_inventory_entry` y `confirm_sale` tienen permisos por VENT-19, VENT-17 y el instalador de Ventas respectivamente. Los helpers de autorización leen perfiles y `delete_product` elimina por PK con FK restrictivas. En el inventario local de índices funcionales, el índice de recibos de Billing usa el operador JSONB interno `->>`. El índice parcial de Caja y los de altas pendientes usan predicados de columnas. El diagnóstico lista expresiones y dependencias registradas para encontrar variantes o funciones adicionales en el destino.

## Matriz de roles

Las RPC públicas identifican las rutinas que se ejecutan bajo su rol propietario. Los permisos USAGE de la matriz comprenden `public` y, según el dominio indicado, `product_registration_private`, `sales_private` o `billing_private`. Los permisos por columnas y RLS se verifican contra el instalador de cada dominio.

| Rol | RPC y funciones que ejecuta | Permisos estrictamente requeridos |
|---|---|---|
| `eagle_product_registrar` | `can_register_product`, `register_product`; `session_uid`, `canonical_gtin` | USAGE en `public` y el esquema privado de Productos. Lectura acotada de perfiles y supervisores, INSERT de columnas de alta y SELECT de ID. |
| `eagle_product_editor` | `can_update_product`, `update_product`, `delete_product`; `session_uid`, `canonical_gtin` desde VENT-20 | USAGE en Producto. Lectura de identidad, ID y versión según RLS, UPDATE comercial por columnas, DELETE en Productos para la RPC. Sin UPDATE de código o costo ni DELETE en Kardex. |
| `eagle_product_status` | `can_set_product_active`, `set_product_active`; `session_uid`, `canonical_gtin` desde VENT-19 | USAGE en Producto, lectura acotada de identidad y estado, UPDATE de `isActive` y `updatedAt`. |
| `eagle_inventory_entry` | `can_record_inventory_entry`, `record_inventory_entry`, `list_inventory_movements`; `session_uid`, `canonical_gtin` desde VENT-17 | USAGE en Producto, lectura acotada de perfiles y productos, UPDATE de stock y versión, SELECT e INSERT de columnas de Kardex. |
| `eagle_sale_writer` | `confirm_sale`; `session_uid`, `canonical_gtin`, `sales_private.can_sell` | USAGE en Producto y Ventas, lectura acotada de perfiles, turnos y catálogo, UPDATE de stock y versión, INSERT de venta, líneas y Kardex, escritura de idempotencia. UPDATE de ID de turno para bloqueo de fila según el instalador. |
| `eagle_cash_writer` | `open_cash_shift`, `get_active_cash_shift`, `close_cash_shift`, `get_sale_request_result`; `session_uid`, `sales_private.cash_actor` | USAGE en Producto y Ventas, lectura acotada de perfiles, ventas y recibos, SELECT, INSERT y UPDATE de columnas de turno previstas. |
| `eagle_sales_reader` | `list_pos_sales`, `get_pos_sale`, `get_pos_sales_indicators`; `session_uid`, `sales_private.history_role` | USAGE en Producto y Ventas, SELECT acotado sobre perfiles, ventas, líneas, catálogo y recibos según RLS. |
| `eagle_billing_dev` | No requiere EXECUTE de GTIN ni de las RPC anteriores | USAGE en Ventas y Billing, SELECT de columnas fiscales de Ventas, escritura acotada de reservas, series e instantáneas según su manifiesto independiente. |
| `eagle_billing_worker` | Sin EXECUTE adicional de GTIN ni de las RPC de Productos | LOGIN dedicado, herencia exclusiva de `eagle_billing_dev` sin SET ni ADMIN sobre ese rol, aprovisionamiento separado. |

`PUBLIC`, `anon`, `authenticated`, `authenticator` y `service_role` deben carecer de EXECUTE de GTIN y acceso mediante membresías a los roles que lo ejecutan. Para el editor se admite la membresía administrativa del propietario que ejecuta el ajuste, con INHERIT y SET deshabilitados. `authenticated` conserva las RPC autorizadas y las lecturas permitidas por RLS. El caso local de una ACL por defecto a `service_role` es una simulación, que el paquete rechaza y requiere aclarar en el original.

## Orden, verificaciones y detención

1. **Auditoría autorizada de solo lectura.** Ejecutar [VENT-20](diagnostico.sql), [VENT-19](../hu-vent-19/diagnostico.sql), [VENT-18](../hu-vent-18/diagnostico.sql) y [acceso VENT-15](../hu-vent-15/diagnostico-acceso.sql). Comparar el catálogo del original con los contratos locales. Confirmar versión, variante de edición, propietarios, ACL de tabla, columna y función, ACL por defecto, membresías, RLS, claves históricas, índices de Caja y GTIN, y rutas indirectas de escritura. Los hallazgos informados sobre el original no acreditan esas precondiciones.
2. **Base de Productos e Inventario.** Confirmar HU-PROD-02, RPC de edición y estado con el rol esperado, Inventario y la RPC existente de eliminación que requiere VENT-18. Si falta un componente o la variante extendida carece de la lectura requerida, detener la activación y revisar esa diferencia con autorización separada.
3. **VENT-17.** Confirmar o aplicar la variante definitiva de Ventas, Caja, Historial y Dashboard conforme al [plan VENT-17](../hu-vent-17/plan-correccion.md). Verificar el vínculo de Kardex a la línea y el cierre de ACL de API. Aplicar [Kardex–GTIN](../hu-vent-17/compatibilidad-kardex-gtin.sql) si falta el permiso aprobado de Inventario.
4. **VENT-18.** Aplicar o verificar [la protección del historial](../hu-vent-18/proteccion-historial.sql). Exigir ambas FK hacia Productos en RESTRICT, FK de Kardex a la línea validada y DELETE directo denegado.
5. **VENT-19 → VENT-20.** Confirmar primero [Estado–GTIN](../hu-vent-19/permiso-gtin-estado.sql) y luego aplicar [Edición–GTIN](permiso-gtin-edicion.sql) como propietario del helper. VENT-20 requiere los grants de Inventario y Estado. Una vez aplicado VENT-20, verificar VENT-19 por catálogo. El instalador histórico VENT-19 espera una ACL anterior a Edición y rechazaría ese grant adicional si se reejecuta. Mantener los transportes REAL cerrados durante el proceso.
6. **Postvalidación.** Contrastar el único cambio de ACL de VENT-20, repetir diagnósticos y ejercitar las RPC sobre fixtures con actualizaciones no-HOT. Comparar Kardex, líneas, stock, unicidad GTIN y permisos efectivos. Detenerse ante discrepancias de cuerpo, índice, membresías, permisos residuales, pérdida de historial, nuevas rutas de escritura o fallo de una RPC requerida.

La reversión posterior a COMMIT, con autorización y evidencia de que VENT-20 introdujo el permiso, consiste en retirar únicamente EXECUTE del helper a `eagle_product_editor`. Conserva los grants de Inventario y Estado, el índice y las FK. La edición vuelve a quedar expuesta al fallo no-HOT.

## Reproducción local

Compilar el backend y extender una copia del arnés VENT-17 en su mismo directorio con el [ensayo de VENT-18](../hu-vent-18/ensayo-historial.mjs), el [ensayo de VENT-19](../hu-vent-19/ensayo-gtin.mjs) y el siguiente bloque al final del `try`. Ejecutar la copia con Node y el directorio `bin` de PostgreSQL 17.12. El arnés monta un clúster efímero en loopback, con roles y registros sintéticos.

```js
const { verifyEditorGtin } = await import("../../../../../docs/architecture/hu-vent-20/ensayo-edicion.mjs")
await verifyEditorGtin({ query, sell, request, product, literal, state, bootstrap, repo, registered })
```
