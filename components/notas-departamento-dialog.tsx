"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase-client"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { AlertTriangle, Loader2 } from "lucide-react"

interface NotasDepartamentoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  departamentoId: number
  departamentoCodigo: string
  initialNota?: string | null
  onNotaGuardada?: (nuevaNota: string | null) => void
}

export function NotasDepartamentoDialog({
  open,
  onOpenChange,
  departamentoId,
  departamentoCodigo,
  initialNota,
  onNotaGuardada
}: NotasDepartamentoDialogProps) {
  const [notaActual, setNotaActual] = useState(initialNota || "")
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (open && departamentoId) {
      setNotaActual(initialNota || "")
      cargarNotas()
    }
  }, [open, departamentoId, initialNota])

  const cargarNotas = async () => {
    setIsLoading(true)
    try {
      const supabase = createClient()
      const { data, error } = await supabase
        .from("departamentos")
        .select("notas")
        .eq("id", departamentoId)
        .single()

      if (error) throw error
      setNotaActual(data?.notas || "")
    } catch (error) {
      console.error("Error al cargar notas:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleGuardar = async () => {
    setIsSaving(true)
    try {
      const supabase = createClient()
      const notaLimpia = notaActual.trim() || null

      const { error } = await supabase
        .from("departamentos")
        .update({ notas: notaLimpia })
        .eq("id", departamentoId)

      if (error) throw error

      toast.success(notaLimpia ? "Nota de atención actualizada" : "Nota de atención eliminada")
      if (onNotaGuardada) {
        onNotaGuardada(notaLimpia)
      }
      onOpenChange(false)
    } catch (error) {
      console.error("Error al guardar nota:", error)
      toast.error("No se pudo guardar la nota")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0" />
            Nota de atención · Depto {departamentoCodigo}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">
            Advertencia importante en rojo para quien visita este departamento (dejar vacío para quitar).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="nota-atencion-depto" className="text-xs sm:text-sm font-medium">
              Nota de atención (opcional)
            </Label>
            {isLoading ? (
              <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Cargando...
              </div>
            ) : (
              <Textarea
                id="nota-atencion-depto"
                placeholder="Ej: Perro suelto, tocar timbre de arriba, solo atiende de tarde..."
                value={notaActual}
                onChange={(e) => setNotaActual(e.target.value)}
                rows={4}
                className="resize-none text-sm"
                disabled={isSaving}
              />
            )}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancelar
          </Button>
          <Button
            onClick={handleGuardar}
            disabled={isSaving || isLoading}
            className="bg-red-600 hover:bg-red-700 text-white"
          >
            {isSaving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Guardando...
              </>
            ) : (
              <>
                <AlertTriangle className="mr-2 h-4 w-4" />
                Guardar Nota
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
