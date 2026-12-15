import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bookmark,
  Box,
  Cpu,
  FileKey2,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Package,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal, OnboardingAndVerificationGate } from './components/AuthModal';
import { RecyTraceProvider, useRecyTrace } from './context/RecyTraceContext';
import { LandingView, type TopSection } from './components/views/LandingView';
import { MarketplaceView } from './components/views/MarketplaceView';
import { PcbAnalyzerView } from './components/views/PcbAnalyzerView';
import { Pcb3dLabView } from './components/views/Pcb3dLabView';
import { PublicVerifyView } from './components/views/PublicVerifyView';
import { EwasteStatsView } from './components/views/EwasteStatsView';
import { SellerPortalView, type SellerTab } from './components/views/SellerPortalView';
import { BuyerPortalView, type BuyerTab } from './components/views/BuyerPortalView';
import { SecurityCenterView, type SecurityTab } from './components/views/SecurityCenterView';
import { AdminConsoleView, type AdminTab } from './components/views/AdminConsoleView';

function readVerifyParamFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('verify') || '').trim().toUpperCase();
}

function RecyTraceShell() {
  const {
    firebaseUser,
    currentUser,
    isAdmin,
    isSecurityAdmin,
    notifications,
    bootstrapAdminRole,
    signOutUser,
    notices,
    dismissNotice,
  } = useRecyTrace();

  const initialVerify = readVerifyParamFromUrl();
  const [section, setSection] = useState<TopSection>(initialVerify ? 'verify' : 'landing');
  const [verifyPcbId, setVerifyPcbId] = useState<string>(initialVerify);
  const [pcbLabMode, setPcbLabMode] = useState<'analyzer' | '3dlab'>('analyzer');

  // Protected workspace tabs — strictly scoped to currentUser.role
  const [sellerTab, setSellerTab] = useState<SellerTab>('dashboard');
  const [buyerTab, setBuyerTab] = useState<BuyerTab>('saved');
  const [securityTab, setSecurityTab] = useState<SecurityTab>('forensics');
  const [adminTab, setAdminTab] = useState<AdminTab>('analytics');
  // Platform admins may inspect Security Center or Admin Console without role impersonation
  const [adminWorkspacePane, setAdminWorkspacePane] = useState<'admin' | 'security'>('admin');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'register' | 'reset'>('signin');

  // Protected Admin Provisioning drawer (server-verified bootstrap)
  const [showAdminProvision, setShowAdminProvision] = useState(false);
  const [provisionSecret, setProvisionSecret] = useState('');
  const [provisioningAdmin, setProvisioningAdmin] = useState(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);

  const [prefilledLeak, setPrefilledLeak] = useState<{
    exportCode: string;
    csvContent: string;
  } | null>(null);

  useEffect(() => {
    const onPopState = () => {
      const id = readVerifyParamFromUrl();
      if (id) {
        setVerifyPcbId(id);
        setSection('verify');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openAuthModal = (mode: 'signin' | 'register' | 'reset' = 'signin') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  const handleNavigate = (nextSection: TopSection, subtab?: string) => {
    setSection(nextSection);
    setMobileMenuOpen(false);
    if (nextSection === 'pcblab' && (subtab === 'analyzer' || subtab === '3dlab')) {
      setPcbLabMode(subtab);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenVerifyPcb = (pcbId: string) => {
    const cleaned = pcbId.trim().toUpperCase();
    setVerifyPcbId(cleaned);
    setSection('verify');
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined' && cleaned) {
      const nextUrl = `${window.location.pathname}?verify=${encodeURIComponent(cleaned)}`;
      window.history.replaceState({}, '', nextUrl);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTestLeakInSecurity = (exportCode: string, csvContent: string) => {
    if (!isSecurityAdmin) return;
    setPrefilledLeak({ exportCode, csvContent });
    setAdminWorkspacePane('security');
    setSecurityTab('investigations');
    setSection('workspace');
  };

  const handleAdminProvisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProvisionError(null);
    setProvisioningAdmin(true);
    try {
      await bootstrapAdminRole(provisionSecret.trim() || undefined);
      setProvisionSecret('');
      setShowAdminProvision(false);
    } catch (err) {
      setProvisionError(err instanceof Error ? err.message : 'Admin provisioning denied.');
    } finally {
      setProvisioningAdmin(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const navItems: Array<{ id: TopSection; label: string }> = [
    { id: 'landing', label: 'Overview' },
    { id: 'marketplace', label: 'Marketplace' },
    { id: 'pcblab', label: 'PCB Lab' },
    { id: 'verify', label: 'Verify QR' },
    { id: 'workspace', label: 'Workspace' },
  ];

  const roleLabel =
    currentUser?.role === 'platform_admin'
      ? 'Platform Admin'
      : currentUser?.role === 'security_admin'
        ? 'Security Admin'
        : currentUser?.role === 'seller'
          ? 'Seller / Dealer'
          : currentUser?.role === 'buyer'
            ? 'Buyer / Recycler'
            : 'Guest';

  return (
    <div className="min-h-screen bg-[#090E1A] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#090E1A]/95 border-b border-slate-800/90">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              handleNavigate('landing');
            }}
            className="text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          >
            RecyTrace
          </a>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
            {navItems.map((item) => {
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                    isActive
                      ? 'text-slate-50 border-amber-400'
                      : 'text-slate-400 border-transparent hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {firebaseUser ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="max-w-[140px] truncate">
                  {currentUser?.displayName || firebaseUser.displayName || 'Sign Out'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg border border-slate-800 text-slate-300"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-800 bg-[#0F172A] px-6 py-4 flex flex-col gap-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`text-left py-2 text-sm font-medium ${
                  section === item.id ? 'text-amber-400' : 'text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Email Verification Banner & New-Account Buyer/Seller Onboarding Gate */}
      <OnboardingAndVerificationGate />

      {/* Main Content Viewport */}
      <main className="flex-1">
        {section === 'landing' && (
          <LandingView
            onNavigate={handleNavigate}
            onOpenAuth={openAuthModal}
            onVerifyPcb={handleOpenVerifyPcb}
          />
        )}

        {section === 'marketplace' && (
          <MarketplaceView
            onOpenAuth={openAuthModal}
            onVerifyPcb={handleOpenVerifyPcb}
            onOpenAnalyzer={() => handleNavigate('pcblab', 'analyzer')}
          />
        )}

        {section === 'pcblab' && (
          <div className="max-w-[1380px] mx-auto px-6 py-6 space-y-6">
            {/* Clean separation between 2D Optical Analyzer & Interactive 3D PCB Lab */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPcbLabMode('analyzer')}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium transition-colors ${
                    pcbLabMode === 'analyzer'
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Cpu className="w-4 h-4" />
                  2D Optical Analyzer & Valuation
                </button>
                <button
                  type="button"
                  onClick={() => setPcbLabMode('3dlab')}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium transition-colors ${
                    pcbLabMode === '3dlab'
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Box className="w-4 h-4" />
                  Interactive 3D PCB Laboratory
                </button>
              </div>
              <span className="text-xs text-slate-400">
                {pcbLabMode === 'analyzer'
                  ? 'Gemini Vision component detection + Firebase Storage uploads'
                  : 'Real-time Three.js WebGL board inspection + exploded view'}
              </span>
            </div>

            {pcbLabMode === 'analyzer' ? (
              <PcbAnalyzerView
                onOpenAuth={openAuthModal}
                onVerifyPcb={handleOpenVerifyPcb}
              />
            ) : (
              <Pcb3dLabView />
            )}
          </div>
        )}

        {section === 'verify' && (
          <PublicVerifyView
            initialPcbId={verifyPcbId}
            onOpen3dLab={() => handleNavigate('pcblab', '3dlab')}
          />
        )}

        {section === 'stats' && <EwasteStatsView />}

        {section === 'workspace' && (
          <div className="max-w-[1440px] mx-auto px-6 py-6">
            {!currentUser ? (
              /* Protected Dashboard Gate — Zero Role Impersonation */
              <div className="max-w-xl mx-auto my-12 bg-[#0F172A] border border-slate-800 rounded-xl p-8 text-center space-y-5">
                <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6 text-amber-400" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-xl font-bold text-slate-50">
                    Protected Role Workspace
                  </h1>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Sign in with your Firebase account to access your authorized Buyer, Seller, Security Forensics, or Administrator portal. Frontend role switching is disabled in production.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => openAuthModal('signin')}
                    className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal('register')}
                    className="px-5 py-2.5 rounded-lg border border-slate-700 text-slate-200 font-medium text-sm hover:bg-slate-800 transition-colors"
                  >
                    Create Buyer / Seller Account
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Authenticated Workspace Sidebar */}
                <aside className="lg:col-span-3 xl:col-span-2 bg-[#0F172A] border border-slate-800 rounded-xl p-4 space-y-5 lg:sticky lg:top-22">
                  <div className="space-y-1 pb-4 border-b border-slate-800">
                    <p className="text-[11px] font-mono text-amber-400 uppercase">{roleLabel}</p>
                    <p className="text-sm font-semibold text-slate-100 truncate">
                      {currentUser.displayName}
                    </p>
                    <p className="text-xs text-slate-400 truncate">{currentUser.organization}</p>
                  </div>

                  {/* Platform Admins can switch between Admin Console & Security Forensics */}
                  {currentUser.role === 'platform_admin' && (
                    <div className="flex p-1 bg-[#090E1A] border border-slate-800 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => setAdminWorkspacePane('admin')}
                        className={`flex-1 py-1.5 rounded font-medium ${
                          adminWorkspacePane === 'admin'
                            ? 'bg-slate-800 text-slate-50'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Admin
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminWorkspacePane('security')}
                        className={`flex-1 py-1.5 rounded font-medium ${
                          adminWorkspacePane === 'security'
                            ? 'bg-slate-800 text-slate-50'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Security
                      </button>
                    </div>
                  )}

                  {/* Strictly Role-Authorized Navigation */}
                  <nav aria-label="Workspace modules" className="space-y-1">
                    {currentUser.role === 'seller' && (
                      <>
                        <SidebarButton
                          active={sellerTab === 'dashboard'}
                          onClick={() => setSellerTab('dashboard')}
                          icon={<LayoutDashboard className="w-4 h-4" />}
                          label="Dashboard"
                        />
                        <SidebarButton
                          active={sellerTab === 'inventory'}
                          onClick={() => setSellerTab('inventory')}
                          icon={<Package className="w-4 h-4" />}
                          label="My Inventory"
                        />
                        <SidebarButton
                          active={sellerTab === 'quotations'}
                          onClick={() => setSellerTab('quotations')}
                          icon={<FileSpreadsheet className="w-4 h-4" />}
                          label="Quotations & Sales"
                        />
                        <SidebarButton
                          active={sellerTab === 'exports'}
                          onClick={() => setSellerTab('exports')}
                          icon={<KeyRound className="w-4 h-4" />}
                          label="Protected Exports"
                        />
                        <SidebarButton
                          active={sellerTab === 'notifications'}
                          onClick={() => setSellerTab('notifications')}
                          icon={<Bell className="w-4 h-4" />}
                          label={`Notifications (${unreadCount})`}
                        />
                      </>
                    )}

                    {currentUser.role === 'buyer' && (
                      <>
                        <SidebarButton
                          active={buyerTab === 'saved'}
                          onClick={() => setBuyerTab('saved')}
                          icon={<Bookmark className="w-4 h-4" />}
                          label="Saved Listings"
                        />
                        <SidebarButton
                          active={buyerTab === 'quotations'}
                          onClick={() => setBuyerTab('quotations')}
                          icon={<FileSpreadsheet className="w-4 h-4" />}
                          label="My Quotations"
                        />
                        <SidebarButton
                          active={buyerTab === 'orders'}
                          onClick={() => setBuyerTab('orders')}
                          icon={<ShoppingBag className="w-4 h-4" />}
                          label="Order History"
                        />
                        <SidebarButton
                          active={buyerTab === 'notifications'}
                          onClick={() => setBuyerTab('notifications')}
                          icon={<Bell className="w-4 h-4" />}
                          label={`Notifications (${unreadCount})`}
                        />
                      </>
                    )}

                    {(currentUser.role === 'security_admin' ||
                      (currentUser.role === 'platform_admin' &&
                        adminWorkspacePane === 'security')) && (
                      <>
                        <SidebarButton
                          active={securityTab === 'forensics'}
                          onClick={() => setSecurityTab('forensics')}
                          icon={<FileKey2 className="w-4 h-4" />}
                          label="PCB Forensics"
                        />
                        <SidebarButton
                          active={securityTab === 'investigations'}
                          onClick={() => setSecurityTab('investigations')}
                          icon={<ShieldAlert className="w-4 h-4" />}
                          label="Leak Investigation"
                        />
                        <SidebarButton
                          active={securityTab === 'distributions'}
                          onClick={() => setSecurityTab('distributions')}
                          icon={<KeyRound className="w-4 h-4" />}
                          label="Protected Exports"
                        />
                        <SidebarButton
                          active={securityTab === 'audit'}
                          onClick={() => setSecurityTab('audit')}
                          icon={<ScrollText className="w-4 h-4" />}
                          label="Audit Chain"
                        />
                      </>
                    )}

                    {currentUser.role === 'platform_admin' && adminWorkspacePane === 'admin' && (
                      <>
                        <SidebarButton
                          active={adminTab === 'analytics'}
                          onClick={() => setAdminTab('analytics')}
                          icon={<BarChart3 className="w-4 h-4" />}
                          label="Analytics"
                        />
                        <SidebarButton
                          active={adminTab === 'dealers'}
                          onClick={() => setAdminTab('dealers')}
                          icon={<Users className="w-4 h-4" />}
                          label="Users & Dealers"
                        />
                        <SidebarButton
                          active={adminTab === 'moderation'}
                          onClick={() => setAdminTab('moderation')}
                          icon={<ShieldCheck className="w-4 h-4" />}
                          label="Moderation"
                        />
                        <SidebarButton
                          active={adminTab === 'orders'}
                          onClick={() => setAdminTab('orders')}
                          icon={<ShoppingBag className="w-4 h-4" />}
                          label="Orders"
                        />
                        <SidebarButton
                          active={adminTab === 'forensics'}
                          onClick={() => setAdminTab('forensics')}
                          icon={<FileKey2 className="w-4 h-4" />}
                          label="Forensics"
                        />
                        <SidebarButton
                          active={adminTab === 'settings'}
                          onClick={() => setAdminTab('settings')}
                          icon={<Settings className="w-4 h-4" />}
                          label="Settings"
                        />
                      </>
                    )}
                  </nav>

                  {/* Protected Admin Provisioning Mechanism for Authorized Operators */}
                  {!isAdmin && (
                    <div className="pt-4 border-t border-slate-800 space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowAdminProvision((v) => !v)}
                        className="text-[11px] text-slate-400 hover:text-amber-300 transition-colors"
                      >
                        Administrator Provisioning
                      </button>
                      {showAdminProvision && (
                        <form onSubmit={handleAdminProvisionSubmit} className="space-y-2 pt-1">
                          <input
                            type="password"
                            value={provisionSecret}
                            onChange={(e) => setProvisionSecret(e.target.value)}
                            placeholder="Provision secret (if set)"
                            className="w-full px-2.5 py-1.5 rounded bg-[#090E1A] border border-slate-700 text-xs text-slate-100"
                          />
                          {provisionError && (
                            <p className="text-[11px] text-rose-400">{provisionError}</p>
                          )}
                          <button
                            type="submit"
                            disabled={provisioningAdmin}
                            className="w-full py-1.5 rounded bg-slate-800 text-xs text-slate-100 hover:bg-slate-700 disabled:opacity-50"
                          >
                            {provisioningAdmin ? 'Verifying...' : 'Authorize Admin'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </aside>

                {/* Active Workspace Content */}
                <div className="lg:col-span-9 xl:col-span-10 min-w-0">
                  {currentUser.role === 'seller' && (
                    <SellerPortalView
                      activeTab={sellerTab}
                      onTabChange={setSellerTab}
                      onOpenAnalyzer={() => handleNavigate('pcblab', 'analyzer')}
                      onVerifyPcb={handleOpenVerifyPcb}
                    />
                  )}
                  {currentUser.role === 'buyer' && (
                    <BuyerPortalView
                      activeTab={buyerTab}
                      onTabChange={setBuyerTab}
                      onBrowseMarketplace={() => handleNavigate('marketplace')}
                      onVerifyPcb={handleOpenVerifyPcb}
                    />
                  )}
                  {currentUser.role === 'security_admin' && (
                    <SecurityCenterView
                      activeTab={securityTab}
                      onTabChange={setSecurityTab}
                      prefilledLeak={prefilledLeak}
                      onClearPrefilledLeak={() => setPrefilledLeak(null)}
                    />
                  )}
                  {currentUser.role === 'platform_admin' &&
                    (adminWorkspacePane === 'admin' ? (
                      <AdminConsoleView activeTab={adminTab} onTabChange={setAdminTab} />
                    ) : (
                      <SecurityCenterView
                        activeTab={securityTab}
                        onTabChange={setSecurityTab}
                        prefilledLeak={prefilledLeak}
                        onClearPrefilledLeak={() => setPrefilledLeak(null)}
                      />
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-800/80 mt-12">
        <div className="max-w-[1380px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            RecyTrace · PCB Marketplace, 3D Inspection, Digital Forensics & Canary Data Protection
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavigate('stats')}
              className="hover:text-slate-300 transition-colors"
            >
              CPCB & OGD India Data
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('verify')}
              className="hover:text-slate-300 transition-colors"
            >
              Public QR Verification
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('pcblab', '3dlab')}
              className="hover:text-slate-300 transition-colors"
            >
              3D PCB Lab
            </button>
          </div>
        </div>
      </footer>

      {/* Authentication Modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authModalMode}
      />

      {/* Live Toast Notifications */}
      {notices.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:w-full sm:max-w-sm z-50 flex flex-col gap-2 pointer-events-none"
        >
          {notices.map((n) => (
            <div
              key={n.id}
              className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-lg border text-xs shadow-lg ${
                n.tone === 'success'
                  ? 'bg-[#0F172A] border-emerald-700/70 text-emerald-200'
                  : n.tone === 'warning'
                    ? 'bg-[#0F172A] border-amber-700/70 text-amber-200'
                    : 'bg-[#0F172A] border-slate-700 text-slate-200'
              }`}
            >
              <span>{n.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissNotice(n.id)}
                className="text-slate-400 hover:text-slate-100 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SidebarButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
        active
          ? 'bg-slate-800 text-slate-50'
          : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RecyTraceProvider>
        <RecyTraceShell />
      </RecyTraceProvider>
    </ErrorBoundary>
  );
}
