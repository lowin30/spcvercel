import { NextRequest, NextResponse } from "next/server"
import Groq from "groq-sdk"
import { z } from "zod"
import { validateSessionAndGetUser } from "@/lib/auth-bridge"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const maxDuration = 30

const GROQ_MODEL = "openai/gpt-oss-120b"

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
        const catalogoTexto = productos.map((p: any) => {
            catalogoMap.set(String(p.id), p)
            const cat = p.categorias_productos?.nombre || "Sin categoría"
            const kw = p.palabras_clave ? ` | claves: ${p.palabras_clave}` : ""
            const desc = p.descripcion ? ` | desc_base: ${p.descripcion.replace(/\s+/g, " ").trim()}` : ""
            const flagPrecio = !p.precio || p.precio <= 0 ? " | SIN_PRECIO" : ""
            return `- id: "${p.id}" | #${p.code} [${cat}] ${p.nombre}${kw}${desc}${flagPrecio}`
        }).join("\n")

        const systemPrompt = `${instruccionesLimpias ? `${instruccionesLimpias}\n\n` : ""}Sos un asistente técnico de presupuestos para mantenimiento de edificios en Argentina (SPC).
Tu tarea es armar un BORRADOR de ítems para un presupuesto final, a partir de las notas del usuario y el catálogo real.

REGLAS ESTRICTAS:
1. NUNCA inventes precios ni devuelvas precios numéricos. Tu código asigna el precio real después.
2. Si un trabajo coincide con un producto del catálogo, devolvé exactamente su "producto_id" (UUID literal del catálogo).
3. Si un trabajo NO coincide bien con ningún producto, o el producto tiene SIN_PRECIO, devolvé "producto_id": null y "requiere_cotizar": true.
4. No dupliques trabajos ni cobres material dos veces. Prestá atención a si las notas aclaran "(M.O)", "solo mano de obra" o "M.O y material".
5. Redactá "descripcion_redaccion" tomando SIEMPRE como base la "desc_base" real del producto elegido (si tiene), conservando su alcance y frases clave (ej: cantidad de manos, materiales incluidos, "total M.O y material", etc.). Solo sumale o adaptá los detalles puntuales de la tarea/PB (ej: sector afectado, retiro de material flojo por filtración, etc.). Únicamente redactá desde cero si "producto_id" es null ("a cotizar") o el producto no tiene "desc_base".
6. Si se informa departamento/unidad (ej: "5C"), agregalo ÚNICAMENTE al final de la descripción del PRIMER ítem (no lo repitas en los demás ítems).
6. Usá "es_material": false para servicios/mano de obra y true SOLO si el ítem es puramente compra/provisión de material separado.
7. En "preguntas", hacé preguntas cortas (0 a 3) SOLO si falta un dato que cambia el precio o alcance (ej: m² aproximados, si incluye pintura, etc.).
8. Devolvé únicamente JSON válido según el esquema.`

        const contexto = [
            parsedReq.data.titulo_tarea ? `Título de tarea: ${parsedReq.data.titulo_tarea}` : null,
            parsedReq.data.departamentos ? `Departamento/Unidad: ${parsedReq.data.departamentos}` : null,
            parsedReq.data.descripcion_tarea ? `Descripción de tarea: ${parsedReq.data.descripcion_tarea}` : null,
            parsedReq.data.nota_pb ? `Nota del presupuesto base (supervisor): ${parsedReq.data.nota_pb}` : null,
            `Notas del administrador:\n${parsedReq.data.notas}`,
        ].filter(Boolean).join("\n\n")

        const userPrompt = `${contexto}\n\nCATÁLOGO ACTIVO (${productos.length} productos):\n${catalogoTexto}`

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
            console.warn("[borrador-ia] Fallback a json_object:", schemaError?.message)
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
                motivo: aiItem.motivo,
            }
        })

        return NextResponse.json({
            success: true,
            model: modeloActivo,
            fuente_motor: usarMotorAgente ? "ia_agentes" : "respaldo",
            resumen: validated.data.resumen,
            preguntas: validated.data.preguntas,
            items: itemsEnriquecidos,
        })
    } catch (error: any) {
        console.error("[borrador-ia] Error:", error)
        return NextResponse.json(
            { error: error?.message || "Error generando el borrador con IA." },
            { status: 500 }
        )
    }
}
