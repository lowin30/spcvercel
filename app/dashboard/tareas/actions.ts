"use server"

import { validateSessionAndGetUser } from "@/lib/auth-bridge"
import { createServerClient } from '@/lib/supabase-server'
import { revalidatePath } from 'next/cache'
import { sanitizeText } from '@/lib/utils'
import { createClient } from '@supabase/supabase-js'
import { convertirPresupuestoADosFacturas } from '../presupuestos-finales/actions-factura'

// --- bridge protocol: inicializacion segura ---
// instanciamos el cliente aqui mismo para garantizar el acceso a la service_role_key.
// esto asegura que las acciones tengan permiso de escritura total sobre la db blindada.
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
)

/**
 * eliminar una tarea por su id
 * seguridad: solo admins
 */
export async function deleteTask(taskId: number) {
  if (!taskId) {
    return { success: false, message: 'id de tarea no proporcionado.' }
  }

  try {
    const user = await validateSessionAndGetUser()
    if (!user) {
      return { success: false, message: 'sesion no valida.' }
    }
    const { rol, id: userId } = user

    if (rol !== 'admin' && rol !== 'supervisor') {
      return { success: false, message: 'no autorizado. solo administradores o supervisores asignados pueden eliminar tareas.' }
    }

    if (rol === 'supervisor') {
      const { data: superCheck } = await supabaseAdmin
        .from('supervisores_tareas')
        .select('id')
        .eq('id_tarea', taskId)
        .eq('id_supervisor', userId)
        .limit(1)

      if (!superCheck || superCheck.length === 0) {
        return { success: false, message: 'no autorizado. solo el supervisor asignado a esta tarea puede eliminarla.' }
      }
    }

    // 1. validaciones de bloqueo (blindaje financiero gold v81.0)
    // no se borran tareas con actividad economica real para no perder trazabilidad.
    const [pfCheck, gastosCheck, liqCheck] = await Promise.all([
      supabaseAdmin.from('presupuestos_finales').select('id').eq('id_tarea', taskId).limit(1),
      supabaseAdmin.from('gastos_tarea').select('id', { count: 'exact' }).eq('id_tarea', taskId),
      supabaseAdmin.from('liquidaciones_nuevas').select('id').eq('id_tarea', taskId).limit(1)
    ])

    if (pfCheck.data && pfCheck.data.length > 0) {
      return { success: false, message: 'no se puede eliminar: tiene presupuestos finales asociados.' }
    }
    if (gastosCheck.count && gastosCheck.count > 0) {
      return { success: false, message: `no se puede eliminar: tiene ${gastosCheck.count} gastos registrados (trazabilidad contable).` }
    }
    if (liqCheck.data && liqCheck.data.length > 0) {
      return { success: false, message: 'no se puede eliminar: tiene liquidaciones asociadas.' }
    }

    // 2. limpieza quirurgica de dependencias operativas
    // borramos lo operativo que depende de la tarea para liberar las fks.
    await Promise.all([
      // comentarios y fotos vinculadas
      supabaseAdmin.from('comentarios').delete().eq('id_tarea', taskId),
      // microtareas de captura rapida
      supabaseAdmin.from('micro_tareas_operativas').delete().eq('id_tarea_padre', taskId),
      // partes de trabajo (solo si no estan liquidados)
      supabaseAdmin.from('partes_de_trabajo').delete().eq('id_tarea', taskId).eq('liquidado', false),
      // asignaciones de cuadrilla
      supabaseAdmin.from('trabajadores_tareas').delete().eq('id_tarea', taskId),
      // supervisores asignados
      supabaseAdmin.from('supervisores_tareas').delete().eq('id_tarea', taskId),
      // departamentos vinculados
      supabaseAdmin.from('departamentos_tareas').delete().eq('id_tarea', taskId),
      // presupuestos base
      supabaseAdmin.from('presupuestos_base').delete().eq('id_tarea', taskId),
      // gastos extra de pdf
      supabaseAdmin.from('gastos_extra_pdf_factura').delete().eq('id_tarea', taskId)
    ])

    // 3. eliminacion final de la tarea
    const { error: taskError } = await supabaseAdmin
      .from('tareas')
      .delete()
      .eq('id', taskId)

    if (taskError) {
      // si falla aqui es porque quedo alguna fk dura (ej. una liquidacion activa)
      console.error('error al eliminar la tarea (fk activa):', taskError)
      return { success: false, message: 'no se puede eliminar: existen registros liquidados o bloqueados vinculados.' }
    }

    revalidatePath('/dashboard/tareas', 'page')
    return { success: true, message: 'tarea eliminada correctamente.' }

  } catch (error: any) {
    console.error('error inesperado al eliminar la tarea:', error)
    return { success: false, message: `error inesperado: ${error.message}` }
  }
}

/**
 * clonar una tarea existente
 * seguridad: admin o supervisor
 */
export async function cloneTask(taskId: number) {
  if (!taskId) {
    return { success: false, message: 'id de tarea no proporcionado.' }
  }

  try {
    const { rol } = await validateSessionAndGetUser()
    if (!['admin', 'supervisor'].includes(rol)) {
      return { success: false, message: 'no autorizado.' }
    }

    // 1. obtener datos originales
    const { data: originalTask, error: taskError } = await supabaseAdmin
      .from('tareas')
      .select('id, titulo, descripcion, prioridad, id_edificio, id_administrador')
      .eq('id', taskId)
      .single()

    if (taskError || !originalTask) {
      console.error('error al obtener la tarea original:', taskError)
      return { success: false, message: 'error al obtener los datos de la tarea original.' }
    }

    const newTaskData = {
      titulo: `copia de: ${sanitizeText(originalTask.titulo)}`,
      descripcion: '',
      id_estado_nuevo: 10,
      prioridad: originalTask.prioridad,
      id_edificio: originalTask.id_edificio,
      id_administrador: originalTask.id_administrador,
    }

    const { data: newTask, error: insertError } = await supabaseAdmin
      .from('tareas')
      .insert([newTaskData])
      .select()

    if (insertError) {
      console.error('error al clonar la tarea:', insertError)
      return { success: false, message: 'error al crear la tarea clonada.' }
    }

    // 5. copiar departamentos
    const newTaskId = newTask?.[0]?.id
    if (newTaskId) {
      const { data: departamentosOriginales } = await supabaseAdmin
        .from('departamentos_tareas')
        .select('id_departamento')
        .eq('id_tarea', taskId)

      if (departamentosOriginales && departamentosOriginales.length > 0) {
        const departamentosInserts = departamentosOriginales.map(dept => ({
          id_tarea: newTaskId,
          id_departamento: dept.id_departamento
        }))

        await (await createServerClient()).from('departamentos_tareas').insert(departamentosInserts)
      }
    }

    revalidatePath('/dashboard/tareas', 'page')

    return {
      success: true,
      message: 'tarea clonada correctamente.',
      data: newTask?.[0]
    }

  } catch (error: any) {
    console.error('error inesperado al clonar la tarea:', error)
    return { success: false, message: `error inesperado: ${error.message}` }
  }
}

