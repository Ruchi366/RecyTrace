import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useRecyTrace } from '../context/RecyTraceContext';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'signin' | 'register' | 'reset';
}

export function AuthModal({ open, onClose, initialMode = 'signin' }: AuthModalProps) {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
  } = useRecyTrace();

  const [mode, setMode] = useState<'signin' | 'register' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [organization, setOrganization] = useState('');
  const [role, setRole] = useState<'buyer' | 'seller'>('seller');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogle = async () => {
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      await signInWithGoogle();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendPasswordReset(email);
        setInfoMsg(`Password reset instructions sent to ${email.trim()}.`);
      } else if (mode === 'signin') {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          return;
        }
        await signInWithEmail(email, password);
        onClose();
      } else {
        if (password.length < 8) {
          setError('Choose a password with at least 8 characters.');
          return;
        }
        if (displayName.trim().length < 2) {
          setError('Enter your full name.');
          return;
        }
        if (organization.trim().length < 2) {
          setError('Enter your company or recycling facility name.');
          return;
        }
        if (city.trim().length < 2 || stateName.trim().length < 2) {
          setError('Enter your city and state.');
          return;
        }
        await registerWithEmail({
          email,
          password,
          displayName,
          organization,
          role,
          city,
          state: stateName,
          phone,
          gstNumber,
        });
        setInfoMsg(
          'Account registered! A verification link has been sent to your email. Verify your inbox to activate full Firestore permissions.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method > Email/Password). You can use Google Sign-In or enable Email/Password in Firebase Console.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-lg rounded-xl bg-[#0F172A] border border-slate-800 shadow-2xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 id="auth-modal-title" className="text-base font-bold text-slate-50">
              {mode === 'signin'
                ? 'Sign in to RecyTrace'
                : mode === 'register'
                  ? 'Create Buyer or Seller Account'
                  : 'Reset Account Password'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Firebase Authentication with role-bound Firestore access
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Mode Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfoMsg(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-slate-800 text-slate-50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setInfoMsg(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-slate-800 text-slate-50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Register Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setError(null);
                setInfoMsg(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'reset'
                  ? 'bg-slate-800 text-slate-50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Reset Password
            </button>
          </div>

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogle()}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-slate-100 text-slate-950 font-semibold text-xs hover:bg-white transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                Continue with Google
              </button>

              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="flex-1 h-px bg-slate-800" />
                <span>or with email</span>
                <span className="flex-1 h-px bg-slate-800" />
              </div>
            </>
          )}

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  Account Portal Role
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRole('seller')}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                      role === 'seller'
                        ? 'bg-amber-500/15 border-amber-500/70 text-amber-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold">Seller / Dealer</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Publish PCB lots, register evidence
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('buyer')}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                      role === 'buyer'
                        ? 'bg-amber-500/15 border-amber-500/70 text-amber-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold">Buyer / Recycler</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Source lots, request quotes, verify PCBs
                    </div>
                  </button>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs text-slate-300 mb-1">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs text-slate-300 mb-1">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            )}

            {mode === 'register' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="auth-name" className="block text-xs text-slate-300 mb-1">
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Aarav Deshmukh"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-org" className="block text-xs text-slate-300 mb-1">
                      Organization / Facility
                    </label>
                    <input
                      id="auth-org"
                      type="text"
                      required
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder="Sahyadri E-Recovery Pvt Ltd"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="auth-city" className="block text-xs text-slate-300 mb-1">
                      City
                    </label>
                    <input
                      id="auth-city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Pune"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-state" className="block text-xs text-slate-300 mb-1">
                      State
                    </label>
                    <input
                      id="auth-state"
                      type="text"
                      required
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Maharashtra"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="auth-phone" className="block text-xs text-slate-300 mb-1">
                      Phone (Private PII)
                    </label>
                    <input
                      id="auth-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-gst" className="block text-xs text-slate-300 mb-1">
                      GST / CPCB Reg (Optional)
                    </label>
                    <input
                      id="auth-gst"
                      type="text"
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value)}
                      placeholder="27AABCS1234F1Z5"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === 'register' ? (
                <UserPlus className="w-4 h-4" />
              ) : mode === 'reset' ? (
                <KeyRound className="w-4 h-4" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              {mode === 'signin'
                ? 'Sign In with Email'
                : mode === 'register'
                  ? 'Register & Send Verification Email'
                  : 'Send Password Reset Link'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function OnboardingAndVerificationGate() {
  const {
    firebaseUser,
    needsEmailVerification,
    needsOnboarding,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    completeOnboarding,
    signOutUser,
  } = useRecyTrace();

  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [organization, setOrganization] = useState('');
  const [role, setRole] = useState<'buyer' | 'seller'>('seller');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!firebaseUser) return null;

  if (needsEmailVerification) {
    return (
      <div className="bg-amber-950/40 border-b border-amber-800/60 px-6 py-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-200">
            <Mail className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Verify your email ({firebaseUser.email}) to activate live Firestore writes, Storage uploads, and forensic evidence registration.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await refreshEmailVerificationStatus();
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Check Verification Status
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await resendVerificationEmail();
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-700/70 text-xs text-amber-200 hover:bg-amber-900/40"
            >
              Resend Email
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!needsOnboarding) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (displayName.trim().length < 2 || organization.trim().length < 2) {
      setError('Enter your name and organization to finish onboarding.');
      return;
    }
    if (city.trim().length < 2 || stateName.trim().length < 2) {
      setError('Enter your city and state.');
      return;
    }
    setBusy(true);
    try {
      await completeOnboarding({
        displayName,
        organization,
        role,
        city,
        state: stateName,
        phone,
        gstNumber,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save onboarding profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-lg rounded-xl bg-[#0F172A] border border-slate-800 shadow-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="onboarding-title" className="text-lg font-bold text-slate-50">
              Complete RecyTrace Account Onboarding
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Select your verified account role. Roles are locked in Firestore and cannot be escalated from the browser.
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setRole('seller')}
              className={`p-3 rounded-lg border text-left transition-colors ${
                role === 'seller'
                  ? 'bg-amber-500/15 border-amber-500/70 text-amber-200'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              <div className="text-xs font-semibold">Seller / E-Waste Dealer</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Upload PCB photos, publish listings, accept quotes
              </div>
            </button>
            <button
              type="button"
              onClick={() => setRole('buyer')}
              className={`p-3 rounded-lg border text-left transition-colors ${
                role === 'buyer'
                  ? 'bg-amber-500/15 border-amber-500/70 text-amber-200'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              <div className="text-xs font-semibold">Buyer / Authorized Recycler</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Browse live lots, request quotes, verify evidence
              </div>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ob-name" className="block text-xs text-slate-300 mb-1">
                Full Name
              </label>
              <input
                id="ob-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="ob-org" className="block text-xs text-slate-300 mb-1">
                Organization Name
              </label>
              <input
                id="ob-org"
                type="text"
                required
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Deccan Precious Metals LLP"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ob-city" className="block text-xs text-slate-300 mb-1">
                City
              </label>
              <input
                id="ob-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Bengaluru"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="ob-state" className="block text-xs text-slate-300 mb-1">
                State
              </label>
              <input
                id="ob-state"
                type="text"
                required
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="Karnataka"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ob-phone" className="block text-xs text-slate-300 mb-1">
                Phone (Stored in Private PII Subcollection)
              </label>
              <input
                id="ob-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="ob-gst" className="block text-xs text-slate-300 mb-1">
                GST / CPCB Registration (Optional)
              </label>
              <input
                id="ob-gst"
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
            >
              Sign Out
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-60"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Profile & Enter Portal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
