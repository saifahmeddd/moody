"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ProtectedRoute } from "@/app/protected-route"
import { PortalShell } from "@/components/portal-shell"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  usePatients,
  useAppointments,
  useExtractNotesFile,
  useSummarizeNotes,
  useExtractActionItems,
  useGenerateProgressReport,
  useTaskStatus,
} from "@/lib/hooks"
import {
  Sparkles,
  Zap,
  AlertTriangle,
  CheckCircle,
  Download,
  Loader2,
  FileUp,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"
import { normalizeTaskStatus, type TaskStatus } from "@/lib/task-status"
import { aiAPI, type AITaskKind, type NotesPurpose } from "@/lib/api"
import { getResolvedPatientName } from "@/lib/patient-mapping"
import { formatDisplayName, humanizeEnum } from "@/lib/display"
import { StatusBadge } from "@/components/status-badges"

// ============================================================================
// Type Definitions
// ============================================================================

interface Patient {
  id?: string
  firstName?: string
  lastName?: string
  name?: string
  email?: string
  lastProgressReport?: string
  progressReportGeneratedAt?: string
}

interface Appointment {
  id?: string
  patientId?: string
  portalPatientId?: string
  patientName?: string
  scheduledAt?: string
  type?: string
  sessionSummary?: string
  summarizedAt?: string
  generatedAt?: string
  actionItems?: unknown
  actionItemsExtractedAt?: string
}

// ============================================================================
// Task Status Indicator
// ============================================================================

function TaskStatusIndicator({ status }: { status?: string }) {
  const taskStatus: TaskStatus = normalizeTaskStatus(status)
  return <StatusBadge status={taskStatus} />
}

function renderClinicalMarkdown(summary: string) {
  return summary.split(/\r?\n/).map((line, index) => {
    const key = `${index}-${line}`
    const heading = line.match(/^#{1,4}\s+(.+)$/) || line.match(/^\*\*(.+)\*\*$/)
    const listItem = line.match(/^\s*(\d+)\.\s+(.+)$/)
    const bulletItem = line.match(/^\s*[-*]\s+(.+)$/)

    if (!line.trim()) {
      return <div key={key} className="h-3" />
    }

    if (heading) {
      return (
        <h4 key={key} className="font-semibold text-foreground">
          {heading[1]}
        </h4>
      )
    }

    if (listItem) {
      return (
        <div key={key} className="flex gap-2 pl-1">
          <span className="font-medium text-muted-foreground">{listItem[1]}.</span>
          <span>{listItem[2]}</span>
        </div>
      )
    }

    if (bulletItem) {
      return (
        <div key={key} className="flex gap-2 pl-1">
          <span className="font-medium text-primary">•</span>
          <span>{bulletItem[1]}</span>
        </div>
      )
    }

    const parts = line.split(/(\*\*.+?\*\*)/g)
    return (
      <p key={key}>
        {parts.map((part, partIndex) => {
          const bold = part.match(/^\*\*(.+)\*\*$/)
          return bold ? (
            <strong key={partIndex}>{bold[1]}</strong>
          ) : (
            <span key={partIndex}>{part}</span>
          )
        })}
      </p>
    )
  })
}

function formatGeneratedAt(generatedAt: string) {
  const date = new Date(generatedAt)
  return Number.isNaN(date.getTime())
    ? generatedAt
    : date.toLocaleString(undefined, {
        dateStyle: "long",
        timeStyle: "short",
      })
}

function withoutSummaryHeading(summary: string) {
  return summary.replace(/^\s*\*\*Session Summary(?:\s*\([^*\n]+\))?\*\*\s*\n?/, "")
}

// ============================================================================
// Persistence helpers
// ============================================================================

/** Remember a selection (an ID only, never clinical text) across refreshes. */
function useSessionSelection(key: string) {
  const storageKey = `ai-assistant:${key}`
  const [value, setValue] = useState("")

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(storageKey)
      if (stored) setValue(stored)
    } catch {
      // Storage can be unavailable (private mode); selection just won't persist.
    }
  }, [storageKey])

  const update = useCallback(
    (next: string) => {
      setValue(next)
      try {
        if (next) window.sessionStorage.setItem(storageKey, next)
        else window.sessionStorage.removeItem(storageKey)
      } catch {
        // Ignore storage failures.
      }
    },
    [storageKey],
  )

  return [value, update] as const
}

type SaveState = "idle" | "loading" | "saving" | "saved" | "error"

