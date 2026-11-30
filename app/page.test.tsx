import { describe, expect, it, vi } from "vitest"
import Home from "./page"

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirected to ${path}`)
  },
}))

describe("home page", () => {
  it("redirects the root route to login", () => {
    expect(() => Home()).toThrow("redirected to /login")
  })
})
