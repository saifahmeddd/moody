import { describe, expect, it } from "vitest"
import {
  appointments,
  checkinData,
  journalThemes,
  moodTrendData,
  patients,
  riskAlerts,
  riskColor,
  retentionData,
  services,
  sessionNotes,
  sleepData,
  therapist,
} from "./data"

describe("shared portal data", () => {
  it("provides representative, internally linked portal records", () => {
    expect(therapist.email).toContain("@")
    expect(patients.length).toBeGreaterThan(0)
    expect(riskAlerts.every((alert) => patients.some((patient) => patient.id === alert.patientId))).toBe(
      true,
    )
    expect(appointments.every((appointment) => patients.some((patient) => patient.id === appointment.patientId))).toBe(
      true,
    )
    expect(sessionNotes.every((note) => patients.some((patient) => patient.id === note.patientId))).toBe(
      true,
    )
    expect(services.some((service) => !service.active)).toBe(true)
  })

  it("keeps all dashboard chart series populated and risk colors defined", () => {
    expect(moodTrendData).toHaveLength(8)
    expect(sleepData).toHaveLength(7)
    expect(checkinData).toHaveLength(8)
    expect(retentionData).toHaveLength(6)
    expect(journalThemes.length).toBeGreaterThan(0)
    expect(Object.keys(riskColor)).toEqual(["low", "medium", "high", "critical"])
    expect(riskColor.critical).toContain("bg-destructive")
  })
})
