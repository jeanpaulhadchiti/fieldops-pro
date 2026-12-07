import { AuthFrame } from '../components/ui/AuthFrame'
import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { Button, Field, LoadingState } from '../components/ui'
import { inputClassName } from '../components/ui/styles'
import { useAuth } from '../features/auth/useAuth'
import { getErrorMessage } from '../services/api'

const loginSchema = z.object({ email: z.string().trim().pipe(z.email('Enter a valid email address.')), password: z.string().min(1, 'Enter your password.') })
type LoginValues = z.infer<typeof loginSchema>

function safeReturnPath(state: unknown) {
  if (!state || typeof state !== 'object' || !('from' in state)) return '/dashboard'
  const from = state.from
  const path = typeof from === 'string' ? from : from && typeof from === 'object' && 'pathname' in from && typeof from.pathname === 'string' ? from.pathname : ''
  return path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') && !path.startsWith('/login') ? path : '/dashboard'
}

export default function LoginPage() {
  const { user, login, isLoading, hasSession, error: sessionError, sessionMessage } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState<unknown>(null)
  const [showPassword, setShowPassword] = useState(false)
  const loginController = useRef<AbortController | null>(null)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; loginController.current?.abort() } }, [])
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })
  const returnPath = safeReturnPath(location.state)

  async function onSubmit(values: LoginValues) {
    setError(null)
    const controller = new AbortController()
    loginController.current?.abort()
    loginController.current = controller
    try { await login(values, controller.signal); if (mounted.current) navigate(returnPath, { replace: true }) }
    catch (cause) { if (mounted.current && !controller.signal.aborted) setError(cause) }
  }

  if (isLoading) return <LoadingState label="Checking your session…" />
  if (user) return <Navigate to={returnPath} replace />
  if (hasSession && sessionError) return <Navigate to={returnPath} replace />

  return <AuthFrame title="Welcome back" description="Sign in to your organization workspace.">
    <form className="mt-8 space-y-5" noValidate onSubmit={event => void handleSubmit(onSubmit)(event)}>
        {sessionMessage && <p role="status" className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">{sessionMessage}</p>}
        {error != null && <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger">{getErrorMessage(error)}</p>}
        <Field label="Email address" htmlFor="email" error={errors.email?.message}><input {...register('email')} id="email" type="email" autoComplete="username" autoFocus placeholder="you@organization.com" className={inputClassName} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} disabled={isSubmitting} /></Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message}><div className="relative"><input {...register('password')} id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" className={`${inputClassName} pr-12`} aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-error' : undefined} disabled={isSubmitting} /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)} className="absolute top-1.5 right-1.5 rounded-lg p-2 text-muted hover:bg-subtle hover:text-body">{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div></Field>
        <Button type="submit" busy={isSubmitting} className="w-full">{isSubmitting ? 'Signing in…' : 'Sign in'}{!isSubmitting && <ArrowRight className="size-4" />}</Button>
      </form>
      <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted"><ShieldCheck className="size-4" aria-hidden="true" />Access is managed by your organization.</p>
      <div className="mt-6 border-t border-line pt-5"><p className="text-sm leading-6 text-muted">New to FieldOps Pro? <Link to="/signup" className="font-semibold text-accent underline underline-offset-4">Create an account</Link></p><p className="mt-2 text-xs leading-6 text-muted">After signing in, you can create an organization or request to join a discoverable team.</p></div>
  </AuthFrame>
}
