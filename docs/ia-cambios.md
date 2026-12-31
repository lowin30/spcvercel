# registro de cambios ia (spc)

documento maestro de seguimiento de la arquitectura de agentes ia en `spc`.
**estado actual: unido a `main` por indicacion del usuario (commit de cierre tras `feat/ia-etapas-a-b`).**

---

## 1. migraciones sql en orden (supabase `fodyzgjwoccpsjmfinvm`)

| orden | version | nombre | resumen |
|---|---|---|---|
| 0 | `20261227041223` | `productos_origen_historial_palabras_clave` | agrega `origen_precio` (`ventas`/`inflacion`/`manual`), `historial_precios` (`jsonb`) y `palabras_clave` en `public.productos`, trigger automatico de historial y actualizacion de `buscar_productos_super_inteligente`. |
| 1 | `20261230093756` | `seguridad_revocar_anon_contactos_edificios_vistas` | revoca permisos a `anon` y `public` y otorga `SELECT` a `authenticated` en `contactos`, `edificios`, `vista_cuenta_corriente_supervisores`, `vista_liquidaciones_completa`, `vista_liquidaciones_supervisores_listado` y `vista_pb_supervisor`. politicas `to authenticated` usando `coalesce(jwt_rol(), '') in ('admin','supervisor','trabajador')`. |
| 2 | `20261230094423` | `ia_agentes_base_y_edificios_palabras_clave` | agrega `public.edificios.palabras_clave` y actualiza `buscar_edificios_super_inteligente`. crea `public.ia_agentes` (con trigger `trg_ia_agentes_historial` append-only y 6 filas: `jefe`, `tareas`, `edificios`, `contactos`, `presupuestos` [`activo=false`], `gastos` [`activo=false`]), `public.ia_ejecuciones` y `public.v_ia_aprendizaje` (`security_invoker = true`). rls solo admin. |
| 3 | `20261230094551` | `rpc_crear_tarea_desde_borrador_ia` | funcion atomica todo-o-nada con `auth.uid()`, `coalesce(jwt_rol(), '')`, `pg_advisory_xact_lock`, validacion de edificio/depto/contactos/telefono/prioridad, creacion atomica y actualizacion de `ia_ejecuciones`. |
| 4 | `20261230101655` | `rpc_crear_tarea_desde_borrador_ia_estados_7_9_11` | ajusta ambos chequeos de tarea abierta (con y sin departamento) para excluir solo estados `7, 9, 11` (incluye estado `4` enviado). |

*(nota: no se aplico SQL nuevo en el cierre de etapas C y D.)*

---

## 2. variables de entorno requeridas

- `GROQ_API_KEY` (servidor, nunca expuesta al cliente)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (solo en server actions / route handlers)
- `NEXT_PUBLIC_DESCOPE_PROJECT_ID`

---

## 3. archivos creados / modificados por etapa

### productos y presupuestos (commits previos en `main`: `4cb5142`, `02bddc4`, `acc431f`, y fix TPM en `main`)
- `app/api/presupuestos/borrador-ia/route.ts`: preselecciona ~15 productos candidatos por `nombre`, `descripcion`, `palabras_clave` (siempre incluyendo `Materiales`), mide tokens antes de enviar y recorta candidatos para quedar holgado bajo `8000 TPM`, manda descripcion completa en **una** llamada para completar `{variables}`, devuelve `variables_pendientes`, el precio sale siempre de `public.productos`, y ante Groq `413`/`429` responde `fallbackManual: true` con aviso claro (sin `500`).
- `components/platinum/tools/pf/PFCreatePlatinumForm.tsx`: muestra aviso `fallbackManual` / limite temporal y **bloquea guardar** si algun item contiene una `{variable}` sin completar.
- `PFCreatePlatinumForm.tsx` / `actions-productos.ts` / `loader-unified.ts` / `item-presupuesto-modal.tsx`: boton `guardar como producto`, `usar desc. catálogo`, chips `#code · origen_precio` y comparativa en vivo contra `PB`.

