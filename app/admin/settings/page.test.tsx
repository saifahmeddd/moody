import type { ReactNode } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test-utils/msw"
import AdminSettingsPage from "./page"

const mocks = vi.hoisted(() => ({
  user: {
    displayName: "Admin User",
    email: "admin@example.com",
    getIdToken: vi.fn().mockResolvedValue("admin-token"),
  },
  updateProfile: vi.fn().mockResolvedValue(undefined),
  reauthenticate: vi.fn().mockResolvedValue(undefined),
  updatePassword: vi.fn().mockResolvedValue(undefined),
  credential: vi.fn((email: string, password: string) => ({ email, password })),
  terminatePortalSession: vi.fn().mockResolvedValue(undefined),
  replace: vi.fn(),
}))

vi.mock("firebase/auth", () => ({
  EmailAuthProvider: { credential: mocks.credential },
  reauthenticateWithCredential: mocks.reauthenticate,
  updatePassword: mocks.updatePassword,
  updateProfile: mocks.updateProfile,
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}))

vi.mock("@/app/providers", () => ({
  useAuth: () => ({ user: mocks.user }),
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

vi.mock("@/lib/firebase", () => ({ auth: {} }))
vi.mock("@/lib/auth-session", () => ({
  terminatePortalSession: mocks.terminatePortalSession,
}))

const profileUrl = "http://localhost:8000/api/auth/profile"

describe("admin settings", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => cleanup())

  it("saves a trimmed profile name and confirms success", async () => {
    let payload: unknown
    server.use(
      http.patch(profileUrl, async ({ request }) => {
        payload = await request.json()
        return HttpResponse.json({ status: "success" })
      }),
    )

    const user = userEvent.setup()
    render(<AdminSettingsPage />)

    const name = await screen.findByLabelText("Name")
    expect(name).toHaveValue("Admin User")
    await user.clear(name)
    await user.type(name, "  Updated Admin  ")
    await user.click(screen.getByRole("button", { name: "Save Name" }))

    expect(await screen.findByText("Name updated successfully.")).toBeInTheDocument()
    expect(mocks.updateProfile).toHaveBeenCalledWith(mocks.user, {
      displayName: "Updated Admin",
    })
    expect(payload).toEqual({ name: "Updated Admin" })
  })

  it("shows the backend error when saving a name is rejected", async () => {
    server.use(
      http.patch(profileUrl, () =>
        HttpResponse.json({ detail: "Profile update rejected" }, { status: 400 }),
      ),
    )

    const user = userEvent.setup()
    render(<AdminSettingsPage />)
    const name = await screen.findByLabelText("Name")
    await user.clear(name)
    await user.type(name, "New Name")
    await user.click(screen.getByRole("button", { name: "Save Name" }))

    expect(await screen.findByText("Profile update rejected")).toBeInTheDocument()
  })

  it("validates mismatched passwords without calling Firebase", async () => {
    const user = userEvent.setup()
    render(<AdminSettingsPage />)

    await user.type(await screen.findByLabelText("Current Password"), "CurrentPass1!")
    await user.type(screen.getByLabelText("New Password"), "NewPass123!")
    await user.type(screen.getByLabelText("Confirm New Password"), "DifferentPass123!")
    await user.click(screen.getByRole("button", { name: "Change Password" }))

    expect(await screen.findByText("New passwords do not match.")).toBeInTheDocument()
    expect(mocks.reauthenticate).not.toHaveBeenCalled()
    expect(mocks.updatePassword).not.toHaveBeenCalled()
  })

  it("reauthenticates and changes a valid password", async () => {
    const user = userEvent.setup()
    render(<AdminSettingsPage />)

    await user.type(await screen.findByLabelText("Current Password"), "CurrentPass1!")
    await user.type(screen.getByLabelText("New Password"), "NewPass123!")
    await user.type(screen.getByLabelText("Confirm New Password"), "NewPass123!")
    await user.click(screen.getByRole("button", { name: "Change Password" }))

    expect(await screen.findByText("Password changed successfully.")).toBeInTheDocument()
    expect(mocks.credential).toHaveBeenCalledWith("admin@example.com", "CurrentPass1!")
    expect(mocks.reauthenticate).toHaveBeenCalledWith(mocks.user, {
      email: "admin@example.com",
      password: "CurrentPass1!",
    })
    expect(mocks.updatePassword).toHaveBeenCalledWith(mocks.user, "NewPass123!")
  })
})
