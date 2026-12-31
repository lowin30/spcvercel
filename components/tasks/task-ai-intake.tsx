"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Sparkles,
    Loader2,
    AlertTriangle,
    Check,
    Plus,
    Trash2,
    MessageSquare,
    Building2,
    UserRound,
    HelpCircle,
    ChevronDown,
    ChevronUp,
    Search,
    ShieldCheck,
} from "lucide-react"
import { toast } from "sonner"
import {
    agregarComentarioDesdeIAAction,
    buscarEdificiosIAAction,
    confirmarBorradorTareaIAAction,
    descartarBorradorIAAction,
} from "@/app/dashboard/tareas/ia-actions"
import { EdificioFormCard } from "@/components/ia/edificio-form-card"
import { ContactoFormCard } from "@/components/ia/contacto-form-card"
import { guardarApodoEdificioAction } from "@/app/dashboard/configuracion/ia-agentes-actions"

interface TaskAIIntakeProps {
    administradores: { id: string; nombre: string }[]
    currentUserRol?: string
    onFallbackToManual: (mensaje: string) => void
}

interface DraftContacto {
    nombreReal: string
    telefono: string
    relacion: string
    departamento: string
    es_principal: boolean
    confirmar_conflicto?: boolean
}

interface DraftEdificioNuevo {
    nombre: string
    direccion: string
    palabras_clave: string
}

type ResolverState =
    | null
    | { status: "tarea_existente"; tarea_id: number; code?: string; titulo?: string }
    | { status: "conflicto_contacto"; telefono: string; existente: { id: number; id_edificio: number; nombre: string; departamento?: string } }
    | { status: "conflicto_edificio"; motivo: string; edificio: { id: number; nombre: string; id_administrador: number } }
    | { status: "edificio_existente"; edificio: { id: number; nombre: string; id_administrador: number } }
    | { status: "ya_creada"; entidad_id: string }

interface PedidoCardState {
    idempotencyKey: string
    tipo: "nuevo_pedido" | "seguimiento_tarea" | "reclamo" | "no_es_pedido"
    id_administrador: string
    id_edificio: string | null
    edificio_nombre: string
    edificio_ambiguo: boolean
    candidatosEdificio: { id: number; nombre: string; direccion?: string }[]
    nuevo_edificio: DraftEdificioNuevo | null
    departamentos: { codigo: string; propietario: string }[]
    contactos: DraftContacto[]
    id_tarea_relacionada: number | null
    antecedentes: { id: number; code?: string; titulo: string; id_estado_nuevo?: number | null; finalizada?: boolean }[]
    titulo: string
    descripcion: string
    prioridad: "baja" | "media" | "alta"
    fecha_visita: string
    comentario_sugerido: string
    preguntas: string[]
    motivo: string
    mensaje_origen: string
    propuesta_ia: any
    resolver: ResolverState
    saving: boolean
    usarComoEjemplo: boolean
    done?: { tipo: "tarea" | "comentario" | "descartado"; id?: string }
}