/** Load and auto-save the notes text for one appointment tab. */
function useAppointmentNotes(appointmentId: string, purpose: NotesPurpose) {
  const [content, setContentState] = useState("")
  const [filename, setFilename] = useState("")
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [loadError, setLoadError] = useState<string | null>(null)
  const dirty = useRef(false)
  // Set once the user types or uploads, so a slow load of saved notes for
  // this appointment cannot overwrite what they just entered.
  const touched = useRef(false)
  const latest = useRef({ content: "", filename: "" })

  useEffect(() => {
    dirty.current = false
    touched.current = false
    setContentState("")
    setFilename("")
    setLoadError(null)
    if (!appointmentId) {
      setSaveState("idle")
      return
    }

    let cancelled = false
    setSaveState("loading")
    aiAPI
      .getNotesDocument(appointmentId, purpose)
      .then((res: any) => {
        if (cancelled || touched.current) return
        const doc = res?.document
        setContentState(String(doc?.content || ""))
        setFilename(String(doc?.filename || ""))
        latest.current = {
          content: String(doc?.content || ""),
          filename: String(doc?.filename || ""),
        }
        setSaveState(doc ? "saved" : "idle")
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setSaveState("error")
        setLoadError(
          `Saved notes could not be loaded: ${err instanceof Error ? err.message : String(err)}`,
        )
      })
    return () => {
      cancelled = true
    }
  }, [appointmentId, purpose])

  // Debounced save of typed or pasted edits.
  useEffect(() => {
    if (!appointmentId || !dirty.current) return
    const timer = setTimeout(() => {
      setSaveState("saving")
      aiAPI
        .saveNotesDocument({
          appointmentId,
          purpose,
          content: latest.current.content,
          filename: latest.current.filename || null,
        })
        .then(() => {
          dirty.current = false
          setSaveState("saved")
        })
        .catch(() => setSaveState("error"))
    }, 1200)
    return () => clearTimeout(timer)
  }, [appointmentId, purpose, content])

  const setContent = useCallback((value: string) => {
    touched.current = true
    dirty.current = true
    latest.current.content = value
    setContentState(value)
  }, [])

  /** Text already saved by the upload endpoint: show it without re-saving. */
  const setUploaded = useCallback((value: string, name: string, saved: boolean) => {
    touched.current = true
    dirty.current = !saved
    latest.current = { content: value, filename: name }
    setContentState(value)
    setFilename(name)
    setSaveState(saved ? "saved" : "idle")
  }, [])

  return { content, filename, saveState, loadError, setContent, setUploaded }
}

/** Find the latest AI task for an appointment or patient after a refresh. */
function useLatestTask(kind: AITaskKind, targetId: string) {
  const [taskId, setTaskId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    setTaskId(null)
    setLoadError(null)
    if (!targetId) return
    let cancelled = false
    aiAPI
      .getLatestTask(kind, targetId)
      .then((res: any) => {
        if (!cancelled && res?.task?.taskId) setTaskId(String(res.task.taskId))
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            `Previous AI results could not be loaded: ${err instanceof Error ? err.message : String(err)}`,
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [kind, targetId])

  return [taskId, setTaskId, loadError] as const
}

function ErrorAlert({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <Alert variant="destructive">
      <AlertTriangle className="size-4" />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

function RunningNote({ seconds }: { seconds: number }) {
  return (
    <p className="text-xs text-muted-foreground" aria-live="polite">
      Working… {seconds}s elapsed. This usually takes under a minute; it stops
      automatically after 3 minutes.
    </p>
  )
}

function saveStateLabel(state: SaveState) {
  switch (state) {
    case "loading":
      return "Loading saved notes…"
    case "saving":
      return "Saving…"
    case "saved":
      return "Saved"
    case "error":
      return "Not saved. Check your connection."
    default:
      return ""
  }
}

function NotesDocumentInput({
  id,
  label,
  placeholder,
  appointmentId,
  purpose,
  notes,
}: {
  id: string
  label: string
  placeholder: string
  appointmentId: string
  purpose: NotesPurpose
  notes: ReturnType<typeof useAppointmentNotes>
}) {
  const { execute, loading, error } = useExtractNotesFile()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const canUpload = Boolean(appointmentId) && !loading

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      const result: any = await execute({
        file,
        target: appointmentId ? { appointmentId, purpose } : undefined,
      })
      notes.setUploaded(
        String(result.content || ""),
        String(result.filename || file.name),
        Boolean(result.saved),
      )
    } catch (err) {
      console.error("Failed to extract notes document:", err)
    } finally {
      event.target.value = ""
    }
  }

  const status = saveStateLabel(notes.saveState)

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor={`${id}-file`}>Upload notes</Label>
        <input
          ref={fileInputRef}
          id={`${id}-file`}
          type="file"
          accept=".txt,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleFile}
          disabled={!canUpload}
          className="sr-only"
        />
        <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-border bg-muted/40 p-4 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={!canUpload}
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />}
            {notes.filename ? "Choose another file" : "Choose a file"}
          </Button>
          <p aria-live="polite" className="min-w-0 text-sm text-muted-foreground">
            {notes.filename || "No file selected"}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          {!appointmentId
            ? "Select an appointment first. Uploaded notes are saved to that appointment."
            : loading
              ? "Extracting text..."
              : notes.filename
                ? `${notes.filename} loaded. Review the extracted text below.`
                : "TXT, PDF, or DOCX up to 5 MB. Scanned PDFs require OCR."}
        </p>
        <ErrorAlert message={error?.message} />
        <ErrorAlert message={notes.loadError} />
      </div>

      <div className="space-y-2">
        <Label htmlFor={id}>{label}</Label>
        <Textarea
          id={id}
          placeholder={placeholder}
          value={notes.content}
          onChange={(event) => notes.setContent(event.target.value)}
          className="h-40 resize-y"
        />
        <p className="text-xs text-muted-foreground">
          {notes.content.length.toLocaleString()} characters • Review before submitting to AI
          {status ? ` • ${status}` : ""}
        </p>
      </div>
    </div>
  )
}

