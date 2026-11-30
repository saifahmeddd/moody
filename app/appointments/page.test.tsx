import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpResponse, http } from "msw"
import { server } from "@/test-utils/msw"
import AppointmentsPage from "./page"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    uid: "appointments-page-test",
    getIdToken: async () => "test-token",
  },
}))

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
}))

vi.mock("@/lib/firebase", () => ({ auth: firebaseState }))
vi.mock("@/app/protected-route", () => ({
  ProtectedRoute: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("@/components/portal-shell", () => ({
  PortalShell: ({
    title,
    children,
  }: {
    title: string
    children: ReactNode
  }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}))

const api = "http://localhost:8000"

describe("appointments page", () => {
  let appointmentStatus = "pending"
  const scheduledAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()

  beforeEach(() => {
    appointmentStatus = "pending"
    firebaseState.currentUser.uid = `appointments-page-${Date.now()}`
  })

  afterEach(() => cleanup())

  it("shows appointment data and confirms a pending appointment", async () => {
    const user = userEvent.setup()
    let confirmRequests = 0
    server.use(
      http.get(`${api}/api/appointments/`, () =>
        HttpResponse.json({
          appointments: [
            {
              id: "appointment-1",
              patientId: "patient-1",
              scheduledAt,
              duration: 45,
              type: "Follow-up",
              status: appointmentStatus,
              notes: "Review progress",
            },
          ],
        }),
      ),
      http.get(`${api}/api/patients/`, () =>
        HttpResponse.json({
          patients: [
            { id: "patient-1", firstName: "Jordan", lastName: "Lee" },
          ],
        }),
      ),
      http.post(`${api}/api/appointments/appointment-1/confirm`, () => {
        confirmRequests += 1
        appointmentStatus = "confirmed"
        return HttpResponse.json({ status: "success" })
      }),
    )

    render(<AppointmentsPage />)

    expect(await screen.findByRole("heading", { name: "Jordan Lee" })).toBeInTheDocument()
    expect(screen.getByText(/Review progress/)).toBeInTheDocument()
    expect(screen.getByText("Total").nextElementSibling).toHaveTextContent("1")

    await user.click(screen.getByRole("heading", { name: "Jordan Lee" }))
    await user.click(await screen.findByRole("button", { name: "Confirm Appointment" }))

    await waitFor(() => expect(confirmRequests).toBe(1))
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Appointment Actions" })).not.toBeInTheDocument())
    expect(screen.getAllByText("Confirmed").length).toBeGreaterThan(0)
  })

  it("shows an empty state when there are no appointments", async () => {
    server.use(
      http.get(`${api}/api/appointments/`, () =>
        HttpResponse.json({ appointments: [] }),
      ),
      http.get(`${api}/api/patients/`, () =>
        HttpResponse.json({ patients: [] }),
      ),
    )

    render(<AppointmentsPage />)

    expect(await screen.findByText("No appointments scheduled")).toBeInTheDocument()
    expect(screen.getByText("Create your first appointment to get started")).toBeInTheDocument()
  })

  it("shows a clear error when appointments fail to load", async () => {
    server.use(
      http.get(`${api}/api/appointments/`, () =>
        HttpResponse.json({ detail: "Service unavailable" }, { status: 503 }),
      ),
      http.get(`${api}/api/patients/`, () =>
        HttpResponse.json({ patients: [] }),
      ),
    )

    render(<AppointmentsPage />)

    expect(await screen.findByText("Failed to load appointments. Please try again.")).toBeInTheDocument()
  })
})