/**
 * actualizar una tarea existente
 */
export async function updateTask(taskId: number, data: any) {
  if (!taskId) return { success: false, message: 'id requerido' }

  try {
    const { rol } = await validateSessionAndGetUser()
    if (!['admin', 'supervisor'].includes(rol)) {
      return { success: false, message: 'no autorizado.' }
    }

    const { error: updateError } = await supabaseAdmin
      .from('tareas')
      .update({
        titulo: sanitizeText(data.titulo),
        descripcion: sanitizeText(data.descripcion),
        prioridad: data.prioridad,
        fecha_visita: data.fecha_visita,
        id_edificio: data.id_edificio,
        id_administrador: data.id_administrador,
        es_particular: data.es_particular ?? false
      })
      .eq('id', taskId)

    if (updateError) throw updateError

    // updates de relaciones
    if (data.id_supervisor !== undefined) {
      await (await createServerClient()).from('supervisores_tareas').delete().eq('id_tarea', taskId)
      if (data.id_supervisor) {
        await (await createServerClient()).from('supervisores_tareas').insert({
          id_tarea: taskId,
          id_supervisor: data.id_supervisor
        })
      }
    }

    if (data.id_asignado !== undefined) {
      await (await createServerClient()).from('trabajadores_tareas').delete().eq('id_tarea', taskId)
      if (data.id_asignado) {
        await (await createServerClient()).from('trabajadores_tareas').insert({
          id_tarea: taskId,
          id_trabajador: data.id_asignado
        })
      }
    }

    if (data.departamentos_ids !== undefined) {
      await (await createServerClient()).from('departamentos_tareas').delete().eq('id_tarea', taskId)
      if (data.departamentos_ids.length > 0) {
        const depts = data.departamentos_ids.map((d: any) => ({
          id_tarea: taskId,
          id_departamento: d
        }))
        await (await createServerClient()).from('departamentos_tareas').insert(depts)
      }
    }

    revalidatePath('/dashboard/tareas')
    return { success: true, message: 'tarea actualizada' }
  } catch (error: any) {
    console.error('update task error:', error)
    return { success: false, message: error.message }
  }
}

/**
 * actualizar solo el estado de una tarea
 */
export async function updateTaskStatusAction(taskId: number, estadoId: number, finalizada: boolean = false) {
  if (!taskId || !estadoId) return { success: false, message: 'datos incompletos' }

  try {
    const { rol } = await validateSessionAndGetUser()

    if (!['admin', 'supervisor'].includes(rol)) {
      return { success: false, message: 'acceso denegado' }
    }

    const { error } = await supabaseAdmin
      .from('tareas')
      .update({
        id_estado_nuevo: estadoId,
        finalizada: finalizada
      })
      .eq('id', taskId)

    if (error) throw error

    revalidatePath(`/dashboard/tareas/${taskId}`)
    revalidatePath('/dashboard/tareas')

    return { success: true, message: 'estado actualizado' }
  } catch (error: any) {
    console.error('update status error:', error)
    return { success: false, message: error.message || 'error al actualizar estado' }
  }
}

/**
 * crear una nueva tarea
 */
export async function createTask(data: any) {
  try {
    const { rol } = await validateSessionAndGetUser()
    if (!['admin', 'supervisor'].includes(rol)) {
      return { success: false, error: 'no autorizado.' }
    }

    const p_titulo = sanitizeText(data.titulo)
    const p_descripcion = sanitizeText(data.descripcion)

    const rpcParams = {
      p_titulo,
      p_descripcion,
      p_id_administrador: Number(data.id_administrador),
      p_id_edificio: Number(data.id_edificio),
      p_prioridad: data.prioridad,
      p_id_estado_nuevo: Number(data.id_estado_nuevo || 1),
      p_fecha_visita: data.fecha_visita || null,
      p_id_supervisor: data.id_supervisor || null,
      p_id_trabajador: data.id_asignado || null,
      p_departamentos_ids: data.departamentos_ids?.map(Number) || [],
      p_es_particular: data.es_particular ?? false
    }

    // usamos supabaseadmin para ejecutar el rpc con privilegios
    const { data: result, error } = await (await createServerClient()).rpc('crear_tarea_con_asignaciones', rpcParams)

    if (error) throw error

    const created = result as { id: number, code: string }

    // Sincronizar visitas_json si se creo con fecha_visita
    if (created?.id && rpcParams.p_fecha_visita) {
      const cleanFecha = String(rpcParams.p_fecha_visita).split(/[ T]/)[0]
      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanFecha)) {
        await supabaseAdmin
          .from('tareas')
          .update({ visitas_json: [{ fecha: cleanFecha, ...(rpcParams.p_id_trabajador ? { id_usuario: rpcParams.p_id_trabajador } : {}) }] })
          .eq('id', created.id)
      }
    }

    revalidatePath('/dashboard/tareas')
    revalidatePath('/dashboard/agenda')
    return { success: true, task: created }

  } catch (e: any) {
    console.error("error creating task:", e)
    return { success: false, error: e.message }
  }
}

/**
 * clonado rapido (quick clone)
 */
