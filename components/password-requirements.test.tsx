import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { PasswordRequirements } from "./password-requirements"

describe("PasswordRequirements", () => {
  afterEach(cleanup)

  it("shows each policy rule with met and unmet status", () => {
    render(
      <PasswordRequirements password="Therapy7!" className="custom-requirements" />,
    )
    const list = screen.getByRole("list", { name: "Password requirements" })

    expect(list).toHaveClass("custom-requirements")
    expect(screen.getAllByRole("listitem")).toHaveLength(7)
    expect(screen.getByText("At least 8 characters").closest("li")).toHaveClass(
      "text-success",
    )
    expect(screen.getByText("No common password words").closest("li")).toHaveClass(
      "text-success",
    )
    expect(
      screen.getByText("No spaces").closest("li")?.querySelector("svg"),
    ).toHaveAttribute("aria-hidden", "true")
  })

  it("marks requirements unmet for an empty password", () => {
    render(<PasswordRequirements password="" />)

    expect(screen.getAllByRole("listitem")).toHaveLength(7)
    expect(screen.getByText("One uppercase letter (A–Z)").closest("li")).toHaveClass(
      "text-muted-foreground",
    )
  })
})
