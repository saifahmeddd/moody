import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AuthProvider, useAuth } from "./providers"

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as any },
  onAuthStateChanged: vi.fn(),
  authCallback: {
    next: null as ((user: any) => void | Promise<void>) | null,
    error: null as ((error: Error) => void) | null,
    unsubscribe: vi.fn(),
  },
}))

vi.mock("@/lib/firebase", () => ({ auth: mocks.auth }))
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: mocks.onAuthStateChanged,
}))

describe("AuthProvider", () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.auth.currentUser = null
    mocks.authCallback.next = null
    mocks.authCallback.error = null
    mocks.onAuthStateChanged.mockImplementation(
      (_auth: unknown, next: (user: any) => void, error: (error: Error) => void) => {
        mocks.authCallback.next = next
        mocks.authCallback.error = error
        return mocks.authCallback.unsubscribe
      },
    )
  })

  afterEach(() => vi.unstubAllGlobals())

  it("resolves backend role and verification status after Firebase authentication", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ access: { role: "admin", verified: true } }),
      }),
    )
    const user = {
      getIdTokenResult: vi.fn().mockResolvedValue({
        token: "firebase-token",
        claims: { role: "therapist", verified: false },
      }),
    }
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })

    expect(result.current.loading).toBe(true)
    await act(async () => {
      await mocks.authCallback.next?.(user)
    })

    expect(result.current.user).toBe(user)
    expect(result.current.role).toBe("admin")
    expect(result.current.verified).toBe(true)
    expect(result.current.loading).toBe(false)
  })

  it("falls back to token claims and exposes auth listener errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")))
    const user = {
      getIdTokenResult: vi.fn().mockResolvedValue({
        token: "firebase-token",
        claims: { role: "admin", verified: true },
      }),
    }
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })
    await act(async () => {
      await mocks.authCallback.next?.(user)
    })

    expect(result.current.role).toBe("admin")
    expect(result.current.verified).toBe(true)

    await act(async () => {
      mocks.authCallback.error?.(new Error("listener failed"))
    })
    expect(result.current.error).toBe("listener failed")
    expect(result.current.loading).toBe(false)
  })

  it("clears access for a signed-out user and refreshes claims on demand", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })
    await act(async () => {
      await mocks.authCallback.next?.(null)
    })
    expect(result.current.role).toBeNull()
    expect(result.current.verified).toBe(false)

    mocks.auth.currentUser = {
      getIdTokenResult: vi.fn().mockResolvedValue({
        token: "new-token",
        claims: { role: "therapist", verified: true },
      }),
    }
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ access: { role: "therapist", verified: true } }),
      }),
    )
    await act(async () => result.current.refreshClaims())
    await waitFor(() => expect(result.current.verified).toBe(true))
    expect(result.current.role).toBe("therapist")
  })

  it("requires consumers to be nested within the provider", () => {
    expect(() => renderHook(() => useAuth())).toThrow(
      "useAuth must be used within an AuthProvider",
    )
  })
})
