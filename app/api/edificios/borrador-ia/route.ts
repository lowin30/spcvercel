import { NextRequest, NextResponse } from "next/server"
import Groq from "groq-sdk"
import { z } from "zod"
import { validateSessionAndGetUser } from "@/lib/auth-bridge"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const maxDuration = 20

const ReqSchema = z.object({
    mensaje: z.string().trim().min(5).max(2000),
})

const OutputSchema = z.object({
    direccion: z.string().nullable(),
    nombre: z.string().nullable(),
    palabras_clave: z.string().nullable(),
    administrador_nombre: z.string().nullable(),
    notas: z.string().nullable(),
})

export async function POST(req: NextRequest) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || !["admin", "supervisor"].includes(user.rol)) {
            return NextResponse.json({ error: "No autorizado" }, { status: 403 })
        }

        const parsed = ReqSchema.safeParse(await req.json())
        if (!parsed.success) {
            return NextResponse.json({ error: "Mensaje inválido" }, { status: 400 })
        }

        if (!process.env.GROQ_API_KEY) {
            return NextResponse.json({ success: false, error: "GROQ_API_KEY no configurada." }, { status: 500 })
        }

        const [agenteRes, adminsRes] = await Promise.all([
            supabaseAdmin
                .from("ia_agentes")
                .select("modelo, instrucciones")
                .eq("slug", "edificios")
                .maybeSingle(),
            supabaseAdmin
                .from("administradores")
                .select("id, nombre")
                .order("nombre"),
        ])

        const modelo = agenteRes.data?.modelo || "openai/gpt-oss-120b"
        const instrucciones = agenteRes.data?.instrucciones || "Extraé datos de edificio desde el mensaje."
        const adminsTxt = (adminsRes.data || []).map((a: any) => `${a.id}:${a.nombre}`).join(", ")

        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
        const completion = await groq.chat.completions.create({
            model: modelo,
            temperature: 0.1,
            messages: [
                {
                    role: "system",
                    content: `${instrucciones}
Devolve SOLO JSON valido con las claves:
{"direccion": string|null, "nombre": string|null, "palabras_clave": string|null, "administrador_nombre": string|null, "notas": string|null}
Reglas:
- Si no hay altura (numero de calle), igual devolve el nombre de calle en direccion.
- En notas pone horarios o indicaciones de acceso si el mensaje las menciona.
- Administradores conocidos: ${adminsTxt || "(ninguno)"}`,
                },
                { role: "user", content: parsed.data.mensaje },
            ],
            response_format: { type: "json_object" },
        })

        const raw = completion.choices[0]?.message?.content || "{}"
        const json = JSON.parse(raw.replace(/```json/gi, "").replace(/```/g, "").trim())
        const validated = OutputSchema.safeParse(json)
        if (!validated.success) {
            return NextResponse.json({ success: false, error: "Formato IA inválido." }, { status: 502 })
        }

        return NextResponse.json({ success: true, data: validated.data })
    } catch (err: any) {
        return NextResponse.json({ success: false, error: err?.message || "Error analizando mensaje." }, { status: 500 })
    }
}
