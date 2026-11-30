import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { UpcomingAppointments } from "./upcoming-appointments"

const mocks = vi.hoisted(() => ({ useAppointments: vi.fn(), usePatients: vi.fn() }))
vi.mock("@/lib/hooks", () => ({
  useAppointments: mocks.useAppointments,
  usePatients: mocks.usePatients,
}))

describe("UpcomingAppointments", () => {
  afterEach(cleanup)

  beforeEach(() => {
    const today = new Date()
    const todayLater = new Date(today)
    todayLater.setHours(23, 59, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(10, 0, 0, 0)
    mocks.useAppointments.mockReturnValue({
      loading: false,
      data: [
        {
          id: "today",
          patientId: "firebase-1",
          scheduledAt: todayLater.toISOString(),
          type: "Consultation",
          status: "confirmed",
        },
        {
          id: "tomorrow",
          patientId: "patient-2",
          scheduledAt: tomorrow.toISOString(),
          type: "Follow-up",
          status: "pending",
        },
        {
          id: "cancelled",
          patientId: "patient-2",
          scheduledAt: tomorrow.toISOString(),
          type: "Cancelled session",
          status: "cancelled",
        },
      ],
    })
    mocks.usePatients.mockReturnValue({
      data: [
        { id: "patient-1", firebaseUid: "firebase-1", firstName: "Aisha", lastName: "Okafor" },
        { id: "patient-2", firstName: "Liam", lastName: "Chen" },
      ],
    })
  })

  it("separates today's appointments from upcoming ones and resolves patient identities", () => {
    render(<UpcomingAppointments />)

    expect(screen.getByText("Today")).toBeInTheDocument()
    expect(screen.getByText("Upcoming")).toBeInTheDocument()
    expect(screen.getByText("Aisha Okafor")).toBeInTheDocument()
    expect(screen.getByText("Liam Chen")).toBeInTheDocument()
    expect(screen.getByText("Pending")).toBeInTheDocument()
    expect(screen.queryByText("Cancelled session")).not.toBeInTheDocument()
  })

  it("renders the loading skeleton and empty state", () => {
    mocks.useAppointments.mockReturnValue({ loading: true, data: [] })
    const { rerender } = render(<UpcomingAppointments />)
    expect(document.querySelector(".animate-pulse")).toBeInTheDocument()

    mocks.useAppointments.mockReturnValue({ loading: false, data: [] })
    rerender(<UpcomingAppointments />)
    expect(screen.getByText("No upcoming appointments")).toBeInTheDocument()
  })
})
