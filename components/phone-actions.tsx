"use client"

import { Phone, MessageCircle, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"

interface PhoneActionsProps {
  numero: string
  nombre?: string
  showCallLabel?: boolean
}

export function PhoneActions({ numero, nombre, showCallLabel = false }: PhoneActionsProps) {
  // Limpiar número para WhatsApp (quitar + y caracteres no numéricos)
  const whatsappNumber = numero.replace(/\D/g, '')
  const telNumber = numero.replace(/[-\s]/g, '')
  
  const whatsappUrl = `https://wa.me/${whatsappNumber}`
  const telUrl = `tel:${telNumber}`

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(numero)
      toast.success(`Número copiado: ${numero}`)
    } catch (err) {
      // Fallback para navegadores antiguos
      const textArea = document.createElement('textarea')
      textArea.value = numero
      document.body.appendChild(textArea)
      textArea.select()
      document.execCommand('copy')
      document.body.removeChild(textArea)
      toast.success(`Número copiado: ${numero}`)
    }
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/60 transition-colors tabular-nums"
        title={`Abrir WhatsApp wa.me a ${nombre || 'contacto'}`}
      >
        <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span>{numero}</span>
      </a>

      <a
        href={telUrl}
        className={
          showCallLabel
            ? "inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 border border-blue-200 dark:border-blue-800/60 transition-colors"
            : "inline-flex items-center justify-center h-7 w-7 rounded-md text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        }
        title={`Llamar a ${nombre || 'contacto'}`}
      >
        <Phone className="h-3.5 w-3.5 shrink-0" />
        {showCallLabel && <span>Llamar</span>}
      </a>
      
      <Button 
        size="sm" 
        variant="ghost" 
        className="h-7 w-7 p-0 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        onClick={copyToClipboard}
        title="Copiar número"
      >
        <Copy className="h-3.5 w-3.5 text-muted-foreground" />
      </Button>
    </div>
  )
}
