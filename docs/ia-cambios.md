# registro de cambios ia (spc)

documento maestro de seguimiento de la arquitectura de agentes ia en `spc`.
se actualiza al cerrar cada etapa. **nada se sube a `main` hasta la aprobacion final.**

---

## 1. migraciones sql en orden (supabase `fodyzgjwoccpsjmfinvm`)

| orden | version | nombre | resumen |
|---|---|---|---|
| 1 | `20261230093756` | `seguridad_revocar_anon_contactos_edificios_vistas` | revoca permisos a `anon` y `public` y otorga `SELECT` a `authenticated` en `contactos`, `edificios`, `vista_cuenta_corriente_supervisores`, `vista_liquidaciones_completa`, `vista_liquidaciones_supervisores_listado` y `vista_pb_supervisor`. politicas `to authenticated` usando `coalesce(jwt_rol(), '') in ('admin','supervisor','trabajador')`. |
| 2 | `20261230094423` | `ia_agentes_base_y_edificios_palabras_clave` | agrega `public.edificios.palabras_clave` y actualiza `buscar_edificios_super_inteligente`. crea `public.ia_agentes` (con trigger `trg_ia_agentes_historial` y 6 filas: `jefe`, `tareas`, `edificios`, `contactos`, `presupuestos` [inactivo], `gastos` [inactivo]), `public.ia_ejecuciones` y `public.v_ia_aprendizaje` (`security_invoker = true`). rls solo admin. |
| 3 | `20261230094551` | `rpc_crear_tarea_desde_borrador_ia` | funcion atomica todo-o-nada con `auth.uid()`, `coalesce(jwt_rol(), '')`, `pg_advisory_xact_lock`, validacion de edificio/depto/contactos/telefono/prioridad, creacion atomica y actualizacion de `ia_ejecuciones`. |
| 4 | `20261230101655` | `rpc_crear_tarea_desde_borrador_ia_estados_7_9_11` | ajusta ambos chequeos de tarea abierta (con y sin departamento) para excluir solo estados `7, 9, 11` (incluye estado `4` enviado). |

*(referencia previa relacionada: `20261227041223` `productos_origen_historial_palabras_clave`)*

---

## 2. variables de entorno requeridas

- `GROQ_API_KEY` (servidor, nunca expuesta al cliente)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (solo en server actions / route handlers)

---

## 3. archivos creados / modificados

### base "mensaje -> tarea" (sin push a `main`)
- `lib/ai/tareas-parser.ts`: normalizacion de telefonos, ocultamiento `[TEL_n]` antes de enviar a groq, restauracion y extraccion de fechas relativas en hora argentina.
- `app/api/tareas/borrador-ia/route.ts`: endpoint `POST /api/tareas/borrador-ia` con lectura de `ia_agentes`, redaccion de telefonos, esquema json estricto + fallback + zod, filtro de areas comunes, filtro de contactos genericos/remitente, filtro de frases de contexto (`debe estar trabajando en...`), deteccion deterministica de `reclamo`, antecedentes completos del edificio/depto, inyeccion de ejemplos desde `v_ia_aprendizaje` y guardado de 1 fila en `ia_ejecuciones` por pedido.
- `app/dashboard/tareas/ia-actions.ts`: `confirmarBorradorTareaIAAction` (sesion del usuario -> rpc), `agregarComentarioDesdeIAAction`, `descartarBorradorIAAction`, `buscarEdificiosIAAction`.
- `components/tasks/task-ai-intake.tsx`: interfaz editable por pedido con resolucion de conflictos, antecedentes, `EdificioFormCard`, `ContactoFormCard`, `guardar como apodo` (solo admin) y checkbox `usar como ejemplo`.
- `components/tasks/nueva-tarea-client.tsx` y `app/dashboard/tareas/nueva/page.tsx`: integra `TaskAIIntake` arriba del formulario manual `TaskWizard` (fallback).

