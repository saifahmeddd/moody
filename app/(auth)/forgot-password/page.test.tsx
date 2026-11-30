import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import ForgotPasswordPage from "./page"

const mocks = vi.hoisted(() => ({
  sendPasswordResetEmail: vi.fn(),
}))

vi.mock("firebase/auth", () => ({
  sendPasswordResetEmail: mocks.sendPasswordResetEmail,
}))
vi.mock("@/lib/firebase", () => ({ auth: {} }))

describe("forgot password page", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.sendPasswordResetEmail.mockResolvedValue(undefined)
  })

  afterEach(cleanup)

  it("sends a trimmed email and displays the neutral confirmation", async () => {
    const user = userEvent.setup()
    render(<ForgotPasswordPage />)

    await user.type(screen.getByLabelText("Email address"), "  person@example.com  ")
    await user.click(screen.getByRole("button", { name: "Send reset link" }))

    expect(await screen.findByRole("heading", { name: "Check your inbox" })).toBeInTheDocument()
    expect(screen.getByText(/if an account exists for that email/i)).toBeInTheDocument()
    expect(mocks.sendPasswordResetEmail).toHaveBeenCalledWith({}, "person@example.com")
    expect(screen.queryByRole("button", { name: "Send reset link" })).not.toBeInTheDocument()
  })

  it("shows a helpful network error and allows retrying", async () => {
    const user = userEvent.setup()
    mocks.sendPasswordResetEmail.mockRejectedValueOnce({
      code: "auth/network-request-failed",
    })
    render(<ForgotPasswordPage />)

    await user.type(screen.getByLabelText("Email address"), "person@example.com")
    await user.click(screen.getByRole("button", { name: "Send reset link" }))

    expect(await screen.findByText(
      "Unable to connect. Check your internet connection and try again.",
    )).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Send reset link" })).toBeEnabled()
  })

  it("relies on required email validation before requesting a reset", async () => {
    const user = userEvent.setup()
    render(<ForgotPasswordPage />)

    await user.click(screen.getByRole("button", { name: "Send reset link" }))

    expect(screen.getByLabelText("Email address")).toBeInvalid()
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled()
  })
})
