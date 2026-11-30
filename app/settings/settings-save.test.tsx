import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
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
}))

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
}))

vi.mock("@/lib/firebase", () => ({ auth: firebaseState }))
vi.mock("@/app/providers", () => ({
  useAuth: () => ({
    user: {
      displayName: "Therapist Name",
      email: "therapist@example.com",
      photoURL: null,
      getIdToken: async () => "test-token",
    },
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

  beforeEach(() => {
    savedPayload = undefined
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
        savedPayload = await request.json()
        return HttpResponse.json({ status: "success" })
      }),
    )
  })

  afterEach(() => cleanup())

  it.fails("sends only changed fields while showing save confirmation (D-10)", async () => {
    const user = userEvent.setup()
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
    expect.soft(savedPayload).toEqual({
      name: "Updated Name",
      qualifications: "Updated Qualifications",
    })
  })
})