### etapa a — pulida (un solo formulario por pantalla + permisos + espacios)
- `components/buildings/building-wizard.tsx`: integra revision de duplicados (`revisarDuplicadosEdificioAction`) dentro del paso 2 y antes del submit en paso 3, manteniendo Google Maps intacto.
- `app/dashboard/edificios/nuevo/nuevo-edificio-client.tsx`: deja un solo formulario (`BuildingWizard`).
- `app/dashboard/contactos/nuevo/page.tsx`: un solo flujo limpio usando `ContactoFormCard`.
- `app/dashboard/contactos/actions.ts`: formato con espacios (`edificio depto nombreReal relacion`) sin guiones ni timestamp; validacion `admin` / `supervisor`.
- `app/dashboard/contactos/page.tsx`: `canCreateContact` habilitado para `admin` y `supervisor` (segun definicion del usuario).
- `app/dashboard/ia-entidades-actions.ts`: server actions `revisarDuplicadosEdificioAction`, `crearEdificioConfirmadoAction` (solo admin), `revisarDuplicadosContactoAction` y `crearContactoConfirmadoAction` (`admin` y `supervisor`).
- `components/ia/edificio-form-card.tsx` y `components/ia/contacto-form-card.tsx`: componentes compartidos con control de duplicados y confirmacion obligatoria.

### edificios/nuevo inteligente (1 sola caja + 1 sola pantalla)
- `lib/services/geocoding-ar.ts`: geocodificador en servidor con **Georef AR** (CABA y GBA, atribucion `Georef — Datos Argentina`), respaldo **Nominatim** (max 1 req/seg, `User-Agent: SPC-GestionObras/1.0`, cache en memoria 6h, atribucion `© OpenStreetMap contributors`), `hasStreetNumber`, `haversineMeters` y link `google.com/maps/search/?api=1&query=lat,lon`.
- `app/api/edificios/borrador-ia/route.ts`: usa Groq **solo** cuando el texto es un mensaje (para extraer `direccion`, `nombre`, `palabras_clave`, `administrador_nombre`, `notas` usando `ia_agentes` slug `edificios`).
- `app/dashboard/ia-entidades-actions.ts`: `geocodificarDireccionAction` y chequeo de duplicados ampliado por cercania (`<= 40 m` con Haversine), nombre, direccion y `palabras_clave`.
- `lib/map-utils.ts`: `extractCoordinatesFromUrl` ahora prioriza `!3d/!4d` (pin real) y `!2d/!3d` antes de `@` (centro de vista), corrigiendo `resolveMapUrlAction`, `GoogleMasterService` y `/api/resolve-map-url`.
- `components/buildings/building-smart-create.tsx` y `app/dashboard/edificios/nuevo/nuevo-edificio-client.tsx`: una sola caja (direccion, mensaje o link de Google Maps priorizado con `resolveMapUrlAction`), seleccion manual si hay varias coincidencias, pedido de altura si falta, aviso `"ubicación estimada, abrí el mapa"` en resultados de Georef, boton `abrir mapa`, confirmacion obligatoria y fallback manual.

### login solo en desarrollo y redirect dinamico al mismo dominio
- `app/auth/callback/route.ts` y `middleware.ts`: los redirects con `x-forwarded-host` / `host` y `secure: false` en red local actuan **solo** cuando `process.env.NODE_ENV === 'development'`. en produccion queda identico a antes.
- `app/login/page.tsx`: `handleGoogleLogin` ahora usa `${window.location.origin}/auth/callback` (mismo dominio: en produccion sigue siendo `https://spcvercel.vercel.app/auth/callback`, en preview vuelve al dominio preview).

