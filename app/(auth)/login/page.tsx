"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Eye, EyeOff, Heart, Shield } from "lucide-react"
import {
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth"
import { auth } from "@/lib/firebase"
import { terminatePortalSession } from "@/lib/auth-session"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [sessionCleared, setSessionCleared] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function endExistingSession() {
      await terminatePortalSession()
      if (!cancelled) {
        setSessionCleared(true)
      }
    }

    endExistingSession()

    return () => {
      cancelled = true
    }
  }, [])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError("")

    try {
      await setPersistence(
        auth,
        remember ? browserLocalPersistence : browserSessionPersistence,
      )
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password)
      const tokenResult = await credential.user.getIdTokenResult(true)
      const token = tokenResult.token
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"

      let role = tokenResult.claims.role === "admin" ? "admin" : "therapist"
      let verified = Boolean(tokenResult.claims.verified)
      let accessStatus = verified ? "verified" : "pending_verification"

      try {
        const accessRes = await fetch(`${baseUrl}/api/auth/access-status`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })

        if (accessRes.ok) {
          const accessData = await accessRes.json()
          role = accessData?.access?.role === "admin" ? "admin" : "therapist"
          verified = Boolean(accessData?.access?.verified)
          accessStatus = String(
            accessData?.access?.status || (verified ? "verified" : "pending_verification")
          ).toLowerCase()
        }
      } catch {
        // Fall back to token claims if backend access status check fails.
      }

      if (role === "therapist" && !verified) {
        await signOut(auth)
        if (accessStatus === "rejected") {
          setError(
            "Your therapist application was not approved. Please contact the administrator for assistance."
          )
        } else if (["suspended", "revoked", "inactive"].includes(accessStatus)) {
          setError(
            "Your therapist access has been revoked. Please contact the administrator for assistance."
          )
        } else {
          setError(
            "Your account is pending admin verification. You will be able to sign in after approval."
          )
        }
        setLoading(false)
        return
      }

      router.replace(role === "admin" ? "/admin/dashboard" : "/dashboard")
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string }
      let message = firebaseErr.message || "Failed to sign in. Check your credentials."

      if (firebaseErr.code === "auth/configuration-not-found") {
        message = "Firebase is not properly configured. Please check the admin console."
      } else if (firebaseErr.code === "auth/user-not-found") {
        message = "No account found with this email address."
      } else if (firebaseErr.code === "auth/wrong-password") {
        message = "Incorrect password. Please try again."
      } else if (firebaseErr.code === "auth/invalid-email") {
        message = "Please enter a valid email address."
      } else if (firebaseErr.code === "auth/user-disabled") {
        message = "This account has been disabled."
      } else if (firebaseErr.code === "auth/too-many-requests") {
        message = "Too many login attempts. Please try again later."
      } else if (firebaseErr.code === "auth/invalid-credential") {
        message =
          "Invalid email or password. Please check your credentials, register a new account, or reset your password."
      }

      setError(message)
      setLoading(false)
    }
  }

  if (!sessionCleared) {
    return (
      <div className="flex min-h-[320px] flex-col items-center justify-center space-y-3 text-center">
        <div
          className="size-8 animate-spin rounded-full border-2 border-t-transparent"
          style={{ borderColor: "var(--primary) transparent transparent transparent" }}
        />
        <p className="text-sm text-muted-foreground">Ending your previous session...</p>
      </div>
    )
  }

  return (
    <div className="w-full">
      <div className="mb-10 flex items-center gap-2.5 lg:hidden">
        <div className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Heart size={15} className="text-white" />
        </div>
        <span className="text-base font-semibold text-foreground">Moody</span>
      </div>

      <div className="mb-8">
        <p className="mb-2 text-xs font-medium uppercase tracking-widest text-primary">
          Welcome back
        </p>
        <h2 className="text-3xl font-semibold leading-tight text-foreground">
          Sign in to your
          <br />
          clinical dashboard
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Access your dashboard and patient insights.
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <form className="space-y-5" onSubmit={handleSubmit}>
        <div>
          <Label htmlFor="email" className="mb-1.5">
            Email address
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@clinic.com"
          />
        </div>

        <div>
          <div className="flex justify-between items-center mb-1.5">
            <Label htmlFor="password">
              Password
            </Label>
            <Link
              href="/forgot-password"
              className="text-xs text-primary underline-offset-4 hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="pr-11"
            />
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setRemember((r) => !r)}
            className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${remember ? "bg-primary" : "bg-input"}`}
            aria-pressed={remember}
            aria-label="Remember this device"
          >
            <span className={`absolute top-0.5 size-[18px] rounded-full bg-white transition-transform ${remember ? "translate-x-[19px]" : "translate-x-0.5"}`} />
          </button>
          <span className="text-sm text-muted-foreground">Remember this device</span>
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="h-11 w-full"
        >
          {loading ? "Signing in..." : "Sign in"}
        </Button>
      </form>

      <p className="mt-7 text-center text-sm text-muted-foreground">
        New to Moody?{" "}
        <Link
          href="/register"
          className="font-medium text-primary underline underline-offset-2"
        >
          Apply as a therapist
        </Link>
      </p>

      <div className="mt-10 flex items-center justify-center gap-2 text-muted-foreground">
        <Shield size={12} />
        <p className="text-xs text-foreground/80">HIPAA compliant &middot; End-to-end encrypted</p>
      </div>
    </div>
  )
}
