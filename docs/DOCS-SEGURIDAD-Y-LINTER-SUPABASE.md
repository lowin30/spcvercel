# protocolo de seguridad y resolucion del linter de supabase (spc)

fecha de aprobacion inicial: 2026-11-09  
ultima actualizacion y blindaje: 2026-11-30  
estado: activo / obligatorio  

---

## 1. resumen ejecutivo del blindaje inicial (2026-11-09)

se ejecutaron 4 etapas quirurgicas en postgresql para resolver advertencias del linter oficial de supabase sin quebrar ninguna funcionalidad operativa ni comercial:

1. **eliminacion de objetos deprecados y cron zombie**:
   - eliminadas definitivamente de postgres las 3 vistas en desuso: `mv_finanzas_supervisor_deprecated`, `vista_asignaciones_tareas_supervisores_deprecated` y `vista_liquidaciones_items_deprecated`.
   - desprogramado el cron job 1 que ejecutaba cada 5 minutos un comando huerfano en bucle.
2. **blindaje de funciones y endpoints rpc (60+ warnings resueltos)**:
   - 88 funciones blindadas fijando `search_path = public, extensions` para neutralizar riesgos de secuestro de esquemas.
   - revocado el permiso `EXECUTE` a `anon` y `public` en todo el esquema public. ninguna funcion interna ni disparador puede invocarse desde la api externa sin inicio de sesion valido.
   - permisos otorgados exclusivamente a `authenticated` y `service_role`.
3. **correccion rls en microtareas**:
   - reemplazada la regla abierta `Microtareas: Acceso total` por `Microtareas: Acceso autenticados` exigiendo `auth.uid() IS NOT NULL`.
4. **correccion de vistas en el linter (20 vistas actualizadas con `security_invoker = true`)**:
   - 13 vistas de administracion: `vista_pb_admin`, `vista_comprobantes_admin_v4`, `vista_auditoria_admin_balances`, `vista_finanzas_admin`, `vista_tareas_admin`, `vista_admin_liquidaciones_sin_pf`, `vista_admin_pb_sin_aprobar`, `vista_admin_pf_aprobado_sin_factura`, `vista_admin_pb_finalizada_sin_pf`, `vista_admin_pf_enviado_sin_actividad`, `vista_admin_pf_enviado_sin_aprobar`, `vista_administradores`, `vista_actividad_maestra_god_mode`.
   - 7 vistas operativas compartidas: `vista_presupuestos_finales_completa`, `vista_facturas_completa`, `vista_edificios_completa`, `vista_agenda_operativa_unificada`, `vista_tareas_completa`, `vista_tareas_supervisor`, `vista_presupuestos_base_completa`.
5. **resguardo estricto de las 4 vistas confidenciales (`SECURITY DEFINER` intencional)**:
   - se conservan como `SECURITY DEFINER`: `vista_pb_supervisor`, `vista_liquidaciones_completa`, `vista_liquidaciones_supervisores_listado`, `vista_cuenta_corriente_supervisores`.

---

## 2. saneamiento forense y blindaje definitivo (2026-11-30)

en la auditoria del 2026-11-30 en el proyecto `fodyzgjwoccpsjmfinvm` (`spc02`), se aplico un saneamiento quirurgico adicional:

### 2.1 resolucion de `captacion_vista_completa`
- **accion:** se configuro con `ALTER VIEW public.captacion_vista_completa SET (security_invoker = true);`.
- **motivo:** esta vista solo lee las tablas de captacion (`captacion_contactos` y `captacion_interacciones`). no accede a datos financieros de supervisores ni facturacion, por lo que cumple con el linter sin riesgos.

### 2.2 cierre de brecha critica de rol (`upsert_usuario_rol`)
- **accion:** se revoco el permiso `EXECUTE` a `authenticated` y `public` de `public.upsert_usuario_rol(uuid, text, text)`. solo `service_role` y `postgres` tienen permiso.
- **motivo:** esta funcion de migracion previa permitia actualizar directamente la columna `rol` en `usuarios`. su revocacion asegura que ningun usuario logueado pueda auto-promoverse a rol `admin`.

### 2.3 resolucion total de warnings rls always true (tablas de captacion)
- **accion:** se eliminaron las politicas permisivas `USING (true)` y `WITH CHECK (true)` en `captacion_contactos` y `captacion_interacciones`.
- **nuevas politicas:** exigen `(auth.uid() IS NOT NULL)` para `INSERT`, `UPDATE` y `DELETE`.
- **resultado:** 0 warnings de `rls_policy_always_true` en el linter. la herramienta de prospeccion que el usuario opera con claude/gemini sigue funcionando de forma segura para usuarios autenticados.

