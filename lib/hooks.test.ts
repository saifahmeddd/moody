import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { patientAPI, uploadsAPI } from "./api"
import { usePatients, useUploadDocument } from "./hooks"

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: () => () => undefined,
}))

vi.mock("./firebase", () => ({
  auth: { currentUser: null },
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("usePatients", () => {
  it("starts loading and stores returned patient data", async () => {
    vi.spyOn(patientAPI, "list").mockResolvedValue({
      patients: [{ id: "p-1", firstName: "Aisha" }],
    })

    const { result } = renderHook(() => usePatients())

    expect(result.current.loading).toBe(true)
    expect(result.current.data).toBeNull()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toEqual([{ id: "p-1", firstName: "Aisha" }])
    expect(result.current.error).toBeNull()
  })

  it("sets an error and leaves data null when the request rejects", async () => {
    vi.spyOn(patientAPI, "list").mockRejectedValue(new Error("network unavailable"))

    const { result } = renderHook(() => usePatients())

    await waitFor(() => expect(result.current.error?.message).toBe("network unavailable"))
    expect(result.current.data).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it("requests fresh patient data when refetched", async () => {
    const list = vi
      .spyOn(patientAPI, "list")
      .mockResolvedValueOnce({ patients: [{ id: "p-1" }] })
      .mockResolvedValueOnce({ patients: [{ id: "p-2" }] })
    const { result } = renderHook(() => usePatients())

    await waitFor(() => expect(result.current.data).toEqual([{ id: "p-1" }]))
    await act(async () => result.current.refetch())
    await waitFor(() => expect(result.current.data).toEqual([{ id: "p-2" }]))
    expect(list).toHaveBeenCalledTimes(2)
  })
})

describe("useUploadDocument", () => {
  it("passes the file and document type through and stores the result", async () => {
    const response = { filePath: "uploads/license.pdf" }
    const upload = vi.spyOn(uploadsAPI, "uploadDocument").mockResolvedValue(response)
    const file = new File(["license"], "license.pdf", { type: "application/pdf" })
    const { result } = renderHook(() => useUploadDocument())

    await act(async () => {
      await expect(
        result.current.execute({ file, documentType: "license" }),
      ).resolves.toEqual(response)
    })

    expect(upload).toHaveBeenCalledWith(file, "license")
    expect(result.current.data).toEqual(response)
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it("exposes a normalized Error and rethrows failed uploads", async () => {
    vi.spyOn(uploadsAPI, "uploadDocument").mockRejectedValue("upload rejected")
    const file = new File(["license"], "license.pdf", { type: "application/pdf" })
    const { result } = renderHook(() => useUploadDocument())

    await act(async () => {
      await expect(
        result.current.execute({ file, documentType: "license" }),
      ).rejects.toThrow("upload rejected")
    })

    expect(result.current.error).toBeInstanceOf(Error)
    expect(result.current.error?.message).toBe("upload rejected")
    expect(result.current.loading).toBe(false)
  })
})
