import { beforeEach, describe, expect, it, vi } from "vitest"

const firebaseState = vi.hoisted(() => ({
  currentUser: {
    getIdToken: vi.fn(async () => "firebase-token"),
  } as { getIdToken: () => Promise<string> } | null,
}))

vi.mock("./firebase", () => ({
  auth: firebaseState,
}))

import {
  aiAPI,
  alertsAPI,
  appointmentAPI,
  moodAPI,
  notesAPI,
  notificationsAPI,
  patientAPI,
  serviceAPI,
  uploadsAPI,
} from "./api"

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

describe("authenticated API integration contract", () => {
  beforeEach(() => {
    firebaseState.currentUser = {
      getIdToken: vi.fn(async () => "firebase-token"),
    }
    vi.restoreAllMocks()
  })

  it("refuses requests when Firebase has no authenticated user", async () => {
    firebaseState.currentUser = null
    await expect(patientAPI.list()).rejects.toThrow("User not authenticated")
  })

  it("creates a patient with a bearer token and the exact JSON payload", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ status: "success", patientId: "patient-1" }))
    const payload = {
      firstName: "Aisha",
      lastName: "Khan",
      email: "aisha@example.com",
      phone: "+92 300 0000000",
    }

    await expect(patientAPI.create(payload)).resolves.toMatchObject({
      patientId: "patient-1",
    })

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe("http://localhost:8000/api/patients/")
    expect(options?.method).toBe("POST")
    expect(options?.headers).toMatchObject({
      Authorization: "Bearer firebase-token",
      "Content-Type": "application/json",
    })
    expect(JSON.parse(String(options?.body))).toEqual(payload)
  })

  it("uses backend filter names required by the appointment API", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ status: "success", appointments: [] }))

    await appointmentAPI.list({
      patientId: "portal-patient",
      startDate: "2026-10-01",
      endDate: "2026-10-31",
    })

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://localhost:8000/api/appointments/?patient_id=portal-patient&start_date=2026-10-01&end_date=2026-10-31",
    )
  })

  it("links a mobile account without exposing or submitting a Firebase UID", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        jsonResponse({
          status: "success",
          mobileAccountEmail: "patient@moodie.com",
        }),
      )

    await patientAPI.linkMobileAccount("portal-patient")

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe("http://localhost:8000/api/patients/portal-patient/link")
    expect(options?.method).toBe("PATCH")
    expect(options?.body).toBeUndefined()
  })

  it("surfaces FastAPI validation details instead of a generic status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(
        {
          detail: [
            { loc: ["body", "duration"], msg: "Input should be greater than 0" },
          ],
        },
        422,
      ),
    )

    await expect(
      appointmentAPI.create({
        patientId: "patient-1",
        scheduledAt: "2026-10-10T10:00:00Z",
        duration: 0,
        type: "individual",
      }),
    ).rejects.toThrow("Input should be greater than 0")
  })

  it("uploads notes as multipart data without forcing a JSON content type", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ status: "success", content: "Reviewed coping plan" }),
    )
    const file = new File(["Reviewed coping plan"], "notes.txt", {
      type: "text/plain",
    })

    await aiAPI.extractNotesFile(file)

    const [, options] = fetchMock.mock.calls[0]
    expect(options?.method).toBe("POST")
    expect(options?.headers).toEqual({ Authorization: "Bearer firebase-token" })
    expect(options?.body).toBeInstanceOf(FormData)
    expect((options?.body as FormData).get("file")).toBe(file)
  })

  it("URL-encodes uploaded file paths before deletion", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ status: "success" }))

    await uploadsAPI.deleteFile("documents/therapist one/license.pdf")

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://localhost:8000/api/uploads/documents%2Ftherapist%20one%2Flicense.pdf",
    )
    expect(fetchMock.mock.calls[0][1]?.method).toBe("DELETE")
  })

  it.each([
    [
      "get patient",
      () => patientAPI.get("patient-1"),
      "/api/patients/patient-1",
      "GET",
    ],
    [
      "delete patient",
      () => patientAPI.delete("patient-1"),
      "/api/patients/patient-1",
      "DELETE",
    ],
    [
      "unlink mobile account",
      () => patientAPI.unlinkMobileAccount("patient-1"),
      "/api/patients/patient-1/link",
      "DELETE",
    ],
    [
      "get mobile activity",
      () => patientAPI.getMobileActivity("patient-1", 5),
      "/api/patients/patient-1/mobile-activity?limit=5",
      "GET",
    ],
    [
      "list appointments without filters",
      () => appointmentAPI.list(),
      "/api/appointments/",
      "GET",
    ],
    [
      "get appointment",
      () => appointmentAPI.get("appointment-1"),
      "/api/appointments/appointment-1",
      "GET",
    ],
    [
      "update appointment",
      () => appointmentAPI.update("appointment-1", { notes: "Updated" }),
      "/api/appointments/appointment-1",
      "PATCH",
    ],
    [
      "confirm appointment",
      () => appointmentAPI.confirm("appointment-1"),
      "/api/appointments/appointment-1/confirm",
      "POST",
    ],
    [
      "cancel appointment",
      () => appointmentAPI.cancel("appointment-1"),
      "/api/appointments/appointment-1/cancel",
      "POST",
    ],
    ["list services", () => serviceAPI.list(), "/api/services/", "GET"],
    [
      "create service",
      () =>
        serviceAPI.create({
          name: "Consultation",
          description: "Initial",
          duration: 30,
          price: 90,
        }),
      "/api/services/",
      "POST",
    ],
    [
      "update service",
      () => serviceAPI.update("service-1", { isActive: false }),
      "/api/services/service-1",
      "PATCH",
    ],
    [
      "delete service",
      () => serviceAPI.delete("service-1"),
      "/api/services/service-1",
      "DELETE",
    ],
    [
      "list mood entries",
      () => moodAPI.list("patient-1", 5),
      "/api/mood/entries/patient-1?limit=5",
      "GET",
    ],
    [
      "create mood entry",
      () =>
        moodAPI.create({
          patientId: "patient-1",
          moodScore: 4,
          emotionalState: "calm",
        }),
      "/api/mood/entries",
      "POST",
    ],
    [
      "list clinical notes",
      () => notesAPI.list("patient-1"),
      "/api/notes/patient-1",
      "GET",
    ],
    [
      "create clinical note",
      () => notesAPI.create({ patientId: "patient-1", content: "Session note" }),
      "/api/notes/",
      "POST",
    ],
    ["list alerts", () => alertsAPI.list(), "/api/alerts/", "GET"],
    [
      "create alert",
      () =>
        alertsAPI.create({
          patientId: "patient-1",
          title: "Check in",
          description: "Follow up",
          riskLevel: "high",
        }),
      "/api/alerts/",
      "POST",
    ],
    [
      "acknowledge alert",
      () => alertsAPI.acknowledge("alert-1"),
      "/api/alerts/alert-1/acknowledge",
      "POST",
    ],
    [
      "list notifications",
      () => notificationsAPI.list(),
      "/api/notifications/",
      "GET",
    ],
    [
      "mark notifications read",
      () => notificationsAPI.markAllRead(),
      "/api/notifications/read-all",
      "PATCH",
    ],
    [
      "upload profile photo",
      () =>
        uploadsAPI.uploadProfilePhoto(
          new File(["photo"], "photo.png", { type: "image/png" }),
        ),
      "/api/uploads/profile-photo",
      "POST",
    ],
    [
      "upload document",
      () =>
        uploadsAPI.uploadDocument(
          new File(["doc"], "license.pdf", { type: "application/pdf" }),
          "license",
        ),
      "/api/uploads/document",
      "POST",
    ],
    [
      "upload audio",
      () =>
        uploadsAPI.uploadAudioRecording(
          new File(["audio"], "session.wav", { type: "audio/wav" }),
          "patient-1",
          "2026-12-01",
        ),
      "/api/uploads/audio-recording",
      "POST",
    ],
    [
      "upload session export",
      () =>
        uploadsAPI.uploadSessionExport(
          new File(["export"], "session.json", { type: "application/json" }),
          "appointment-1",
        ),
      "/api/uploads/session-export",
      "POST",
    ],
    [
      "submit summary task",
      () => aiAPI.submitSummarizeTask("appointment-1", "Session content"),
      "/api/ai/summarize",
      "POST",
    ],
    [
      "submit extraction task",
      () => aiAPI.submitExtractItems("appointment-1", "Session content"),
      "/api/ai/extract-items",
      "POST",
    ],
    [
      "submit progress report",
      () => aiAPI.submitProgressReport("patient-1"),
      "/api/ai/progress-report",
      "POST",
    ],
    [
      "get task status",
      () => aiAPI.getTaskStatus("task-1"),
      "/api/ai/task-status/task-1",
      "GET",
    ],
  ])("%s uses its endpoint and method", async (_name, invoke, path, method) => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ status: "success" }))

    await invoke()

    expect(fetchMock.mock.calls[0][0]).toBe(`http://localhost:8000${path}`)
    expect(fetchMock.mock.calls[0][1]?.method).toBe(method)
  })

  it("uses a generic API error when an error response is not JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("not-json", { status: 502 }),
    )

    await expect(patientAPI.list()).rejects.toThrow("API error: 502")
  })

  it("uses a generic API error when validation entries have no message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ detail: [{ loc: ["body", "name"] }] }, 422),
    )

    await expect(patientAPI.list()).rejects.toThrow("API error: 422")
  })

  it("surfaces file upload errors from the backend", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ detail: "Unsupported document" }, 415),
    )

    await expect(
      uploadsAPI.uploadDocument(
        new File(["document"], "notes.txt", { type: "text/plain" }),
        "license",
      ),
    ).rejects.toThrow("Unsupported document")
  })
})
