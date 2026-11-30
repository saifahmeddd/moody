import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  app: { name: "test-app" },
  initializeApp: vi.fn(),
  getApps: vi.fn(),
  getAnalytics: vi.fn(),
  isSupported: vi.fn(),
  getAuth: vi.fn(),
  getFirestore: vi.fn(),
  getStorage: vi.fn(),
}))

vi.mock("firebase/app", () => ({
  initializeApp: mocks.initializeApp,
  getApps: mocks.getApps,
}))
vi.mock("firebase/analytics", () => ({
  getAnalytics: mocks.getAnalytics,
  isSupported: mocks.isSupported,
}))
vi.mock("firebase/auth", () => ({ getAuth: mocks.getAuth }))
vi.mock("firebase/firestore", () => ({ getFirestore: mocks.getFirestore }))
vi.mock("firebase/storage", () => ({ getStorage: mocks.getStorage }))

const requiredEnvironment = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "example.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "project",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "project.appspot.com",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "sender",
  NEXT_PUBLIC_FIREBASE_APP_ID: "app-id",
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: "measurement-id",
}

describe("Firebase client initialization", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    Object.entries(requiredEnvironment).forEach(([key, value]) => vi.stubEnv(key, value))
    mocks.initializeApp.mockReturnValue(mocks.app)
    mocks.getApps.mockReturnValue([])
    mocks.getAuth.mockReturnValue({ name: "auth" })
    mocks.getFirestore.mockReturnValue({ name: "db" })
    mocks.getStorage.mockReturnValue({ name: "storage" })
    mocks.isSupported.mockResolvedValue(false)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("fails early with the missing environment variable names", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "")

    await expect(import("./firebase")).rejects.toThrow(
      "NEXT_PUBLIC_FIREBASE_API_KEY",
    )
    expect(mocks.initializeApp).not.toHaveBeenCalled()
  })

  it("initializes a new app and reuses an existing app when present", async () => {
    const initialized = await import("./firebase")
    expect(initialized.app).toBe(mocks.app)
    expect(mocks.initializeApp).toHaveBeenCalledOnce()
    expect(initialized.auth).toEqual({ name: "auth" })
    expect(initialized.db).toEqual({ name: "db" })
    expect(initialized.storage).toEqual({ name: "storage" })

    vi.resetModules()
    const existing = { name: "existing-app" }
    mocks.getApps.mockReturnValue([existing])
    const reused = await import("./firebase")

    expect(reused.app).toBe(existing)
    expect(mocks.initializeApp).toHaveBeenCalledOnce()
  })

  it("enables analytics only in a supported browser", async () => {
    const analytics = { name: "analytics" }
    mocks.getAnalytics.mockReturnValue(analytics)
    mocks.isSupported.mockResolvedValue(true)
    vi.stubGlobal("window", {})
    const firebase = await import("./firebase")

    await vi.waitFor(() => expect(firebase.analytics).toBe(analytics))
    expect(mocks.getAnalytics).toHaveBeenCalledWith(mocks.app)
  })
})
