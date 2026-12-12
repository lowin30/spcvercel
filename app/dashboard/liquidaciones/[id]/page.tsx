import { validateSessionAndGetUser } from "@/lib/auth-bridge"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { DescargarLiquidacionPdfButton } from "./descargar-liquidacion-pdf-button"
import { redirect, notFound } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatDateTime } from "@/lib/utils"
import { formatDate } from "@/lib/date-utils"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { ArrowLeft, Calculator } from "lucide-react"

interface SettlementPageProps {
  params: {
    id: string
  }
}

export default async function SettlementPage({ params }: SettlementPageProps) {
  const resParams: any = await params
  const user = await validateSessionAndGetUser()

  if (!user) {
    redirect("/login")
  }

  // Admin y Supervisor pueden ver liquidaciones (RBAC Bridge)
  if (user.rol !== "admin" && user.rol !== "supervisor") {
    redirect("/dashboard")
  }

  // 2. Obtener liquidación (Soberanía de datos via SupabaseAdmin)
  let liquidacion = null
  try {
    const { data, error } = await supabaseAdmin
      .from("vista_liquidaciones_completa")
      .select(`*`)
      .eq("id", resParams.id)
      .maybeSingle()

    if (error) throw error
    if (!data) notFound()
    liquidacion = data
  } catch (err) {
    console.error("spc: error cargando liquidacion", err)
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4 p-4">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">error de conexion</h2>
        <p className="text-muted-foreground text-center max-w-md">
          no pudimos traer los datos de la liquidacion. puede ser un parpadeo de la base de datos. por favor, recarga la pagina.
        </p>
        <Button variant="outline" asChild>
          <Link href="/dashboard/liquidaciones">volver a la lista</Link>
        </Button>
      </div>
    )
  }

  // Restringir acceso: el supervisor solo puede ver sus propias liquidaciones
  if (user.rol === "supervisor") {
    const sessionEmail = user.email
    if (liquidacion.email_supervisor && sessionEmail && liquidacion.email_supervisor !== sessionEmail) {
      redirect("/dashboard/liquidaciones")
    }
  }

  // Datos inmutables desde el snapshot de la vista
  const totalPresupuestoBase = liquidacion.total_base || 0
  const gananciaNeta = liquidacion.ganancia_neta || 0
  
  // Extraer desglose del snapshot JSON
  const detalleSnapshot = (liquidacion.detalle_gastos_json || []) as { tipo: string, fecha: string, descripcion: string, monto: number }[]
  const materialesDetalle = detalleSnapshot.filter(d => d.tipo === 'material')
  const jornalesDetalle = detalleSnapshot.filter(d => d.tipo === 'jornal')
  
  const totalMateriales = materialesDetalle.reduce((acc, curr) => acc + curr.monto, 0)
  const totalJornales = jornalesDetalle.reduce((acc, curr) => acc + curr.monto, 0)
  const totalReembolso = totalMateriales + totalJornales
  const totalATransferir = (liquidacion.ganancia_supervisor || 0) + totalReembolso

  return (
    <div className="w-full max-w-full min-w-0 px-1 sm:px-0 py-1 space-y-4 overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Button variant="ghost" size="sm" asChild className="px-2">
            <Link href="/dashboard/liquidaciones">
              <ArrowLeft className="h-4 w-4 mr-1" /> volver
            </Link>
          </Button>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight break-all">liquidacion {liquidacion.code}</h1>
        </div>
        <div className="shrink-0">
          <DescargarLiquidacionPdfButton liquidacionId={Number(resParams.id)} />
        </div>
      </div>

      {/* bloque de cierre platinum */}
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/20 p-4 shadow-sm overflow-hidden relative">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 relative z-10">
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
              <span className="text-zinc-600 dark:text-zinc-400 text-sm">ganancia supervisor</span>
              <span className="text-lg font-bold">${Math.round(liquidacion.ganancia_supervisor || 0).toLocaleString("es-AR")}</span>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
              <span className="text-zinc-600 dark:text-zinc-400 text-sm">(+) reembolso de gastos</span>
              <span className="text-lg font-bold">${Math.round(totalReembolso).toLocaleString("es-AR")}</span>
            </div>
            <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800/50">
              <span className="text-emerald-700 dark:text-emerald-400 text-xs font-bold uppercase tracking-widest">total a transferir</span>
              <div className="text-3xl sm:text-4xl font-black text-emerald-900 dark:text-emerald-300 tabular-nums break-words">
                ${Math.round(totalATransferir).toLocaleString("es-AR")}
              </div>
            </div>
          </div>
          <div className="hidden lg:block opacity-10 pointer-events-none absolute right-[-10px] bottom-[-20px]">
             <Calculator size={160} />
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-3 space-y-4">
          <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800">
            <CardHeader className="p-4 pb-3">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                <CardTitle className="text-zinc-900 dark:text-zinc-100 uppercase text-xs tracking-widest font-bold">detalles genericos</CardTitle>
                <Badge variant="outline" className="font-mono w-fit">{liquidacion.code}</Badge>
              </div>
              <CardDescription>creada el {formatDateTime(liquidacion.created_at)}</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 space-y-4">
              <div className="p-3 sm:p-4 rounded-lg bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-100 dark:border-zinc-800">
                <h3 className="text-xs uppercase tracking-wider text-zinc-500 mb-1.5">tarea asociada</h3>
                <Link href={`/dashboard/tareas/${liquidacion.id_tarea}`} className="text-zinc-900 dark:text-zinc-100 font-black text-lg sm:text-xl hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors break-words">
                  {liquidacion.titulo_tarea || "sin titulo"}
                </Link>
                <p className="text-xs text-zinc-500 mt-1">{liquidacion.code || "sin codigo"}</p>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg border border-zinc-100 dark:border-zinc-800">
                  <h3 className="text-xs uppercase tracking-wider text-zinc-500 mb-1">presupuesto base</h3>
                  <p className="text-lg font-bold">${Math.round(totalPresupuestoBase).toLocaleString("es-AR")}</p>
                </div>
                <div className="p-3 rounded-lg border border-zinc-100 dark:border-zinc-800">
                  <h3 className="text-xs uppercase tracking-wider text-zinc-500 mb-1">gastos totales</h3>
                  <p className="text-lg font-bold text-rose-600 dark:text-rose-400">${Math.round(liquidacion.gastos_reales || 0).toLocaleString("es-AR")}</p>
                </div>
                <div className="p-3 rounded-lg border border-zinc-100 dark:border-zinc-800">
                  <h3 className="text-xs uppercase tracking-wider text-zinc-500 mb-1">ganancia neta</h3>
                  <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">${Math.round(gananciaNeta).toLocaleString("es-AR")}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <div className="flex items-center gap-2 px-1">
              <div className="h-1 w-6 bg-emerald-500 rounded-full"></div>
              <h2 className="text-sm font-black uppercase tracking-widest text-zinc-500">transparencia de gastos reales</h2>
            </div>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* jornadas (partes de trabajo) */}
              <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 shadow-none">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-xs font-bold uppercase tracking-widest text-zinc-400">jornales (mano de obra)</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-2">
                  {jornalesDetalle.length > 0 ? (
                    <div className="space-y-1">
                      {jornalesDetalle.map((it: any, idx: number) => (
                        <div key={idx} className="flex justify-between items-start gap-3 p-2 rounded hover:bg-zinc-50 dark:hover:bg-zinc-900/50 text-xs transition-colors border border-transparent hover:border-zinc-100 dark:hover:border-zinc-800">
                          <div className="flex flex-col min-w-0 flex-1">
                            <span className="font-bold text-zinc-800 dark:text-zinc-200 break-words">{it.descripcion}</span>
                            <span className="text-[10px] text-zinc-400">{formatDate(it.fecha)}</span>
                          </div>
                          <span className="tabular-nums font-bold shrink-0">${Math.round(it.monto || 0).toLocaleString("es-AR")}</span>
                        </div>
                      ))}
                      <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex justify-between gap-2 font-black text-zinc-900 dark:text-white px-2">
                        <span className="text-[10px] uppercase">total mano de obra</span>
                        <span className="shrink-0">${Math.round(totalJornales).toLocaleString("es-AR")}</span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500 italic p-2">no hay jornadas registradas en este snapshot.</p>
                  )}
                </CardContent>
              </Card>

              {/* materiales */}
              <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 shadow-none">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-xs font-bold uppercase tracking-widest text-zinc-400">materiales y viaticos</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-2">
                  {materialesDetalle.length > 0 ? (
                    <div className="space-y-1">
                      {materialesDetalle.map((it: any, idx: number) => (
                        <div key={idx} className="flex justify-between items-start gap-3 p-2 rounded hover:bg-zinc-50 dark:hover:bg-zinc-900/50 text-xs transition-colors border border-transparent hover:border-zinc-100 dark:hover:border-zinc-800">
                          <div className="flex flex-col min-w-0 flex-1">
                            <span className="font-bold text-zinc-800 dark:text-zinc-200 break-words">{it.descripcion}</span>
                            <span className="text-[10px] text-zinc-400">{formatDate(it.fecha)}</span>
                          </div>
                          <span className="tabular-nums font-bold shrink-0">${Math.round(it.monto || 0).toLocaleString("es-AR")}</span>
                        </div>
                      ))}
                      <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex justify-between gap-2 font-black text-zinc-900 dark:text-white px-2">
                        <span className="text-[10px] uppercase">total materiales</span>
                        <span className="shrink-0">${Math.round(totalMateriales).toLocaleString("es-AR")}</span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500 italic p-2">no hay materiales registrados en este snapshot.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
