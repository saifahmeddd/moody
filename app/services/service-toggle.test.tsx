import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpResponse, http } from "msw"
import { server } from "@/test-utils/msw"
import ServicesPage from "./page"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    uid: "service-toggle-test",
    getIdToken: async () => "test-token",
  },
}))

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
}))

vi.mock("@/lib/firebase", () => ({ auth: firebaseState }))
vi.mock("@/app/providers", () => ({
  useAuth: () => ({ user: null, role: "therapist", verified: true }),
}))
vi.mock("@/app/protected-route", () => ({
  ProtectedRoute: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("@/components/portal-shell", () => ({
  PortalShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}))

const api = "http://localhost:8000"

describe("service active toggle", () => {
  let active = false
  let receivedUpdate: unknown

  beforeEach(() => {
    active = false
    receivedUpdate = undefined
    firebaseState.currentUser.uid = `service-test-${Date.now()}`
    server.use(
      http.get(`${api}/api/services/`, () =>
        HttpResponse.json({
          services: [
            {
              id: "service-1",
              name: "Consultation",
              description: "Initial consultation",
              duration: 50,
              price: 100,
              isActive: active,
            },
          ],
        }),
      ),
      http.patch(`${api}/api/services/service-1`, async ({ request }) => {
        receivedUpdate = await request.json()
        active = (receivedUpdate as { isActive: boolean }).isActive
        return HttpResponse.json({ status: "success" })
      }),
    )
  })

  afterEach(() => cleanup())

  it("sends the changed state and reflects the saved value", async () => {
    const user = userEvent.setup()
    render(<ServicesPage />)

    const toggle = await screen.findByRole("switch", {
      name: "Activate Consultation",
    })
    expect(toggle).toHaveAttribute("aria-checked", "false")

    await user.click(toggle)

    await waitFor(() => expect(receivedUpdate).toEqual({ isActive: true }))
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"))
  })
})
