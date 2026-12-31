"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    AlertTriangle,
    Building2,
    Check,
    ExternalLink,
    Loader2,
    MapPin,
    Search,
    Sparkles,
} from "lucide-react"
import { toast } from "sonner"
import { resolveMapUrlAction } from "@/app/actions/google-actions"
import {
    crearEdificioConfirmadoAction,
    geocodificarDireccionAction,
    revisarDuplicadosEdificioAction,
    type EdificioDuplicado,
} from "@/app/dashboard/ia-entidades-actions"
import type { GeocodeCandidate } from "@/lib/services/geocoding-ar"

interface BuildingSmartCreateProps {
    administradores: { id: number | string; nombre: string }[]
}

const MAPS_URL_RE = /(https?:\/\/(?:www\.)?(?:google\.com\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)[^\s]+)/i

function looksLikeMessage(text: string): boolean {
    const clean = text.trim()
    const words = clean.split(/\s+/).length
    if (words >= 8) return true
    if (/\b(hola|buen|buenas|necesito|admin|consorcio|entrar|lateral|encargado|nuevo|agregar|pasar|mensaje|whatsapp)\b/i.test(clean)) {
        return true
    }
    return false
}

function hasHeight(text: string): boolean {
    return /\b\d{1,5}\b/.test(text.trim())
}

