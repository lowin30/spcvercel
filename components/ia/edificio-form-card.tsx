"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { AlertTriangle, Building2, Check, Loader2, Search } from "lucide-react"
import { toast } from "sonner"
import {
    crearEdificioConfirmadoAction,
    revisarDuplicadosEdificioAction,
    type EdificioDuplicado,
} from "@/app/dashboard/ia-entidades-actions"

interface EdificioFormCardProps {
    administradores: { id: string | number; nombre: string }[]
    initialNombre?: string
    initialDireccion?: string
    initialPalabrasClave?: string
    initialAdminId?: string | number | null
    initialMapaUrl?: string
    esAdmin: boolean
    onCreated?: (edificio: {
        id: number
        nombre: string
        direccion?: string | null
        id_administrador?: number | null
        palabras_clave?: string | null
    }) => void
    onUseExisting?: (edificio: EdificioDuplicado) => void
    compact?: boolean
}

export function EdificioFormCard({
    administradores,
    initialNombre = "",
    initialDireccion = "",
    initialPalabrasClave = "",
    initialAdminId = null,
    initialMapaUrl = "",
    esAdmin,
    onCreated,
    onUseExisting,
    compact = false,
}: EdificioFormCardProps) {
    const [nombre, setNombre] = useState(initialNombre)
    const [direccion, setDireccion] = useState(initialDireccion)
    const [palabrasClave, setPalabrasClave] = useState(initialPalabrasClave)
    const [idAdmin, setIdAdmin] = useState(initialAdminId ? String(initialAdminId) : "")
    const [mapaUrl, setMapaUrl] = useState(initialMapaUrl)
    const [checking, setChecking] = useState(false)
    const [saving, setSaving] = useState(false)
    const [checkedOnce, setCheckedOnce] = useState(false)
    const [duplicados, setDuplicados] = useState<EdificioDuplicado[]>([])

    const handleRevisar = async () => {
        if (nombre.trim().length < 3 && direccion.trim().length < 3) {
            toast.error("Escribí al menos el nombre o la dirección para revisar duplicados.")
            return
        }
        setChecking(true)
        const res = await revisarDuplicadosEdificioAction({
            nombre: nombre.trim(),
            direccion: direccion.trim() || null,
            id_administrador: idAdmin ? Number(idAdmin) : null,
        })
        setChecking(false)
        setCheckedOnce(true)
        if (!res.success) {
            toast.error(res.error || "No se pudo revisar duplicados.")
            return
        }
        setDuplicados(res.duplicados)
        if (res.duplicados.length === 0) {
            toast.success("Sin edificios duplicados. Ya podés confirmar y guardar.")
        } else {
            toast.warning(`Se encontraron ${res.duplicados.length} edificio(s) parecido(s).`)
        }
    }

    const handleGuardar = async (confirmarDuplicado: boolean) => {
        if (!esAdmin) {
            toast.error("Solo un administrador puede crear edificios nuevos.")
            return
        }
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
            confirmar_duplicado: confirmarDuplicado,
        })
        setSaving(false)

        if (!res.success) {
            toast.error(res.error || "Error al guardar edificio.")
            return
        }
        if (res.status === "duplicado") {
            setCheckedOnce(true)
            setDuplicados(res.duplicados || [])
            toast.warning("Revisá los edificios parecidos antes de confirmar.")
            return
        }
        if (res.edificio) {
            toast.success(`Edificio "${res.edificio.nombre}" guardado (#${res.edificio.id}).`)
            setDuplicados([])
            setCheckedOnce(false)
            onCreated?.(res.edificio)
        }
    }

    return (
        <div className={`rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 ${compact ? "p-2.5 space-y-2" : "p-3 sm:p-4 space-y-3"}`}>
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                <Building2 className="h-4 w-4 text-zinc-600 dark:text-zinc-400 shrink-0" />
                alta rapida de edificio (con control de duplicados)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                    <Label className="text-[11px]">Nombre</Label>
                    <Input
                        value={nombre}
                        onChange={(e) => { setNombre(e.target.value); setCheckedOnce(false) }}
                        placeholder="Ej: Av. Francisco Beiró 5293"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-[11px]">Dirección</Label>
                    <Input
                        value={direccion}
                        onChange={(e) => { setDireccion(e.target.value); setCheckedOnce(false) }}
                        placeholder="Calle y altura"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-[11px]">Palabras clave / apodos</Label>
                    <Input
                        value={palabrasClave}
                        onChange={(e) => setPalabrasClave(e.target.value)}
                        placeholder="Ej: billingurst, esquina pueyrredon"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-[11px]">Administrador</Label>
                    <Select value={idAdmin || "none"} onValueChange={(v) => setIdAdmin(v === "none" ? "" : v)}>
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
                {!compact && (
                    <div className="space-y-1 sm:col-span-2">
                        <Label className="text-[11px]">Link de Google Maps (opcional)</Label>
                        <Input
                            value={mapaUrl}
                            onChange={(e) => setMapaUrl(e.target.value)}
                            placeholder="https://www.google.com/maps/..."
                            className="h-8 text-xs"
                            autoComplete="off"
                        />
                    </div>
                )}
            </div>

            {duplicados.length > 0 && (
                <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-2.5 space-y-2">
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        posibles edificios duplicados ({duplicados.length})
                    </p>
                    <div className="space-y-1">
                        {duplicados.map(d => (
                            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-zinc-950 px-2 py-1 text-[11px]">
                                <div className="min-w-0">
                                    <span className="font-bold text-zinc-900 dark:text-zinc-100">#{d.id} {d.nombre}</span>
                                    <span className="text-zinc-500 dark:text-zinc-400 ml-1.5">{d.motivo}</span>
                                    {d.administrador_nombre && (
                                        <span className="text-zinc-600 dark:text-zinc-300 ml-1.5">· {d.administrador_nombre}</span>
                                    )}
                                </div>
                                {onUseExisting && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-6 text-[11px] px-2"
                                        onClick={() => onUseExisting(d)}
                                    >
                                        usar este
                                    </Button>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={handleRevisar}
                    disabled={checking || saving}
                >
                    {checking ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Search className="h-3.5 w-3.5 mr-1" />}
                    revisar duplicados
                </Button>
                {esAdmin && (
                    <Button
                        type="button"
                        size="sm"
                        className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                        onClick={() => handleGuardar(checkedOnce && duplicados.length > 0)}
                        disabled={saving || checking}
                    >
                        {saving ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                        {checkedOnce && duplicados.length > 0 ? "crear igual (confirmado)" : "confirmar y guardar"}
                    </Button>
                )}
            </div>
        </div>
    )
}
