# VENT-23 · Guion de la ventana de instalación de Ventas

**Estado: BLOQUEADA.** Ningún paso marcado como *Original* se ejecuta sin la autorización expresa del propietario para esta ventana. Cada cambio en el original tiene además su propia autorización: contención de servicio, instalador de Ventas, Caja, Historial e Indicadores, contención del borrado de `service_role`, VENT-18, permisos de Productos (Kardex–GTIN, VENT-19, VENT-20, contención de la edición de `service_role` y SELECT del editor) y, si aplica, el retiro de `anon`. Caja se instala con apertura y cierre cerrados a la API; no se activan Caja ni Ventas reales, ni se contacta APISUNAT.

Basado en [paquete-instalacion.md](paquete-instalacion.md) y en la evidencia v3 real del original (`evidencia-original.json`, SHA-256 `1e368eb9…61a`). El ensayo se hizo sobre la restauración del volcado real `original-20261207-1344.dump` (SHA-256 `bf196567…400d`; 0 diferencias en el alcance).

## Lugares de ejecución

| Marca | Dónde | Quién y cómo |
|---|---|---|
| **Local** | PowerShell en el equipo del operador, en la raíz del repositorio | Node.js 20 o posterior y PostgreSQL 17.12 en `C:\Program Files\PostgreSQL\17\bin` |
| **Temporal** | Clúster creado por `restauracion-aislada.mjs` dentro de la carpeta de la ventana, en `127.0.0.1:55499` | Conexión `-U postgres` sin contraseña. Nunca 5432 ni 5433 |
| **Original** | SQL Editor del proyecto `ixniekgyypunwpsuotbl`, como `postgres` | Archivo completo pegado en una pestaña nueva y una sola ejecución. Antes de cada paso, confirmar la referencia en la URL. Nunca `djkzkvbiaauvdyqoazub` |

En el SQL Editor, un archivo transaccional correcto termina con «Success. No rows returned». Cualquier `ERROR` significa que esa transacción se revirtió completa.

## Resumen de la ventana

