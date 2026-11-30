import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AuthBrandPanel } from "./auth-brand-panel"

describe("AuthBrandPanel", () => {
  afterEach(cleanup)

  it("presents the portal identity and all clinical-care benefits", () => {
    render(<AuthBrandPanel />)

    expect(screen.getByText("Moody")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: /intelligent insight/i })).toBeInTheDocument()
    expect(screen.getByText("Proactive risk monitoring")).toBeInTheDocument()
    expect(screen.getByText("AI-generated clinical summaries")).toBeInTheDocument()
    expect(screen.getByText("Secure team workflows")).toBeInTheDocument()
    expect(screen.getByText("Early warning detection")).toBeInTheDocument()
  })
})
