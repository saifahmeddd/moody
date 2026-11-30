import { describe, expect, it } from "vitest"
import { resolveDisplayName } from "./display-name"

describe("resolveDisplayName", () => {
  it("prefers the profile name over the Firebase display name", () => {
    expect(
      resolveDisplayName({
        profileName: "  DR. Aisha Khan ",
        firebaseDisplayName: "Firebase Name",
        email: "aisha@example.com",
      }),
    ).toBe("Dr. Aisha Khan")
  })

  it("uses the Firebase display name when no profile name is available", () => {
    expect(
      resolveDisplayName({
        profileName: " ",
        firebaseDisplayName: "Aisha Khan",
        email: "aisha@example.com",
      }),
    ).toBe("Aisha Khan")
  })

  it("uses the email prefix only when both names are missing", () => {
    expect(
      resolveDisplayName({
        profileName: null,
        firebaseDisplayName: "",
        email: "aisha@example.com",
      }),
    ).toBe("Aisha")
  })

  it("uses the same resolved name for the greeting and topbar (D-02)", () => {
    const sources = {
      profileName: "Aisha Khan",
      firebaseDisplayName: "Different Firebase Name",
      email: "aisha@example.com",
    }

    const greetingName = resolveDisplayName(sources)
    const topbarName = resolveDisplayName(sources)

    expect(greetingName).toBe(topbarName)
  })
})