### etapa b — aprendizaje y panel "agentes ia" (solo admin)
- `app/dashboard/configuracion/ia-agentes-actions.ts`: `listarAgentesYEjecucionesAction`, `actualizarAgenteIAAction` (auto-versiona via trigger), `restaurarVersionAgenteAction` (rollback), `toggleUsarComoEjemploAction`, `guardarApodoEdificioAction` (bloquea apodos que coincidan con otro edificio).
- `components/admin/agentes-ia-manager.tsx`: 3 sub-vistas (`agentes e historial`, `aprendizaje y ejemplos`, `examen real` con confirmacion previa de respuestas esperadas antes de puntuar, 1 caso cada 15s, `es_examen=true`).
- `components/configuracion-tabs.tsx`: agrega pestaña `agentes ia` (movil y pc) dentro de `/dashboard/configuracion` (gatekeeper `admin`).

---

## 4. pruebas realizadas

- **seguridad `anon`**: 6/6 tablas/vistas bloqueadas para `anon` (`insufficient_privilege`); `admin`, `supervisor` y `trabajador` conservan las mismas filas (`contactos: 221`, `edificios: 105`, `vcc: 8`, `vlc: 280`, `vlsl: 280`, `vpb: 381`).
- **rpc `crear_tarea_desde_borrador_ia`**: 11 pruebas con `ROLLBACK` aprobadas (`trabajador` denegado, `supervisor` creando edificio denegado, prioridad invalida, `conflicto_edificio`, `tarea_existente` con/sin depto, `conflicto_contacto`, edificio nuevo + telefono, idempotencia `ya_creada`, `8A` + encargado en `ENC`, 2 contactos en `10A` y `10B`).
- **examen de mensajes reales (`M1, M3, M4, M5, M8, M11, M12`)**: todos aprobados sin crear tareas reales (`M1`: `[527, 516]`, `M3`: solo Mitre `3D` `#521`, `M4`: `#522`, `M5`: `#520`, `M8`: `#515`, `M11`: `#502`, `M12a`: pichincha sin depto Hector encargado, `M12b`: Bulnes 609 `4B` Liliana `reclamo` `#458`).
- **auditoria de guiones en `contactos.nombre`**: ninguna pantalla depende del formato con guiones (`batch-google-sync.tsx:81` prioriza `nombreReal` y hace fallback seguro).
- **prueba de 10 edificios reales (georef + respaldo nominatim + cercania 40 m)**:
  - `126 Nazca 4623`: `georef`, `1193 m` (`dup_40m: false`, igual detectable por nombre/direccion).
  - `125 CENTENARIO 2250`: `nominatim`, `252 m` (`dup_40m: false`, igual detectable por nombre/direccion).
  - `124 ROSETI 1602`: `georef`, `29 m` (`dup_40m: true`).
  - `123 ORO 2310`: `georef`, `18 m` (`dup_40m: true`).
  - `122 NUÑEZ 2602`: `georef`, `15 m` (`dup_40m: true`).
  - `121 VIEL 823`: `georef`, `21 m` (`dup_40m: true`).
  - `120 VIDT 2047`: `georef`, `26 m` (`dup_40m: true`).
  - `119 HUIDOBRO 3405`: `georef`, `13 m` (`dup_40m: true`).
  - `118 AV DE MAYO 1375`: `georef`, `237 m` (`dup_40m: false`, igual detectable por nombre/direccion).
  - `117 BEIRO 4275`: `georef`, `29 m` (`dup_40m: true`).
- **prueba de `!3d/!4d` vs `@` (sin modificar datos existentes)**:
  - `118 AV DE MAYO 1375`: pin real `!3d/!4d` (`-34.6092102, -58.3859206`) esta a `236 m` del `@` guardado y a **`17 m`** de Georef (`<= 40 m`).
  - `125 CENTENARIO 2250`: pin real `!3d/!4d` (`-34.4588376, -58.5310777`) esta a `236 m` del `@` guardado y a **`21 m`** de Nominatim (`<= 40 m`).
- **prueba de aprendizaje real (sin ejemplo -> con ejemplo -> desmarcado)**:
  - sin ejemplo (`ejemplosUsados: 0`): `"Reparación terraza"`, prioridad `"media"`.
  - con ejemplo (`ejemplosUsados: 1`, `es_examen=true`): `"[IMPERMEABILIZACION] Vidt 2047 - terraza comun"`, prioridad `"alta"`.
  - ejemplo desmarcado (`ejemplos_activos = 0`).
