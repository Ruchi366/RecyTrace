import React, { useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  FileKey2,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Package,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRecyTrace } from '../../context/RecyTraceContext';
import { formatInr } from '../../lib/valuation';
import { PcbQrCodeCard } from '../PcbQrCodeCard';
import type {
  CanaryChannel,
  DatasetType,
  ListingStatus,
  PcbListing,
  TransactionRecord,
} from '../../types/recytrace';

export type SellerTab = 'dashboard' | 'inventory' | 'quotations' | 'exports' | 'notifications';

interface SellerPortalViewProps {
  activeTab: SellerTab;
  onTabChange: (tab: SellerTab) => void;
  onOpenAnalyzer: () => void;
  onVerifyPcb: (pcbId: string) => void;
  onTestLeakInSecurity?: (exportCode: string, csvContent: string) => void;
}

const SAMPLE_IMPORT_CSV = `sku,title,category,condition,testing_status,quantity,weight_grams,asking_price_inr,location,status
RT-NET-5510,Cisco Catalyst 9200 Switch Logic PCB,Networking Switch / Router Mainboard,Grade A - Intact,Power-On Verified,10,540,1480,"Hinjewadi, Pune, MH",available
RT-SRV-5511,HPE ProLiant DL380 Gen10 System Board,Server / Enterprise Motherboard,Grade B - Minor Wear,Untested,7,1080,1750,"Bhosari MIDC, Pune, MH",available`;

const CHANNEL_META: Array<{ id: CanaryChannel; label: string; desc: string }> = [
  {
    id: 'zero_width',
    label: 'Zero-Width Unicode Bitstream',
    desc: 'Embeds 24-bit export ID across text columns; survives row deletion and reordering.',
  },
  {
    id: 'numeric_lsb',
    label: 'Numeric Precision Micro-Signature',
    desc: 'Encodes deterministic fractional decimals on price columns; survives Unicode stripping.',
  },
  {
    id: 'synthetic_decoy',
    label: 'Synthetic Canary Decoy Rows',
    desc: 'Injects 2 realistic export-unique SKUs traceable even if all formatting is scrubbed.',
  },
  {
    id: 'row_order',
    label: 'Row-Order Permutation Key',
    desc: 'Applies a deterministic seeded shuffle recorded in the distribution ledger.',
  },
];