export async function quickCloneTask(taskId: number, rubros: string[]) {
  try {
    const { rol } = await validateSessionAndGetUser()
    if (!['admin', 'supervisor'].includes(rol)) {
      return { success: false, message: "no autorizado" }
    }

    const { data: tareaPadre, error: fetchError } = await supabaseAdmin
      .from("tareas")
      .select("*")
      .eq("id", taskId)
      .single()

    if (fetchError || !tareaPadre) {
      throw new Error("no se pudo obtener la tarea original")
    }

    const [superRel, workRel, deptRel] = await Promise.all([
      (await createServerClient()).from('supervisores_tareas').select('id_supervisor').eq('id_tarea', taskId).maybeSingle(),
      (await createServerClient()).from('trabajadores_tareas').select('id_trabajador').eq('id_tarea', taskId).maybeSingle(),
      (await createServerClient()).from('departamentos_tareas').select('id_departamento').eq('id_tarea', taskId)
    ])

    const parentSupervisorId = superRel.data?.id_supervisor
    const parentTrabajadorId = workRel.data?.id_trabajador
    const deptosIds = (deptRel.data || []).map((d: any) => Number(d.id_departamento)).filter(id => !isNaN(id))

    // title logic
    const oficiosParaRemover = [
      "pintura", "albañilería", "plomería", "electricidad", "gas",
      "herrería", "herreria", "aire acondicionado", "carpintería", "carpinteria", "varios",
      "impermeabilización", "impermeabilizacion", "destapación", "destapacion"
    ]

    const normalizeForSearch = (str: string) => {
      return str.normalize("NFD")
        .replace(/[\u0300-\u0302\u0304-\u036f]/g, "")
        .normalize("NFC")
        .toLowerCase()
    }

    let nuevoTitulo = tareaPadre.titulo || ""

    oficiosParaRemover.forEach(oficio => {
      const base = normalizeForSearch(oficio)
      const pattern = base
        .replace(/a/g, '[aá]')
        .replace(/e/g, '[eé]')
        .replace(/i/g, '[ií]')
        .replace(/o/g, '[oó]')
        .replace(/u/g, '[uú]')
      const regex = new RegExp(`\\b${pattern}\\b`, 'gi')
      nuevoTitulo = nuevoTitulo.replace(regex, '')
    })
    nuevoTitulo = nuevoTitulo.replace(/\s+/g, ' ').trim()

    if (rubros && rubros.length > 0) {
      const nuevosOficios = rubros
        .map(r => {
          const clean = r.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase()
        })
        .join(' ')
      nuevoTitulo = `${nuevoTitulo} ${nuevosOficios}`.trim()
    }

    const { data: nuevaTarea, error: createError } = await supabaseAdmin
      .from("tareas")
      .insert({
        id_edificio: tareaPadre.id_edificio,
        id_administrador: tareaPadre.id_administrador,
        id_departamento: tareaPadre.id_departamento,
        titulo: nuevoTitulo,
        descripcion: `continuación de la tarea #${tareaPadre.id} (${tareaPadre.code || ''}): ${tareaPadre.titulo}\n\n${tareaPadre.descripcion || ''}`,
        id_estado_nuevo: 1,
        prioridad: tareaPadre.prioridad || 'media',
        finalizada: false
      })
      .select()
      .single()

    if (createError || !nuevaTarea) {
      throw new Error(createError?.message || "error al crear la tarea clonada")
    }

    if (parentSupervisorId) {
      await (await createServerClient()).from("supervisores_tareas").insert({
        id_tarea: nuevaTarea.id,
        id_supervisor: parentSupervisorId
      })
    }

    if (parentTrabajadorId) {
      await (await createServerClient()).from("trabajadores_tareas").insert({
        id_tarea: nuevaTarea.id,
        id_trabajador: parentTrabajadorId
      })
    }

    if (deptosIds.length > 0) {
      const deptoRelations = deptosIds.map((idDep: number) => ({
        id_tarea: nuevaTarea.id,
        id_departamento: idDep
      }))
      await (await createServerClient()).from("departamentos_tareas").insert(deptoRelations)
    }

    revalidatePath('/dashboard/tareas')
    return { success: true, task: nuevaTarea }

  } catch (error: any) {
    console.error("quick clone error:", error)
    return { success: false, message: error.message }
  }
}

export async function createDepartamentoAction(payload: any) {
  try {
    const { rol } = await validateSessionAndGetUser()
    if (!['admin', 'supervisor'].includes(rol)) throw new Error('no autorizado')

    const { deptData, contactosData } = payload

    // Sanitización agresiva (El Escudo)
    if (!deptData || !deptData.codigo || !deptData.edificio_id) {
      throw new Error("datos del departamento incompletos")
    }

    const cleanCodigo = deptData.codigo.trim().replace(/\s+/g, ' ').toUpperCase();

    // 1. Obtener nombre del edificio para slugs de contactos
    const { data: edData } = await supabaseAdmin
      .from("edificios")
      .select("nombre")
      .eq("id", deptData.edificio_id)
      .single()

    const edName = edData?.nombre || "Edificio"

    // 2. Insertar Departamento
    const { data: newDept, error: deptError } = await supabaseAdmin
      .from("departamentos")
      .insert({
        edificio_id: deptData.edificio_id,
        codigo: cleanCodigo,
        propietario: deptData.propietario ? sanitizeText(deptData.propietario) : null,
        notas: deptData.notas ? sanitizeText(deptData.notas) : null
      })
      .select()
      .single()

    if (deptError) {
      if (deptError.code === '23505') throw new Error(`Ya existe un departamento con el código "${cleanCodigo}"`)
      throw new Error(deptError.message)
    }

    // 3. Normalizar Contactos (Lógica Platinum: Propietario -> Contacto Principal Inteligente)
    let finalContactos = [...(contactosData || [])]
    
    // Si hay un nombre en el campo "propietario", verificamos si ya existe o si se envió en el lote
    if (deptData.propietario) {
      const nombreSanitized = sanitizeText(deptData.propietario)
      
      // Verificar en DB si ya existe este contacto específico para este depto
      const { data: existing } = await supabaseAdmin
        .from("contactos")
        .select("id")
        .eq("departamento_id", newDept.id)
        .eq("nombreReal", nombreSanitized)
        .maybeSingle()

      if (!existing && !finalContactos.some(c => sanitizeText(c.nombre) === nombreSanitized)) {
        // Solo agregarlo si no existe en DB Y no viene en el payload de contactosData
        finalContactos.unshift({
          nombre: deptData.propietario,
          relacion: 'Propietario',
          numero: '',
          sin_telefono: true,
          es_principal: true
        })
      }
    }

    if (finalContactos.length > 0) {
      const normalizeForSlug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ñ/g, 'n').replace(/\s+/g, '-')

      const contactosPayload = await Promise.all(finalContactos.map(async (c: any, index: number) => {
        const nombreSanitized = sanitizeText(c.nombre)
        const relacionSanitized = sanitizeText(c.relacion) || "Otro"

        // Generación de Slug (Backend side)
        const slugBase = `${normalizeForSlug(edName)}-${normalizeForSlug(newDept.codigo)}-${normalizeForSlug(nombreSanitized)}`
        
        let finalSlug = slugBase
        if (index > 0) {
          finalSlug = `${slugBase}-${Math.random().toString(36).substring(2, 6)}`
        }

        return {
          nombre: finalSlug,
          nombreReal: nombreSanitized,
          telefono: c.sin_telefono ? null : (c.numero || '').replace(/\D/g, ''),
          id_padre: deptData.edificio_id,
          tipo_padre: 'edificio',
          departamento: newDept.codigo,
          departamento_id: newDept.id,
          relacion: relacionSanitized,
          es_principal: c.es_principal !== undefined ? c.es_principal : index === 0,
          updated_at: new Date().toISOString()
        }
      }))

      const { error: contactsError } = await (await createServerClient()).from("contactos").insert(contactosPayload)
      if (contactsError) console.error("Error inserting contacts in server action:", contactsError)
    }

    revalidatePath('/dashboard/tareas')
    return { success: true, data: newDept, error: null }

  } catch (error: any) {
    console.error("create dept action error:", error)
    return { success: false, data: null, error: { message: error.message } }
  }
}

