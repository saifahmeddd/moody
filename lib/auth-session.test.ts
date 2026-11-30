import { afterEach, describe, expect, it, vi } from "vitest"
import { terminatePortalSession } from "./auth-session"

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null },
  signOut: vi.fn(),
}))

vi.mock("./firebase", () => ({ auth: mocks.auth }))
vi.mock("firebase/auth", () => ({ signOut: mocks.signOut }))

describe("terminatePortalSession", () => {
  afterEach(() => vi.clearAllMocks())

  it("signs out the current Firebase auth instance", async () => {
    mocks.signOut.mockResolvedValue(undefined)

    await expect(terminatePortalSession()).resolves.toBeUndefined()
    expect(mocks.signOut).toHaveBeenCalledWith(mocks.auth)
  })

  it("absorbs sign-out errors so already-ended sessions remain safe", async () => {
    mocks.signOut.mockRejectedValue(new Error("auth is unavailable"))

    await expect(terminatePortalSession()).resolves.toBeUndefined()
  })
})
