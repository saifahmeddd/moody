import type { ReactNode } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test-utils/msw"
import AdminTherapistsPage from "./page"

const mocks = vi.hoisted(() => ({
  user: { getIdToken: vi.fn().mockResolvedValue("admin-token") },
  refreshClaims: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("@/app/providers", () => ({
  useAuth: () => ({ user: mocks.user, refreshClaims: mocks.refreshClaims }),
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

const therapistsUrl = "http://localhost:8000/api/auth/therapists"
const therapist = {
  uid: "therapist-1",
  name: "Taylor Therapist",
  email: "taylor@example.com",
  phone: "555-0101",
  qualifications: "MSc",
  licenseNumber: "LIC-101",
  yearsOfExperience: 4,
  verified: false,
  status: "pending",
}

describe("admin therapist access", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => cleanup())

  it("verifies a pending therapist and refreshes the displayed access state", async () => {
    let verified = false
    let accessPayload: unknown
    server.use(
      http.get(therapistsUrl, () =>
        HttpResponse.json({
          therapists: [{ ...therapist, verified, status: verified ? "verified" : "pending" }],
        }),
      ),
      http.patch(`${therapistsUrl}/therapist-1/access`, async ({ request }) => {
        accessPayload = await request.json()
        verified = true
        return HttpResponse.json({ status: "success" })
      }),
    )

    const user = userEvent.setup()
    render(<AdminTherapistsPage />)

    expect(await screen.findByText("Taylor Therapist")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Verify & Grant Access" }))

    expect(await screen.findByText("Therapist verified successfully")).toBeInTheDocument()
    expect(accessPayload).toEqual({ verified: true, status: "verified" })
    expect(screen.getByRole("button", { name: "Verify & Grant Access" })).toBeDisabled()
    expect(mocks.refreshClaims).toHaveBeenCalledOnce()
  })

  it("displays an API error when verification is rejected", async () => {
    server.use(
      http.get(therapistsUrl, () => HttpResponse.json({ therapists: [therapist] })),
      http.patch(`${therapistsUrl}/therapist-1/access`, () =>
        HttpResponse.json({ detail: "Access update failed" }, { status: 500 }),
      ),
    )

    const user = userEvent.setup()
    render(<AdminTherapistsPage />)
    await user.click(
      await screen.findByRole("button", { name: "Verify & Grant Access" }),
    )

    expect(await screen.findByText("Access update failed")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Verify & Grant Access" })).toBeEnabled()
  })

  it("saves edited credentials with a numeric experience value", async () => {
    let savedPayload: unknown
    server.use(
      http.get(therapistsUrl, () => HttpResponse.json({ therapists: [therapist] })),
      http.patch(`${therapistsUrl}/therapist-1/credentials`, async ({ request }) => {
        savedPayload = await request.json()
        return HttpResponse.json({ status: "success" })
      }),
    )

    const user = userEvent.setup()
    render(<AdminTherapistsPage />)
    const license = await screen.findByDisplayValue("LIC-101")
    await user.clear(license)
    await user.type(license, "LIC-UPDATED")
    await user.click(screen.getByRole("button", { name: "Save Credential Changes" }))

    expect(await screen.findByText("Therapist credentials updated")).toBeInTheDocument()
    expect(savedPayload).toEqual({
      name: therapist.name,
      phone: therapist.phone,
      qualifications: therapist.qualifications,
      licenseNumber: "LIC-UPDATED",
      yearsOfExperience: 4,
    })
  })
})
