import { formatDisplayName } from "./display"

export function resolveDisplayName({
  profileName,
  firebaseDisplayName,
  email,
}: {
  profileName?: string | null
  firebaseDisplayName?: string | null
  email?: string | null
}): string {
  const name =
    profileName?.trim() ||
    firebaseDisplayName?.trim() ||
    email?.split("@")[0]?.trim()

  return formatDisplayName(name || "Therapist")
}
