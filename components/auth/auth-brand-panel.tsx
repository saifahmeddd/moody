import { Activity, Heart, Shield, Sparkles } from "lucide-react"

const features = [
  {
    icon: Heart,
    title: "Proactive risk monitoring",
    description: "Track patient wellbeing across your caseload.",
  },
  {
    icon: Sparkles,
    title: "AI-generated clinical summaries",
    description: "Synthesize notes and history from clinical sources.",
  },
  {
    icon: Shield,
    title: "Secure team workflows",
    description: "Built specifically for mental health care teams.",
  },
  {
    icon: Activity,
    title: "Early warning detection",
    description: "Review potential escalation signals in time.",
  },
]

export function AuthBrandPanel() {
  return (
    <aside className="hidden w-[52%] flex-col justify-between bg-primary px-10 py-10 text-primary-foreground lg:flex">
      <div className="flex items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-full bg-white/15">
          <Heart aria-hidden="true" className="size-4" />
        </div>
        <div>
          <p className="text-base font-semibold leading-none">Moody</p>
          <p className="mt-1 text-xs text-white/80">Therapist Portal</p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-xl">
        <p className="mb-3 text-sm font-medium uppercase tracking-wider text-white/80">
          Clinical care
        </p>
        <h1 className="mb-4 text-4xl font-semibold leading-tight">
          Clinical care,
          <br />
          supported by
          <br />
          intelligent insight.
        </h1>
        <p className="max-w-md text-sm leading-relaxed text-white/90">
          Monitor patient wellbeing, document sessions, and review early warning signs
          across your practice.
        </p>

        <ul className="mt-8 space-y-3">
          {features.map(({ icon: Icon, title, description }) => (
            <li
              key={title}
              className="flex items-start gap-3 rounded-xl border border-white/20 px-4 py-3"
            >
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15">
                <Icon aria-hidden="true" className="size-4" />
              </span>
              <span>
                <span className="block text-sm font-medium">{title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-white/85">
                  {description}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p className="text-xs text-white/80">
        Part of the Moody mental-health ecosystem · Connected to the Moody patient app
      </p>
    </aside>
  )
}
