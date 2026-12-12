'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase-client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Loader2 } from 'lucide-react'

interface DesgloseGastosProps {
  idTarea: number
  totalGastos: number | null
}

interface DetalleGasto {
  id: number
  fecha: string
  descripcion?: string
  monto: number
  comprobante_url?: string
  id_trabajador?: string
  tipo_jornada?: string
  salario_diario?: number
  monto_calculado?: number
}

interface CategoriaGastos {
  categoria: string
  cantidad_registros: number
  monto_total: number
  detalle: DetalleGasto[]
}

export function DesgloseGastosReales({ idTarea, totalGastos }: DesgloseGastosProps) {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [desglose, setDesglose] = useState<CategoriaGastos[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function fetchDesglose() {
      try {
        setLoading(true)
        setError(null)

        const { data, error: rpcError } = await supabase.rpc(
          'obtener_desglose_gastos_para_liquidacion',
          { p_id_tarea: idTarea }
        )

        if (rpcError) throw rpcError

        setDesglose(data || [])
      } catch (err: any) {
        console.error('Error al obtener desglose:', err)
        setError(err.message || 'Error al cargar desglose')
      } finally {
        setLoading(false)
      }
    }

    if (idTarea) {
      fetchDesglose()
    }
  }, [idTarea, supabase])

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>💰 Desglose de Gastos Reales</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="ml-2 text-muted-foreground">Cargando desglose...</span>
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>💰 Desglose de Gastos Reales</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-red-500">Error: {error}</p>
        </CardContent>
      </Card>
    )
  }

  const totalCalculado = desglose.reduce((sum, cat) => sum + cat.monto_total, 0)
  const materiales = desglose.find(d => d.categoria === 'materiales')
  const jornales = desglose.find(d => d.categoria === 'jornales')

  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base sm:text-lg">
          <span>💰 Desglose de Gastos Reales</span>
          <Badge variant="outline" className="text-sm sm:text-base font-mono shrink-0">
            Total: ${Math.round(totalCalculado).toLocaleString('es-AR')}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 space-y-4">
        {/* MATERIALES */}
        {materiales && materiales.cantidad_registros > 0 && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h3 className="text-sm font-semibold text-blue-700 dark:text-blue-400 flex items-center gap-2">
                📦 MATERIALES
                <Badge variant="secondary" className="text-xs">
                  {materiales.cantidad_registros} comprobante{materiales.cantidad_registros !== 1 ? 's' : ''}
                </Badge>
              </h3>
              <span className="text-sm font-mono font-bold text-blue-700 dark:text-blue-300 shrink-0">
                ${Math.round(materiales.monto_total).toLocaleString('es-AR')}
              </span>
            </div>
            
            <div className="space-y-2">
              {materiales.detalle.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 p-2.5 bg-blue-50 dark:bg-blue-950/30 rounded-lg border border-blue-200 dark:border-blue-900/60 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 transition-colors"
                >
                  <div className="min-w-0 flex-1 break-words">
                    <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">#{idx + 1}</span>
                    <span className="text-sm ml-2 text-zinc-900 dark:text-zinc-100">{item.descripcion || 'Sin descripción'}</span>
                    {item.fecha && (
                      <span className="text-xs text-muted-foreground ml-2 whitespace-nowrap">
                        ({new Date(item.fecha).toLocaleDateString('es-AR')})
                      </span>
                    )}
                  </div>
                  <span className="text-sm font-mono font-semibold text-blue-700 dark:text-blue-300 shrink-0 self-end sm:self-auto">
                    ${Math.round(item.monto).toLocaleString('es-AR')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* JORNALES */}
        {jornales && jornales.cantidad_registros > 0 && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h3 className="text-sm font-semibold text-orange-700 dark:text-orange-400 flex items-center gap-2">
                💼 JORNALES DE PERSONAL
                <Badge variant="secondary" className="text-xs">
                  {jornales.cantidad_registros} jornada{jornales.cantidad_registros !== 1 ? 's' : ''}
                </Badge>
              </h3>
              <span className="text-sm font-mono font-bold text-orange-700 dark:text-orange-300 shrink-0">
                ${Math.round(jornales.monto_total).toLocaleString('es-AR')}
              </span>
            </div>
            
            <div className="space-y-2">
              {jornales.detalle.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 p-2.5 bg-orange-50 dark:bg-orange-950/30 rounded-lg border border-orange-200 dark:border-orange-900/60 hover:bg-orange-100/70 dark:hover:bg-orange-950/50 transition-colors"
                >
                  <div className="min-w-0 flex-1 break-words">
                    <span className="text-xs text-orange-600 dark:text-orange-400 font-medium">#{idx + 1}</span>
                    <span className="text-sm ml-2 text-zinc-900 dark:text-zinc-100">
                      {item.fecha ? new Date(item.fecha).toLocaleDateString('es-AR') : 'Fecha desconocida'}
                    </span>
                    <span className="text-xs text-muted-foreground ml-2">
                      ({item.tipo_jornada === 'dia_completo' ? 'Día completo' : 'Medio día'})
                    </span>
                    {item.salario_diario && (
                      <span className="text-xs text-muted-foreground ml-2">
                        - ${Math.round(item.salario_diario).toLocaleString('es-AR')}/día × {item.tipo_jornada === 'dia_completo' ? '1.0' : '0.5'}
                      </span>
                    )}
                  </div>
                  <span className="text-sm font-mono font-semibold text-orange-700 dark:text-orange-300 shrink-0 self-end sm:self-auto">
                    ${Math.round(item.monto_calculado || 0).toLocaleString('es-AR')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TOTAL */}
        <div className="pt-3 border-t-2 border-primary">
          <div className="flex items-center justify-between gap-2 p-3 bg-primary/5 rounded-lg">
            <span className="font-semibold text-sm sm:text-base">💰 TOTAL GASTOS REALES:</span>
            <span className="text-base sm:text-lg font-mono font-bold text-primary shrink-0">
              ${Math.round(totalCalculado).toLocaleString('es-AR')}
            </span>
          </div>
        </div>

        {/* Nota informativa */}
        <p className="text-xs text-muted-foreground text-center italic">
          * El supervisor debe recibir este monto para cubrir los gastos que pagó durante la ejecución de la tarea
        </p>
      </CardContent>
    </Card>
  )
}