### base "mensaje -> tarea"
- `lib/ai/tareas-parser.ts`: normalizacion de telefonos, ocultamiento `[TEL_n]` antes de enviar a groq, restauracion y extraccion de fechas relativas en hora argentina.
- `app/api/tareas/borrador-ia/route.ts`: endpoint `POST /api/tareas/borrador-ia` con lectura de `ia_agentes`, redaccion de telefonos, esquema json estricto + fallback + zod, filtro de areas comunes, filtro de contactos genericos/remitente, filtro de frases de contexto (`debe estar trabajando en...`), deteccion deterministica de `reclamo`, antecedentes completos del edificio/depto, inyeccion de ejemplos desde `v_ia_aprendizaje` y guardado de 1 fila en `ia_ejecuciones` por pedido.
- `app/dashboard/tareas/ia-actions.ts`: `confirmarBorradorTareaIAAction`, `agregarComentarioDesdeIAAction`, `descartarBorradorIAAction`, `buscarEdificiosIAAction` y `listarAdministradoresParaIAAction`.
- `components/tasks/task-ai-intake.tsx`, `components/tasks/nueva-tarea-client.tsx` y `app/dashboard/tareas/nueva/page.tsx`: interfaz editable por pedido con resolucion de conflictos, antecedentes, `EdificioFormCard`, `ContactoFormCard`, `guardar como apodo` (solo admin) y checkbox `usar como ejemplo`.

### etapa a — componentes compartidos (pulida)
- `components/buildings/building-wizard.tsx`, `app/dashboard/edificios/nuevo/nuevo-edificio-client.tsx`: un solo formulario por pantalla.
- `app/dashboard/contactos/nuevo/page.tsx`: un solo flujo con `ContactoFormCard`.
- `app/dashboard/contactos/actions.ts` y `app/dashboard/contactos/page.tsx`: formato con espacios (`edificio depto nombreReal relacion`) sin guiones ni timestamp; crear contactos habilitado para `admin` y `supervisor`.
- `app/dashboard/ia-entidades-actions.ts`, `components/ia/edificio-form-card.tsx`, `components/ia/contacto-form-card.tsx`: control de duplicados y confirmacion obligatoria.

### `edificios/nuevo` inteligente + fix `!3d/!4d` en google maps
- `lib/services/geocoding-ar.ts`: **Georef AR** (CABA y GBA) + respaldo **Nominatim** (max 1 req/seg, `User-Agent` propio, cache 6h, atribucion OSM), `haversineMeters` (`<= 40 m`).
- `lib/map-utils.ts`: `extractCoordinatesFromUrl` prioriza `!3d/!4d` y `!2d/!3d` antes de `@`.
- `app/api/edificios/borrador-ia/route.ts` y `components/buildings/building-smart-create.tsx`: una sola caja (direccion, mensaje o link de Google priorizado), groq solo para mensajes, aviso `"ubicación estimada, abrí el mapa"` en georef, boton `abrir mapa`, pedido de altura si falta y carga manual si falla.

### etapa b — aprendizaje y panel "agentes ia" (solo admin)
- `app/dashboard/configuracion/ia-agentes-actions.ts`: editar instrucciones/modelo/activo, rollback (creando version nueva; `tareas` quedo en `version = 4`), `toggleUsarComoEjemploAction`, `guardarApodoEdificioAction` (bloquea colisiones).
- `components/admin/agentes-ia-manager.tsx` y `components/configuracion-tabs.tsx`: pestaña `agentes ia` en `/dashboard/configuracion` (`agentes e historial`, `aprendizaje y ejemplos`, `examen real` con confirmacion previa de esperados).

### etapa c — boton global "pegar mensaje"
- `components/ia/pegar-mensaje-fab.tsx`: boton flotante `pegar mensaje` encima de `MicroTareaFAB`, visible **solo para `admin` y `supervisor`**, abre un modal que reutiliza `TaskAIIntake` sin guardar nada sin confirmar.
- `app/dashboard/layout.tsx`: monta `PegarMensajeFAB` junto a `MicroTareaFAB`.

