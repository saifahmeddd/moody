import { describe, expect, it } from "vitest"

import {
  formatDisplayName,
  getInitials,
  getNameInitials,
  humanizeEnum,
} from "./display"

describe("display formatting", () => {
  it("title-cases display names without changing stored values", () => {
    expect(formatDisplayName("  qASIM O'NEIL  ")).toBe("Qasim O'Neil")
  })

  it("uses first and last initials, or two letters when there is one name", () => {
    expect(getInitials("qasim", "khan")).toBe("QK")
    expect(getInitials("qasim")).toBe("QA")
    expect(getNameInitials("muhammad qasim")).toBe("MQ")
  })

  it("turns enum values into readable labels", () => {
    expect(humanizeEnum("pending_intake")).toBe("Pending Intake")
    expect(humanizeEnum("no-show")).toBe("No Show")
  })
})
