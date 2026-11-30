import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Sidebar } from "./sidebar"

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), usePathname: vi.fn() }))

vi.mock("next/navigation", () => ({ usePathname: mocks.usePathname }))
vi.mock("@/app/providers", () => ({ useAuth: mocks.useAuth }))
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        onClick?.(event)
        event.preventDefault()
      }}
    >
      {children}
    </a>
  ),
}))

describe("Sidebar", () => {
  afterEach(cleanup)

  it("marks the current therapist route active and calls onNavigate", () => {
    const onNavigate = vi.fn()
    mocks.useAuth.mockReturnValue({ role: "therapist" })
    mocks.usePathname.mockReturnValue("/patients/p-1")

    render(<Sidebar onNavigate={onNavigate} />)

    const patients = screen.getByRole("link", { name: "Patients" })
    expect(patients).toHaveAttribute("href", "/patients")
    expect(patients.className).toContain("bg-sidebar-accent")
    expect(screen.getByRole("link", { name: "AI Clinical Assistant" })).toBeInTheDocument()
    fireEvent.click(patients)
    expect(onNavigate).toHaveBeenCalledOnce()
  })

  it("shows only administrative destinations for administrators", () => {
    mocks.useAuth.mockReturnValue({ role: "admin" })
    mocks.usePathname.mockReturnValue("/admin/dashboard")

    render(<Sidebar />)

    expect(screen.getByRole("link", { name: "Admin Dashboard" }).className).toContain(
      "bg-sidebar-accent",
    )
    expect(screen.getByRole("link", { name: "Therapist Access" })).toHaveAttribute(
      "href",
      "/admin/therapists",
    )
    expect(screen.queryByRole("link", { name: "Patients" })).not.toBeInTheDocument()
  })
})
