import { NextRequest, NextResponse } from "next/server"
import Groq from "groq-sdk"
import { z } from "zod"
import { validateSessionAndGetUser } from "@/lib/auth-bridge"
import { supabaseAdmin } from "@/lib/supabase-admin"
import {
    extractDatesFromMessage,
    normalizePhoneDigits,
    redactPhonesForLLM,
    restorePhones,
} from "@/lib/ai/tareas-parser"

export const maxDuration = 30

const RELACIONES_PERMITIDAS = [
    "propietario",
    "inquilino",
    "encargado",
    "encargado_suplente",
    "administrador",
    "contacto",
] as const

const AREA_COMUN_RE = /^(hall|local(\s+.*)?|terraza|fachada|palier|vereda|entrada|pb|planta\s+baja|azotea|sotano|sótano|escalera|ascensor(es)?|sala\s+de\s+maquinas|cochera(s)?|porteria|portería)$/i

const RequestSchema = z.object({
    mensaje: z.string().trim().min(3, "Pegá un mensaje del cliente").max(4000),
    id_administrador: z.number().int().positive().nullable().optional(),
    fecha_mensaje: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    es_examen: z.boolean().optional(),
})

const AIContactoSchema = z.object({
    nombreReal: z.string(),
    telefono: z.string().nullable(),
    relacion: z.enum(RELACIONES_PERMITIDAS).nullable(),
    departamento: z.string().nullable(),
    es_principal: z.boolean(),
})

const AIPedidoSchema = z.object({
    tipo: z.enum(["nuevo_pedido", "seguimiento_tarea", "reclamo", "no_es_pedido"]),
    id_edificio: z.number().int().positive().nullable(),
    edificio_ambiguo: z.boolean(),
    candidatos_edificio_ids: z.array(z.number().int().positive()),
    nuevo_edificio: z.object({
        nombre: z.string(),
        direccion: z.string(),
        palabras_clave: z.string().nullable(),
    }).nullable(),
    departamentos: z.array(z.object({
        codigo: z.string(),
        propietario: z.string().nullable(),
    })),
    contactos: z.array(AIContactoSchema),
    id_tarea_relacionada: z.number().int().positive().nullable(),
    titulo: z.string(),
    descripcion: z.string(),
    prioridad: z.enum(["baja", "media", "alta"]),
    fecha_visita: z.string().nullable(),
    comentario_sugerido: z.string().nullable(),
    preguntas: z.array(z.string()),
    motivo: z.string(),
})

const AIOutputSchema = z.object({
    pedidos: z.array(AIPedidoSchema).min(1),
})

const PEDIDO_SCHEMA = {
    type: "object",
    properties: {
        tipo: { type: "string", enum: ["nuevo_pedido", "seguimiento_tarea", "reclamo", "no_es_pedido"] },
        id_edificio: { type: ["integer", "null"] },
        edificio_ambiguo: { type: "boolean" },
        candidatos_edificio_ids: { type: "array", items: { type: "integer" } },
        nuevo_edificio: {
            anyOf: [
                {
                    type: "object",
                    properties: {
                        nombre: { type: "string" },
                        direccion: { type: "string" },
                        palabras_clave: { type: ["string", "null"] },
                    },
                    required: ["nombre", "direccion", "palabras_clave"],
                    additionalProperties: false,
                },
                { type: "null" },
            ],
        },
        departamentos: {
            type: "array",
            items: {
                type: "object",
                properties: {
                    codigo: { type: "string" },
                    propietario: { type: ["string", "null"] },
                },
                required: ["codigo", "propietario"],
                additionalProperties: false,
            },
        },
        contactos: {
            type: "array",
            items: {
                type: "object",
                properties: {
                    nombreReal: { type: "string" },
                    telefono: { type: ["string", "null"] },
                    relacion: { anyOf: [{ type: "string", enum: [...RELACIONES_PERMITIDAS] }, { type: "null" }] },
                    departamento: { type: ["string", "null"] },
                    es_principal: { type: "boolean" },
                },
                required: ["nombreReal", "telefono", "relacion", "departamento", "es_principal"],
                additionalProperties: false,
            },
        },
        id_tarea_relacionada: { type: ["integer", "null"] },
        titulo: { type: "string" },
        descripcion: { type: "string" },
        prioridad: { type: "string", enum: ["baja", "media", "alta"] },
        fecha_visita: { type: ["string", "null"] },
        comentario_sugerido: { type: ["string", "null"] },
        preguntas: { type: "array", items: { type: "string" } },
        motivo: { type: "string" },
    },
    required: [
        "tipo", "id_edificio", "edificio_ambiguo", "candidatos_edificio_ids",
        "nuevo_edificio", "departamentos", "contactos", "id_tarea_relacionada",
        "titulo", "descripcion", "prioridad", "fecha_visita",
        "comentario_sugerido", "preguntas", "motivo",
    ],
    additionalProperties: false,
}

