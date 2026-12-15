import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useRecyTrace } from '../../context/RecyTraceContext';
import { verifyAuditChain, type AuditChainVerificationReport } from '../../lib/auditChain';
import { formatInr } from '../../lib/valuation';
import type { CanaryChannel, ListingStatus, UserRole } from '../../types/recytrace';

export type AdminTab =
  | 'analytics'
  | 'dealers'
  | 'moderation'
  | 'orders'
  | 'forensics'
  | 'settings';

interface AdminConsoleViewProps {
  activeTab: AdminTab;
  onTabChange: (tab: AdminTab) => void;
}

function downloadJsonReport(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminConsoleView({ activeTab, onTabChange }: AdminConsoleViewProps) {
  const {
    users,
    listings,
    quotations,
    transactions,
    evidenceRecords,
    verificationRecords,
    protectedExports,
    investigations,
    auditLogs,
    platformConfig,
    verifyDealerAccount,
    updateUserRole,
    moderateListingStatus,
    updatePlatformConfig,
  } = useRecyTrace();

  const [newCategory, setNewCategory] = useState('');
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [chainResult, setChainResult] = useState<AuditChainVerificationReport | null>(null);

  // Live Firestore-Calculated Analytics
  const dealers = users.filter((u) => u.role === 'seller');
  const verifiedDealers = dealers.filter((u) => u.verifiedDealer);
  const activeListings = listings.filter(
    (l) => l.status === 'available' || l.status === 'reserved'
  );
  const totalPcbUnits = activeListings.reduce((sum, l) => sum + l.quantity, 0);
  const totalEstimatedInventoryValue = activeListings.reduce(
    (sum, l) => sum + Math.round(((l.estimatedMin + l.estimatedMax) / 2) * l.quantity),
    0
  );
  const totalSettledVolume = transactions.reduce((sum, t) => sum + t.totalAmount, 0);
  const openSecurityIncidents = investigations.filter(
    (i) => i.status === 'open' || i.status === 'under_investigation'
  ).length;

  const categoryChartData = useMemo(() => {
    const map = new Map<string, { category: string; units: number; valueThousands: number }>();
    for (const l of listings) {
      const shortCat = l.category.split('/')[0].trim();
      const prev = map.get(shortCat) ?? { category: shortCat, units: 0, valueThousands: 0 };
      prev.units += l.quantity;
      prev.valueThousands = Number(
        (prev.valueThousands + (l.askingPrice * l.quantity) / 1000).toFixed(1)
      );
      map.set(shortCat, prev);
    }
    return Array.from(map.values());
  }, [listings]);

  const handleToggleDefaultChannel = (channel: CanaryChannel) => {
    const current = platformConfig.enabledChannels;
    const next = current.includes(channel)
      ? current.length > 1
        ? current.filter((c) => c !== channel)
        : current
      : [...current, channel];
    void updatePlatformConfig({ enabledChannels: next });
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategory.trim();
    if (trimmed.length < 3) return;
    if (platformConfig.categories.includes(trimmed)) return;
    void updatePlatformConfig({ categories: [...platformConfig.categories, trimmed] });
    setNewCategory('');
  };

  const handleExportGovernanceReport = () => {
    downloadJsonReport(`recytrace_governance_report_${Date.now()}.json`, {
      exportedAt: new Date().toISOString(),
      summary: {
        users: users.length,
        verifiedDealers: verifiedDealers.length,
        listings: listings.length,
        quotations: quotations.length,
        transactions: transactions.length,
        settledVolumeInr: totalSettledVolume,
        evidenceRecords: evidenceRecords.length,
        verificationRecords: verificationRecords.length,
        protectedExports: protectedExports.length,
        investigations: investigations.length,
        auditLogs: auditLogs.length,
      },
      auditChainCheck: chainResult,
      transactions,
      evidenceRecords,
      verificationRecords,
      auditLogs: auditLogs.slice(0, 100),
    });
  };

  const handleVerifyChain = () => {
    setVerifyingChain(true);
    try {
      setChainResult(verifyAuditChain(auditLogs));
    } finally {
      setVerifyingChain(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs text-slate-400 font-medium">
            Platform Administrator Console · Live Firestore Governance
          </p>
          <h1 className="text-2xl font-bold text-slate-50 mt-0.5">
            {activeTab === 'analytics' && 'Platform & Security Analytics'}
            {activeTab === 'dealers' && 'Users, Roles & Dealer Verification'}
            {activeTab === 'moderation' && 'Marketplace Listing Moderation'}
            {activeTab === 'orders' && 'Quotations & Transactions Oversight'}
            {activeTab === 'forensics' && 'Forensic Evidence & Audit Chain Oversight'}
            {activeTab === 'settings' && 'Platform Policies & Category Catalog'}
          </h1>
        </div>
        <button
          type="button"
          onClick={handleExportGovernanceReport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Export Governance JSON
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg w-fit">
        {(
          [
            ['analytics', 'Analytics'],
            ['dealers', `Users (${users.length})`],
            ['moderation', `Listings (${listings.length})`],
            ['orders', `Orders (${transactions.length})`],
            ['forensics', `Forensics (${evidenceRecords.length})`],
            ['settings', 'Settings'],
          ] as Array<[AdminTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onTabChange(id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === id
                ? 'bg-slate-800 text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: LIVE PLATFORM ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Registered Accounts</p>
              <p className="text-2xl font-mono font-semibold text-slate-50 mt-2 tabular-nums">
                {users.length}
              </p>
              <p className="text-xs text-emerald-400 mt-1 font-mono tabular-nums">
                {verifiedDealers.length} / {dealers.length} sellers verified
              </p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Active Lots / Units</p>
              <p className="text-2xl font-mono font-semibold text-slate-50 mt-2 tabular-nums">
                {activeListings.length}
              </p>
              <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                {totalPcbUnits.toLocaleString('en-IN')} boards · Est. {formatInr(totalEstimatedInventoryValue)}
              </p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Settled Volume</p>
              <p className="text-2xl font-mono font-semibold text-emerald-400 mt-2 tabular-nums">
                {formatInr(totalSettledVolume)}
              </p>
              <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                {transactions.length} orders · {quotations.length} quotes
              </p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Forensics & Security</p>
              <p className="text-2xl font-mono font-semibold text-amber-400 mt-2 tabular-nums">
                {evidenceRecords.length} sealed
              </p>
              <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                {verificationRecords.length} checks · {protectedExports.length} exports · {openSecurityIncidents} open cases
              </p>
            </div>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Listed Inventory Value by PCB Category (₹ Thousands)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Aggregated live from Firestore marketplace listings
              </p>
            </div>
            {categoryChartData.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-400">
                No listings available yet to chart.
              </p>
            ) : (
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={categoryChartData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                    <XAxis dataKey="category" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={(v) => `₹${v}k`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#090E1A',
                        borderColor: '#1E293B',
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                      formatter={(val: unknown) => [`₹${val}k`, 'Listed Value']}
                    />
                    <Bar
                      dataKey="valueThousands"
                      name="Listed Value (₹k)"
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DEALER VERIFICATION & USERS */}
      {activeTab === 'dealers' && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h2 className="text-base font-semibold text-slate-100">
              Registered Firestore Accounts & Role Governance
            </h2>
          </div>
          {users.length === 0 ? (
            <p className="p-6 text-xs text-slate-400">No user accounts registered yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                    <th className="py-3 px-5 font-medium">Organization / User</th>
                    <th className="py-3 px-3 font-medium">Location</th>
                    <th className="py-3 px-3 font-medium">Role</th>
                    <th className="py-3 px-3 font-medium">Dealer Status</th>
                    <th className="py-3 px-5 font-medium text-right">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {users.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-900/40">
                      <td className="py-3 px-5">
                        <p className="text-slate-100 font-medium">{u.organization}</p>
                        <p className="text-xs text-slate-400">
                          {u.displayName} {u.gstNumber ? `· GST ${u.gstNumber}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300">
                        {u.city}, {u.state}
                      </td>
                      <td className="py-3 px-3">
                        <select
                          aria-label={`Role for ${u.displayName}`}
                          value={u.role}
                          onChange={(e) => void updateUserRole(u.uid, e.target.value as UserRole)}
                          className="px-2.5 py-1 rounded bg-[#090E1A] border border-slate-800 text-xs text-slate-200"
                        >
                          <option value="seller">Seller / Dealer</option>
                          <option value="buyer">Buyer / Recycler</option>
                          <option value="security_admin">Security Admin</option>
                          <option value="platform_admin">Platform Admin</option>
                        </select>
                      </td>
                      <td className="py-3 px-3 text-xs font-mono">
                        {u.verifiedDealer ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            VERIFIED
                          </span>
                        ) : (
                          <span className="text-amber-400">PENDING REVIEW</span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {u.verifiedDealer ? (
                          <button
                            type="button"
                            onClick={() => void verifyDealerAccount(u.uid, false)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-rose-400"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Revoke
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void verifyDealerAccount(u.uid, true)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-500"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verify Dealer
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LISTING MODERATION */}
      {activeTab === 'moderation' && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          {listings.length === 0 ? (
            <p className="p-6 text-xs text-slate-400">No listings published yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                    <th className="py-3 px-5 font-medium">PCB ID / Listing</th>
                    <th className="py-3 px-3 font-medium">Seller</th>
                    <th className="py-3 px-3 font-medium">Evidence</th>
                    <th className="py-3 px-3 font-medium text-right">Asking</th>
                    <th className="py-3 px-5 font-medium text-right">Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {listings.map((l) => (
                    <tr key={l.id}>
                      <td className="py-3 px-5">
                        <p className="font-mono text-xs text-amber-300">{l.pcbId}</p>
                        <p className="text-slate-100 font-medium">{l.title}</p>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300">
                        {l.sellerName}
                        <p className={l.sellerVerified ? 'text-emerald-400' : 'text-amber-400'}>
                          {l.sellerVerified ? 'Verified' : 'Unverified'}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs">
                        <span
                          className={
                            l.evidenceStatus === 'registered'
                              ? 'text-emerald-400'
                              : 'text-slate-400'
                          }
                        >
                          {l.evidenceStatus}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                        <p className="text-slate-100">{formatInr(l.askingPrice)}</p>
                        <p className="text-slate-400">{l.quantity} units</p>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <select
                          aria-label={`Moderation status for ${l.sku}`}
                          value={l.status}
                          onChange={(e) =>
                            void moderateListingStatus(l.id, e.target.value as ListingStatus)
                          }
                          className="px-2.5 py-1 rounded bg-[#090E1A] border border-slate-700 text-xs text-slate-200"
                        >
                          <option value="available">Available (Approved)</option>
                          <option value="reserved">Reserved</option>
                          <option value="flagged">Flagged (Hidden)</option>
                          <option value="expired">Expired</option>
                          <option value="recycled">Recycled</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: QUOTATIONS & TRANSACTIONS */}
      {activeTab === 'orders' && (
        <div className="space-y-6">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800">
              <h2 className="text-sm font-semibold text-slate-100">
                All Platform Transactions ({transactions.length})
              </h2>
            </div>
            {transactions.length === 0 ? (
              <p className="p-6 text-xs text-slate-400">No transactions settled yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 bg-[#0B1120]">
                      <th className="py-2.5 px-4 font-medium">Order ID</th>
                      <th className="py-2.5 px-3 font-medium">Lot</th>
                      <th className="py-2.5 px-3 font-medium">Buyer → Seller</th>
                      <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                      <th className="py-2.5 px-3 font-medium text-right">Total</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {transactions.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 px-4 font-mono text-slate-400">{t.id}</td>
                        <td className="py-2.5 px-3 text-slate-100">{t.listingTitle}</td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {t.buyerName} → {t.sellerName}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{t.quantity}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-400">
                          {formatInr(t.totalAmount)}
                        </td>
                        <td className="py-2.5 px-4 font-mono capitalize text-slate-200">
                          {t.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: FORENSICS & AUDIT CHAIN */}
      {activeTab === 'forensics' && (
        <div className="space-y-5">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Cryptographic Audit Chain & Evidence Health
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {evidenceRecords.length} immutable evidence records · {verificationRecords.length} verification checks · {auditLogs.length} chained audit events
              </p>
            </div>
            <button
              type="button"
              disabled={verifyingChain}
              onClick={handleVerifyChain}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap"
            >
              {verifyingChain ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              Run Chain Integrity Audit
            </button>
          </div>

          {chainResult && (
            <div
              className={`rounded-xl border p-4 text-xs ${
                chainResult.valid
                  ? 'bg-emerald-950/30 border-emerald-800/70 text-emerald-200'
                  : 'bg-rose-950/40 border-rose-800/70 text-rose-200'
              }`}
            >
              {chainResult.valid
                ? `VERIFIED: All ${chainResult.checkedCount} sequential audit entries match their SHA-256 hash links.`
                : `ALERT: Tampering detected at entry ${chainResult.brokenEntryId ?? 'unknown'} — ${chainResult.reason}`}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: PLATFORM SETTINGS */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              Default Canary Export Policy
            </h2>
            <div>
              <label htmlFor="cfg-expiry" className="block text-xs text-slate-400 mb-1">
                Default Export Expiry Window (Days)
              </label>
              <input
                id="cfg-expiry"
                type="number"
                min={1}
                max={365}
                value={platformConfig.defaultExpiryDays}
                onChange={(e) =>
                  void updatePlatformConfig({
                    defaultExpiryDays: Math.max(1, Number(e.target.value) || 30),
                  })
                }
                className="w-32 px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm font-mono text-slate-100"
              />
            </div>

            <div className="space-y-2 pt-2">
              <p className="text-xs font-medium text-slate-300">Mandatory Watermark Channels</p>
              {(['zero_width', 'numeric_lsb', 'synthetic_decoy', 'row_order'] as CanaryChannel[]).map(
                (ch) => (
                  <label
                    key={ch}
                    className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={platformConfig.enabledChannels.includes(ch)}
                      onChange={() => handleToggleDefaultChannel(ch)}
                      className="accent-amber-500"
                    />
                    <span className="font-mono text-xs">{ch}</span>
                  </label>
                )
              )}
            </div>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">Supported PCB Categories</h2>
            <ul className="divide-y divide-slate-800 text-sm text-slate-300">
              {platformConfig.categories.map((cat) => (
                <li key={cat} className="py-2">
                  {cat}
                </li>
              ))}
            </ul>
            <form onSubmit={handleAddCategory} className="flex items-center gap-2 pt-2">
              <input
                aria-label="New PCB category name"
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Add PCB category..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