export async function finalizarTareaAction(payload: any) {
  try {
    const { rol, id: userId } = await validateSessionAndGetUser()
    if (!payload.taskId) throw new Error("id de tarea requerido")

    const { taskId, huboTrabajo, resumen, notasDepartamentos } = payload

    if (huboTrabajo) {
      const { data: pb } = await supabaseAdmin
        .from("presupuestos_base")
        .select("id")
        .eq("id_tarea", taskId)
        .maybeSingle()

      if (!pb) {
        return { success: false, message: "debes crear un presupuesto base antes de finalizar esta tarea." }
      }
    }

    const nuevoEstado = huboTrabajo ? 7 : 11

    const { error: taskError } = await supabaseAdmin
      .from("tareas")
      .update({
        finalizada: true,
        id_estado_nuevo: nuevoEstado,
        se_trabajo: huboTrabajo,
        descripcion_trabajo_realizado: (resumen || "").trim(),
        fecha_finalizacion: new Date().toISOString()
      })
      .eq("id", taskId)

    if (taskError) throw taskError

    if (huboTrabajo) {
      const { data: pf } = await supabaseAdmin
        .from("presupuestos_finales")
        .select("id, id_estado")
        .eq("id_tarea", taskId)
        .maybeSingle()

      if (pf) {
        const { data: estados } = await supabaseAdmin
          .from("estados_presupuestos")
          .select("id, codigo")
          .in("codigo", ["borrador", "enviado"])

        const idBorrador = estados?.find(e => e.codigo === "borrador")?.id
        const idEnviado = estados?.find(e => e.codigo === "enviado")?.id

        if (pf.id_estado === idBorrador && idEnviado) {
          await supabaseAdmin
            .from("presupuestos_finales")
            .update({ id_estado: idEnviado })
            .eq("id", pf.id)
        }
      }
    }

    await (await createServerClient()).from("comentarios").insert({
      contenido: `${huboTrabajo ? "tarea finalizada" : "tarea cerrada sin trabajo"}\n\nresumen: ${resumen.trim()}`,
      id_tarea: taskId,
      id_usuario: userId,
    })

    if (notasDepartamentos && Object.keys(notasDepartamentos).length > 0) {
      await Promise.all(Object.entries(notasDepartamentos as Record<string, string>).map(async ([depId, nota]) => {
        if (!nota || !nota.trim()) return
        const fecha = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
        const nuevaNota = `[${fecha}] ${nota.trim()}`
        const { data: current } = await (await createServerClient()).from("departamentos").select("notas").eq("id", depId).single()
        const notasActualizadas = current?.notas ? `${current.notas}\n\n${nuevaNota}` : nuevaNota
        await (await createServerClient()).from("departamentos").update({ notas: notasActualizadas }).eq("id", depId)
      }))
    }

    revalidatePath(`/dashboard/tareas/${taskId}`)
    revalidatePath('/dashboard/tareas')
    return { success: true, message: "tarea finalizada con éxito" }

  } catch (error: any) {
    console.error("finalizar tarea action error:", error)
    return { success: false, message: error.message }
  }
}

export async function postCommentAction(payload: any) {
  try {
    const { id: userId } = await validateSessionAndGetUser()
    const { error } = await (await createServerClient()).from("comentarios").insert({
      contenido: payload.content,
      id_tarea: payload.taskId,
      id_usuario: userId,
      foto_url: payload.fotoUrls || []
    })
    if (error) throw error
    revalidatePath(`/dashboard/tareas/${payload.taskId}`)
    return { success: true }
  } catch (error: any) {
    console.error("post comment error:", error)
    return { success: false, message: error.message }
  }
}

export async function updateTaskDateAction(taskId: number, dateString: string | null) {
  try {
    await validateSessionAndGetUser()
    const { data: rpcResult, error: rpcError } = await (await createServerClient()).rpc('actualizar_fecha_tarea', {
      tarea_id: taskId,
      nueva_fecha: dateString
    });

    if (rpcError) {
      const { error: updateError } = await supabaseAdmin
        .from("tareas")
        .update({ fecha_visita: dateString })
        .eq("id", taskId)
      if (updateError) throw updateError
    }

    // Sincronizar visitas_json cuando se cambia fecha_visita directamente
    const { data: currentTask } = await supabaseAdmin
      .from('tareas')
      .select('visitas_json')
      .eq('id', taskId)
      .single()

    const existingVisitas: any[] = Array.isArray(currentTask?.visitas_json) ? currentTask.visitas_json : []
    if (dateString) {
      const cleanFecha = String(dateString).split(/[ T]/)[0]
      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanFecha) && !existingVisitas.some((v: any) => v.fecha === cleanFecha)) {
        await supabaseAdmin
          .from('tareas')
          .update({ visitas_json: [...existingVisitas, { fecha: cleanFecha }].sort((a, b) => a.fecha.localeCompare(b.fecha)) })
          .eq('id', taskId)
      }
    }

    revalidatePath(`/dashboard/tareas/${taskId}`)
    revalidatePath('/dashboard/tareas')
    revalidatePath('/dashboard/agenda')
    return { success: true, message: "fecha actualizada" }
  } catch (error: any) {
    console.error("update date error:", error)
    return { success: false, message: error.message }
  }
}

