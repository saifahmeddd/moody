import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpResponse, http } from "msw"
import { server } from "@/test-utils/msw"
import DashboardPage from "./page"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    uid: "dashboard-test",
    getIdToken: async () => "test-token",
  },
}))

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
}))

vi.mock("@/lib/firebase", () => ({ auth: firebaseState }))

vi.mock("@/app/providers", () => ({
  useAuth: () => ({ user: null, role: "therapist", verified: true }),
}))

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

vi.mock("@/components/dashboard/risk-queue", () => ({ RiskQueue: () => null }))
vi.mock("@/components/dashboard/early-warning-alerts", () => ({
  EarlyWarningAlerts: () => null,
}))
vi.mock("@/components/dashboard/upcoming-appointments", () => ({
  UpcomingAppointments: () => null,
}))

const api = "http://localhost:8000"

function installSuccessHandlers() {
  server.use(
    http.get(`${api}/api/patients/`, () =>
      HttpResponse.json({
        patients: [
          { id: "p-1", status: "active", riskLevel: "critical" },
          { id: "p-2", status: "active", riskLevel: "low" },
          { id: "p-3", status: "inactive", riskLevel: "high" },
        ],
      }),
    ),
    http.get(`${api}/api/appointments/`, () => {
      const now = new Date()
      return HttpResponse.json({
        appointments: [
          {
            scheduledAt: new Date(now.getTime() + 60_000).toISOString(),
            status: "pending",
          },
          {
            scheduledAt: new Date(now.getTime() + 86_400_000).toISOString(),
            status: "confirmed",
          },
        ],
      })
    }),
    http.get(`${api}/api/alerts/`, () =>
      HttpResponse.json({
        alerts: [
          { riskLevel: "critical", isAcknowledged: false },
          { riskLevel: "critical", isAcknowledged: true },
        ],
      }),
    ),
  )
}

function getStatValue(label: string) {
  return screen.getByText(label).previousElementSibling?.textContent
}

describe("dashboard statistics cards", () => {
  let testRun = 0

  beforeEach(() => {
    testRun += 1
    firebaseState.currentUser.uid = `dashboard-test-${testRun}`
  })

  afterEach(() => cleanup())

  it("shows loading skeletons while requests are pending", async () => {
    server.use(
      http.get(`${api}/api/patients/`, async () => {
        await new Promise((resolve) => setTimeout(resolve, 150))
        return HttpResponse.json({ patients: [] })
      }),
      http.get(`${api}/api/appointments/`, () => HttpResponse.json({ appointments: [] })),
      http.get(`${api}/api/alerts/`, () => HttpResponse.json({ alerts: [] })),
    )

    const { container } = render(<DashboardPage />)

    expect(container.querySelector(".animate-pulse")).not.toBeNull()
    await waitFor(() =>
      expect(container.querySelector(".animate-pulse")).toBeNull(),
    )
  })

  it("shows computed stat values after successful responses", async () => {
    installSuccessHandlers()
    render(<DashboardPage />)

    await screen.findByRole("heading", { name: "AI Insights" })
    expect(getStatValue("Total")).toBe("3")
    expect(getStatValue("Active")).toBe("2")
    expect(screen.getAllByText("High Risk").map((label) => {
      return label.previousElementSibling?.textContent
    })).toEqual(["2", "2"])
    expect(getStatValue("Today")).toBe("1")
    expect(getStatValue("Upcoming")).toBe("2")
    expect(getStatValue("Pending")).toBe("1")
    expect(getStatValue("Risk Alerts")).toBe("1")
    expect(getStatValue("Critical")).toBe("1")
  })

  it("shows an error in each failed card instead of a zero count (D-01)", async () => {
    server.use(
      http.get(`${api}/api/patients/`, () =>
        HttpResponse.json({ detail: "unavailable" }, { status: 500 }),
      ),
      http.get(`${api}/api/appointments/`, () =>
        HttpResponse.json({ detail: "unavailable" }, { status: 500 }),
      ),
      http.get(`${api}/api/alerts/`, () =>
        HttpResponse.json({ detail: "unavailable" }, { status: 500 }),
      ),
    )
    render(<DashboardPage />)

    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(3))
    for (const card of screen.getAllByRole("alert")) {
      expect(card).toHaveTextContent("Failed to load statistics.")
      expect(card).not.toHaveTextContent(/\b0\b/)
    }
  })
})
