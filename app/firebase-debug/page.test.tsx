import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test-utils/msw"
import FirebaseDebugPage from "./page"

const mocks = vi.hoisted(() => ({
  auth: { name: "mock-firebase-auth" },
  signInAnonymously: vi.fn(),
}))

vi.mock("firebase/auth", () => ({
  signInAnonymously: mocks.signInAnonymously,
}))

vi.mock("@/lib/firebase", () => ({ auth: mocks.auth }))

const healthUrl = "http://localhost:8000/health"

describe("Firebase configuration debug page", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => cleanup())

  it("reports configuration and successful Firebase/backend checks", async () => {
    mocks.signInAnonymously.mockResolvedValue({
      user: { uid: "anonymous-user-123456789012345", isAnonymous: true },
    })
    server.use(
      http.get(healthUrl, () =>
        HttpResponse.json({ status: "healthy", version: "test" }),
      ),
    )

    const user = userEvent.setup()
    render(<FirebaseDebugPage />)

    expect(await screen.findByText("✓ Firebase auth module loaded")).toBeInTheDocument()
    expect(screen.getByText("apiKey:")).toBeInTheDocument()
    expect(screen.getAllByText("✗ Missing")).toHaveLength(4)

    await user.click(screen.getByRole("button", { name: "Test Firebase Authentication" }))
    expect(await screen.findByText("✓ Firebase Auth working")).toBeInTheDocument()
    expect(screen.getByText("anonymous-user-12345...")).toBeInTheDocument()
    expect(mocks.signInAnonymously).toHaveBeenCalledWith(mocks.auth)

    await user.click(screen.getByRole("button", { name: "Test Backend Connection" }))
    expect(await screen.findByText("✓ Backend responds")).toBeInTheDocument()
    expect(screen.getByText(/"status": "healthy"/)).toBeInTheDocument()
  })

  it("surfaces Firebase authentication and backend connection failures", async () => {
    mocks.signInAnonymously.mockRejectedValue(
      Object.assign(new Error("Sign-in unavailable"), { code: "auth/network-request-failed" }),
    )
    server.use(http.get(healthUrl, () => HttpResponse.error()))

    const user = userEvent.setup()
    render(<FirebaseDebugPage />)

    await user.click(screen.getByRole("button", { name: "Test Firebase Authentication" }))
    expect(
      await screen.findByText("✗ Auth error: auth/network-request-failed"),
    ).toBeInTheDocument()
    expect(screen.getByText("auth/network-request-failed")).toBeInTheDocument()
    expect(screen.getByText("Sign-in unavailable")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Test Backend Connection" }))
    expect(await screen.findByText(/^✗ Backend error:/)).toBeInTheDocument()
  })
})
