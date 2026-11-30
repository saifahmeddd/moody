import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpResponse, http } from "msw"
import { server } from "@/test-utils/msw"
import NotificationsPage from "./page"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    uid: "notifications-page-test",
    getIdToken: async () => "test-token",
  },
  role: "therapist" as "therapist" | "admin",
  router: { push: vi.fn() },
}))

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
}))

vi.mock("@/lib/firebase", () => ({ auth: firebaseState }))
vi.mock("@/app/providers", () => ({
  useAuth: () => ({ user: null, role: firebaseState.role, verified: true }),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => firebaseState.router,
}))
vi.mock("@/app/protected-route", () => ({
  ProtectedRoute: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("@/components/portal-shell", () => ({
  PortalShell: ({
    title,
    subtitle,
    children,
  }: {
    title: string
    subtitle: string
    children: ReactNode
  }) => (
    <main>
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </main>
  ),
}))

const api = "http://localhost:8000"

describe("notifications page", () => {
  beforeEach(() => {
    firebaseState.currentUser.uid = `notifications-page-${Date.now()}`
    firebaseState.role = "therapist"
    firebaseState.router.push.mockReset()
  })

  afterEach(() => cleanup())

  it("lists notifications and marks unread items as read", async () => {
    const user = userEvent.setup()
    let markReadRequests = 0
    const notifications = [
      {
        id: "notification-1",
        type: "risk_alert",
        title: "Risk alert",
        message: "Review the latest patient update.",
        createdAt: "2026-03-10T10:00:00.000Z",
        isRead: false,
      },
      {
        id: "notification-2",
        type: "appointment_reminder",
        title: "Appointment reminder",
        message: "An appointment is coming up.",
        isRead: true,
      },
    ]
    server.use(
      http.get(`${api}/api/notifications/`, () =>
        HttpResponse.json({ notifications }),
      ),
      http.patch(`${api}/api/notifications/read-all`, () => {
        markReadRequests += 1
        notifications.forEach((notification) => {
          notification.isRead = true
        })
        return HttpResponse.json({ status: "success" })
      }),
    )

    render(<NotificationsPage />)

    expect(await screen.findByText("Risk alert")).toBeInTheDocument()
    expect(screen.getByText("1 unread updates")).toBeInTheDocument()
    expect(screen.getByText("Risk Alert · 2026-03-10T10:00:00.000Z")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Mark all as read" }))

    await waitFor(() => expect(markReadRequests).toBe(1))
    expect(await screen.findByText("0 unread updates")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled()
  })

  it("shows an empty state when there are no notifications", async () => {
    server.use(
      http.get(`${api}/api/notifications/`, () =>
        HttpResponse.json({ notifications: [] }),
      ),
    )

    render(<NotificationsPage />)

    expect(await screen.findByText("You're all caught up")).toBeInTheDocument()
    expect(screen.getByText("New notifications about appointments and patient updates will appear here.")).toBeInTheDocument()
  })

  it("shows the load error when notifications cannot be fetched", async () => {
    server.use(
      http.get(`${api}/api/notifications/`, () =>
        HttpResponse.json({ detail: "Notification service unavailable" }, { status: 503 }),
      ),
    )

    render(<NotificationsPage />)

    expect(await screen.findByText("Notification service unavailable")).toBeInTheDocument()
    expect(screen.getByText("You're all caught up")).toBeInTheDocument()
  })

  it("routes admin notification clicks to therapist review", async () => {
    firebaseState.role = "admin"
    server.use(
      http.get(`${api}/api/notifications/`, () =>
        HttpResponse.json({
          notifications: [
            {
              id: "notification-1",
              title: "New therapist pending",
              message: "Review the therapist profile.",
              isRead: false,
            },
          ],
        }),
      ),
    )

    const user = userEvent.setup()
    render(<NotificationsPage />)

    const notification = await screen.findByRole("button", { name: /New therapist pending/ })
    expect(screen.queryByRole("button", { name: "Mark all as read" })).not.toBeInTheDocument()
    await user.click(notification)
    expect(firebaseState.router.push).toHaveBeenCalledWith("/admin/therapists")
  })
})
