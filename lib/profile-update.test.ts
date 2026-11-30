import { describe, expect, it } from "vitest"
import { getChangedProfileFields, type ProfileForm } from "./profile-update"

const initialProfile: ProfileForm = {
  name: "Therapist Name",
  email: "therapist@example.com",
  licenseNumber: "LIC-123",
  qualifications: "Original Qualifications",
  specializations: "CBT, DBT",
  profilePhoto: "",
  bio: "",
}

describe("getChangedProfileFields", () => {
  it("includes only changed text fields", () => {
    expect(
      getChangedProfileFields(initialProfile, {
        ...initialProfile,
        name: " Updated Name ",
      }),
    ).toEqual({ name: "Updated Name" })
  })

  it("normalizes changed specializations and omits unchanged ones", () => {
    expect(
      getChangedProfileFields(initialProfile, {
        ...initialProfile,
        qualifications: "Updated Qualifications",
        specializations: " CBT, EMDR, ",
      }),
    ).toEqual({
      qualifications: "Updated Qualifications",
      specializations: ["CBT", "EMDR"],
    })
  })

  it("returns no fields when the profile is unchanged", () => {
    expect(getChangedProfileFields(initialProfile, { ...initialProfile })).toEqual({})
  })
})
