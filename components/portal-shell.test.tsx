import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PortalShell } from "./portal-shell"

vi.mock("@/components/sidebar", () => ({
  Sidebar: () => <nav aria-label="Portal sidebar">Portal navigation</nav>,
}))
vi.mock("@/components/topbar", () => ({
  Topbar: ({ title, subtitle }: { title: string; subtitle?: string }) => (
    <header>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </header>
  ),
}))

describe("PortalShell", () => {
  afterEach(cleanup)

  it("composes navigation, page context, and page content", () => {
    render(
      <PortalShell title="Patients" subtitle="Manage your caseload">
        <p>Patient directory</p>
      </PortalShell>,
    )

    expect(screen.getByRole("navigation", { name: "Portal sidebar" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Patients" })).toBeInTheDocument()
    expect(screen.getByText("Manage your caseload")).toBeInTheDocument()
    expect(screen.getByRole("main")).toHaveTextContent("Patient directory")
  })
})