- **prueba de rollback y apodo**:
  - rollback: editar `tareas` subio a `v3` (`histLen: 2`), restaurar `v2` genero `v4` identica al original. luego se dejo en `version = 4` (sin repetir numeros, sin cambiar instrucciones; `historial` append-only con `3` entradas).
  - ejemplo de prueba `02d67377-8cfa-44a9-a20d-e045cede5b7c`: marcado `estado = 'descartado'`, `usar_como_ejemplo = false`.
  - apodo: `'billinghurst'` en `#13 Bulnes 747` rechazado por colision (`#32 Billinghurst 2465`, `#90 Billinghurst 415`); `'esquina vidt prueba'` en `#120 VIDT 2047` guardado y revertido a `null`.
- **build local (`pnpm build`)**: `Compiled successfully in 52s` y `Generating static pages (56/56)`. unico fallo final en Windows por `EPERM: symlink` de `output: 'standalone'`.
- **bloqueos detectados antes de subir rama Preview (no se subio rama rota)**:
  - en Vercel (`spcvercel` / `prj_kZNbkjZJu4S2YBjlMyMQ8rFurgs7`), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` estan **solo en `production`** (faltan en `preview`). `GROQ_API_KEY` y `NEXT_PUBLIC_DESCOPE_PROJECT_ID` si estan en `preview`.
  - en `app/login/page.tsx`, Google OAuth redirige fijo a `https://spcvercel.vercel.app/auth/callback` cuando no es `localhost`/`127.0.0.1` (no vuelve al dominio Preview).
  - **base real**: no existen ramas de Supabase (`list_branches = []`); toda prueba usa la base real `fodyzgjwoccpsjmfinvm`.
- **eslint (`lib/map-utils.ts` + `building-smart-create.tsx`)**: `0` errores.
- **supabase (conteos)**: `ia_agentes = 6`, `ia_ejecuciones = 28`, `v_ia_aprendizaje` operativa (`ejemplos_activos = 0` actualmente).

### que NO se probo todavia (requiere prueba manual / en vivo)
- flujo visual completo en navegador/celular de `agentes ia` (edicion, rollback y ejecucion del examen 1 a 1).
- comprobacion end-to-end marcando un ejemplo real como `usar como ejemplo` y enviando un siguiente mensaje que lo reutilice.
- prueba en vivo de `guardar como apodo` contra una colision real de otro edificio.
- prueba visual en navegador de `BuildingWizard` creando un edificio con Google Maps + control de duplicados.

---

## 5. estado por etapa

- [x] **etapa a (pulida)**: un solo formulario en `edificios/nuevo` (duplicados dentro de `BuildingWizard` sin perder Google Maps) y un solo flujo en `contactos/nuevo`, formato con espacios en `contactos/actions.ts`, crear contactos habilitado para `admin` y `supervisor`.
- [x] **etapa b**: pestaña `agentes ia` en configuracion (solo admin), historial, rollback, ejemplos (`usar_como_ejemplo`), examen con confirmacion previa de esperados y `guardar como apodo` (solo si no coincide con otro edificio).
- [ ] **etapa c**: jefe global, boton "pegar mensaje" junto al boton flotante.
- [ ] **etapa d**: presupuestos y gastos al motor (`ia_agentes`), manteniendo el codigo actual como respaldo hasta igualar o superar en examen con casos reales.
- [ ] **cierre**: `pnpm build` completo y rama de prueba en vercel (sin merge a `main` hasta aprobacion).

### pendientes futuros anotados (sin hacer)
- [ ] renombrar los 221 contactos al formato con espacios (con vista previa y respaldo previo).
- [ ] tarjeta de reclamo con trabajo anterior (cobros visibles solo para `admin`).
- [ ] compartir desde WhatsApp, por `POST`.
- [ ] "pegar y autocompletar" con IA en formularios de edificio y contacto.
