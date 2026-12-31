import { NextRequest, NextResponse } from "next/server"
import Groq from "groq-sdk"
import { z } from "zod"
import { validateSessionAndGetUser } from "@/lib/auth-bridge"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const maxDuration = 30

const GROQ_MODEL = "openai/gpt-oss-120b"
const MAX_CANDIDATES = 15
const MAX_ESTIMATED_INPUT_TOKENS = 5200

const STOPWORDS = new Set([
    "para", "con", "por", "una", "uno", "unos", "unas", "del", "las", "los", "que",
    "como", "mas", "pero", "sin", "sobre", "entre", "desde", "hasta", "todo", "toda",
    "este", "esta", "esto", "ese", "esa", "hay", "ver", "hacer", "realizar", "trabajo",
    "trabajos", "dpto", "depto", "departamento", "edificio", "piso", "tarea", "nota",
])

function normalizeText(s: string | null | undefined): string {
    return (s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9ñ\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function tokenizeQuery(s: string): string[] {
    return Array.from(
        new Set(
            normalizeText(s)
                .split(" ")
                .filter(t => t.length >= 3 && !STOPWORDS.has(t))
        )
    )
}

function estimateTokens(text: string): number {
    // Estimacion conservadora para español + JSON/UUIDs
    return Math.ceil(text.length / 3.0)
}

function extractPendingVariables(text: string): string[] {
    const matches = (text || "").match(/\{[^}]+\}/g) || []
    return Array.from(new Set(matches))
}

function isMaterialCategory(p: any): boolean {
    const cat = normalizeText(p.categorias_productos?.nombre)
    return cat === "materiales" || cat === "material"
}

function scoreProduct(p: any, tokens: string[], fullQueryNorm: string): number {
    const nom = normalizeText(p.nombre)
    const kw = normalizeText(p.palabras_clave)
    const desc = normalizeText(p.descripcion)
    const cat = normalizeText(p.categorias_productos?.nombre)

    let score = 0
    if (tokens.length === 0) return score

    for (const t of tokens) {
        const stem = t.length >= 5 ? t.slice(0, 5) : t
        if (nom.includes(t)) score += 6
        else if (nom.includes(stem)) score += 4

        if (kw.includes(t)) score += 5
        else if (kw.includes(stem)) score += 3

        if (cat.includes(t)) score += 4
        else if (cat.includes(stem)) score += 2

        if (desc.includes(t)) score += 2
        else if (desc.includes(stem)) score += 1
    }

    // Bonus por coincidencia de frase corta del nombre
    if (nom.length >= 6 && fullQueryNorm.includes(nom)) score += 8
    return score
}

function preselectCandidates(productos: any[], queryText: string): any[] {
    const tokens = tokenizeQuery(queryText)
    const fullNorm = normalizeText(queryText)

    const materiales = productos.filter(isMaterialCategory)
    const noMateriales = productos
        .filter(p => !isMaterialCategory(p))
        .map(p => ({ p, score: scoreProduct(p, tokens, fullNorm) }))
        .sort((a, b) => b.score - a.score || (a.p.code || 0) - (b.p.code || 0))

    const targetServicios = Math.max(1, MAX_CANDIDATES - materiales.length)
    const topServicios = noMateriales.slice(0, targetServicios).map(x => x.p)

    return [...topServicios, ...materiales]
}

function formatCatalogLine(p: any): string {
    const cat = p.categorias_productos?.nombre || "Sin categoría"
    const kw = p.palabras_clave ? ` | claves: ${p.palabras_clave}` : ""
    const desc = p.descripcion ? ` | desc_base: ${p.descripcion.replace(/\s+/g, " ").trim()}` : ""
    const flagPrecio = !p.precio || p.precio <= 0 ? " | SIN_PRECIO" : ""
    return `- id: "${p.id}" | #${p.code} [${cat}] ${p.nombre}${kw}${desc}${flagPrecio}`
}

const RequestSchema = z.object({
    notas: z.string().trim().min(3, "Escribí o pegá notas del trabajo").max(4000),
    titulo_tarea: z.string().optional().nullable(),
    descripcion_tarea: z.string().optional().nullable(),
    nota_pb: z.string().optional().nullable(),
    departamentos: z.string().optional().nullable(),
})

const AIItemSchema = z.object({
    producto_id: z.string().nullable(),
    descripcion_redaccion: z.string().min(1),
    cantidad: z.number().finite().positive(),
    es_material: z.boolean(),
    requiere_cotizar: z.boolean(),
    motivo: z.string(),
})

const AIResponseSchema = z.object({
    resumen: z.string(),
    items: z.array(AIItemSchema),
    preguntas: z.array(z.string()),
})

const JSON_SCHEMA = {
    name: "borrador_presupuesto_spc",
    strict: true,
    schema: {
        type: "object",
        properties: {
            resumen: { type: "string" },
            items: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        producto_id: { type: ["string", "null"] },
                        descripcion_redaccion: { type: "string" },
                        cantidad: { type: "number" },
                        es_material: { type: "boolean" },
                        requiere_cotizar: { type: "boolean" },
                        motivo: { type: "string" },
                    },
                    required: [
                        "producto_id",
                        "descripcion_redaccion",
                        "cantidad",
                        "es_material",
                        "requiere_cotizar",
                        "motivo",
                    ],
                    additionalProperties: false,
                },
            },
            preguntas: {
                type: "array",
                items: { type: "string" },
            },
        },
        required: ["resumen", "items", "preguntas"],
        additionalProperties: false,
    },
}