### 2.4 despublicacion de 24 funciones de triggers y seguridad interna
- **accion:** se revoco `EXECUTE` a `authenticated` y `public` en:
  `auto_finalizar_tareas_por_pf_enviado_sin_actividad`, `auto_rechazar_pf_al_finalizar_tarea`, `calcular_ajustes_factura`, `check_state_update_role`, `create_default_preferencias`, `custom_access_token_hook`, `fn_auditoria_forense_captura`, `fn_facturas_sincronizar_pagada`, `fn_liquidacion_pagada_actualiza_pb_y_tarea`, `fn_marcar_tarea_liquidada`, `fn_sincronizar_factura_a_presupuesto_final`, `fn_sync_nombre_factura_a_tarea_y_facturas`, `fn_sync_pago_a_factura`, `fn_sync_titulo_tarea_a_facturas`, `fn_tareas_sincronizar_finalizada`, `force_jwt_refresh`, `handle_new_user`, `pb_creado_actualizar_estado_tarea`, `sync_factura_pagada`, `sync_liquidacion_creada`, `sync_rol_to_auth`, `sync_ultimo_acceso`, `sync_user_email`, `update_preferencias_updated_at`.
- **resultado:** los disparadores internos corren en postgres automaticamente pero ya no estan expuestos como rpcs publicas en postgrest.

---

## 3. mapa de advertencias permanentes y justificacion tecnica

las advertencias que permanecen en el security advisor de supabase son **comportamientos intencionales requeridos por la aplicacion**:

### 3.1 los 4 errores de vistas (linter 0010: `security_definer_view`)
- `vista_pb_supervisor`
- `vista_cuenta_corriente_supervisores`
- `vista_liquidaciones_completa`
- `vista_liquidaciones_supervisores_listado`

**prohibido activar `security_invoker = true` en estas 4 vistas.**
- **razon:** las tablas `presupuestos_finales` y `adelantos` tienen politicas rls de acceso exclusivo para rol `admin`. si estas 4 vistas tuvieran `security_invoker = true`, cuando un usuario con rol `supervisor` consulte sus presupuestos base o liquidaciones, postgres le bloqueara las filas por rls, rompiendo la pantalla del supervisor.
- estas vistas actuan como cajas negras que respetan la **ceguera del supervisor**.

### 3.2 warning de bucket `comprobantes` (linter 0025: `public_bucket_allows_listing`)
- el bucket `comprobantes` tiene una politica `SELECT` que permite listar archivos.
- **prohibido eliminar esta politica:** el generador de reportes en `lib/pdf-utils.ts` ejecuta `supabase.storage.from('comprobantes').list(...)` para recopilar las imagenes y armar el pdf de comprobantes de cada tarea. si se elimina la politica, fallara la generacion del pdf.

### 3.3 las 38 rpcs operativas (linter 0029: `authenticated_security_definer_function_executable`)
- funciones como `crear_tarea_con_asignaciones`, `buscar_edificios_super_inteligente`, `calcular_gastos_reales_de_tarea`, `pagar_liquidaciones_supervisores`, etc.
- **prohibido revocar `EXECUTE` a `authenticated`:** estas funciones son los endpoints que consumen directamente los formularios, modales y botones de la aplicacion web next.js. el aviso de supabase es meramente informativo.

### 3.4 advertencia `auth_leaked_password_protection`
- es una configuracion de interfaz en supabase (`Authentication -> Security -> Leaked Password Protection`).
- se activa voluntariamente desde el panel web de supabase sin afectar codigo.

---

## 4. las 6 leyes inmutables de seguridad para cualquier auditoria futura

1. **prohibido activar `security_invoker = true` en las 4 vistas financieras de supervisores.**
2. **prohibido revocar permisos `EXECUTE` a las 38 rpcs operativas de la aplicacion.**
3. **prohibido eliminar o renombrar las tablas de captacion (`captacion_contactos`, `captacion_interacciones`, `captacion_vista_completa`), ya que son operadas por el usuario via claude/gemini.**
4. **prohibido eliminar la politica SELECT del bucket `comprobantes` para no romper la generacion de pdfs.**
5. **prohibido crear politicas de escritura con `USING (true)` o `WITH CHECK (true)`. exigir siempre `(auth.uid() IS NOT NULL)`.**
6. **toda funcion nueva debe definir `SET search_path = public, extensions` y limitar `EXECUTE` unicamente a `authenticated` o `service_role`.**
