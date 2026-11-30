import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import RootLayout, { metadata } from "./layout"

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "font-sans" }),
  Geist_Mono: () => ({ variable: "font-mono" }),
}))
vi.mock("@vercel/analytics/next", () => ({
  Analytics: () => <div data-testid="analytics" />,
}))
vi.mock("./providers", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="auth-provider">{children}</div>
  ),
}))

describe("root layout", () => {
  it("provides document metadata and wraps pages with authentication", () => {
    const markup = renderToStaticMarkup(
      <RootLayout>
        <main>Portal page</main>
      </RootLayout>,
    )

    expect(metadata.title).toBe("Moody Therapist Portal")
    expect(metadata.description).toContain("Clinical dashboard")
    expect(metadata.icons).toMatchObject({
      apple: "/apple-icon.png",
    })
    expect(markup).toContain('<html lang="en"')
    expect(markup).toContain("auth-provider")
    expect(markup).toContain("Portal page")
    expect(markup).not.toContain("analytics")
  })
})
