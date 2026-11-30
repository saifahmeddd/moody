import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { RiskBadge, StatusBadge } from "./status-badges"
import type { RiskLevel } from "@/lib/data"

afterEach(() => cleanup())

describe("status and risk badges", () => {
  it.each([
    ["active", "Active"],
    ["cancelled", "Cancelled"],
    ["completed", "Completed"],
    ["discharged", "Discharged"],
    ["failed", "Failed"],
    ["high", "High"],
    ["inactive", "Inactive"],
    ["low", "Low"],
    ["medium", "Medium"],
    ["no_show", "No Show"],
    ["pending", "Pending"],
    ["processing", "Processing"],
    ["pending_intake", "Pending Intake"],
    ["pending_review", "Pending Review"],
    ["pending_verification", "Pending Verification"],
    ["rejected", "Rejected"],
    ["revoked", "Revoked"],
    ["rescheduled", "Rescheduled"],
    ["suspended", "Suspended"],
    ["verified", "Verified"],
    ["critical", "Critical"],
  ])("renders %s as %s", (status, label) => {
    render(<StatusBadge status={status} />)

    expect(screen.getByText(label)).toBeVisible()
  })

  it.each(["critical", "high", "medium", "low"] as RiskLevel[])(
    "renders the %s risk label",
    (level) => {
      render(<RiskBadge level={level} />)

      expect(screen.getByText(level[0].toUpperCase() + level.slice(1))).toBeVisible()
    },
  )

  it("humanizes an unknown value instead of exposing the raw enum", () => {
    render(<StatusBadge status="paused_for_review" />)

    expect(screen.getByText("Paused For Review")).toBeVisible()
    expect(screen.queryByText("paused_for_review")).not.toBeInTheDocument()
  })
})
