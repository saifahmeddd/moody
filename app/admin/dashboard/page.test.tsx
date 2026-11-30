import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test-utils/msw"
import AdminDashboardPage from "./page"

const mocks = vi.hoisted(() => ({
  user: {
    displayName: "Morgan Admin",
    getIdToken: vi.fn().mockResolvedValue("admin-token"),
  },
  refreshClaims: vi.fn().mockResolvedValue(undefined),
  push: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock("@/app/providers", () => ({
  useAuth: () => ({ user: mocks.user, refreshClaims: mocks.refreshClaims }),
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

const therapistsUrl = "http://localhost:8000/api/auth/therapists"

describe("admin dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => cleanup())

  it("shows therapist metrics and navigates to admin actions", async () => {
    server.use(
      http.get(therapistsUrl, () =>
        HttpResponse.json({
          therapists: [
            { uid: "pending-1", name: "Pending Therapist", verified: false },
            { uid: "verified-1", name: "Verified Therapist", verified: true },
          ],
        }),
      ),
    )

    const user = userEvent.setup()
    render(<AdminDashboardPage />)

    expect(await screen.findByText("Admin Actions")).toBeInTheDocument()
    expect(screen.getByText("Welcome back, Morgan Admin")).toBeInTheDocument()
    expect(screen.getByText("1 Pending")).toBeInTheDocument()
    expect(screen.getAllByText("2", { exact: true })).toHaveLength(1)
    expect(mocks.refreshClaims).toHaveBeenCalledOnce()

    await user.click(screen.getByRole("button", { name: "Open Therapist Access" }))
    await user.click(screen.getByRole("button", { name: "Open Admin Settings" }))

    expect(mocks.push).toHaveBeenNthCalledWith(1, "/admin/therapists")
    expect(mocks.push).toHaveBeenNthCalledWith(2, "/admin/settings")
  })

  it("renders a useful API error instead of hiding a failed load", async () => {
    server.use(
      http.get(therapistsUrl, () =>
        HttpResponse.json({ detail: "Therapist service unavailable" }, { status: 503 }),
      ),
    )

    render(<AdminDashboardPage />)

    expect(await screen.findByText("Therapist service unavailable")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText("Admin Actions")).toBeInTheDocument())
  })
})
