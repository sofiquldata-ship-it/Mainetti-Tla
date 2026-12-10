import React, { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { MAINETTI_COMPANY_LOGO_PATH } from '../../utils/companyLogo';
import { resolveCompanyIdentity } from '../../utils/themeEngine';

export const LoginPage: React.FC = () => {
  const { state, isAdminOpenMode, authenticateAndSwitchUser, enterOpenAdminSession, notify } =
    useErp();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeLogoUri = state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH;
  const identity = resolveCompanyIdentity(state.settings);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!identifier.trim()) {
      setErrorMsg('Please enter your User ID / Username or Email.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authenticateAndSwitchUser(identifier, password);
      if (!res.ok) {
        setErrorMsg(res.error || 'Invalid User ID or Password.');
        return;
      }
      notify(`Welcome back, ${res.user?.fullName} (${res.user?.role}).`, 'success');
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-[440px] space-y-4">
        {/* Main Sign-In Card */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white shadow-sm overflow-hidden">
          {/* Top Brand Strip */}
          <div className="px-6 pt-6 pb-5 border-b border-[#F1F5F9] bg-gradient-to-b from-[#FFF1F2]/60 to-white text-center space-y-2.5">
            <div className="mx-auto inline-flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 shadow-2xs">
              <img
                src={activeLogoUri}
                alt={identity.companyName}
                className="h-9 w-auto max-w-[180px] object-contain select-none"
              />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                {identity.shortBrandName}
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">{identity.appSubtitle}</p>
            </div>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
              <Lock className="h-4 w-4 text-[#9E1B32]" />
              <span>ERP User Sign In</span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                  User ID / Username or Email
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoFocus
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="Enter your username or email..."
                    className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/20 focus:border-[#9E1B32]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                  Password
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="Enter your password..."
                    className="w-full h-10 pl-9 pr-10 text-sm rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/20 focus:border-[#9E1B32]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 flex items-start gap-2 text-xs font-semibold text-[#B91C1C]">
                  <AlertCircle className="h-4 w-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-10 rounded-lg bg-[#9E1B32] text-white text-sm font-bold hover:bg-[#7D1527] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>{submitting ? 'Verifying Credentials...' : 'Sign In to ERP'}</span>
            </button>

            <p className="text-[11px] text-center text-[#64748B] leading-relaxed">
              User ID and Password are required to access ERP modules. Contact your ERP
              Administrator if you need an account or password reset.
            </p>
          </form>
        </div>

        {/* Admin Open Session Shortcut (Shown ONLY while Admin has no password set yet) */}
        {isAdminOpenMode && (
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex items-start gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-[#059669] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#065F46]">
                  Admin Open Access (Setup Mode)
                </p>
                <p className="text-[11px] text-[#047857] leading-snug mt-0.5">
                  Only Administrator access is open right now. All other users must sign in with
                  User ID &amp; Password above. Set a password on Admin in{' '}
                  <strong>Admin &amp; Import</strong> anytime to lock Admin too.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={enterOpenAdminSession}
              className="w-full h-9 rounded-lg bg-[#059669] text-white text-xs font-bold hover:bg-[#047857] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Continue as Administrator (Open)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
