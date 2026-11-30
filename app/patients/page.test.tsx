import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpResponse, http } from "msw"
import { server } from "@/test-utils/msw"
import PatientsPage from "./page"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    uid: "patients-page-test",
    getIdToken: async () => "test-token",
  },
}))

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
}))

vi.mock("@/lib/firebase", () => ({ auth: firebaseState }))
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/app/protected-route", () => ({
  ProtectedRoute: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("@/components/portal-shell", () => ({
  PortalShell: ({
    title,
    subtitle,
    children,
  }: {
    title: string
    subtitle: string
    children: ReactNode
  }) => (
    <main>
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </main>
  ),
}))

const api = "http://localhost:8000"

describe("patients directory", () => {
  beforeEach(() => {
    firebaseState.currentUser.uid = `patients-page-${Date.now()}`
  })

  afterEach(() => cleanup())

  it("filters patients by name and creates a patient from the add form", async () => {
    const user = userEvent.setup({ delay: null })
    const patients = [
      {
        id: "patient-1",
        firstName: "Jordan",
        lastName: "Lee",
        email: "jordan@example.com",
        riskLevel: "high",
        status: "active",
      },
      {
        id: "patient-2",
        firstName: "Morgan",
        lastName: "Chen",
        email: "morgan@example.com",
        riskLevel: "low",
        status: "active",
      },
    ]
    let createdPayload: unknown

    server.use(
      http.get(`${api}/api/patients/`, () => HttpResponse.json({ patients })),
      http.post(`${api}/api/patients/`, async ({ request }) => {
        createdPayload = await request.json()
        patients.push({
          id: "patient-3",
          firstName: "Avery",
          lastName: "Kim",
          email: "avery@example.com",
          riskLevel: "low",
          status: "active",
        })
        return HttpResponse.json({ patientId: "patient-3" })
      }),
    )

    render(<PatientsPage />)
    expect(await screen.findByText("Jordan Lee")).toBeInTheDocument()
    expect(screen.getByText("Morgan Chen")).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText("Search by name or email..."), "jordan")
    expect(screen.getByText("Jordan Lee")).toBeInTheDocument()
    expect(screen.queryByText("Morgan Chen")).not.toBeInTheDocument()

    await user.clear(screen.getByPlaceholderText("Search by name or email..."))
    await user.click(screen.getByRole("button", { name: "Add Patient" }))
    await user.type(screen.getByLabelText("First Name"), "Avery")
    await user.type(screen.getByLabelText("Last Name"), "Kim")
    await user.type(screen.getByLabelText("Email"), "avery@example.com")
    await user.click(screen.getByRole("button", { name: "Create Patient" }))

    expect(await screen.findByText("Avery Kim")).toBeInTheDocument()
    await waitFor(() =>
      expect(createdPayload).toEqual({
        firstName: "Avery",
        lastName: "Kim",
        email: "avery@example.com",
        phone: "",
      }),
    )
    expect(screen.queryByRole("heading", { name: "Add New Patient" })).not.toBeInTheDocument()
  }, 15_000)

  it("shows an empty directory when the server returns no patients", async () => {
    server.use(
      http.get(`${api}/api/patients/`, () =>
        HttpResponse.json({ patients: [] }),
      ),
    )

    render(<PatientsPage />)

    expect(await screen.findByText("No patients match your filters.")).toBeInTheDocument()
    expect(screen.getByText("0 patients under your care")).toBeInTheDocument()
  })

  it("shows the backend error while keeping the directory usable", async () => {
    server.use(
      http.get(`${api}/api/patients/`, () =>
        HttpResponse.json({ detail: "Patient service unavailable" }, { status: 503 }),
      ),
    )

    render(<PatientsPage />)

    expect(await screen.findByText("Failed to load patients")).toBeInTheDocument()
    expect(screen.getByText("Patient service unavailable")).toBeInTheDocument()
    expect(screen.getByPlaceholderText("Search by name or email...")).toBeInTheDocument()
  })
})