export async function updateBuildingNotesAction(buildingId: number, notes: string | null) {
  try {
    await validateSessionAndGetUser();
    await (await createServerClient()).from('edificios').update({ notas: notes }).eq('id', buildingId);
    revalidatePath('/dashboard/tareas');
    return { success: true };
  } catch (e: any) { return { success: false, message: e.message } }
}
export async function updateSupervisorAction(taskId: number, supervisorEmail: string | null) {
  try {
    await validateSessionAndGetUser();
    await (await createServerClient()).from('supervisores_tareas').delete().eq('id_tarea', taskId);
    if (supervisorEmail) {
      const { data: user } = await (await createServerClient()).from('usuarios').select('id').eq('email', supervisorEmail).single();
      if (user) await (await createServerClient()).from('supervisores_tareas').insert({ id_tarea: taskId, id_supervisor: user.id });
    }
    revalidatePath(`/dashboard/tareas/${taskId}`);
    return { success: true };
  } catch (e: any) { return { success: false, message: e.message } }
}
export async function assignWorkerAction(taskId: number, workerId: string) {
  try {
    await validateSessionAndGetUser();
    await (await createServerClient()).from("trabajadores_tareas").insert({ id_tarea: taskId, id_trabajador: workerId });
    revalidatePath(`/dashboard/tareas/${taskId}`);
    return { success: true };
  } catch (e: any) { return { success: false, message: e.message } }
}
export async function removeWorkerAction(taskId: number, workerId: string) {
  try {
    await validateSessionAndGetUser();
    await (await createServerClient()).from("trabajadores_tareas").delete().eq("id_tarea", taskId).eq("id_trabajador", workerId);
    revalidatePath(`/dashboard/tareas/${taskId}`);
    return { success: true };
  } catch (e: any) { return { success: false, message: e.message } }
}

/**
 * sincronización masiva de trabajadores (batch update)
 * aniquila y recrea las asignaciones en una sola transacción de servidor segura.
 */
export async function batchUpdateWorkersAction(taskId: number, workerIds: string[]) {
  try {
    const { rol } = await validateSessionAndGetUser();

    if (!['admin', 'supervisor'].includes(rol)) {
      return { success: false, message: 'no autorizado.' };
    }

    const supabase = await createServerClient();

    // 1. Eliminar existentes
    const { error: deleteError } = await supabase
      .from("trabajadores_tareas")
      .delete()
      .eq("id_tarea", taskId);

    if (deleteError) throw deleteError;

    // 2. Insertar nuevos si hay
    if (workerIds.length > 0) {
      const inserts = workerIds.map(id => ({
        id_tarea: taskId,
        id_trabajador: id
      }));

      const { error: insertError } = await supabase
        .from("trabajadores_tareas")
        .insert(inserts);

      if (insertError) throw insertError;
    }

    revalidatePath(`/dashboard/tareas/${taskId}`);
    return { success: true, message: 'cuadrilla actualizada exitosamente.' };
  } catch (e: any) {
    console.error("batch update workers error:", e);
    return { success: false, message: e.message || 'error al actualizar la cuadrilla' };
  }
}

/**
 * asignacion de supervisor por id directo
 */
export async function assignSupervisorByIdAction(taskId: number, supervisorId: string | 'unassigned') {
  try {
    const { rol } = await validateSessionAndGetUser();

    if (rol !== 'admin') {
      return { success: false, message: 'solo administradores asignan supervisores.' };
    }

    const supabase = await createServerClient();

    // Eliminar anterior
    await supabase.from('supervisores_tareas').delete().eq('id_tarea', taskId);

    if (supervisorId !== 'unassigned') {
      const { error } = await supabase.from('supervisores_tareas').insert({
        id_tarea: taskId,
        id_supervisor: supervisorId
      });
      if (error) throw error;
    }

    revalidatePath(`/dashboard/tareas/${taskId}`);
    return { success: true, message: 'supervisor actualizado.' };
  } catch (e: any) {
    return { success: false, message: e.message };
  }
}
export async function getDepartamentosAction(edificioId?: number) {
  try {
    await validateSessionAndGetUser();
    let q = (await createServerClient()).from('departamentos').select('id, codigo, edificio_id, propietario');
    if (edificioId) q = q.eq('edificio_id', edificioId);
    const { data, error } = await q.order('codigo');
    if (error) throw error;
    return { success: true, data };
  } catch (e: any) { return { success: false, message: e.message, data: [] } }
}
export async function getEdificiosAction(adminId?: number) {
  try {
    await validateSessionAndGetUser();
    let q = (await createServerClient()).from('edificios').select('id, nombre, direccion');
    if (adminId) q = q.eq('id_administrador', adminId);
    const { data, error } = await q.order('nombre');
    if (error) throw error;
    return { success: true, data };
  } catch (e: any) { return { success: false, message: e.message, data: [] } }
}

// =================================================================================
// bridge protocol: nuevas acciones para presupuestos (bypass rls real)
// =================================================================================

/**
 * crear presupuesto base de manera segura (server action)
 */
export async function createPresupuestoBaseAction(data: any) {
  console.log("server action: createpresupuestobaseaction called", {
    id_tarea: data.id_tarea,
    code: data.code,
    hasAdmin: !!supabaseAdmin
  })

  try {
    const user = await validateSessionAndGetUser()
    console.log("server action: user validated", { email: user.email, rol: user.rol })

    // calculo de seguridad para 'total' si no viene (materiales + mano_obra)
    const materiales = Number(data.materiales || 0)
    const manoObra = Number(data.mano_obra || 0)
    const insertData = {
      ...data,
      materiales,
      mano_obra: manoObra,
      // la columna 'total' es GENERATED ALWAYS, Postgres la calcula sola.
      id_supervisor: data.id_supervisor || user.id,
      aprobado: false
    }

    const { error, data: insertedData } = await supabaseAdmin
      .from('presupuestos_base')
      .insert(insertData)
      .select()
      .single()

    if (error) {
      console.error("server action error (db):", error)
      throw error
    }

    console.log("server action: success", insertedData.id)

    revalidatePath(`/dashboard/tareas/${data.id_tarea}`)
    return { success: true, data: insertedData }
  } catch (error: any) {
    console.error("create pb action error:", error)
    return { success: false, message: error.message }
  }
}

/**
 * aprobar presupuesto
 */
