import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import LoginPage from "./page"

const mocks = vi.hoisted(() => ({
  setPersistence: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  terminatePortalSession: vi.fn(),
  replace: vi.fn(),
}))

vi.mock("firebase/auth", () => ({
  browserLocalPersistence: "local",
  browserSessionPersistence: "session",
  setPersistence: mocks.setPersistence,
  signInWithEmailAndPassword: mocks.signInWithEmailAndPassword,
  signOut: mocks.signOut,
}))

vi.mock("@/lib/firebase", () => ({ auth: {} }))
vi.mock("@/lib/auth-session", () => ({
  terminatePortalSession: mocks.terminatePortalSession,
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}))

describe("login page", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.terminatePortalSession.mockResolvedValue(undefined)
    mocks.setPersistence.mockResolvedValue(undefined)
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ access: { role: "admin", verified: true } }),
      }),
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("uses remembered-device persistence and routes an approved admin", async () => {
    const user = userEvent.setup()
    mocks.signInWithEmailAndPassword.mockResolvedValue({
      user: {
        getIdTokenResult: async () => ({
          token: "firebase-token",
          claims: { role: "therapist", verified: true },
        }),
      },
    })
    render(<LoginPage />)

    await screen.findByRole("heading", { name: /sign in to your/i })
    await user.type(screen.getByLabelText("Email address"), "  admin@example.com  ")
    await user.type(screen.getByLabelText("Password"), "correct horse")
    await user.click(screen.getByRole("button", { name: "Remember this device" }))
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/admin/dashboard"))
    expect(mocks.setPersistence).toHaveBeenCalledWith({}, "local")
    expect(mocks.signInWithEmailAndPassword).toHaveBeenCalledWith(
      {},
      "admin@example.com",
      "correct horse",
    )
    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:8000/api/auth/access-status",
      expect.objectContaining({
        headers: { Authorization: "Bearer firebase-token" },
      }),
    )
  })

  it("shows a mapped credential error without navigating", async () => {
    const user = userEvent.setup()
    mocks.signInWithEmailAndPassword.mockRejectedValue({
      code: "auth/invalid-credential",
      message: "Invalid credential",
    })
    render(<LoginPage />)

    await screen.findByRole("heading", { name: /sign in to your/i })
    await user.type(screen.getByLabelText("Email address"), "person@example.com")
    await user.type(screen.getByLabelText("Password"), "wrong-password")
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password. Please check your credentials, register a new account, or reset your password.",
    )
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it("signs out an unverified therapist and explains the pending approval", async () => {
    const user = userEvent.setup()
    mocks.signInWithEmailAndPassword.mockResolvedValue({
      user: {
        getIdTokenResult: async () => ({
          token: "firebase-token",
          claims: { role: "therapist", verified: false },
        }),
      },
    })
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        access: { role: "therapist", verified: false, status: "pending_verification" },
      }),
    } as Response)
    render(<LoginPage />)

    await screen.findByRole("heading", { name: /sign in to your/i })
    await user.type(screen.getByLabelText("Email address"), "therapist@example.com")
    await user.type(screen.getByLabelText("Password"), "secure-password")
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your account is pending admin verification. You will be able to sign in after approval.",
    )
    expect(mocks.signOut).toHaveBeenCalled()
    expect(mocks.replace).not.toHaveBeenCalled()
  })
})
