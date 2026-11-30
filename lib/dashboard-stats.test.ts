import { describe, expect, it } from "vitest"
import { computeDashboardStats } from "./dashboard-stats"

describe("computeDashboardStats", () => {
  const now = new Date(2026, 1, 10, 10, 0)

  it("counts patient, appointment, and unacknowledged alert statistics", () => {
    const stats = computeDashboardStats({
      patients: [
        { status: "active", riskLevel: "critical" },
        { status: "active", riskLevel: "medium" },
        { status: "inactive", riskLevel: "high" },
      ],
      appointments: [
        { scheduledAt: new Date(2026, 1, 10, 9), status: "pending" },
        { scheduledAt: new Date(2026, 1, 10, 11), status: "confirmed" },
        { scheduledAt: new Date(2026, 1, 11, 10), status: "rescheduled" },
        { scheduledAt: new Date(2026, 1, 9, 10), status: "confirmed" },
      ],
      alerts: [
        { riskLevel: "critical", isAcknowledged: false },
        { riskLevel: "high", isAcknowledged: false },
        { riskLevel: "critical", isAcknowledged: true },
      ],
      now,
    })

    expect(stats).toEqual({
      totalPatients: 3,
      activePatients: 2,
      highRiskCount: 2,
      todayAppointments: 2,
      upcomingAppointments: 2,
      pendingAppointments: 1,
      riskAlerts: 2,
      criticalAlerts: 1,
    })
  })

  it("excludes appointments with non-schedulable statuses from today and upcoming", () => {
    const stats = computeDashboardStats({
      patients: [],
      appointments: [
        { scheduledAt: new Date(2026, 1, 10, 11), status: "cancelled" },
        { scheduledAt: new Date(2026, 1, 11, 11), status: "completed" },
        { scheduledAt: new Date(2026, 1, 12, 11), status: "no_show" },
      ],
      alerts: [],
      now,
    })

    expect(stats.todayAppointments).toBe(0)
    expect(stats.upcomingAppointments).toBe(0)
  })

  it("returns null for each metric whose source failed to load (D-01)", () => {
    const stats = computeDashboardStats({
      patients: null,
      appointments: null,
      alerts: null,
      now,
    })

    expect(Object.values(stats)).toEqual(Array(8).fill(null))
  })
})
