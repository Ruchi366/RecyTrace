import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  FileKey2,
  Grid,
  Loader2,
  LogIn,
  Plus,
  ScanSearch,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRecyTrace } from '../../context/RecyTraceContext';
import { LAB_SPECIMENS } from '../../data/seedData';
import { generateUniquePcbId } from '../../lib/forensics';
import {
  BOARD_CATEGORIES,
  calculatePcbValuation,
  formatInr,
  SUPPORTED_PCB_COMPONENTS,
} from '../../lib/valuation';
import { ImageUploadDropzone } from '../ImageUploadDropzone';
import { PcbQrCodeCard } from '../PcbQrCodeCard';
import type {
  BoardCondition,
  ListingImage,
  PcbAnalysisResult,
  PcbComponent,
  PcbListing,
  TestingStatus,
} from '../../types/recytrace';

interface PcbAnalyzerViewProps {
  onListingPublished?: () => void;
  onOpenAuth: (mode?: 'signin' | 'register') => void;
  onVerifyPcb: (pcbId: string) => void;
}

export function PcbAnalyzerView({
  onListingPublished,
  onOpenAuth,
  onVerifyPcb,
}: PcbAnalyzerViewProps) {
  const { listings, currentUser, createListing, registerPcbEvidence } = useRecyTrace();
  const opticalFileRef = useRef<HTMLInputElement>(null);
  const forensicFileRef = useRef<HTMLInputElement>(null);

  const [draftPcbId, setDraftPcbId] = useState<string>(() => generateUniquePcbId());
  const [uploadedImages, setUploadedImages] = useState<ListingImage[]>([]);
  const [selectedSpecimenKey, setSelectedSpecimenKey] = useState<string>('telecom_rf');
  const [opticalDataUrl, setOpticalDataUrl] = useState<string | null>(null);
  const [opticalMime, setOpticalMime] = useState<string>('image/jpeg');
  const [showGridOverlay, setShowGridOverlay] = useState(true);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisMeta, setAnalysisMeta] = useState<{
    summary: string;
    limitations: string[];
    modelSource: string;
  } | null>(null);

  // Editable Seller Listing & Component State
  const [title, setTitle] = useState('5G Telecom RF Baseband FPGA PCB Lot');
  const [category, setCategory] = useState<string>('Telecom RF / Baseband Board');
  const [manufacturer, setManufacturer] = useState('Xilinx / Nokia OEM');
  const [modelNumber, setModelNumber] = useState('VU13P-RF-BB09');
  const [condition, setCondition] = useState<BoardCondition>('Grade A - Intact');
  const [testingStatus, setTestingStatus] = useState<TestingStatus>('Power-On Verified');
  const [quantity, setQuantity] = useState<number>(6);
  const [weightGrams, setWeightGrams] = useState<number>(640);
  const [askingPrice, setAskingPrice] = useState<string>('2450');
  const [location, setLocation] = useState(
    currentUser ? `${currentUser.city}, ${currentUser.state}` : ''
  );
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [description, setDescription] = useState(
    'Inspected circuit board assembly with intact silicon, clean connector contacts, and documented component breakdown.'
  );

  const [components, setComponents] = useState<PcbComponent[]>([
    { ...SUPPORTED_PCB_COMPONENTS[0], count: 2, confidence: 0.94 },
    { ...SUPPORTED_PCB_COMPONENTS[6], count: 6, confidence: 0.92 },
    { ...SUPPORTED_PCB_COMPONENTS[5], count: 6, confidence: 0.86 },
  ]);
  const [newCompCode, setNewCompCode] = useState<string>(SUPPORTED_PCB_COMPONENTS[4].code);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishedListing, setPublishedListing] = useState<PcbListing | null>(null);
  const [publishing, setPublishing] = useState(false);

  // Immediate forensic evidence sealing after publish
  const [sealingEvidence, setSealingEvidence] = useState(false);
  const [sealProgress, setSealProgress] = useState(0);
  const [sealedHash, setSealedHash] = useState<string | null>(null);
  const [sealError, setSealError] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser && !location) {
      setLocation(`${currentUser.city}, ${currentUser.state}`);
    }
  }, [currentUser, location]);

  const activeSpecimen =
    LAB_SPECIMENS.find((s) => s.key === selectedSpecimenKey) ?? LAB_SPECIMENS[0];

  // Prioritize real uploaded Firebase Storage photo or local preview over specimen preset
  const previewImageUrl =
    uploadedImages[0]?.downloadUrl || opticalDataUrl || activeSpecimen.imageUrl;

  const valuation = useMemo(
    () =>
      calculatePcbValuation({
        category,
        condition,
        testingStatus,
        quantity,
        weightGrams,
        components,
        comparableListings: listings,
      }),
    [category, condition, testingStatus, quantity, weightGrams, components, listings]
  );

  const handleSelectSpecimen = (key: string) => {
    const spec = LAB_SPECIMENS.find((s) => s.key === key);
    if (!spec) return;
    setSelectedSpecimenKey(key);
    setOpticalDataUrl(null);
    setTitle(`${spec.label} Lot`);
    setCategory(spec.category);
    setManufacturer(spec.manufacturer);
    setModelNumber(spec.modelNumber);
    setWeightGrams(spec.weightGrams);
    setAnalysisMeta(null);
    setAnalysisError(null);
  };

  const handleOpticalFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAnalysisError('Please upload a JPG, PNG, or WebP photograph of a PCB.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setAnalysisError('Image exceeds 8MB limit. Please compress and try again.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setOpticalDataUrl(String(reader.result));
      setOpticalMime(file.type);
      setTitle(`PCB Lot — ${file.name.replace(/\.[^.]+$/, '')}`);
      setAnalysisError(null);
      setAnalysisMeta(null);
    };
    reader.readAsDataURL(file);
  };

  const handleRunVisionAnalysis = async () => {
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const payload = opticalDataUrl
        ? { imageBase64: opticalDataUrl, mimeType: opticalMime }
        : { specimenKey: selectedSpecimenKey };

      const res = await fetch('/api/pcb/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Optical PCB inspection request failed.');
      }

      const result = data as PcbAnalysisResult;
      setCategory(result.boardCategory);
      setManufacturer(result.suggestedManufacturer);
      setModelNumber(result.suggestedModel);
      setCondition(result.assessedCondition);
      setWeightGrams(result.estimatedWeightGrams);
      if (result.components.length > 0) {
        setComponents(result.components);
      }
      setAnalysisMeta({
        summary: result.inspectionSummary,
        limitations: result.limitations,
        modelSource: result.modelSource,
      });

      const nextVal = calculatePcbValuation({
        category: result.boardCategory,
        condition: result.assessedCondition,
        testingStatus,
        quantity,
        weightGrams: result.estimatedWeightGrams,
        components: result.components.length > 0 ? result.components : components,
        comparableListings: listings,
      });
      setAskingPrice(String(nextVal.midpointEstimate));
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'Unable to run optical PCB analysis. You can manually adjust components below.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleComponentCountChange = (code: string, delta: number) => {
    setComponents((prev) =>
      prev
        .map((c) => (c.code === code ? { ...c, count: Math.max(0, c.count + delta) } : c))
        .filter((c) => c.count > 0)
    );
  };

  const handleAddComponent = () => {
    const spec = SUPPORTED_PCB_COMPONENTS.find((c) => c.code === newCompCode);
    if (!spec) return;
    setComponents((prev) => {
      const exists = prev.find((c) => c.code === spec.code);
      if (exists) {
        return prev.map((c) => (c.code === spec.code ? { ...c, count: c.count + 1 } : c));
      }
      return [...prev, { ...spec, count: 1, confidence: 1.0 }];
    });
  };

  const canPublish =
    currentUser && (currentUser.role === 'seller' || currentUser.role === 'platform_admin');

  const handlePublishListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishError(null);
    if (!currentUser) {
      onOpenAuth('signin');
      return;
    }
    if (!canPublish) {
      setPublishError('Only registered Seller or Platform Admin accounts can publish PCB listings.');
      return;
    }

    const parsedPrice = Number(askingPrice);
    if (title.trim().length < 3) {
      setPublishError('Listing title must be at least 3 characters.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setPublishError('Enter a valid seller asking price in INR.');
      return;
    }
    if (quantity < 1) {
      setPublishError('Quantity must be at least 1 board.');
      return;
    }
    if (location.trim().length < 2) {
      setPublishError('Pickup location is required.');
      return;
    }
    if (uploadedImages.length === 0) {
      setPublishError(
        'Please upload at least one real PCB photograph to Firebase Storage above before publishing. Built-in specimens are for AI optical testing only.'
      );
      return;
    }

    setPublishing(true);
    setSealedHash(null);
    setSealError(null);
    try {
      const created = await createListing({
        pcbId: draftPcbId,
        title: title.trim(),
        category,
        manufacturer: manufacturer.trim(),
        modelNumber: modelNumber.trim(),
        condition,
        testingStatus,
        quantity,
        weightGrams,
        referenceValue: valuation.referenceValue,
        estimatedMin: valuation.estimatedMin,
        estimatedMax: valuation.estimatedMax,
        askingPrice: Math.round(parsedPrice),
        location: location.trim(),
        description: description.trim(),
        imageUrl: uploadedImages[0].downloadUrl,
        images: uploadedImages,
        components,
        status: 'available',
        visibility,
        inspectionStatus: analysisMeta ? 'ai_inspected' : 'manual_verified',
        evidenceStatus: 'unregistered',
      });
      setPublishedListing(created);
      // Allocate fresh PCB ID for next listing
      setDraftPcbId(generateUniquePcbId());
      setUploadedImages([]);
      onListingPublished?.();
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Failed to publish listing.');
    } finally {
      setPublishing(false);
    }
  };

  const handleSealOriginalEvidence = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !publishedListing) return;
    setSealingEvidence(true);
    setSealError(null);
    setSealProgress(5);
    try {
      const record = await registerPcbEvidence({
        pcbId: publishedListing.pcbId,
        listingId: publishedListing.id,
        file,
        evidenceType: 'original_pcb_photo',
        onProgress: setSealProgress,
      });
      setSealedHash(record.sha256Hash);
    } catch (err) {
      setSealError(err instanceof Error ? err.message : 'Failed to register forensic evidence.');
    } finally {
      setSealingEvidence(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <p className="text-xs font-mono text-amber-400">
            Draft PCB ID: {draftPcbId} · Optical Inspection & Valuation Engine
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50 mt-1">
            2D PCB Optical Analyzer & Listing Studio
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Upload real PCB photos to Firebase Storage, run Gemini Vision component detection, adjust counts manually, and publish with a unique QR verification ID.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <input
            ref={opticalFileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleOpticalFileInput}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => opticalFileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 text-slate-200 text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Inspect Local Photo
          </button>
          <button
            type="button"
            onClick={handleRunVisionAnalysis}
            disabled={analyzing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {analyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ScanSearch className="w-4 h-4" />
            )}
            {analyzing ? 'Inspecting PCB...' : 'Analyze PCB Components'}
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Optical Inspection Stage + Component Editor */}
        <div className="lg:col-span-7 space-y-6">
          {/* Specimen Viewport */}
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-mono text-slate-300">
                <span>Optical Target:</span>
                <span className="text-slate-100 font-medium">
                  {uploadedImages.length > 0
                    ? `Uploaded Photo (${uploadedImages.length})`
                    : opticalDataUrl
                      ? 'Local Inspection Photo'
                      : `Test Preset: ${activeSpecimen.modelNumber}`}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-emerald-400 tabular-nums">
                  Est. {formatInr(valuation.estimatedMin)}–{formatInr(valuation.estimatedMax)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowGridOverlay((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
              >
                <Grid className="w-3.5 h-3.5" />
                {showGridOverlay ? 'Hide Grid' : 'Show Grid'}
              </button>
            </div>

            <div className="relative bg-[#070B14] aspect-[16/10] overflow-hidden flex items-center justify-center">
              <img
                src={previewImageUrl}
                alt="PCB board under optical inspection"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-3"
              />
              {showGridOverlay && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-25"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)',
                    backgroundSize: '48px 48px',
                  }}
                />
              )}
              {analyzing && (
                <div className="absolute inset-0 bg-[#090E1A]/80 flex flex-col items-center justify-center gap-3">
                  <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
                  <p className="text-sm font-medium text-slate-100">
                    Running Gemini Vision inspection on PCB components...
                  </p>
                </div>
              )}
            </div>

            {/* Lab Specimen Selector Bar (Clearly marked as optical test presets only) */}
            <div className="p-4 border-t border-slate-800 bg-[#0B1120]">
              <p className="text-xs text-slate-400 mb-2.5">
                Optical AI test presets (for testing detection only — real listings require your own uploaded PCB photos in Firebase Storage):
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {LAB_SPECIMENS.map((spec) => {
                  const isActive =
                    uploadedImages.length === 0 &&
                    !opticalDataUrl &&
                    selectedSpecimenKey === spec.key;
                  return (
                    <button
                      key={spec.key}
                      type="button"
                      onClick={() => handleSelectSpecimen(spec.key)}
                      className={`text-left p-2 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-slate-800/90 border-amber-500/70 text-slate-100'
                          : 'bg-[#0F172A] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <div className="aspect-[4/3] rounded overflow-hidden mb-1.5 bg-slate-900">
                        <img
                          src={spec.imageUrl}
                          alt={spec.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <p className="text-xs font-medium truncate">{spec.label}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {analysisError && (
            <div className="bg-rose-950/40 border border-rose-900/70 rounded-xl p-4 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="text-sm text-rose-200 space-y-1">
                <p className="font-medium">Optical analysis notice</p>
                <p className="text-xs text-rose-300">{analysisError}</p>
              </div>
            </div>
          )}

          {analysisMeta && (
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-100">
                  Optical Inspection Findings
                </h2>
                <span className="text-xs font-mono text-emerald-400">
                  Model: {analysisMeta.modelSource}
                </span>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">{analysisMeta.summary}</p>
              {analysisMeta.limitations.length > 0 && (
                <div className="pt-2 border-t border-slate-800 space-y-1">
                  <p className="text-xs font-medium text-amber-400">
                    Disclosed Assessment Limitations
                  </p>
                  <ul className="list-disc list-inside text-xs text-slate-400 space-y-1">
                    {analysisMeta.limitations.map((lim, idx) => (
                      <li key={idx}>{lim}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Component Identification & Manual Correction Table */}
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Detected Components & Manual Correction
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Supports {SUPPORTED_PCB_COMPONENTS.length} documented component classes. Adjust any miscounted component before publishing.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="add-component-select" className="sr-only">
                  Add supported PCB component
                </label>
                <select
                  id="add-component-select"
                  value={newCompCode}
                  onChange={(e) => setNewCompCode(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#090E1A] border border-slate-800 text-xs text-slate-200 max-w-[210px]"
                >
                  {SUPPORTED_PCB_COMPONENTS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} (₹{c.unitReferenceInr})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddComponent}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </div>

            {components.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center border border-dashed border-slate-800 rounded-lg">
                No components added yet. Run optical inspection or add components manually above.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2.5 pr-3 font-medium">Component Class</th>
                      <th className="py-2.5 px-3 font-medium text-right">Ref Unit</th>
                      <th className="py-2.5 px-3 font-medium text-right">Confidence</th>
                      <th className="py-2.5 px-3 font-medium text-center">Count</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {components.map((c) => (
                      <tr key={c.code} className="hover:bg-slate-900/50">
                        <td className="py-2.5 pr-3">
                          <p className="text-slate-100 font-medium">{c.name}</p>
                          <p className="text-slate-500 text-[11px]">{c.recoveryNotes}</p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-300 tabular-nums">
                          {formatInr(c.unitReferenceInr)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-400 tabular-nums">
                          {Math.round(c.confidence * 100)}%
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Decrease ${c.name} count`}
                              onClick={() => handleComponentCountChange(c.code, -1)}
                              className="w-6 h-6 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 font-mono"
                            >
                              -
                            </button>
                            <span className="w-7 text-center font-mono text-slate-100 tabular-nums">
                              {c.count}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase ${c.name} count`}
                              onClick={() => handleComponentCountChange(c.code, 1)}
                              className="w-6 h-6 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 font-mono"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${c.name}`}
                              onClick={() => handleComponentCountChange(c.code, -c.count)}
                              className="p-1 text-slate-500 hover:text-rose-400 ml-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono text-slate-100 tabular-nums">
                          {formatInr(c.count * c.unitReferenceInr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right: Valuation Breakdown + Real Firebase Storage Upload + Seller Approval Form */}
        <div className="lg:col-span-5 space-y-6">
          {/* Transparent Valuation Breakdown */}
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">
                Estimated Second-Hand Value Breakdown
              </h2>
              <Cpu className="w-4 h-4 text-amber-400" />
            </div>

            <div className="divide-y divide-slate-800/80 text-sm">
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-400">Component Reference Total</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {formatInr(valuation.componentReferenceTotal)}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-400">Board Category & Copper Base</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {formatInr(valuation.referenceValue - valuation.componentReferenceTotal)}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-400">
                  Condition Adjustment ({condition.split(' ')[0]} {condition.split(' ')[1]})
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    valuation.conditionAdjustment < 0 ? 'text-amber-400' : 'text-slate-200'
                  }`}
                >
                  {valuation.conditionAdjustment >= 0 ? '+' : ''}
                  {formatInr(valuation.conditionAdjustment)}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-400">Testing Status Adjustment</span>
                <span
                  className={`font-mono tabular-nums ${
                    valuation.testingAdjustment >= 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {valuation.testingAdjustment >= 0 ? '+' : ''}
                  {formatInr(valuation.testingAdjustment)}
                </span>
              </div>
            </div>

            <div className="bg-[#090E1A] border border-slate-800 rounded-lg p-4 space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">
                  Estimated Range (±{valuation.uncertaintyPct}%)
                </span>
                <span className="text-xl font-mono font-bold text-emerald-400 tabular-nums">
                  {formatInr(valuation.estimatedMin)} – {formatInr(valuation.estimatedMax)}
                </span>
              </div>
              <div className="flex items-baseline justify-between text-xs text-slate-400 font-mono tabular-nums">
                <span>Lot Total ({quantity} units)</span>
                <span>
                  {formatInr(valuation.totalLotMin)} – {formatInr(valuation.totalLotMax)}
                </span>
              </div>
            </div>
          </div>

          {/* Seller Approval & Real Firebase Storage Upload Form */}
          <form
            onSubmit={handlePublishListing}
            className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Seller Listing & Firebase Storage Photos
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Upload up to 6 real PCB photographs. Original uploads are stored directly in Firebase Storage—never replaced with specimen images.
              </p>
            </div>

            {/* Real Firebase Storage Multi-Image Dropzone */}
            <ImageUploadDropzone
              sellerUid={currentUser?.uid ?? null}
              pcbId={draftPcbId}
              images={uploadedImages}
              onChange={setUploadedImages}
              onPrimaryFileSelected={(file, previewDataUrl) => {
                setOpticalDataUrl(previewDataUrl);
                setOpticalMime(file.type || 'image/jpeg');
              }}
            />

            <div>
              <label htmlFor="pcb-title" className="block text-xs text-slate-400 mb-1">
                Listing Title
              </label>
              <input
                id="pcb-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pcb-category" className="block text-xs text-slate-400 mb-1">
                  Board Category
                </label>
                <select
                  id="pcb-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-200"
                >
                  {BOARD_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pcb-condition" className="block text-xs text-slate-400 mb-1">
                  Condition Grade
                </label>
                <select
                  id="pcb-condition"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as BoardCondition)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-200"
                >
                  {(
                    [
                      'Grade A - Intact',
                      'Grade B - Minor Wear',
                      'Grade C - Damaged / Salvage',
                      'Scrap / Recovery Only',
                    ] as BoardCondition[]
                  ).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pcb-manufacturer" className="block text-xs text-slate-400 mb-1">
                  Manufacturer
                </label>
                <input
                  id="pcb-manufacturer"
                  type="text"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="pcb-model" className="block text-xs text-slate-400 mb-1">
                  Model Number
                </label>
                <input
                  id="pcb-model"
                  type="text"
                  value={modelNumber}
                  onChange={(e) => setModelNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm font-mono text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="pcb-testing" className="block text-xs text-slate-400 mb-1">
                  Testing Status
                </label>
                <select
                  id="pcb-testing"
                  value={testingStatus}
                  onChange={(e) => setTestingStatus(e.target.value as TestingStatus)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-xs text-slate-200"
                >
                  {(
                    [
                      'Tested Functional',
                      'Power-On Verified',
                      'Untested',
                      'Non-Functional',
                    ] as TestingStatus[]
                  ).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pcb-qty" className="block text-xs text-slate-400 mb-1">
                  Quantity
                </label>
                <input
                  id="pcb-qty"
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm font-mono text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="pcb-weight" className="block text-xs text-slate-400 mb-1">
                  Weight (g)
                </label>
                <input
                  id="pcb-weight"
                  type="number"
                  min={20}
                  value={weightGrams}
                  onChange={(e) => setWeightGrams(Math.max(20, Number(e.target.value) || 200))}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm font-mono text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pcb-asking" className="block text-xs text-slate-400 mb-1">
                  Seller Asking Price (₹ / unit)
                </label>
                <input
                  id="pcb-asking"
                  type="number"
                  min={1}
                  value={askingPrice}
                  onChange={(e) => setAskingPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-amber-500/50 text-sm font-mono font-semibold text-amber-300"
                />
              </div>
              <div>
                <label htmlFor="pcb-visibility" className="block text-xs text-slate-400 mb-1">
                  Listing Visibility
                </label>
                <select
                  id="pcb-visibility"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                  className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-200"
                >
                  <option value="public">Public Marketplace</option>
                  <option value="private">Private Inventory Draft</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="pcb-location" className="block text-xs text-slate-400 mb-1">
                Pickup Location
              </label>
              <input
                id="pcb-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City, State"
                className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="pcb-desc" className="block text-xs text-slate-400 mb-1">
                Condition & Manifest Description
              </label>
              <textarea
                id="pcb-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100"
              />
            </div>

            {publishError && (
              <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                {publishError}
              </p>
            )}

            {!currentUser ? (
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
              >
                <LogIn className="w-4 h-4" />
                Sign In / Register as Seller to Publish
              </button>
            ) : (
              <button
                type="submit"
                disabled={publishing || !canPublish}
                className="w-full py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-50 transition-colors"
              >
                {publishing
                  ? 'Publishing to Firestore...'
                  : canPublish
                    ? 'Approve Valuation & Publish Listing'
                    : 'Seller Account Required to Publish'}
              </button>
            )}
          </form>

          {/* Post-Publish QR Code & Optional Forensic Evidence Registration */}
          {publishedListing && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/60 rounded-lg px-3.5 py-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Published to Firestore as <strong>{publishedListing.pcbId}</strong> ({publishedListing.sku}).
                </span>
              </div>

              <PcbQrCodeCard
                pcbId={publishedListing.pcbId}
                title={publishedListing.title}
                onOpenVerify={onVerifyPcb}
              />

              <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <FileKey2 className="w-4 h-4 text-sky-400" />
                  <span>Register Original Forensic Evidence (SHA-256)</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Preserve an untouched original photograph or certificate in private Firebase Storage with a server-attested SHA-256 hash linked to {publishedListing.pcbId}.
                </p>
                <input
                  ref={forensicFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleSealOriginalEvidence}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={sealingEvidence}
                  onClick={() => forensicFileRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 disabled:opacity-60"
                >
                  {sealingEvidence ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {sealingEvidence
                    ? `Uploading & Sealing (${sealProgress}%)...`
                    : 'Upload & Seal Original Evidence File'}
                </button>
                {sealedHash && (
                  <p className="text-[11px] font-mono text-emerald-400 break-all bg-[#090E1A] border border-emerald-900/50 rounded-lg p-2.5">
                    Sealed SHA-256: {sealedHash}
                  </p>
                )}
                {sealError && <p className="text-xs text-rose-400">{sealError}</p>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