const JSON_SCHEMA = {
    name: "borradores_tarea_spc",
    strict: true,
    schema: {
        type: "object",
        properties: {
            pedidos: { type: "array", items: PEDIDO_SCHEMA },
        },
        required: ["pedidos"],
        additionalProperties: false,
    },
}

function normCode(s: string | null | undefined): string {
    return (s || "").toLowerCase().replace(/[^a-z0-9]/g, "")
}

function normPlain(s: string | null | undefined): string {
    return (s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
}

const GENERIC_CONTACT_NAME_RE = /^(admin(\s+\d+)?|administrador(\s+\d+)?|contacto(\s+[\w*]+)?|propietari[oa](\s+[\w*]+)?|inquilin[oa](\s+[\w*]+)?|encargad[oa](\s+[\w*]+)?|porter[oa](\s+[\w*]+)?|suplente(\s+[\w*]+)?|vecin[oa](\s+[\w*]+)?|sin\s+nombre|n\/?a|desconocid[oa]|sr\.?|sra\.?|titular|usuario|due[nñ][oa])$/i

function isInvalidOrSenderContact(
    rawName: string | null | undefined,
    relacion: string | null | undefined,
    adminNombre: string | null | undefined
): boolean {
    const clean = (rawName || "").trim()
    if (!clean) return true
    const lettersOnly = clean.replace(/[^a-zA-ZÁÉÍÓÚáéíóúÑñ]/g, "")
    if (lettersOnly.length < 2) return true
    if (GENERIC_CONTACT_NAME_RE.test(normPlain(clean))) return true

    const adminNorm = normPlain(adminNombre)
    const nameNorm = normPlain(clean)
    if (adminNorm) {
        if (nameNorm === adminNorm) return true
        const adminFirst = adminNorm.split(" ")[0]
        if (relacion === "administrador" && (nameNorm === adminFirst || adminNorm.includes(nameNorm))) {
            return true
        }
    }
    return false
}

const CONTEXT_ONLY_PEDIDO_RE = /\b(debe\s+estar\s+trabajando|ya\s+est[aá]\s+trabajando|no\s+es\s+(un\s+)?pedido|solo\s+contexto|comentario\s+informativo)\b/i
const CONTEXT_CLAUSE_RE = /(?:debe|ya)\s+estar\s+trabajando\s+en\s+([^.,;\n]+)/gi
const RECLAMO_RE = /\b(se\s+descascar[oó]|descascar[oó]|apareci[oó]\s+de\s+nuevo|volvi[oó]\s+a\s+(salir|aparecer|filtrar|perder)|que\s+hicimos|donde\s+se\s+repar[oó]|ya\s+se\s+repar[oó]|reclamo|garant[ií]a)\b/i

function isBuildingInContextOnlyClause(
    edificioNombre: string | null | undefined,
    rawMessage: string
): boolean {
    if (!edificioNombre) return false
    const msgNorm = normPlain(rawMessage)
    const tokens = normPlain(edificioNombre)
        .split(/[^a-z0-9]+/)
        .filter(t => t.length >= 5 && !/^(calle|avenida|avda|piso|depto)$/.test(t))
    if (tokens.length === 0) return false

    const contextMatches = Array.from(rawMessage.matchAll(CONTEXT_CLAUSE_RE))
    if (contextMatches.length === 0) return false

    const matchedContextClause = contextMatches.some(m => {
        const clauseNorm = normPlain(m[1])
        return tokens.some(t => clauseNorm.includes(t) || clauseNorm.includes(t.slice(0, 6)))
    })
    if (!matchedContextClause) return false

    // Verificar que el edificio NO vuelva a mencionarse fuera de la frase de contexto
    const msgWithoutContext = normPlain(rawMessage.replace(CONTEXT_CLAUSE_RE, " "))
    const mentionedOutsideContext = tokens.some(t => msgWithoutContext.includes(t) || msgWithoutContext.includes(t.slice(0, 6)))
    return !mentionedOutsideContext
}

export async function POST(req: NextRequest) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return NextResponse.json({ error: "No autorizado" }, { status: 403 })
        }

        const body = await req.json()
        const parsed = RequestSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json(
                { error: parsed.error.issues[0]?.message || "Datos inválidos" },
                { status: 400 }
            )
        }

        const { mensaje, id_administrador, fecha_mensaje, es_examen } = parsed.data

        // 1. Ocultar telefonos reales ANTES de Groq + detectar fechas relativas (solo si hay fecha_mensaje)
        const { redactedText, phoneMap } = redactPhonesForLLM(mensaje)
        const validPlaceholders = new Set(phoneMap.map(p => p.placeholder))
        const tieneFechaRelativa = /\b(ma[ñn]ana|pasado\s+ma[ñn]ana|hoy|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b/i.test(mensaje)
        const fechasDetectadas = fecha_mensaje ? extractDatesFromMessage(mensaje, fecha_mensaje) : []
        const telNorms = phoneMap.map(p => p.normalized)
        const msgDiceEncargado = /\b(encargad[oa]|porter[oa]|suplente)\b/i.test(mensaje)

        // 2. Leer agente 'tareas' y catalogos via supabaseAdmin
        const [agenteRes, adminRes, edificiosRes, ejemplosRes, contactosRes] = await Promise.all([
            supabaseAdmin
                .from("ia_agentes")
                .select("slug, modelo, instrucciones, version")
                .eq("slug", "tareas")
                .maybeSingle(),
            id_administrador
                ? supabaseAdmin
                    .from("administradores")
                    .select("id, nombre")
                    .eq("id", id_administrador)
                    .maybeSingle()
                : Promise.resolve({ data: null as any }),
            (() => {
                let q = supabaseAdmin
                    .from("edificios")
                    .select("id, nombre, direccion, id_administrador, palabras_clave")
                    .order("nombre", { ascending: true })
                if (id_administrador) q = q.eq("id_administrador", id_administrador)
                return q
            })(),
            supabaseAdmin
                .from("v_ia_aprendizaje")
                .select("mensaje, confirmado")
                .eq("agente_slug", "tareas")
                .eq("usar_como_ejemplo", true)
                .order("created_at", { ascending: false })
                .limit(3),
            telNorms.length > 0
                ? supabaseAdmin
                    .from("contactos")
                    .select("id, id_padre, nombre, \"nombreReal\", telefono, departamento, relacion")
                    .not("telefono", "is", null)
                : Promise.resolve({ data: [] as any[] }),
        ])

        const agente = agenteRes.data
        const adminNombre: string | null = adminRes.data?.nombre || null
        const modelo = agente?.modelo || "openai/gpt-oss-120b"
        const instruccionesBase = agente?.instrucciones || ""

        const edificiosLista = edificiosRes.data || []

        // Coincidencias de telefono en TODOS los contactos (enmascaradas)
        const contactosExistentesMatch = (contactosRes.data || [])
            .map((c: any) => {
                const norm = normalizePhoneDigits(c.telefono || "")
                const entry = phoneMap.find(p => p.normalized === norm)
                return entry ? { ...c, _placeholder: entry.placeholder } : null
            })
            .filter(Boolean)

        // Punto 1: buscar antecedentes por edificios coincidentes en TODOS los estados
        const msgNorm = redactedText.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        const edIdsMatch = edificiosLista
            .filter((e: any) => {
                const nombreNorm = `${e.nombre} ${e.direccion || ""} ${e.palabras_clave || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                const tokens = nombreNorm.split(/[^a-z0-9]+/).filter(t => t.length >= 4 && !/^(calle|avenida|avda|piso|depto)$/.test(t))
                return tokens.some(t => msgNorm.includes(t) || (t.length >= 6 && msgNorm.includes(t.slice(0, 6))))
            })
            .map((e: any) => e.id)

        let antecedentes: any[] = []
        if (edIdsMatch.length > 0) {
            const { data: tData } = await supabaseAdmin
                .from("tareas")
                .select("id, code, titulo, id_edificio, finalizada, id_estado_nuevo, departamentos_tareas(departamentos(codigo))")
                .in("id_edificio", edIdsMatch.slice(0, 10))
                .order("id", { ascending: false })
                .limit(200)
            antecedentes = tData || []
        }

        const antecedentesMap = new Map<number, any>()
        for (const t of antecedentes) {
            antecedentesMap.set(Number(t.id), {
                ...t,
                _deps: (t.departamentos_tareas || []).map((dt: any) => normCode(dt.departamentos?.codigo)).filter(Boolean),
            })
        }

        // Detectar deptos mencionados en el mensaje para priorizar antecedentes en el prompt (cuidando TPM)
        const msgDepTokens = new Set<string>(
            Array.from(redactedText.matchAll(/\b(\d{1,2})\s*\*?\s*([a-zA-Z])\b/g)).map(m => `${m[1]}${m[2].toLowerCase()}`)
        )
        const antecedentesParaPrompt = [
            ...antecedentes.filter((t: any) => {
                const deps = (t.departamentos_tareas || []).map((dt: any) => normCode(dt.departamentos?.codigo))
                return deps.some((dc: string) => msgDepTokens.has(dc))
            }),
            ...antecedentes.filter((t: any) => {
                const deps = (t.departamentos_tareas || []).map((dt: any) => normCode(dt.departamentos?.codigo))
                return !deps.some((dc: string) => msgDepTokens.has(dc))
            }),
        ].slice(0, 20)

        const edificiosTexto = edificiosLista.map((e: any) => `${e.id}:${e.nombre}`).join(", ")
        const antecedentesTexto = antecedentesParaPrompt.length > 0
            ? antecedentesParaPrompt.map((t: any) => {
                const deps = (t.departamentos_tareas || []).map((dt: any) => dt.departamentos?.codigo).filter(Boolean).join(",")
                return `${t.id}(ed=${t.id_edificio},deps=[${deps}],est=${t.id_estado_nuevo ?? "?"},fin=${t.finalizada}): ${t.titulo}`
            }).join("\n")
            : "(ninguno)"

        const contactosTexto = contactosExistentesMatch.length > 0
            ? contactosExistentesMatch.map((c: any) =>
                `id=${c.id},ed=${c.id_padre},depto=${c.departamento || ""},${c.nombreReal || c.nombre},${c._placeholder}`
            ).join("\n")
            : "(ninguno)"

        const ejemplosTexto = (ejemplosRes.data || []).length > 0
            ? "\nEJEMPLOS:\n" + (ejemplosRes.data || []).map((ej: any, i: number) =>
                `${i + 1}) ${redactPhonesForLLM(ej.mensaje).redactedText} -> ${JSON.stringify(ej.confirmado)}`
            ).join("\n")
            : ""

        if (!process.env.GROQ_API_KEY) {
            return NextResponse.json(
                { success: false, fallbackManual: true, error: "GROQ_API_KEY no está configurada." },
                { status: 500 }
            )
        }

const systemPrompt = `Sos el Agente de Tareas de SPC (Argentina). ${instruccionesBase}

REGLAS:
1. Dos trabajos o dos edificios distintos = DOS elementos separados en "pedidos[]".
2. Frases de contexto sobre trabajo en curso ("debe estar trabajando en...", "alli le habia pasado hace unos dias...") NO generan un pedido separado.
3. Usar SOLO IDs de las listas (edificios y antecedentes). NUNCA inventar IDs.
4. Normalizar deptos ("5*C"->"5C"). Hall, local, terraza, fachada, vereda, PB NO son departamentos (dejar departamentos=[]).
5. Telefonos: usar SOLO marcadores reales de "Tels". Si "Tels" esta vacio, devolver telefono=null.
6. Contactos: NO crear contactos sin nombre real de persona (nada de "Admin N", "Contacto 2C", "Propietario", "Sin nombre"). El remitente (${adminNombre || "administrador"}) NO es contacto del edificio.
7. Relacion SOLO: propietario, inquilino, encargado, encargado_suplente, administrador, contacto o null. "encargado" SOLO si el mensaje dice encargado/portero/suplente.
8. Antecedentes: vincular id_tarea_relacionada SOLO si coincide edificio, mismo departamento (o ambos sin depto) Y mismo rubro/trabajo.
9. "se descascaro", "aparecio de nuevo", "que hicimos", "volvio a salir" -> tipo="reclamo".
10. Si falta el trabajo a realizar, preguntarlo. NUNCA preguntes la prioridad.
11. Prioridad interna: baja|media|alta (default media).${ejemplosTexto}`

        const userPrompt = `Fecha msg:${fecha_mensaje || "NO INFORMADA"} | Fechas:${JSON.stringify(fechasDetectadas)} | Tels:${JSON.stringify(phoneMap.map(p => p.placeholder))} | Admin:${id_administrador ?? "null"}
MSG: ${redactedText}
EDIFICIOS: ${edificiosTexto || "(ninguno)"}
ANTECEDENTES:\n${antecedentesTexto}
MATCH TEL:\n${contactosTexto}`

        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
        let rawContent = ""
        try {
            const completion = await groq.chat.completions.create({
                model: modelo,
                temperature: 0.1,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userPrompt },
                ],
                response_format: { type: "json_schema", json_schema: JSON_SCHEMA } as any,
            })
            rawContent = completion.choices[0]?.message?.content || ""
        } catch (schemaErr: any) {
            console.warn("[tareas/borrador-ia] Fallback json_object:", schemaErr?.message)
            const completion = await groq.chat.completions.create({
                model: modelo,
                temperature: 0.1,
                messages: [
                    { role: "system", content: systemPrompt + "\nJSON valido: {\"pedidos\":[...]}" },
                    { role: "user", content: userPrompt },
                ],
                response_format: { type: "json_object" },
            })
            rawContent = completion.choices[0]?.message?.content || ""
        }

        if (!rawContent) {
            return NextResponse.json(
                { success: false, fallbackManual: true, error: "La IA devolvió una respuesta vacía." },
                { status: 502 }
            )
        }

        const jsonParsed = JSON.parse(rawContent.replace(/```json/gi, "").replace(/```/g, "").trim())
        const validated = AIOutputSchema.safeParse(jsonParsed)
        if (!validated.success) {
            console.error("[tareas/borrador-ia] Schema invalido:", validated.error.issues)
            return NextResponse.json(
                { success: false, fallbackManual: true, error: "La respuesta de la IA no cumplió el formato esperado." },
                { status: 502 }
            )
        }

        // 3. Post-procesamiento deterministico en servidor
        const rawPedidos = validated.data.pedidos
        const filteredRawPedidos = rawPedidos.length > 1
            ? rawPedidos.filter(p => {
                if (p.tipo === "no_es_pedido") return false
                const txt = `${p.titulo} ${p.motivo}`
                if (CONTEXT_ONLY_PEDIDO_RE.test(txt)) return false
                const edObj = edificiosLista.find((e: any) => e.id === p.id_edificio)
                if (isBuildingInContextOnlyClause(edObj?.nombre, mensaje)) return false
                return true
            })
            : rawPedidos
        const pedidosAProcesar = filteredRawPedidos.length > 0 ? filteredRawPedidos : rawPedidos

        const pedidosFinal = []
        for (const p of pedidosAProcesar) {
            // Punto 5: Hall/local/areas comunes NO crean departamento
            const departamentosLimpios = p.departamentos.filter(d => {
                const code = (d.codigo || "").trim()
                return code !== "" && !AREA_COMUN_RE.test(code)
            })
            const depCodesNorm = departamentosLimpios.map(d => normCode(d.codigo))

            // Punto 1, 3 y 4: sin nombres genericos ni remitente; telefono solo marcador real; encargado solo si el mensaje lo dice
            const contactosLimpios = p.contactos
                .map(c => {
                    const telVal = c.telefono && validPlaceholders.has(c.telefono)
                        ? restorePhones(c.telefono, phoneMap)
                        : null
                    let rel = c.relacion
                    if ((rel === "encargado" || rel === "encargado_suplente") && !msgDiceEncargado) {
                        rel = null
                    }
                    const depRaw = (c.departamento || "").trim()
                    const depLimpio = rel === "encargado" || rel === "encargado_suplente"
                        ? "ENC"
                        : (depRaw && !AREA_COMUN_RE.test(depRaw) ? depRaw.toUpperCase() : null)
                    return { ...c, telefono: telVal, relacion: rel, departamento: depLimpio }
                })
                .filter(c => !isInvalidOrSenderContact(c.nombreReal, c.relacion, adminNombre))

            // Punto 4: detectar reclamo deterministico por pedido
            let tipoFinal = p.tipo
            const pedidoTexto = `${p.titulo} ${p.descripcion} ${p.comentario_sugerido || ""}`
            if (
                tipoFinal !== "no_es_pedido" &&
                (RECLAMO_RE.test(pedidoTexto) || (pedidosAProcesar.length === 1 && RECLAMO_RE.test(mensaje)))
            ) {
                tipoFinal = "reclamo"
            }

            // Punto 2: no permitir vincular tarea de otro edificio o de otro depto
            let idTareaValida: number | null = p.id_tarea_relacionada
            if (idTareaValida != null) {
                const ant = antecedentesMap.get(idTareaValida)
                if (!ant) {
                    idTareaValida = null
                } else if (p.id_edificio != null && Number(ant.id_edificio) !== Number(p.id_edificio)) {
                    idTareaValida = null
                } else if (depCodesNorm.length > 0 && ant._deps.length > 0 && !depCodesNorm.some((dc: string) => ant._deps.includes(dc))) {
                    idTareaValida = null
                }
            }

            // Antecedentes exactos por edificio + depto (TODOS, sin truncar a 5)
            const antecedentesDepto = antecedentes
                .filter(t => {
                    if (p.id_edificio != null && Number(t.id_edificio) !== Number(p.id_edificio)) return false
                    const tDeps = (t.departamentos_tareas || []).map((dt: any) => normCode(dt.departamentos?.codigo)).filter(Boolean)
                    if (depCodesNorm.length > 0) {
                        return depCodesNorm.some(dc => tDeps.includes(dc))
                    }
                    return tDeps.length === 0
                })
                .map(t => ({
                    id: t.id,
                    code: t.code,
                    titulo: t.titulo,
                    id_estado_nuevo: t.id_estado_nuevo,
                    finalizada: t.finalizada,
                }))

            // Punto 6 y 7: quitar preguntas de prioridad; fecha relativa sin fecha_mensaje -> null + pregunta
            const preguntasLimpias = p.preguntas.filter(q => !/prioridad/i.test(q))
            let fechaVisita = p.fecha_visita
            if (tieneFechaRelativa && !fecha_mensaje) {
                fechaVisita = null
                if (!preguntasLimpias.some(q => /fecha/i.test(q))) {
                    preguntasLimpias.push("¿De qué fecha es el mensaje para calcular el día de visita?")
                }
            } else if (fechasDetectadas.length > 0 && !fechaVisita) {
                fechaVisita = fechasDetectadas[0].fecha
            }

            const restored = {
                ...p,
                tipo: tipoFinal,
                departamentos: departamentosLimpios,
                contactos: contactosLimpios,
                id_tarea_relacionada: idTareaValida,
                titulo: restorePhones(p.titulo, phoneMap) || "",
                descripcion: restorePhones(p.descripcion, phoneMap) || "",
                comentario_sugerido: restorePhones(p.comentario_sugerido, phoneMap),
                fecha_visita: fechaVisita,
                preguntas: preguntasLimpias,
            }

            const key = crypto.randomUUID()
            const { error: execErr } = await supabaseAdmin
                .from("ia_ejecuciones")
                .insert({
                    agente_slug: "tareas",
                    agente_version: agente?.version || 1,
                    id_usuario: user.id,
                    id_administrador_contexto: id_administrador || null,
                    mensaje,
                    propuesta: restored,
                    estado: "borrador",
                    idempotency_key: key,
                    es_examen: Boolean(es_examen),
                })

            if (execErr) {
                console.error("[tareas/borrador-ia] Error guardando ia_ejecuciones:", execErr)
            }

            pedidosFinal.push({
                idempotency_key: key,
                propuesta: restored,
                antecedentes: antecedentesDepto,
                edificiosCandidatos: edificiosLista.filter((e: any) =>
                    restored.candidatos_edificio_ids.includes(e.id) || e.id === restored.id_edificio
                ),
            })
        }

        return NextResponse.json({
            success: true,
            pedidos: pedidosFinal,
            meta: {
                telefonosOcultados: phoneMap.length,
                fechasDetectadas,
                contactosExistentesMatch: contactosExistentesMatch.map(({ _placeholder, ...rest }: any) => rest),
            },
        })
    } catch (error: any) {
        console.error("[tareas/borrador-ia] Error:", error)
        return NextResponse.json(
            {
                success: false,
                fallbackManual: true,
                error: error?.message || "No se pudo analizar el mensaje con IA.",
            },
            { status: 500 }
        )
    }
}
