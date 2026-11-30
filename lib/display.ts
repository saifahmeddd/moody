export function formatDisplayName(name?: string | null): string {
  return (name || "")
    .trim()
    .toLocaleLowerCase()
    .replace(/(^|[\s'-])\p{L}/gu, (letter) => letter.toLocaleUpperCase())
}

export function resolveDisplayName(
  candidates: Array<string | null | undefined>,
  fallback: string,
): string {
  const name = candidates
    .map((candidate) => candidate?.trim())
    .find(
      (candidate): candidate is string =>
        candidate !== undefined && candidate.length > 0 && !candidate.includes("@"),
    )

  return formatDisplayName(name ?? fallback)
}

export function getInitials(firstName?: string | null, lastName?: string | null): string {
  const firstNameValue = firstName?.trim() || ""
  const first = firstNameValue.charAt(0)
  const last = lastName?.trim().charAt(0) || ""
  if (last) return `${first}${last}`.toLocaleUpperCase()
  return firstNameValue.slice(0, 2).toLocaleUpperCase() || "P"
}

export function getNameInitials(name?: string | null): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean)
  if (parts.length > 1) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase()
  }
  return parts[0]?.slice(0, 2).toLocaleUpperCase() || "P"
}

export function humanizeEnum(value?: string | null): string {
  if (!value) return "Unknown"
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase())
}
