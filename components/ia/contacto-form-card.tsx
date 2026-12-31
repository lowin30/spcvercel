"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { AlertTriangle, Check, Loader2, Search, UserRound } from "lucide-react"
import { toast } from "sonner"
import {
    crearContactoConfirmadoAction,
    revisarDuplicadosContactoAction,
    type ContactoDuplicado,
} from "@/app/dashboard/ia-entidades-actions"

const RELACIONES = [
    { value: "propietario", label: "propietario" },
    { value: "inquilino", label: "inquilino" },
    { value: "encargado", label: "encargado" },
    { value: "encargado_suplente", label: "encargado suplente" },
    { value: "administrador", label: "administrador" },
    { value: "contacto", label: "contacto" },
]

interface ContactoFormCardProps {
    edificios?: { id: number; nombre: string }[]
    fixedEdificioId?: number | null
    fixedEdificioNombre?: string
    initialDepartamento?: string
    initialNombreReal?: string
    initialTelefono?: string
    initialRelacion?: string
    onCreated?: (contacto: any) => void
    onUseExisting?: (contacto: ContactoDuplicado) => void
    compact?: boolean
}

export function ContactoFormCard({
    edificios = [],
    fixedEdificioId = null,
    fixedEdificioNombre = "",
    initialDepartamento = "",
    initialNombreReal = "",
    initialTelefono = "",
    initialRelacion = "contacto",
    onCreated,
    onUseExisting,
    compact = false,
}: ContactoFormCardProps) {
    const [edificioId, setEdificioId] = useState(fixedEdificioId ? String(fixedEdificioId) : "")
    const [departamento, setDepartamento] = useState(initialDepartamento)
    const [nombreReal, setNombreReal] = useState(initialNombreReal)
    const [telefono, setTelefono] = useState(initialTelefono)
    const [relacion, setRelacion] = useState(initialRelacion || "contacto")
    const [notas, setNotas] = useState("")
    const [esPrincipal, setEsPrincipal] = useState(true)
    const [checking, setChecking] = useState(false)
    const [saving, setSaving] = useState(false)
    const [checkedOnce, setCheckedOnce] = useState(false)
    const [duplicados, setDuplicados] = useState<ContactoDuplicado[]>([])

    const targetEdificioId = fixedEdificioId || (edificioId ? Number(edificioId) : null)

    const handleRevisar = async () => {
        if (telefono.trim().length < 8 && nombreReal.trim().length < 3) {
            toast.error("Ingresá un teléfono o nombre real para revisar duplicados.")
            return
        }
        setChecking(true)
        const res = await revisarDuplicadosContactoAction({
            telefono: telefono.trim() || null,
            nombreReal: nombreReal.trim() || null,
            id_edificio: targetEdificioId,
            departamento: departamento.trim() || null,
        })
        setChecking(false)
        setCheckedOnce(true)
        if (!res.success) {
            toast.error(res.error || "No se pudo revisar duplicados.")
            return
        }
        setDuplicados(res.duplicados)
        if (res.duplicados.length === 0) {
            toast.success("Sin contactos duplicados. Ya podés confirmar y guardar.")
        } else {
            toast.warning(`Se encontraron ${res.duplicados.length} contacto(s) parecido(s).`)
        }
    }

    const handleGuardar = async (confirmarDuplicado: boolean) => {
        if (!targetEdificioId) {
            toast.error("Seleccioná un edificio antes de guardar.")
            return
        }
        if (nombreReal.trim().length < 2) {
            toast.error("El nombre real del contacto es obligatorio.")
            return
        }
        setSaving(true)
        const res = await crearContactoConfirmadoAction({
            id_edificio: targetEdificioId,
            departamento: departamento.trim() || null,
            nombreReal: nombreReal.trim(),
            telefono: telefono.trim() || null,
            relacion,
            es_principal: esPrincipal,
            notas: notas.trim() || null,
            confirmar_duplicado: confirmarDuplicado,
        })
        setSaving(false)

        if (!res.success) {
            toast.error(res.error || "Error al guardar contacto.")
            return
        }
        if (res.status === "duplicado") {
            setCheckedOnce(true)
            setDuplicados(res.duplicados || [])
            toast.warning("Revisá los contactos duplicados antes de confirmar.")
            return
        }
        if (res.contacto) {
            toast.success(`Contacto "${res.contacto.nombre}" guardado.`)
            setDuplicados([])
            setCheckedOnce(false)
            onCreated?.(res.contacto)
        }
    }

    return (
        <div className={`rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 ${compact ? "p-2.5 space-y-2" : "p-3 sm:p-4 space-y-3"}`}>
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                <UserRound className="h-4 w-4 text-zinc-600 dark:text-zinc-400 shrink-0" />
                alta rapida de contacto (con control de duplicados)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {!fixedEdificioId ? (
                    <div className="space-y-1">
                        <Label className="text-[11px]">Edificio</Label>
                        <Select value={edificioId || "none"} onValueChange={(v) => { setEdificioId(v === "none" ? "" : v); setCheckedOnce(false) }}>
                            <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Seleccionar..." />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">Seleccionar...</SelectItem>
                                {edificios.map(e => (
                                    <SelectItem key={e.id} value={String(e.id)}>{e.nombre}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                ) : (
                    <div className="space-y-1">
                        <Label className="text-[11px]">Edificio</Label>
                        <div className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center text-xs text-zinc-700 dark:text-zinc-300 truncate">
                            {fixedEdificioNombre || `#${fixedEdificioId}`}
                        </div>
                    </div>
                )}

                <div className="space-y-1">
                    <Label className="text-[11px]">Departamento (vacío si es encargado/ENC)</Label>
                    <Input
                        value={departamento}
                        onChange={(e) => setDepartamento(e.target.value)}
                        placeholder="Ej: 4B"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-[11px]">Nombre real</Label>
                    <Input
                        value={nombreReal}
                        onChange={(e) => { setNombreReal(e.target.value); setCheckedOnce(false) }}
                        placeholder="Ej: Ana Iglesias"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-[11px]">Teléfono</Label>
                    <Input
                        value={telefono}
                        onChange={(e) => { setTelefono(e.target.value); setCheckedOnce(false) }}
                        placeholder="Ej: 11-3190-7946"
                        className="h-8 text-xs"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-[11px]">Relación</Label>
                    <Select value={relacion} onValueChange={setRelacion}>
                        <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {RELACIONES.map(r => (
                                <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                {!compact && (
                    <div className="space-y-1">
                        <Label className="text-[11px]">Notas (opcional)</Label>
                        <Input
                            value={notas}
                            onChange={(e) => setNotas(e.target.value)}
                            placeholder="Horario, aclaraciones..."
                            className="h-8 text-xs"
                            autoComplete="off"
                        />
                    </div>
                )}
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                <Checkbox checked={esPrincipal} onCheckedChange={(v) => setEsPrincipal(Boolean(v))} />
                marcar como contacto principal
            </label>

            {duplicados.length > 0 && (
                <div className="rounded-md border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-2.5 space-y-2">
                    <p className="text-xs font-bold text-red-900 dark:text-red-200 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        posibles contactos duplicados ({duplicados.length})
                    </p>
                    <div className="space-y-1">
                        {duplicados.map(d => (
                            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-red-200 dark:border-red-900/60 bg-white dark:bg-zinc-950 px-2 py-1 text-[11px]">
                                <div className="min-w-0">
                                    <span className="font-bold text-zinc-900 dark:text-zinc-100">{d.nombreReal || d.nombre}</span>
                                    <span className="text-zinc-500 dark:text-zinc-400 ml-1.5">{d.telefono || "sin tel"}</span>
                                    <span className="text-zinc-600 dark:text-zinc-300 ml-1.5">
                                        · {d.edificio_nombre || `ed #${d.id_padre}`} {d.departamento ? `(${d.departamento})` : ""}
                                    </span>
                                    <span className="text-red-700 dark:text-red-300 ml-1.5 font-medium">[{d.motivo}]</span>
                                </div>
                                {onUseExisting && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-6 text-[11px] px-2"
                                        onClick={() => onUseExisting(d)}
                                    >
                                        usar existente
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
                <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => handleGuardar(checkedOnce && duplicados.length > 0)}
                    disabled={saving || checking}
                >
                    {saving ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                    {checkedOnce && duplicados.length > 0 ? "guardar igual (confirmado)" : "confirmar y guardar"}
                </Button>
            </div>
        </div>
    )
}