export function BuildingSmartCreate({ administradores }: BuildingSmartCreateProps) {
    const router = useRouter()
    const [entrada, setEntrada] = useState("")
    const [loading, setLoading] = useState(false)
    const [statusNote, setStatusNote] = useState<string | null>(null)
    const [atribucion, setAtribucion] = useState<string | null>(null)
    const [fuenteActual, setFuenteActual] = useState<"georef" | "nominatim" | "google" | null>(null)
    const [candidatosGeo, setCandidatosGeo] = useState<GeocodeCandidate[]>([])

    // Formulario unico editable
    const [nombre, setNombre] = useState("")
    const [direccion, setDireccion] = useState("")
    const [palabrasClave, setPalabrasClave] = useState("")
    const [idAdmin, setIdAdmin] = useState<string>("")
    const [mapaUrl, setMapaUrl] = useState("")
    const [latitud, setLatitud] = useState<string>("")
    const [longitud, setLongitud] = useState<string>("")
    const [notas, setNotas] = useState("")

    // Control de duplicados
    const [checkingDup, setCheckingDup] = useState(false)
    const [dupChecked, setDupChecked] = useState(false)
    const [duplicados, setDuplicados] = useState<EdificioDuplicado[]>([])
    const [saving, setSaving] = useState(false)

    const correrDuplicados = async (params: {
        nombreVal: string
        dirVal: string
        adminVal: string
        latVal?: string
        lngVal?: string
    }) => {
        setCheckingDup(true)
        const latNum = params.latVal ? Number(params.latVal) : null
        const lngNum = params.lngVal ? Number(params.lngVal) : null
        const res = await revisarDuplicadosEdificioAction({
            nombre: params.nombreVal,
            direccion: params.dirVal || null,
            id_administrador: params.adminVal ? Number(params.adminVal) : null,
            latitud: latNum != null && !Number.isNaN(latNum) ? latNum : null,
            longitud: lngNum != null && !Number.isNaN(lngNum) ? lngNum : null,
        })
        setCheckingDup(false)
        setDupChecked(true)
        if (res.success) {
            setDuplicados(res.duplicados)
            if (res.duplicados.length > 0) {
                toast.warning(`Se encontraron ${res.duplicados.length} edificio(s) parecido(s) o cercano(s).`)
            }
        }
        return res.duplicados || []
    }

    const aplicarCandidatoGeo = async (cand: GeocodeCandidate, extra?: { adminId?: string; nom?: string }) => {
        const nomFinal = extra?.nom || cand.nombreSugerido
        setNombre(nomFinal)
        setDireccion(cand.direccion)
        setLatitud(cand.latitud.toFixed(7))
        setLongitud(cand.longitud.toFixed(7))
        setMapaUrl(cand.mapa_url)
        setAtribucion(cand.atribucion)
        setFuenteActual(cand.fuente)
        setCandidatosGeo([])
        setStatusNote(
            cand.fuente === "georef"
                ? "ubicación estimada, abrí el mapa para confirmar (Georef AR)."
                : "Ubicación encontrada vía OpenStreetMap Nominatim. Abrí el mapa para confirmar."
        )
        await correrDuplicados({
            nombreVal: nomFinal,
            dirVal: cand.direccion,
            adminVal: extra?.adminId ?? idAdmin,
            latVal: String(cand.latitud),
            lngVal: String(cand.longitud),
        })
    }

    const handleBuscar = async () => {
        const raw = entrada.trim()
        if (raw.length < 3) {
            toast.error("Escribí una dirección, pegá un mensaje o un link de Google Maps.")
            return
        }

        setLoading(true)
        setStatusNote(null)
        setAtribucion(null)
        setFuenteActual(null)
        setCandidatosGeo([])
        setDupChecked(false)
        setDuplicados([])

        try {
            // Prioridad 1: si hay link de Google Maps (solo o dentro de un mensaje), usar resolveMapUrlAction
            const mapMatch = raw.match(MAPS_URL_RE)
            if (mapMatch) {
                const res = await resolveMapUrlAction(mapMatch[1])
                if (!res.success || !res.data) {
                    setStatusNote("No se pudo leer el link de Google Maps. Podés completar los campos manualmente abajo.")
                    toast.error(res.error || "No se pudo resolver el link.")
                    return
                }
                const { address, name, lat, lng } = res.data
                const nomFinal = name || address || ""
                setNombre(nomFinal)
                setDireccion(address || "")
                setMapaUrl(mapMatch[1])
                setLatitud(lat != null ? String(lat) : "")
                setLongitud(lng != null ? String(lng) : "")
                setAtribucion("Google Maps (enlace pegado)")
                setFuenteActual("google")
                setStatusNote("Pin resuelto desde Google Maps (priorizado). Revisá duplicados y confirmá para guardar.")
                await correrDuplicados({
                    nombreVal: nomFinal,
                    dirVal: address || "",
                    adminVal: idAdmin,
                    latVal: lat != null ? String(lat) : undefined,
                    lngVal: lng != null ? String(lng) : undefined,
                })
                return
            }

            // Caso 2: Mensaje -> Groq SOLO para separar datos
            let dirParaBuscar = raw
            let adminDetectadoId = idAdmin
            let nombreExtraido = ""
            if (looksLikeMessage(raw)) {
                const aiRes = await fetch("/api/edificios/borrador-ia", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ mensaje: raw }),
                })
                const aiJson = await aiRes.json()
                if (aiRes.ok && aiJson.success && aiJson.data) {
                    const d = aiJson.data
                    if (d.direccion) dirParaBuscar = d.direccion
                    if (d.nombre) {
                        nombreExtraido = d.nombre
                        setNombre(d.nombre)
                    }
                    if (d.palabras_clave) setPalabrasClave(d.palabras_clave)
                    if (d.notas) setNotas(d.notas)
                    if (d.administrador_nombre) {
                        const match = administradores.find(a =>
                            a.nombre.toLowerCase().includes(String(d.administrador_nombre).toLowerCase()) ||
                            String(d.administrador_nombre).toLowerCase().includes(a.nombre.toLowerCase().split(" ")[0])
                        )
                        if (match) {
                            adminDetectadoId = String(match.id)
                            setIdAdmin(adminDetectadoId)
                        }
                    }
                } else {
                    setStatusNote("La IA no pudo separar el mensaje. Podés completar la dirección abajo manualmente.")
                    return
                }
            }

            // Sin altura -> pedirla antes de geocodificar
            if (!hasHeight(dirParaBuscar)) {
                setDireccion(dirParaBuscar)
                setNombre(nombreExtraido || dirParaBuscar)
                setStatusNote("Falta la altura exacta de la calle (ej: Billinghurst 2465). Agregala y volvé a buscar.")
                await correrDuplicados({
                    nombreVal: nombreExtraido || dirParaBuscar,
                    dirVal: dirParaBuscar,
                    adminVal: adminDetectadoId,
                })
                return
            }

            // Caso 3: Geocodificar en servidor (Georef CABA/GBA -> respaldo Nominatim)
            const geo = await geocodificarDireccionAction(dirParaBuscar)
            if (!geo.success) {
                setDireccion(dirParaBuscar)
                setNombre(nombreExtraido || dirParaBuscar)
                setStatusNote(geo.error || "Buscador no disponible. Completá los campos manualmente.")
                await correrDuplicados({
                    nombreVal: nombreExtraido || dirParaBuscar,
                    dirVal: dirParaBuscar,
                    adminVal: adminDetectadoId,
                })
                return
            }

            const results: GeocodeCandidate[] = (geo as any).results || []
            if (results.length === 0) {
                setDireccion(dirParaBuscar)
                setNombre(nombreExtraido || dirParaBuscar)
                setStatusNote("No se encontraron coincidencias en el mapa. Podés cargar los datos manualmente.")
                await correrDuplicados({
                    nombreVal: nombreExtraido || dirParaBuscar,
                    dirVal: dirParaBuscar,
                    adminVal: adminDetectadoId,
                })
                return
            }

            if (results.length === 1) {
                await aplicarCandidatoGeo(results[0], {
                    adminId: adminDetectadoId,
                    nom: nombreExtraido || results[0].nombreSugerido,
                })
            } else {
                setCandidatosGeo(results)
                setAtribucion((geo as any).atribucion || null)
                const esGeoref = (geo as any).fuente === "georef"
                setFuenteActual(esGeoref ? "georef" : "nominatim")
                setStatusNote(
                    esGeoref
                        ? `Encontramos ${results.length} coincidencias (ubicación estimada, abrí el mapa). Elegí cuál corresponde:`
                        : `Encontramos ${results.length} coincidencias. Elegí cuál corresponde:`
                )
                setDireccion(dirParaBuscar)
                setNombre(nombreExtraido || dirParaBuscar)
            }
        } catch (err: any) {
            setStatusNote(`Error de búsqueda (${err?.message || "red"}). Completá manualmente abajo.`)
        } finally {
            setLoading(false)
        }
    }

    const handleGuardar = async (confirmarDuplicado: boolean) => {
        if (nombre.trim().length < 3) {
            toast.error("El nombre del edificio es obligatorio.")
            return
        }
        setSaving(true)
        const res = await crearEdificioConfirmadoAction({
            nombre: nombre.trim(),
            direccion: direccion.trim() || nombre.trim(),
            palabras_clave: palabrasClave.trim() || null,
            id_administrador: idAdmin ? Number(idAdmin) : null,
            mapa_url: mapaUrl.trim() || null,
            latitud: latitud ? Number(latitud) : null,
            longitud: longitud ? Number(longitud) : null,
            notas: notas.trim() || null,
            confirmar_duplicado: confirmarDuplicado,
        })
        setSaving(false)

        if (!res.success) {
            toast.error(res.error || "No se pudo crear el edificio.")
            return
        }
        if (res.status === "duplicado") {
            setDupChecked(true)
            setDuplicados(res.duplicados || [])
            toast.warning("Revisá los duplicados detectados antes de confirmar.")
            return
        }
        if (res.edificio) {
            toast.success(`Edificio "${res.edificio.nombre}" creado (#${res.edificio.id}).`)
            router.push(`/dashboard/edificios/${res.edificio.id}`)
            router.refresh()
        }
    }

    return (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 sm:p-4 space-y-3 max-w-2xl mx-auto">
            {/* Caja unica: direccion, mensaje o link */}
            <div className="space-y-1.5">
                <Label htmlFor="smart-edificio-input" className="text-xs font-bold flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    pegar direccion, mensaje o link de google maps
                </Label>
                <Textarea
                    id="smart-edificio-input"
                    rows={2}
                    value={entrada}
                    onChange={(e) => setEntrada(e.target.value)}
                    placeholder="Ej: Av. Francisco Beiró 5293  |  o mensaje de WhatsApp  |  o link de Google Maps"
                    className="text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-900/60"
                />
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        onClick={handleBuscar}
                        disabled={loading || entrada.trim().length < 3}
                        className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                        {loading ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Search className="h-3.5 w-3.5 mr-1.5" />}
                        buscar y completar
                    </Button>
                    {atribucion && (
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            fuente: {atribucion}
                        </span>
                    )}
                    {fuenteActual === "georef" && (
                        <Badge variant="outline" className="text-[10px] border-amber-400 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30">
                            ubicación estimada, abrí el mapa
                        </Badge>
                    )}
                </div>
                {statusNote && (
                    <p className="text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-900 rounded px-2.5 py-1.5">
                        {statusNote}
                    </p>
                )}
            </div>

            {/* Selector si hay varias coincidencias */}
            {candidatosGeo.length > 1 && (
                <div className="rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 space-y-1.5">
                    <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                        elegí la ubicacion exacta ({candidatosGeo.length})
                    </p>
                    <div className="space-y-1">
                        {candidatosGeo.map((c, idx) => (
                            <button
                                key={`${c.latitud}-${c.longitud}-${idx}`}
                                type="button"
                                onClick={() => aplicarCandidatoGeo(c)}
                                className="w-full text-left rounded border border-indigo-200/80 dark:border-indigo-900 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs hover:bg-indigo-50 dark:hover:bg-indigo-950/60 flex items-center justify-between gap-2"
                            >
                                <span className="min-w-0 truncate">{c.direccion}</span>
                                <Badge variant="outline" className="text-[10px] shrink-0">{c.fuente}</Badge>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Duplicados (nombre, direccion, palabras_clave o <= 40 m) */}
            {duplicados.length > 0 && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-2.5 space-y-1.5">
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        posibles edificios duplicados o cercanos ({duplicados.length})
                    </p>
                    <div className="space-y-1">
                        {duplicados.map(d => (
                            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-zinc-950 px-2 py-1 text-[11px]">
                                <div className="min-w-0">
                                    <span className="font-bold text-zinc-900 dark:text-zinc-100">#{d.id} {d.nombre}</span>
                                    <span className="text-amber-800 dark:text-amber-300 ml-1.5 font-medium">{d.motivo}</span>
                                    {d.administrador_nombre && (
                                        <span className="text-zinc-500 dark:text-zinc-400 ml-1.5">· {d.administrador_nombre}</span>
                                    )}
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-6 px-2 text-[11px]"
                                    onClick={() => router.push(`/dashboard/edificios/${d.id}`)}
                                >
                                    ver existente
                                </Button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Formulario unico editable */}
            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                    <Label className="text-[11px] flex items-center gap-1">
                        <Building2 className="h-3 w-3" /> Nombre
                    </Label>
                    <Input
                        value={nombre}
                        onChange={(e) => { setNombre(e.target.value); setDupChecked(false) }}
                        placeholder="Ej: Av. Francisco Beiró 5293"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-[11px]">Administrador</Label>
                    <Select value={idAdmin || "none"} onValueChange={(v) => { setIdAdmin(v === "none" ? "" : v); setDupChecked(false) }}>
                        <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Seleccionar..." />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="none">Sin asignar</SelectItem>
                            {administradores.map(a => (
                                <SelectItem key={a.id} value={String(a.id)}>{a.nombre}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px]">Dirección completa</Label>
                    <Input
                        value={direccion}
                        onChange={(e) => { setDireccion(e.target.value); setDupChecked(false) }}
                        placeholder="Calle, altura, localidad"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] flex items-center gap-1">
                        <MapPin className="h-3 w-3" /> Link de mapa
                    </Label>
                    <div className="flex gap-1.5">
                        <Input
                            value={mapaUrl}
                            onChange={(e) => setMapaUrl(e.target.value)}
                            placeholder="Se completa solo o pegá el link"
                            className="h-8 text-xs flex-1"
                            autoComplete="off"
                        />
                        {mapaUrl.trim() && (
                            <Button type="button" size="sm" variant="outline" className="h-8 text-xs shrink-0" asChild>
                                <a href={mapaUrl} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="h-3.5 w-3.5 mr-1" /> abrir mapa
                                </a>
                            </Button>
                        )}
                    </div>
                </div>
                <div className="space-y-1">
                    <Label className="text-[11px]">Palabras clave / apodos</Label>
                    <Input
                        value={palabrasClave}
                        onChange={(e) => setPalabrasClave(e.target.value)}
                        placeholder="Ej: billingurst, esquina"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                    <div className="space-y-1">
                        <Label className="text-[11px]">Lat</Label>
                        <Input value={latitud} onChange={(e) => setLatitud(e.target.value)} className="h-8 text-xs" />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px]">Lon</Label>
                        <Input value={longitud} onChange={(e) => setLongitud(e.target.value)} className="h-8 text-xs" />
                    </div>
                </div>
                <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px]">Notas de acceso (opcional)</Label>
                    <Textarea
                        rows={2}
                        value={notas}
                        onChange={(e) => setNotas(e.target.value)}
                        placeholder="Horarios, ruidos, entrada lateral..."
                        className="text-xs"
                    />
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 text-xs"
                    disabled={checkingDup || saving}
                    onClick={() => correrDuplicados({ nombreVal: nombre, dirVal: direccion, adminVal: idAdmin, latVal: latitud, lngVal: longitud })}
                >
                    {checkingDup ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Search className="h-3.5 w-3.5 mr-1" />}
                    revisar duplicados
                </Button>
                <Button
                    type="button"
                    size="sm"
                    className="h-9 text-xs flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    disabled={saving || checkingDup}
                    onClick={() => handleGuardar(dupChecked && duplicados.length > 0)}
                >
                    {saving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1.5" />}
                    {dupChecked && duplicados.length > 0 ? "crear igual (confirmado)" : "confirmar y crear edificio"}
                </Button>
            </div>
        </div>
    )
}
