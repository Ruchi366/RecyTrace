import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  FileCheck2,
  Loader2,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useRecyTrace, type EvidenceVerifyResponse } from '../../context/RecyTraceContext';
import { FORENSIC_INTEGRITY_DISCLAIMER } from '../../lib/forensics';
import { PcbQrCodeCard } from '../PcbQrCodeCard';
import type { PublicPcbVerificationRecord } from '../../types/recytrace';

interface PublicVerifyViewProps {
  initialPcbId?: string;
  onOpen3dLab?: () => void;
}

export function PublicVerifyView({ initialPcbId = '', onOpen3dLab }: PublicVerifyViewProps) {
  const { lookupPublicPcbVerification, verifyPcbEvidenceFile, listings } = useRecyTrace();
  const [queryId, setQueryId] = useState(initialPcbId);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [record, setRecord] = useState<PublicPcbVerificationRecord | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<EvidenceVerifyResponse | null>(null);

  const runLookup = async (idToLookup: string) => {
    const cleaned = idToLookup.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setSearched(true);
    setVerifyResult(null);
    try {
      const res = await lookupPublicPcbVerification(cleaned);
      setRecord(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPcbId) {
      setQueryId(initialPcbId);
      void runLookup(initialPcbId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPcbId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(queryId);
  };

  const handleVerifyFile = async (file: File | undefined) => {
    if (!file || !record) return;
    setVerifying(true);
    try {
      const res = await verifyPcbEvidenceFile({ pcbId: record.pcbId, file });
      setVerifyResult(res);
      // Refresh public record counts
      const refreshed = await lookupPublicPcbVerification(record.pcbId);
      if (refreshed) setRecord(refreshed);
    } finally {
      setVerifying(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="max-w-[1160px] mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium text-amber-400">Public QR Authentication Portal</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50 mt-1">
            Verify PCB Record & Evidence Integrity
          </h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
            Scan a RecyTrace PCB QR code or enter a unique PCB ID to inspect approved board specifications, listing status, and forensic evidence registration without exposing private seller contact data or protected original evidence files.
          </p>
        </div>
        {onOpen3dLab && (
          <button
            type="button"
            onClick={onOpen3dLab}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Box className="w-4 h-4 text-amber-400" />
            Inspect in 3D PCB Lab
          </button>
        )}
      </div>

      {/* Lookup Search Bar */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="PCB Identification Number"
            value={queryId}
            onChange={(e) => setQueryId(e.target.value)}
            placeholder="Enter PCB ID (e.g. PCB-2026-8F4K2A)"
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0F172A] border border-slate-800 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !queryId.trim()}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
          Verify PCB ID
        </button>
      </form>

      {/* Quick pick from live public marketplace listings if any exist */}
      {listings.length > 0 && !record && (
        <div className="space-y-2">
          <p className="text-xs text-slate-400">Published PCB IDs currently on the marketplace:</p>
          <div className="flex flex-wrap gap-2">
            {listings.slice(0, 6).map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => {
                  setQueryId(l.pcbId);
                  void runLookup(l.pcbId);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-300 hover:border-amber-500/60 hover:text-amber-300"
              >
                {l.pcbId} · {l.title.slice(0, 28)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {loading ? (
        <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-10 text-center space-y-3">
          <Loader2 className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
          <p className="text-sm text-slate-300">Querying public verification ledger in Firestore...</p>
        </div>
      ) : searched && !record ? (
        <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-10 text-center space-y-2">
          <ShieldAlert className="w-7 h-7 text-amber-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-100">PCB Record Not Found</h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            No approved public verification record exists for <span className="font-mono text-slate-200">{queryId.toUpperCase()}</span>. Check the PCB ID printed on the lot QR tag and try again.
          </p>
        </div>
      ) : record ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Columns: Approved Public PCB Specifications */}
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-mono text-amber-400">{record.pcbId}</p>
                  <h2 className="text-xl font-bold text-slate-50 mt-1">{record.title}</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {record.category} · SKU {record.sku}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-400">Listing Status</p>
                  <p className="text-sm font-semibold text-slate-100 capitalize">
                    {record.listingStatus}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <dt className="text-slate-400">Manufacturer</dt>
                  <dd className="text-slate-100 font-medium mt-0.5">{record.manufacturer}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Model Number</dt>
                  <dd className="text-slate-100 font-mono mt-0.5">{record.modelNumber}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Physical Condition</dt>
                  <dd className="text-slate-100 font-medium mt-0.5">{record.condition}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Testing Status</dt>
                  <dd className="text-slate-100 font-medium mt-0.5">{record.testingStatus}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Inspection Status</dt>
                  <dd className="text-slate-100 font-medium mt-0.5 capitalize">
                    {record.inspectionStatus.replace('_', ' ')}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Registered Evidence</dt>
                  <dd
                    className={`font-semibold mt-0.5 ${
                      record.evidenceStatus === 'registered'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {record.evidenceStatus === 'registered'
                      ? `Registered (${record.evidenceCount} file${record.evidenceCount === 1 ? '' : 's'})`
                      : 'Unregistered'}
                  </dd>
                </div>
              </dl>

              <div className="pt-4 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">Reference Hash Prefix</span>
                  <span className="font-mono text-slate-200 mt-0.5 block">
                    {record.evidenceHashPrefix
                      ? `${record.evidenceHashPrefix}... (SHA-256)`
                      : 'No hash registered'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Verification History</span>
                  <span className="text-slate-200 font-mono tabular-nums mt-0.5 block">
                    {record.verificationCount} check(s) · Last: {record.lastVerificationResult}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Last Updated</span>
                  <span className="text-slate-200 font-mono tabular-nums mt-0.5 block">
                    {new Date(record.updatedAt).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Public Byte-Exact File Verification Checker */}
            <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-amber-400" />
                    Verify Evidence File Against Registered SHA-256
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Submit a PCB photograph or supporting document to verify whether its exact original bytes match the registered forensic digest for <span className="font-mono text-slate-200">{record.pcbId}</span>.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  {verifying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  Submit File to Verify
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => void handleVerifyFile(e.target.files?.[0])}
                />
              </div>

              {verifyResult && (
                <div
                  className={`p-4 rounded-lg border text-xs space-y-2.5 ${
                    verifyResult.verdict === 'MATCH'
                      ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-100'
                      : verifyResult.verdict === 'MISMATCH'
                        ? 'bg-rose-950/40 border-rose-700/70 text-rose-100'
                        : 'bg-amber-950/40 border-amber-700/70 text-amber-100'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm">
                    {verifyResult.verdict === 'MATCH' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : verifyResult.verdict === 'MISMATCH' ? (
                      <XCircle className="w-4 h-4 text-rose-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                    )}
                    <span>Verdict: {verifyResult.verdict}</span>
                  </div>
                  <p>{verifyResult.detail}</p>
                  <div className="grid grid-cols-1 gap-1.5 font-mono text-[11px] bg-slate-950/70 p-3 rounded border border-slate-800">
                    <div className="break-all">
                      <span className="text-slate-400">Submitted SHA-256: </span>
                      <span className="text-slate-100">{verifyResult.computedHash || 'N/A'}</span>
                    </div>
                    <div className="break-all">
                      <span className="text-slate-400">Registered SHA-256: </span>
                      <span className="text-slate-100">{verifyResult.registeredHash || 'NOT FOUND'}</span>
                    </div>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-400 flex items-start gap-2 pt-1">
                <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <span>{FORENSIC_INTEGRITY_DISCLAIMER}</span>
              </p>
            </div>
          </div>

          {/* Right Column: QR Label & Privacy Notice */}
          <div className="space-y-4">
            <PcbQrCodeCard pcbId={record.pcbId} title={record.title} />
            <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 text-xs text-slate-400 space-y-2">
              <p className="font-semibold text-slate-200">Privacy & Evidence Boundary</p>
              <p>
                This public verification endpoint reads only the approved <code className="text-slate-300">publicVerifications</code> projection. Seller emails, phone numbers, GST details, buyer histories, and private original forensic storage URLs are never exposed here.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-10 text-center space-y-2">
          <QrCode className="w-8 h-8 text-slate-500 mx-auto" />
          <h2 className="text-base font-semibold text-slate-200">Scan or Enter a PCB ID</h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Every published RecyTrace PCB listing generates a unique PCB ID and scannable QR label linked directly to this public verification view.
          </p>
        </div>
      )}
    </div>
  );
}
