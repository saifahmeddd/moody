import type { ReactNode } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpResponse, http } from "msw"
import { server } from "@/test-utils/msw"
import ReportsPage from "./page"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    uid: "reports-page-test",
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
vi.mock("@/components/ui/chart", () => ({
  ChartContainer: ({ children }: { children: ReactNode }) => (
    <div data-testid="report-chart">{children}</div>
  ),
  ChartTooltip: () => null,
  ChartTooltipContent: () => null,
}))
vi.mock("recharts", () => ({
  Area: () => null,
  AreaChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Bar: () => null,
  BarChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
}))

const api = "http://localhost:8000"

describe("reports and analytics page", () => {
  beforeEach(() => {
    firebaseState.currentUser.uid = `reports-page-${Date.now()}`
  })

  afterEach(() => cleanup())

  it("computes practice metrics and renders charts from successful data", async () => {
    const now = new Date()
    const recentAppointment = new Date(now.getFullYear(), now.getMonth(), 15).toISOString()
    server.use(
      http.get(`${api}/api/patients/`, () =>
        HttpResponse.json({
          patients: [
            { id: "patient-1", status: "active" },
            { id: "patient-2", status: "inactive" },
          ],
        }),
      ),
      http.get(`${api}/api/appointments/`, () =>
        HttpResponse.json({
          appointments: [
            { id: "completed-1", patientId: "patient-1", status: "completed", scheduledAt: recentAppointment },
            { id: "completed-2", patientId: "patient-1", status: "completed", scheduledAt: recentAppointment },
            { id: "pending-1", patientId: "patient-2", status: "pending", scheduledAt: recentAppointment },
          ],
        }),
      ),
      http.get(`${api}/api/alerts/`, () =>
        HttpResponse.json({
          alerts: [
            { riskLevel: "critical", isAcknowledged: false },
            { riskLevel: "high", isAcknowledged: false },
            { riskLevel: "critical", isAcknowledged: true },
          ],
        }),
      ),
    )

    render(<ReportsPage />)

    expect(await screen.findByText("Reports & Analytics")).toBeInTheDocument()
    expect(screen.getAllByText("Patients Served")[0].nextElementSibling).toHaveTextContent("2")
    expect(screen.getAllByText("Sessions Completed")[0].nextElementSibling).toHaveTextContent("2")
    expect(screen.getByText("Active Risk Alerts").nextElementSibling).toHaveTextContent("2")
    expect(screen.getByText("Avg Sessions / Patient").nextElementSibling).toHaveTextContent("1.0")
    expect(screen.getByText("Therapy Retention Proxy").nextElementSibling).toHaveTextContent("50%")
    expect(screen.getAllByTestId("report-chart")).toHaveLength(2)
    expect(screen.queryByText("No completed sessions yet")).not.toBeInTheDocument()
  })

  it("shows chart empty states when the practice has no activity", async () => {
    server.use(
      http.get(`${api}/api/patients/`, () => HttpResponse.json({ patients: [] })),
      http.get(`${api}/api/appointments/`, () => HttpResponse.json({ appointments: [] })),
      http.get(`${api}/api/alerts/`, () => HttpResponse.json({ alerts: [] })),
    )

    render(<ReportsPage />)

    expect(await screen.findByText("No completed sessions yet")).toBeInTheDocument()
    expect(screen.getByText("No patient activity yet")).toBeInTheDocument()
    expect(screen.getByText("0.0")).toBeInTheDocument()
  })

  it("warns when one or more report sources fail", async () => {
    server.use(
      http.get(`${api}/api/patients/`, () =>
        HttpResponse.json({ detail: "Unavailable" }, { status: 503 }),
      ),
      http.get(`${api}/api/appointments/`, () => HttpResponse.json({ appointments: [] })),
      http.get(`${api}/api/alerts/`, () => HttpResponse.json({ alerts: [] })),
    )

    render(<ReportsPage />)

    expect(await screen.findByText(/Some report data could not be loaded/)).toBeInTheDocument()
    expect(screen.getAllByText("Sessions Completed")[0].nextElementSibling).toHaveTextContent("0")
  })
})
