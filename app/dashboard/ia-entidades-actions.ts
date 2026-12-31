'use server'

import { revalidatePath } from "next/cache"
import { validateSessionAndGetUser } from "@/lib/auth-bridge"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { normalizePhoneDigits } from "@/lib/ai/tareas-parser"
import { geocodificarDireccionAR, haversineMeters, hasStreetNumber } from "@/lib/services/geocoding-ar"

function normPlain(s: string | null | undefined): string {
    return (s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

export interface EdificioDuplicado {
    id: number
    nombre: string
    direccion: string | null
    id_administrador: number | null
    administrador_nombre: string | null
    palabras_clave: string | null
    motivo: string
    distancia_m?: number | null
}

export interface ContactoDuplicado {
    id: number
    nombre: string
    nombreReal: string | null
    telefono: string | null
    id_padre: number | null
    edificio_nombre: string | null
    departamento: string | null
    relacion: string | null
    motivo: string
}

export async function revisarDuplicadosEdificioAction(params: {
    nombre: string
    direccion?: string | null
    id_administrador?: number | null
    excluir_id?: number | null
    latitud?: number | null
    longitud?: number | null
}): Promise<{ success: boolean; duplicados: EdificioDuplicado[]; error?: string }> {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, duplicados: [], error: "No autorizado" }
        }

        const nombreNorm = normPlain(params.nombre)
        const dirNorm = normPlain(params.direccion)
        const hasCoords =
            params.latitud != null &&
            params.longitud != null &&
            !Number.isNaN(Number(params.latitud)) &&
            !Number.isNaN(Number(params.longitud))

        if (nombreNorm.length < 3 && dirNorm.length < 3 && !hasCoords) {
            return { success: true, duplicados: [] }
        }

        const { data: eds, error } = await supabaseAdmin
            .from("edificios")
            .select("id, nombre, direccion, id_administrador, palabras_clave, latitud, longitud, administradores(nombre)")
            .order("id", { ascending: true })

        if (error) return { success: false, duplicados: [], error: error.message }

        const nameTokens = nombreNorm.split(" ").filter(t => t.length >= 4 && !/^(calle|avenida|avda|piso|depto)$/.test(t))
        const duplicados: EdificioDuplicado[] = []

        for (const e of eds || []) {
            if (params.excluir_id && Number(e.id) === Number(params.excluir_id)) continue
            const eNom = normPlain(e.nombre)
            const eDir = normPlain(e.direccion)
            const eKw = normPlain(e.palabras_clave)

            let distM: number | null = null
            if (hasCoords && e.latitud != null && e.longitud != null) {
                const d = haversineMeters(
                    Number(params.latitud),
                    Number(params.longitud),
                    Number(e.latitud),
                    Number(e.longitud)
                )
                if (!Number.isNaN(d)) distM = Math.round(d)
            }

            let motivo: string | null = null
            if (distM !== null && distM <= 40) {
                motivo = `cerca del pin (${distM} m)`
            } else if (nombreNorm && eNom === nombreNorm) {
                motivo = "mismo nombre exacto"
            } else if (dirNorm && eDir && eDir === dirNorm) {
                motivo = "misma direccion exacta"
            } else if (nameTokens.length > 0) {
                const matchTokens = nameTokens.filter(t => eNom.includes(t) || eDir.includes(t) || eKw.includes(t))
                const numTokens = nombreNorm.split(" ").filter(t => /^\d+$/.test(t))
                const matchNum = numTokens.length > 0 && numTokens.some(n => eNom.includes(n) || eDir.includes(n))
                if (matchTokens.length > 0 && (matchNum || numTokens.length === 0)) {
                    motivo = matchNum ? "calle y altura similares" : "nombre o palabra clave similar"
                }
            }

            if (motivo) {
                duplicados.push({
                    id: Number(e.id),
                    nombre: e.nombre,
                    direccion: e.direccion || null,
                    id_administrador: e.id_administrador ? Number(e.id_administrador) : null,
                    administrador_nombre: (e as any).administradores?.nombre || null,
                    palabras_clave: e.palabras_clave || null,
                    distancia_m: distM,
                    motivo: params.id_administrador && e.id_administrador && Number(e.id_administrador) !== Number(params.id_administrador)
                        ? `${motivo} (otro administrador)`
                        : motivo,
                })
            }
        }

        duplicados.sort((a, b) => (a.distancia_m ?? 999999) - (b.distancia_m ?? 999999))
        return { success: true, duplicados: duplicados.slice(0, 8) }
    } catch (err: any) {
        return { success: false, duplicados: [], error: err?.message || "Error revisando duplicados." }
    }
}

