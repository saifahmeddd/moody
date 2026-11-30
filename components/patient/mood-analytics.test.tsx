import type { FC, ReactNode } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { MoodAnalytics } from "./mood-analytics"

vi.mock("recharts", () => {
  const chart = (name: string) => {
    const ChartMock: FC<{ children?: ReactNode; data?: unknown[] }> = ({
      children,
      data,
    }) => (
      <div data-testid={name} data-point-count={data?.length ?? 0}>
        {children}
      </div>
    )
    ChartMock.displayName = `${name} mock`
    return ChartMock
  }
  const PrimitiveMock: FC<{ children?: ReactNode }> = ({ children }) => (
    <span>{children}</span>
  )
  PrimitiveMock.displayName = "Recharts primitive mock"

  return {
    Area: PrimitiveMock,
    AreaChart: chart("area-chart"),
    Bar: PrimitiveMock,
    BarChart: chart("bar-chart"),
    CartesianGrid: PrimitiveMock,
    Line: PrimitiveMock,
    LineChart: chart("line-chart"),
    XAxis: PrimitiveMock,
    YAxis: PrimitiveMock,
  }
})

vi.mock("@/components/ui/chart", () => ({
  ChartContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ChartTooltip: () => null,
  ChartTooltipContent: () => null,
}))

describe("MoodAnalytics", () => {
  afterEach(cleanup)

  it("renders all three trend visualizations with their datasets", () => {
    render(<MoodAnalytics />)

    expect(screen.getByText("Mood, Anxiety & Depression Trend")).toBeInTheDocument()
    expect(screen.getByText("Sleep Patterns")).toBeInTheDocument()
    expect(screen.getByText("Daily Check-ins & Journal Activity")).toBeInTheDocument()
    expect(screen.getByTestId("line-chart")).toHaveAttribute("data-point-count", "8")
    expect(screen.getByTestId("area-chart")).toHaveAttribute("data-point-count", "7")
    expect(screen.getByTestId("bar-chart")).toHaveAttribute("data-point-count", "8")
  })
})
