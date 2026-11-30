import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DocumentUpload, ProfilePhotoUpload } from "./file-upload"

const mocks = vi.hoisted(() => ({
  uploadPhoto: vi.fn(),
  uploadDocument: vi.fn(),
  photoState: { loading: false, error: null as Error | null },
  documentState: { loading: false, error: null as Error | null },
}))

vi.mock("@/lib/hooks", () => ({
  useUploadProfilePhoto: () => ({ ...mocks.photoState, execute: mocks.uploadPhoto }),
  useUploadDocument: () => ({
    ...mocks.documentState,
    execute: mocks.uploadDocument,
  }),
}))

describe("file upload components", () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.photoState.loading = false
    mocks.photoState.error = null
    mocks.documentState.loading = false
    mocks.documentState.error = null
    mocks.uploadPhoto.mockResolvedValue(undefined)
    mocks.uploadDocument.mockResolvedValue(undefined)
  })

  it("rejects an oversized profile photo without invoking the upload hook", () => {
    const onUploadError = vi.fn()
    render(<ProfilePhotoUpload maxSizeMB={1} onUploadError={onUploadError} />)
    const file = new File(["oversized"], "portrait.png", { type: "image/png" })
    Object.defineProperty(file, "size", { value: 1024 * 1024 + 1 })

    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    })

    expect(onUploadError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "File size exceeds 1MB limit" }),
    )
    expect(mocks.uploadPhoto).not.toHaveBeenCalled()
  })

  it("uploads a selected document type and reports success", async () => {
    const onUploadSuccess = vi.fn()
    render(<DocumentUpload onUploadSuccess={onUploadSuccess} />)
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "certification" },
    })
    const file = new File(["certificate"], "certificate.pdf", {
      type: "application/pdf",
    })
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    })

    await waitFor(() =>
      expect(mocks.uploadDocument).toHaveBeenCalledWith({
        file,
        documentType: "certification",
      }),
    )
    expect(onUploadSuccess).toHaveBeenCalledWith("", "")
  })

  it("forwards upload failures as Error instances", async () => {
    const onUploadError = vi.fn()
    mocks.uploadPhoto.mockRejectedValue("network failure")
    render(<ProfilePhotoUpload onUploadError={onUploadError} />)
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: {
        files: [new File(["photo"], "photo.png", { type: "image/png" })],
      },
    })

    await waitFor(() =>
      expect(onUploadError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "network failure" }),
      ),
    )
  })
})
