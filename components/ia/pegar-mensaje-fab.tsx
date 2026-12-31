"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { TaskAIIntake } from "@/components/tasks/task-ai-intake"
import { listarAdministradoresParaIAAction } from "@/app/dashboard/tareas/ia-actions"

interface PegarMensajeFABProps {
    userRol?: string | null
}

export function PegarMensajeFAB({ userRol }: PegarMensajeFABProps) {
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [administradores, setAdministradores] = useState<{ id: string; nombre: string }[]>([])
    const [loadedAdmins, setLoadedAdmins] = useState(false)

    // Solo visible para admin y supervisor
    if (userRol !== "admin" && userRol !== "supervisor") {
        return null
    }

    const handleOpen = async () => {
        setOpen(true)
        if (!loadedAdmins) {
            const res = await listarAdministradoresParaIAAction()
            if (res.success) {
                setAdministradores(res.data)
                setLoadedAdmins(true)
            }
        }
    }

    return (
        <>
            <Button
                type="button"
                onClick={handleOpen}
                title="Pegar mensaje (IA)"
                className="fixed bottom-40 right-6 h-11 px-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white shadow-xl shadow-indigo-600/30 border border-indigo-400/50 flex items-center gap-1.5 text-xs font-semibold transition-all active:scale-95 z-50"
            >
                <Sparkles className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">pegar mensaje</span>
                <span className="sr-only sm:hidden">pegar mensaje</span>
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="w-[96vw] max-w-3xl max-h-[90vh] overflow-y-auto p-3 sm:p-4 bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800">
                    <DialogHeader className="pb-1">
                        <DialogTitle className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 lowercase flex items-center gap-2">
                            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                            pegar mensaje (nada se guarda sin confirmar)
                        </DialogTitle>
                    </DialogHeader>

                    <TaskAIIntake
                        administradores={administradores}
                        currentUserRol={userRol}
                        onFallbackToManual={() => {
                            setOpen(false)
                            router.push("/dashboard/tareas/nueva")
                        }}
                    />
                </DialogContent>
            </Dialog>
        </>
    )
}
