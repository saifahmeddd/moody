"use client"

import { useState, useMemo } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { PortalShell } from "@/components/portal-shell"
import { ProtectedRoute } from "@/app/protected-route"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { RiskBadge, StatusBadge } from "@/components/status-badges"
import { formatDisplayName, getInitials } from "@/lib/display"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  invalidateQueryCache,
  usePatients,
  useCreatePatient,
} from "@/lib/hooks"
import {
  Search,
  Plus,
  Calendar,
  AlertCircle,
  Loader2,
} from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"

const ITEMS_PER_PAGE = 12

type PatientRecord = {
  id: string
  firstName?: string
  lastName?: string
  email?: string
  phoneNumber?: string
  phone?: string
  profilePhoto?: string
  riskLevel?: string
  status?: string
  createdAt?: string
}

function PatientsContent() {
  const searchParams = useSearchParams()
  const [refreshKey, setRefreshKey] = useState(0)
  const { data: patients, loading, error } = usePatients(refreshKey)
  const {
    execute: createPatient,
    loading: creating,
    error: createError,
  } = useCreatePatient()
  const [query, setQuery] = useState(searchParams.get("q") || "")
  const [riskFilter, setRiskFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [currentPage, setCurrentPage] = useState(1)
  const [isNewPatientOpen, setIsNewPatientOpen] = useState(false)
  const [createFormError, setCreateFormError] = useState<string | null>(null)
  const [newPatientForm, setNewPatientForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phoneNumber: "",
  })

  const patientList: PatientRecord[] = Array.isArray(patients) ? patients : []

  const filtered = useMemo(() => {
    return patientList
      .filter((p: any) => {
        const fullName = `${p.firstName} ${p.lastName}`.toLowerCase()
        const matchesQuery = fullName.includes(query.toLowerCase()) ||
          (p.email || "").toLowerCase().includes(query.toLowerCase())
        const matchesRisk = riskFilter === "all" || p.riskLevel === riskFilter
        const matchesStatus =
          statusFilter === "inactive"
            ? p.status === "inactive"
            : p.status !== "inactive" &&
              (statusFilter === "all" || p.status === statusFilter)
        return matchesQuery && matchesRisk && matchesStatus
      })
      .sort((a: any, b: any) => {
        const nameA = `${a.lastName || ""} ${a.firstName || ""}`.trim().toLowerCase()
        const nameB = `${b.lastName || ""} ${b.firstName || ""}`.trim().toLowerCase()
        return nameA.localeCompare(nameB)
      })
  }, [patientList, query, riskFilter, statusFilter])

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE)
  const startIdx = (currentPage - 1) * ITEMS_PER_PAGE
  const paginatedPatients = filtered.slice(
    startIdx,
    startIdx + ITEMS_PER_PAGE
  )

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreateFormError(null)
    if (
      !newPatientForm.firstName ||
      !newPatientForm.lastName ||
      !newPatientForm.email
    ) {
      return
    }

    try {
      await createPatient({
        firstName: newPatientForm.firstName,
        lastName: newPatientForm.lastName,
        email: newPatientForm.email,
        phone: newPatientForm.phoneNumber,
      })

      setNewPatientForm({
        firstName: "",
        lastName: "",
        email: "",
        phoneNumber: "",
      })
      setIsNewPatientOpen(false)
      invalidateQueryCache("patients")
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setCreateFormError(
        err instanceof Error ? err.message : "Failed to create patient."
      )
    }
  }

  const PatientCardSkeleton = () => (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <Skeleton className="h-12 w-12 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between border-t pt-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-6 w-12" />
      </div>
    </Card>
  )

  return (
    <PortalShell
      title="Patient Directory"
      subtitle={`${patientList.length} patients under your care`}
    >
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Failed to load patients</p>
            <p className="mt-1">{error.message}</p>
            {error.message.includes("Firebase Admin") && (
              <p className="mt-2 text-xs">
                Add your service account JSON to{" "}
                <code className="rounded bg-red-100 px-1">
                  web/backend/firebase-adminsdk.json
                </code>{" "}
                and restart the backend.
              </p>
            )}
          </div>
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name or email..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setCurrentPage(1)
              }}
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="risk-filter" className="text-xs text-muted-foreground">Risk level</Label>
              <Select value={riskFilter} onValueChange={(v) => {
                if (!v) return
                setRiskFilter(v)
                setCurrentPage(1)
              }}>
                <SelectTrigger id="risk-filter" className="w-36">
                  <SelectValue placeholder="All risk levels" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All risk levels</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="status-filter" className="text-xs text-muted-foreground">Status</Label>
              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  if (!v) return
                  setStatusFilter(v)
                  setCurrentPage(1)
                }}
              >
                <SelectTrigger id="status-filter" className="w-36">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="pending_intake">Pending intake</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                  <SelectItem value="discharged">Discharged</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Dialog open={isNewPatientOpen} onOpenChange={setIsNewPatientOpen}>
              <DialogTrigger
                render={
                  <Button className="gap-2">
                    <Plus className="h-4 w-4" />
                    Add Patient
                  </Button>
                }
              />
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add New Patient</DialogTitle>
                  <DialogDescription>
                    Create a new patient profile
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleCreatePatient} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="firstName">First Name</Label>
                      <Input
                        id="firstName"
                        placeholder="John"
                        value={newPatientForm.firstName}
                        onChange={(e) =>
                          setNewPatientForm({
                            ...newPatientForm,
                            firstName: e.target.value,
                          })
                        }
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lastName">Last Name</Label>
                      <Input
                        id="lastName"
                        placeholder="Doe"
                        value={newPatientForm.lastName}
                        onChange={(e) =>
                          setNewPatientForm({
                            ...newPatientForm,
                            lastName: e.target.value,
                          })
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="john@example.com"
                      value={newPatientForm.email}
                      onChange={(e) =>
                        setNewPatientForm({
                          ...newPatientForm,
                          email: e.target.value,
                        })
                      }
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone (Optional)</Label>
                    <Input
                      id="phone"
                      type="tel"
                      placeholder="+1 (555) 000-0000"
                      value={newPatientForm.phoneNumber}
                      onChange={(e) =>
                        setNewPatientForm({
                          ...newPatientForm,
                          phoneNumber: e.target.value,
                        })
                      }
                    />
                  </div>
                  {(createFormError || createError) && (
                    <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{createFormError || createError?.message}</span>
                    </div>
                  )}
                  <Button
                    type="submit"
                    disabled={creating || !newPatientForm.firstName ||
                      !newPatientForm.lastName ||
                      !newPatientForm.email}
                    className="w-full"
                  >
                    {creating ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Creating...
                      </>
                    ) : (
                      "Create Patient"
                    )}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <PatientCardSkeleton key={i} />
          ))}
        </div>
      ) : paginatedPatients.length === 0 ? (
        <div className="mt-12 text-center">
          <p className="text-muted-foreground">
            {filtered.length === 0
              ? "No patients match your filters."
              : "No patients found."}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {paginatedPatients.map((p: any) => (
              <Link key={p.id} href={`/patients/${p.id}`}>
                <Card className="h-full p-5 transition-shadow hover:shadow-md">
                  <div className="flex items-start gap-3">
                    <Avatar className="size-12">
                      <AvatarImage
                        src={p.profilePhoto || ""}
                        alt={`${p.firstName || ""} ${p.lastName || ""}`.trim() || p.email || "Unnamed patient"}
                      />
                      <AvatarFallback>
                        {getInitials(p.firstName, p.lastName)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate font-semibold text-foreground">
                          {formatDisplayName(`${p.firstName || ""} ${p.lastName || ""}`) || p.email || "Unnamed patient"}
                        </p>
                        <RiskBadge level={p.riskLevel || "low"} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {p.email || "Email not provided"}
                      </p>
                      {(p.phone || p.phoneNumber) && (
                        <p className="text-xs text-muted-foreground">
                          {p.phone || p.phoneNumber}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Calendar className="size-3.5" />
                      {p.createdAt
                        ? new Date(p.createdAt).toLocaleDateString("en-US", {
                            month: "short",
                            year: "numeric",
                          })
                        : "N/A"}
                    </span>
                    <StatusBadge status={p.status} />
                  </div>
                </Card>
              </Link>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-6 flex items-center justify-center gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  setCurrentPage(Math.max(1, currentPage - 1))
                }
                disabled={currentPage === 1}
              >
                Previous
              </Button>
              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }).map((_, i) => (
                  <Button
                    key={i}
                    variant={
                      currentPage === i + 1 ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => setCurrentPage(i + 1)}
                  >
                    {i + 1}
                  </Button>
                ))}
              </div>
              <Button
                variant="outline"
                onClick={() =>
                  setCurrentPage(Math.min(totalPages, currentPage + 1))
                }
                disabled={currentPage === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </PortalShell>
  )
}

export default function PatientsPage() {
  return (
    <ProtectedRoute allowedRoles={["therapist"]} requireVerified>
      <PatientsContent />
    </ProtectedRoute>
  )
}