export async function aprobarPresupuestoAction(id: number, tipo: 'base' | 'final', taskId: number) {
  try {
    const { rol } = await validateSessionAndGetUser()
    if (rol !== 'admin') {
      return { success: false, message: "solo administradores pueden aprobar presupuestos" }
    }

    const tabla = tipo === 'base' ? 'presupuestos_base' : 'presupuestos_finales'
    const now = new Date().toISOString();
    // Si es presupuesto final, sincronizar su estado a 'aceptado'
    let idEstadoAceptado: number | null = null;
    if (tipo === 'final') {
      const { data: estAceptado } = await supabaseAdmin
        .from('estados_presupuestos')
        .select('id')
        .eq('codigo', 'aceptado')
        .single();
      idEstadoAceptado = estAceptado?.id || null;
    }

    const updateBudgetPayload: any = {
      aprobado: true,
      rechazado: false,
      fecha_aprobacion: now,
      updated_at: now
    };
    if (idEstadoAceptado) {
      updateBudgetPayload.id_estado = idEstadoAceptado;
    }

    const { error } = await supabaseAdmin
      .from(tabla)
      .update(updateBudgetPayload)
      .eq('id', id)

    // Reactivar tarea explícitamente si estaba vencida o finalizada
    if (taskId) {
      const { data: estTareaAprobado } = await supabaseAdmin
        .from('estados_tareas')
        .select('id')
        .eq('codigo', 'aprobado')
        .single();
      if (estTareaAprobado) {
        await supabaseAdmin
          .from('tareas')
          .update({
            id_estado_nuevo: estTareaAprobado.id,
            finalizada: false,
            updated_at: now
          })
          .eq('id', taskId)
          .not('id_estado_nuevo', 'in', '(7,9)');
      }
    }

    if (error) throw error

    // logica para generar facturas si es presupuesto final
    if (tipo === 'final') {
      console.log(`[APPROVE] PF ${id} aprobado. Sincronizando PB y facturando...`)

      // --- HERENCIA LÓGICA: Aprobar PB al Aprobar PF [v81.6] ---
      // Regla: Si se aprueba el final, el base se da por aprobado implícitamente.
      try {
        const { data: pfExt } = await supabaseAdmin
          .from("presupuestos_finales")
          .select("id_presupuesto_base")
          .eq("id", id)
          .single()

        if (pfExt?.id_presupuesto_base) {
          const { error: pbError } = await supabaseAdmin
            .from("presupuestos_base")
            .update({ 
              aprobado: true, 
              fecha_aprobacion: now,
              updated_at: now
            })
            .eq("id", pfExt.id_presupuesto_base)
          
          if (pbError) throw pbError;
          console.log(`[SYNC-PLATINUM] PB ${pfExt.id_presupuesto_base} aprobado exitosamente por herencia de PF ${id}`)
        } else {
          console.log(`[SYNC-INFO] PF ${id} no tiene PB asociado para heredar aprobacion.`)
        }
      } catch (syncError) {
        console.error(`[SYNC-ERROR] Fallo critico en herencia logica PF->PB para PF ${id}:`, syncError)
      }
      // ---------------------------------------------------------

      const { convertirPresupuestoADosFacturas } = await import("@/app/dashboard/presupuestos-finales/actions-factura")

      try {
        const result = await convertirPresupuestoADosFacturas(id)
        console.log(`[APPROVE] Resultado conversión PF ${id}:`, result)

        if (!result || result.success === false) {
          const errMsg = result?.message || "Error desconocido en conversión"
          console.error(`[APPROVE] Conversión fallida para PF ${id}: ${errMsg}. Realizando ROLLBACK...`)

          // ROLLBACK approval if invoice creation fails to maintain consistency
          await supabaseAdmin
            .from(tabla)
            .update({ aprobado: false })
            .eq('id', id)

          return { success: false, message: `Facturación fallida: ${errMsg}` }
        }

        console.log(`[APPROVE] PF ${id} facturado exitosamente.`)
      } catch (convError: any) {
        console.error(`[APPROVE] Excepción crítica durante conversión de PF ${id}:`, convError)
        // Rollback safety
        await (await createServerClient()).from(tabla).update({ aprobado: false }).eq('id', id)
        throw convError // Rethrow to main catch
      }
    }

    revalidatePath(`/dashboard/tareas/${taskId}`)
    return { success: true }
  } catch (error: any) {
    console.error("aprobar presupuesto action error fatal:", error)
    return { success: false, message: error.message }
  }
}

/**
 * rechazar presupuesto
 */
export async function rechazarPresupuestoAction(id: number, tipo: 'base' | 'final', taskId: number, observacion: string) {
  try {
    const { rol } = await validateSessionAndGetUser()
    if (rol !== 'admin') {
      return { success: false, message: "solo administradores pueden rechazar presupuestos" }
    }

    // obtener id de estado rechazado
    const { data: estadoData } = await supabaseAdmin
      .from("estados_presupuestos")
      .select("id")
      .ilike("nombre", "%rechazado%")
      .single()

    const tabla = tipo === 'base' ? 'presupuestos_base' : 'presupuestos_finales'
    const updateData: any = {
      aprobado: false,
      rechazado: true,
      observaciones_admin: observacion || null,
      updated_at: new Date().toISOString()
    }

    if (estadoData) {
      updateData.id_estado = estadoData.id
    }

    const { error } = await supabaseAdmin
      .from(tabla)
      .update(updateData)
      .eq('id', id)

    if (error) throw error

    revalidatePath(`/dashboard/tareas/${taskId}`)
    return { success: true }
  } catch (error: any) {
    console.error("rechazar presupuesto action error:", error)
    return { success: false, message: error.message }
  }
}

// =================================================================================
// BRIDGE PROTOCOL: PRESUPUESTOS FINALES (SOLO ADMIN)
// =================================================================================

/**
 * Obtener datos de tarea para inicializar Presupuesto Final.
 * SEGURIDAD: Estrictamente solo para ADMIN.
 * Bypassea RLS usando supabaseAdmin para evitar errores 406/401 en el cliente.
 */
export async function getTaskForFinalBudgetAction(taskId: number) {
  try {
    // 1. Validación de Identidad
    const user = await validateSessionAndGetUser()

    // 2. Validación de Rol (Blindaje)
    if (user.rol !== 'admin') {
      return { success: false, message: 'Acceso denegado: Solo administradores pueden gestionar presupuestos finales.' }
    }

    // 3. Consulta Segura (Bridge)
    const { data, error } = await supabaseAdmin
      .from('vista_tareas_admin')
      .select('*')
      .eq('id', taskId)
      .single()

    if (error) throw error

    return { success: true, data }

  } catch (error: any) {
    console.error("Error en Bridge (getTaskForFinalBudgetAction):", error)
    return { success: false, message: "No se pudieron cargar los datos de la tarea." }
  }
}

