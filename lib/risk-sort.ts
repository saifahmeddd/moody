interface RiskRankedPatient {
  riskLevel?: string | null
}

const riskOrder: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
}

export function sortByRisk<T extends RiskRankedPatient>(patients: readonly T[]): T[] {
  return patients
    .map((patient, index) => ({ patient, index }))
    .sort((left, right) => {
      const leftRank = riskOrder[left.patient.riskLevel ?? ""] ?? 4
      const rightRank = riskOrder[right.patient.riskLevel ?? ""] ?? 4
      return leftRank - rightRank || left.index - right.index
    })
    .map(({ patient }) => patient)
}
