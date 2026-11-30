import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpResponse, http } from "msw"
import { server } from "@/test-utils/msw"
import SettingsPage from "./page"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    uid: "settings-save-test",
    getIdToken: async () => "test-token",
  },
  user: {
    displayName: "Therapist Name",
    email: "therapist@example.com",
    photoURL: null,
    metadata: {
      lastSignInTime: null,
      creationTime: null,
    },
    getIdToken: async () => "test-token",
  },
  reauthenticate: vi.fn(),
  updatePassword: vi.fn(),
}))

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
  EmailAuthProvider: {
    credential: (email: string, password: string) => ({ email, password }),
  },
  reauthenticateWithCredential: firebaseState.reauthenticate,
  updatePassword: firebaseState.updatePassword,
}))

vi.mock("@/lib/firebase", () => ({ auth: firebaseState }))
vi.mock("@/app/providers", () => ({
  useAuth: () => ({
    user: firebaseState.user,
    role: "therapist",
    verified: true,
  }),
}))
vi.mock("@/app/protected-route", () => ({
  ProtectedRoute: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("@/components/portal-shell", () => ({
  PortalShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}))

const api = "http://localhost:8000"

describe("settings profile save", () => {
  let savedPayload: unknown
  let patchRequests: number

  beforeEach(() => {
    savedPayload = undefined
    patchRequests = 0
    firebaseState.reauthenticate.mockResolvedValue(undefined)
    firebaseState.updatePassword.mockResolvedValue(undefined)
    firebaseState.currentUser.uid = `settings-test-${Date.now()}`
    server.use(
      http.get(`${api}/api/auth/profile`, () =>
        HttpResponse.json({
          profile: {
            name: "Original Name",
            email: "therapist@example.com",
            qualifications: "Original Qualifications",
            licenseNumber: "LIC-123",
            specializations: [],
            profilePhoto: "",
            bio: "",
          },
        }),
      ),
      http.patch(`${api}/api/auth/profile`, async ({ request }) => {
        patchRequests += 1
        savedPayload = await request.json()
        return HttpResponse.json({ status: "success" })
      }),
    )
  })

  afterEach(() => cleanup())

  it("sends only changed fields while showing save confirmation (D-10)", async () => {
    const user = userEvent.setup({ delay: null })
    render(<SettingsPage />)

    const fullName = await screen.findByLabelText("Full Name")
    const qualifications = screen.getByLabelText("Qualifications")
    await user.clear(fullName)
    await user.type(fullName, "Updated Name")
    await user.clear(qualifications)
    await user.type(qualifications, "Updated Qualifications")
    await user.click(screen.getByRole("button", { name: "Save changes" }))

    await screen.findByText("Profile saved successfully.")
    await waitFor(() => expect(savedPayload).not.toBeUndefined())
    expect(savedPayload).toEqual({
      name: "Updated Name",
      qualifications: "Updated Qualifications",
    })
    await user.click(screen.getByRole("button", { name: "Save changes" }))
    expect(await screen.findByText("No changes to save.")).toBeInTheDocument()
    expect(patchRequests).toBe(1)
  }, 15_000)

  it("does not send an update when no profile fields changed", async () => {
    const user = userEvent.setup()
    render(<SettingsPage />)

    await screen.findByLabelText("Full Name")
    await user.click(screen.getByRole("button", { name: "Save changes" }))

    expect(await screen.findByText("No changes to save.")).toBeInTheDocument()
    expect(patchRequests).toBe(0)
  })

  it("reports profile load failures", async () => {
    server.use(
      http.get(`${api}/api/auth/profile`, () =>
        HttpResponse.json({ detail: "unavailable" }, { status: 500 }),
      ),
    )
    render(<SettingsPage />)

    expect(await screen.findByText("Could not load your profile data.")).toBeInTheDocument()
  })

  it("reports profile save failures without confirming success", async () => {
    server.use(
      http.patch(`${api}/api/auth/profile`, () =>
        HttpResponse.json({ detail: "unavailable" }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    render(<SettingsPage />)

    const fullName = await screen.findByLabelText("Full Name")
    await user.clear(fullName)
    await user.type(fullName, "Updated Name")
    await user.click(screen.getByRole("button", { name: "Save changes" }))

    expect(await screen.findByText("Failed to save profile. Please try again.")).toBeInTheDocument()
  })

  it("saves enabled availability slots in the mobile API format", async () => {
    const user = userEvent.setup()
    render(<SettingsPage />)

    await screen.findByLabelText("Full Name")
    await user.click(screen.getByRole("tab", { name: "Availability" }))
    await user.click(screen.getAllByRole("switch")[0])
    await user.click(screen.getByRole("button", { name: "Save availability" }))

    expect(await screen.findByText("Availability saved successfully.")).toBeInTheDocument()
    expect(savedPayload).toEqual({
      availability: [
        { dayOfWeek: 2, startTime: "09:00", endTime: "17:00" },
        { dayOfWeek: 3, startTime: "09:00", endTime: "17:00" },
        { dayOfWeek: 4, startTime: "09:00", endTime: "17:00" },
        { dayOfWeek: 5, startTime: "09:00", endTime: "17:00" },
      ],
    })
  })

  it("saves changed notification preferences", async () => {
    const user = userEvent.setup()
    render(<SettingsPage />)

    await screen.findByLabelText("Full Name")
    await user.click(screen.getByRole("tab", { name: "Notifications" }))
    const weeklyDigest = screen.getByText("Weekly digest").parentElement?.parentElement
    if (!weeklyDigest) throw new Error("Weekly digest switch row was not rendered")
    await user.click(within(weeklyDigest).getByRole("switch"))
    await user.click(screen.getByRole("button", { name: "Save preferences" }))

    expect(await screen.findByText("Notification preferences saved successfully.")).toBeInTheDocument()
    expect(savedPayload).toEqual({
      notificationPreferences: {
        riskAlerts: true,
        bookingRequests: true,
        clinicalSummaries: true,
        appointmentReminders: true,
        adminMessages: false,
        weeklyDigest: true,
      },
    })
  })

  it("reports notification preference save failures", async () => {
    server.use(
      http.patch(`${api}/api/auth/profile`, () =>
        HttpResponse.json({ detail: "unavailable" }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    render(<SettingsPage />)

    await screen.findByLabelText("Full Name")
    await user.click(screen.getByRole("tab", { name: "Notifications" }))
    await user.click(screen.getByRole("button", { name: "Save preferences" }))

    expect(await screen.findByText("Failed to save notification preferences")).toBeInTheDocument()
  })

  it("validates and changes the password", async () => {
    const user = userEvent.setup()
    const { container } = render(<SettingsPage />)

    await screen.findByLabelText("Full Name")
    await user.click(screen.getByRole("tab", { name: "Security" }))
    const [current, next, confirmation] =
      container.querySelectorAll<HTMLInputElement>('input[type="password"]')

    await user.type(current, "CurrentPassword1!")
    await user.type(next, "NewStrong2!")
    await user.type(confirmation, "OtherStrong3!")
    await user.click(screen.getByRole("button", { name: "Update password" }))
    expect(await screen.findByText("New passwords do not match.")).toBeInTheDocument()

    await user.clear(confirmation)
    await user.type(confirmation, "NewStrong2!")
    await user.click(screen.getByRole("button", { name: "Update password" }))

    expect(await screen.findByText("Password changed successfully.")).toBeInTheDocument()
    expect(firebaseState.reauthenticate).toHaveBeenCalledOnce()
    expect(firebaseState.updatePassword).toHaveBeenCalledOnce()
  })

  it("explains invalid current password errors", async () => {
    firebaseState.reauthenticate.mockRejectedValue(
      Object.assign(new Error("Wrong password"), { code: "auth/wrong-password" }),
    )
    const user = userEvent.setup()
    const { container } = render(<SettingsPage />)

    await screen.findByLabelText("Full Name")
    await user.click(screen.getByRole("tab", { name: "Security" }))
    const [current, next, confirmation] =
      container.querySelectorAll<HTMLInputElement>('input[type="password"]')

    await user.type(current, "CurrentPassword1!")
    await user.type(next, "NewStrong2!")
    await user.type(confirmation, "NewStrong2!")
    await user.click(screen.getByRole("button", { name: "Update password" }))

    expect(await screen.findByText("The current password is incorrect.")).toBeInTheDocument()
  })
})
