"use client"

import { useState } from "react"
import { TaskWizard } from "@/components/tasks/task-wizard"
import { TaskAIIntake } from "@/components/tasks/task-ai-intake"

interface NuevaTareaClientProps {
    returnTo?: string
    defaultValues: any
    administradores: { id: string; nombre: string }[]
    supervisores: { id: string; email: string }[]
    trabajadores: { id: string; email: string }[]
    currentUserRol?: string
    currentUserId?: string
}

export function NuevaTareaClient({
    returnTo,
    defaultValues,
    administradores,
    supervisores,
    trabajadores,
    currentUserRol,
    currentUserId,
}: NuevaTareaClientProps) {
    const [manualDefaults, setManualDefaults] = useState(defaultValues)
    const [wizardKey, setWizardKey] = useState(0)

    const handleFallbackToManual = (mensaje: string) => {
        setManualDefaults((prev: any) => ({
            ...prev,
            descripcion: mensaje,
        }))
        setWizardKey(k => k + 1)
    }

    return (
        <div className="space-y-6">
            <TaskAIIntake
                administradores={administradores}
                currentUserRol={currentUserRol}
                onFallbackToManual={handleFallbackToManual}
            />

            <TaskWizard
                key={wizardKey}
                returnTo={returnTo}
                defaultValues={manualDefaults}
                administradores={administradores}
                supervisores={supervisores}
                trabajadores={trabajadores}
                currentUserRol={currentUserRol}
                currentUserId={currentUserId}
            />
        </div>
    )
}
