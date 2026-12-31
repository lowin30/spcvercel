'use server'

import { revalidatePath } from "next/cache"
import { createServerClient } from "@/lib/supabase-server"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { validateSessionAndGetUser } from "@/lib/auth-bridge"

/**
 * Confirma el borrador editable llamando a la RPC todo-o-nada con LA SESION DEL USUARIO.
 * La RPC verifica auth.uid(), jwt_rol(), idempotencia y duplicados adentro.
 */
export async function confirmarBorradorTareaIAAction(params: {
    payload: Record<string, any>
    idempotencyKey: string
    usarComoEjemplo?: boolean
}) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, error: "No autorizado" }
        }

        const supabase = await createServerClient()
        const { data, error } = await supabase.rpc("crear_tarea_desde_borrador_ia", {
            p_payload: params.payload,
            p_idempotency_key: params.idempotencyKey,
        })

        if (error) {
            return { success: false, error: error.message }
        }

        if ((data?.status === "ok" || data?.status === "ya_creada") && params.usarComoEjemplo && user.rol === "admin") {
            await supabaseAdmin
                .from("ia_ejecuciones")
                .update({ usar_como_ejemplo: true })
                .eq("idempotency_key", params.idempotencyKey)
        }

        if (data?.status === "ok" || data?.status === "ya_creada") {
            revalidatePath("/dashboard/tareas")
            revalidatePath("/dashboard/agenda")
            revalidatePath("/dashboard/contactos")
            revalidatePath("/dashboard/edificios")
        }

        return { success: true, data }
    } catch (err: any) {
        console.error("[confirmarBorradorTareaIAAction]", err)
        return { success: false, error: err?.message || "Error inesperado al confirmar el borrador." }
    }
}

/**
 * Guarda un comentario de seguimiento o reclamo en una tarea existente
 * y cierra el borrador en ia_ejecuciones (con supabaseAdmin porque RLS de ia_ejecuciones es solo admin).
 */
export async function agregarComentarioDesdeIAAction(params: {
    tareaId: number
    comentario: string
    idempotencyKey: string
    confirmadoPayload: Record<string, any>
    usarComoEjemplo?: boolean
}) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, error: "No autorizado" }
        }

        if (!params.comentario.trim()) {
            return { success: false, error: "El comentario no puede estar vacío." }
        }

        const supabase = await createServerClient()
        const { error: commentError } = await supabase
            .from("comentarios")
            .insert({
                id_tarea: params.tareaId,
                id_usuario: user.id,
                contenido: params.comentario.trim(),
            })

        if (commentError) {
            return { success: false, error: commentError.message }
        }

        await supabaseAdmin
            .from("ia_ejecuciones")
            .update({
                estado: "confirmado",
                confirmado: params.confirmadoPayload,
                entidad_tipo: "comentario",
                entidad_id: String(params.tareaId),
                ...(params.usarComoEjemplo && user.rol === "admin" ? { usar_como_ejemplo: true } : {}),
            })
            .eq("idempotency_key", params.idempotencyKey)

        revalidatePath(`/dashboard/tareas/${params.tareaId}`)
        revalidatePath("/dashboard/tareas")
        return { success: true, tareaId: params.tareaId }
    } catch (err: any) {
        console.error("[agregarComentarioDesdeIAAction]", err)
        return { success: false, error: err?.message || "Error al guardar el comentario." }
    }
}

/**
 * Marca el borrador como descartado en ia_ejecuciones (con supabaseAdmin).
 */
export async function descartarBorradorIAAction(idempotencyKey: string) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, error: "No autorizado" }
        }

        const { error } = await supabaseAdmin
            .from("ia_ejecuciones")
            .update({ estado: "descartado" })
            .eq("idempotency_key", idempotencyKey)

        if (error) {
            return { success: false, error: error.message }
        }

        return { success: true }
    } catch (err: any) {
        return { success: false, error: err?.message }
    }
}

/**
 * Buscador manual de edificios para la tarjeta editable (Mejora 3).
 */
export async function buscarEdificiosIAAction(query: string) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, data: [] }
        }
        const term = (query || "").trim()
        if (term.length < 2) return { success: true, data: [] }

        const { data, error } = await supabaseAdmin.rpc("buscar_edificios_super_inteligente", {
            p_query: term,
            p_id_administrador: null,
            p_estado: null,
            p_limit: 8,
        })

        if (error) return { success: false, data: [] }
        return { success: true, data: data || [] }
    } catch {
        return { success: false, data: [] }
    }
}

/**
 * Lista administradores activos para el selector del modal global "Pegar mensaje".
 */
export async function listarAdministradoresParaIAAction() {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, data: [] as { id: string; nombre: string }[] }
        }
        const { data, error } = await supabaseAdmin
            .from("administradores")
            .select("id, nombre")
            .eq("estado", "activo")
            .order("nombre", { ascending: true })

        if (error) return { success: false, data: [] as { id: string; nombre: string }[] }
        return {
            success: true,
            data: (data || []).map((a: any) => ({ id: String(a.id), nombre: a.nombre })),
        }
    } catch {
        return { success: false, data: [] as { id: string; nombre: string }[] }
    }
}