function triggerCsvDownload(fileName: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function SellerPortalView({
  activeTab,
  onTabChange,
  onOpenAnalyzer,
  onVerifyPcb,
  onTestLeakInSecurity,
}: SellerPortalViewProps) {
  const {
    currentUser,
    isAdmin,
    isSecurityAdmin,
    listings,
    quotations,
    transactions,
    protectedExports,
    notifications,
    platformConfig,
    updateListing,
    deleteListing,
    bulkImportListingsCsv,
    respondToQuotation,
    completeQuotationAsTransaction,
    updateTransactionStatus,
    createProtectedExport,
    registerPcbEvidence,
    markNotificationRead,
  } = useRecyTrace();

  const [invSearch, setInvSearch] = useState('');
  const [invStatus, setInvStatus] = useState<string>('all');
  const [importText, setImportText] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const csvUploadRef = useRef<HTMLInputElement>(null);

  // Per-listing QR & Forensic Evidence Modal
  const [qrModalListing, setQrModalListing] = useState<PcbListing | null>(null);
  const evidenceInputRef = useRef<HTMLInputElement>(null);
  const [sealingListingId, setSealingListingId] = useState<string | null>(null);
  const [sealProgress, setSealProgress] = useState(0);

  // Quotation response state
  const [counterDrafts, setCounterDrafts] = useState<
    Record<string, { price: string; note: string }>
  >({});

  // Protected CSV Export pipeline state
  const [exportDataset, setExportDataset] = useState<DatasetType>('inventory');
  const [exportRecipient, setExportRecipient] = useState('External Auditor / Partner Copy');
  const [exportStatusScope, setExportStatusScope] = useState('all');
  const [exportExpiryDays, setExportExpiryDays] = useState<number>(
    platformConfig.defaultExpiryDays
  );
  const [selectedChannels, setSelectedChannels] = useState<CanaryChannel[]>([
    'zero_width',
    'numeric_lsb',
    'synthetic_decoy',
    'row_order',
  ]);
  const [exporting, setExporting] = useState(false);
  const [lastGeneratedExport, setLastGeneratedExport] = useState<{
    exportCode: string;
    fingerprintRef: string;
    fileHash: string;
    rowCount: number;
    csvContent: string;
  } | null>(null);

  const myListings = useMemo(() => {
    if (!currentUser) return [];
    return isAdmin ? listings : listings.filter((l) => l.sellerId === currentUser.uid);
  }, [currentUser, isAdmin, listings]);

  const myQuotations = useMemo(() => {
    if (!currentUser) return [];
    return isAdmin ? quotations : quotations.filter((q) => q.sellerId === currentUser.uid);
  }, [currentUser, isAdmin, quotations]);

  const myTransactions = useMemo(() => {
    if (!currentUser) return [];
    return isAdmin ? transactions : transactions.filter((t) => t.sellerId === currentUser.uid);
  }, [currentUser, isAdmin, transactions]);

  const myExports = useMemo(() => {
    if (!currentUser) return [];
    return isAdmin || isSecurityAdmin
      ? protectedExports
      : protectedExports.filter((e) => e.ownerId === currentUser.uid);
  }, [currentUser, isAdmin, isSecurityAdmin, protectedExports]);

  const activeListings = myListings.filter(
    (l) => l.status === 'available' || l.status === 'reserved'
  );
  const totalInventoryValue = activeListings.reduce(
    (sum, l) => sum + l.askingPrice * l.quantity,
    0
  );
  const pendingQuotes = myQuotations.filter(
    (q) => q.status === 'pending' || q.status === 'countered'
  );
  const soldItemsCount = myTransactions.reduce((sum, t) => sum + t.quantity, 0);
  const unreadNotifications = notifications.filter((n) => !n.read).length;

  const statusCounts = useMemo(() => {
    const counts = { available: 0, reserved: 0, sold: 0, recycled: 0 };
    for (const l of myListings) {
      if (l.status in counts) counts[l.status as keyof typeof counts]++;
    }
    return counts;
  }, [myListings]);

  const filteredInventory = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return myListings.filter((l) => {
      if (invStatus !== 'all' && l.status !== invStatus) return false;
      if (
        q &&
        !`${l.pcbId} ${l.sku} ${l.title} ${l.category} ${l.location}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [myListings, invSearch, invStatus]);

  if (!currentUser) {
    return (
      <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-10 text-center">
        <p className="text-sm text-slate-300">Please sign in to access your Seller Portal.</p>
      </div>
    );
  }

  const toggleChannel = (ch: CanaryChannel) => {
    setSelectedChannels((prev) =>
      prev.includes(ch)
        ? prev.length > 1
          ? prev.filter((c) => c !== ch)
          : prev
        : [...prev, ch]
    );
  };

  const handleCsvFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result ?? '');
      const res = await bulkImportListingsCsv(text);
      setImportFeedback(`Imported ${res.imported} rows from ${file.name} (${res.skipped} skipped).`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePasteImport = async () => {
    if (!importText.trim()) return;
    const res = await bulkImportListingsCsv(importText);
    setImportFeedback(`Imported ${res.imported} rows (${res.skipped} skipped).`);
    setImportText('');
  };

  const handleSealEvidenceForListing = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !qrModalListing) return;
    setSealingListingId(qrModalListing.id);
    setSealProgress(5);
    try {
      await registerPcbEvidence({
        pcbId: qrModalListing.pcbId,
        listingId: qrModalListing.id,
        file,
        evidenceType: 'original_pcb_photo',
        onProgress: setSealProgress,
      });
      setQrModalListing((prev) => (prev ? { ...prev, evidenceStatus: 'registered' } : null));
    } finally {
      setSealingListingId(null);
      setSealProgress(0);
    }
  };

  const handleGenerateProtectedExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExporting(true);
    try {
      const { record, csvContent } = await createProtectedExport({
        datasetType: exportDataset,
        recipientLabel: exportRecipient,
        channels: selectedChannels,
        expiryDays: exportExpiryDays,
        statusFilter: exportStatusScope,
      });
      setLastGeneratedExport({
        exportCode: record.exportCode,
        fingerprintRef: record.fingerprintRef,
        fileHash: record.fileHash,
        rowCount: record.rowCount,
        csvContent,
      });
      triggerCsvDownload(
        `recytrace_${exportDataset}_${record.exportCode.toLowerCase()}.csv`,
        csvContent
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs text-amber-400 font-medium">
            Seller / E-Waste Dealer Portal · {currentUser.organization}
          </p>
          <h1 className="text-2xl font-bold text-slate-50 mt-0.5">
            {activeTab === 'dashboard' && 'Dealer Operations Dashboard'}
            {activeTab === 'inventory' && 'Inventory, QR Codes & Evidence'}
            {activeTab === 'quotations' && 'Buyer Quotations & Transactions'}
            {activeTab === 'exports' && 'Controlled & Canary-Protected CSV Exports'}
            {activeTab === 'notifications' && 'Account Notifications'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onOpenAnalyzer}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Analyze & List PCB
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg w-fit">
        {(
          [
            ['dashboard', 'Dashboard'],
            ['inventory', `My Inventory (${myListings.length})`],
            ['quotations', `Quotations (${pendingQuotes.length})`],
            ['exports', `Protected Exports (${myExports.length})`],
            ['notifications', `Notifications (${unreadNotifications})`],
          ] as Array<[SellerTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onTabChange(id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === id
                ? 'bg-slate-800 text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: SELLER DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Active Listings</p>
              <p className="text-2xl font-mono font-semibold text-slate-50 mt-2 tabular-nums">
                {activeListings.length}
              </p>
              <p className="text-xs text-slate-400 mt-1">Published & reservable PCB lots</p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Estimated Inventory Value</p>
              <p className="text-2xl font-mono font-semibold text-emerald-400 mt-2 tabular-nums">
                {formatInr(totalInventoryValue)}
              </p>
              <p className="text-xs text-slate-400 mt-1">Sum of active stock asking value</p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Pending Quotations</p>
              <p className="text-2xl font-mono font-semibold text-amber-400 mt-2 tabular-nums">
                {pendingQuotes.length}
              </p>
              <p className="text-xs text-slate-400 mt-1">Awaiting response or settlement</p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Sold Units</p>
              <p className="text-2xl font-mono font-semibold text-slate-50 mt-2 tabular-nums">
                {soldItemsCount}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Across {myTransactions.length} settled transactions
              </p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Protected CSV Exports</p>
              <p className="text-2xl font-mono font-semibold text-sky-400 mt-2 tabular-nums">
                {myExports.length}
              </p>
              <p className="text-xs text-slate-400 mt-1">Canary-fingerprinted distributions</p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-400">Inventory Status Distribution</p>
              <div className="mt-2.5 grid grid-cols-2 gap-y-1 text-xs font-mono tabular-nums">
                <span className="text-emerald-400">Available: {statusCounts.available}</span>
                <span className="text-amber-400">Reserved: {statusCounts.reserved}</span>
                <span className="text-slate-300">Sold: {statusCounts.sold}</span>
                <span className="text-slate-400">Recycled: {statusCounts.recycled}</span>
              </div>
            </div>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Export Sensitive Commercial Inventory Safely
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                Every CSV exported for buyers, brokers, or auditors passes through RecyTrace&apos;s canary allocation pipeline automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTabChange('exports')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4 text-amber-400" />
              Open Protected Export Pipeline
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: INVENTORY MANAGEMENT & BULK CSV IMPORT */}
      {activeTab === 'inventory' && (
        <div className="space-y-5">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px]">
                <label htmlFor="seller-inv-search" className="sr-only">
                  Search inventory
                </label>
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="seller-inv-search"
                  type="text"
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="Filter by PCB ID, SKU, board title, or city..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <select
                aria-label="Filter inventory status"
                value={invStatus}
                onChange={(e) => setInvStatus(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-200"
              >
                <option value="all">All Statuses</option>
                <option value="available">Available</option>
                <option value="reserved">Reserved</option>
                <option value="sold">Sold</option>
                <option value="recycled">Recycled</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={csvUploadRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileImport}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => csvUploadRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload CSV File
              </button>
              <button
                type="button"
                onClick={() => setShowImportBox((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Bulk Paste CSV
              </button>
            </div>
          </div>

          {showImportBox && (
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">Bulk Inventory CSV Import</h2>
                <button
                  type="button"
                  onClick={() => setImportText(SAMPLE_IMPORT_CSV)}
                  className="text-xs text-amber-400 hover:text-amber-300 underline underline-offset-4"
                >
                  Load Sample CSV Rows
                </button>
              </div>
              <textarea
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="sku,title,category,condition,testing_status,quantity,weight_grams,asking_price_inr,location,status"
                className="w-full p-3 rounded-lg bg-[#090E1A] border border-slate-800 text-xs font-mono text-slate-200"
              />
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  Validated rows are persisted directly to Firestore with unique PCB IDs.
                </p>
                <button
                  type="button"
                  onClick={handlePasteImport}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors"
                >
                  Import Rows
                </button>
              </div>
            </div>
          )}

          {importFeedback && (
            <p className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/60 rounded-lg px-4 py-2.5">
              {importFeedback}
            </p>
          )}

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
            {filteredInventory.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Package className="w-6 h-6 text-slate-500 mx-auto" />
                <p className="text-sm font-medium text-slate-200">No inventory listings found</p>
                <p className="text-xs text-slate-400">
                  Analyze a PCB photo to publish your first real Firestore listing or import a CSV catalog.
                </p>
                <button
                  type="button"
                  onClick={onOpenAnalyzer}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400"
                >
                  Create First PCB Listing
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                      <th className="py-3 px-4 font-medium">PCB ID / Board</th>
                      <th className="py-3 px-3 font-medium">Evidence</th>
                      <th className="py-3 px-3 font-medium text-right">Stock</th>
                      <th className="py-3 px-3 font-medium text-right">Asking (₹)</th>
                      <th className="py-3 px-3 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredInventory.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-4 max-w-[280px]">
                          <p className="font-mono text-xs text-amber-300">{item.pcbId}</p>
                          <p className="text-slate-100 font-medium truncate">{item.title}</p>
                          <p className="text-[11px] text-slate-500">{item.sku}</p>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono">
                          <span
                            className={
                              item.evidenceStatus === 'registered'
                                ? 'text-emerald-400'
                                : 'text-slate-400'
                            }
                          >
                            {item.evidenceStatus === 'registered' ? 'SHA-256 SEALED' : 'UNSEALED'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <input
                            aria-label={`Stock quantity for ${item.sku}`}
                            type="number"
                            min={0}
                            value={item.quantity}
                            onChange={(e) =>
                              void updateListing(item.id, {
                                quantity: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-16 px-2 py-1 rounded bg-[#090E1A] border border-slate-800 text-right font-mono text-xs text-slate-100"
                          />
                        </td>
                        <td className="py-3 px-3 text-right">
                          <input
                            aria-label={`Asking price for ${item.sku}`}
                            type="number"
                            min={1}
                            value={item.askingPrice}
                            onChange={(e) =>
                              void updateListing(item.id, {
                                askingPrice: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-24 px-2 py-1 rounded bg-[#090E1A] border border-slate-800 text-right font-mono text-xs text-amber-300"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <select
                            aria-label={`Status for ${item.sku}`}
                            value={item.status}
                            onChange={(e) =>
                              void updateListing(item.id, { status: e.target.value as ListingStatus })
                            }
                            className="px-2 py-1 rounded bg-[#090E1A] border border-slate-800 text-xs text-slate-200"
                          >
                            <option value="available">Available</option>
                            <option value="reserved">Reserved</option>
                            <option value="sold">Sold</option>
                            <option value="recycled">Recycled</option>
                            <option value="expired">Expired</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setQrModalListing(item)}
                              title="QR Code & Forensic Evidence"
                              className="p-1.5 rounded border border-slate-700 text-emerald-300 hover:bg-slate-800 transition-colors"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteListing(item.id)}
                              aria-label={`Delete listing ${item.sku}`}
                              className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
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

      {/* TAB 3: QUOTATIONS & TRANSACTIONS */}
      {activeTab === 'quotations' && (
        <div className="space-y-6">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              Incoming Buyer Quotations & Purchase Requests
            </h2>
            {myQuotations.length === 0 ? (
              <p className="text-sm text-slate-400 py-4">No buyer requests received yet.</p>
            ) : (
              <div className="divide-y divide-slate-800">
                {myQuotations.map((q) => {
                  const draft = counterDrafts[q.id] ?? {
                    price: String(q.offeredUnitPrice),
                    note: q.sellerResponse || 'Confirmed lot availability for pickup.',
                  };
                  return (
                    <div key={q.id} className="py-4 space-y-3">
                      <div>
                        <p className="text-xs font-mono text-slate-400">
                          {q.id} · {q.requestType === 'purchase' ? 'Purchase Request' : 'Bulk Quotation'} ·{' '}
                          <span
                            className={
                              q.status === 'completed' || q.status === 'accepted'
                                ? 'text-emerald-400'
                                : q.status === 'declined'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }
                          >
                            {q.status.toUpperCase()}
                          </span>
                        </p>
                        <p className="text-sm font-semibold text-slate-100 mt-0.5">
                          {q.listingTitle}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Buyer: {q.buyerName} · {q.requestedQuantity} units @{' '}
                          <span className="font-mono text-slate-200">
                            {formatInr(q.offeredUnitPrice)}
                          </span>{' '}
                          (Total {formatInr(q.requestedQuantity * q.offeredUnitPrice)})
                        </p>
                        <p className="text-xs text-slate-300 mt-1.5">{q.message}</p>
                      </div>

                      {(q.status === 'pending' || q.status === 'countered' || q.status === 'accepted') && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {q.status !== 'accepted' && (
                            <>
                              <input
                                aria-label={`Counter unit price for ${q.id}`}
                                type="number"
                                value={draft.price}
                                onChange={(e) =>
                                  setCounterDrafts((prev) => ({
                                    ...prev,
                                    [q.id]: { ...draft, price: e.target.value },
                                  }))
                                }
                                className="w-28 px-2.5 py-1.5 rounded-lg bg-[#090E1A] border border-slate-800 text-xs font-mono text-slate-100"
                              />
                              <input
                                aria-label={`Seller response note for ${q.id}`}
                                type="text"
                                value={draft.note}
                                onChange={(e) =>
                                  setCounterDrafts((prev) => ({
                                    ...prev,
                                    [q.id]: { ...draft, note: e.target.value },
                                  }))
                                }
                                className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-[#090E1A] border border-slate-800 text-xs text-slate-200"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  void respondToQuotation(
                                    q.id,
                                    'accepted',
                                    draft.note,
                                    Number(draft.price) || q.offeredUnitPrice
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-500 transition-colors"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void respondToQuotation(
                                    q.id,
                                    'countered',
                                    draft.note,
                                    Number(draft.price) || q.offeredUnitPrice
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-200 text-xs font-medium hover:bg-slate-800 transition-colors"
                              >
                                Counter
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void respondToQuotation(
                                    q.id,
                                    'declined',
                                    draft.note || 'Lot unavailable at offered rate.'
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg border border-rose-900/70 text-rose-400 text-xs font-medium hover:bg-rose-950/40 transition-colors"
                              >
                                Decline
                              </button>
                            </>
                          )}
                          {q.status === 'accepted' && (
                            <button
                              type="button"
                              onClick={() => void completeQuotationAsTransaction(q.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition-colors"
                            >
                              Settle Atomic Transaction & Deduct Stock
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h2 className="text-base font-semibold text-slate-100">Settled Transaction History</h2>
            </div>
            {myTransactions.length === 0 ? (
              <p className="p-6 text-sm text-slate-400">No settled transactions yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                      <th className="py-3 px-5 font-medium">Transaction ID</th>
                      <th className="py-3 px-3 font-medium">Lot</th>
                      <th className="py-3 px-3 font-medium">Buyer</th>
                      <th className="py-3 px-3 font-medium text-right">Qty</th>
                      <th className="py-3 px-3 font-medium text-right">Total (₹)</th>
                      <th className="py-3 px-5 font-medium text-right">Fulfillment Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {myTransactions.map((t) => (
                      <tr key={t.id}>
                        <td className="py-3 px-5 font-mono text-xs text-slate-400">{t.id}</td>
                        <td className="py-3 px-3 text-slate-100">{t.listingTitle}</td>
                        <td className="py-3 px-3 text-xs text-slate-300">{t.buyerName}</td>
                        <td className="py-3 px-3 text-right font-mono text-slate-300 tabular-nums">
                          {t.quantity}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-emerald-400 tabular-nums">
                          {formatInr(t.totalAmount)}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <select
                            aria-label={`Fulfillment status for ${t.id}`}
                            value={t.status}
                            onChange={(e) =>
                              void updateTransactionStatus(
                                t.id,
                                e.target.value as TransactionRecord['status']
                              )
                            }
                            className="px-2.5 py-1 rounded bg-[#090E1A] border border-slate-800 text-xs font-mono text-slate-200"
                          >
                            <option value="settled">Settled</option>
                            <option value="dispatched">Dispatched</option>
                            <option value="completed">Completed</option>
                          </select>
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

      {/* TAB 4: PROTECTED CSV EXPORT PIPELINE */}
      {activeTab === 'exports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleGenerateProtectedExport}
              className="lg:col-span-6 bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-5"
            >
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Issue Canary-Protected CSV Export
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Allocates a unique distribution fingerprint, embeds resilient multi-channel watermarks, computes SHA-256 integrity hash, and persists the ledger record to Firestore.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="exp-dataset" className="block text-xs text-slate-400 mb-1">
                    Dataset Scope
                  </label>
                  <select
                    id="exp-dataset"
                    value={exportDataset}
                    onChange={(e) => setExportDataset(e.target.value as DatasetType)}
                    className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
                  >
                    <option value="inventory">PCB Inventory Catalog</option>
                    <option value="transactions">Settled Transactions Ledger</option>
                    <option value="suppliers">Supplier & Dealer Rate Sheet</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="exp-expiry" className="block text-xs text-slate-400 mb-1">
                    Expiry Policy
                  </label>
                  <select
                    id="exp-expiry"
                    value={exportExpiryDays}
                    onChange={(e) => setExportExpiryDays(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
                  >
                    <option value={7}>7 Days</option>
                    <option value={14}>14 Days</option>
                    <option value={30}>30 Days (Standard)</option>
                    <option value={90}>90 Days</option>
                  </select>
                </div>
              </div>

              {exportDataset === 'inventory' && (
                <div>
                  <label htmlFor="exp-scope" className="block text-xs text-slate-400 mb-1">
                    Inventory Filter Scope
                  </label>
                  <select
                    id="exp-scope"
                    value={exportStatusScope}
                    onChange={(e) => setExportStatusScope(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-200"
                  >
                    <option value="all">All Inventory Records ({myListings.length})</option>
                    <option value="available">Available Only ({statusCounts.available})</option>
                    <option value="reserved">Reserved Only ({statusCounts.reserved})</option>
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="exp-recipient" className="block text-xs text-slate-400 mb-1">
                  Authorized Recipient / Distribution Label
                </label>
                <input
                  id="exp-recipient"
                  type="text"
                  required
                  value={exportRecipient}
                  onChange={(e) => setExportRecipient(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
                />
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-medium text-slate-300">
                  Active Canary Fingerprinting Channels ({selectedChannels.length} selected)
                </p>
                <div className="space-y-2">
                  {CHANNEL_META.map((ch) => {
                    const checked = selectedChannels.includes(ch.id);
                    return (
                      <label
                        key={ch.id}
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#090E1A] border-emerald-500/40'
                            : 'bg-[#090E1A]/50 border-slate-800'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChannel(ch.id)}
                          className="mt-0.5 accent-amber-500"
                        />
                        <div className="text-xs">
                          <p className="font-medium text-slate-100">{ch.label}</p>
                          <p className="text-slate-400 mt-0.5">{ch.desc}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={exporting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-60 transition-colors"
              >
                <Download className="w-4 h-4" />
                {exporting ? 'Allocating Canary & Exporting...' : 'Generate & Download Protected CSV'}
              </button>
            </form>

            <div className="lg:col-span-6 space-y-5">
              <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
                <h2 className="text-base font-semibold text-slate-100">
                  Controlled Export Security Pipeline
                </h2>
                <ol className="space-y-3 text-xs">
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-amber-400 shrink-0">01.</span>
                    <div>
                      <p className="font-medium text-slate-200">Permission & Ownership Validation</p>
                      <p className="text-slate-400">
                        Verified actor {currentUser.displayName} ({currentUser.organization}) authorized for {exportDataset} export.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-amber-400 shrink-0">02.</span>
                    <div>
                      <p className="font-medium text-slate-200">Canary Fingerprint Allocation</p>
                      <p className="text-slate-400">
                        Generates cryptographic seed, unique decoy SKUs, fractional precision offsets, and zero-width token bound solely to this export ID.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-amber-400 shrink-0">03.</span>
                    <div>
                      <p className="font-medium text-slate-200">Integrity Digest & Ledger Commit</p>
                      <p className="text-slate-400">
                        Persists distribution metadata to Firestore and appends a hash-chained audit event.
                      </p>
                    </div>
                  </li>
                </ol>
              </div>

              {lastGeneratedExport && (
                <div className="bg-[#0F172A] border border-emerald-800/60 rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Protected Export {lastGeneratedExport.exportCode} Issued</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono bg-[#090E1A] border border-slate-800 rounded-lg p-3.5">
                    <div>
                      <p className="text-slate-500 font-sans">Fingerprint Ref</p>
                      <p className="text-amber-300 mt-0.5">{lastGeneratedExport.fingerprintRef}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 font-sans">Rows Protected</p>
                      <p className="text-slate-100 mt-0.5">{lastGeneratedExport.rowCount} rows</p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-slate-500 font-sans">SHA-256 Digest</p>
                      <p className="text-slate-300 truncate mt-0.5">{lastGeneratedExport.fileHash}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        triggerCsvDownload(
                          `recytrace_${lastGeneratedExport.exportCode.toLowerCase()}.csv`,
                          lastGeneratedExport.csvContent
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 transition-colors"
                    >
                      Download CSV Again
                    </button>
                    {isSecurityAdmin && onTestLeakInSecurity && (
                      <button
                        type="button"
                        onClick={() =>
                          onTestLeakInSecurity(
                            lastGeneratedExport.exportCode,
                            lastGeneratedExport.csvContent
                          )
                        }
                        className="px-3.5 py-2 rounded-lg border border-sky-700/60 text-sky-300 text-xs font-medium hover:bg-sky-950/40 transition-colors"
                      >
                        Test Modified Leak in Security Center
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <h2 className="text-base font-semibold text-slate-100">
                  Protected Export Distribution History
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {myExports.length} records
              </span>
            </div>
            {myExports.length === 0 ? (
              <p className="p-6 text-sm text-slate-400">No protected exports generated yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                      <th className="py-3 px-5 font-medium">Export ID</th>
                      <th className="py-3 px-3 font-medium">Dataset</th>
                      <th className="py-3 px-3 font-medium">Recipient</th>
                      <th className="py-3 px-3 font-medium">Fingerprint</th>
                      <th className="py-3 px-3 font-medium">SHA-256</th>
                      <th className="py-3 px-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {myExports.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-5 font-mono text-xs font-semibold text-slate-100 whitespace-nowrap">
                          {exp.exportCode}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-300 capitalize whitespace-nowrap">
                          {exp.datasetType} · {exp.rowCount} rows
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-200">{exp.recipientLabel}</td>
                        <td className="py-3 px-3 font-mono text-xs text-amber-300 whitespace-nowrap">
                          {exp.fingerprintRef}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                          {exp.fileHash.slice(0, 12)}…
                        </td>
                        <td className="py-3 px-3 text-xs font-mono">
                          <span
                            className={
                              exp.status === 'protected'
                                ? 'text-emerald-400'
                                : exp.status === 'flagged'
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                            }
                          >
                            {exp.status.toUpperCase()}
                          </span>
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

      {/* TAB 5: NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          {notifications.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">No seller notifications yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`px-5 py-4 flex items-start justify-between gap-4 ${
                    n.read ? 'opacity-70' : 'bg-slate-900/40'
                  }`}
                >
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-100">{n.title}</p>
                    <p className="text-xs text-slate-400">{n.message}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {new Date(n.createdAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.id)}
                      className="px-2.5 py-1 rounded border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 shrink-0"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Per-Listing QR Code & Original Evidence Registration Modal */}
      {qrModalListing && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-amber-300">{qrModalListing.pcbId}</p>
                <h2 className="text-base font-semibold text-slate-50 mt-0.5">
                  {qrModalListing.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQrModalListing(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <PcbQrCodeCard
              pcbId={qrModalListing.pcbId}
              title={qrModalListing.title}
              onOpenVerify={(id) => {
                setQrModalListing(null);
                onVerifyPcb(id);
              }}
            />

            <div className="bg-[#090E1A] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-100 inline-flex items-center gap-1.5">
                  <FileKey2 className="w-4 h-4 text-sky-400" />
                  Original Forensic Evidence (SHA-256)
                </span>
                <span
                  className={`font-mono ${
                    qrModalListing.evidenceStatus === 'registered'
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {qrModalListing.evidenceStatus === 'registered' ? 'REGISTERED' : 'UNREGISTERED'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Upload an untouched original PCB photo or supporting PDF to preserve exact original bytes in private Firebase Storage with a trusted SHA-256 record.
              </p>
              <input
                ref={evidenceInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleSealEvidenceForListing}
                className="hidden"
              />
              <button
                type="button"
                disabled={sealingListingId === qrModalListing.id}
                onClick={() => evidenceInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-60"
              >
                {sealingListingId === qrModalListing.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {sealingListingId === qrModalListing.id
                  ? `Sealing (${sealProgress}%)...`
                  : 'Register Original Evidence File'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
