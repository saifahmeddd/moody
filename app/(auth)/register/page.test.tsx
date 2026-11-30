import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test-utils/msw"
import RegisterPage from "./page"

const mocks = vi.hoisted(() => ({
  createUserWithEmailAndPassword: vi.fn(),
  deleteUser: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock("firebase/auth", () => ({
  createUserWithEmailAndPassword: mocks.createUserWithEmailAndPassword,
  deleteUser: mocks.deleteUser,
  signOut: mocks.signOut,
}))
vi.mock("@/lib/firebase", () => ({ auth: {} }))

const api = "http://localhost:8000"

async function completeProfileStep(user: ReturnType<typeof userEvent.setup>, password = "Strongpass1!") {
  await user.type(screen.getByLabelText("Full name"), "Dr. Jane Doe")
  await user.type(screen.getByLabelText("Email"), "jane@example.com")
  await user.type(screen.getByLabelText("Password"), password)
  await user.type(screen.getByLabelText("Phone number"), "+1 555 0100")
  await user.click(screen.getByRole("button", { name: "Continue" }))
}

async function completeCredentialStep(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Qualifications"), "Ph.D. Clinical Psychology")
  await user.type(screen.getByLabelText("License number"), "PSY-12345")
  await user.type(screen.getByLabelText("Years of experience"), "8")
  const license = new File(["license"], "license.pdf", { type: "application/pdf" })
  await user.upload(screen.getByLabelText(/upload license & certification/i), license)
  await user.click(screen.getByRole("button", { name: "Continue" }))
}

describe("therapist registration page", () => {
  const firebaseUser = {
    uid: "registration-user",
    getIdToken: vi.fn().mockResolvedValue("registration-token"),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    firebaseUser.getIdToken.mockResolvedValue("registration-token")
    mocks.createUserWithEmailAndPassword.mockResolvedValue({ user: firebaseUser })
    mocks.deleteUser.mockResolvedValue(undefined)
    mocks.signOut.mockResolvedValue(undefined)
  })

  afterEach(cleanup)

  it("blocks an insecure password before advancing to credentials", async () => {
    const user = userEvent.setup()
    render(<RegisterPage />)

    await completeProfileStep(user, "password123")

    expect(await screen.findByText(/password must include:/i)).toBeInTheDocument()
    expect(screen.queryByLabelText("Qualifications")).not.toBeInTheDocument()
    expect(mocks.createUserWithEmailAndPassword).not.toHaveBeenCalled()
  })

  it("requires a license document before continuing to availability", async () => {
    const user = userEvent.setup()
    render(<RegisterPage />)

    await completeProfileStep(user)
    await user.type(screen.getByLabelText("Qualifications"), "Ph.D. Clinical Psychology")
    await user.type(screen.getByLabelText("License number"), "PSY-12345")
    await user.type(screen.getByLabelText("Years of experience"), "8")
    await user.click(screen.getByRole("button", { name: "Continue" }))

    expect(await screen.findByText(
      "Upload at least one licence or certification document before continuing.",
    )).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Weekly availability" })).not.toBeInTheDocument()
  })

  it("uploads the license, submits the application and shows the review status", async () => {
    const user = userEvent.setup()
    let registrationPayload: Record<string, unknown> | undefined
    server.use(
      http.post(`${api}/api/uploads/document`, () =>
        HttpResponse.json({ fileUrl: "https://files.example.test/license.pdf" }),
      ),
      http.post(`${api}/api/auth/set-claims`, async ({ request }) => {
        registrationPayload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ status: "success" })
      }),
    )
    render(<RegisterPage />)

    await completeProfileStep(user)
    await completeCredentialStep(user)
    await user.click(screen.getByRole("button", { name: "Submit for verification" }))

    expect(await screen.findByRole("heading", { name: "Application submitted" })).toBeInTheDocument()
    expect(mocks.createUserWithEmailAndPassword).toHaveBeenCalledWith(
      {},
      "jane@example.com",
      "Strongpass1!",
    )
    expect(mocks.signOut).toHaveBeenCalledWith({})
    expect(registrationPayload).toMatchObject({
      uid: "registration-user",
      role: "therapist",
      verified: false,
      status: "pending_verification",
      name: "Dr. Jane Doe",
      email: "jane@example.com",
      qualifications: "Ph.D. Clinical Psychology",
      licenseNumber: "PSY-12345",
      yearsOfExperience: 8,
      documentUrls: ["https://files.example.test/license.pdf"],
      availability: [
        { dayOfWeek: 1, startTime: "09:00", endTime: "17:00" },
        { dayOfWeek: 2, startTime: "09:00", endTime: "17:00" },
        { dayOfWeek: 3, startTime: "09:00", endTime: "17:00" },
        { dayOfWeek: 4, startTime: "09:00", endTime: "17:00" },
        { dayOfWeek: 5, startTime: "09:00", endTime: "17:00" },
      ],
    })
  })

  it("maps a Firebase duplicate-email error on final submission", async () => {
    const user = userEvent.setup()
    mocks.createUserWithEmailAndPassword.mockRejectedValue({
      code: "auth/email-already-in-use",
      message: "Duplicate email",
    })
    render(<RegisterPage />)

    await completeProfileStep(user)
    await completeCredentialStep(user)
    await user.click(screen.getByRole("button", { name: "Submit for verification" }))

    expect(await screen.findByText(
      "An account with this email already exists. Please sign in instead.",
    )).toBeInTheDocument()
    expect(mocks.deleteUser).not.toHaveBeenCalled()
  })
})
