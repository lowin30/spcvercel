"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
    Bot,
    CheckCircle2,
    History,
    Loader2,
    Play,
    RotateCcw,
    Save,
    Sparkles,
    XCircle,
} from "lucide-react"
import { toast } from "sonner"
import {
    actualizarAgenteIAAction,
    listarAgentesYEjecucionesAction,
    restaurarVersionAgenteAction,
    toggleUsarComoEjemploAction,
} from "@/app/dashboard/configuracion/ia-agentes-actions"

interface AgenteRow {
    id: string
    slug: string
    nombre: string
    modelo: string
    instrucciones: string
    activo: boolean
    version: number
    historial: any[]
    updated_at: string
}

interface EjecucionRow {
    id: string
    agente_slug: string
    agente_version: number
    mensaje: string
    propuesta: any
    confirmado: any
    estado: string
    usar_como_ejemplo: boolean
    es_examen: boolean
    entidad_tipo: string | null
    entidad_id: string | null
    created_at: string
}

interface ExamCase {
    id: string
    fecha_mensaje: string | null
    mensaje: string
    esperado: string
    confirmadoPorUsuario: boolean
    resultado?: string
    ok?: boolean | null
    running?: boolean
}

const DEFAULT_EXAM_CASES: ExamCase[] = [
    {
        id: "M1",
        fecha_mensaje: null,
        mensaje: "Buenas tardes Jesús, necesito que en el 4E de Billinghurst vea y presupueste cambio de columna de desagüe de cocina. Llame al propietario para pasar el lunes por favor",
        esperado: "Billinghurst 2465 | 4E | antecedentes incluye 527 | pregunta fecha | sin contactos falsos",
        confirmadoPorUsuario: false,
    },
    {
        id: "M2",
        fecha_mensaje: null,
        mensaje: "Buen dia Jesus, le paso de Bulnes 747 5*C 15-6381-4488 coordinar para ver trabajo de pintura.   Se llama Cristian",
        esperado: "Bulnes 747 | 5C | Cristian 15-6381-4488 | antecedente 525",
        confirmadoPorUsuario: false,
    },
    {
        id: "M3",
        fecha_mensaje: null,
        mensaje: "Hola Jesus, debe estar trabajando en Billinghurst con tema gas.  Le paso para ver en Bme Mitre 3*D una humedad, se llama Ana Iglesias 11-3190-7946.  Alli le habia pasado hace unos dias el 2*C tambien",
        esperado: "1 pedido | Mitre 4483 | 3D | Ana Iglesias 11-3190-7946 | vinculada 521",
        confirmadoPorUsuario: false,
    },
    {
        id: "M4",
        fecha_mensaje: null,
        mensaje: "Tambien necesito presupuesto para pintar las puertas exteriores de planta baja de los dos ascensores.  Solo la exterior de ambos lados.  Esto es en Bulnes 747",
        esperado: "Bulnes 747 | sin depto | vinculada 522",
        confirmadoPorUsuario: false,
    },
    {
        id: "M5",
        fecha_mensaje: null,
        mensaje: "Buen día Jesús le pasó contacto del 2C se Bme Mitre 4483 para ver un problema de humedad desde baño al dormitorio",
        esperado: "Mitre 4483 | 2C | sin contactos falsos | vinculada 520",
        confirmadoPorUsuario: false,
    },
    {
        id: "M8",
        fecha_mensaje: null,
        mensaje: "Buen dia jesus, le paso de Bulnes 747 el 2*A hay que reparar llave de paso",
        esperado: "Bulnes 747 | 2A | vinculada 515",
        confirmadoPorUsuario: false,
    },
    {
        id: "M10",
        fecha_mensaje: "2026-11-13",
        mensaje: "Hola Jesus, en Bulnes 747 4*A aparecio de nuevo la humedad donde se reparó, le paso los datos para coordinar ver que paso . Rodrigo / +54 9 11 6896-4826",
        esperado: "reclamo | Bulnes 747 | 4A | Rodrigo +54 9 11 6896-4826",
        confirmadoPorUsuario: false,
    },
    {
        id: "M11",
        fecha_mensaje: null,
        mensaje: "Buenas noches Jesús mañana a la mañana podrá mandar un gasista a ver una llave de paso general que pierde en el 15B de Billinghurst 2465",
        esperado: "Billinghurst 2465 | 15B | vinculada 502 | pregunta fecha",
        confirmadoPorUsuario: false,
    },
    {
        id: "M12",
        fecha_mensaje: "2026-10-23",
        mensaje: "El lunes necesitaria que mande un plomero al Local Inmobiliaria de Pichincha 84 luego de las 1130 por una filtracion que perjudica a nustro Hall, cualquier cosa llame a Hector el encargado. Y en Bulnes 609 4*B Liliana se le descascaro la pintura que hicimos",
        esperado: "2 pedidos: pichincha 84 sin depto Hector encargado | Bulnes 609 4B Liliana reclamo 458",
        confirmadoPorUsuario: false,
    },
]

