import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpResponse, http } from "msw"
import { server } from "@/test-utils/msw"
import PatientDetailPage from "./page"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    uid: "patient-detail-page-test",
    getIdToken: async () => "test-token",
  },
  router: { push: vi.fn() },
}))

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
}))

vi.mock("@/lib/firebase", () => ({ auth: firebaseState }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "patient-1" }),
  useRouter: () => firebaseState.router,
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

describe("patient detail page", () => {
  let notes: Array<Record<string, unknown>>
  let createdNote: unknown

  beforeEach(() => {
    firebaseState.currentUser.uid = `patient-detail-${Date.now()}`
    firebaseState.router.push.mockReset()
    notes = [
      {
        id: "note-1",
        content: "Discussed coping strategies.",
        tags: ["therapy"],
        createdAt: "2026-02-10T12:00:00.000Z",
        isConfidential: false,
      },
    ]
    createdNote = undefined
    server.use(
      http.get(`${api}/api/patients/patient-1`, () =>
        HttpResponse.json({
          patient: {
            id: "patient-1",
            firstName: "Jordan",
            lastName: "Lee",
            email: "jordan@example.com",
            phone: "555-0101",
            status: "active",
            riskLevel: "medium",
            clinicalNotes: "Follow-up planned.",
            createdAt: "2025-01-15T12:00:00.000Z",
          },
        }),
      ),
      http.get(`${api}/api/appointments/`, () =>
        HttpResponse.json({
          appointments: [
            {
              id: "appointment-1",
              patientId: "patient-1",
              scheduledAt: "2026-03-10T12:00:00.000Z",
              status: "completed",
              type: "Therapy Session",
              duration: 50,
            },
            {
              id: "appointment-other",
              patientId: "patient-2",
              scheduledAt: "2026-03-11T12:00:00.000Z",
              status: "completed",
            },
          ],
        }),
      ),
      http.get(`${api}/api/mood/entries/patient-1`, () =>
        HttpResponse.json({
          entries: [
            {
              id: "mood-1",
              moodScore: 7,
              description: "Feeling more settled",
              createdAt: "2026-03-09T12:00:00.000Z",
            },
          ],
        }),
      ),
      http.get(`${api}/api/notes/patient-1`, () =>
        HttpResponse.json({ notes }),
      ),
      http.post(`${api}/api/notes/`, async ({ request }) => {
        createdNote = await request.json()
        notes.push({
          id: "note-2",
          content: "Reviewed the treatment plan.",
          tags: ["follow-up", "plan"],
          createdAt: "2026-03-12T12:00:00.000Z",
          isConfidential: true,
        })
        return HttpResponse.json({ noteId: "note-2" })
      }),
      http.get(`${api}/api/patients/patient-1/mobile-activity`, () =>
        HttpResponse.json({
          linked: false,
          moodCheckins: [],
          journalEntries: [],
        }),
      ),
    )
  })

  afterEach(() => cleanup())

  it("shows the patient summary and lets the therapist create a clinical note", async () => {
    const user = userEvent.setup({ delay: null })
    render(<PatientDetailPage />)

    expect(await screen.findByRole("heading", { level: 1, name: "Jordan Lee" })).toBeInTheDocument()
    expect(screen.getByText("Follow-up planned.")).toBeInTheDocument()
    expect(screen.getByText("1", { selector: "p.text-2xl" })).toBeInTheDocument()

    await user.click(screen.getByRole("tab", { name: "Clinical Notes" }))
    expect(await screen.findByText("Discussed coping strategies.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Add Note" }))
    await user.type(
      screen.getByLabelText("Note Content"),
      "Reviewed the treatment plan.",
    )
    await user.type(screen.getByLabelText("Tags (comma-separated)"), "follow-up, plan")
    await user.click(screen.getByLabelText("Mark as confidential"))
    await user.click(screen.getByRole("button", { name: "Create Note" }))

    expect(await screen.findByText("Reviewed the treatment plan.")).toBeInTheDocument()
    await waitFor(() =>
      expect(createdNote).toEqual({
        patientId: "patient-1",
        content: "Reviewed the treatment plan.",
        tags: ["follow-up", "plan"],
        isConfidential: true,
      }),
    )
    expect(screen.getByText("Confidential")).toBeInTheDocument()
  }, 15_000)

  it("shows the not-found state when the patient request fails", async () => {
    server.use(
      http.get(`${api}/api/patients/patient-1`, () =>
        HttpResponse.json({ detail: "Patient record was not found" }, { status: 404 }),
      ),
    )

    render(<PatientDetailPage />)

    expect(await screen.findByRole("heading", { name: "Patient not found" })).toBeInTheDocument()
    expect(screen.getByText("Patient record was not found")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Back to directory" })).toHaveAttribute("href", "/patients")
  })
})
