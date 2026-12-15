import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileKey2,
  FileSearch,
  Fingerprint,
  Loader2,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useRecyTrace, type EvidenceVerifyResponse } from '../../context/RecyTraceContext';
import { simulateTamperedLeakCsv } from '../../lib/canaryEngine';
import { AUDIT_CHAIN_EXPLANATION, verifyAuditChain, type AuditChainVerificationReport } from '../../lib/auditChain';
import { FORENSIC_INTEGRITY_DISCLAIMER } from '../../lib/forensics';
import type { InvestigationStatus, LeakInvestigation } from '../../types/recytrace';

export type SecurityTab = 'forensics' | 'investigations' | 'distributions' | 'audit';

interface SecurityCenterViewProps {
  activeTab: SecurityTab;
  onTabChange: (tab: SecurityTab) => void;
  prefilledLeak?: { exportCode: string; csvContent: string } | null;
  onClearPrefilledLeak?: () => void;
}

function downloadTextReport(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SecurityCenterView({
  activeTab,
  onTabChange,
  prefilledLeak,
  onClearPrefilledLeak,
}: SecurityCenterViewProps) {
  const {
    listings,
    evidenceRecords,
    verificationRecords,
    protectedExports,
    investigations,
    auditLogs,
    registerPcbEvidence,
    verifyPcbEvidenceFile,
    runLeakInvestigation,
    updateInvestigationStatus,
    updateExportStatus,
  } = useRecyTrace();

  // Forensic Evidence Registration & Verification state
  const [selectedListingId, setSelectedListingId] = useState<string>(listings[0]?.id ?? '');
  const [evidenceType, setEvidenceType] = useState<'original_pcb_photo' | 'supporting_document'>(
    'original_pcb_photo'
  );
  const [registeringEvidence, setRegisteringEvidence] = useState(false);
  const [registerProgress, setRegisterProgress] = useState(0);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const registerEvidenceInputRef = useRef<HTMLInputElement>(null);

  const [verifyPcbId, setVerifyPcbId] = useState('');
  const [verifyingFile, setVerifyingFile] = useState(false);
  const [verifyResult, setVerifyResult] = useState<EvidenceVerifyResponse | null>(null);
  const verifyFileInputRef = useRef<HTMLInputElement>(null);

  // Canary Leakage Investigation state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [suspectedCsv, setSuspectedCsv] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [datasetLabel, setDatasetLabel] = useState('Suspected External Inventory Dump');
  const [caseNotes, setCaseNotes] = useState('');
  const [runningScan, setRunningScan] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string>(investigations[0]?.id ?? '');

  // Audit Chain Verification state
  const [auditSearch, setAuditSearch] = useState('');
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [chainResult, setChainResult] = useState<AuditChainVerificationReport | null>(null);

  useEffect(() => {
    if (!selectedListingId && listings.length > 0) {
      setSelectedListingId(listings[0].id);
    }
  }, [listings, selectedListingId]);

  useEffect(() => {
    if (prefilledLeak) {
      const tampered = simulateTamperedLeakCsv(prefilledLeak.csvContent, {
        dropFraction: 0.35,
        shuffle: true,
        stripZeroWidth: true,
        editFirstTitle: true,
      });
      setSuspectedCsv(tampered);
      setUploadedFileName(`modified_leak_${prefilledLeak.exportCode.toLowerCase()}.csv`);
      setDatasetLabel(
        `Tampered Copy Test (${prefilledLeak.exportCode} — 35% rows dropped, reordered & Unicode stripped)`
      );
      setCaseNotes(
        'Automated tamper resilience test: SHA-256 invalidated; testing surviving decoy & numeric precision attribution.'
      );
      onTabChange('investigations');
      onClearPrefilledLeak?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [prefilledLeak, onTabChange, onClearPrefilledLeak]);

  const activeCase: LeakInvestigation | null =
    investigations.find((c) => c.id === selectedCaseId) ?? investigations[0] ?? null;

  const handleRegisterEvidenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const targetListing = listings.find((l) => l.id === selectedListingId);
    if (!targetListing) {
      setRegisterError('Select an active PCB listing first.');
      return;
    }
    setRegisterError(null);
    setRegisteringEvidence(true);
    setRegisterProgress(5);
    try {
      await registerPcbEvidence({
        pcbId: targetListing.pcbId,
        listingId: targetListing.id,
        file,
        evidenceType,
        onProgress: setRegisterProgress,
      });
    } catch (err) {
      setRegisterError(err instanceof Error ? err.message : 'Unable to register forensic evidence.');
    } finally {
      setRegisteringEvidence(false);
      setRegisterProgress(0);
    }
  };

  const handleVerifyEvidenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const cleaned = verifyPcbId.trim().toUpperCase();
    if (!cleaned) {
      setVerifyResult({
        pcbId: '',
        verdict: 'ERROR',
        computedHash: '',
        registeredHash: '',
        detail: 'Enter a valid PCB ID (e.g., PCB-2026-XXXXXX) before selecting a file.',
        disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
        serverTimestamp: new Date().toISOString(),
      });
      return;
    }
    setVerifyingFile(true);
    try {
      const res = await verifyPcbEvidenceFile({ pcbId: cleaned, file });
      setVerifyResult(res);
    } finally {
      setVerifyingFile(false);
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSuspectedCsv(String(reader.result ?? ''));
      setUploadedFileName(file.name);
      setScanError(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLoadTamperedSample = (exportCode: string) => {
    const target = protectedExports.find((e) => e.exportCode === exportCode);
    if (!target?.sampleCsv) return;
    const tampered = simulateTamperedLeakCsv(target.sampleCsv, {
      dropFraction: 0.35,
      shuffle: true,
      stripZeroWidth: true,
      editFirstTitle: true,
    });
    setSuspectedCsv(tampered);
    setUploadedFileName(`suspected_${exportCode.toLowerCase()}_tampered.csv`);
    setDatasetLabel(
      `Suspected Leak (${target.datasetType} — rows deleted, reordered & Unicode stripped)`
    );
    setCaseNotes('Testing attribution resilience when file SHA-256 no longer matches original export.');
    setScanError(null);
  };

  const handleRunInvestigation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspectedCsv.trim()) {
      setScanError(
        'Upload a suspected CSV file or load a tampered test sample before running attribution.'
      );
      return;
    }
    setScanError(null);
    setRunningScan(true);
    try {
      const created = await runLeakInvestigation({
        fileName: uploadedFileName || 'pasted_suspected_leak.csv',
        datasetLabel,
        csvContent: suspectedCsv,
        notes: caseNotes,
      });
      setSelectedCaseId(created.id);
    } finally {
      setRunningScan(false);
    }
  };

  const handleExportEvidenceReport = (inv: LeakInvestigation) => {
    const top = inv.candidates[0];
    const lines = [
      '====================================================================',
      'RECYTRACE — LEAKAGE INVESTIGATION EVIDENCE REPORT',
      '====================================================================',
      `Case Code:          ${inv.caseCode}`,
      `Status:             ${inv.status.toUpperCase()}`,
      `Initiated By:       ${inv.initiatorName}`,
      `Timestamp (UTC):    ${inv.createdAt}`,
      `Dataset Label:      ${inv.datasetLabel}`,
      `Uploaded File:      ${inv.uploadedFileName} (${inv.uploadedRowCount} rows)`,
      `Uploaded SHA-256:   ${inv.uploadedFileHash}`,
      '',
      '--- CANDIDATE ATTRIBUTION SUMMARY ---',
      `Candidate Export:   ${inv.matchedExportCode}`,
      `Associated Account: ${inv.matchedOwnerName}`,
      `Evidence Score:     ${inv.evidenceScore.toFixed(2)} / 1.00`,
      `Exact Hash Match:   ${inv.exactHashMatch ? 'YES (Unmodified)' : 'NO (Modified / Tampered Copy)'}`,
      `Formula Summary:    ${inv.signalSummary}`,
      '',
      '--- CHANNEL-BY-CHANNEL FORENSIC BREAKDOWN ---',
      ...(top?.signals ?? []).map(
        (s) =>
          `* ${s.label}: score=${s.score.toFixed(2)}, weight=${s.weight.toFixed(2)}, contrib=${s.contribution.toFixed(2)} — ${s.evidenceDetail}`
      ),
      '',
      '--- INVESTIGATOR NOTES ---',
      inv.notes,
      '',
      'DISCLAIMER: A canary fingerprint association is investigative evidence',
      'identifying a candidate distribution record. It is NOT standalone legal',
      'proof of who disclosed the file and requires human compliance review.',
      '====================================================================',
    ];
    downloadTextReport(`${inv.caseCode.toLowerCase()}_evidence_report.txt`, lines.join('\n'));
  };

  const handleVerifyAuditChain = () => {
    setVerifyingChain(true);
    try {
      const res = verifyAuditChain(auditLogs);
      setChainResult(res);
    } finally {
      setVerifyingChain(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) =>
      `${l.actorName} ${l.action} ${l.resourceId} ${l.summary} ${l.currentHash}`
        .toLowerCase()
        .includes(q)
    );
  }, [auditLogs, auditSearch]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs text-sky-400 font-medium">
            Security & Digital Forensics Console · Evidence Integrity + Canary DLP
          </p>
          <h1 className="text-2xl font-bold text-slate-50 mt-0.5">
            {activeTab === 'forensics' && 'PCB Digital Forensics & SHA-256 Verification'}
            {activeTab === 'investigations' && 'Canary CSV Leakage Investigation Center'}
            {activeTab === 'distributions' && 'Protected Exports & Canary Allocation'}
            {activeTab === 'audit' && 'Tamper-Evident Hash-Chained Audit Trail'}
          </h1>
        </div>
        <span className="text-xs font-mono text-slate-400 tabular-nums">
          {evidenceRecords.length} sealed files · {investigations.length} leak cases · {auditLogs.length} audit links
        </span>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg w-fit">
        {(
          [
            ['forensics', `PCB Forensics (${evidenceRecords.length})`],
            ['investigations', `Leak Investigation (${investigations.length})`],
            ['distributions', `Protected Exports (${protectedExports.length})`],
            ['audit', `Audit Chain (${auditLogs.length})`],
          ] as Array<[SecurityTab, string]>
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

      {/* TAB 1: PCB DIGITAL FORENSICS (PHASE 5) */}
      {activeTab === 'forensics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Register Original Forensic Evidence */}
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-100">
                  Register Original PCB Evidence
                </h2>
                <FileKey2 className="w-4 h-4 text-sky-400" />
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Stores the exact untouched bytes in private Firebase Storage (`forensics/`), computes the trusted server SHA-256 digest, and binds it to the listing&apos;s unique PCB ID.
              </p>

              <div className="space-y-3">
                <div>
                  <label htmlFor="for-listing" className="block text-xs text-slate-400 mb-1">
                    Target PCB Listing
                  </label>
                  <select
                    id="for-listing"
                    value={selectedListingId}
                    onChange={(e) => setSelectedListingId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-xs text-slate-100"
                  >
                    {listings.length === 0 && (
                      <option value="">No live listings available</option>
                    )}
                    {listings.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.pcbId} — {l.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="for-type" className="block text-xs text-slate-400 mb-1">
                    Evidence Classification
                  </label>
                  <select
                    id="for-type"
                    value={evidenceType}
                    onChange={(e) =>
                      setEvidenceType(
                        e.target.value as 'original_pcb_photo' | 'supporting_document'
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-xs text-slate-100"
                  >
                    <option value="original_pcb_photo">Original PCB Photograph (Untouched)</option>
                    <option value="supporting_document">Supporting Certificate / Form-6 PDF</option>
                  </select>
                </div>

                <input
                  ref={registerEvidenceInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleRegisterEvidenceFile}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={registeringEvidence || listings.length === 0}
                  onClick={() => registerEvidenceInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-50"
                >
                  {registeringEvidence ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  {registeringEvidence
                    ? `Uploading & Sealing SHA-256 (${registerProgress}%)...`
                    : 'Upload & Seal Original Forensic Evidence'}
                </button>

                {registerError && (
                  <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                    {registerError}
                  </p>
                )}
              </div>
            </div>

            {/* Verify Any File Against Registered PCB ID */}
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-100">
                  Verify File Integrity (SHA-256)
                </h2>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Compare a candidate photograph or PDF against the sealed SHA-256 record for a PCB ID. Even a 1-byte modification produces a MISMATCH verdict.
              </p>

              <div className="space-y-3">
                <div>
                  <label htmlFor="verify-pcb-id" className="block text-xs text-slate-400 mb-1">
                    Registered PCB ID
                  </label>
                  <input
                    id="verify-pcb-id"
                    type="text"
                    value={verifyPcbId}
                    onChange={(e) => setVerifyPcbId(e.target.value.toUpperCase())}
                    placeholder="PCB-2026-XXXXXX"
                    className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-xs font-mono text-slate-100 uppercase"
                  />
                </div>

                <input
                  ref={verifyFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleVerifyEvidenceFile}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={verifyingFile}
                  onClick={() => verifyFileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-slate-800 text-slate-100 font-semibold text-xs hover:bg-slate-700 disabled:opacity-50"
                >
                  {verifyingFile ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSearch className="w-4 h-4" />
                  )}
                  {verifyingFile ? 'Computing SHA-256...' : 'Select File to Verify Against Record'}
                </button>
              </div>

              {verifyResult && (
                <div
                  className={`rounded-lg border p-4 space-y-2 text-xs ${
                    verifyResult.verdict === 'MATCH'
                      ? 'bg-emerald-950/30 border-emerald-800/70'
                      : verifyResult.verdict === 'MISMATCH'
                        ? 'bg-rose-950/35 border-rose-800/70'
                        : 'bg-amber-950/30 border-amber-800/70'
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono font-semibold text-sm">
                    {verifyResult.verdict === 'MATCH' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : verifyResult.verdict === 'MISMATCH' ? (
                      <XCircle className="w-4 h-4 text-rose-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                    )}
                    <span className="text-slate-100">VERDICT: {verifyResult.verdict}</span>
                  </div>
                  <p className="text-slate-300">{verifyResult.detail}</p>
                  {verifyResult.computedHash && (
                    <div className="font-mono text-[11px] bg-[#090E1A] rounded p-2.5 space-y-1 break-all">
                      <p className="text-slate-400">
                        Submitted: <span className="text-slate-200">{verifyResult.computedHash}</span>
                      </p>
                      {verifyResult.registeredHash && (
                        <p className="text-slate-400">
                          Registered:{' '}
                          <span className="text-emerald-300">{verifyResult.registeredHash}</span>
                        </p>
                      )}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400 pt-1">{verifyResult.disclaimer}</p>
                </div>
              )}
            </div>
          </div>

          {/* Registered Evidence Ledger */}
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Registered Immutable Evidence Records ({evidenceRecords.length})
              </h2>
              <span className="text-[11px] text-slate-400">
                Private Firebase Storage (`forensics/`) · Update/Delete Blocked
              </span>
            </div>
            {evidenceRecords.length === 0 ? (
              <p className="p-6 text-xs text-slate-400">No forensic evidence files registered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 bg-[#0B1120]">
                      <th className="py-2.5 px-4 font-medium">PCB ID</th>
                      <th className="py-2.5 px-3 font-medium">File / Type</th>
                      <th className="py-2.5 px-3 font-medium">Uploader</th>
                      <th className="py-2.5 px-3 font-medium">SHA-256 Digest</th>
                      <th className="py-2.5 px-4 font-medium">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {evidenceRecords.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-900/40">
                        <td className="py-2.5 px-4 font-mono text-amber-300 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setVerifyPcbId(rec.pcbId)}
                            className="hover:underline"
                          >
                            {rec.pcbId}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-slate-200">
                          {rec.fileName}
                          <p className="text-[11px] text-slate-500">
                            {rec.evidenceType} · {Math.round(rec.byteSize / 1024)} KB
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">{rec.uploaderName}</td>
                        <td className="py-2.5 px-3 font-mono text-emerald-300">
                          {rec.sha256Hash.slice(0, 18)}…
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                          {new Date(rec.serverTimestamp).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Verification Checks */}
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800">
              <h2 className="text-sm font-semibold text-slate-100">
                Verification History ({verificationRecords.length})
              </h2>
            </div>
            {verificationRecords.length === 0 ? (
              <p className="p-6 text-xs text-slate-400">No file verifications executed yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 bg-[#0B1120]">
                      <th className="py-2.5 px-4 font-medium">PCB ID</th>
                      <th className="py-2.5 px-3 font-medium">Verdict</th>
                      <th className="py-2.5 px-3 font-medium">Submitted File</th>
                      <th className="py-2.5 px-3 font-medium">Verifier</th>
                      <th className="py-2.5 px-4 font-medium">Verified At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {verificationRecords.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2.5 px-4 font-mono text-slate-200">{v.pcbId}</td>
                        <td className="py-2.5 px-3 font-mono">
                          <span
                            className={
                              v.result === 'MATCH'
                                ? 'text-emerald-400'
                                : v.result === 'MISMATCH'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }
                          >
                            {v.result}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">{v.submittedFileName}</td>
                        <td className="py-2.5 px-3 text-slate-400">{v.verifierName}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                          {new Date(v.serverTimestamp).toLocaleString('en-IN')}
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

      {/* TAB 2: LEAKAGE INVESTIGATION CENTER (PRESERVED CANARY ENGINE) */}
      {activeTab === 'investigations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleRunInvestigation}
              className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-100">
                  Analyze Suspected Leaked CSV
                </h2>
                <FileSearch className="w-4 h-4 text-sky-400" />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Suspected CSV
                </button>
                {protectedExports.slice(0, 2).map((exp) => (
                  <button
                    key={exp.id}
                    type="button"
                    onClick={() => handleLoadTamperedSample(exp.exportCode)}
                    className="px-2.5 py-2 rounded-lg border border-slate-700 text-[11px] font-mono text-slate-300 hover:bg-slate-800 transition-colors"
                  >
                    Load Tampered {exp.exportCode}
                  </button>
                ))}
              </div>

              {uploadedFileName && (
                <p className="text-xs font-mono text-emerald-400">
                  Loaded file: {uploadedFileName}
                </p>
              )}

              <div>
                <label htmlFor="inv-dataset-label" className="block text-xs text-slate-400 mb-1">
                  Incident Dataset Label
                </label>
                <input
                  id="inv-dataset-label"
                  type="text"
                  value={datasetLabel}
                  onChange={(e) => setDatasetLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="inv-csv-paste" className="block text-xs text-slate-400 mb-1">
                  Suspected CSV Content
                </label>
                <textarea
                  id="inv-csv-paste"
                  rows={5}
                  value={suspectedCsv}
                  onChange={(e) => setSuspectedCsv(e.target.value)}
                  placeholder="Upload a CSV file or paste suspected leaked CSV content here..."
                  className="w-full p-3 rounded-lg bg-[#090E1A] border border-slate-800 text-xs font-mono text-slate-200 placeholder:text-slate-600"
                />
              </div>

              <div>
                <label htmlFor="inv-notes" className="block text-xs text-slate-400 mb-1">
                  Source Context / Investigation Notes
                </label>
                <input
                  id="inv-notes"
                  type="text"
                  value={caseNotes}
                  onChange={(e) => setCaseNotes(e.target.value)}
                  placeholder="Where was this file discovered?"
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
                />
              </div>

              {scanError && (
                <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                  {scanError}
                </p>
              )}

              <button
                type="submit"
                disabled={runningScan}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-60 transition-colors"
              >
                <Fingerprint className="w-4 h-4" />
                {runningScan ? 'Running Multi-Channel Analysis...' : 'Run Canary Attribution Analysis'}
              </button>
            </form>

            <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-800">
                <h2 className="text-sm font-semibold text-slate-100">Investigation History</h2>
              </div>
              {investigations.length === 0 ? (
                <p className="p-5 text-xs text-slate-400">No leak investigations recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-800 max-h-[340px] overflow-y-auto">
                  {investigations.map((inv) => {
                    const selected = activeCase?.id === inv.id;
                    return (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => setSelectedCaseId(inv.id)}
                        className={`w-full text-left px-5 py-3.5 transition-colors ${
                          selected ? 'bg-slate-800/80' : 'hover:bg-slate-900/50'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="text-slate-100 font-semibold">{inv.caseCode}</span>
                          <span
                            className={
                              inv.evidenceScore >= 0.7
                                ? 'text-amber-400'
                                : inv.evidenceScore >= 0.35
                                  ? 'text-sky-400'
                                  : 'text-slate-400'
                            }
                          >
                            Score {inv.evidenceScore.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1 truncate">{inv.datasetLabel}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                          Candidate: {inv.matchedExportCode} · {inv.status.replace('_', ' ')}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-5">
            {activeCase ? (
              <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <p className="text-xs font-mono text-amber-400">
                      Investigation #{activeCase.caseCode} · Initiated by {activeCase.initiatorName}
                    </p>
                    <h2 className="text-xl font-bold text-slate-50 mt-1">
                      {activeCase.evidenceScore >= 0.35
                        ? 'Potential Candidate Match'
                        : 'No Significant Attribution Match'}
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">{activeCase.datasetLabel}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label="Incident status"
                      value={activeCase.status}
                      onChange={(e) =>
                        void updateInvestigationStatus(
                          activeCase.id,
                          e.target.value as InvestigationStatus
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#090E1A] border border-slate-700 text-xs text-slate-100"
                    >
                      <option value="open">Open</option>
                      <option value="under_investigation">Under Investigation</option>
                      <option value="resolved">Resolved</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleExportEvidenceReport(activeCase)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Evidence Report
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-[#090E1A] border border-slate-800 rounded-lg p-4">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-400">Candidate Export</p>
                    <p className="text-base font-mono font-semibold text-amber-300 mt-1 truncate">
                      {activeCase.matchedExportCode === 'NO_SIGNIFICANT_MATCH'
                        ? 'No Match'
                        : activeCase.matchedExportCode}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Associated Account</p>
                    <p className="text-sm font-medium text-slate-100 mt-1 truncate">
                      {activeCase.matchedOwnerName}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Evidence Score</p>
                    <p className="text-xl font-mono font-bold text-amber-400 mt-0.5 tabular-nums">
                      {activeCase.evidenceScore.toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">File Integrity</p>
                    <p
                      className={`text-xs font-mono mt-1.5 ${
                        activeCase.exactHashMatch ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {activeCase.exactHashMatch ? 'Exact SHA-256' : 'Modified Copy'}
                    </p>
                  </div>
                </div>

                {activeCase.candidates[0] && (
                  <div className="space-y-2.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Forensic Signal Breakdown ({activeCase.candidates[0].exportCode})
                    </h3>
                    <div className="border border-slate-800 rounded-lg divide-y divide-slate-800">
                      {activeCase.candidates[0].signals.map((sig) => (
                        <div key={sig.channel} className="p-3.5 space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-slate-100">{sig.label}</span>
                            <span className="font-mono text-slate-300 tabular-nums">
                              Signal {Math.round(sig.score * 100)}%
                              {sig.weight > 0 && ` · Weight ${Math.round(sig.weight * 100)}%`}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                sig.score >= 0.7
                                  ? 'bg-amber-400'
                                  : sig.score > 0
                                    ? 'bg-sky-400'
                                    : 'bg-slate-700'
                              }`}
                              style={{ width: `${Math.round(sig.score * 100)}%` }}
                            />
                          </div>
                          <p className="text-xs text-slate-400 pt-0.5">{sig.evidenceDetail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-[#090E1A] border border-slate-800 rounded-lg p-4 flex items-start gap-3 text-xs text-slate-400">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong className="text-slate-200">Investigative Evidence Policy:</strong> A canary fingerprint association identifies a candidate export lineage and supports structured compliance review. It is not standalone legal proof of intentional disclosure.
                  </p>
                </div>
              </div>
            ) : (
              <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-12 text-center">
                <ShieldAlert className="w-8 h-8 text-slate-500 mx-auto mb-3" />
                <p className="text-sm text-slate-300">
                  Upload a suspected CSV on the left to initiate forensic canary attribution.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PROTECTED EXPORTS & CANARY DISTRIBUTION LEDGER */}
      {activeTab === 'distributions' && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h2 className="text-base font-semibold text-slate-100">
              Canary Distribution Records & Decoy Registry
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Restricted to Security Administrators. Decoy SKUs and canary seeds are never exposed publicly.
            </p>
          </div>
          {protectedExports.length === 0 ? (
            <p className="p-6 text-xs text-slate-400">No protected CSV exports logged yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                    <th className="py-3 px-5 font-medium">Export</th>
                    <th className="py-3 px-3 font-medium">Owner / Recipient</th>
                    <th className="py-3 px-3 font-medium">Fingerprint</th>
                    <th className="py-3 px-3 font-medium">Allocated Decoy SKUs</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium text-right">Governance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {protectedExports.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-900/40">
                      <td className="py-3 px-5 font-mono text-xs">
                        <p className="font-semibold text-slate-100">{exp.exportCode}</p>
                        <p className="text-slate-500 capitalize">{exp.datasetType}</p>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <p className="text-slate-100">{exp.ownerName}</p>
                        <p className="text-slate-400">{exp.recipientLabel}</p>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-amber-300">
                        {exp.fingerprintRef}
                        <p className="text-[11px] text-slate-500">{exp.channels.length} channels</p>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-300">
                        {exp.decoySkus.length > 0 ? exp.decoySkus.join(', ') : 'None'}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs">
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
                      <td className="py-3 px-5 text-right">
                        <select
                          aria-label={`Set status for ${exp.exportCode}`}
                          value={exp.status}
                          onChange={(e) =>
                            void updateExportStatus(exp.id, e.target.value as typeof exp.status)
                          }
                          className="px-2.5 py-1 rounded bg-[#090E1A] border border-slate-700 text-xs text-slate-200"
                        >
                          <option value="protected">Protected</option>
                          <option value="flagged">Flagged</option>
                          <option value="revoked">Revoked</option>
                          <option value="expired">Expired</option>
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

      {/* TAB 4: TAMPER-EVIDENT HASH-CHAINED AUDIT TRAIL (PHASE 6) */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Tamper-Evident Audit Chain Verifier
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">{AUDIT_CHAIN_EXPLANATION}</p>
              </div>
              <button
                type="button"
                disabled={verifyingChain}
                onClick={handleVerifyAuditChain}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {verifyingChain ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                Verify Hash Chain ({auditLogs.length} entries)
              </button>
            </div>

            {chainResult && (
              <div
                className={`rounded-lg border px-4 py-3 text-xs flex items-start gap-2.5 ${
                  chainResult.valid
                    ? 'bg-emerald-950/35 border-emerald-800/70 text-emerald-200'
                    : 'bg-rose-950/40 border-rose-800/70 text-rose-200'
                }`}
              >
                {chainResult.valid ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-semibold">
                    {chainResult.valid
                      ? `Audit Chain Intact — ${chainResult.checkedCount} sequential SHA-256 links verified.`
                      : `Tampering Detected at link #${chainResult.brokenAtIndex ?? '?'} (${chainResult.brokenEntryId ?? 'unknown'}).`}
                  </p>
                  <p className="mt-1 opacity-90">{chainResult.reason}</p>
                </div>
              </div>
            )}
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ScrollText className="w-4 h-4 text-sky-400" />
                <h2 className="text-base font-semibold text-slate-100">
                  Append-Only Hash-Chained Audit Log
                </h2>
              </div>
              <input
                aria-label="Filter audit logs"
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter actor, action, resource, or hash..."
                className="px-3 py-1.5 rounded-lg bg-[#090E1A] border border-slate-800 text-xs text-slate-100 w-full sm:w-64"
              />
            </div>
            {filteredLogs.length === 0 ? (
              <p className="p-6 text-xs text-slate-400">No audit entries recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 bg-[#0B1120]">
                      <th className="py-3 px-4 font-medium">#</th>
                      <th className="py-3 px-3 font-medium">Timestamp</th>
                      <th className="py-3 px-3 font-medium">Actor</th>
                      <th className="py-3 px-3 font-medium">Action</th>
                      <th className="py-3 px-3 font-medium">Resource</th>
                      <th className="py-3 px-3 font-medium">Current Hash</th>
                      <th className="py-3 px-4 font-medium">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-4 font-mono text-slate-500">{log.sequence}</td>
                        <td className="py-3 px-3 font-mono text-slate-400 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </td>
                        <td className="py-3 px-3 text-slate-200 whitespace-nowrap">
                          {log.actorName}
                          <span className="text-slate-500 ml-1">· {log.actorRole}</span>
                        </td>
                        <td className="py-3 px-3 font-mono text-amber-300 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                          {log.resourceId}
                        </td>
                        <td
                          title={`prev: ${log.previousHash}\ncurr: ${log.currentHash}`}
                          className="py-3 px-3 font-mono text-emerald-400 whitespace-nowrap"
                        >
                          {log.currentHash ? `${log.currentHash.slice(0, 12)}…` : 'legacy'}
                        </td>
                        <td className="py-3 px-4 text-slate-300">{log.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
