import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Topbar } from "./topbar"

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  useAuth: vi.fn(),
  useNotifications: vi.fn(),
  terminatePortalSession: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}))
vi.mock("@/app/providers", () => ({ useAuth: mocks.useAuth }))
vi.mock("@/lib/hooks", () => ({ useNotifications: mocks.useNotifications }))
vi.mock("@/lib/auth-session", () => ({
  terminatePortalSession: mocks.terminatePortalSession,
}))

describe("Topbar", () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.useAuth.mockReturnValue({
      user: null,
      role: "therapist",
      verified: true,
    })
    mocks.useNotifications.mockReturnValue({ data: [] })
  })

  it("shows page context and routes therapist searches to patients", () => {
    render(<Topbar title="Care overview" subtitle="Your caseload" />)

    expect(screen.getByRole("heading", { name: "Care overview" })).toBeInTheDocument()
    expect(screen.getByText("Your caseload")).toBeInTheDocument()
    const search = screen.getByPlaceholderText("Search patients, notes...")
    fireEvent.change(search, { target: { value: "  Aisha Chen  " } })
    fireEvent.submit(search.closest("form")!)

    expect(mocks.push).toHaveBeenCalledWith("/patients?q=Aisha%20Chen")
  })

  it("uses the admin search route and opens notifications", () => {
    mocks.useAuth.mockReturnValue({
      user: null,
      role: "admin",
      verified: false,
    })
    mocks.useNotifications.mockReturnValue({
      data: [{ isRead: false }, { isRead: true }],
    })
    render(<Topbar title="Administration" />)

    const search = screen.getByPlaceholderText(
      "Search therapists by name, email, phone...",
    )
    fireEvent.change(search, { target: { value: "therapist one" } })
    fireEvent.submit(search.closest("form")!)
    fireEvent.click(screen.getAllByRole("button", { name: "Notifications" })[0])

    expect(mocks.push).toHaveBeenNthCalledWith(
      1,
      "/admin/therapists?q=therapist%20one",
    )
    expect(mocks.push).toHaveBeenNthCalledWith(2, "/notifications")
    expect(document.querySelector(".bg-destructive")).toBeInTheDocument()
  })
})
