import { AuthFrame } from '../components/ui/AuthFrame'
import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, CheckCircle2, Eye, EyeOff } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Button, Field, LoadingState } from '../components/ui'
import { inputClassName } from '../components/ui/styles'
import { useAuth } from '../features/auth/useAuth'
import { isUncertainWrite, signup } from '../features/onboarding/api'
import { signupSchema } from '../features/onboarding/schemas'
import type { SignupValues } from '../features/onboarding/types'
import { getErrorMessage } from '../services/api'
import { getSession } from '../services/session'

export default function SignupPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const mounted = useRef(false)
  const sending = useRef(false)
  const loginController = useRef<AbortController | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [accountCreated, setAccountCreated] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema), defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  })
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; loginController.current?.abort() } }, [])

  async function onSubmit(values: SignupValues) {
    if (sending.current || accountCreated || uncertain) return
    sending.current = true
    setError(null)
    const version = getSession().version
    let saved = false
    try {
      await signup(values)
      saved = true
      if (!mounted.current || getSession().version !== version) return
      setAccountCreated(true)
      const controller = new AbortController()
      loginController.current = controller
      await auth.login({ email: values.email, password: values.password }, controller.signal)
      if (mounted.current) navigate('/onboarding', { replace: true })
    } catch (cause) {
      if (mounted.current && (getSession().version === version || saved)) {
        setError(cause)
        if (!saved && isUncertainWrite(cause)) setUncertain(true)
      }
    } finally { sending.current = false }
  }

  if (auth.isLoading) return <LoadingState label="Checking your session…" />
  if (auth.user || auth.hasSession) return <Navigate to="/onboarding" replace />

  const blocked = isSubmitting || accountCreated || uncertain
  return <AuthFrame title="Create your account" description="Choose your organization after you sign up.">
    {accountCreated ? <div className="mt-7 space-y-4"><p role="status" className="flex items-start gap-2 rounded-xl border border-accent bg-tint p-4 text-sm leading-6 text-accent"><CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />Your account has been created. Sign in to continue to organization onboarding.</p>{error != null && <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm leading-6 text-danger">{getErrorMessage(error)}</p>}<Link to="/login" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover">Continue to sign in<ArrowRight className="size-4" aria-hidden="true" /></Link></div> : <form noValidate onSubmit={event => void handleSubmit(onSubmit)(event)} className="mt-7 space-y-5">
        {error != null && <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm leading-6 text-danger">{getErrorMessage(error)}</p>}
        {uncertain && <p role="status" className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm leading-6 text-warning">The account may have been created, but its outcome could not be confirmed. Try signing in before submitting another registration. <Link to="/login" className="font-semibold underline">Go to sign in</Link>.</p>}
        <Field label="Full name" htmlFor="signup-name" error={errors.name?.message}><input {...register('name')} id="signup-name" autoComplete="name" maxLength={120} autoFocus className={inputClassName} disabled={blocked} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'signup-name-error' : undefined} /></Field>
        <Field label="Email address" htmlFor="signup-email" error={errors.email?.message}><input {...register('email')} id="signup-email" type="email" autoComplete="username" maxLength={255} className={inputClassName} disabled={blocked} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'signup-email-error' : undefined} /></Field>
        <Field label="Password" htmlFor="signup-password" error={errors.password?.message} hint="Use 10–128 characters, including at least one uppercase letter (A–Z) and one special character, such as !, @, or #."><div className="relative"><input {...register('password')} id="signup-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" maxLength={256} className={`${inputClassName} pr-12`} disabled={blocked} aria-invalid={!!errors.password} aria-describedby={`signup-password-hint${errors.password ? ' signup-password-error' : ''}`} /><button type="button" disabled={blocked} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)} className="absolute top-1.5 right-1.5 rounded-lg p-2 text-muted hover:bg-subtle">{showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}</button></div></Field>
        <Field label="Confirm password" htmlFor="signup-confirm" error={errors.confirmPassword?.message}><input {...register('confirmPassword')} id="signup-confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" maxLength={256} className={inputClassName} disabled={blocked} aria-invalid={!!errors.confirmPassword} aria-describedby={errors.confirmPassword ? 'signup-confirm-error' : undefined} /></Field>
        <Button type="submit" busy={isSubmitting} disabled={blocked} className="w-full">{isSubmitting ? 'Creating your account…' : 'Create account'}{!isSubmitting && <ArrowRight className="size-4" aria-hidden="true" />}</Button>
      </form>}
      <p className="mt-7 text-center text-sm text-muted">Already have an account? <Link to="/login" className="font-semibold text-accent underline underline-offset-4">Sign in</Link></p>
  </AuthFrame>
}
