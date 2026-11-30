import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ProtectedRoute } from "./protected-route"

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  useAuth: vi.fn(),
  terminatePortalSession: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}))
vi.mock("@/app/providers", () => ({ useAuth: mocks.useAuth }))
vi.mock("@/lib/auth-session", () => ({
  terminatePortalSession: mocks.terminatePortalSession,
}))

describe("ProtectedRoute", () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.terminatePortalSession.mockResolvedValue(undefined)
  })

  it("shows a loading view until the auth state is known", () => {
    mocks.useAuth.mockReturnValue({
      user: null,
      loading: true,
      role: null,
      verified: false,
    })
    render(
      <ProtectedRoute>
        <p>Private content</p>
      </ProtectedRoute>,
    )

    expect(screen.getByText("Verifying your authentication...")).toBeInTheDocument()
    expect(screen.queryByText("Private content")).not.toBeInTheDocument()
  })

  it("renders authenticated, verified users", () => {
    mocks.useAuth.mockReturnValue({
      user: { uid: "u-1" },
      loading: false,
      role: "therapist",
      verified: true,
    })
    render(
      <ProtectedRoute>
        <p>Private content</p>
      </ProtectedRoute>,
    )

    expect(screen.getByText("Private content")).toBeInTheDocument()
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it("ends an unauthenticated session and redirects to sign in", async () => {
    mocks.useAuth.mockReturnValue({
      user: null,
      loading: false,
      role: null,
      verified: false,
    })
    render(<ProtectedRoute><p>Private content</p></ProtectedRoute>)

    await waitFor(() => expect(mocks.terminatePortalSession).toHaveBeenCalledOnce())
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/login"))
    expect(screen.queryByText("Private content")).not.toBeInTheDocument()
  })

  it("redirects users to their role dashboard when the role is disallowed", async () => {
    mocks.useAuth.mockReturnValue({
      user: { uid: "admin-1" },
      loading: false,
      role: "admin",
      verified: true,
    })
    render(
      <ProtectedRoute allowedRoles={["therapist"]}>
        <p>Therapist content</p>
      </ProtectedRoute>,
    )

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/admin/dashboard"))
  })

  it("redirects unverified therapists to login", async () => {
    mocks.useAuth.mockReturnValue({
      user: { uid: "u-1" },
      loading: false,
      role: "therapist",
      verified: false,
    })
    render(<ProtectedRoute><p>Private content</p></ProtectedRoute>)

    await waitFor(() => expect(mocks.terminatePortalSession).toHaveBeenCalledOnce())
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/login"))
  })

  it("redirects signed-out sessions restored from browser history", async () => {
    mocks.terminatePortalSession.mockReturnValue(new Promise(() => {}))
    mocks.useAuth.mockReturnValue({
      user: null,
      loading: false,
      role: null,
      verified: false,
    })
    render(<ProtectedRoute><p>Private content</p></ProtectedRoute>)
    const pageShow = new Event("pageshow")
    Object.defineProperty(pageShow, "persisted", { value: true })

    await act(async () => window.dispatchEvent(pageShow))
    expect(mocks.terminatePortalSession).toHaveBeenCalledOnce()
    expect(mocks.replace).toHaveBeenCalledWith("/login")
  })
})
