import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RiskQueue } from "./risk-queue"

const mocks = vi.hoisted(() => ({ usePatients: vi.fn() }))
vi.mock("@/lib/hooks", () => ({ usePatients: mocks.usePatients }))

describe("RiskQueue", () => {
  afterEach(cleanup)

  beforeEach(() => vi.clearAllMocks())

  it("shows highest-risk patients first and limits the queue to five", () => {
    mocks.usePatients.mockReturnValue({
      loading: false,
      error: null,
      data: [
        { id: "low", firstName: "Low Risk", riskLevel: "low" },
        { id: "high", firstName: "High Risk", riskLevel: "high" },
        { id: "critical", firstName: "Critical Risk", riskLevel: "critical" },
        { id: "medium", firstName: "Medium Risk", riskLevel: "medium" },
        { id: "high-2", firstName: "Second High", riskLevel: "high" },
        { id: "low-2", firstName: "Second Low", riskLevel: "low" },
      ],
    })
    render(<RiskQueue />)

    const links = screen.getAllByRole("link")
    expect(links[1]).toHaveAttribute("href", "/patients/critical")
    expect(links.map((link) => link.getAttribute("href"))).not.toContain("/patients/low-2")
    expect(screen.getByText("Critical Risk")).toBeInTheDocument()
  })

  it("renders error and empty queue states", () => {
    mocks.usePatients.mockReturnValue({
      loading: false,
      error: new Error("offline"),
      data: null,
    })
    const { rerender } = render(<RiskQueue />)
    expect(screen.getByText("Failed to load patients")).toBeInTheDocument()

    mocks.usePatients.mockReturnValue({ loading: false, error: null, data: [] })
    rerender(<RiskQueue />)
    expect(screen.getByText("No patients yet")).toBeInTheDocument()
  })
})
