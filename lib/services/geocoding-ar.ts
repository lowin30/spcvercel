export interface GeocodeCandidate {
    nombreSugerido: string
    direccion: string
    latitud: number
    longitud: number
    mapa_url: string
    localidad?: string
    provincia?: string
    fuente: "georef" | "nominatim"
    atribucion: string
}

const GEOCODE_CACHE = new Map<string, { ts: number; results: GeocodeCandidate[] }>()
const CACHE_TTL_MS = 1000 * 60 * 60 * 6 // 6 horas

let lastNominatimCallMs = 0

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

export function haversineMeters(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
): number {
    const R = 6371000
    const toRad = (deg: number) => (deg * Math.PI) / 180
    const dLat = toRad(lat2 - lat1)
    const dLon = toRad(lon2 - lon1)
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) *
            Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) *
            Math.sin(dLon / 2)
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function hasStreetNumber(input: string): boolean {
    return /\b\d{1,5}\b/.test((input || "").trim())
}

export function buildGoogleMapsPinUrl(lat: number, lon: number): string {
    return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(7)},${lon.toFixed(7)}`
}

async function fetchGeoref(query: string, provincia: string): Promise<GeocodeCandidate[]> {
    const url = new URL("https://apis.datos.gob.ar/georef/api/direcciones")
    url.searchParams.set("direccion", query)
    url.searchParams.set("provincia", provincia)
    url.searchParams.set("max", "5")
    url.searchParams.set("campos", "nomenclatura,ubicacion,localidad_censal,provincia,departamento")

    const res = await fetch(url.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
    })
    if (!res.ok) return []
    const json = await res.json()
    const items = Array.isArray(json?.direcciones) ? json.direcciones : []

    return items
        .filter((d: any) => d?.ubicacion?.lat != null && d?.ubicacion?.lon != null)
        .map((d: any) => {
            const lat = Number(d.ubicacion.lat)
            const lon = Number(d.ubicacion.lon)
            const nom = String(d.nomenclatura || query).trim()
            const shortDir = nom.split(",")[0]?.trim() || nom
            return {
                nombreSugerido: shortDir,
                direccion: nom,
                latitud: lat,
                longitud: lon,
                mapa_url: buildGoogleMapsPinUrl(lat, lon),
                localidad: d.localidad_censal?.nombre || d.departamento?.nombre || undefined,
                provincia: d.provincia?.nombre || provincia,
                fuente: "georef" as const,
                atribucion: "Georef — Datos Argentina",
            }
        })
}

async function fetchNominatim(query: string): Promise<GeocodeCandidate[]> {
    // Respetar estrictamente maximo 1 req/seg
    const now = Date.now()
    const elapsed = now - lastNominatimCallMs
    if (elapsed < 1050) {
        await sleep(1050 - elapsed)
    }
    lastNominatimCallMs = Date.now()

    const url = new URL("https://nominatim.openstreetmap.org/search")
    url.searchParams.set("format", "json")
    url.searchParams.set("limit", "5")
    url.searchParams.set("countrycodes", "ar")
    url.searchParams.set("q", /buenos\s+aires|caba|gba/i.test(query) ? query : `${query}, Buenos Aires, Argentina`)

    const res = await fetch(url.toString(), {
        headers: {
            Accept: "application/json",
            "User-Agent": "SPC-GestionObras/1.0 (https://spcvercel.vercel.app)",
        },
        signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return []
    const items = await res.json()
    if (!Array.isArray(items)) return []

    return items
        .filter((d: any) => d?.lat != null && d?.lon != null)
        .map((d: any) => {
            const lat = Number(d.lat)
            const lon = Number(d.lon)
            const display = String(d.display_name || query).trim()
            const shortDir = display.split(",").slice(0, 2).join(" ").trim() || query
            return {
                nombreSugerido: shortDir,
                direccion: display,
                latitud: lat,
                longitud: lon,
                mapa_url: buildGoogleMapsPinUrl(lat, lon),
                fuente: "nominatim" as const,
                atribucion: "© OpenStreetMap contributors",
            }
        })
}

export async function geocodificarDireccionAR(rawAddress: string): Promise<{
    results: GeocodeCandidate[]
    fuente: "georef" | "nominatim" | "ninguna"
    atribucion: string | null
    error?: string
}> {
    const clean = (rawAddress || "").trim()
    if (clean.length < 4) {
        return { results: [], fuente: "ninguna", atribucion: null, error: "Dirección demasiado corta." }
    }

    const cacheKey = clean.toLowerCase().replace(/\s+/g, " ")
    const cached = GEOCODE_CACHE.get(cacheKey)
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
        return {
            results: cached.results,
            fuente: cached.results[0]?.fuente || "ninguna",
            atribucion: cached.results[0]?.atribucion || null,
        }
    }

    try {
        // 1. Georef (CABA primero, luego Provincia de Buenos Aires / GBA)
        const [caba, pba] = await Promise.all([
            fetchGeoref(clean, "Ciudad Autónoma de Buenos Aires").catch(() => []),
            fetchGeoref(clean, "Buenos Aires").catch(() => []),
        ])
        const georefResults = [...caba, ...pba].slice(0, 5)
        if (georefResults.length > 0) {
            GEOCODE_CACHE.set(cacheKey, { ts: Date.now(), results: georefResults })
            return {
                results: georefResults,
                fuente: "georef",
                atribucion: "Georef — Datos Argentina",
            }
        }

        // 2. Respaldo Nominatim (max 1/seg, User-Agent propio, atribucion OSM)
        const nomResults = await fetchNominatim(clean).catch(() => [])
        if (nomResults.length > 0) {
            GEOCODE_CACHE.set(cacheKey, { ts: Date.now(), results: nomResults })
            return {
                results: nomResults,
                fuente: "nominatim",
                atribucion: "© OpenStreetMap contributors",
            }
        }

        return { results: [], fuente: "ninguna", atribucion: null }
    } catch (err: any) {
        return {
            results: [],
            fuente: "ninguna",
            atribucion: null,
            error: err?.message || "No se pudo geocodificar la dirección.",
        }
    }
}
