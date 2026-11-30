import { cn } from "@/lib/utils"
import { TrendingUp, TrendingDown, Minus } from "lucide-react"
import type { RiskLevel, MoodTrend } from "@/lib/data"
import { humanizeEnum } from "@/lib/display"

type StatusVariant = "neutral" | "info" | "success" | "warning" | "danger"

const variantStyles: Record<StatusVariant, string> = {
  neutral: "border-border bg-muted text-foreground",
  info: "border-border bg-secondary text-secondary-foreground",
  success: "border-border bg-muted text-foreground",
  warning: "border-warning/30 bg-warning/15 text-warning-foreground",
  danger: "border-destructive/25 bg-destructive/10 text-destructive",
}

const statusVariants: Record<string, StatusVariant> = {
  active: "neutral",
  cancelled: "danger",
  completed: "success",
  discharged: "neutral",
  failed: "danger",
  high: "danger",
  inactive: "neutral",
  low: "neutral",
  medium: "warning",
  no_show: "danger",
  pending: "warning",
  processing: "info",
  pending_intake: "info",
  pending_review: "info",
  pending_verification: "info",
  rejected: "danger",
  revoked: "danger",
  rescheduled: "info",
  suspended: "danger",
  verified: "success",
  critical: "danger",
}

export function StatusBadge({
  status,
  label,
  className,
}: {
  status?: string | null
  label?: string
  className?: string
}) {
  const normalized = status?.trim().toLowerCase() || "unknown"
  const variant = statusVariants[normalized] || "neutral"
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        variantStyles[variant],
        className,
      )}
    >
      {label || humanizeEnum(normalized)}
    </span>
  )
}

export function RiskBadge({ level, className }: { level: RiskLevel; className?: string }) {
  return (
    <StatusBadge status={level} className={cn("font-semibold", className)} />
  )
}

export function MoodTrendBadge({ trend }: { trend: MoodTrend }) {
  const config = {
    improving: { icon: TrendingUp, className: "text-success", label: "Improving" },
    stable: { icon: Minus, className: "text-muted-foreground", label: "Stable" },
    declining: { icon: TrendingDown, className: "text-destructive", label: "Declining" },
  }[trend]
  const Icon = config.icon
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", config.className)}>
      <Icon className="size-3.5" />
      {config.label}
    </span>
  )
}