export function TaskAIIntake({
    administradores,
    currentUserRol,
    onFallbackToManual,
}: TaskAIIntakeProps) {
    const router = useRouter()
    const [open, setOpen] = useState(true)
    const [idAdmin, setIdAdmin] = useState<string>("")
    const [fechaMensaje, setFechaMensaje] = useState<string>(() =>
        new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" })
    )
    const [mensaje, setMensaje] = useState("")
    const [loading, setLoading] = useState(false)
    const [telOcultados, setTelOcultados] = useState<number>(0)
    const [pedidos, setPedidos] = useState<PedidoCardState[]>([])

    // Buscador manual de edificios por tarjeta
    const [searchKey, setSearchKey] = useState<string | null>(null)
    const [searchQuery, setSearchQuery] = useState("")
    const [searchResults, setSearchResults] = useState<any[]>([])
    const [searching, setSearching] = useState(false)
    const [showContactoCardKey, setShowContactoCardKey] = useState<string | null>(null)
    const [apodoInputs, setApodoInputs] = useState<Record<string, string>>({})
    const [savingApodoKey, setSavingApodoKey] = useState<string | null>(null)

    const esAdmin = currentUserRol === "admin"

    const updateCard = (key: string, updater: (c: PedidoCardState) => PedidoCardState) => {
        setPedidos(prev => prev.map(c => (c.idempotencyKey === key ? updater(c) : c)))
    }

    const handleBuscarEdificios = async (key: string, term: string) => {
        setSearchKey(key)
        setSearchQuery(term)
        if (term.trim().length < 2) {
            setSearchResults([])
            return
        }
        setSearching(true)
        const res = await buscarEdificiosIAAction(term)
        setSearchResults(res.data || [])
        setSearching(false)
    }

    const handleAnalizar = async () => {
        if (mensaje.trim().length < 3) {
            toast.error("Pegá el mensaje del cliente antes de analizar.")
            return
        }
        setLoading(true)
        setPedidos([])
        setTelOcultados(0)
        try {
            const res = await fetch("/api/tareas/borrador-ia", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mensaje: mensaje.trim(),
                    id_administrador: idAdmin ? Number(idAdmin) : null,
                    fecha_mensaje: fechaMensaje || null,
                }),
            })
            const data = await res.json()

            if (!res.ok || !data.success) {
                toast.error(data.error || "La IA no pudo procesar el mensaje. Se pasó al formulario manual.")
                if (data.fallbackManual) {
                    onFallbackToManual(mensaje.trim())
                    setOpen(false)
                }
                return
            }

            setTelOcultados(data.meta?.telefonosOcultados || 0)
            const cards: PedidoCardState[] = (data.pedidos || []).map((item: any) => {
                const p = item.propuesta
                const edCands = item.edificiosCandidatos || []
                const edSel = edCands.find((e: any) => e.id === p.id_edificio)
                return {
                    idempotencyKey: item.idempotency_key,
                    tipo: p.tipo,
                    id_administrador: idAdmin || "",
                    id_edificio: p.id_edificio ? String(p.id_edificio) : null,
                    edificio_nombre: edSel?.nombre || "",
                    edificio_ambiguo: Boolean(p.edificio_ambiguo),
                    candidatosEdificio: edCands,
                    nuevo_edificio: p.nuevo_edificio
                        ? {
                            nombre: p.nuevo_edificio.nombre || "",
                            direccion: p.nuevo_edificio.direccion || "",
                            palabras_clave: p.nuevo_edificio.palabras_clave || "",
                        }
                        : null,
                    departamentos: (p.departamentos || []).map((d: any) => ({
                        codigo: d.codigo || "",
                        propietario: d.propietario || "",
                    })),
                    contactos: (p.contactos || []).map((c: any) => ({
                        nombreReal: c.nombreReal || "",
                        telefono: c.telefono || "",
                        relacion: c.relacion || "",
                        departamento: c.departamento || "",
                        es_principal: Boolean(c.es_principal),
                    })),
                    id_tarea_relacionada: p.id_tarea_relacionada || null,
                    antecedentes: Array.isArray(item.antecedentes) ? item.antecedentes : [],
                    titulo: p.titulo || "",
                    descripcion: p.descripcion || "",
                    prioridad: p.prioridad || "media",
                    fecha_visita: p.fecha_visita || "",
                    comentario_sugerido: p.comentario_sugerido || mensaje.trim(),
                    preguntas: p.preguntas || [],
                    motivo: p.motivo || "",
                    mensaje_origen: mensaje.trim(),
                    propuesta_ia: p,
                    resolver: null,
                    saving: false,
                    usarComoEjemplo: false,
                }
            })
            setPedidos(cards)
            toast.success(`${cards.length} borrador(es) listo(s) para revisar.`)
        } catch (err: any) {
            toast.error(err?.message || "Error de conexión. Usá el formulario manual.")
            onFallbackToManual(mensaje.trim())
            setOpen(false)
        } finally {
            setLoading(false)
        }
    }

    const handleConfirmar = async (card: PedidoCardState, overrides?: Record<string, any>) => {
        if (!card.id_edificio && !esAdmin) {
            toast.error("Solo un administrador puede crear edificios nuevos. Elegí un edificio existente.")
            return
        }
        if (!card.titulo.trim()) {
            toast.error("El título de la tarea es obligatorio.")
            return
        }

        updateCard(card.idempotencyKey, c => ({ ...c, saving: true }))
        try {
            const payload = {
                id_administrador: card.id_administrador ? Number(card.id_administrador) : null,
                id_edificio: card.id_edificio ? Number(card.id_edificio) : null,
                nuevo_edificio: card.id_edificio ? null : card.nuevo_edificio,
                departamentos: card.departamentos
                    .filter(d => d.codigo.trim() !== "")
                    .map(d => ({ codigo: d.codigo.trim().toUpperCase(), propietario: d.propietario.trim() || null })),
                contactos: card.contactos
                    .filter(c => c.nombreReal.trim() !== "" || c.telefono.trim() !== "")
                    .map(c => ({
                        nombreReal: c.nombreReal.trim() || "Sin nombre",
                        telefono: c.telefono.trim() || null,
                        relacion: c.relacion.trim() || null,
                        departamento: c.departamento.trim() || null,
                        es_principal: c.es_principal,
                        confirmar_conflicto: Boolean(c.confirmar_conflicto),
                    })),
                titulo: card.titulo.trim(),
                descripcion: card.descripcion.trim(),
                prioridad: card.prioridad,
                fecha_visita: card.fecha_visita ? `${card.fecha_visita} 09:00:00` : null,
                mensaje_origen: card.mensaje_origen,
                propuesta_ia: card.propuesta_ia,
                ...overrides,
            }

            const res = await confirmarBorradorTareaIAAction({
                payload,
                idempotencyKey: card.idempotencyKey,
                usarComoEjemplo: card.usarComoEjemplo,
            })

            if (!res.success) {
                toast.error(res.error || "No se pudo crear la tarea.")
                return
            }

            const data = res.data
            if (data.status === "ok") {
                toast.success(`Tarea ${data.code || `#${data.tarea_id}`} creada.`)
                updateCard(card.idempotencyKey, c => ({
                    ...c,
                    resolver: null,
                    done: { tipo: "tarea", id: String(data.tarea_id) },
                }))
                if (pedidos.length === 1) {
                    router.push(`/dashboard/tareas/${data.tarea_id}`)
                    router.refresh()
                }
                return
            }

            if (data.status === "ya_creada") {
                updateCard(card.idempotencyKey, c => ({
                    ...c,
                    resolver: { status: "ya_creada", entidad_id: String(data.entidad_id) },
                }))
                return
            }

            updateCard(card.idempotencyKey, c => ({ ...c, resolver: data as ResolverState }))
        } finally {
            updateCard(card.idempotencyKey, c => ({ ...c, saving: false }))
        }
    }

    const handleAgregarComentario = async (card: PedidoCardState, tareaId: number) => {
        updateCard(card.idempotencyKey, c => ({ ...c, saving: true }))
        try {
            const res = await agregarComentarioDesdeIAAction({
                tareaId,
                comentario: card.comentario_sugerido || card.mensaje_origen,
                idempotencyKey: card.idempotencyKey,
                confirmadoPayload: { accion: "comentario", tarea_id: tareaId, comentario: card.comentario_sugerido },
                usarComoEjemplo: card.usarComoEjemplo,
            })
            if (!res.success) {
                toast.error(res.error || "No se pudo guardar el comentario.")
                return
            }
            toast.success(`Comentario agregado a la tarea #${tareaId}.`)
            updateCard(card.idempotencyKey, c => ({
                ...c,
                resolver: null,
                done: { tipo: "comentario", id: String(tareaId) },
            }))
        } finally {
            updateCard(card.idempotencyKey, c => ({ ...c, saving: false }))
        }
    }

    const handleDescartar = async (card: PedidoCardState) => {
        const res = await descartarBorradorIAAction(card.idempotencyKey)
        if (!res.success) {
            toast.error(res.error || "No se pudo descartar.")
            return
        }
        updateCard(card.idempotencyKey, c => ({ ...c, done: { tipo: "descartado" } }))
        toast.info("Borrador descartado.")
    }

    return (
        <Card className="border border-indigo-200 dark:border-indigo-900/60 bg-white dark:bg-zinc-950 shadow-sm overflow-hidden">
            <CardHeader
                className="p-3 sm:p-4 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-200/70 dark:border-indigo-900/40 cursor-pointer"
                onClick={() => setOpen(v => !v)}
            >
                <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-indigo-900 dark:text-indigo-200">
                        <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        crear tarea desde mensaje (ia)
                    </CardTitle>
                    {open ? <ChevronUp className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> : <ChevronDown className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
                </div>
            </CardHeader>

            {open && (
                <CardContent className="p-3 sm:p-4 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Remitente (administrador)</Label>
                            <Select value={idAdmin || "none"} onValueChange={(v) => setIdAdmin(v === "none" ? "" : v)}>
                                <SelectTrigger className="w-full min-w-0 [&>span]:truncate h-9 text-xs sm:text-sm">
                                    <SelectValue placeholder="Elegir administrador..." />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">Sin especificar</SelectItem>
                                    {administradores.map(a => (
                                        <SelectItem key={a.id} value={a.id}>{a.nombre}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="ia-fecha-msg" className="text-xs font-medium">Fecha del mensaje (Argentina)</Label>
                            <Input
                                id="ia-fecha-msg"
                                type="date"
                                value={fechaMensaje}
                                onChange={(e) => setFechaMensaje(e.target.value)}
                                className="h-9 text-xs sm:text-sm"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="ia-mensaje-tarea" className="text-xs font-medium">
                            Mensaje de WhatsApp del cliente
                        </Label>
                        <Textarea
                            id="ia-mensaje-tarea"
                            rows={3}
                            value={mensaje}
                            onChange={(e) => setMensaje(e.target.value)}
                            placeholder="Ej: aprovecho y le paso para que vea en billinghurst 13c miriam lubano humedad..."
                            className="text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-900/60"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            onClick={handleAnalizar}
                            disabled={loading || mensaje.trim().length < 3}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold"
                        >
                            {loading ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1.5" />}
                            analizar con ia
                        </Button>
                        {telOcultados > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                {telOcultados} teléfono(s) ocultado(s) antes de enviar a Groq
                            </span>
                        )}
                    </div>

                    {/* Tarjetas independientes por cada pedido detectado */}
                    {pedidos.map((card, idx) => (
                        <div
                            key={card.idempotencyKey}
                            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/30 p-3 space-y-3"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge variant="secondary" className="text-[11px] font-bold">
                                        #{idx + 1}
                                    </Badge>
                                    <Badge variant="outline" className="text-[11px] font-bold uppercase">
                                        {card.tipo.replace("_", " ")}
                                    </Badge>
                                    {card.motivo && <span className="text-xs text-muted-foreground">{card.motivo}</span>}
                                </div>
                                {!card.done && (
                                    <Button type="button" variant="ghost" size="sm" onClick={() => handleDescartar(card)} disabled={card.saving} className="h-7 text-xs">
                                        descartar
                                    </Button>
                                )}
                            </div>

                            {card.done ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 text-xs">
                                    <span className="font-semibold text-emerald-800 dark:text-emerald-200">
                                        {card.done.tipo === "descartado"
                                            ? "Borrador descartado."
                                            : card.done.tipo === "comentario"
                                                ? `Comentario guardado en tarea #${card.done.id}.`
                                                : `Tarea #${card.done.id} creada correctamente.`}
                                    </span>
                                    {card.done.id && (
                                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => router.push(`/dashboard/tareas/${card.done!.id}`)}>
                                            ir a la tarea
                                        </Button>
                                    )}
                                </div>
                            ) : (
                                <>
                                    {card.preguntas.length > 0 && (
                                        <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-2.5 space-y-1">
                                            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                                                <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                                                para preguntar / confirmar
                                            </div>
                                            <ul className="list-disc pl-4 text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                                                {card.preguntas.map((q, qi) => <li key={qi}>{q}</li>)}
                                            </ul>
                                        </div>
                                    )}

                                    {/* Avisos de la RPC */}
                                    {card.resolver?.status === "tarea_existente" && (
                                        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2">
                                            <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                                Ya existe una tarea abierta: {card.resolver.code || `#${card.resolver.tarea_id}`} — {card.resolver.titulo}
                                            </p>
                                            <Textarea
                                                rows={2}
                                                value={card.comentario_sugerido}
                                                onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, comentario_sugerido: e.target.value }))}
                                                className="text-xs bg-white dark:bg-zinc-950"
                                            />
                                            <div className="flex flex-wrap gap-2">
                                                <Button type="button" size="sm" onClick={() => handleAgregarComentario(card, card.resolver?.status === "tarea_existente" ? card.resolver.tarea_id : 0)} disabled={card.saving} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">
                                                    <MessageSquare className="h-3.5 w-3.5 mr-1" /> agregar comentario
                                                </Button>
                                                <Button type="button" size="sm" variant="outline" onClick={() => handleConfirmar(card, { confirmar_duplicado: true })} disabled={card.saving} className="text-xs">
                                                    crear otra igual
                                                </Button>
                                            </div>
                                        </div>
                                    )}

                                    {/* Mejora 4: 3 salidas claras en conflicto_contacto */}
                                    {card.resolver?.status === "conflicto_contacto" && (
                                        <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3 space-y-2">
                                            <p className="text-xs font-bold text-red-900 dark:text-red-200 flex items-center gap-1.5">
                                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                                Teléfono en conflicto: {card.resolver.telefono} ya pertenece a &quot;{card.resolver.existente.nombre}&quot; (edificio #{card.resolver.existente.id_edificio}, depto {card.resolver.existente.departamento || "—"})
                                            </p>
                                            <div className="flex flex-wrap gap-2">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="text-xs"
                                                    onClick={() => {
                                                        const tel = card.resolver?.status === "conflicto_contacto" ? card.resolver.telefono : ""
                                                        updateCard(card.idempotencyKey, c => ({ ...c, resolver: null }))
                                                        const el = document.getElementById(`tel-${card.idempotencyKey}-${tel}`)
                                                        el?.focus()
                                                    }}
                                                >
                                                    corregir número
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="text-xs"
                                                    onClick={() => {
                                                        const tel = card.resolver?.status === "conflicto_contacto" ? card.resolver.telefono : ""
                                                        updateCard(card.idempotencyKey, c => ({
                                                            ...c,
                                                            contactos: c.contactos.filter(x => x.telefono !== tel),
                                                            resolver: null,
                                                        }))
                                                        toast.info("Contacto omitido. Podés confirmar la tarea.")
                                                    }}
                                                >
                                                    omitir este contacto
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="text-xs bg-red-600 hover:bg-red-700 text-white"
                                                    onClick={() => {
                                                        const tel = card.resolver?.status === "conflicto_contacto" ? card.resolver.telefono : ""
                                                        updateCard(card.idempotencyKey, c => ({
                                                            ...c,
                                                            contactos: c.contactos.map(x => x.telefono === tel ? { ...x, confirmar_conflicto: true } : x),
                                                            resolver: null,
                                                        }))
                                                        toast.info("Conflicto confirmado. Volvé a tocar confirmar.")
                                                    }}
                                                >
                                                    guardar igual
                                                </Button>
                                            </div>
                                        </div>
                                    )}

                                    {(card.resolver?.status === "conflicto_edificio" || card.resolver?.status === "edificio_existente") && (
                                        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2">
                                            <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                                                {card.resolver.status === "conflicto_edificio"
                                                    ? `${card.resolver.motivo}: ${card.resolver.edificio.nombre} (#${card.resolver.edificio.id})`
                                                    : `Ya existe el edificio ${card.resolver.edificio.nombre} (#${card.resolver.edificio.id})`}
                                            </p>
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={() => {
                                                    const ed = card.resolver?.status === "conflicto_edificio" || card.resolver?.status === "edificio_existente" ? card.resolver.edificio : null
                                                    if (!ed) return
                                                    updateCard(card.idempotencyKey, c => ({
                                                        ...c,
                                                        id_edificio: String(ed.id),
                                                        edificio_nombre: ed.nombre,
                                                        nuevo_edificio: null,
                                                        resolver: null,
                                                    }))
                                                }}
                                                className="text-xs"
                                            >
                                                usar este edificio
                                            </Button>
                                        </div>
                                    )}

                                    {card.resolver?.status === "ya_creada" && (
                                        <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-3 flex items-center justify-between gap-2">
                                            <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                                                Ya confirmado (tarea #{card.resolver.entidad_id}).
                                            </p>
                                            <Button size="sm" onClick={() => router.push(`/dashboard/tareas/${card.resolver?.status === "ya_creada" ? card.resolver.entidad_id : ""}`)}>
                                                ir a la tarea
                                            </Button>
                                        </div>
                                    )}

                                    {card.antecedentes.length > 0 && (
                                        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-900/60 p-2.5 space-y-1.5">
                                            <div className="flex items-center justify-between gap-2 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                                                <span>antecedentes del edificio / depto ({card.antecedentes.length})</span>
                                            </div>
                                            <div className="max-h-40 overflow-y-auto space-y-1">
                                                {card.antecedentes.map(ant => (
                                                    <div key={ant.id} className="flex items-center justify-between gap-2 rounded border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2 py-1 text-[11px]">
                                                        <div className="min-w-0">
                                                            <span className="font-bold text-zinc-900 dark:text-zinc-100 mr-1.5">{ant.code || `#${ant.id}`}</span>
                                                            <span className="text-zinc-700 dark:text-zinc-300">{ant.titulo}</span>
                                                            {ant.finalizada && <span className="ml-1.5 text-zinc-500 dark:text-zinc-400">(finalizada)</span>}
                                                        </div>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="ghost"
                                                            className="h-6 px-2 text-[11px] shrink-0"
                                                            onClick={() => handleAgregarComentario(card, ant.id)}
                                                            disabled={card.saving}
                                                        >
                                                            comentar
                                                        </Button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {(card.tipo === "seguimiento_tarea" || card.tipo === "reclamo") && card.id_tarea_relacionada && !card.resolver && (
                                        <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 p-3 space-y-2">
                                            <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                                                Detectado como {card.tipo === "reclamo" ? "reclamo" : "seguimiento"} de la tarea #{card.id_tarea_relacionada}
                                            </p>
                                            <Textarea
                                                rows={2}
                                                value={card.comentario_sugerido}
                                                onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, comentario_sugerido: e.target.value }))}
                                                className="text-xs bg-white dark:bg-zinc-950"
                                            />
                                            <Button type="button" size="sm" onClick={() => handleAgregarComentario(card, card.id_tarea_relacionada!)} disabled={card.saving} className="bg-blue-600 hover:bg-blue-700 text-white text-xs">
                                                <MessageSquare className="h-3.5 w-3.5 mr-1" /> guardar comentario y cerrar borrador
                                            </Button>
                                        </div>
                                    )}

                                    {/* Mejora 3: Edificio con buscador manual */}
                                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2.5 space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-xs font-bold flex items-center gap-1.5">
                                                <Building2 className="h-3.5 w-3.5" />
                                                Edificio: {card.id_edificio ? `${card.edificio_nombre || `#${card.id_edificio}`} (#${card.id_edificio})` : "no asignado"}
                                            </span>
                                            <div className="relative w-full sm:w-56">
                                                <Search className="h-3.5 w-3.5 absolute left-2 top-2 text-muted-foreground" />
                                                <Input
                                                    placeholder="Buscar otro edificio..."
                                                    value={searchKey === card.idempotencyKey ? searchQuery : ""}
                                                    onChange={(e) => handleBuscarEdificios(card.idempotencyKey, e.target.value)}
                                                    className="h-7 pl-7 text-xs"
                                                />
                                            </div>
                                        </div>

                                        {searchKey === card.idempotencyKey && (searching || searchResults.length > 0) && (
                                            <div className="rounded-md border border-zinc-200 dark:border-zinc-800 max-h-36 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-900">
                                                {searching ? (
                                                    <p className="p-2 text-xs text-muted-foreground">Buscando...</p>
                                                ) : (
                                                    searchResults.map((e: any) => (
                                                        <button
                                                            key={e.id}
                                                            type="button"
                                                            onClick={() => {
                                                                updateCard(card.idempotencyKey, c => ({
                                                                    ...c,
                                                                    id_edificio: String(e.id),
                                                                    edificio_nombre: e.nombre,
                                                                    edificio_ambiguo: false,
                                                                    nuevo_edificio: null,
                                                                }))
                                                                setSearchResults([])
                                                                setSearchQuery("")
                                                            }}
                                                            className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-900 flex justify-between gap-2"
                                                        >
                                                            <span className="font-medium truncate">{e.nombre}</span>
                                                            <span className="text-muted-foreground shrink-0">{e.administrador_nombre || ""}</span>
                                                        </button>
                                                    ))
                                                )}
                                            </div>
                                        )}

                                        {card.candidatosEdificio.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5">
                                                {card.candidatosEdificio.map(e => (
                                                    <Button
                                                        key={e.id}
                                                        type="button"
                                                        size="sm"
                                                        variant={card.id_edificio === String(e.id) ? "default" : "outline"}
                                                        onClick={() => updateCard(card.idempotencyKey, c => ({ ...c, id_edificio: String(e.id), edificio_nombre: e.nombre, edificio_ambiguo: false, nuevo_edificio: null }))}
                                                        className="h-7 text-xs"
                                                    >
                                                        {e.nombre} (#{e.id})
                                                    </Button>
                                                ))}
                                            </div>
                                        )}

                                        {card.id_edificio && esAdmin && (
                                            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-100 dark:border-zinc-900">
                                                <Input
                                                    placeholder="Apodo (ej: billingurst)"
                                                    value={apodoInputs[card.idempotencyKey] || ""}
                                                    onChange={(e) => setApodoInputs(prev => ({ ...prev, [card.idempotencyKey]: e.target.value }))}
                                                    className="h-7 text-xs flex-1 min-w-[140px]"
                                                />
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 text-[11px] shrink-0"
                                                    disabled={savingApodoKey === card.idempotencyKey}
                                                    onClick={async () => {
                                                        const apodo = (apodoInputs[card.idempotencyKey] || "").trim()
                                                        if (!apodo) return
                                                        setSavingApodoKey(card.idempotencyKey)
                                                        const res = await guardarApodoEdificioAction({
                                                            id_edificio: Number(card.id_edificio),
                                                            apodo,
                                                        })
                                                        setSavingApodoKey(null)
                                                        if (!res.success) {
                                                            toast.error(res.error || "No se pudo guardar el apodo.")
                                                            return
                                                        }
                                                        toast.success(res.yaExistia ? "Ese apodo ya estaba guardado." : `Apodo "${apodo}" guardado en palabras_clave.`)
                                                        setApodoInputs(prev => ({ ...prev, [card.idempotencyKey]: "" }))
                                                    }}
                                                >
                                                    {savingApodoKey === card.idempotencyKey ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
                                                    guardar como apodo
                                                </Button>
                                            </div>
                                        )}

                                        {!card.id_edificio && esAdmin && (
                                            <EdificioFormCard
                                                compact
                                                esAdmin={esAdmin}
                                                administradores={administradores}
                                                initialNombre={card.nuevo_edificio?.nombre || ""}
                                                initialDireccion={card.nuevo_edificio?.direccion || card.nuevo_edificio?.nombre || ""}
                                                initialPalabrasClave={card.nuevo_edificio?.palabras_clave || ""}
                                                initialAdminId={card.id_administrador || null}
                                                onCreated={(ed) => updateCard(card.idempotencyKey, c => ({
                                                    ...c,
                                                    id_edificio: String(ed.id),
                                                    edificio_nombre: ed.nombre,
                                                    edificio_ambiguo: false,
                                                    nuevo_edificio: null,
                                                    resolver: null,
                                                }))}
                                                onUseExisting={(ed) => updateCard(card.idempotencyKey, c => ({
                                                    ...c,
                                                    id_edificio: String(ed.id),
                                                    edificio_nombre: ed.nombre,
                                                    edificio_ambiguo: false,
                                                    nuevo_edificio: null,
                                                    resolver: null,
                                                }))}
                                            />
                                        )}
                                    </div>

                                    {/* Deptos y Contactos */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2.5 space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-bold">Departamentos</span>
                                                <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={() => updateCard(card.idempotencyKey, c => ({ ...c, departamentos: [...c.departamentos, { codigo: "", propietario: "" }] }))}>
                                                    <Plus className="h-3 w-3 mr-1" /> agregar
                                                </Button>
                                            </div>
                                            {card.departamentos.length === 0 && <p className="text-[11px] text-muted-foreground">Sin departamento (parte común).</p>}
                                            {card.departamentos.map((d, di) => (
                                                <div key={di} className="flex items-center gap-1.5">
                                                    <Input placeholder="Ej: 13C" value={d.codigo} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, departamentos: c.departamentos.map((x, j) => j === di ? { ...x, codigo: e.target.value } : x) }))} className="h-7 text-xs w-20" />
                                                    <Input placeholder="Propietario" value={d.propietario} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, departamentos: c.departamentos.map((x, j) => j === di ? { ...x, propietario: e.target.value } : x) }))} className="h-7 text-xs flex-1" />
                                                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => updateCard(card.idempotencyKey, c => ({ ...c, departamentos: c.departamentos.filter((_, j) => j !== di) }))}>
                                                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2.5 space-y-1.5">
                                            <div className="flex items-center justify-between gap-1">
                                                <span className="text-xs font-bold flex items-center gap-1"><UserRound className="h-3.5 w-3.5" /> Contactos</span>
                                                <div className="flex items-center gap-1">
                                                    {card.id_edificio && (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-6 px-2 text-[11px]"
                                                            onClick={() => setShowContactoCardKey(k => k === card.idempotencyKey ? null : card.idempotencyKey)}
                                                        >
                                                            revisar / crear
                                                        </Button>
                                                    )}
                                                    <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={() => updateCard(card.idempotencyKey, c => ({ ...c, contactos: [...c.contactos, { nombreReal: "", telefono: "", relacion: "", departamento: c.departamentos[0]?.codigo || "", es_principal: c.contactos.length === 0 }] }))}>
                                                        <Plus className="h-3 w-3 mr-1" /> agregar
                                                    </Button>
                                                </div>
                                            </div>
                                            {showContactoCardKey === card.idempotencyKey && card.id_edificio && (
                                                <ContactoFormCard
                                                    compact
                                                    fixedEdificioId={Number(card.id_edificio)}
                                                    fixedEdificioNombre={card.edificio_nombre}
                                                    initialDepartamento={card.departamentos[0]?.codigo || ""}
                                                    onCreated={(ct) => {
                                                        updateCard(card.idempotencyKey, c => ({
                                                            ...c,
                                                            contactos: [
                                                                ...c.contactos,
                                                                {
                                                                    nombreReal: ct.nombreReal || ct.nombre,
                                                                    telefono: ct.telefono || "",
                                                                    relacion: ct.relacion || "",
                                                                    departamento: ct.departamento || "",
                                                                    es_principal: Boolean(ct.es_principal),
                                                                    confirmar_conflicto: true,
                                                                },
                                                            ],
                                                        }))
                                                        setShowContactoCardKey(null)
                                                    }}
                                                    onUseExisting={(ct) => {
                                                        updateCard(card.idempotencyKey, c => ({
                                                            ...c,
                                                            contactos: [
                                                                ...c.contactos,
                                                                {
                                                                    nombreReal: ct.nombreReal || ct.nombre,
                                                                    telefono: ct.telefono || "",
                                                                    relacion: ct.relacion || "",
                                                                    departamento: ct.departamento || "",
                                                                    es_principal: false,
                                                                    confirmar_conflicto: true,
                                                                },
                                                            ],
                                                        }))
                                                        setShowContactoCardKey(null)
                                                    }}
                                                />
                                            )}
                                            {card.contactos.map((ct, ci) => (
                                                <div key={ci} className="grid grid-cols-2 gap-1.5 border border-zinc-200/70 dark:border-zinc-800 rounded p-1.5">
                                                    <Input placeholder="Nombre" value={ct.nombreReal} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, contactos: c.contactos.map((x, j) => j === ci ? { ...x, nombreReal: e.target.value } : x) }))} className="h-7 text-xs" />
                                                    <Input id={`tel-${card.idempotencyKey}-${ct.telefono}`} placeholder="Teléfono" value={ct.telefono} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, contactos: c.contactos.map((x, j) => j === ci ? { ...x, telefono: e.target.value } : x) }))} className="h-7 text-xs" />
                                                    <Input placeholder="Rol" value={ct.relacion} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, contactos: c.contactos.map((x, j) => j === ci ? { ...x, relacion: e.target.value } : x) }))} className="h-7 text-xs" />
                                                    <div className="flex gap-1">
                                                        <Input placeholder="Depto" value={ct.departamento} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, contactos: c.contactos.map((x, j) => j === ci ? { ...x, departamento: e.target.value } : x) }))} className="h-7 text-xs flex-1" />
                                                        <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => updateCard(card.idempotencyKey, c => ({ ...c, contactos: c.contactos.filter((_, j) => j !== ci) }))}>
                                                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <Input placeholder="Título de la tarea" value={card.titulo} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, titulo: e.target.value }))} className="text-sm font-semibold bg-white dark:bg-zinc-950" />
                                        <Textarea rows={2} placeholder="Descripción..." value={card.descripcion} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, descripcion: e.target.value }))} className="text-xs sm:text-sm bg-white dark:bg-zinc-950" />
                                        <div className="grid grid-cols-2 gap-2">
                                            <Select value={card.prioridad} onValueChange={(v) => updateCard(card.idempotencyKey, c => ({ ...c, prioridad: v as "baja" | "media" | "alta" }))}>
                                                <SelectTrigger className="h-9 text-xs sm:text-sm bg-white dark:bg-zinc-950"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="baja">Prioridad: Baja</SelectItem>
                                                    <SelectItem value="media">Prioridad: Media</SelectItem>
                                                    <SelectItem value="alta">Prioridad: Alta</SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <Input type="date" value={card.fecha_visita} onChange={(e) => updateCard(card.idempotencyKey, c => ({ ...c, fecha_visita: e.target.value }))} className="h-9 text-xs sm:text-sm bg-white dark:bg-zinc-950" />
                                        </div>
                                    </div>

                                    {/* Checkbox "usar como ejemplo" (solo admin) */}
                                    {esAdmin && (
                                        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                                            <Checkbox
                                                checked={card.usarComoEjemplo}
                                                onCheckedChange={(val) => updateCard(card.idempotencyKey, c => ({ ...c, usarComoEjemplo: Boolean(val) }))}
                                            />
                                            usar como ejemplo para mejorar la IA
                                        </label>
                                    )}

                                    <Button type="button" onClick={() => handleConfirmar(card)} disabled={card.saving} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm h-10">
                                        {card.saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
                                        confirmar y crear todo
                                    </Button>
                                </>
                            )}
                        </div>
                    ))}
                </CardContent>
            )}
        </Card>
    )
}
