/**
 * Utilidades puras para extraer/ocultar telefonos y detectar fechas relativas
 * (hora Argentina GMT-3) desde mensajes de WhatsApp antes de llamar a Groq.
 */

export function normalizePhoneDigits(raw: string): string {
    const digits = (raw || "").replace(/\D/g, "")
    return digits.length > 10 ? digits.slice(-10) : digits
}

export interface RedactedPhoneEntry {
    placeholder: string // ej: "[TEL_1]"
    original: string    // ej: "11-3190-7946"
    normalized: string  // ultimos 10 digitos
}

export function extractPhonesFromMessage(message: string): string[] {
    if (!message) return []
    const matches = message.match(/(?:\+?54[\s-]?)?(?:9[\s-]?)?(?:11|15|\d{2,4})?[\s-]*\d{3,4}[\s-]*\d{4}/g) || []
    const seen = new Set<string>()
    const result: string[] = []
    for (const m of matches) {
        const cleaned = m.trim()
        const norm = normalizePhoneDigits(cleaned)
        if (norm.length >= 8 && !seen.has(norm)) {
            seen.add(norm)
            result.push(cleaned)
        }
    }
    return result
}

/**
 * Reemplaza todos los telefonos reales del mensaje por marcadores [TEL_1], [TEL_2]...
 * para NO enviar numeros telefonicos reales a Groq.
 */
export function redactPhonesForLLM(message: string): {
    redactedText: string
    phoneMap: RedactedPhoneEntry[]
} {
    if (!message) return { redactedText: "", phoneMap: [] }
    const regex = /(?:\+?54[\s-]?)?(?:9[\s-]?)?(?:11|15|\d{2,4})?[\s-]*\d{3,4}[\s-]*\d{4}/g
    const byNorm = new Map<string, RedactedPhoneEntry>()
    const phoneMap: RedactedPhoneEntry[] = []

    const redactedText = message.replace(regex, (match) => {
        const cleaned = match.trim()
        const norm = normalizePhoneDigits(cleaned)
        if (norm.length < 8) return match

        const existing = byNorm.get(norm)
        if (existing) return existing.placeholder

        const placeholder = `[TEL_${phoneMap.length + 1}]`
        const entry: RedactedPhoneEntry = { placeholder, original: cleaned, normalized: norm }
        byNorm.set(norm, entry)
        phoneMap.push(entry)
        return placeholder
    })

    return { redactedText, phoneMap }
}

/**
 * Restaura marcadores [TEL_1] -> numero real en cualquier string devuelto por Groq.
 */
export function restorePhones(value: string | null | undefined, phoneMap: RedactedPhoneEntry[]): string | null {
    if (value == null) return null
    let out = value
    for (const entry of phoneMap) {
        out = out.split(entry.placeholder).join(entry.original)
    }
    return out
}

const WEEKDAYS_ES: Record<string, number> = {
    domingo: 0,
    lunes: 1,
    martes: 2,
    miercoles: 3,
    miércoles: 3,
    jueves: 4,
    viernes: 5,
    sabado: 6,
    sábado: 6,
}

function toArgentinaDate(baseIso?: string | null): Date {
    if (baseIso && /^\d{4}-\d{2}-\d{2}$/.test(baseIso)) {
        const [y, m, d] = baseIso.split("-").map(Number)
        return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0)
    }
    const arStr = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Argentina/Buenos_Aires",
    })
    const [y, m, d] = arStr.split("-").map(Number)
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0)
}

function formatYMD(date: Date): string {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, "0")
    const d = String(date.getDate()).padStart(2, "0")
    return `${y}-${m}-${d}`
}

export interface FechaDetectada {
    texto: string
    fecha: string // YYYY-MM-DD
}

export function extractDatesFromMessage(message: string, messageDateIso?: string | null): FechaDetectada[] {
    if (!message) return []
    const base = toArgentinaDate(messageDateIso)
    const lower = message.toLowerCase()
    const out: FechaDetectada[] = []
    const seen = new Set<string>()

    const push = (texto: string, d: Date) => {
        const f = formatYMD(d)
        if (!seen.has(f)) {
            seen.add(f)
            out.push({ texto, fecha: f })
        }
    }

    if (/\bpasado\s+ma[ñn]ana\b/.test(lower)) {
        const d = new Date(base)
        d.setDate(d.getDate() + 2)
        push("pasado mañana", d)
    } else if (/\bma[ñn]ana\b/.test(lower)) {
        const d = new Date(base)
        d.setDate(d.getDate() + 1)
        push("mañana", d)
    }

    if (/\bhoy\b/.test(lower)) {
        push("hoy", new Date(base))
    }

    for (const [name, targetDay] of Object.entries(WEEKDAYS_ES)) {
        const re = new RegExp(`\\b${name}\\b`)
        if (re.test(lower)) {
            const d = new Date(base)
            let diff = (targetDay - d.getDay() + 7) % 7
            if (diff === 0) diff = 7
            d.setDate(d.getDate() + diff)
            push(name, d)
        }
    }

    const explicit = message.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g) || []
    for (const token of explicit) {
        const [dd, mm, yy] = token.split("/").map(Number)
        if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
            const year = yy ? (yy < 100 ? 2000 + yy : yy) : base.getFullYear()
            const d = new Date(year, mm - 1, dd, 12, 0, 0)
            push(token, d)
        }
    }

    return out
}
