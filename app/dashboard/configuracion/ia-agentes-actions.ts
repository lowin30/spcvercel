'use server'

import { revalidatePath } from "next/cache"
import { validateSessionAndGetUser } from "@/lib/auth-bridge"
import { supabaseAdmin } from "@/lib/supabase-admin"

function normPlain(s: string | null | undefined): string {
    return (s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

export async function listarAgentesYEjecucionesAction() {
    const user = await validateSessionAndGetUser()
    if (!user || user.rol !== "admin") {
        return { success: false, error: "Solo administradores.", agentes: [], ejecuciones: [] }
    }

    const [agRes, ejRes] = await Promise.all([
        supabaseAdmin
            .from("ia_agentes")
            .select("id, slug, nombre, modelo, instrucciones, activo, version, historial, updated_at")
            .order("slug", { ascending: true }),
        supabaseAdmin
            .from("ia_ejecuciones")
            .select("id, agente_slug, agente_version, mensaje, propuesta, confirmado, estado, usar_como_ejemplo, es_examen, entidad_tipo, entidad_id, created_at")
            .order("created_at", { ascending: false })
            .limit(40),
    ])

    if (agRes.error) {
        return { success: false, error: agRes.error.message, agentes: [], ejecuciones: [] }
    }

    return {
        success: true,
        agentes: agRes.data || [],
        ejecuciones: ejRes.data || [],
    }
}

export async function actualizarAgenteIAAction(params: {
    slug: string
    instrucciones: string
    modelo: string
    activo: boolean
}) {
    const user = await validateSessionAndGetUser()
    if (!user || user.rol !== "admin") {
        return { success: false, error: "Solo administradores." }
    }

    const instrucciones = (params.instrucciones || "").trim()
    if (instrucciones.length < 10) {
        return { success: false, error: "Las instrucciones son demasiado cortas." }
    }

    const { data, error } = await supabaseAdmin
        .from("ia_agentes")
        .update({
            instrucciones,
            modelo: (params.modelo || "openai/gpt-oss-120b").trim(),
            activo: Boolean(params.activo),
            updated_at: new Date().toISOString(),
        })
        .eq("slug", params.slug)
        .select("id, slug, nombre, modelo, instrucciones, activo, version, historial, updated_at")
        .single()

    if (error) return { success: false, error: error.message }

    revalidatePath("/dashboard/configuracion")
    return { success: true, agente: data }
}

export async function restaurarVersionAgenteAction(params: {
    slug: string
    version: number
}) {
    const user = await validateSessionAndGetUser()
    if (!user || user.rol !== "admin") {
        return { success: false, error: "Solo administradores." }
    }

    const { data: current, error: readErr } = await supabaseAdmin
        .from("ia_agentes")
        .select("slug, historial")
        .eq("slug", params.slug)
        .single()

    if (readErr || !current) {
        return { success: false, error: readErr?.message || "Agente no encontrado." }
    }

    const hist = Array.isArray(current.historial) ? current.historial : []
    const entry = hist.find((h: any) => Number(h.version) === Number(params.version))
    if (!entry || !entry.instrucciones) {
        return { success: false, error: `No se encontró la versión ${params.version} en el historial.` }
    }

    const { data, error } = await supabaseAdmin
        .from("ia_agentes")
        .update({
            instrucciones: entry.instrucciones,
            ...(entry.modelo ? { modelo: entry.modelo } : {}),
            updated_at: new Date().toISOString(),
        })
        .eq("slug", params.slug)
        .select("id, slug, nombre, modelo, instrucciones, activo, version, historial, updated_at")
        .single()

    if (error) return { success: false, error: error.message }

    revalidatePath("/dashboard/configuracion")
    return { success: true, agente: data }
}

export async function toggleUsarComoEjemploAction(params: {
    id: string
    usar_como_ejemplo: boolean
}) {
    const user = await validateSessionAndGetUser()
    if (!user || user.rol !== "admin") {
        return { success: false, error: "Solo administradores." }
    }

    const { error } = await supabaseAdmin
        .from("ia_ejecuciones")
        .update({ usar_como_ejemplo: Boolean(params.usar_como_ejemplo) })
        .eq("id", params.id)

    if (error) return { success: false, error: error.message }

    revalidatePath("/dashboard/configuracion")
    return { success: true }
}

/**
 * Guarda un apodo en edificios.palabras_clave SOLO si no coincide con otro edificio.
 */
export async function guardarApodoEdificioAction(params: {
    id_edificio: number
    apodo: string
}) {
    const user = await validateSessionAndGetUser()
    if (!user || user.rol !== "admin") {
        return { success: false, error: "Solo administradores pueden guardar apodos de edificios." }
    }

    const apodoClean = (params.apodo || "").trim()
    const apodoNorm = normPlain(apodoClean)
    if (apodoNorm.length < 3) {
        return { success: false, error: "El apodo debe tener al menos 3 caracteres." }
    }

    const { data: allEds, error: readErr } = await supabaseAdmin
        .from("edificios")
        .select("id, nombre, direccion, palabras_clave")

    if (readErr || !allEds) {
        return { success: false, error: readErr?.message || "Error leyendo edificios." }
    }

    const target = allEds.find(e => Number(e.id) === Number(params.id_edificio))
    if (!target) {
        return { success: false, error: "Edificio no encontrado." }
    }

    // Verificar que el apodo NO coincida con NINGUN otro edificio
    const conflictos = allEds.filter(e => {
        if (Number(e.id) === Number(params.id_edificio)) return false
        const nom = normPlain(e.nombre)
        const dir = normPlain(e.direccion)
        const kws = (e.palabras_clave || "")
            .split(",")
            .map((k: string) => normPlain(k))
            .filter(Boolean)
        return (
            nom === apodoNorm ||
            dir === apodoNorm ||
            kws.includes(apodoNorm) ||
            (apodoNorm.length >= 5 && (nom.includes(apodoNorm) || dir.includes(apodoNorm)))
        )
    })

    if (conflictos.length > 0) {
        return {
            success: false,
            error: `El apodo "${apodoClean}" coincide con otro edificio: ${conflictos.map(c => `#${c.id} ${c.nombre}`).join(", ")}.`,
            conflictos: conflictos.map(c => ({ id: c.id, nombre: c.nombre })),
        }
    }

    const existentes = (target.palabras_clave || "")
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)

    if (existentes.some((s: string) => normPlain(s) === apodoNorm)) {
        return { success: true, palabras_clave: target.palabras_clave, yaExistia: true }
    }

    const nuevoValor = [...existentes, apodoClean].join(", ")
    const { error: updErr } = await supabaseAdmin
        .from("edificios")
        .update({ palabras_clave: nuevoValor })
        .eq("id", params.id_edificio)

    if (updErr) return { success: false, error: updErr.message }

    revalidatePath("/dashboard/edificios")
    revalidatePath(`/dashboard/edificios/${params.id_edificio}`)
    return { success: true, palabras_clave: nuevoValor }
}
