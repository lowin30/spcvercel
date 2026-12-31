"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { 
    Building2, Package, Hammer, 
    Plus, Send, Loader2, ReceiptText, Trash2, 
    ArrowLeft, Calculator, Wand2, Zap, Tag, Check,
    Sparkles, PackagePlus, AlertTriangle, HelpCircle
} from "lucide-react"
import { formatCurrency } from "@/lib/utils"
import { toast } from "sonner"
import { saveBudgetAction } from "@/app/dashboard/tareas/actions"
import { crearProductoDesdePresupuestoAction } from "@/app/dashboard/presupuestos-finales/actions-productos"
import { ItemPresupuestoModal } from "@/components/item-presupuesto-modal"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import Link from "next/link"

interface PFCreatePlatinumFormProps {
    task: any
    catalogs: any
    initialPb?: any
    initialData?: any // Datos del presupuesto final para edición
}

export function PFCreatePlatinumForm({ task, catalogs, initialPb, initialData }: PFCreatePlatinumFormProps) {
    const router = useRouter()
    const [isSaving, setIsSaving] = useState(false)
    
    // Inicialización inteligente para edición
    const [items, setItems] = useState<any[]>(initialData?.items || [])
    const [observaciones, setObservaciones] = useState(initialData?.observaciones_admin || "")
    const [descuentoMonto, setDescuentoMonto] = useState<number>(initialData?.descuento_monto || 0)
    const [isModalOpen, setIsModalOpen] = useState(false)

    // Catálogo reactivo (permite sumar productos recién creados sin recargar)
    const [productosCatalogo, setProductosCatalogo] = useState<any[]>(catalogs?.productos || [])
    const categoriasCatalogo: { id: string; nombre: string }[] = catalogs?.categorias || []

    // Estado: Guardar ítem como producto
    const [saveProdItem, setSaveProdItem] = useState<any | null>(null)
    const [savingProd, setSavingProd] = useState(false)
    const [nuevoProd, setNuevoProd] = useState({
        nombre: "",
        categoria_id: "",
        precio: 0,
        descripcion: "",
        palabras_clave: "",
    })

    // Estado: Borrador con IA (Groq)
    const [iaOpen, setIaOpen] = useState(false)
    const [iaNotas, setIaNotas] = useState("")
    const [iaLoading, setIaLoading] = useState(false)
    const [iaResult, setIaResult] = useState<{
        resumen: string
        preguntas: string[]
        items: any[]
    } | null>(null)

    // Helper para badge de origen_precio
    const getOrigenBadge = (origen?: string | null) => {
        if (origen === 'ventas') {
            return { label: 'ventas', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60' }
        }
        if (origen === 'inflacion') {
            return { label: 'inflacion (est.)', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60' }
        }
        return { label: 'manual', cls: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700' }
    }

    const handleAbrirGuardarProducto = (item: any) => {
        setSaveProdItem(item)
        const desc = (item.descripcion || "").trim()
        setNuevoProd({
            nombre: desc.slice(0, 80),
            categoria_id: categoriasCatalogo[0]?.id || "",
            precio: Math.round(Number(item.precio) || 0),
            descripcion: desc,
            palabras_clave: "",
        })
    }

    const handleConfirmarGuardarProducto = async () => {
        if (!saveProdItem) return
        if (nuevoProd.nombre.trim().length < 2) {
            toast.error("El nombre del producto debe tener al menos 2 caracteres.")
            return
        }
        if (!nuevoProd.categoria_id) {
            toast.error("Selecciona una categoría.")
            return
        }

        setSavingProd(true)
        try {
            const res = await crearProductoDesdePresupuestoAction({
                nombre: nuevoProd.nombre.trim(),
                categoria_id: nuevoProd.categoria_id,
                precio: Math.round(Number(nuevoProd.precio) || 0),
                descripcion: nuevoProd.descripcion.trim() || null,
                palabras_clave: nuevoProd.palabras_clave.trim() || null,
            })
            if (!res.success || !res.data) {
                toast.error(res.error || "No se pudo crear el producto.")
                return
            }

            const creado = res.data
            setProductosCatalogo(prev => [creado, ...prev])
            setItems(prev => prev.map(i => i.id === saveProdItem.id ? {
                ...i,
                producto_id: creado.id,
                producto_code: creado.code,
                origen_precio: creado.origen_precio || 'manual',
            } : i))
            toast.success(`Producto #${creado.code} guardado y vinculado al ítem.`)
            setSaveProdItem(null)
        } catch (err: any) {
            toast.error(err?.message || "Error al guardar producto.")
        } finally {
            setSavingProd(false)
        }
    }

    const handleUsarNotasDeTarea = () => {
        const partes = [
            task?.descripcion ? `Tarea: ${task.descripcion}` : null,
            initialPb?.nota_pb ? `Nota PB supervisor: ${initialPb.nota_pb}` : null,
        ].filter(Boolean)
        if (partes.length === 0) {
            toast.warning("Esta tarea no tiene descripción ni nota del presupuesto base.")
            return
        }
        setIaNotas(partes.join("\n\n"))
    }

    const departamentosLabel = Array.isArray(task?.departamentos_json)
        ? task.departamentos_json
            .map((d: any) => d?.codigo)
            .filter(Boolean)
            .join(", ")
        : ""

    const handleGenerarBorradorIA = async () => {
        if (iaNotas.trim().length < 3) {
            toast.error("Escribí o pegá notas del trabajo antes de generar el borrador.")
            return
        }
        setIaLoading(true)
        try {
            const res = await fetch('/api/presupuestos/borrador-ia', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    notas: iaNotas.trim(),
                    titulo_tarea: task?.titulo || null,
                    descripcion_tarea: task?.descripcion || null,
                    nota_pb: initialPb?.nota_pb || null,
                    departamentos: departamentosLabel || null,
                }),
            })
            const data = await res.json()
            if (!res.ok || !data.success) {
                if (data.fallbackManual || data.rateLimited) {
                    toast.warning(data.error || "La IA alcanzó el límite temporal. Podés seguir cargando los ítems a mano.")
                } else {
                    toast.error(data.error || "No se pudo generar el borrador.")
                }
                return
            }
            setIaResult({
                resumen: data.resumen || "",
                preguntas: data.preguntas || [],
                items: data.items || [],
            })
            toast.success(`Borrador listo: ${(data.items || []).length} ítem(s) sugerido(s).`)
        } catch (err: any) {
            toast.error(err?.message || "Error de conexión con la IA.")
        } finally {
            setIaLoading(false)
        }
    }

    const handleVolcarItemIA = (iaItem: any) => {
        setItems(prev => [...prev, {
            id: crypto.randomUUID(),
            descripcion: iaItem.descripcion,
            cantidad: iaItem.cantidad || 1,
            precio: Math.round(Number(iaItem.precio) || 0),
            es_material: Boolean(iaItem.es_material),
            producto_id: iaItem.producto_id || null,
            producto_code: iaItem.producto_code || null,
            origen_precio: iaItem.origen_precio || null,
        }])
        toast.success("Ítem agregado al presupuesto.")
    }

    const handleVolcarTodosIA = () => {
        if (!iaResult || iaResult.items.length === 0) return
        const nuevos = iaResult.items.map((iaItem: any) => ({
            id: crypto.randomUUID(),
            descripcion: iaItem.descripcion,
            cantidad: iaItem.cantidad || 1,
            precio: Math.round(Number(iaItem.precio) || 0),
            es_material: Boolean(iaItem.es_material),
            producto_id: iaItem.producto_id || null,
            producto_code: iaItem.producto_code || null,
            origen_precio: iaItem.origen_precio || null,
        }))
        setItems(prev => [...prev, ...nuevos])
        toast.success(`${nuevos.length} ítem(s) agregados al borrador editable.`)
        setIaOpen(false)
    }

    // Totales calculados en tiempo real
    const totalMateriales = items.filter(i => i.es_material).reduce((s, i) => s + (i.cantidad * i.precio), 0)
    const totalManoObra = items.filter(i => !i.es_material).reduce((s, i) => s + (i.cantidad * i.precio), 0)
    const descuentoSugerido = Math.round(totalManoObra * 0.10) // helper 10% de MO
    const totalFinal = Math.max(0, totalMateriales + totalManoObra - descuentoMonto)

    // Referencia del Presupuesto Base (supervisor) para no cobrar por debajo
    const pbMateriales = Math.round(Number(initialPb?.materiales) || 0)
    const pbManoObra = Math.round(Number(initialPb?.mano_obra) || 0)
    const pbTotal = Math.round(Number(initialPb?.total ?? (pbMateriales + pbManoObra)) || 0)
    const tienePbReferencia = Boolean(initialPb && pbTotal > 0)
    const diferenciaVsPb = totalFinal - pbTotal
    const porDebajoPb = tienePbReferencia && totalFinal < pbTotal

    const fmtMoney = (v: number) => `$ ${Math.round(v || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`

    const renderReferenciaPB = (compacto = false) => {
        if (!tienePbReferencia) return null
        return (
            <div
                className={`rounded-xl border p-3 space-y-1.5 min-w-0 ${
                    porDebajoPb
                        ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30'
                        : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25'
                }`}
            >
                <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className={`text-[11px] font-bold uppercase tracking-wider truncate ${
                        porDebajoPb ? 'text-red-700 dark:text-red-300' : 'text-emerald-800 dark:text-emerald-300'
                    }`}>
                        ref. pb {initialPb?.code ? `(${initialPb.code})` : ''}
                    </span>
                    <span className={`text-sm font-black tabular-nums shrink-0 ${
                        porDebajoPb ? 'text-red-700 dark:text-red-300' : 'text-zinc-900 dark:text-zinc-100'
                    }`}>
                        {fmtMoney(pbTotal)}
                    </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                    <span>Mat: {fmtMoney(pbMateriales)} · M.O: {fmtMoney(pbManoObra)}</span>
                    <span className={`font-bold ${
                        porDebajoPb ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'
                    }`}>
                        {diferenciaVsPb >= 0 ? `+${fmtMoney(diferenciaVsPb)} sobre pb` : `-${fmtMoney(Math.abs(diferenciaVsPb))} bajo pb`}
                    </span>
                </div>
                {porDebajoPb && (
                    <p className="text-[11px] font-semibold text-red-700 dark:text-red-300 flex items-center gap-1 pt-0.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        cuidado: estás cobrando menos que el presupuesto base.
                    </p>
                )}
                {!compacto && initialPb?.nota_pb && (
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 italic pt-1 border-t border-zinc-200/70 dark:border-zinc-800 line-clamp-2">
                        {initialPb.nota_pb}
                    </p>
                )}
            </div>
        )
    }

    const handleAddItem = (item: any) => {
        setItems([...items, { ...item, id: crypto.randomUUID() }])
    }

    const removeItem = (id: number | string) => {
        setItems(items.filter(i => i.id !== id))
    }

    const updateItem = (id: number | string, field: string, value: any) => {
        setItems(items.map(i => i.id === id ? { ...i, [field]: value } : i))
    }

    const handleClonarDeBase = () => {
        if (!initialPb || !initialPb.items_json) {
            toast.error("no hay ítems en el presupuesto base para clonar.")
            return
        }
        const clonedItems = initialPb.items_json.map((i: any) => ({
            descripcion: i.descripcion,
            cantidad: i.cantidad || 1,
            precio: i.precio || 0,
            es_material: i.es_material ?? !!i.es_producto ?? true,
            id: crypto.randomUUID()
        }))
        setItems([...items, ...clonedItems])
        toast.success(`${clonedItems.length} ítems clonados del presupuesto base.`)
    }

    const handleSave = async () => {
        if (items.length === 0) {
            toast.error("debes agregar al menos un ítem al presupuesto.")
            return
        }
        const itemConVariable = items.find(i => /\{[^}]+\}/.test(i.descripcion || ""))
        if (itemConVariable) {
            const vars = (itemConVariable.descripcion.match(/\{[^}]+\}/g) || []).join(", ")
            toast.error(`Completá las variables pendientes (${vars}) antes de guardar el presupuesto.`)
            return
        }

        setIsSaving(true)
        try {
            const res = await saveBudgetAction({
                tipo: 'final',
                isEditing: !!initialData,
                budgetId: initialData?.id,
                budgetData: {
                    id_tarea: task.id,
                    id_presupuesto_base: initialData?.id_presupuesto_base || initialPb?.id || null,
                    id_administrador: task.id_administrador,
                    id_edificio: task.id_edificio,
                    total: totalFinal,
                    materiales: totalMateriales,
                    mano_obra: totalManoObra,
                    descuento_monto: descuentoMonto,
                    observaciones_admin: observaciones,
                    id_estado: initialData?.id_estado || 1 // Mantener estado actual si es edición o 1 (Borrador) si es nuevo
                },
                items: items.map(i => ({
                    id: i.id && typeof i.id === 'number' ? i.id : undefined, // Importante para la sincronización de la server action
                    descripcion: i.descripcion,
                    cantidad: i.cantidad,
                    precio: i.precio,
                    es_material: i.es_material,
                    producto_id: i.producto_id || null
                }))
            })

            if (res.success) {
                toast.success(initialData ? "presupuesto final actualizado con éxito." : "presupuesto final creado con éxito.")
                router.push(`/dashboard/tareas/${task.id}`)
                router.refresh()
            } else {
                toast.error(res.message || "error al guardar el presupuesto.")
            }
        } catch (e: any) {
            toast.error(e.message)
        } finally {
            setIsSaving(false)
        }
    }

    return (
        <div className="min-h-screen bg-background">
            <div className="space-y-6 max-w-6xl mx-auto pb-20 p-4 sm:p-6">
                
                {/* Header Platinum Contextual */}
                <div className="flex items-center justify-between gap-4 bg-card p-4 rounded-3xl border border-border shadow-sm">
                    <div className="flex items-center gap-4">
                        <Button variant="ghost" size="icon" asChild className="rounded-full h-10 w-10 hover:bg-accent text-muted-foreground">
                            <Link href={`/dashboard/tareas/${task?.id || ''}`}>
                                <ArrowLeft className="h-5 w-5" />
                            </Link>
                        </Button>
                        <div>
                            <h2 className="text-xl font-black text-foreground tracking-tight italic">
                                {initialData ? `editando ${initialData.code}` : (task?.titulo || 'nuevo presupuesto')}
                            </h2>
                            <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-bold uppercase tracking-widest mt-0.5">
                                <Building2 className="h-3 w-3" />
                                {task?.nombre_edificio || 'edificio no identificado'}
                            </div>
                        </div>
                    </div>
                    <div className="hidden sm:flex flex-col items-end">
                        <span className="text-[10px] font-black text-muted-foreground uppercase tracking-tighter">total estimado</span>
                        <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tracking-tighter">
                            {formatCurrency(totalFinal)}
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                    {/* Referencia rapida PB - visible arriba en movil */}
                    {tienePbReferencia && (
                        <div className="lg:hidden min-w-0">
                            {renderReferenciaPB(true)}
                        </div>
                    )}

                    {/* Editor de Ítems (Lado Izquierdo) */}
                    <div className="lg:col-span-2 space-y-4 min-w-0">
                        {/* Asistente Borrador IA (Groq) */}
                        <Card className="bg-white dark:bg-zinc-950 border border-indigo-200 dark:border-indigo-900/60 shadow-sm overflow-hidden rounded-2xl">
                            <div className="p-3 sm:p-4 flex items-center justify-between gap-2 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-200/70 dark:border-indigo-900/40">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                    <span className="text-xs sm:text-sm font-bold text-indigo-900 dark:text-indigo-200 truncate">
                                        borrador con ia (groq)
                                    </span>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setIaOpen(v => !v)}
                                    className="h-7 px-2.5 text-xs shrink-0 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300"
                                >
                                    {iaOpen ? 'ocultar' : 'abrir'}
                                </Button>
                            </div>

                            {iaOpen && (
                                <CardContent className="p-3 sm:p-4 space-y-3">
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <Label htmlFor="ia-notas" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                                                notas del trabajo (o pega lo que te dijo el supervisor)
                                            </Label>
                                            {(task?.descripcion || initialPb?.nota_pb) && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={handleUsarNotasDeTarea}
                                                    className="h-6 px-2 text-[11px] text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                                                >
                                                    <Wand2 className="h-3 w-3 mr-1" />
                                                    usar nota del pb / tarea
                                                </Button>
                                            )}
                                        </div>
                                        <Textarea
                                            id="ia-notas"
                                            value={iaNotas}
                                            onChange={(e) => setIaNotas(e.target.value)}
                                            placeholder="ej: 5c, cielo raso baño y cocina afectado por filtracion, masillado completo y pintura (M.O y material)..."
                                            rows={3}
                                            className="text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800"
                                        />
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={handleGenerarBorradorIA}
                                            disabled={iaLoading || iaNotas.trim().length < 3}
                                            className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                                        >
                                            {iaLoading ? (
                                                <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> armando borrador...</>
                                            ) : (
                                                <><Sparkles className="h-3.5 w-3.5 mr-1.5" /> armar borrador con ia</>
                                            )}
                                        </Button>
                                    </div>

                                    {iaResult && (
                                        <div className="space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                                            {iaResult.resumen && (
                                                <p className="text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900/60 p-2.5 rounded-lg border border-zinc-200/70 dark:border-zinc-800">
                                                    {iaResult.resumen}
                                                </p>
                                            )}

                                            {iaResult.preguntas.length > 0 && (
                                                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-2.5 space-y-1">
                                                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                                                        <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                                                        preguntas para afinar el precio
                                                    </div>
                                                    <ul className="list-disc pl-4 space-y-0.5 text-xs text-amber-900 dark:text-amber-200">
                                                        {iaResult.preguntas.map((q, qi) => (
                                                            <li key={qi}>{q}</li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}

                                            <div className="space-y-2">
                                                {iaResult.items.map((iaItem, idx) => {
                                                    const badge = iaItem.origen_precio ? getOrigenBadge(iaItem.origen_precio) : null
                                                    return (
                                                        <div
                                                            key={idx}
                                                            className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-2.5 space-y-1.5"
                                                        >
                                                            <div className="flex items-start justify-between gap-2">
                                                                <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 leading-relaxed flex-1">
                                                                    {iaItem.descripcion}
                                                                </p>
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() => handleVolcarItemIA(iaItem)}
                                                                    className="h-7 px-2 text-[11px] shrink-0"
                                                                >
                                                                    <Plus className="h-3 w-3 mr-1" /> agregar
                                                                </Button>
                                                            </div>
                                                            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                                                {iaItem.producto_code ? (
                                                                    <Badge variant="outline" className="text-[10px]">
                                                                        #{iaItem.producto_code} {iaItem.producto_nombre}
                                                                    </Badge>
                                                                ) : (
                                                                    <Badge variant="outline" className="text-[10px] border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30">
                                                                        <AlertTriangle className="h-2.5 w-2.5 mr-1" /> a cotizar
                                                                    </Badge>
                                                                )}
                                                                {badge && (
                                                                    <span className={`px-1.5 py-0.5 rounded border font-semibold ${badge.cls}`}>
                                                                        {badge.label}
                                                                    </span>
                                                                )}
                                                                <span className="font-bold tabular-nums text-zinc-800 dark:text-zinc-200 ml-auto">
                                                                    {iaItem.cantidad} × {formatCurrency(iaItem.precio)}
                                                                </span>
                                                            </div>
                                                            {iaItem.motivo && (
                                                                <p className="text-[10px] text-muted-foreground italic">{iaItem.motivo}</p>
                                                            )}
                                                        </div>
                                                    )
                                                })}
                                            </div>

                                            {iaResult.items.length > 0 && (
                                                <Button
                                                    type="button"
                                                    onClick={handleVolcarTodosIA}
                                                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                                                >
                                                    <Check className="h-3.5 w-3.5 mr-1.5" />
                                                    agregar todos los ítems al presupuesto ({iaResult.items.length})
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </CardContent>
                            )}
                        </Card>

                        <Card className="bg-card border-border shadow-2xl overflow-hidden rounded-3xl">
                            <CardHeader className="border-b border-border/50 bg-secondary/30">
                                <div className="flex items-center justify-between">
                                    <CardTitle className="text-sm font-black flex items-center gap-2 text-muted-foreground">
                                        <ReceiptText className="h-4 w-4 text-indigo-500" />
                                        desglose de ítems
                                    </CardTitle>
                                    {initialPb && (
                                        <Button 
                                            variant="outline" 
                                            size="sm" 
                                            className="h-7 text-[10px] font-black border-border hover:bg-accent text-muted-foreground gap-1.5"
                                            onClick={handleClonarDeBase}
                                        >
                                            <Wand2 className="h-3 w-3" />
                                            clonar base
                                        </Button>
                                    )}
                                </div>
                            </CardHeader>
                            <CardContent className="p-0">
                                <div className="divide-y divide-border">
                                    {items.length === 0 ? (
                                        <div className="p-12 text-center space-y-4">
                                            <div className="h-16 w-16 rounded-full bg-secondary flex items-center justify-center mx-auto ring-1 ring-border">
                                                <Package className="h-8 w-8 text-muted-foreground" />
                                            </div>
                                            <div>
                                                <p className="text-sm font-bold text-muted-foreground">no hay ítems cargados</p>
                                                <p className="text-[11px] text-muted-foreground uppercase tracking-tight mt-1">presioná el botón &quot;+&quot; para empezar</p>
                                            </div>
                                        </div>
                                    ) : (
                                        items.map((item, idx) => (
                                            <div key={item.id || idx} className="p-3.5 sm:p-5 flex flex-col gap-3 group hover:bg-secondary/30 transition-all border-b last:border-b-0 border-border/60">
                                                {/* Fila Superior: Indice + Textarea de Descripcion a ancho completo */}
                                                <div className="flex items-start gap-3 w-full">
                                                    <span className="text-[10px] font-mono font-bold text-muted-foreground bg-secondary px-2 py-1 rounded-md mt-1 shrink-0 select-none border border-border/50">
                                                        #{idx + 1}
                                                    </span>
                                                    <div className="flex-1 min-w-0">
                                                        <Textarea 
                                                            value={item.descripcion}
                                                            onChange={(e) => updateItem(item.id, 'descripcion', e.target.value)}
                                                            placeholder="descripción detallada del ítem o trabajo..."
                                                            rows={3}
                                                            className="text-sm font-semibold bg-secondary/20 hover:bg-secondary/40 focus:bg-background border border-border/50 focus:border-indigo-500/50 p-3 rounded-xl transition-all text-foreground resize-y min-h-[72px] w-full shadow-none focus-visible:ring-1 focus-visible:ring-indigo-500/30 leading-relaxed"
                                                        />
                                                    </div>
                                                </div>

                                                {/* Fila Inferior: Controles de tipo, cantidad, precio, subtotal y eliminar */}
                                                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 w-full pt-2.5 border-t border-border/40">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => updateItem(item.id, 'es_material', !item.es_material)}
                                                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-black tracking-widest uppercase transition-all active:scale-95 border ${
                                                                item.es_material 
                                                                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 border-blue-500/20' 
                                                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 border-amber-500/20'
                                                            }`}
                                                        >
                                                            {item.es_material ? <Package className="h-3 w-3" /> : <Hammer className="h-3 w-3" />}
                                                            {item.es_material ? 'material' : 'servicio'}
                                                            <div className={`h-3 w-3 rounded-sm border border-current flex items-center justify-center ml-0.5 ${item.es_material ? 'bg-blue-500/20' : 'bg-transparent'}`}>
                                                                {item.es_material && <Check className="h-2.5 w-2.5 stroke-[4px]" />}
                                                            </div>
                                                        </button>

                                                        {item.producto_id ? (() => {
                                                            const prodInfo = productosCatalogo.find(p => String(p.id) === String(item.producto_id))
                                                            const code = item.producto_code || prodInfo?.code
                                                            const origen = item.origen_precio || prodInfo?.origen_precio
                                                            const badge = origen ? getOrigenBadge(origen) : null
                                                            return (
                                                                <>
                                                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border ${badge ? badge.cls : 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700'}`}>
                                                                        {code ? `#${code}` : 'vinculado'}{badge ? ` · ${badge.label}` : ''}
                                                                    </span>
                                                                    {prodInfo?.descripcion && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                updateItem(item.id, 'descripcion', prodInfo.descripcion)
                                                                                toast.success("Descripción original del catálogo aplicada.")
                                                                            }}
                                                                            className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline px-1"
                                                                            title="Reemplazar por la descripción original guardada en el catálogo"
                                                                        >
                                                                            usar desc. catálogo
                                                                        </button>
                                                                    )}
                                                                </>
                                                            )
                                                        })() : (
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() => handleAbrirGuardarProducto(item)}
                                                                className="h-6 px-2 text-[10px] font-bold border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                                            >
                                                                <PackagePlus className="h-3 w-3 mr-1" />
                                                                guardar como producto
                                                            </Button>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center gap-4 flex-wrap sm:flex-nowrap justify-end">
                                                        <div className="flex items-center gap-2 bg-secondary/40 px-2.5 py-1 rounded-xl border border-border/40">
                                                            <div className="flex items-center gap-1">
                                                                <span className="text-[10px] font-bold text-muted-foreground uppercase">cant:</span>
                                                                <Input 
                                                                    type="number"
                                                                    value={item.cantidad}
                                                                    onChange={(e) => updateItem(item.id, 'cantidad', parseFloat(e.target.value) || 0)}
                                                                    className="h-7 w-14 text-xs font-bold text-center bg-background border border-border/60 rounded-lg focus-visible:ring-1 focus-visible:ring-indigo-500/30"
                                                                />
                                                            </div>
                                                            <span className="text-muted-foreground font-bold text-xs">×</span>
                                                            <div className="flex items-center gap-1">
                                                                <span className="text-[10px] font-bold text-muted-foreground">$</span>
                                                                <Input 
                                                                    type="number"
                                                                    value={item.precio}
                                                                    onChange={(e) => updateItem(item.id, 'precio', parseFloat(e.target.value) || 0)}
                                                                    className="h-7 w-24 sm:w-28 text-xs font-bold pl-2 bg-background border border-border/60 rounded-lg focus-visible:ring-1 focus-visible:ring-indigo-500/30"
                                                                />
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-3 shrink-0">
                                                            <div className="text-right">
                                                                <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-tight">subtotal</p>
                                                                <p className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                                                                    {formatCurrency(item.cantidad * item.precio)}
                                                                </p>
                                                            </div>
                                                            <Button 
                                                                size="icon" 
                                                                variant="ghost" 
                                                                className="h-8 w-8 text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-full transition-colors"
                                                                onClick={() => removeItem(item.id)}
                                                                title="eliminar ítem"
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                                
                                <div className="p-4 bg-secondary/20 border-t border-border/50">
                                    <Button 
                                        onClick={() => setIsModalOpen(true)}
                                        className="w-full h-12 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl shadow-xl transition-all active:scale-[0.98] border-none"
                                    >
                                        <Plus className="h-5 w-5 mr-2 stroke-[3px]" />
                                        AGREGAR ÍTEM
                                    </Button>

                                    <ItemPresupuestoModal
                                        open={isModalOpen}
                                        setOpen={setIsModalOpen}
                                        productosInyectados={productosCatalogo}
                                        categoriasInyectadas={categoriasCatalogo}
                                        onSave={(item: any) => {
                                            setItems([...items, { ...item, id: crypto.randomUUID() }])
                                            setIsModalOpen(false)
                                        }}
                                    />

                                    {/* Modal Guardar Ítem como Nuevo Producto */}
                                    <Dialog open={!!saveProdItem} onOpenChange={(o) => { if (!o) setSaveProdItem(null) }}>
                                        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-xl">
                                            <DialogHeader>
                                                <DialogTitle className="flex items-center gap-2 text-base">
                                                    <PackagePlus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                                    guardar como nuevo producto
                                                </DialogTitle>
                                                <DialogDescription className="text-xs">
                                                    se guardara en el catalogo con origen &quot;manual&quot; y quedara vinculado a este ítem.
                                                </DialogDescription>
                                            </DialogHeader>
                                            <div className="space-y-3 py-1">
                                                <div className="space-y-1">
                                                    <Label htmlFor="np-nombre" className="text-xs">nombre del producto</Label>
                                                    <Input
                                                        id="np-nombre"
                                                        value={nuevoProd.nombre}
                                                        onChange={(e) => setNuevoProd(p => ({ ...p, nombre: e.target.value }))}
                                                        placeholder="ej: pintura cielo raso baño y cocina"
                                                        className="text-sm"
                                                    />
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    <div className="space-y-1">
                                                        <Label className="text-xs">categoría</Label>
                                                        <Select
                                                            value={nuevoProd.categoria_id}
                                                            onValueChange={(v) => setNuevoProd(p => ({ ...p, categoria_id: v }))}
                                                        >
                                                            <SelectTrigger className="w-full min-w-0 [&>span]:truncate text-sm">
                                                                <SelectValue placeholder="Elegir..." />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                {categoriasCatalogo.map(c => (
                                                                    <SelectItem key={c.id} value={c.id}>{c.nombre}</SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label htmlFor="np-precio" className="text-xs">precio unitario ($)</Label>
                                                        <Input
                                                            id="np-precio"
                                                            type="number"
                                                            min={0}
                                                            value={nuevoProd.precio}
                                                            onChange={(e) => setNuevoProd(p => ({ ...p, precio: Math.round(parseFloat(e.target.value) || 0) }))}
                                                            className="text-sm"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="space-y-1">
                                                    <Label htmlFor="np-claves" className="text-xs">palabras clave (opcional, separadas por coma)</Label>
                                                    <Input
                                                        id="np-claves"
                                                        value={nuevoProd.palabras_clave}
                                                        onChange={(e) => setNuevoProd(p => ({ ...p, palabras_clave: e.target.value }))}
                                                        placeholder="ej: filtracion, humedad, enduido, masillado"
                                                        className="text-sm"
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <Label htmlFor="np-desc" className="text-xs">descripción (opcional)</Label>
                                                    <Textarea
                                                        id="np-desc"
                                                        rows={2}
                                                        value={nuevoProd.descripcion}
                                                        onChange={(e) => setNuevoProd(p => ({ ...p, descripcion: e.target.value }))}
                                                        className="text-xs resize-none"
                                                    />
                                                </div>
                                            </div>
                                            <DialogFooter className="gap-2">
                                                <Button variant="outline" onClick={() => setSaveProdItem(null)} disabled={savingProd}>
                                                    cancelar
                                                </Button>
                                                <Button
                                                    onClick={handleConfirmarGuardarProducto}
                                                    disabled={savingProd}
                                                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                                >
                                                    {savingProd ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <PackagePlus className="h-4 w-4 mr-1.5" />}
                                                    guardar y vincular
                                                </Button>
                                            </DialogFooter>
                                        </DialogContent>
                                    </Dialog>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="bg-card border-border rounded-3xl overflow-hidden">
                            <CardContent className="p-4 space-y-3">
                                <label className="text-[11px] font-black text-muted-foreground uppercase tracking-widest px-1">observaciones administrativas</label>
                                <Textarea 
                                    placeholder="notas internas, aclaraciones sobre materiales o tiempos..."
                                    className="bg-secondary/30 border-border text-foreground text-sm min-h-[100px] focus:ring-1 focus:ring-indigo-500/50"
                                    value={observaciones}
                                    onChange={(e) => setObservaciones(e.target.value)}
                                />
                            </CardContent>
                        </Card>
                    </div>

                    {/* Resumen Financiero (Lado Derecho) */}
                    <div className="space-y-4">
                        <Card className="bg-card border-border shadow-2xl rounded-3xl overflow-hidden">
                            <CardHeader className="bg-secondary/30 border-b border-border/50">
                                <CardTitle className="text-sm font-black text-muted-foreground flex items-center gap-2">
                                    <Calculator className="h-4 w-4 text-emerald-500" />
                                    resumen final
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="pt-6 space-y-6">
                                <div className="space-y-4">
                                    <SummaryRow 
                                        icon={<Package className="h-3 w-3" />} 
                                        label="total materiales" 
                                        value={totalMateriales} 
                                        color="text-blue-600 dark:text-blue-400"
                                    />
                                    <SummaryRow 
                                        icon={<Hammer className="h-3 w-3" />} 
                                        label="mano de obra" 
                                        value={totalManoObra} 
                                        color="text-amber-600 dark:text-amber-400"
                                    />

                                    {/* campo de descuento — visible solo cuando hay mano de obra */}
                                    {totalManoObra > 0 && (
                                        <div className="pt-3 border-t border-border/50 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-black text-muted-foreground uppercase tracking-widest flex items-center gap-1.5">
                                                    <Tag className="h-3 w-3 text-rose-500" />
                                                    descuento
                                                </span>
                                                {descuentoSugerido > 0 && descuentoMonto === 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setDescuentoMonto(descuentoSugerido)}
                                                        className="text-[9px] font-black text-rose-500/70 hover:text-rose-500 underline underline-offset-2 transition-colors"
                                                    >
                                                        aplicar 10% ({formatCurrency(descuentoSugerido)})
                                                    </button>
                                                )}
                                                {descuentoMonto > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setDescuentoMonto(0)}
                                                        className="text-[9px] font-black text-muted-foreground hover:text-rose-500 underline underline-offset-2 transition-colors"
                                                    >
                                                        quitar descuento
                                                    </button>
                                                )}
                                            </div>
                                            <div className="relative">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">$</span>
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    max={totalManoObra}
                                                    value={descuentoMonto || ''}
                                                    onChange={(e) => {
                                                        const v = Math.round(parseFloat(e.target.value) || 0)
                                                        setDescuentoMonto(Math.min(v, totalManoObra))
                                                    }}
                                                    placeholder="0"
                                                    className="pl-7 h-9 bg-secondary/50 border-none text-sm font-black focus-visible:ring-1 focus-visible:ring-rose-500/30 text-rose-600 dark:text-rose-400"
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <div className="pt-4 border-t border-border space-y-1 text-right">
                                        <p className="text-[11px] font-black text-muted-foreground uppercase tracking-widest">total del presupuesto</p>
                                        <p className="text-3xl font-black text-foreground tracking-tighter">
                                            {formatCurrency(totalFinal)}
                                        </p>
                                        {descuentoMonto > 0 && (
                                            <p className="text-[10px] text-rose-500 font-bold">
                                                descuento aplicado: -{formatCurrency(descuentoMonto)}
                                            </p>
                                        )}
                                    </div>

                                    {/* Referencia PB en vivo (PC y resumen) */}
                                    {tienePbReferencia && (
                                        <div className="pt-2">
                                            {renderReferenciaPB(false)}
                                        </div>
                                    )}
                                </div>

                                <Button 
                                    className="w-full h-14 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-black text-base rounded-2xl shadow-lg shadow-indigo-500/10 transition-all active:scale-[0.98] group"
                                    onClick={handleSave}
                                    disabled={isSaving || items.length === 0}
                                >
                                    {isSaving ? (
                                        <Loader2 className="h-5 w-5 animate-spin mr-2" />
                                    ) : (
                                        <Send className="h-5 w-5 mr-2 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
                                    )}
                                    GUARDAR PRESUPUESTO
                                </Button>
                                
                                <p className="text-[9px] text-muted-foreground text-center uppercase font-bold px-4 leading-normal">
                                    al guardar el presupuesto se creará un registro granular en la base de datos permitiendo futuras auditorías
                                </p>
                            </CardContent>
                        </Card>

                        {/* Info de Tarea Contextual */}
                        <div className="p-5 bg-indigo-500/5 rounded-3xl border border-indigo-500/10 space-y-3">
                            <div className="flex items-center gap-2 text-indigo-500">
                                <Zap className="h-4 w-4" />
                                <span className="text-[11px] font-black uppercase tracking-widest">adn de la tarea</span>
                            </div>
                            <div className="space-y-2">
                                <InfoField label="id tarea" value={`#${task?.id || '?'}`} />
                                <InfoField label="administrador" value={task?.nombre_administrador || 'S/A'} />
                                <InfoField label="referencia pb" value={initialPb?.code || 'sin base asignada'} />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

function SummaryRow({ icon, label, value, color }: any) {
    return (
        <div className="flex justify-between items-center text-xs">
            <span className="text-muted-foreground font-bold uppercase tracking-wider flex items-center gap-2">
                {icon}
                {label}
            </span>
            <span className={`font-black tracking-tight ${color}`}>{formatCurrency(value)}</span>
        </div>
    )
}

function InfoField({ label, value }: { label: string, value: string }) {
    return (
        <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-tighter">{label}</span>
            <span className="text-sm font-black text-foreground truncate">{value}</span>
        </div>
    )
}
