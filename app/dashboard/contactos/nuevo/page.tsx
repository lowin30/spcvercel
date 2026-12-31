"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Loader2 } from "lucide-react"
import { createClient } from "@/lib/supabase-client"
import { Button } from "@/components/ui/button"
import { ContactoFormCard } from "@/components/ia/contacto-form-card"

export default function NuevoContactoPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [edificios, setEdificios] = useState<{ id: number; nombre: string }[]>([])

  useEffect(() => {
    async function init() {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push("/login")
        return
      }
      const { data: eds } = await supabase
        .from("edificios")
        .select("id, nombre")
        .order("nombre")
      setEdificios((eds || []) as { id: number; nombre: string }[])
      setLoading(false)
    }
    init()
  }, [router])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-7 w-7 animate-spin text-zinc-400" />
      </div>
    )
  }

  return (
    <div className="flex-1 space-y-4 p-3 sm:p-4 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 lowercase">
            nuevo contacto
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 lowercase">
            un solo flujo con control de duplicados en todos los edificios
          </p>
        </div>
        <Button variant="outline" size="sm" asChild className="h-8 text-xs lowercase shrink-0">
          <Link href="/dashboard/contactos">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> volver
          </Link>
        </Button>
      </div>

      <ContactoFormCard
        edificios={edificios}
        onCreated={() => {
          router.push("/dashboard/contactos")
          router.refresh()
        }}
        onUseExisting={(c) => {
          router.push(`/dashboard/contactos/${c.id}`)
        }}
      />
    </div>
  )
}