export async function POST(req: NextRequest) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || user.rol !== "admin") {
            return NextResponse.json({ error: "No autorizado" }, { status: 403 })
        }

        if (!process.env.GROQ_API_KEY) {
            return NextResponse.json({ error: "GROQ_API_KEY no está configurada en el servidor." }, { status: 500 })
        }

        const body = await req.json()
        const parsedReq = RequestSchema.safeParse(body)
        if (!parsedReq.success) {
            return NextResponse.json(
                { error: parsedReq.error.issues[0]?.message || "Datos inválidos" },
                { status: 400 }
            )
        }

        // Leer configuracion del motor ia_agentes (si esta apagado, se usa el flujo actual como respaldo)
        const [{ data: agenteRow }, { data: productos, error: prodError }] = await Promise.all([
            supabaseAdmin
                .from("ia_agentes")
                .select("modelo, instrucciones, activo")
                .eq("slug", "presupuestos")
                .maybeSingle(),
            supabaseAdmin
                .from("productos")
                .select("id, code, nombre, descripcion, palabras_clave, precio, origen_precio, categorias_productos(nombre)")
                .eq("activo", true)
                .order("code", { ascending: true }),
        ])

        const usarMotorAgente = Boolean(agenteRow?.activo)
        const modeloActivo = usarMotorAgente && agenteRow?.modelo ? agenteRow.modelo : GROQ_MODEL
        const instruccionesLimpias = usarMotorAgente && agenteRow?.instrucciones
            ? agenteRow.instrucciones
                .replace(/\{[^}]+\}/g, "")
                .replace(/BORRADOR\s*\([^)]*\)\.?/gi, "")
                .trim()
            : ""

        if (prodError || !productos) {
            console.error("[borrador-ia] Error cargando productos:", prodError)
            return NextResponse.json({ error: "No se pudo leer el catálogo de productos." }, { status: 500 })
        }

        const catalogoMap = new Map<string, any>()
        for (const p of productos) {
            catalogoMap.set(String(p.id), p)
        }

        const contexto = [
            parsedReq.data.titulo_tarea ? `Título de tarea: ${parsedReq.data.titulo_tarea}` : null,
            parsedReq.data.departamentos ? `Departamento/Unidad: ${parsedReq.data.departamentos}` : null,
            parsedReq.data.descripcion_tarea ? `Descripción de tarea: ${parsedReq.data.descripcion_tarea}` : null,
            parsedReq.data.nota_pb ? `Nota del presupuesto base (supervisor): ${parsedReq.data.nota_pb}` : null,
            `Notas del administrador:\n${parsedReq.data.notas}`,
        ].filter(Boolean).join("\n\n")

        // 1. Preseleccionar ~15 candidatos por nombre, descripcion, palabras_clave + siempre Materiales
        const queryParaScore = [
            parsedReq.data.notas,
            parsedReq.data.titulo_tarea || "",
            parsedReq.data.descripcion_tarea || "",
            parsedReq.data.nota_pb || "",
        ].join(" ")

        let candidatos = preselectCandidates(productos, queryParaScore)

        const systemPrompt = `${instruccionesLimpias ? `${instruccionesLimpias}\n\n` : ""}Sos un asistente técnico de presupuestos para mantenimiento de edificios en Argentina (SPC).
Tu tarea es armar un BORRADOR de ítems para un presupuesto final, a partir de las notas del usuario y los productos candidatos.

REGLAS ESTRICTAS:
1. NUNCA inventes precios ni devuelvas precios numéricos. El servidor asigna el precio real desde productos.
2. Si un trabajo coincide con un producto candidato, devolvé exactamente su "producto_id" (UUID literal).
3. Si un trabajo NO coincide bien con ningún candidato, o el candidato tiene SIN_PRECIO, devolvé "producto_id": null y "requiere_cotizar": true.
4. No dupliques trabajos ni cobres material dos veces. Prestá atención a "(M.O)", "solo mano de obra" o "M.O y material".
5. Redactá "descripcion_redaccion" tomando SIEMPRE como base la "desc_base" real completa del producto elegido (si tiene), conservando alcance, manos y materiales.
6. Si "desc_base" tiene variables entre llaves (ej: {ubicacion}, {cantidad}, {medidas}, {incluye}), completalas con los datos reales de la tarea/notas. Si un dato no figura en el texto, reemplazalo por redacción natural (o preguntalo en "preguntas"), NUNCA dejes llaves {variable} sin completar salvo que sea imposible inferir el dato.
7. Si se informa departamento/unidad (ej: "5C"), agregalo ÚNICAMENTE al final de la descripción del PRIMER ítem (no lo repitas en los demás ítems).
8. Usá "es_material": false para servicios/mano de obra y true SOLO si el ítem es puramente compra/provisión de material separado.
9. En "preguntas", hacé preguntas cortas (0 a 3) SOLO si falta un dato que cambia el precio o alcance.
10. Devolvé únicamente JSON válido según el esquema.`

        // 2. Medir tokens estimados antes de enviar y recortar candidatos (preservando Materiales) para quedar holgado bajo 8000 TPM
        let catalogoTexto = ""
        let userPrompt = ""
        let estimatedInputTokens = 0

        const buildPrompt = (list: any[]) => {
            const catTxt = list.map(formatCatalogLine).join("\n")
            const uPrompt = `${contexto}\n\nPRODUCTOS CANDIDATOS (${list.length} de ${productos.length} activos, con descripción completa):\n${catTxt}`
            const tokens = estimateTokens(systemPrompt) + estimateTokens(uPrompt) + 500 // margen schema
            return { catTxt, uPrompt, tokens }
        }

        while (candidatos.length > 1) {
            const built = buildPrompt(candidatos)
            catalogoTexto = built.catTxt
            userPrompt = built.uPrompt
            estimatedInputTokens = built.tokens
            if (estimatedInputTokens <= MAX_ESTIMATED_INPUT_TOKENS) break

            // Recortar el ultimo candidato que NO sea de categoria Materiales
            const idxDrop = [...candidatos].reverse().findIndex(p => !isMaterialCategory(p))
            if (idxDrop === -1) {
                candidatos = candidatos.slice(0, -1)
            } else {
                const realIdx = candidatos.length - 1 - idxDrop
                candidatos.splice(realIdx, 1)
            }
        }
        if (!userPrompt) {
            const built = buildPrompt(candidatos)
            catalogoTexto = built.catTxt
            userPrompt = built.uPrompt
            estimatedInputTokens = built.tokens
        }

        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })

        let rawContent = ""
        try {
            const completion = await groq.chat.completions.create({
                model: modeloActivo,
                temperature: 0.1,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userPrompt },
                ],
                response_format: {
                    type: "json_schema",
                    json_schema: JSON_SCHEMA,
                } as any,
            })
            rawContent = completion.choices[0]?.message?.content || ""
        } catch (schemaError: any) {
            const errMsg = String(schemaError?.message || "")
            const status = Number(schemaError?.status || 0)
            if (status === 413 || status === 429 || /\b(413|429)\b|rate_limit|tokens per minute|too large/i.test(errMsg)) {
                return NextResponse.json({
                    success: false,
                    fallbackManual: true,
                    rateLimited: true,
                    error: "La IA alcanzó el límite temporal de tokens o el pedido es muy grande. Esperá unos segundos o seguí cargando los ítems a mano.",
                })
            }
            console.warn("[borrador-ia] Fallback a json_object:", errMsg)
            try {
                const completion = await groq.chat.completions.create({
                    model: modeloActivo,
                    temperature: 0.1,
                    messages: [
                        { role: "system", content: systemPrompt + "\nFormato JSON exacto: {\"resumen\": string, \"items\": [{\"producto_id\": string|null, \"descripcion_redaccion\": string, \"cantidad\": number, \"es_material\": boolean, \"requiere_cotizar\": boolean, \"motivo\": string}], \"preguntas\": string[]}" },
                        { role: "user", content: userPrompt },
                    ],
                    response_format: { type: "json_object" },
                })
                rawContent = completion.choices[0]?.message?.content || ""
            } catch (fbErr: any) {
                const fbMsg = String(fbErr?.message || "")
                const fbStatus = Number(fbErr?.status || 0)
                if (fbStatus === 413 || fbStatus === 429 || /\b(413|429)\b|rate_limit|tokens per minute|too large/i.test(fbMsg)) {
                    return NextResponse.json({
                        success: false,
                        fallbackManual: true,
                        rateLimited: true,
                        error: "La IA alcanzó el límite temporal de tokens o el pedido es muy grande. Esperá unos segundos o seguí cargando los ítems a mano.",
                    })
                }
                throw fbErr
            }
        }

        if (!rawContent) {
            return NextResponse.json({ error: "La IA devolvió una respuesta vacía." }, { status: 502 })
        }

        let jsonParsed: any
        try {
            jsonParsed = JSON.parse(rawContent)
        } catch {
            const cleaned = rawContent.replace(/```json/gi, "").replace(/```/g, "").trim()
            jsonParsed = JSON.parse(cleaned)
        }

        const validated = AIResponseSchema.safeParse(jsonParsed)
        if (!validated.success) {
            console.error("[borrador-ia] Schema inválido:", validated.error.issues)
            return NextResponse.json({ error: "La respuesta de la IA no cumplió el formato esperado." }, { status: 502 })
        }

        // Cruzar cada producto_id contra el catálogo real en servidor (la IA nunca fija precios)
        const deptoLabel = (parsedReq.data.departamentos || "").trim()
        const itemsEnriquecidos = validated.data.items.map((aiItem, idx) => {
            const prod = aiItem.producto_id ? catalogoMap.get(aiItem.producto_id) : null
            const precioReal = prod ? Math.round(Number(prod.precio) || 0) : 0
            const sinPrecio = !prod || precioReal <= 0
            let descripcionFinal = aiItem.descripcion_redaccion.trim()

            // Garantizar que el departamento figure al final del primer ítem
            if (idx === 0 && deptoLabel) {
                const escaped = deptoLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
                const yaLoIncluyeAlFinal = new RegExp(`\\b${escaped}\\b\\)?\\.?$`, "i").test(descripcionFinal)
                if (!yaLoIncluyeAlFinal) {
                    descripcionFinal = `${descripcionFinal.replace(/\.$/, "")}. Dpto ${deptoLabel}`
                }
            }

            const variablesPendientes = extractPendingVariables(descripcionFinal)

            return {
                descripcion: descripcionFinal,
                cantidad: Math.max(1, Math.round(aiItem.cantidad)),
                precio: sinPrecio ? 0 : precioReal,
                es_material: aiItem.es_material,
                producto_id: prod ? String(prod.id) : null,
                producto_code: prod ? prod.code : null,
                producto_nombre: prod ? prod.nombre : null,
                origen_precio: prod ? (prod.origen_precio || "manual") : null,
                requiere_cotizar: aiItem.requiere_cotizar || sinPrecio,
                variables_pendientes: variablesPendientes,
                motivo: aiItem.motivo,
            }
        })

        return NextResponse.json({
            success: true,
            model: modeloActivo,
            fuente_motor: usarMotorAgente ? "ia_agentes" : "respaldo",
            candidatos_enviados: candidatos.length,
            tokens_estimados_entrada: estimatedInputTokens,
            resumen: validated.data.resumen,
            preguntas: validated.data.preguntas,
            items: itemsEnriquecidos,
        })
    } catch (error: any) {
        const errMsg = String(error?.message || "")
        const status = Number(error?.status || 0)
        if (status === 413 || status === 429 || /\b(413|429)\b|rate_limit|tokens per minute|too large/i.test(errMsg)) {
            return NextResponse.json({
                success: false,
                fallbackManual: true,
                rateLimited: true,
                error: "La IA alcanzó el límite temporal de tokens o el pedido es muy grande. Esperá unos segundos o seguí cargando los ítems a mano.",
            })
        }
        console.error("[borrador-ia] Error:", error)
        return NextResponse.json(
            {
                success: false,
                fallbackManual: true,
                error: error?.message || "Error generando el borrador con IA. Podés seguir cargando los ítems a mano.",
            },
            { status: 500 }
        )
    }
}
