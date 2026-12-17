import React from 'react';
import {
  ArrowRight,
  Box,
  Cpu,
  Database,
  FileCheck2,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useRecyTrace } from '../../context/RecyTraceContext';
import { HERO_LAB_IMAGE } from '../../data/seedData';
import { formatInr } from '../../lib/valuation';

export type TopSection = 'landing' | 'marketplace' | 'pcblab' | 'verify' | 'stats' | 'workspace';

interface LandingViewProps {
  onNavigate: (section: TopSection, subtab?: string) => void;
  onOpenAuth: (mode?: 'signin' | 'register') => void;
  onVerifyPcb: (pcbId: string) => void;
}

export function LandingView({ onNavigate, onOpenAuth, onVerifyPcb }: LandingViewProps) {
  const {
    currentUser,
    listings,
    protectedExports,
    evidenceRecords,
    investigations,
    users,
  } = useRecyTrace();

  const activeListings = listings.filter(
    (l) => l.visibility === 'public' && (l.status === 'available' || l.status === 'reserved')
  );
  const totalInventoryValue = activeListings.reduce(
    (sum, l) => sum + l.askingPrice * l.quantity,
    0
  );
  const totalUnits = activeListings.reduce((sum, l) => sum + l.quantity, 0);
  const verifiedDealers = users.filter((u) => u.role === 'seller' && u.verifiedDealer).length;
  const featured = activeListings.slice(0, 3);

  const openWorkspaceOrAuth = () => {
    if (!currentUser) {
      onOpenAuth('register');
      return;
    }
    onNavigate('workspace');
  };

  return (
    <div className="max-w-[1380px] mx-auto px-6 py-10 space-y-14">
      {/* Hero Split — Balanced 2-column with items-stretch */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between bg-[#0F172A] border border-slate-800/90 rounded-xl p-8 lg:p-10">
          <div className="space-y-6">
            <p className="text-xs font-medium text-amber-400 tracking-wide">
              E-Waste Marketplace · PCB Digital Forensics · Canary Data Protection
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-slate-50 leading-[1.12]">
              Smart E-Waste Management System with Data Protection, Leakage Detection and Digital Forensics
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              RecyTrace unites optical PCB component valuation, an interactive 3D inspection laboratory, cryptographic SHA-256 evidence registration with QR verification, and multi-channel canary attribution for sensitive commercial spreadsheets.
            </p>
          </div>

          <div className="pt-8 mt-8 border-t border-slate-800/80 flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={() => onNavigate('pcblab', 'analyzer')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Cpu className="w-4 h-4" />
              Analyze PCB Image
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pcblab', '3dlab')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-700 text-slate-100 font-medium text-sm hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0"
            >
              <Box className="w-4 h-4 text-amber-400" />
              3D PCB Lab
            </button>
            <button
              type="button"
              onClick={() => onNavigate('verify')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-800/70 text-emerald-300 font-medium text-sm hover:bg-emerald-950/40 transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4" />
              Verify PCB QR
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-800 bg-[#0F172A] min-h-[340px]">
          <img
            src={HERO_LAB_IMAGE}
            alt="Enterprise multi-layer PCB specimen on optical inspection workbench"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090E1A]/95 via-[#090E1A]/35 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-amber-400">
                Optical Inspection · 3D Lab · Forensic SHA-256 Ledger
              </p>
              <p className="text-sm font-medium text-slate-100 mt-1">
                12 documented component classes · Firebase Storage evidence · Hash-chained audit log
              </p>
            </div>
            <div className="text-left sm:text-right shrink-0">
              <p className="text-xs text-slate-400">Live Lots Indexed</p>
              <p className="text-lg font-mono font-semibold text-emerald-400 tabular-nums">
                {activeListings.length} active
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Live KPI Strip */}
      <section aria-label="Live Platform Metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Active Marketplace Lots</p>
          <p className="text-2xl font-mono font-semibold text-slate-50 mt-2 tabular-nums">
            {activeListings.length}
          </p>
          <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            {totalUnits.toLocaleString('en-IN')} PCB units listed
          </p>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Listed Inventory Value</p>
          <p className="text-2xl font-mono font-semibold text-emerald-400 mt-2 tabular-nums">
            {formatInr(totalInventoryValue)}
          </p>
          <p className="text-xs text-slate-400 mt-1">Calculated live from Firestore records</p>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Forensic Evidence & Exports</p>
          <p className="text-2xl font-mono font-semibold text-slate-50 mt-2 tabular-nums">
            {evidenceRecords.length} / {protectedExports.length}
          </p>
          <p className="text-xs text-slate-400 mt-1">SHA-256 files & canary CSV exports</p>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Verified Dealers / Cases</p>
          <p className="text-2xl font-mono font-semibold text-amber-400 mt-2 tabular-nums">
            {verifiedDealers} / {investigations.length}
          </p>
          <p className="text-xs text-slate-400 mt-1">Real Firestore accounts & reviews</p>
        </div>
      </section>

      {/* Role-Based Architecture Cards (No frontend impersonation) */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-2xl font-semibold text-slate-50">
              Authenticated Role-Based Workspaces
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Every user signs in with a verified Firebase account and accesses portals strictly authorized by their Firestore role.
            </p>
          </div>
          {!currentUser && (
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap"
            >
              Register Buyer or Seller Account
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <Store className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-semibold text-slate-100">Seller / E-Waste Dealer</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Upload real PCB photographs to Firebase Storage, generate unique PCB IDs and QR codes, register SHA-256 evidence, and export canary-watermarked CSVs.
              </p>
            </div>
            <button
              type="button"
              onClick={openWorkspaceOrAuth}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap"
            >
              {currentUser?.role === 'seller' ? 'Open Seller Portal' : 'Sign In as Seller'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <FileCheck2 className="w-5 h-5 text-emerald-400" />
              <h3 className="text-base font-semibold text-slate-100">Buyer / Recycler</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Filter live dealer lots, verify PCB QR integrity hashes, submit bulk quotations or purchase requests, and settle atomic stock-locked orders.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('marketplace')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
            >
              Browse Live Marketplace
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <ShieldAlert className="w-5 h-5 text-sky-400" />
              <h3 className="text-base font-semibold text-slate-100">Security & Forensics</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Investigate tampered CSV leaks via 4-channel canary attribution, verify SHA-256 evidence records, and validate the tamper-evident audit hash chain.
              </p>
            </div>
            <button
              type="button"
              onClick={() => (currentUser ? onNavigate('workspace') : onNavigate('verify'))}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap"
            >
              {currentUser ? 'Open Authorized Workspace' : 'Open Public QR Verifier'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <Database className="w-5 h-5 text-slate-300" />
              <h3 className="text-base font-semibold text-slate-100">Platform Governance</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Verify CPCB dealer registrations, moderate live listings, review orders and forensic verifications, and export compliance audit reports.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stats')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
            >
              View India E-Waste Data
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Featured Active PCB Listings — Real Firestore Only (Clean Empty State when 0) */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-2xl font-semibold text-slate-50">Live Marketplace PCB Lots</h2>
            <p className="text-sm text-slate-400 mt-1">
              Real listings published to Firestore by registered sellers. Zero mock records are injected into production.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('marketplace')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap"
          >
            Open Marketplace ({activeListings.length})
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {featured.length === 0 ? (
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-10 text-center space-y-3">
            <Store className="w-7 h-7 text-slate-500 mx-auto" />
            <h3 className="text-base font-semibold text-slate-100">
              No live PCB listings published yet
            </h3>
            <p className="text-sm text-slate-400 max-w-lg mx-auto">
              RecyTrace displays only real listings persisted in Firestore by registered sellers. Sign in as a seller to upload PCB photos, run optical valuation, and publish the first lot.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => (currentUser ? onNavigate('pcblab', 'analyzer') : onOpenAuth('register'))}
                className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors"
              >
                {currentUser ? 'Analyze & Publish First Lot' : 'Create Seller Account'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pcblab', '3dlab')}
                className="px-4 py-2 rounded-lg border border-slate-700 text-slate-200 text-xs font-medium hover:bg-slate-800 transition-colors"
              >
                Explore 3D PCB Laboratory
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {featured.map((item) => (
              <article
                key={item.id}
                className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-900 overflow-hidden border-b border-slate-800">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400 font-mono">
                      <span>{item.pcbId}</span>
                      <span className="truncate">{item.condition}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-100 leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {item.sellerName}
                      {item.sellerVerified && (
                        <span className="text-emerald-400 ml-1.5 inline-flex items-center gap-1">
                          · Verified Dealer
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-400">Asking Price</p>
                      <p className="text-lg font-mono font-semibold text-slate-50 tabular-nums">
                        {formatInr(item.askingPrice)}
                        <span className="text-xs font-normal text-slate-400"> / unit</span>
                      </p>
                      <p className="text-xs font-mono text-slate-400 tabular-nums">
                        Est. {formatInr(item.estimatedMin)}–{formatInr(item.estimatedMax)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onVerifyPcb(item.pcbId)}
                        className="px-2.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-emerald-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        Verify QR
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('marketplace')}
                        className="px-3 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Security Architecture Callout */}
      <section className="bg-[#0F172A] border border-slate-800 rounded-xl p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-medium">
            <ShieldCheck className="w-4 h-4" />
            <span>Dual Forensic Architecture: Evidence Integrity + Canary Attribution</span>
          </div>
          <h2 className="text-xl font-semibold text-slate-50">
            Cryptographic file integrity for PCB evidence, multi-channel canaries for CSVs
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Original PCB photographs and supporting documents are stored untouched in private Firebase Storage with server-computed SHA-256 digests and tamper-evident audit chains. Meanwhile, commercial CSV exports carry four resilient canary channels so investigators can trace leaked or edited copies even after SHA-256 changes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('verify')}
            className="px-4 py-2.5 rounded-lg bg-slate-800 text-slate-100 text-sm font-medium hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            Verify PCB Evidence
          </button>
          <button
            type="button"
            onClick={() => onNavigate('stats')}
            className="px-4 py-2.5 rounded-lg border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-800/70 transition-colors whitespace-nowrap"
          >
            India E-Waste Statistics
          </button>
        </div>
      </section>
    </div>
  );
}