Reversas: RP permisos de Productos (incluye Kardex–GTIN) · RE contención de la edición · R1 VENT-18 · R2 contención del borrado · R0 Caja, Historial e Indicadores · R3 Ventas y contención de servicio. Se aplican siempre en ese orden y solo las de lo ya confirmado ([tabla de reversa](#reversa)).

| Paso | Qué | Dónde | Resultado esperado | Reversa si se confirmó |
|---|---|---|---|---|
| 0 | `paquete-local.mjs --verify` | Local | `OK · 65 archivos` y el hash registrado | — |
| 1 | Evidencia v3 fresca y su SHA-256 | Original → Local | Una celda JSON; 64 hex | — (solo lectura) |
| 2 | `pg_dump` del original | Local (lectura del original) | Sin mensajes; SHA-256 del volcado | — (solo lectura) |
| 3 | Puntos de decisión | Local | Todas las filas de la tabla del paso 3 | — |
| 4 | Restauración aislada | Local → Temporal | `0 diferencias` y `RESTAURACION COMPROBADA` | — |
| 5 | Ensayo completo y reversa | Temporal | Dos FALLA previstas de VENT-18, 12 COMMIT, pruebas OK, 6 COMMIT de reversa, `0 diferencias` | Clúster eliminado |
| 6 | Contención de servicio | Original | Success | R3 |
| 7 | Instalador de Ventas | Original | Success | R3 |
| 8 | Verificación A–D | Original → Local | A: 5 `eagle_sale_*` en False; B 0; C True; solo `confirm_sale` | — |
| 8b | Caja, Historial, Indicadores, Kardex–GTIN | Original | 4 × Success; 7 RPC; conteos 0 | R0 (Caja, Historial, Indicadores) · RP (Kardex–GTIN) |
| 9 | Contención del borrado de `service_role` | Original | Success | R2 |
| 10 | VENT-18 | Original | Success | R1 |
| 10b | VENT-19, VENT-20, contención de la edición, SELECT del editor | Original | 4 × Success; verificación: seis `true` | RP (VENT-19, VENT-20, SELECT) · RE (contención) |
| 11 | Retiro de `anon` (solo sin VENT-18) | Original | Success | Su reversa, antes de RP |
| 12 | Evidencia final y volcado posterior | Original → Local | FK en RESTRICT; ejecutores como en la tabla del paso 12 | — |

## Hallazgos del ensayo que cambian el paquete

1. **VENT-18 no puede ir antes de Ventas.** Su preflight exige la FK `inventory_movements.saleItemId`, que crea el instalador de Ventas. Antes de Ventas falla con «query returned no rows» y no aplica ningún cambio. Orden válido: contención, Ventas, contención del borrado y VENT-18.
2. **En el original, `postgres` solo tiene ADMIN, sin INHERIT ni SET, sobre los roles técnicos.** Por eso VENT-18 fallaba con «must be owner of function delete_product». Se corrigió con una membresía temporal `INHERIT TRUE, SET FALSE` que se retira antes del COMMIT. `SET ROLE` no basta: `eagle_product_editor` no tiene CREATE en `public`.
3. **VENT-18 aborta mientras `service_role` pueda borrar.** El mensaje es «permisos destructivos heredados o alcanzables desde la API». La causa es que `authenticator` puede hacer `SET ROLE service_role`, y `service_role` tiene DELETE y TRUNCATE en `products` e `inventory_movements`. Para evitarlo, [contencion-borrado-servicio.sql](contencion-borrado-servicio.sql) retira solo esos dos privilegios. Requiere su propia autorización y confirmar que ningún consumidor de `service_role` borra productos ni movimientos (pendiente 2).
4. **Riesgo actual, demostrado sobre la restauración:** un ADMIN puede borrar con `delete_product` un producto que tiene Kardex, y su Kardex se borra en cascada. VENT-18 lo bloquea con el error FK `23503`.
5. **La reversa de Ventas (R3) no retira Caja, Historial ni Indicadores.** Ensayado: tras R3 quedan `eagle_cash_writer`, `eagle_sales_reader`, `open_cash_shift`, `list_pos_sales` y `get_pos_sales_indicators`. Para eso está [reversa-caja-historial.sql](reversa-caja-historial.sql) (R0), que va antes de R3 y admite instalación parcial.
6. **Productos está roto hoy en el original.** En la evidencia v3, `canonical_gtin` solo tiene EXECUTE para `postgres` y `eagle_product_registrar`. Además, el editor tiene UPDATE pero no SELECT sobre `imageUrl`, `brand`, `specs` y `minStock` (consta en el volcado). Sobre la restauración, sin cambios, Inventario y Estado fallan en UPDATE no-HOT con `permission denied for function canonical_gtin`. La edición (`update_product` HU-PROD-03, huella `COINCIDE`) falla **siempre** con `permission denied for table products`. Lo corrigen Kardex–GTIN (paso 8b) y VENT-19, VENT-20 y el SELECT del editor (paso 10b). El SELECT aborta mientras `service_role` ejecute `update_product` o `can_update_product`. Para eso está [contencion-edicion-servicio.sql](contencion-edicion-servicio.sql), que requiere su propia autorización y el pendiente 2.

Si no se autoriza el paso 9 (contención del borrado) o el 10 (VENT-18), **detener la ventana tras el paso 5**. La opción B del paquete (retirar el EXECUTE de `authenticated`) no tiene un archivo ensayado.

---

## Paso 0 · Preparación · Local

```powershell
Set-Location C:\Users\PC\Proyecto-POS-EagleGaming
$bin = "C:\Program Files\PostgreSQL\17\bin"
$v = "$env:USERPROFILE\EagleGaming-respaldos\$(Get-Date -Format yyyyMMdd-HHmm)"
New-Item -ItemType Directory $v | Out-Null
node docs/architecture/hu-vent-23/paquete-local.mjs --verify
```

- **Esperado:** `OK · 65 archivos; SHA-256 manifiesto <hash>`, con el mismo hash registrado al cerrar el paquete.
- **Si no coincide:** detener. Algún archivo cambió desde el `--lock`. Revisar `git diff` antes de continuar.
- Confirmar también que los transportes REAL están cerrados, que los usuarios fueron avisados y que la aplicación no escribirá durante la ventana.

## Paso 1 · Evidencia fresca · Original y Local

1. **Original:** ejecutar [evidencia-catalogo-original.sql](../hu-vent-21/evidencia-catalogo-original.sql). Devuelve una fila con una celda `evidencia_vent21`. Copiar la celda completa.
2. **Local**, con la celda en el portapapeles:

```powershell
[IO.File]::WriteAllText("$v\evidencia-pre.json", (Get-Clipboard -Raw).Trim(), (New-Object Text.UTF8Encoding $false))
node docs/architecture/hu-vent-23/sha256-evidencia.mjs "$v\evidencia-pre.json" > "$v\evidencia-pre.sha256"
Get-Content "$v\evidencia-pre.sha256"
```

- **Esperado:** se imprimen 64 caracteres hexadecimales.
- **Si no:** el script rechaza un JSON que no procede de la evidencia v3. Volver a copiar la celda completa.

## Paso 2 · Volcado definitivo · Local, de solo lectura contra el original

Copiar el host desde Dashboard › Connect › Session pooler. La contraseña se escribe al ejecutar el comando; no se guarda en ningún archivo.

```powershell
$pooler = "aws-1-<REGION>.pooler.supabase.com"   # copiar del Dashboard
& "$bin\pg_dump.exe" --dbname="host=$pooler port=5432 dbname=postgres user=postgres.ixniekgyypunwpsuotbl sslmode=require" `
  --password --format=custom --schema=public --schema=product_registration_private `
  --no-publications --no-subscriptions --file="$v\original-pre.dump"
node docs/architecture/hu-vent-23/sha256-evidencia.mjs --volcado "$v\original-pre.dump" > "$v\original-pre.dump.sha256"
Get-Content "$v\original-pre.dump.sha256"
```

- **Esperado:** `pg_dump` termina sin mensajes y se imprime el SHA-256.
- **Si falla por permisos de una tabla:** detener. En la evidencia, `tablas_volcables` tendrá una fila con `usuario_puede_leer = false`.

## Paso 3 · Puntos de decisión sobre la evidencia fresca · Local

```powershell
$e = [IO.File]::ReadAllText("$v\evidencia-pre.json") | ConvertFrom-Json
$e.meta.version; $e.conteos
$e.bloque_a | Format-Table relacion, polname, coincide_con_retiro_vent17 -AutoSize
'B filas que abortan: ' + @($e.bloque_b | Where-Object { $_.aborta_instalador }).Count
$e.bloque_c | Format-List postgres_17, identidad_vent17, puede_conceder_create, existe_*
$e.bloque_d | Where-Object { $_.firma -like 'public.update_product*' -or $_.firma -like '*canonical_gtin*' } | Format-Table firma, cotejo_huella, variante_observada, cumple_preflight_gtin -AutoSize
$e.rpc_ventas_caja | Format-Table rpc, existe -AutoSize
$e.fks | Format-Table tabla, columnas, tabla_referenciada, on_delete, validada, triggers_activos -AutoSize
$e.funciones_public | Where-Object { $_.firma -eq 'delete_product(text)' } | ForEach-Object { 'delete_product: ' + $_.propietario + ' · ' + ($_.ejecutores -join ', ') }
'Triggers: ' + @($e.complementaria.triggers_activos_tablas_rpc).Count + ' · escrituras API: ' + @($e.complementaria.escrituras_api_productos_kardex | Where-Object { $_.ins_upd -or $_.del_trunc_trig }).Count
$e.funciones_productos | Where-Object { $_.firma -match 'canonical_gtin|update_product' } | ForEach-Object { $_.firma + ': ' + ($_.ejecutores_no_superusuario -join ', ') }
```

| Comprobación | Continuar si (valor real de la v3) | Si no coincide |
|---|---|---|
| Versión | PostgreSQL 17.x | Detener |
| `conteos` | Ventas, líneas y turnos en 0 | Detener y reabrir la conciliación de VENT-24 |
| A | Las 7 políticas con `True` | Detener: el instalador abortaría |
| B | 0 | Detener |
| C | `postgres_17`, `identidad_vent17` y `puede_conceder_create` en `True`; todos los `existe_*` y `revisar_indice_historial_linea` en `False` (R0 solo retira `eagle_history_line_sale_idx` si lo creó Historial; si no, lo conserva y avisa) | Detener: estado parcial |
| D | `update_product`: `COINCIDE` y `HU-PROD-03`; `canonical_gtin`: preflight `True` | Detener |
| RPC | Las 7 con `existe = False` | Detener |
| FK | Todas validadas y con triggers activos. Kardex→Productos en `CASCADE`, líneas→Productos en `RESTRICT`, líneas→Ventas en `CASCADE`, Ventas→Turnos en `SET NULL` | Cualquier otro valor: detener, porque la reversa de VENT-18 está escrita para este estado |
| `delete_product` | Propietario `eagle_product_editor`; ejecutores `anon, authenticated, eagle_product_editor, postgres, service_role` | Detener |
| Complementaria | `Triggers: 0 · escrituras API: 0` | Detener |
| Productos | `canonical_gtin`: `eagle_product_registrar, postgres`. `can_update_product()` y `update_product(…)`: `authenticated, eagle_product_editor, postgres, service_role` | Detener: los pasos 8b y 10b están ensayados para este estado |

## Paso 4 · Restauración aislada · Local → Temporal

```powershell
node docs/architecture/hu-vent-23/restauracion-aislada.mjs --bin $bin `
  --dump "$v\original-pre.dump" --sha256-dump (Get-Content "$v\original-pre.dump.sha256") `
  --evidencia "$v\evidencia-pre.json" --sha256 (Get-Content "$v\evidencia-pre.sha256") `
  --trabajo $v --informe "$v\diferencias-restauracion.txt" --conservar
```

- **Esperado**, en unos 60 segundos:
  - `pg_restore: estado 1, errores 0, esperados 1`
  - `0 diferencias en el alcance del volcado`
  - `Conteos restaurados` con `public.sales`, `public.sale_items` y `public.inventory_movements` en 0
  - `RESTAURACION COMPROBADA` y `Clúster conservado en …`
- **Si no coincide:** detener la ventana. Revisar `diferencias-restauracion.txt`. Sin restauración comprobada no hay copia de recuperación.

## Paso 5 · Ensayo de la ventana sobre la restauración · Temporal

```powershell
Get-ChildItem Env:PG* | Remove-Item
$c = (Get-ChildItem "$v\restauracion-*" -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
& "$bin\pg_ctl.exe" -D "$c\datos" -l "$c\ensayo.log" -w -o "-h 127.0.0.1 -p 55499" start
function Invoke-Local([string]$Archivo) {
  & "$bin\psql.exe" -X -q -h 127.0.0.1 -p 55499 -U postgres -d postgres -v ON_ERROR_STOP=1 -f $Archivo
  if ($LASTEXITCODE -eq 0) { Write-Host "COMMIT  $Archivo" } else { Write-Host "FALLA   $Archivo" -ForegroundColor Red }
}
function Get-LocalEvidence {
  (& "$bin\psql.exe" -X -qAt -h 127.0.0.1 -p 55499 -U postgres -d postgres -f docs/architecture/hu-vent-21/evidencia-catalogo-original.sql) -join "" -replace '"fecha": "[^"]*"', ''
}
function Invoke-Api([string]$Sub, [string]$Sql, [string]$Rol = 'authenticated', [string]$Fin = 'ROLLBACK', [switch]$NoHot) {
  $claims = '{"role":"' + $Rol + '"' + $(if ($Sub) { ',"sub":"' + $Sub + '"' } else { '' }) + '}'
  # -NoHot: un índice sobre updatedAt, dentro de la transacción, fuerza el UPDATE no-HOT (como una página llena).
  $idx = if ($NoHot) { 'CREATE INDEX ensayo_no_hot ON public.products ("updatedAt");' } else { '' }
  "BEGIN; $idx SET LOCAL ROLE $Rol; SET LOCAL request.jwt.claims = '$claims'; $Sql; $Fin;" |
    & "$bin\psql.exe" -X -qAt -h 127.0.0.1 -p 55499 -U postgres -d postgres -v ON_ERROR_STOP=1
}
function Get-LocalProductos {
  ("BEGIN READ ONLY;`n" + (Get-Content -Raw docs/architecture/hu-vent-23/verificacion-permisos-productos.sql) + "`nROLLBACK;") |
    & "$bin\psql.exe" -X -qAt -h 127.0.0.1 -p 55499 -U postgres -d postgres
}
$pre = Get-LocalEvidence
Get-LocalProductos                                                          # f|f|f|f|t|f|{eagle_product_registrar,postgres}
Invoke-Local docs/architecture/hu-vent-18/proteccion-historial.sql          # debe FALLAR: query returned no rows
Invoke-Local docs/architecture/hu-vent-23/contencion-servicio.sql
Invoke-Local docs/architecture/hu-vent-02/instalacion-ventas.sql
Invoke-Local docs/architecture/hu-vent-05/instalacion-caja.sql
Invoke-Local docs/architecture/hu-vent-09/instalacion-historial.sql
Invoke-Local docs/architecture/hu-vent-10/instalacion-indicadores.sql
Invoke-Local docs/architecture/hu-vent-17/compatibilidad-kardex-gtin.sql
Invoke-Local docs/architecture/hu-vent-18/proteccion-historial.sql          # debe FALLAR: permisos destructivos
Invoke-Local docs/architecture/hu-vent-23/contencion-borrado-servicio.sql
Invoke-Local docs/architecture/hu-vent-18/proteccion-historial.sql
Invoke-Local docs/architecture/hu-vent-19/permiso-gtin-estado.sql
Invoke-Local docs/architecture/hu-vent-20/permiso-gtin-edicion.sql
Invoke-Local docs/architecture/hu-vent-23/contencion-edicion-servicio.sql
Invoke-Local docs/architecture/hu-vent-23/permiso-select-editor.sql
Get-LocalProductos                                                          # t|t|t|t|t|t|{…cinco roles…,postgres}
$q = { param($s) & "$bin\psql.exe" -X -qAt -h 127.0.0.1 -p 55499 -U postgres -d postgres -c $s }
$adm = & $q "select id from public.profiles where role='ADMIN' order by id limit 1"
$caj = & $q "select id from public.profiles where role='CAJERO' order by id limit 1"
$cli = & $q "select id from public.profiles where role='CLIENTE' order by id limit 1"
$p1, $p2 = & $q "select id from public.products order by id"
Invoke-Api $adm "SELECT public.record_inventory_entry(gen_random_uuid(),'$p1',1,'Ensayo',NULL); SELECT public.delete_product('$p1')"
Invoke-Api $adm "SELECT public.delete_product('$p2')"
Invoke-Api $caj "SELECT public.delete_product('$p2')"
Invoke-Api $cli "SELECT public.delete_product('$p2')"
Invoke-Api '' "SELECT public.delete_product('$p2')" anon
Invoke-Api '' "DELETE FROM public.products WHERE id = '$p2'" service_role
Invoke-Api $adm "DELETE FROM public.products WHERE id = '$p2'"
$ts = "(SELECT ""updatedAt"" FROM public.products WHERE id = '$p1')"
$cambios = & $q "select jsonb_build_object('name','Ensayo','category',category,'price',price::text,'sku',sku,'description',description,'brand',brand,'imageUrl',to_jsonb(p)->'imageUrl','specs',specs,'minStock',to_jsonb(p)->'minStock') from public.products p where id = '$p1'"
Invoke-Api $adm "SELECT public.record_inventory_entry(gen_random_uuid(),'$p1',1,'Ensayo',NULL)" -NoHot
Invoke-Api $adm "SELECT public.set_product_active('$p1',$ts,false)" -NoHot
Invoke-Api $adm "SELECT public.update_product('$p1',$ts,'$cambios'::jsonb)"
Invoke-Api $adm "SELECT public.update_product('$p1',$ts,'$cambios'::jsonb)" -NoHot
Invoke-Api $caj "SELECT public.update_product('$p1',$ts,'$cambios'::jsonb)"
Invoke-Api '' "SELECT public.update_product('$p1',now()::timestamp,'{}'::jsonb)" service_role
```

**Esperado**, en ese orden:

1. Primer VENT-18: `FALLA … query returned no rows`.
2. Contención, Ventas, Caja, Historial, Indicadores y Kardex–GTIN: `COMMIT`.
3. Segundo VENT-18: `FALLA … permisos destructivos heredados o alcanzables desde la API`.
4. Contención del borrado, tercer VENT-18, VENT-19, VENT-20, contención de la edición y SELECT del editor: `COMMIT`. Sin la contención de la edición, el SELECT falla con «Acceso indirecto o ejecución de la RPC fuera del contrato de API».
5. Pruebas de borrado:

| Prueba | Resultado esperado |
|---|---|
| ADMIN borra un producto con Kardex | Se crea la entrada y el borrado falla con `violates foreign key constraint "inventory_movements_productId_fkey"` |
| ADMIN borra un producto sin Kardex | `{"id": …}`, dentro de una transacción que termina en ROLLBACK |
| CAJERO o CLIENTE | `Eliminación no autorizada` |
| `anon` | `permission denied for function delete_product` |
| `service_role` o ADMIN con DELETE directo | `permission denied for table products` |

6. Pruebas de Productos, todas con ROLLBACK (antes de los pasos 8b y 10b, las tres primeras fallaban con `42501`):

| Prueba | Resultado esperado |
|---|---|
| ADMIN, entrada de Inventario no-HOT | JSON con `movement` y `stockAfter` |
| ADMIN, cambio de estado no-HOT | `{"id": …, "isActive": false}` |
| ADMIN, edición extendida HOT y no-HOT | `{"id": …}` |
| CAJERO edita | `Edición no autorizada` |
| `service_role` edita | `permission denied for function update_product` |

Ensayo de la reversa, en orden inverso:

```powershell
node docs/architecture/hu-vent-23/reversa-desde-evidencia.mjs --evidencia "$v\evidencia-pre.json" `
  --sha256 (Get-Content "$v\evidencia-pre.sha256") --salida "$v\reversa-ventas.sql"
Invoke-Local docs/architecture/hu-vent-23/reversa-permisos-productos.sql
Invoke-Local docs/architecture/hu-vent-23/contencion-edicion-servicio-reversa.sql
Invoke-Local docs/architecture/hu-vent-18/proteccion-historial-reversa.sql
Invoke-Local docs/architecture/hu-vent-23/contencion-borrado-servicio-reversa.sql
Invoke-Local docs/architecture/hu-vent-23/reversa-caja-historial.sql
Invoke-Local "$v\reversa-ventas.sql"
if ($pre -eq (Get-LocalEvidence)) { '0 diferencias tras la reversa' } else { 'HAY DIFERENCIAS' }
& "$bin\pg_ctl.exe" -D "$c\datos" -m fast -w stop
Remove-Item -Recurse -Force $c
```

- **Esperado:** seis `COMMIT`, `0 diferencias tras la reversa` y la carpeta `restauracion-*` eliminada.
- **Si no coincide:** detener la ventana. Un archivo no se comporta en el estado actual del original como en el ensayo.

---

## Paso 6 · Contención de servicio · Original

Ejecutar [contencion-servicio.sql](contencion-servicio.sql).

- **Esperado:** «Success. No rows returned».
- **Si falla:** la transacción se revirtió sola y no hay nada que revertir. Detener la ventana.

## Paso 7 · Instalador de Ventas · Original, inmediatamente después del paso 6

Ejecutar [instalacion-ventas.sql](../hu-vent-02/instalacion-ventas.sql).

- **Esperado:** «Success. No rows returned».
- **Si falla:** la transacción se revirtió, pero la contención ya está confirmada. Revertirla con la [reversa de Ventas](#reversa) (R3) o, con autorización, reintentar tras resolver la causa.

## Paso 8 · Verificación A–D · Original y Local

El SQL Editor solo muestra el último resultado, así que A–D se leen de la evidencia v3, que contiene esos bloques. En el **Original**, volver a ejecutar la evidencia y copiar la celda. Después, en **Local**:

```powershell
[IO.File]::WriteAllText("$v\evidencia-post-ventas.json", (Get-Clipboard -Raw).Trim(), (New-Object Text.UTF8Encoding $false))
node docs/architecture/hu-vent-23/sha256-evidencia.mjs "$v\evidencia-post-ventas.json" > "$v\evidencia-post-ventas.sha256"
$e = [IO.File]::ReadAllText("$v\evidencia-post-ventas.json") | ConvertFrom-Json
$e.bloque_a | Format-Table relacion, polname, coincide_con_retiro_vent17 -AutoSize
'B filas: ' + @($e.bloque_b).Count
$e.bloque_c | Format-List existe_sales_private, existe_escritor_ventas
$e.bloque_d | Where-Object { $_.firma -like 'public.update_product*' } | Format-Table firma, cotejo_huella, variante_observada -AutoSize
$e.rpc_ventas_caja | Where-Object { $_.existe } | Format-Table rpc
$e.funciones_public | Where-Object { $_.firma -like 'confirm_sale*' } | Format-List execute_public, ejecutores
$e.conteos
```

- **Esperado** (igual que en el ensayo):
  - A: solo las cinco políticas `eagle_sale_*`, todas en `False`.
  - B: 0 filas.
  - C: ambos valores en `True`.
  - D: sin cambios.
  - RPC: solo existe `confirm_sale`, con `execute_public` en `False` y ejecutor único `{eagle_sale_writer}`.
  - Conteos: todos en 0.
- **Si no coincide:** revertir con R3.

## Paso 8b · Caja, Historial e Indicadores · Original, en este orden

Ejecutar, cada uno en su pestaña y tras el «Success» del anterior: [instalacion-caja.sql](../hu-vent-05/instalacion-caja.sql), [instalacion-historial.sql](../hu-vent-09/instalacion-historial.sql), [instalacion-indicadores.sql](../hu-vent-10/instalacion-indicadores.sql) y [compatibilidad-kardex-gtin.sql](../hu-vent-17/compatibilidad-kardex-gtin.sql) (Kardex–GTIN: un GRANT de EXECUTE sobre `canonical_gtin` a `eagle_inventory_entry`). No ejecutar [activar-escrituras-caja.sql](../hu-vent-05/activar-escrituras-caja.sql): tiene autorización propia y queda fuera de la ventana.

- **Esperado:** cuatro «Success. No rows returned».
- **Si falla uno:** su transacción se revirtió. Aplicar R0 y R3 (si falla Historial, Indicadores o Kardex–GTIN), o detener con lo confirmado (estado seguro). Ver la [tabla de reversa](#reversa).
- **Verificación:** volver a ejecutar la evidencia en el **Original**, guardarla como `evidencia-post-caja.json` con su SHA-256 (como en el paso 8) y en **Local**:

```powershell
$e = [IO.File]::ReadAllText("$v\evidencia-post-caja.json") | ConvertFrom-Json
$e.rpc_ventas_caja | Format-Table rpc, existe -AutoSize
$e.funciones_public | Where-Object { $_.firma -match '^(open|close|get_active)_cash|^get_sale_request|^list_pos|^get_pos' } | Format-Table firma, propietario, execute_public, ejecutores -AutoSize
$e.bloque_c | Format-List existe_*, revisar_indice_historial_linea
'B filas: ' + @($e.bloque_b).Count; $e.conteos
```

- **Esperado** (valores del ensayo):
  - RPC: las 7 con `existe = True`.
  - `open_cash_shift` y `close_cash_shift`: propietario `eagle_cash_writer` y ejecutor único `{eagle_cash_writer}`.
  - `get_active_cash_shift` y `get_sale_request_result` (propietario `eagle_cash_writer`), `list_pos_sales`, `get_pos_sale` y `get_pos_sales_indicators` (propietario `eagle_sales_reader`): ejecutores `{authenticated, <propietario>, postgres}`.
  - Todas con `execute_public = False`. C: todos los `existe_*` y `revisar_indice_historial_linea` en `True`. B: 0. Conteos: todos en 0.
  - `$e.funciones_productos | Where-Object { $_.firma -like '*canonical_gtin*' } | ForEach-Object { $_.ejecutores_no_superusuario -join ', ' }` devuelve `eagle_inventory_entry, eagle_product_registrar, eagle_sale_writer, postgres`.
- **Si no coincide:** RP, R0 y R3, en ese orden.

## Paso 9 · Contención del borrado de `service_role` · Original

Ejecutar [contencion-borrado-servicio.sql](contencion-borrado-servicio.sql). Requiere autorización propia (hallazgo 3).

- **Esperado:** «Success. No rows returned».
- **Si falla** con «ya no tiene DELETE», el estado difiere de la evidencia: detener y revisar. Si se decide no seguir, RP, R0 y R3, en ese orden, devuelven el original al estado previo al paso 6. R3 sola no basta: dejaría Caja, Historial, Indicadores y Kardex–GTIN.

## Paso 10 · VENT-18 · Original

Ejecutar [proteccion-historial.sql](../hu-vent-18/proteccion-historial.sql).

- **Esperado:** «Success. No rows returned».
- **Si falla:** la transacción se revirtió. Aplicar RP, R2, R0 y R3, en ese orden, o detener con lo confirmado, que es un estado seguro: `confirm_sale` está cerrada y no hay escrituras. Registrar el mensaje. (Ensayado: «R2 y luego R3» deja Caja, Historial, Indicadores y Kardex–GTIN instalados.)

## Paso 10b · Permisos de Productos · Original, en este orden

Ejecutar, cada uno en su pestaña y tras el «Success» del anterior:

1. [permiso-gtin-estado.sql](../hu-vent-19/permiso-gtin-estado.sql) (VENT-19)
2. [permiso-gtin-edicion.sql](../hu-vent-20/permiso-gtin-edicion.sql) (VENT-20)
3. [contencion-edicion-servicio.sql](contencion-edicion-servicio.sql), con autorización propia y el pendiente 2 confirmado para la edición
4. [permiso-select-editor.sql](permiso-select-editor.sql)

Los tres primeros añaden un solo GRANT o REVOKE cada uno. El último añade `SELECT ("imageUrl", brand, specs, "minStock")` al editor.

- **Esperado:** cuatro «Success. No rows returned».
- **Si no se autoriza la contención de la edición:** detener tras VENT-20. La edición sigue fallando como hoy (hallazgo 6) y el resto queda en estado seguro.
- **Si falla uno:** su transacción se revirtió. Detener con lo confirmado, o aplicar RP y RE (si el punto 3 se confirmó). RP también retira Kardex–GTIN del paso 8b: el resultado es el estado tras el paso 10 sin Kardex–GTIN (ensayado: esa es la única diferencia). Para volver al estado previo al paso 6, seguir con R1, R2, R0 y R3.
- **Verificación:** en el **Original**, ejecutar [verificacion-permisos-productos.sql](verificacion-permisos-productos.sql). Es una sola SELECT de solo lectura.
  - **Esperado:** las seis columnas en `true` y `gtin_ejecutores` = `{eagle_inventory_entry,eagle_product_editor,eagle_product_registrar,eagle_product_status,eagle_sale_writer,postgres}`.
  - **Si no coincide:** RP y RE (y, para volver al estado previo, R1, R2, R0 y R3).

## Paso 11 · Retiro de `anon` sobre `delete_product` · Original o Local

VENT-18 ya lo incluye, así que tras el paso 10 basta con comprobarlo en el paso 12. Solo si VENT-18 no se aplicó y el retiro tiene su propia autorización, ejecutar en el **Original** [revocar-anon-delete-product.sql](../hu-vent-21/revocar-anon-delete-product.sql). Está ensayado: es compatible con aplicar VENT-18 después y su [reversa](../hu-vent-21/revocar-anon-delete-product-reversa.sql) (RA) devuelve el estado previo. RA va antes de RP.

- **Esperado:** «Success. No rows returned».

## Paso 12 · Evidencia final y volcado posterior · Original y Local

Volver a ejecutar la evidencia en el **Original** y copiar la celda. Después, en **Local**:

```powershell
[IO.File]::WriteAllText("$v\evidencia-final.json", (Get-Clipboard -Raw).Trim(), (New-Object Text.UTF8Encoding $false))
node docs/architecture/hu-vent-23/sha256-evidencia.mjs "$v\evidencia-final.json" > "$v\evidencia-final.sha256"
$e = [IO.File]::ReadAllText("$v\evidencia-final.json") | ConvertFrom-Json
$e.fks | Format-Table tabla, columnas, tabla_referenciada, on_delete, validada -AutoSize
$e.funciones_public | Where-Object { $_.firma -eq 'delete_product(text)' -or $_.firma -like 'confirm_sale*' } | Format-Table firma, execute_public, ejecutores -AutoSize
& "$bin\pg_dump.exe" --dbname="host=$pooler port=5432 dbname=postgres user=postgres.ixniekgyypunwpsuotbl sslmode=require" `
  --password --format=custom --schema=public --schema=product_registration_private --schema=sales_private `
  --no-publications --no-subscriptions --file="$v\original-post.dump"
node docs/architecture/hu-vent-23/sha256-evidencia.mjs --volcado "$v\original-post.dump" > "$v\original-post.dump.sha256"
```

- **Esperado:**
  - Kardex→Productos y líneas→Productos en `RESTRICT`.
  - `inventory_movements.saleItemId` → `sale_items` en `NO ACTION`.
  - `delete_product` con ejecutores `{authenticated, eagle_product_editor, postgres}`.
  - `confirm_sale` solo con `{eagle_sale_writer}`.
  - Las seis RPC de Caja, Historial e Indicadores, como en el paso 8b.
  - `canonical_gtin`, `update_product` y `can_update_product` en `funciones_productos`:
    - `canonical_gtin`: los cinco roles técnicos y `postgres`.
    - `update_product` y `can_update_product`: sin `service_role`.
  - [verificacion-permisos-productos.sql](verificacion-permisos-productos.sql) igual que en el paso 10b.
- **Si no coincide:** aplicar los criterios de reversa.

Cierre: los transportes REAL y las banderas del frontend siguen cerrados. Caja queda instalada sin escrituras; su activación no forma parte de esta ventana. Conservar `$v` completo fuera del repositorio.

---

## Reversa

El orden de reversa es siempre el inverso de lo instalado: **RP, RE, R1, R2, R0, R3**, omitiendo las que correspondan a pasos no confirmados. RP va primero porque cubre tanto Kardex–GTIN (8b) como VENT-19, VENT-20 y el SELECT (10b), y sus comprobaciones admiten la aplicación parcial.

**Si falla el paso N, aplicar estas reversas en este orden.** «Último confirmado» es el último archivo que dio «Success». En todas las filas desde el paso 7 se puede, en su lugar, detener con lo confirmado: es un estado seguro (`confirm_sale` cerrada, sin escrituras). Cada fila se ensayó el 2026-12-07 sobre una restauración nueva del volcado real `original-20261207-1344.dump`, con instalación hasta ese punto, reversas y comparación de la evidencia v3 completa.

| Falla | Último confirmado | Reversas, en este orden | Ensayo |
|---|---|---|---|
| Paso 6 | — | Ninguna. Detener | — |
| Paso 7 | 6 | R3 | 0 diferencias |
| Verificación del paso 8 | 7 | R3 | 0 diferencias |
| 8b: Historial | 8b Caja | R0, R3 | 0 diferencias |
| 8b: Indicadores | 8b Historial | R0, R3 | 0 diferencias |
| 8b: Kardex–GTIN | 8b Indicadores | R0, R3 | 0 diferencias |
| Verificación del 8b, o paso 9 | 8b completo | RP, R0, R3 | 0 diferencias |
| Paso 10 | 9 | RP, R2, R0, R3 | 0 diferencias («R2, R3» deja diferencias) |
| 10b: VENT-19 | 10 | RP, R1, R2, R0, R3 | 0 diferencias |
| 10b: VENT-20 | 10b VENT-19 | RP, R1, R2, R0, R3 | 0 diferencias |
| 10b: contención de la edición (o no se autoriza) | 10b VENT-20 | RP, R1, R2, R0, R3 | 0 diferencias |
| 10b: SELECT del editor | 10b contención | RP, RE, R1, R2, R0, R3 | 0 diferencias |
| Verificación del 10b, o del paso 12 | 10b completo | RP, RE, R1, R2, R0, R3 | 0 diferencias |
| Paso 11 sin VENT-18, tras 8b o tras 9 | 11 | RA, RP, (R2 si el 9 se confirmó), R0, R3 | 0 diferencias en ambos casos |

| Otra situación | Acción |
|---|---|
| Solo hay que deshacer los permisos de Productos | RP y RE. Queda el estado tras el paso 10 sin Kardex–GTIN (ensayado: es la única diferencia). Inventario, Estado y Edición vuelven a fallar como hoy |
| Un consumidor legítimo falla antes de que `confirm_sale` escriba | RP, RE, R1, R2, R0 y R3, en ese orden |
| Solo hay que detener el borrado de productos | No revertir VENT-18. Retirar el EXECUTE de `authenticated` sobre `delete_product`, con autorización propia (medida de [plan-activacion.md](../hu-vent-18/plan-activacion.md)) |
| `confirm_sale` ya escribió (`sales_private.requests` o Kardex con `saleItemId`) o Caja abrió turnos | No revertir: R0 y R3 se niegan para no perder recibos. Corregir hacia delante con autorización separada |

Todos los pasos se ejecutan en el **Original**, en este orden, y cada uno es una única transacción:

- **RP** · [reversa-permisos-productos.sql](reversa-permisos-productos.sql). Retira el SELECT del editor y el EXECUTE de `canonical_gtin` a Inventario, Estado y Edición. Admite aplicación parcial y se niega si esas concesiones tienen otro otorgante.
- **RE** · [contencion-edicion-servicio-reversa.sql](contencion-edicion-servicio-reversa.sql). Devuelve a `service_role` el EXECUTE de `update_product` y `can_update_product`.
- **R1** · [proteccion-historial-reversa.sql](../hu-vent-18/proteccion-historial-reversa.sql). Devuelve la FK de Kardex a CASCADE, los grants del editor y el cuerpo y EXECUTE originales de `delete_product`, comprobados por huella. Se niega si las FK no están como las deja VENT-18.
- **R2** · [contencion-borrado-servicio-reversa.sql](contencion-borrado-servicio-reversa.sql).
- **R0** · [reversa-caja-historial.sql](reversa-caja-historial.sql). Retira Indicadores, Historial y Caja: roles, RPC, políticas, trigger e índices. Admite instalación parcial. Bloquea las tablas antes de comprobar que no hay turnos ni solicitudes de venta, y se niega si los hay. Solo retira `eagle_history_line_sale_idx` si lo creó Historial (mismo `xmin` en `pg_class` que los índices de Historial); si no, lo conserva con un WARNING.
- **R3** · reversa de Ventas generada en **Local** desde `evidencia-pre.json`, revisada y pegada completa en el **Original**:

```powershell
node docs/architecture/hu-vent-23/reversa-desde-evidencia.mjs --evidencia "$v\evidencia-pre.json" `
  --sha256 (Get-Content "$v\evidencia-pre.sha256") --salida "$v\reversa-ventas.sql"
```

Después de la reversa, ejecutar la evidencia en el **Original**, guardarla como `evidencia-reversa.json` y compararla en **Local**:

```powershell
$a = [IO.File]::ReadAllText("$v\evidencia-pre.json") | ConvertFrom-Json
$b = [IO.File]::ReadAllText("$v\evidencia-reversa.json") | ConvertFrom-Json
$a.meta.PSObject.Properties.Remove('fecha'); $b.meta.PSObject.Properties.Remove('fecha')
$a.PSObject.Properties.Name | Where-Object { ($a.$_ | ConvertTo-Json -Depth 30 -Compress) -ne ($b.$_ | ConvertTo-Json -Depth 30 -Compress) }
```

- **Esperado:** ninguna salida. En el ensayo, cada fila de la tabla anterior devolvió la restauración del volcado real a 0 diferencias.
- **Si hay salida:** las secciones listadas difieren. Detener y revisar.
- Si el retiro de `anon` estaba autorizado por separado y debe mantenerse, volver a aplicarlo al final.

---

## Plan de pruebas posterior sin dinero real

Se ejecuta en un **Temporal** restaurado desde `original-post.dump`, nunca en el original. Usa las variables `$bin`, `$v` y las funciones `Invoke-Local`, `Invoke-Api` y `$q` del paso 0 y del paso 5; en una sesión nueva, volver a definirlas. Tras la ventana, el original tiene Caja instalada con apertura y cierre cerrados a la API (sin `activar-escrituras-caja.sql`) y `confirm_sale` cerrada. Una venta real no podría borrarse, porque la reversa se niega en cuanto existen recibos. Los perfiles son los reales restaurados y los importes son ficticios en una base desechable. Flujo comprobado sobre la restauración del original con Caja y la apertura local de `confirm_sale`.

```powershell
node docs/architecture/hu-vent-23/restauracion-aislada.mjs --bin $bin `
  --dump "$v\original-post.dump" --sha256-dump (Get-Content "$v\original-post.dump.sha256") `
  --evidencia "$v\evidencia-final.json" --sha256 (Get-Content "$v\evidencia-final.sha256") `
  --trabajo $v --informe "$v\diferencias-post.txt" --conservar
$c = (Get-ChildItem "$v\restauracion-*" -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
& "$bin\pg_ctl.exe" -D "$c\datos" -l "$c\pruebas.log" -w -o "-h 127.0.0.1 -p 55499" start
Invoke-Local docs/architecture/hu-vent-05/activar-escrituras-caja.sql   # Caja ya viene instalada en el volcado posterior
# Solo en este clúster: apertura de confirm_sale a authenticated, igual que el arnés local.
"BEGIN; GRANT eagle_sale_writer TO CURRENT_USER WITH INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER; SET LOCAL ROLE eagle_sale_writer; GRANT EXECUTE ON FUNCTION public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint) TO authenticated; SET LOCAL ROLE NONE; REVOKE eagle_sale_writer FROM CURRENT_USER GRANTED BY CURRENT_USER; COMMIT;" |
  & "$bin\psql.exe" -X -q -h 127.0.0.1 -p 55499 -U postgres -d postgres -v ON_ERROR_STOP=1
$adm = & $q "select id from public.profiles where role='ADMIN' order by id limit 1"
$caj = & $q "select id from public.profiles where role='CAJERO' order by id limit 1"
$cli = & $q "select id from public.profiles where role='CLIENTE' order by id limit 1"
$p1, $p2 = & $q "select id from public.products order by id"
$precio = & $q "select (price*100)::bigint from public.products where id = '$p1'"
function Get-Venta([string]$Clave, [string]$Turno, [string]$Esperado, [string]$Pagado) {
  "SELECT public.confirm_sale('$Clave','[{""productId"":""$p1"",""quantity"":1,""expectedUnitPriceCents"":$Esperado}]'::jsonb,'$Turno',0,$Esperado,$Pagado)"
}
foreach ($u in @($caj, $adm)) {
  Invoke-Api $u "SELECT public.open_cash_shift(10000)" -Fin COMMIT                         # 1
  Invoke-Api $u "SELECT public.open_cash_shift(10000)" -Fin COMMIT                         # 1: CASH_ALREADY_OPEN
  $t = Invoke-Api $u "SELECT public.get_active_cash_shift()->>'id'" -Fin COMMIT
  $k = [guid]::NewGuid().ToString()
  Invoke-Api $u (Get-Venta $k $t $precio $precio) -Fin COMMIT                               # 2
  Invoke-Api $u (Get-Venta $k $t $precio $precio) -Fin COMMIT                               # 3: mismo recibo
  Invoke-Api $u (Get-Venta $k $t $precio ([long]$precio + 100)) -Fin COMMIT                 # 3: REQUEST_CONFLICT
  Invoke-Api $u (Get-Venta ([guid]::NewGuid()) $t 1 1) -Fin COMMIT                          # 4: PRICE_CHANGED
  Invoke-Api $u "SELECT public.close_cash_shift('$t', 10000 + $precio)" -Fin COMMIT        # 5
  Invoke-Api $u (Get-Venta ([guid]::NewGuid()) $t $precio $precio) -Fin COMMIT             # 6: SHIFT_NOT_OPEN
}
Invoke-Api $adm "SELECT public.delete_product('$p1')"                                       # 7
& $q "select count(*) from public.sales"                                                   # 2
$sc = & $q "select id from public.sales where \"cashierId\" = '$caj'"
$sa = & $q "select id from public.sales where \"cashierId\" = '$adm'"
$hoy = (Get-Date).ToString('yyyy-MM-dd'); $man = (Get-Date).AddDays(1).ToString('yyyy-MM-dd')
foreach ($u in @($adm, $caj)) {
  Invoke-Api $u "SELECT public.list_pos_sales(NULL,NULL,NULL,NULL,NULL,1,50)"               # 8
  Invoke-Api $u "SELECT public.get_pos_sale('$sc')"                                         # 9
  Invoke-Api $u "SELECT public.get_pos_sales_indicators('$hoy','$man','day')"               # 10
}
Invoke-Api $caj "SELECT public.list_pos_sales(NULL,NULL,NULL,'$adm',NULL,1,50)"             # 8: HISTORY_FORBIDDEN
Invoke-Api $caj "SELECT public.get_pos_sale('$sa')"                                         # 9: vacío
```

| # | Caso | Esperado |
|---|---|---|
| 1 | CAJERO y ADMIN abren un turno con S/ 100.00 | JSON con `"status": "ABIERTO"`; una segunda apertura devuelve `CASH_ALREADY_OPEN` |
| 2 | Venta de 1 unidad al precio vigente | Recibo con `folio`, `totalCents` e IGV incluido del 18 % |
| 3 | Reintento con la misma clave | El mismo recibo, sin venta nueva. Con otro pago: `REQUEST_CONFLICT` |
| 4 | Precio esperado alterado | `PRICE_CHANGED` |
| 5 | Cierre con contado = inicial + ventas | `"status": "CERRADO"` y `"differenceCents": 0` |
| 6 | Venta con el turno cerrado | `SHIFT_NOT_OPEN` |
| 7 | ADMIN borra un producto vendido | Error FK `23503` (en el ensayo, `sale_items_productId_fkey`; ambas FK están en RESTRICT) |
| 8 | Historial | ADMIN: 2 filas y `canFilterCashier: true`. CAJERO: 1 fila y `false`; filtrar por otro cajero da `HISTORY_FORBIDDEN` |
| 9 | Detalle | ADMIN y CAJERO ven la venta del CAJERO con `tax` (IGV 18 %); el CAJERO no ve la del ADMIN (resultado vacío) |
| 10 | Indicadores del día | ADMIN: `transactions` 2 y `units` 2. CAJERO: 1 y 1 |
| — | Total | 2 ventas: una por cuenta |

Prueba negativa con CLIENTE. Los registros nuevos reciben CLIENTE, y debe quedar sin acceso:

```powershell
Invoke-Api $cli "SELECT public.open_cash_shift(10000)"            # CASH_FORBIDDEN
Invoke-Api $cli "SELECT public.get_active_cash_shift()"           # CASH_FORBIDDEN
Invoke-Api $cli "SELECT public.confirm_sale(gen_random_uuid(),'[]'::jsonb,'x',0,0,0)"   # SALE_FORBIDDEN
Invoke-Api $cli "SELECT public.list_pos_sales(NULL,NULL,NULL,NULL,NULL,1,50)"  # HISTORY_FORBIDDEN
Invoke-Api $cli "SELECT public.get_pos_sale('$sc')"                           # HISTORY_FORBIDDEN
Invoke-Api $cli "SELECT public.get_pos_sales_indicators('$hoy','$man','day')" # INDICATORS_FORBIDDEN
Invoke-Api $cli "SELECT count(*) FROM public.sales"               # permission denied for table sales
Invoke-Api $cli "SELECT count(*) FROM public.products"            # 0 (RLS)
Invoke-Api $cli "UPDATE public.products SET stock = 0"            # permission denied for table products
Invoke-Api $cli "SELECT public.delete_product('$p2')"             # Eliminación no autorizada
Invoke-Api '' "SELECT public.open_cash_shift(10000)" anon         # permission denied for function open_cash_shift
foreach ($f in "get_active_cash_shift()", "list_pos_sales(NULL,NULL,NULL,NULL,NULL,1,50)", "get_pos_sale('x')", "get_pos_sales_indicators('$hoy','$man','day')") {
  Invoke-Api '' "SELECT public.$f" anon                           # permission denied for function …
}
& "$bin\pg_ctl.exe" -D "$c\datos" -m fast -w stop
Remove-Item -Recurse -Force $c
```

Las pruebas con cuentas reales en el original, desde la aplicación, requieren autorizaciones posteriores e independientes: activar Caja, abrir `confirm_sale` y cambiar las banderas del frontend. Esas operaciones dejan recibos irreversibles. No forman parte de esta ventana.