export function AgentesIAManager() {
    const [loading, setLoading] = useState(true)
    const [agentes, setAgentes] = useState<AgenteRow[]>([])
    const [ejecuciones, setEjecuciones] = useState<EjecucionRow[]>([])
    const [selectedSlug, setSelectedSlug] = useState("tareas")
    const [editInstrucciones, setEditInstrucciones] = useState("")
    const [editModelo, setEditModelo] = useState("")
    const [editActivo, setEditActivo] = useState(true)
    const [saving, setSaving] = useState(false)
    const [restoringVersion, setRestoringVersion] = useState<number | null>(null)
    const [examCases, setExamCases] = useState<ExamCase[]>(DEFAULT_EXAM_CASES)
    const [runningExam, setRunningExam] = useState(false)
    const [examAdminId, setExamAdminId] = useState("6")

    const loadAll = async () => {
        setLoading(true)
        const res = await listarAgentesYEjecucionesAction()
        if (!res.success) {
            toast.error(res.error || "No se pudieron cargar los agentes IA.")
            setLoading(false)
            return
        }
        setAgentes(res.agentes as AgenteRow[])
        setEjecuciones(res.ejecuciones as EjecucionRow[])
        const sel = (res.agentes as AgenteRow[]).find(a => a.slug === selectedSlug) || (res.agentes as AgenteRow[])[0]
        if (sel) {
            setSelectedSlug(sel.slug)
            setEditInstrucciones(sel.instrucciones || "")
            setEditModelo(sel.modelo || "openai/gpt-oss-120b")
            setEditActivo(Boolean(sel.activo))
        }
        setLoading(false)
    }

    useEffect(() => {
        loadAll()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const selectedAgent = agentes.find(a => a.slug === selectedSlug) || null

    const handleSelectAgent = (slug: string) => {
        setSelectedSlug(slug)
        const found = agentes.find(a => a.slug === slug)
        if (found) {
            setEditInstrucciones(found.instrucciones || "")
            setEditModelo(found.modelo || "openai/gpt-oss-120b")
            setEditActivo(Boolean(found.activo))
        }
    }

    const handleSaveAgent = async () => {
        if (!selectedAgent) return
        setSaving(true)
        const res = await actualizarAgenteIAAction({
            slug: selectedAgent.slug,
            instrucciones: editInstrucciones,
            modelo: editModelo,
            activo: editActivo,
        })
        setSaving(false)
        if (!res.success || !res.agente) {
            toast.error(res.error || "Error guardando agente.")
            return
        }
        toast.success(`Agente "${res.agente.slug}" actualizado a versión v${res.agente.version}.`)
        await loadAll()
    }

    const handleRestore = async (version: number) => {
        if (!selectedAgent) return
        setRestoringVersion(version)
        const res = await restaurarVersionAgenteAction({ slug: selectedAgent.slug, version })
        setRestoringVersion(null)
        if (!res.success) {
            toast.error(res.error || "No se pudo restaurar la versión.")
            return
        }
        toast.success(`Versión v${version} restaurada (guardada como v${res.agente?.version}).`)
        await loadAll()
    }

    const handleToggleEjemplo = async (id: string, nextVal: boolean) => {
        const res = await toggleUsarComoEjemploAction({ id, usar_como_ejemplo: nextVal })
        if (!res.success) {
            toast.error(res.error || "No se pudo actualizar el ejemplo.")
            return
        }
        setEjecuciones(prev => prev.map(e => (e.id === id ? { ...e, usar_como_ejemplo: nextVal } : e)))
        toast.success(nextVal ? "Marcado como ejemplo para la IA." : "Quitado de los ejemplos.")
    }

    const handleConfirmarTodosEsperados = () => {
        setExamCases(prev => prev.map(c => ({ ...c, confirmadoPorUsuario: true })))
        toast.success("Respuestas esperadas confirmadas. Ya podés ejecutar el examen.")
    }

    const handleRunExam = async () => {
        const pendientes = examCases.filter(c => !c.confirmadoPorUsuario)
        if (pendientes.length > 0) {
            toast.error("Primero confirmá las respuestas esperadas antes de puntuar.")
            return
        }
        setRunningExam(true)
        for (let i = 0; i < examCases.length; i++) {
            const tc = examCases[i]
            setExamCases(prev => prev.map(c => (c.id === tc.id ? { ...c, running: true } : c)))
            try {
                const res = await fetch("/api/tareas/borrador-ia", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        mensaje: tc.mensaje,
                        id_administrador: examAdminId ? Number(examAdminId) : null,
                        fecha_mensaje: tc.fecha_mensaje,
                        es_examen: true,
                    }),
                })
                const data = await res.json()
                const resumen = data.success
                    ? (data.pedidos || [])
                        .map((item: any) => {
                            const p = item.propuesta
                            const deps = (p.departamentos || []).map((d: any) => d.codigo).join(",") || "sin depto"
                            const cons = (p.contactos || []).map((x: any) => x.nombreReal).join(",") || "sin contacto"
                            const ants = (item.antecedentes || []).map((a: any) => a.id).join(",")
                            return `${p.tipo} | ed:${p.id_edificio ?? "?"} | ${deps} | ${cons} | vinc:${p.id_tarea_relacionada ?? "-"} | ant:[${ants}]`
                        })
                        .join(" || ")
                    : `ERROR: ${data.error || res.status}`

                setExamCases(prev => prev.map(c => (c.id === tc.id ? { ...c, running: false, resultado: resumen, ok: null } : c)))
            } catch (err: any) {
                setExamCases(prev => prev.map(c => (c.id === tc.id ? { ...c, running: false, resultado: `ERROR: ${err?.message}`, ok: false } : c)))
            }
            // Pausa para respetar el limite TPM de Groq
            if (i < examCases.length - 1) {
                await new Promise(r => setTimeout(r, 15000))
            }
        }
        setRunningExam(false)
        await loadAll()
        toast.success("Examen finalizado (0 tareas reales creadas). Marcá OK/Falla en cada caso.")
    }

    const aprobados = examCases.filter(c => c.ok === true).length
    const puntuados = examCases.filter(c => c.ok !== null && c.ok !== undefined).length

    if (loading) {
        return (
            <div className="flex items-center justify-center p-10 text-sm text-zinc-500 dark:text-zinc-400">
                <Loader2 className="h-4 w-4 animate-spin mr-2" /> cargando agentes ia...
            </div>
        )
    }

    const historial = Array.isArray(selectedAgent?.historial) ? [...selectedAgent!.historial].reverse() : []

    return (
        <div className="space-y-4">
            <Tabs defaultValue="agentes" className="w-full">
                <TabsList className="h-auto flex flex-wrap gap-1 p-1 bg-zinc-100 dark:bg-zinc-900">
                    <TabsTrigger value="agentes" className="text-xs"><Bot className="h-3.5 w-3.5 mr-1" /> agentes e historial</TabsTrigger>
                    <TabsTrigger value="ejemplos" className="text-xs"><Sparkles className="h-3.5 w-3.5 mr-1" /> aprendizaje y ejemplos</TabsTrigger>
                    <TabsTrigger value="examen" className="text-xs"><Play className="h-3.5 w-3.5 mr-1" /> examen real</TabsTrigger>
                </TabsList>

                <TabsContent value="agentes" className="space-y-3 mt-3">
                    <div className="flex flex-wrap gap-1.5">
                        {agentes.map(a => (
                            <Button
                                key={a.slug}
                                type="button"
                                size="sm"
                                variant={selectedSlug === a.slug ? "default" : "outline"}
                                className="h-8 text-xs"
                                onClick={() => handleSelectAgent(a.slug)}
                            >
                                {a.slug}
                                <Badge variant="secondary" className="ml-1.5 text-[10px]">v{a.version}</Badge>
                                {!a.activo && <span className="ml-1 text-[10px] opacity-70">(inactivo)</span>}
                            </Button>
                        ))}
                    </div>

                    {selectedAgent && (
                        <Card className="border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
                            <CardHeader className="p-3 sm:p-4 pb-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <CardTitle className="text-sm sm:text-base font-bold">{selectedAgent.nombre} (v{selectedAgent.version})</CardTitle>
                                        <CardDescription className="text-xs">cada guardado crea una version nueva y conserva la anterior en el historial.</CardDescription>
                                    </div>
                                    <label className="flex items-center gap-2 text-xs">
                                        <Switch checked={editActivo} onCheckedChange={setEditActivo} />
                                        {editActivo ? "activo" : "inactivo"}
                                    </label>
                                </div>
                            </CardHeader>
                            <CardContent className="p-3 sm:p-4 space-y-3">
                                <div className="space-y-1">
                                    <Label className="text-xs">Modelo</Label>
                                    <Input value={editModelo} onChange={(e) => setEditModelo(e.target.value)} className="h-8 text-xs" />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Instrucciones</Label>
                                    <Textarea rows={6} value={editInstrucciones} onChange={(e) => setEditInstrucciones(e.target.value)} className="text-xs font-mono" />
                                </div>
                                <Button type="button" size="sm" onClick={handleSaveAgent} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">
                                    {saving ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1" />}
                                    guardar nueva versión
                                </Button>

                                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                                    <p className="text-xs font-bold flex items-center gap-1.5 text-zinc-800 dark:text-zinc-200">
                                        <History className="h-3.5 w-3.5" /> historial de versiones ({historial.length})
                                    </p>
                                    {historial.length === 0 ? (
                                        <p className="text-xs text-zinc-500 dark:text-zinc-400">todavia no hay versiones anteriores.</p>
                                    ) : (
                                        <div className="space-y-1.5 max-h-60 overflow-y-auto">
                                            {historial.map((h: any, idx: number) => (
                                                <div key={`${h.version}-${idx}`} className="rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-2 space-y-1">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="text-xs font-bold">v{h.version} · {h.modelo || ""}</span>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            className="h-6 px-2 text-[11px]"
                                                            disabled={restoringVersion === Number(h.version)}
                                                            onClick={() => handleRestore(Number(h.version))}
                                                        >
                                                            {restoringVersion === Number(h.version) ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <RotateCcw className="h-3 w-3 mr-1" />}
                                                            volver a v{h.version}
                                                        </Button>
                                                    </div>
                                                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2">{h.instrucciones}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </TabsContent>

                <TabsContent value="ejemplos" className="space-y-2 mt-3">
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        los mensajes marcados como <strong>usar como ejemplo</strong> se inyectan automaticamente en el siguiente analisis del agente de tareas (vista <code>v_ia_aprendizaje</code>).
                    </p>
                    <div className="space-y-2 max-h-[520px] overflow-y-auto">
                        {ejecuciones.map(ej => (
                            <div key={ej.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2.5 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                        <Badge variant="outline">{ej.agente_slug} v{ej.agente_version}</Badge>
                                        <Badge variant={ej.estado === "confirmado" ? "default" : "secondary"}>{ej.estado}</Badge>
                                        {ej.es_examen && <Badge variant="outline" className="border-amber-400 text-amber-700 dark:text-amber-300">examen</Badge>}
                                    </div>
                                    <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                                        <Checkbox
                                            checked={Boolean(ej.usar_como_ejemplo)}
                                            onCheckedChange={(v) => handleToggleEjemplo(ej.id, Boolean(v))}
                                        />
                                        usar como ejemplo
                                    </label>
                                </div>
                                <p className="text-xs text-zinc-800 dark:text-zinc-200 line-clamp-2">{ej.mensaje}</p>
                                {ej.confirmado && (
                                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                                        confirmado: {typeof ej.confirmado === "string" ? ej.confirmado : JSON.stringify(ej.confirmado).slice(0, 180)}
                                    </p>
                                )}
                            </div>
                        ))}
                    </div>
                </TabsContent>

                <TabsContent value="examen" className="space-y-3 mt-3">
                    <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                            <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                                revisá y confirmá cada respuesta esperada antes de puntuar ({puntuados > 0 ? `${aprobados}/${puntuados} ok` : "sin puntuar"})
                            </p>
                            <p className="text-[11px] text-amber-800 dark:text-amber-300">
                                ejecuta 1 caso cada 15s por limite de groq, con es_examen=true (no crea tareas reales).
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Input value={examAdminId} onChange={(e) => setExamAdminId(e.target.value)} className="h-8 w-20 text-xs bg-white dark:bg-zinc-950" placeholder="admin id" />
                            <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={handleConfirmarTodosEsperados} disabled={runningExam}>
                                confirmar esperados
                            </Button>
                            <Button type="button" size="sm" className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white" onClick={handleRunExam} disabled={runningExam}>
                                {runningExam ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Play className="h-3.5 w-3.5 mr-1" />}
                                ejecutar examen
                            </Button>
                        </div>
                    </div>

                    <div className="space-y-2">
                        {examCases.map(tc => (
                            <div key={tc.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2.5 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Badge variant="secondary" className="text-[11px] font-bold">{tc.id}</Badge>
                                        <span className="text-[11px] text-zinc-500">{tc.fecha_mensaje || "sin fecha"}</span>
                                    </div>
                                    <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                                        <Checkbox
                                            checked={tc.confirmadoPorUsuario}
                                            onCheckedChange={(v) => setExamCases(prev => prev.map(x => x.id === tc.id ? { ...x, confirmadoPorUsuario: Boolean(v) } : x))}
                                        />
                                        esperado confirmado
                                    </label>
                                </div>
                                <p className="text-xs text-zinc-800 dark:text-zinc-200">{tc.mensaje}</p>
                                <Input
                                    value={tc.esperado}
                                    onChange={(e) => setExamCases(prev => prev.map(x => x.id === tc.id ? { ...x, esperado: e.target.value } : x))}
                                    className="h-7 text-[11px] bg-zinc-50 dark:bg-zinc-900"
                                />
                                {tc.running && <p className="text-[11px] text-indigo-600 dark:text-indigo-400">ejecutando...</p>}
                                {tc.resultado && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-zinc-100 dark:bg-zinc-900 px-2 py-1 text-[11px]">
                                        <span className="min-w-0 break-all">{tc.resultado}</span>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={tc.ok === true ? "default" : "outline"}
                                                className="h-6 px-2 text-[10px]"
                                                onClick={() => setExamCases(prev => prev.map(x => x.id === tc.id ? { ...x, ok: true } : x))}
                                            >
                                                <CheckCircle2 className="h-3 w-3 mr-0.5" /> ok
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={tc.ok === false ? "destructive" : "outline"}
                                                className="h-6 px-2 text-[10px]"
                                                onClick={() => setExamCases(prev => prev.map(x => x.id === tc.id ? { ...x, ok: false } : x))}
                                            >
                                                <XCircle className="h-3 w-3 mr-0.5" /> falla
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </TabsContent>
            </Tabs>
        </div>
    )
}