export async function geocodificarDireccionAction(rawAddress: string) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, results: [], error: "No autorizado" }
        }
        const clean = (rawAddress || "").trim()
        if (!hasStreetNumber(clean)) {
            return {
                success: false,
                faltaAltura: true,
                results: [],
                error: "Falta la altura exacta de la calle (ej: Av. Francisco Beiró 5293).",
            }
        }
        const geo = await geocodificarDireccionAR(clean)
        return { success: true, ...geo }
    } catch (err: any) {
        return { success: false, results: [], error: err?.message || "Error al geocodificar." }
    }
}

export async function crearEdificioConfirmadoAction(params: {
    nombre: string
    direccion?: string | null
    id_administrador?: number | null
    palabras_clave?: string | null
    mapa_url?: string | null
    latitud?: number | null
    longitud?: number | null
    notas?: string | null
    estado?: string
    confirmar_duplicado?: boolean
}): Promise<{
    success: boolean
    status?: "ok" | "duplicado"
    edificio?: any
    duplicados?: EdificioDuplicado[]
    error?: string
}> {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || user.rol !== "admin") {
            return { success: false, error: "Solo un administrador puede crear edificios nuevos." }
        }

        const nombre = (params.nombre || "").trim()
        if (nombre.length < 3) {
            return { success: false, error: "El nombre del edificio es obligatorio." }
        }

        // Siempre revisar duplicados antes de insertar
        if (!params.confirmar_duplicado) {
            const check = await revisarDuplicadosEdificioAction({
                nombre,
                direccion: params.direccion,
                id_administrador: params.id_administrador,
                latitud: params.latitud,
                longitud: params.longitud,
            })
            if (check.duplicados.length > 0) {
                return { success: true, status: "duplicado", duplicados: check.duplicados }
            }
        }

        const { data: edificio, error } = await supabaseAdmin
            .from("edificios")
            .insert({
                nombre,
                direccion: (params.direccion || "").trim() || nombre,
                id_administrador: params.id_administrador || null,
                palabras_clave: (params.palabras_clave || "").trim() || null,
                mapa_url: (params.mapa_url || "").trim() || null,
                latitud: params.latitud != null && !Number.isNaN(Number(params.latitud)) ? Number(params.latitud) : null,
                longitud: params.longitud != null && !Number.isNaN(Number(params.longitud)) ? Number(params.longitud) : null,
                notas: (params.notas || "").trim() || null,
                estado: params.estado || "activo",
            })
            .select("id, nombre, direccion, id_administrador, palabras_clave, latitud, longitud")
            .single()

        if (error) return { success: false, error: error.message }

        revalidatePath("/dashboard/edificios")
        revalidatePath("/dashboard/tareas/nueva")
        return { success: true, status: "ok", edificio }
    } catch (err: any) {
        return { success: false, error: err?.message || "Error al crear edificio." }
    }
}

export async function revisarDuplicadosContactoAction(params: {
    telefono?: string | null
    nombreReal?: string | null
    id_edificio?: number | null
    departamento?: string | null
}): Promise<{ success: boolean; duplicados: ContactoDuplicado[]; error?: string }> {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, duplicados: [], error: "No autorizado" }
        }

        const telNorm = normalizePhoneDigits(params.telefono || "")
        const nomNorm = normPlain(params.nombreReal)

        if (telNorm.length < 8 && nomNorm.length < 3) {
            return { success: true, duplicados: [] }
        }

        const { data: contactos, error } = await supabaseAdmin
            .from("contactos")
            .select("id, nombre, \"nombreReal\", telefono, id_padre, departamento, relacion")
            .order("id", { ascending: false })

        if (error) return { success: false, duplicados: [], error: error.message }

        const { data: eds } = await supabaseAdmin.from("edificios").select("id, nombre")
        const edMap = new Map<number, string>()
        for (const e of eds || []) edMap.set(Number(e.id), e.nombre)

        const duplicados: ContactoDuplicado[] = []
        for (const c of contactos || []) {
            const cTel = normalizePhoneDigits(c.telefono || "")
            const cNom = normPlain(c.nombreReal || c.nombre)
            let motivo: string | null = null

            if (telNorm.length >= 8 && cTel === telNorm) {
                if (params.id_edificio && Number(c.id_padre) === Number(params.id_edificio) && nomNorm && cNom === nomNorm) {
                    motivo = "mismo telefono, nombre y edificio"
                } else if (params.id_edificio && Number(c.id_padre) !== Number(params.id_edificio)) {
                    motivo = "mismo telefono en OTRO edificio"
                } else {
                    motivo = "mismo telefono registrado"
                }
            } else if (
                params.id_edificio &&
                Number(c.id_padre) === Number(params.id_edificio) &&
                nomNorm.length >= 4 &&
                cNom === nomNorm
            ) {
                motivo = "mismo nombre en este edificio"
            }

            if (motivo) {
                duplicados.push({
                    id: Number(c.id),
                    nombre: c.nombre,
                    nombreReal: c.nombreReal || null,
                    telefono: c.telefono || null,
                    id_padre: c.id_padre ? Number(c.id_padre) : null,
                    edificio_nombre: c.id_padre ? edMap.get(Number(c.id_padre)) || null : null,
                    departamento: c.departamento || null,
                    relacion: c.relacion || null,
                    motivo,
                })
            }
        }

        return { success: true, duplicados: duplicados.slice(0, 8) }
    } catch (err: any) {
        return { success: false, duplicados: [], error: err?.message || "Error revisando duplicados de contacto." }
    }
}