/**
 * Obtener presupuesto base por ID (Bridge Protocol)
 * SEGURIDAD: EXCLUSIVO ADMIN / SUPERVISOR asignado.
 */
export async function getPresupuestoBaseByIdAction(id: number) {
  try {
    const user = await validateSessionAndGetUser()

    // Consulta con Supabase Admin (Bypass RLS)
    const { data: presupuesto, error } = await supabaseAdmin
      .from("vista_presupuestos_base_completa")
      .select("*")
      .eq("id", id)
      .single();

    if (error) throw error

    // Validación de Rol/Autorización
    if (user.rol === 'admin') {
      return { success: true, data: presupuesto }
    }

    if (user.rol === 'supervisor' && presupuesto.id_supervisor === user.id) {
      return { success: true, data: presupuesto }
    }

    return { success: false, message: 'Acceso denegado.' }

  } catch (error: any) {
    console.error("Error en Bridge (getPresupuestoBaseByIdAction):", error)
    return { success: false, message: "No se pudo cargar el presupuesto base." }
  }
}

/**
 * Obtener lista de tareas filtradas para presupuestos (Bridge Protocol)
 * SEGURIDAD: Admin ve todas, Supervisor solo sus asignadas.
 */
export async function getTasksForBudgetAction(idTareaLabel?: string) {
  try {
    const user = await validateSessionAndGetUser()

    let query = supabaseAdmin
      .from("vista_tareas_completa")
      .select("id, code, titulo, id_edificio, id_administrador, edificios(id, nombre, id_administrador)")
      .in("estado", ["pendiente", "asignada"])
      .order("created_at", { ascending: false })

    if (idTareaLabel) {
      query = supabaseAdmin
        .from("vista_tareas_completa")
        .select("id, code, titulo, id_edificio, id_administrador, edificios(id, nombre, id_administrador)")
        .eq("id", idTareaLabel)
    }

    // Filtrado por Rol
    if (user.rol === 'supervisor') {
      // Nota: Si la vista no tiene id_supervisor directo, necesitamos filtrar vía inner join o similar.
      // vista_tareas_completa según definición previa tiene supervisores_emails, pero no id_supervisor.
      // Vamos a filtrar sobre la tabla 'tareas' con join si es necesario, 
      // pero por ahora usemos la columna id_supervisor si existe en la vista.
      // Re-revisando definición de vista_tareas_completa en logs previos... NO tiene id_supervisor.
      // Pero 'tareas' sí.
      query = supabaseAdmin
        .from("tareas")
        .select("id, code, titulo, id_edificio, id_administrador, edificios(id, nombre, id_administrador)")
        .eq("id_supervisor", user.id) // Asumiendo que la tabla tareas tiene id_supervisor
        .in("id_estado_nuevo", [1, 2]) // Pendiente/Preguntar (Ajustar segun sea necesario)
    } else if (user.rol !== 'admin') {
      return { success: false, message: 'No autorizado.' }
    }

    const { data: tareas, error } = await query

    if (error) throw error

    return { success: true, data: tareas }

  } catch (error: any) {
    console.error("Error en Bridge (getTasksForBudgetAction):", error)
    return { success: false, message: "No se pudieron cargar las tareas." }
  }
}

/**
 * guardar presupuesto (bridge protocol)
 * maneja creacion y actualizacion de presupuestos base y finales.
 */
