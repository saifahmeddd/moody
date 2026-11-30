import { describe, expect, it } from "vitest"
import { sortByRisk } from "./risk-sort"

describe("sortByRisk", () => {
  it("sorts critical, high, medium, and low risks in priority order", () => {
    const patients = [
      { id: "low", riskLevel: "low" },
      { id: "medium", riskLevel: "medium" },
      { id: "critical", riskLevel: "critical" },
      { id: "high", riskLevel: "high" },
    ]

    expect(sortByRisk(patients).map(({ id }) => id)).toEqual([
      "critical",
      "high",
      "medium",
      "low",
    ])
  })

  it("sorts unknown and missing risks last and keeps ties stable", () => {
    const patients = [
      { id: "unknown-first", riskLevel: "other" },
      { id: "low", riskLevel: "low" },
      { id: "missing" },
      { id: "unknown-second", riskLevel: "other" },
      { id: "critical-first", riskLevel: "critical" },
      { id: "critical-second", riskLevel: "critical" },
    ]
    const original = [...patients]

    const sorted = sortByRisk(patients)

    expect(sorted.map(({ id }) => id)).toEqual([
      "critical-first",
      "critical-second",
      "low",
      "unknown-first",
      "missing",
      "unknown-second",
    ])
    expect(patients).toEqual(original)
    expect(sorted).not.toBe(patients)
  })
})