export async function crearContactoConfirmadoAction(params: {
    id_edificio: number
    departamento?: string | null
    nombreReal: string
    telefono?: string | null
    relacion?: string | null
    es_principal?: boolean
    notas?: string | null
    confirmar_duplicado?: boolean
}): Promise<{
    success: boolean
    status?: "ok" | "duplicado"
    contacto?: any
    duplicados?: ContactoDuplicado[]
    error?: string
}> {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return { success: false, error: "No autorizado" }
        }

        const nombreReal = (params.nombreReal || "").trim()
        if (nombreReal.length < 2) {
            return { success: false, error: "El nombre real del contacto es obligatorio." }
        }
        if (!params.id_edificio) {
            return { success: false, error: "Seleccioná un edificio antes de guardar." }
        }

        if (!params.confirmar_duplicado) {
            const check = await revisarDuplicadosContactoAction({
                telefono: params.telefono,
                nombreReal,
                id_edificio: params.id_edificio,
                departamento: params.departamento,
            })
            if (check.duplicados.length > 0) {
                return { success: true, status: "duplicado", duplicados: check.duplicados }
            }
        }

        const { data: ed } = await supabaseAdmin
            .from("edificios")
            .select("id, nombre")
            .eq("id", params.id_edificio)
            .single()

        if (!ed) return { success: false, error: "Edificio no encontrado." }

        const rel = (params.relacion || "").trim().toLowerCase() || null
        const esEncargado = rel ? /(^enc|encargad|porter)/.test(rel) : false
        const depCode = esEncargado
            ? "ENC"
            : ((params.departamento || "").trim().toUpperCase() || null)

        let depId: number | null = null
        if (depCode) {
            const { data: existingDep } = await supabaseAdmin
                .from("departamentos")
                .select("id")
                .eq("edificio_id", params.id_edificio)
                .ilike("codigo", depCode)
                .limit(1)
                .maybeSingle()

            if (existingDep?.id) {
                depId = Number(existingDep.id)
            } else {
                const { data: createdDep } = await supabaseAdmin
                    .from("departamentos")
                    .insert({
                        edificio_id: params.id_edificio,
                        codigo: depCode,
                        propietario: esEncargado ? nombreReal : null,
                    })
                    .select("id")
                    .single()
                if (createdDep?.id) depId = Number(createdDep.id)
            }
        }

        // Regla de nombre legible con espacios: edificio depto nombreReal relacion
        const nombreCompuesto = [ed.nombre, depCode, nombreReal, rel].filter(Boolean).join(" ")

        const { data: contacto, error } = await supabaseAdmin
            .from("contactos")
            .insert({
                nombre: nombreCompuesto,
                nombreReal,
                telefono: (params.telefono || "").trim() || null,
                tipo_padre: "edificio",
                id_padre: params.id_edificio,
                departamento: depCode,
                departamento_id: depId,
                relacion: rel,
                es_principal: Boolean(params.es_principal),
                notas: (params.notas || "").trim() || null,
                updated_at: new Date().toISOString(),
            })
            .select("id, nombre, \"nombreReal\", telefono, id_padre, departamento, departamento_id, relacion, es_principal")
            .single()

        if (error) return { success: false, error: error.message }

        revalidatePath("/dashboard/contactos")
        revalidatePath(`/dashboard/edificios/${params.id_edificio}`)
        revalidatePath("/dashboard/tareas/nueva")
        return { success: true, status: "ok", contacto }
    } catch (err: any) {
        return { success: false, error: err?.message || "Error al crear contacto." }
    }
}
