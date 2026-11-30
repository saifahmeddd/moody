import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { EarlyWarningAlerts } from "./early-warning-alerts"

const mocks = vi.hoisted(() => ({
  useRiskAlerts: vi.fn(),
  useAcknowledgeRiskAlert: vi.fn(),
  acknowledge: vi.fn(),
}))

vi.mock("@/lib/hooks", () => ({
  useRiskAlerts: mocks.useRiskAlerts,
  useAcknowledgeRiskAlert: mocks.useAcknowledgeRiskAlert,
}))

describe("EarlyWarningAlerts", () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.useAcknowledgeRiskAlert.mockReturnValue({
      execute: mocks.acknowledge,
      loading: false,
      error: null,
    })
    mocks.acknowledge.mockResolvedValue(undefined)
  })

  it("renders loading and failure states", () => {
    mocks.useRiskAlerts.mockReturnValue({ data: null, loading: true, error: null })
    const { container, rerender } = render(<EarlyWarningAlerts />)
    expect(container.querySelector(".animate-pulse")).toBeInTheDocument()

    mocks.useRiskAlerts.mockReturnValue({
      data: null,
      loading: false,
      error: new Error("offline"),
    })
    rerender(<EarlyWarningAlerts />)
    expect(screen.getByText("Failed to load alerts")).toBeInTheDocument()
  })

  it("hides acknowledged alerts and allows acknowledging an active risk", async () => {
    mocks.useRiskAlerts.mockReturnValue({
      loading: false,
      error: null,
      data: [
        {
          id: "alert-1",
          patientId: "patient-1",
          patientFirstName: "Aisha",
          riskLevel: "critical",
          createdAt: "2025-01-02T10:00:00Z",
          description: "Mood scores have fallen.",
          isAcknowledged: false,
        },
        {
          id: "alert-2",
          patientId: "patient-2",
          patientFirstName: "Already Reviewed",
          riskLevel: "low",
          createdAt: "2025-01-01T10:00:00Z",
          isAcknowledged: true,
        },
      ],
    })
    render(<EarlyWarningAlerts />)

    expect(screen.getByText("Aisha — Risk Alert")).toBeInTheDocument()
    expect(screen.getByText("Critical")).toBeInTheDocument()
    expect(screen.queryByText("Already Reviewed — Risk Alert")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }))

    await waitFor(() => expect(mocks.acknowledge).toHaveBeenCalledWith("alert-1"))
    expect(screen.getByRole("link", { name: /Review/ })).toHaveAttribute(
      "href",
      "/patients/patient-1",
    )
  })

  it("shows an empty state when all alerts are acknowledged", () => {
    mocks.useRiskAlerts.mockReturnValue({
      loading: false,
      error: null,
      data: [{ id: "seen", isAcknowledged: true }],
    })

    render(<EarlyWarningAlerts />)

    expect(screen.getByText("No active alerts")).toBeInTheDocument()
  })
})
