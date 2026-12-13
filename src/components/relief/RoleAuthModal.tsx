import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import type { Language, MonitoringRegion } from '../../types/disaster';
import type { PortalRole, ReliefUserSession } from '../../types/relief';
import { reliefApi } from '../../lib/reliefApi';
import { t } from '../../data/i18n';

interface RoleAuthModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  regions: MonitoringRegion[];
  currentSession: ReliefUserSession | null;
  onAuthenticated: (token: string, user: ReliefUserSession) => void;
  onSignInGoogle: () => void;
}

const PORTAL_QUICK_ROLES: Array<{
  role: PortalRole;
  titleEn: string;
  titleBn: string;
  scopeEn: string;
  scopeBn: string;
  email: string;
  passcode: string;
  accentBg: string;
  accentText: string;
  icon: React.ReactNode;
}> = [
  {
    role: 'citizen',
    titleEn: 'Citizen',
    titleBn: 'নাগরিক',
    scopeEn: 'Request & track aid',
    scopeBn: 'ত্রাণ আবেদন ও ট্র্যাকিং',
    email: 'citizen@pasheachi.org.bd',
    passcode: 'Citizen@2026',
    accentBg: 'bg-[#EFF6FF]',
    accentText: 'text-[#2563EB]',
    icon: <User className="w-4 h-4" />,
  },
  {
    role: 'district_officer',
    titleEn: 'District Officer',
    titleBn: 'জেলা কর্মকর্তা',
    scopeEn: 'Sunamganj & Sylhet',
    scopeBn: 'সুনামগঞ্জ ও সিলেট',
    email: 'officer.sunamganj@pasheachi.org.bd',
    passcode: 'Officer@2026',
    accentBg: 'bg-[#ECFEFF]',
    accentText: 'text-[#0891B2]',
    icon: <UserCheck className="w-4 h-4" />,
  },
  {
    role: 'ngo',
    titleEn: 'NGO Partner',
    titleBn: 'এনজিও সংস্থা',
    scopeEn: 'Supply & delivery',
    scopeBn: 'ত্রাণ সরবরাহ ও বিতরণ',
    email: 'ngo@pasheachi.org.bd',
    passcode: 'NgoPartner@2026',
    accentBg: 'bg-[#F0FDF4]',
    accentText: 'text-[#16A36A]',
    icon: <Building2 className="w-4 h-4" />,
  },
  {
    role: 'super_admin',
    titleEn: 'Super Admin',
    titleBn: 'সুপার অ্যাডমিন',
    scopeEn: 'Passcode required',
    scopeBn: 'পাসকোড প্রয়োজন',
    email: 'admin@pasheachi.org.bd',
    passcode: '',
    accentBg: 'bg-[#FEF2F2]',
    accentText: 'text-[#DC2626]',
    icon: <ShieldCheck className="w-4 h-4" />,
  },
];

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function RoleAuthModal({
  open,
  onClose,
  lang,
  regions,
  currentSession,
  onAuthenticated,
  onSignInGoogle,
}: RoleAuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('citizen@pasheachi.org.bd');
  const [password, setPassword] = useState('Citizen@2026');
  const [showPassword, setShowPassword] = useState(false);
  const [showQuickRoles, setShowQuickRoles] = useState(true);
  const [adminHint, setAdminHint] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [districtId, setDistrictId] = useState('sunamganj');
  const [upazila, setUpazila] = useState('Sunamganj Sadar');
  const [familySize, setFamilySize] = useState(5);
  const [accountType, setAccountType] = useState<'citizen' | 'ngo'>('citizen');
  const [organizationName, setOrganizationName] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<{ configuredViaEnv: boolean; claimed: boolean } | null>(null);
  const [showAdminClaim, setShowAdminClaim] = useState(false);
  const [claimPasscode, setClaimPasscode] = useState('');

  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab('login');
    setError(null);
    setAdminHint(false);
    setShowPassword(false);
    let active = true;
    reliefApi
      .getAdminStatus()
      .then((st) => {
        if (active) setAdminStatus(st);
      })
      .catch(() => {
        // ignore transient errors
      });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await reliefApi.claimAdminPasscode(claimPasscode);
      setClaimPasscode('');
      setShowAdminClaim(false);
      setAdminHint(false);
      setAdminStatus({ configuredViaEnv: false, claimed: true });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err: any) {
      setError(err?.message || t(lang, 'Could not set Super Admin passcode.', 'সুপার অ্যাডমিন পাসকোড সেট করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e?: React.FormEvent, overrideEmail?: string, overridePassword?: string) => {
    if (e) e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await reliefApi.login(overrideEmail ?? email, overridePassword ?? password);
      setAdminHint(false);
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err: any) {
      setError(err?.message || t(lang, 'Sign in failed. Please check your credentials.', 'লগইন ব্যর্থ হয়েছে। তথ্য যাচাই করে আবার চেষ্টা করুন।'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await reliefApi.register({
        name,
        email,
        password,
        phone,
        districtId,
        upazila,
        familySize,
        accountType,
        organizationName: accountType === 'ngo' ? organizationName : undefined,
      });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err: any) {
      setError(err?.message || t(lang, 'Registration failed.', 'নিবন্ধন সম্পন্ন করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B192C]/60 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-[520px] max-h-[90vh] overflow-y-auto shadow-[0_24px_64px_-16px_rgba(16,36,58,0.32)]">
        {/* Selector 1: Executive Clean Brand Header */}
        <div className="px-6 pt-6 pb-5 border-b border-[#F1F5F9]">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#10243A] text-white flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h2 id="role-auth-title" className="text-lg font-bold tracking-tight text-[#10243A] leading-tight">
                  {tab === 'login'
                    ? t(lang, 'Sign in to PASHE ACHI', 'পাশে আছি পোর্টালে প্রবেশ')
                    : t(lang, 'Create your account', 'নতুন অ্যাকাউন্ট তৈরি করুন')}
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {t(
                    lang,
                    'Secure role-based disaster & relief access',
                    'দুর্যোগ ও ত্রাণ সেবার নিরাপদ প্রবেশাধিকার'
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t(lang, 'Close login modal', 'লগইন বন্ধ করুন')}
              className="p-2 -mr-1.5 -mt-1 rounded-lg text-[#94A3B8] hover:text-[#10243A] hover:bg-[#F8FAFC] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Clean Full-Width Segmented Mode Switcher */}
          <div className="mt-5 grid grid-cols-2 gap-1 p-1 bg-[#F1F5F9] rounded-xl">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                tab === 'login'
                  ? 'bg-white text-[#10243A] shadow-xs'
                  : 'text-[#64748B] hover:text-[#10243A]'
              }`}
            >
              {t(lang, 'Sign In', 'লগইন')}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
                setAdminHint(false);
                setEmail('');
                setPassword('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                tab === 'register'
                  ? 'bg-white text-[#10243A] shadow-xs'
                  : 'text-[#64748B] hover:text-[#10243A]'
              }`}
            >
              {t(lang, 'Create Account', 'নিবন্ধন')}
            </button>
          </div>
        </div>

        {/* Selector 2: Focused, Uncluttered Auth Body */}
        <div className="p-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          {tab === 'login' ? (
            <div className="space-y-5">
              {/* Primary Email & Password Form */}
              <form onSubmit={handleLogin} className="space-y-3.5">
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">
                    {t(lang, 'Email address', 'ইমেইল ঠিকানা')}
                  </span>
                  <div className="relative mt-1.5">
                    <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setAdminHint(false);
                      }}
                      placeholder="name@pasheachi.org.bd"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                  </div>
                </label>

                <label className="block">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#334155]">
                      {t(lang, 'Password', 'পাসওয়ার্ড')}
                    </span>
                    {adminHint && (
                      <span className="text-[11px] font-medium text-[#DC2626]">
                        {t(lang, 'Enter admin passcode', 'অ্যাডমিন পাসকোড দিন')}
                      </span>
                    )}
                  </div>
                  <div className="relative mt-1.5">
                    <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={passwordInputRef}
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-10 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? t(lang, 'Hide password', 'পাসওয়ার্ড লুকান')
                          : t(lang, 'Show password', 'পাসওয়ার্ড দেখুন')
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#94A3B8] hover:text-[#334155] rounded-md transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors shadow-xs disabled:opacity-60"
                >
                  <span>
                    {loading
                      ? t(lang, 'Signing in...', 'লগইন হচ্ছে...')
                      : t(lang, 'Continue', 'লগইন করুন')}
                  </span>
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>

              {/* First-Run Super Admin Passcode Setup (only shown when triggered & unclaimed) */}
              {showAdminClaim && adminStatus && !adminStatus.configuredViaEnv && !adminStatus.claimed && (
                <form
                  onSubmit={handleClaimAdmin}
                  className="p-4 rounded-xl bg-[#FEF2F2]/70 border border-[#FECACA] space-y-3"
                >
                  <div>
                    <p className="text-xs font-bold text-[#991B1B]">
                      {t(lang, 'First-Run Super Admin Setup', 'প্রথমবার সুপার অ্যাডমিন পাসকোড সেটআপ')}
                    </p>
                    <p className="text-[11px] text-[#7F1D1D] mt-0.5 leading-relaxed">
                      {t(
                        lang,
                        'Choose a passcode to activate Super Admin access. It is stored securely as a server hash.',
                        'সুপার অ্যাডমিন চালু করতে একটি পাসকোড নির্ধারণ করুন (সার্ভারে নিরাপদ হ্যাশ হিসেবে সংরক্ষিত থাকবে)।'
                      )}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      required
                      minLength={5}
                      value={claimPasscode}
                      onChange={(e) => setClaimPasscode(e.target.value)}
                      placeholder={t(lang, 'New passcode (min 5 chars)', 'নতুন পাসকোড (কমপক্ষে ৫ অক্ষর)')}
                      className="flex-1 px-3 py-2 text-sm bg-white border border-[#FCA5A5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#DC2626]/20"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg whitespace-nowrap disabled:opacity-60"
                    >
                      {t(lang, 'Activate & Sign In', 'চালু ও লগইন করুন')}
                    </button>
                  </div>
                </form>
              )}

              {/* Subtle Hairline Divider */}
              <div className="relative flex items-center">
                <div className="flex-1 border-t border-[#F1F5F9]" />
                <span className="px-3 text-[11px] font-medium text-[#94A3B8]">
                  {t(lang, 'or', 'অথবা')}
                </span>
                <div className="flex-1 border-t border-[#F1F5F9]" />
              </div>

              {/* Clean Google Sign-In Button */}
              <button
                type="button"
                onClick={() => onSignInGoogle()}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-[#1E293B] bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-xl transition-colors"
              >
                <GoogleGlyph />
                <span>{t(lang, 'Continue with Google', 'গুগল অ্যাকাউন্ট দিয়ে প্রবেশ')}</span>
              </button>

              {/* Clean Collapsible Quick Role Switcher (No raw password clutter) */}
              <div className="pt-2 border-t border-[#F1F5F9]">
                <button
                  type="button"
                  onClick={() => setShowQuickRoles((prev) => !prev)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-[#64748B] hover:text-[#10243A] py-1 transition-colors"
                >
                  <span>
                    {t(lang, 'Quick portal access by role', 'দ্রুত ভূমিকা নির্বাচন')}
                  </span>
                  {showQuickRoles ? (
                    <ChevronUp className="w-4 h-4 text-[#94A3B8]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#94A3B8]" />
                  )}
                </button>

                {showQuickRoles && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2.5">
                    {PORTAL_QUICK_ROLES.map((item) => {
                      const isCurrent = currentSession?.email === item.email;
                      return (
                        <button
                          key={item.role}
                          type="button"
                          disabled={loading}
                          onClick={() => {
                            setError(null);
                            if (item.role === 'super_admin') {
                              setEmail(item.email);
                              setPassword('');
                              if (adminStatus && !adminStatus.configuredViaEnv && !adminStatus.claimed) {
                                setShowAdminClaim(true);
                                setAdminHint(false);
                              } else {
                                setShowAdminClaim(false);
                                setAdminHint(true);
                                setTimeout(() => passwordInputRef.current?.focus(), 0);
                              }
                              return;
                            }
                            setShowAdminClaim(false);
                            setAdminHint(false);
                            setEmail(item.email);
                            setPassword(item.passcode);
                            void handleLogin(undefined, item.email, item.passcode);
                          }}
                          className={`group text-left p-3 rounded-xl border transition-all flex items-center gap-2.5 disabled:opacity-60 ${
                            isCurrent
                              ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                              : 'border-[#E2E8F0] hover:border-[#94A3B8] hover:bg-[#F8FAFC] bg-white'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${item.accentBg} ${item.accentText}`}
                          >
                            {item.icon}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-[#10243A] truncate">
                                {lang === 'bn' ? item.titleBn : item.titleEn}
                              </span>
                              {isCurrent && (
                                <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" aria-label="Active" />
                              )}
                            </div>
                            <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                              {item.role === 'super_admin' &&
                              adminStatus &&
                              !adminStatus.configuredViaEnv &&
                              !adminStatus.claimed
                                ? t(lang, 'Set first passcode', 'প্রথম পাসকোড সেট')
                                : lang === 'bn'
                                  ? item.scopeBn
                                  : item.scopeEn}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="space-y-4">
              {/* Clean Account Type Selector */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAccountType('citizen')}
                  className={`p-2.5 sm:p-3 rounded-xl border text-left transition-all flex items-center gap-2 sm:gap-2.5 ${
                    accountType === 'citizen'
                      ? 'border-[#2563EB] bg-[#EFF6FF]/60 text-[#10243A]'
                      : 'border-[#E2E8F0] hover:border-[#CBD5E1] text-[#475569]'
                  }`}
                >
                  <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{t(lang, 'Citizen', 'নাগরিক')}</p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {t(lang, 'Family aid', 'পারিবারিক সহায়তা')}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType('ngo')}
                  className={`p-2.5 sm:p-3 rounded-xl border text-left transition-all flex items-center gap-2 sm:gap-2.5 ${
                    accountType === 'ngo'
                      ? 'border-[#2563EB] bg-[#EFF6FF]/60 text-[#10243A]'
                      : 'border-[#E2E8F0] hover:border-[#CBD5E1] text-[#475569]'
                  }`}
                >
                  <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#F0FDF4] text-[#16A36A] flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{t(lang, 'NGO Partner', 'এনজিও সংস্থা')}</p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {t(lang, 'Relief partner', 'ত্রাণ সমন্বয়')}
                    </p>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">{t(lang, 'Full name', 'পূর্ণ নাম')} *</span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t(lang, 'e.g. Aminul Haque', 'যেমন: আমিনুল হক')}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">{t(lang, 'Mobile phone', 'মোবাইল নম্বর')}</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 font-mono-num"
                  />
                </label>
              </div>

              {accountType === 'ngo' && (
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">
                    {t(lang, 'Organization name', 'সংস্থার নাম')} *
                  </span>
                  <input
                    type="text"
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder={t(lang, 'e.g. Haor Community Aid Trust', 'যেমন: হাওর কমিউনিটি এইড ট্রাস্ট')}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                  />
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">{t(lang, 'Email address', 'ইমেইল')} *</span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">
                    {t(lang, 'Password (6+ chars)', 'পাসওয়ার্ড (৬+ অক্ষর)')} *
                  </span>
                  <div className="relative mt-1.5">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? t(lang, 'Hide password', 'পাসওয়ার্ড লুকান')
                          : t(lang, 'Show password', 'পাসওয়ার্ড দেখুন')
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#94A3B8] hover:text-[#334155] rounded-md"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <label className={`block ${accountType === 'citizen' ? 'sm:col-span-5' : 'sm:col-span-6'}`}>
                  <span className="text-xs font-semibold text-[#334155]">{t(lang, 'District', 'জেলা')}</span>
                  <select
                    value={districtId}
                    onChange={(e) => setDistrictId(e.target.value)}
                    className="mt-1.5 w-full px-3 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                  >
                    {regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {lang === 'bn' ? r.nameBn : r.nameEn}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={`block ${accountType === 'citizen' ? 'sm:col-span-4' : 'sm:col-span-6'}`}>
                  <span className="text-xs font-semibold text-[#334155]">{t(lang, 'Upazila', 'উপজেলা')}</span>
                  <input
                    type="text"
                    value={upazila}
                    onChange={(e) => setUpazila(e.target.value)}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                  />
                </label>
                {accountType === 'citizen' && (
                  <label className="block sm:col-span-3">
                    <span className="text-xs font-semibold text-[#334155]">{t(lang, 'Family', 'সদস্য')}</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={familySize}
                      onChange={(e) => setFamilySize(Number(e.target.value) || 1)}
                      className="mt-1.5 w-full px-3 py-2.5 text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 font-mono-num"
                    />
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors shadow-xs disabled:opacity-60"
              >
                <span>
                  {loading
                    ? t(lang, 'Creating account...', 'অ্যাকাউন্ট তৈরি হচ্ছে...')
                    : t(lang, 'Create Account & Sign In', 'অ্যাকাউন্ট তৈরি ও লগইন করুন')}
                </span>
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