interface ActionItem {
  title: string
  forPatient: boolean
  dueDate: string
}

function resolveActionItems(taskResult: any): ActionItem[] {
  const items = taskResult?.result?.actionItems?.action_items
  if (!Array.isArray(items)) return []
  return items.filter(
    (item): item is ActionItem =>
      item && typeof item.title === "string" && typeof item.forPatient === "boolean",
  )
}

function getPatientDisplayName(patient: Patient) {
  const fullName = [patient.firstName, patient.lastName]
    .filter(Boolean)
    .join(" ")
    .trim()
  return formatDisplayName(fullName || patient.name?.trim()) || patient.email?.trim() || "Unnamed patient"
}

function useAppointmentOptions(appointments: Appointment[], patients: Patient[]) {
  return appointments.flatMap((apt) => {
    const patientName = getResolvedPatientName(apt, patients)
    if (!apt.id || !patientName) return []
    return [{
      id: apt.id,
      label: `${patientName} - ${apt.type || "Session"}`,
      date: new Date(apt.scheduledAt || "").toLocaleDateString(),
    }]
  })
}

function AppointmentSelect({
  id,
  value,
  onChange,
  options,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  options: ReturnType<typeof useAppointmentOptions>
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Select Appointment *</Label>
      <Select value={value} onValueChange={(next) => onChange(next ?? "")}>
        <SelectTrigger id={id}>
          <SelectValue placeholder="Choose an appointment..." />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => (
            <SelectItem key={opt.id} value={opt.id || ""}>
              {opt.label} ({opt.date})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

// ============================================================================
// Summarize Notes Tab
// ============================================================================

function SummarizeNotesTab({ appointments, patients }: { appointments: Appointment[]; patients: Patient[] }) {
  const [selectedAppointmentId, setSelectedAppointmentId] = useSessionSelection("summarize-appointment")
  const notes = useAppointmentNotes(selectedAppointmentId, "summarize")
  const [taskId, setTaskId, latestError] = useLatestTask("summarize", selectedAppointmentId)
  const [formError, setFormError] = useState<string | null>(null)

  const { execute, loading, error: submitError } = useSummarizeNotes()
  const { data: taskResult, running, elapsedSeconds } = useTaskStatus(taskId)
  const selectedAppointment = appointments.find((item) => item.id === selectedAppointmentId)
  const persistedSummary = selectedAppointment?.sessionSummary?.trim() || null
  const summary =
    typeof (taskResult as any)?.result?.summary === "string"
      ? (taskResult as any).result.summary
      : persistedSummary
  const generatedAt =
    typeof (taskResult as any)?.result?.generatedAt === "string"
      ? (taskResult as any).result.generatedAt
      : selectedAppointment?.summarizedAt || selectedAppointment?.generatedAt || null
  const displaySummary = summary ? withoutSummaryHeading(summary) : null
  const busy = loading || Boolean(running)

  const downloadSummary = () => {
    if (!displaySummary) return

    const generatedLine = generatedAt
      ? `\n**Generated:** ${formatGeneratedAt(generatedAt)}\n`
      : ""
    const blob = new Blob(
      [`# Session Summary\n${generatedLine}\n${displaySummary}`],
      { type: "text/markdown;charset=utf-8" }
    )
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `session-summary-${selectedAppointmentId}.md`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!selectedAppointmentId) {
      setFormError("Select an appointment first.")
      return
    }
    if (!notes.content.trim()) {
      setFormError("Upload a notes file or paste session notes first.")
      return
    }

    try {
      const result: any = await execute({
        appointmentId: selectedAppointmentId,
        content: notes.content,
        filename: notes.filename || null,
      })
      setTaskId(result.taskId)
    } catch (err) {
      console.error("Failed to submit summarization task:", err)
    }
  }

  const appointmentOptions = useAppointmentOptions(appointments, patients)

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <AppointmentSelect
          id="appointment"
          value={selectedAppointmentId}
          onChange={(value) => {
            setSelectedAppointmentId(value)
            setFormError(null)
          }}
          options={appointmentOptions}
        />

        <NotesDocumentInput
          id="content"
          label="Session Notes/Transcript *"
          placeholder="Paste session notes, transcript, or key points..."
          appointmentId={selectedAppointmentId}
          purpose="summarize"
          notes={notes}
        />

        <ErrorAlert message={formError} />
        <ErrorAlert message={submitError?.message} />

        <Button type="submit" disabled={busy} className="w-full">
          {busy ? (
            <>
              <Loader2 className="size-4 mr-2 animate-spin" />
              {loading ? "Submitting..." : "Summarizing..."}
            </>
          ) : (
            <>
              <Zap className="size-4 mr-2" />
              Summarize Notes
            </>
          )}
        </Button>
        {running && <RunningNote seconds={elapsedSeconds} />}
      </form>

      <ErrorAlert message={latestError} />

      {(taskId || displaySummary) && (
        <Card className="bg-muted/50">
          <CardContent className="pt-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{taskId ? "Task Status" : "Saved Result"}</span>
              {taskId ? (
                <TaskStatusIndicator status={(taskResult as any)?.status} />
              ) : (
                <Badge variant="secondary">Persisted</Badge>
              )}
            </div>
            {displaySummary && (
              <div className="rounded-lg bg-background p-5 text-sm max-h-96 overflow-y-auto">
                <div className="mb-4 border-b pb-3">
                  <h3 className="text-base font-semibold">Session Summary</h3>
                  {generatedAt && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Generated {formatGeneratedAt(generatedAt)}
                    </p>
                  )}
                </div>
                <div className="space-y-2 leading-6 text-muted-foreground">
                  {renderClinicalMarkdown(displaySummary)}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-5"
                  onClick={downloadSummary}
                >
                  <Download className="size-4 mr-2" />
                  Download Summary
                </Button>
              </div>
            )}
            <ErrorAlert message={(taskResult as any)?.error} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ============================================================================
// Extract Action Items Tab
// ============================================================================

function ExtractActionItemsTab({ appointments, patients }: { appointments: Appointment[]; patients: Patient[] }) {
  const [selectedAppointmentId, setSelectedAppointmentId] = useSessionSelection("actions-appointment")
  const notes = useAppointmentNotes(selectedAppointmentId, "actions")
  const [taskId, setTaskId, latestError] = useLatestTask("action_items", selectedAppointmentId)
  const [formError, setFormError] = useState<string | null>(null)

  const { execute, loading, error: submitError } = useExtractActionItems()
  const { data: taskResult, running, elapsedSeconds } = useTaskStatus(taskId)
  const selectedAppointment = appointments.find((item) => item.id === selectedAppointmentId)
  const liveActionItems = resolveActionItems(taskResult)
  const persistedActionItems = resolveActionItems({
    result: { actionItems: selectedAppointment?.actionItems },
  })
  const actionItems = liveActionItems.length > 0 ? liveActionItems : persistedActionItems
  const busy = loading || Boolean(running)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!selectedAppointmentId) {
      setFormError("Select an appointment first.")
      return
    }
    if (!notes.content.trim()) {
      setFormError("Upload a notes file or paste session content first.")
      return
    }

    try {
      const result: any = await execute({
        appointmentId: selectedAppointmentId,
        content: notes.content,
        filename: notes.filename || null,
      })
      setTaskId(result.taskId)
    } catch (err) {
      console.error("Failed to extract action items:", err)
    }
  }

  const appointmentOptions = useAppointmentOptions(appointments, patients)

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <AppointmentSelect
          id="action-apt"
          value={selectedAppointmentId}
          onChange={(value) => {
            setSelectedAppointmentId(value)
            setFormError(null)
          }}
          options={appointmentOptions}
        />

        <NotesDocumentInput
          id="action-content"
          label="Session Content *"
          placeholder="Paste session notes, goals discussed, or treatment plan..."
          appointmentId={selectedAppointmentId}
          purpose="actions"
          notes={notes}
        />

        <ErrorAlert message={formError} />
        <ErrorAlert message={submitError?.message} />

        <Button type="submit" disabled={busy} className="w-full">
          {busy ? (
            <>
              <Loader2 className="size-4 mr-2 animate-spin" />
              Extracting...
            </>
          ) : (
            <>
              <CheckCircle className="size-4 mr-2" />
              Extract Action Items
            </>
          )}
        </Button>
        {running && <RunningNote seconds={elapsedSeconds} />}
      </form>

      <ErrorAlert message={latestError} />

      {(taskId || actionItems.length > 0) && (
        <Card className="bg-muted/50">
          <CardContent className="pt-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{taskId ? "Extraction Status" : "Saved Result"}</span>
              {taskId ? (
                <TaskStatusIndicator status={(taskResult as any)?.status} />
              ) : (
                <Badge variant="secondary">Persisted</Badge>
              )}
            </div>
            {actionItems.length > 0 && (
              <div className="rounded-lg bg-background p-4 text-sm space-y-3 max-h-96 overflow-y-auto">
                <h3 className="font-semibold text-foreground">Recommended Action Items</h3>
                {actionItems.map((item, index) => (
                  <div key={`${item.title}-${index}`} className="rounded-md border p-3 space-y-2">
                    <div className="flex items-start gap-2">
                      <CheckCircle className="mt-0.5 size-4 shrink-0 text-green-600" />
                      <p className="font-medium text-foreground">{item.title}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      <Badge variant="secondary">
                        {item.forPatient ? "Patient" : "Therapist"}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        Due: {item.dueDate || "Not specified"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <ErrorAlert message={(taskResult as any)?.error} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ============================================================================
// Generate Progress Report Tab
// ============================================================================

function GenerateProgressReportTab({ patients }: { patients: Patient[] }) {
  const [selectedPatientId, setSelectedPatientId] = useSessionSelection("report-patient")
  const [taskId, setTaskId, latestError] = useLatestTask("progress_report", selectedPatientId)
  const [formError, setFormError] = useState<string | null>(null)

  const { execute, loading, error: submitError } = useGenerateProgressReport()
  const { data: taskResult, running, elapsedSeconds } = useTaskStatus(taskId)
  const selectedPatientRecord = patients.find((patient) => patient.id === selectedPatientId)
  const persistedProgressReport = selectedPatientRecord?.lastProgressReport?.trim() || null
  const progressReport =
    typeof (taskResult as any)?.result?.progressReport === "string"
      ? (taskResult as any).result.progressReport
      : persistedProgressReport
  const hasNoData = (taskResult as any)?.result?.status === "no_data"
  const dataCoverage = ((taskResult as any)?.result?.dataCoverage || {}) as Record<string, number>
  const dataQuality = (taskResult as any)?.result?.dataQuality as string | undefined
  const busy = loading || Boolean(running)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!selectedPatientId) {
      setFormError("Select a patient first.")
      return
    }

    try {
      const result: any = await execute(selectedPatientId)
      setTaskId(result.taskId)
    } catch (err) {
      console.error("Failed to generate progress report:", err)
    }
  }

  const patientOptions = patients.flatMap((patient) =>
    patient.id
      ? [{ id: patient.id, label: getPatientDisplayName(patient) }]
      : [],
  )
  const selectedPatient = patientOptions.find((option) => option.id === selectedPatientId)

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="report-patient">Select Patient *</Label>
          <Select
            value={selectedPatientId}
            onValueChange={(value) => {
              setSelectedPatientId(value ?? "")
              setFormError(null)
            }}
          >
            <SelectTrigger id="report-patient">
              <span className={cn("flex-1 text-left", !selectedPatient && "text-muted-foreground")}>
                {selectedPatient?.label || "Choose a patient..."}
              </span>
            </SelectTrigger>
            <SelectContent>
              {patientOptions.map((opt) => (
                <SelectItem key={opt.id} value={opt.id || ""}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <p className="text-sm text-muted-foreground">
          AI will analyze available mood check-ins (without private notes), journals, clinical notes, generated summaries, and appointments.
        </p>

        <ErrorAlert message={formError} />
        <ErrorAlert message={submitError?.message} />

        <Button type="submit" disabled={busy} className="w-full">
          {busy ? (
            <>
              <Loader2 className="size-4 mr-2 animate-spin" />
              Generating Report...
            </>
          ) : (
            <>
              <Download className="size-4 mr-2" />
              Generate Progress Report
            </>
          )}
        </Button>
        {running && <RunningNote seconds={elapsedSeconds} />}
      </form>

      <ErrorAlert message={latestError} />

      {(taskId || progressReport) && (
        <Card className="bg-muted/50">
          <CardContent className="pt-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{taskId ? "Report Generation Status" : "Saved Report"}</span>
              {taskId ? (
                <TaskStatusIndicator status={(taskResult as any)?.status} />
              ) : (
                <Badge variant="secondary">Persisted</Badge>
              )}
            </div>
            {progressReport && (
              <div className="rounded-lg bg-background p-5 text-sm max-h-96 overflow-y-auto">
                <h3 className="mb-4 border-b pb-3 text-base font-semibold text-foreground">
                  Clinical Progress Report
                </h3>
                {Object.keys(dataCoverage).length > 0 && (
                  <div className="mb-4 flex flex-wrap gap-2">
                    {Object.entries(dataCoverage).map(([source, count]) => (
                      <Badge key={source} variant="secondary">
                        {humanizeEnum(source)}: {count}
                      </Badge>
                    ))}
                  </div>
                )}
                {dataQuality === "limited" && (
                  <Alert className="mb-4">
                    <AlertTriangle className="size-4" />
                    <AlertDescription>
                      This report is based on limited source data. Add journal entries or clinical notes for a more detailed longitudinal report.
                    </AlertDescription>
                  </Alert>
                )}
                <div className="space-y-2 leading-6 text-muted-foreground">
                  {renderClinicalMarkdown(progressReport)}
                </div>
              </div>
            )}
            {hasNoData && (
              <Alert>
                <AlertTriangle className="size-4" />
                <AlertDescription>
                  No mood check-ins, journals, or generated clinical summaries are available for this patient yet.
                </AlertDescription>
              </Alert>
            )}
            <ErrorAlert message={(taskResult as any)?.error} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ============================================================================
// Main Page Component
// ============================================================================

export default function AIAssistantPage() {
  return (
    <ProtectedRoute allowedRoles={["therapist"]} requireVerified>
      <AIAssistantPageContent />
    </ProtectedRoute>
  )
}

function AIAssistantPageContent() {
  const { data: patients, loading: patientsLoading } = usePatients()
  const { data: appointments, loading: appointmentsLoading } = useAppointments()

  const patientsList = (patients as Patient[]) || []
  const appointmentsList = (appointments as Appointment[]) || []

  const isLoading = patientsLoading || appointmentsLoading

  return (
    <PortalShell
      title="AI Clinical Assistant"
      subtitle="AI-powered tools for documentation, analysis, and clinical decision support"
    >
      <div className="space-y-4">
        <Alert>
          <Sparkles className="size-4" />
          <AlertDescription>
            AI-generated drafts. Review before use. Uploaded notes and results are saved per appointment, so they are still here after a refresh.
          </AlertDescription>
        </Alert>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-5 text-blue-600" />
                AI Operations
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="summarize" className="space-y-4">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="summarize" className="text-xs">
                    Summarize
                  </TabsTrigger>
                  <TabsTrigger value="actions" className="text-xs">
                    Action Items
                  </TabsTrigger>
                  <TabsTrigger value="report" className="text-xs">
                    Progress Report
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="summarize" className="mt-6">
                  <SummarizeNotesTab appointments={appointmentsList} patients={patientsList} />
                </TabsContent>

                <TabsContent value="actions" className="mt-6">
                  <ExtractActionItemsTab appointments={appointmentsList} patients={patientsList} />
                </TabsContent>

                <TabsContent value="report" className="mt-6">
                  <GenerateProgressReportTab patients={patientsList} />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        )}
      </div>
    </PortalShell>
  )
}
