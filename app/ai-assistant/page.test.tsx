import type { ReactNode } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import AIAssistantPage from "./page"

const mocks = vi.hoisted(() => ({
  patients: [
    { id: "patient-1", firstName: "Jordan", lastName: "Lee", email: "jordan@example.com" },
  ],
  appointments: [
    {
      id: "appointment-1",
      patientId: "patient-1",
      type: "Therapy",
      scheduledAt: "2025-03-10T10:00:00.000Z",
    },
  ],
  loading: false,
  taskResult: undefined as
    | { status?: string; error?: string; result?: Record<string, unknown> }
    | undefined,
  summarize: vi.fn(),
  extractActionItems: vi.fn(),
  generateProgressReport: vi.fn(),
  extractNotesFile: vi.fn(),
}))

vi.mock("@/lib/hooks", () => ({
  usePatients: () => ({ data: mocks.patients, loading: mocks.loading }),
  useAppointments: () => ({ data: mocks.appointments, loading: mocks.loading }),
  useSummarizeNotes: () => ({ execute: mocks.summarize, loading: false }),
  useExtractActionItems: () => ({ execute: mocks.extractActionItems, loading: false }),
  useGenerateProgressReport: () => ({ execute: mocks.generateProgressReport, loading: false }),
  useExtractNotesFile: () => ({
    execute: mocks.extractNotesFile,
    loading: false,
    error: null,
  }),
  useTaskStatus: (taskId: string | null) => ({
    data: taskId ? mocks.taskResult : undefined,
    running: false,
    elapsedSeconds: 0,
  }),
}))

vi.mock("@/lib/api", () => ({
  aiAPI: {
    getNotesDocument: vi.fn().mockResolvedValue({ document: null }),
    saveNotesDocument: vi.fn().mockResolvedValue({ document: null }),
    getLatestTask: vi.fn().mockResolvedValue({ task: null }),
  },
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

describe("AI clinical assistant", () => {
  beforeEach(() => {
    mocks.loading = false
    mocks.taskResult = { status: "queued" }
    mocks.summarize.mockReset()
    mocks.summarize.mockResolvedValue({ taskId: "task-1" })
    mocks.extractActionItems.mockReset()
    mocks.generateProgressReport.mockReset()
    mocks.extractNotesFile.mockReset()
    mocks.patients = [
      { id: "patient-1", firstName: "Jordan", lastName: "Lee", email: "jordan@example.com" },
    ]
    mocks.appointments = [
      {
        id: "appointment-1",
        patientId: "patient-1",
        type: "Therapy",
        scheduledAt: "2025-03-10T10:00:00.000Z",
      },
    ]
  })

  afterEach(() => cleanup())

  it("submits selected appointment notes and keeps them after submitting", async () => {
    const user = userEvent.setup({ delay: null })
    render(<AIAssistantPage />)

    const appointmentSelect = screen.getByRole("combobox", {
      name: "Select Appointment *",
    })
    await user.click(appointmentSelect)
    await user.click(
      await screen.findByRole("option", { name: /Jordan Lee - Therapy/ }),
    )
    const notes = screen.getByLabelText("Session Notes/Transcript *")
    await user.type(notes, "Discussed sleep routine and coping strategies.")
    await user.click(screen.getByRole("button", { name: "Summarize Notes" }))

    expect(mocks.summarize).toHaveBeenCalledWith({
      appointmentId: "appointment-1",
      content: "Discussed sleep routine and coping strategies.",
      filename: null,
    })
    expect(await screen.findByText("Task Status")).toBeInTheDocument()
    expect(screen.getByText("Pending")).toBeInTheDocument()
    // Notes stay in place (and are saved) so a refresh or re-run keeps them.
    expect(notes).toHaveValue("Discussed sleep routine and coping strategies.")
  }, 15_000)

  it("renders a task failure returned by the asynchronous status hook", async () => {
    mocks.taskResult = {
      status: "failed",
      error: "AI service could not process these notes",
    }

    const user = userEvent.setup({ delay: null })
    render(<AIAssistantPage />)

    await user.click(screen.getByRole("combobox", { name: "Select Appointment *" }))
    await user.click(
      await screen.findByRole("option", { name: /Jordan Lee - Therapy/ }),
    )
    await user.type(
      screen.getByLabelText("Session Notes/Transcript *"),
      "Session notes for the task.",
    )
    await user.click(screen.getByRole("button", { name: "Summarize Notes" }))

    expect(
      await screen.findByText("AI service could not process these notes"),
    ).toBeInTheDocument()
    expect(mocks.summarize).toHaveBeenCalledOnce()
  })
})