### etapa d — presupuestos y gastos conectados al motor `ia_agentes` (apagados)
- `app/api/presupuestos/borrador-ia/route.ts`: lee `ia_agentes` (`slug='presupuestos'`). como `activo=false`, **sigue corriendo el flujo actual de respaldo**. cuando se active tras examen, limpia cualquier `{variable}` o nota interna (`BORRADOR (...)`) y mantiene el precio siempre desde `public.productos`.
- `app/api/analizar-gasto/route.ts`: lee `ia_agentes` (`slug='gastos'`). como `activo=false`, **sigue corriendo el flujo actual (`VISION_MODEL`/`VISION_PROMPT`) de respaldo**. cuando se active tras examen, limpia `{variables}` y notas internas.

### login
- `app/auth/callback/route.ts` y `middleware.ts`: ajuste de `host` / `secure: false` **solo en desarrollo** (`NODE_ENV === 'development'`). en produccion identico a antes.
- `app/login/page.tsx`: `handleGoogleLogin` usa `${window.location.origin}/auth/callback` (en produccion `https://spcvercel.vercel.app/auth/callback`).

---

## 4. pruebas realizadas

- **seguridad `anon`**: 6/6 tablas/vistas bloqueadas para `anon`; `admin`, `supervisor` y `trabajador` intactos.
- **rpc `crear_tarea_desde_borrador_ia`**: 11 pruebas con `ROLLBACK` aprobadas.
- **examen de mensajes reales (`M1, M3, M4, M5, M8, M11, M12`)**: aprobados sin crear tareas reales.
- **10 edificios reales (georef/nominatim) + `!3d/!4d` vs `@`**: `118 AV DE MAYO 1375` (`17 m` vs georef) y `125 CENTENARIO 2250` (`21 m` vs nominatim) corregidos al priorizar `!3d/!4d`.
- **aprendizaje real**: sin ejemplo (`"Reparación terraza"`, `media`) -> con ejemplo (`"[IMPERMEABILIZACION] Vidt 2047 - terraza comun"`, `alta`) -> ejemplo `02d67377-8cfa-44a9-a20d-e045cede5b7c` marcado `descartado` (`ejemplos_activos = 0`).
- **rollback y apodo**: rollback verificado (`tareas` quedo en `version = 4`, `historial` append-only); apodo con colision (`billinghurst` en `#13`) bloqueado y valido (`#120`) guardado y revertido.
- **eslint y tsc**: `0` errores en todos los archivos nuevos y modificados de etapas A, B, C y D.

### que NO se probo todavia
- prueba visual completa en celular en produccion de `pegar mensaje` (etapa C), `agentes ia` (etapa B) y `edificios/nuevo`.
- examen formal de `presupuestos` y `gastos` para decidir si se activan (`activo = true`) en `ia_agentes`.
- **68 pines pendientes**: auditoria/correccion aparte de los edificios existentes cuyas coordenadas `latitud`/`longitud` guardadas provienen de `@` en lugar de `!3d/!4d` (no se modificaron datos existentes).

---

## 5. pendientes futuros anotados (sin hacer)
- [ ] corregir los **68 pines pendientes** de `public.edificios` (vista previa y respaldo antes de actualizar `latitud`/`longitud` desde `!3d/!4d`).
- [ ] renombrar los 221 contactos viejos al formato con espacios (con vista previa y respaldo previo).
- [ ] tarjeta de reclamo con trabajo anterior (cobros visibles solo para `admin`).
- [ ] compartir desde WhatsApp, por `POST`.
- [ ] `"pegar y autocompletar"` con IA en formularios de edificio y contacto.
- [ ] activar `presupuestos` y `gastos` en `ia_agentes` solo cuando apruebes sus examenes con casos reales.
