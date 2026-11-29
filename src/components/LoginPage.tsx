import { Eye, EyeOff, Loader2, Lock, ShieldCheck, User } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuthStore } from '../store/useAuthStore'

export function LoginPage() {
  const login = useAuthStore((s) => s.login)
  const authLoading = useAuthStore((s) => s.authLoading)
  const authError = useAuthStore((s) => s.authError)
  const clearAuthError = useAuthStore((s) => s.clearAuthError)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (authLoading) return

    const trimmedUser = username.trim()
    if (!trimmedUser) {
      setLocalError('يرجى إدخال اسم المستخدم.')
      return
    }
    if (!password) {
      setLocalError('يرجى إدخال كلمة المرور.')
      return
    }

    setLocalError(null)
    clearAuthError()
    await login(trimmedUser, password)
  }

  const displayedError = localError || authError

  return (
    <div
      dir="rtl"
      className="flex min-h-dvh w-screen items-center justify-center bg-slate-950 p-4 text-slate-100"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-800/90 bg-slate-900/95 p-6 shadow-2xl sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/35 bg-amber-500/15 text-amber-400 shadow-inner">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-white">
            Contr3D — مصمم أثاث الكونتر
          </h1>
          <p className="mt-1.5 text-xs text-slate-400">
            سجّل الدخول بحسابك للوصول إلى مساحات العمل والتصاميم المحفوظة
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="mb-1.5 block text-xs font-bold text-slate-300"
            >
              اسم المستخدم
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="login-username"
                type="text"
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value)
                  if (localError) setLocalError(null)
                  if (authError) clearAuthError()
                }}
                placeholder="مثال: admin"
                className="min-h-[44px] w-full rounded-xl border border-slate-700/90 bg-slate-950/90 pr-10 pl-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-bold text-slate-300"
            >
              كلمة المرور
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  if (localError) setLocalError(null)
                  if (authError) clearAuthError()
                }}
                placeholder="••••••••"
                className="min-h-[44px] w-full rounded-xl border border-slate-700/90 bg-slate-950/90 pr-10 pl-11 text-sm text-white placeholder-slate-500 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 left-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
                title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {displayedError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300"
            >
              {displayedError}
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {authLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري تسجيل الدخول...</span>
              </>
            ) : (
              <span>تسجيل الدخول</span>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