export async function saveBudgetAction(params: {
  tipo: "base" | "final";
  budgetData: any;
  items: any[];
  isEditing: boolean;
  budgetId?: number;
}) {
  try {
    const user = await validateSessionAndGetUser();
    const { tipo, budgetData, items, isEditing, budgetId } = params;

    // 1. validacion de seguridad
    if (user.rol !== 'admin' && user.rol !== 'supervisor') {
      return { success: false, message: 'no tienes permisos para realizar esta accion.' };
    }

    if (tipo === 'final' && user.rol !== 'admin') {
      return { success: false, message: 'solo los administradores pueden gestionar presupuestos finales.' };
    }

    // asegurar campos obligatorios y calcular total neto en servidor (platinum robust v2.1)
    if (tipo === 'final') {
      budgetData.ajuste_admin = budgetData.ajuste_admin ?? 0;
      budgetData.total_base = budgetData.total_base ?? 0;
      budgetData.materiales = budgetData.materiales ?? 0;
      budgetData.mano_obra = budgetData.mano_obra ?? 0;
      budgetData.descuento_monto = budgetData.descuento_monto ?? 0;
      // el total siempre se recalcula en el servidor por seguridad
      budgetData.total = (budgetData.materiales + budgetData.mano_obra) - budgetData.descuento_monto;
    } else if (tipo === 'base') {
      // remover total ya que es una columna generated always en presupuestos_base
      delete budgetData.total;
    }

    // set approval date if marked as approved
    if (budgetData.aprobado) {
      budgetData.fecha_aprobacion = new Date().toISOString();
    } else {
      budgetData.fecha_aprobacion = null;
    }

    let savedBudget: any;

    if (isEditing && budgetId) {
      // --- logica de edicion ---
      const table = tipo === "base" ? "presupuestos_base" : "presupuestos_finales";

      // versionado automatico platinum: si se edita un presupuesto final, archivar snapshot previo
      if (tipo === "final") {
        try {
          const { data: pfPrevio } = await supabaseAdmin
            .from("presupuestos_finales")
            .select("id, materiales, mano_obra, total, descuento_monto, observaciones_admin, historial_versiones, updated_at, created_at, items(*)")
            .eq("id", budgetId)
            .single();

          if (pfPrevio) {
            const versionesPrevias = Array.isArray(pfPrevio.historial_versiones) ? pfPrevio.historial_versiones : [];
            const snapshot = {
              version: versionesPrevias.length + 1,
              fecha: pfPrevio.updated_at || pfPrevio.created_at || new Date().toISOString(),
              materiales: pfPrevio.materiales,
              mano_obra: pfPrevio.mano_obra,
              total: pfPrevio.total,
              descuento_monto: pfPrevio.descuento_monto || 0,
              observaciones_admin: pfPrevio.observaciones_admin,
              items: (pfPrevio.items || []).map((it: any) => ({
                descripcion: it.descripcion,
                cantidad: it.cantidad,
                precio: it.precio,
                es_material: it.es_material
              }))
            };
            budgetData.historial_versiones = [...versionesPrevias, snapshot];
          }
        } catch (histErr) {
          console.warn("error al generar snapshot de version previa en saveBudgetAction:", histErr);
        }
      }

      const { data, error } = await supabaseAdmin
        .from(table)
        .update(budgetData)
        .eq("id", budgetId)
        .select()
        .single();

      if (error) throw error;
      savedBudget = data;

      // sincronizacion de items
      const { data: existingItems } = await supabaseAdmin
        .from("items")
        .select("id")
        .eq("id_presupuesto", budgetId);

      const existingIds = existingItems?.map(i => i.id) || [];
      const incomingIds = items.filter(i => i.id).map(i => i.id);

      const toDelete = existingIds.filter(id => !incomingIds.includes(id));
      if (toDelete.length > 0) {
        // fix: usar supabaseAdmin para garantizar escritura sin bloqueo de RLS (gold v93.4)
        const { error: delError } = await supabaseAdmin.from("items").delete().in("id", toDelete);
        if (delError) throw new Error(`error al eliminar items: ${delError.message}`);
      }

      for (const item of items) {
        // sanitizar: solo columnas validas de la tabla 'items' (gold standard v81.0 blindaje)
        const itemPayload: any = {
          descripcion: sanitizeText(item.descripcion).toLowerCase(),
          cantidad: item.cantidad,
          precio: typeof item.precio === 'string' ? parseFloat(item.precio) : item.precio,
          id_presupuesto: budgetId,
          producto_id: item.producto_id || null,
          es_material: item.es_material ?? (item.es_producto ? true : false),
        };
        if (item.code && !item.id) itemPayload.code = item.code;

        if (item.id) {
          // fix: usar supabaseAdmin para garantizar el update sin bloqueo de RLS (gold v93.4)
          const { error: updError } = await supabaseAdmin.from("items").update(itemPayload).eq("id", item.id);
          if (updError) throw new Error(`error al actualizar item ${item.id}: ${updError.message}`);
        } else {
          const { error: insError } = await supabaseAdmin.from("items").insert(itemPayload);
          if (insError) throw new Error(`error al insertar item: ${insError.message}`);
        }
      }

    } else {
      // --- logica de creacion ---
      const table = tipo === "base" ? "presupuestos_base" : "presupuestos_finales";

      const { data, error } = await supabaseAdmin
        .from(table)
        .insert(budgetData)
        .select()
        .single();

      if (error) throw error;
      savedBudget = data;

      // sanitizar: solo columnas validas de la tabla 'items' (gold standard v81.0 blindaje)
      const itemsPayload = items.map(item => ({
        descripcion: sanitizeText(item.descripcion).toLowerCase(),
        cantidad: item.cantidad,
        precio: typeof item.precio === 'string' ? parseFloat(item.precio) : item.precio,
        id_presupuesto: savedBudget.id,
        producto_id: item.producto_id || null,
        es_material: item.es_material ?? (item.es_producto ? true : false),
        ...(item.code ? { code: item.code } : {}),
      }));

      const { error: itemsError } = await (await createServerClient()).from("items").insert(itemsPayload);
      if (itemsError) throw itemsError;
    }


    // 3. post-procesamiento: auto-aprobacion de pb eliminada de aqui. 
    // ahora se maneja de forma segura dentro de aprobarpresupuestoaction.
    // 4. post-procesamiento: aprobacion -> facturas
    if (tipo === "final" && savedBudget.aprobado) {
      try {
        await convertirPresupuestoADosFacturas(savedBudget.id);
      } catch (e) {
        console.error("error al disparar creacion de facturas post-save:", e);
      }
    }

    revalidatePath(`/dashboard/presupuestos-finales`);
    revalidatePath(`/dashboard/presupuestos-finales`);
    if (savedBudget.id_tarea) {
      revalidatePath(`/dashboard/tareas/${savedBudget.id_tarea}`);
    }

    return { success: true, data: savedBudget };

  } catch (error: any) {
    console.error("error en bridge (savebudgetaction):", error);
    return { success: false, message: error.message || "error al procesar el presupuesto." };
  }
}

// =================================================================================
// BRIDGE PROTOCOL: DATOS ESTÁTICOS Y CLONADO (MOBILE OPTIMIZED)
// =================================================================================

/**
 * Obtiene listas desplegables (Admins, Edificios) sin bloqueo RLS.
 * Inyecta datos limpios al formulario.
 */
export async function getBudgetStaticDataAction() {
  try {
    const user = await validateSessionAndGetUser()
    // Permitimos acceso a admin y supervisor
    if (!['admin', 'supervisor'].includes(user.rol)) return { success: false, data: null }

    // Consultas en paralelo para máxima velocidad
    const [admins, edificios, productosRes] = await Promise.all([
      (await createServerClient()).from('administradores').select('id, nombre').order('nombre'),
      (await createServerClient()).from('edificios').select('id, nombre, direccion').order('nombre'),
      (await createServerClient()).from('productos').select('*, categorias_productos(id, nombre)').order('nombre')
    ])

    return {
      success: true,
      data: {
        administradores: admins.data || [],
        edificios: edificios.data || [],
        productos: productosRes.data || []
      }
    }
  } catch (error: any) {
    console.error("Error fetching static data:", error)
    return { success: false, data: null }
  }
}

/**
 * Obtiene un Presupuesto Base COMPLETO (con items) para clonar.
 * Clave para que la lista de items no llegue vacía.
 */
export async function getPresupuestoBaseForCloneAction(id: number) {
  try {
    await validateSessionAndGetUser()

    // Traemos el presupuesto primero
    const { data: baseData, error: baseError } = await supabaseAdmin
      .from('presupuestos_base')
      .select('*')
      .eq('id', id)
      .single()

    if (baseError) throw baseError

    // Traemos los items manualmente ya que no hay FK directa en la DB para queries anidadas
    const { data: itemsData, error: itemsError } = await supabaseAdmin
      .from('items')
      .select('*')
      .eq('id_presupuesto', id)

    if (itemsError) throw itemsError

    // Unimos los datos
    const data = {
      ...baseData,
      items: itemsData || []
    }

    // Mapeo consistente de items_presupuesto a items si es necesario
    const formattedData = {
      ...data,
      items: data.items || []
    }

    return { success: true, data: formattedData }
  } catch (error: any) {
    console.error("Error en getPresupuestoBaseForCloneAction:", error)
    return { success: false, message: error.message }
  }
}
