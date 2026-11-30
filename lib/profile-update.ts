export type ProfileForm = {
  name: string
  email: string
  licenseNumber: string
  qualifications: string
  specializations: string
  profilePhoto: string
  bio: string
}

export type ProfileUpdate = Partial<Omit<ProfileForm, "specializations">> & {
  specializations?: string[]
}

function parseSpecializations(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

function sameValues(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

export function getChangedProfileFields(
  initial: ProfileForm,
  current: ProfileForm,
): ProfileUpdate {
  const changes: ProfileUpdate = {}

  if (initial.name.trim() !== current.name.trim()) changes.name = current.name.trim()
  if (initial.email.trim() !== current.email.trim()) changes.email = current.email.trim()
  if (initial.licenseNumber.trim() !== current.licenseNumber.trim()) {
    changes.licenseNumber = current.licenseNumber.trim()
  }
  if (initial.qualifications.trim() !== current.qualifications.trim()) {
    changes.qualifications = current.qualifications.trim()
  }
  if (initial.profilePhoto.trim() !== current.profilePhoto.trim()) {
    changes.profilePhoto = current.profilePhoto.trim()
  }
  if (initial.bio.trim() !== current.bio.trim()) changes.bio = current.bio.trim()

  const initialSpecializations = parseSpecializations(initial.specializations)
  const currentSpecializations = parseSpecializations(current.specializations)
  if (!sameValues(initialSpecializations, currentSpecializations)) {
    changes.specializations = currentSpecializations
  }

  return changes
}
