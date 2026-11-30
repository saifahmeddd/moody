export interface DashboardStats {
  totalPatients: number | null
  activePatients: number | null
  highRiskCount: number | null
  todayAppointments: number | null
  upcomingAppointments: number | null
  pendingAppointments: number | null
  riskAlerts: number | null
  criticalAlerts: number | null
}

interface PatientStatSource {
  status?: string
  riskLevel?: string
}

interface AppointmentStatSource {
  scheduledAt?: string | Date
  status?: string
}

interface AlertStatSource {
  isAcknowledged?: boolean
  riskLevel?: string
}

export function computeDashboardStats({
  patients,
  appointments,
  alerts,
  now,
}: {
  patients: PatientStatSource[] | null
  appointments: AppointmentStatSource[] | null
  alerts: AlertStatSource[] | null
  now: Date
}): DashboardStats {
  const patientStats =
    patients === null
      ? {
          totalPatients: null,
          activePatients: null,
          highRiskCount: null,
        }
      : {
          totalPatients: patients.length,
          activePatients: patients.filter((patient) => patient.status === "active")
            .length,
          highRiskCount: patients.filter(
            (patient) =>
              patient.riskLevel === "high" || patient.riskLevel === "critical",
          ).length,
        }

  const appointmentStats =
    appointments === null
      ? {
          todayAppointments: null,
          upcomingAppointments: null,
          pendingAppointments: null,
        }
      : (() => {
          const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
          const tomorrow = new Date(today)
          tomorrow.setDate(tomorrow.getDate() + 1)
          const schedulableStatuses = new Set([
            "pending",
            "confirmed",
            "rescheduled",
          ])

          return {
            todayAppointments: appointments.filter((appointment) => {
              const appointmentDate = new Date(appointment.scheduledAt ?? "")
              return (
                appointmentDate >= today &&
                appointmentDate < tomorrow &&
                schedulableStatuses.has(appointment.status ?? "")
              )
            }).length,
            upcomingAppointments: appointments.filter(
              (appointment) =>
                new Date(appointment.scheduledAt ?? "") > now &&
                schedulableStatuses.has(appointment.status ?? ""),
            ).length,
            pendingAppointments: appointments.filter(
              (appointment) => appointment.status === "pending",
            ).length,
          }
        })()

  const alertStats =
    alerts === null
      ? {
          riskAlerts: null,
          criticalAlerts: null,
        }
      : {
          riskAlerts: alerts.filter((alert) => !alert.isAcknowledged).length,
          criticalAlerts: alerts.filter(
            (alert) =>
              alert.riskLevel === "critical" && !alert.isAcknowledged,
          ).length,
        }

  return {
    ...patientStats,
    ...appointmentStats,
    ...alertStats,
  }
}
