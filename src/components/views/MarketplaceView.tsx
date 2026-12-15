import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  LogIn,
  MapPin,
  Package,
  QrCode,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useRecyTrace } from '../../context/RecyTraceContext';
import { BOARD_CATEGORIES, formatInr } from '../../lib/valuation';
import type { BoardCondition, PcbListing, TestingStatus } from '../../types/recytrace';

interface MarketplaceViewProps {
  onOpenAuth: (mode?: 'signin' | 'register') => void;
  onVerifyPcb: (pcbId: string) => void;
  onOpenAnalyzer: () => void;
}

export function MarketplaceView({
  onOpenAuth,
  onVerifyPcb,
  onOpenAnalyzer,
}: MarketplaceViewProps) {
  const { currentUser, listings, savedListingIds, toggleSaveListing, createQuotation } =
    useRecyTrace();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [conditionFilter, setConditionFilter] = useState<string>('all');
  const [testingFilter, setTestingFilter] = useState<string>('all');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [onlySaved, setOnlySaved] = useState(false);

  const [selectedListing, setSelectedListing] = useState<PcbListing | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [requestType, setRequestType] = useState<'quotation' | 'purchase'>('quotation');
  const [requestedQty, setRequestedQty] = useState<string>('1');
  const [offeredPrice, setOfferedPrice] = useState<string>('');
  const [quoteMessage, setQuoteMessage] = useState('');
  const [quoteError, setQuoteError] = useState('');
  const [submittingQuote, setSubmittingQuote] = useState(false);

  const publicListings = useMemo(
    () => listings.filter((item) => item.visibility === 'public' && item.status !== 'flagged'),
    [listings]
  );

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const maxP = maxPrice ? Number(maxPrice) : null;

    return publicListings.filter((item) => {
      if (onlySaved && !savedListingIds.includes(item.id)) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (conditionFilter !== 'all' && item.condition !== conditionFilter) return false;
      if (testingFilter !== 'all' && item.testingStatus !== testingFilter) return false;
      if (maxP !== null && !Number.isNaN(maxP) && item.askingPrice > maxP) return false;
      if (q) {
        const compNames = item.components.map((c) => c.name.toLowerCase()).join(' ');
        const haystack =
          `${item.pcbId} ${item.title} ${item.sku} ${item.category} ${item.manufacturer} ${item.modelNumber} ${item.location} ${item.sellerName} ${compNames}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    publicListings,
    searchQuery,
    categoryFilter,
    conditionFilter,
    testingFilter,
    maxPrice,
    onlySaved,
    savedListingIds,
  ]);

  const openListingModal = (item: PcbListing) => {
    setSelectedListing(item);
    setActivePhotoIndex(0);
    setRequestType('quotation');
    setRequestedQty(String(Math.min(5, Math.max(1, item.quantity))));
    setOfferedPrice(String(Math.round(item.askingPrice * 0.95) || item.askingPrice));
    setQuoteMessage('');
    setQuoteError('');
  };

  const handleSaveClick = (listingId: string) => {
    if (!currentUser) {
      onOpenAuth('signin');
      return;
    }
    void toggleSaveListing(listingId);
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedListing) return;
    if (!currentUser) {
      onOpenAuth('signin');
      return;
    }

    const qty = Number(requestedQty);
    const price = Number(offeredPrice);
    if (!Number.isFinite(qty) || qty < 1 || qty > selectedListing.quantity) {
      setQuoteError(`Enter a valid quantity between 1 and ${selectedListing.quantity}.`);
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setQuoteError('Enter a valid offered unit price in INR.');
      return;
    }
    if (quoteMessage.trim().length < 5) {
      setQuoteError('Please include pickup timeline or Form-6 compliance notes (min 5 chars).');
      return;
    }

    setQuoteError('');
    setSubmittingQuote(true);
    try {
      await createQuotation({
        listingId: selectedListing.id,
        requestType,
        requestedQuantity: qty,
        offeredUnitPrice: price,
        message: quoteMessage.trim(),
      });
      setSelectedListing(null);
    } catch (err) {
      setQuoteError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmittingQuote(false);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setConditionFilter('all');
    setTestingFilter('all');
    setMaxPrice('');
    setOnlySaved(false);
  };

  const selectedGallery = useMemo(() => {
    if (!selectedListing) return [];
    if (selectedListing.images && selectedListing.images.length > 0) {
      return selectedListing.images.map((img) => ({
        url: img.downloadUrl,
        label: img.fileName,
      }));
    }
    return selectedListing.imageUrl
      ? [{ url: selectedListing.imageUrl, label: selectedListing.title }]
      : [];
  }, [selectedListing]);

  return (
    <div className="max-w-[1380px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50">E-Waste PCB Marketplace</h1>
          <p className="text-sm text-slate-400 mt-1">
            Browse real Firestore listings submitted by registered sellers with Firebase Storage photography and cryptographic PCB IDs.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                onOpenAuth('signin');
                return;
              }
              setOnlySaved((v) => !v);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              onlySaved
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-[#0F172A] border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Saved ({savedListingIds.length})
          </button>
          <span className="text-xs font-mono text-slate-400 tabular-nums whitespace-nowrap">
            {filteredListings.length} lots shown
          </span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <label htmlFor="market-search" className="sr-only">
            Search PCB listings
          </label>
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="market-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search PCB ID, SKU, FPGA, city..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
          />
        </div>

        <div>
          <label htmlFor="market-category" className="sr-only">
            Board category
          </label>
          <select
            id="market-category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-amber-500/70"
          >
            <option value="all">All Categories</option>
            {BOARD_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="market-condition" className="sr-only">
            Condition grade
          </label>
          <select
            id="market-condition"
            value={conditionFilter}
            onChange={(e) => setConditionFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-amber-500/70"
          >
            <option value="all">All Conditions</option>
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

        <div>
          <label htmlFor="market-testing" className="sr-only">
            Testing status
          </label>
          <select
            id="market-testing"
            value={testingFilter}
            onChange={(e) => setTestingFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-amber-500/70"
          >
            <option value="all">All Testing States</option>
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

        <div className="flex items-center gap-2">
          <label htmlFor="market-max-price" className="sr-only">
            Max unit price INR
          </label>
          <input
            id="market-max-price"
            type="number"
            min="0"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max ₹ / unit"
            className="w-full px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
          />
          <button
            type="button"
            onClick={resetFilters}
            aria-label="Reset marketplace filters"
            title="Reset filters"
            className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Listings Grid or Clean Empty States */}
      {publicListings.length === 0 ? (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-12 text-center space-y-3">
          <Package className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-base font-semibold text-slate-100">
            No live PCB listings are currently published
          </p>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Seed listings have been removed from production workflows. Register or sign in as a seller to upload PCB photos and publish the first live marketplace lot.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {currentUser ? (
              <button
                type="button"
                onClick={onOpenAnalyzer}
                className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors"
              >
                Analyze & Publish PCB Lot
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors"
              >
                Register as Seller or Buyer
              </button>
            )}
          </div>
        </div>
      ) : filteredListings.length === 0 ? (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-12 text-center space-y-3">
          <p className="text-base font-medium text-slate-200">
            No PCB lots match your current filters
          </p>
          <p className="text-sm text-slate-400">
            Broaden your search keywords, price ceiling, or condition filter to view available lots.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-2 px-4 py-2 rounded-lg bg-slate-800 text-slate-100 text-sm font-medium hover:bg-slate-700 transition-colors"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredListings.map((item) => {
            const isSaved = savedListingIds.includes(item.id);
            const photoCount = item.images?.length ?? (item.imageUrl ? 1 : 0);
            return (
              <article
                key={item.id}
                className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden flex flex-col hover:border-slate-700 transition-colors"
              >
                <div className="relative aspect-[4/3] bg-slate-900 border-b border-slate-800 overflow-hidden">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {photoCount > 1 && (
                    <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded bg-[#090E1A]/85 border border-slate-700 text-[11px] font-mono text-slate-200">
                      {photoCount} photos
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSaveClick(item.id)}
                    aria-label={isSaved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
                    className="absolute top-3 right-3 p-2 rounded-lg bg-[#090E1A]/85 border border-slate-700 text-slate-200 hover:text-amber-400 transition-colors"
                  >
                    {isSaved ? (
                      <BookmarkCheck className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Bookmark className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 font-mono">
                      <span className="text-amber-300">{item.pcbId}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          item.status === 'available'
                            ? 'text-emerald-400'
                            : item.status === 'sold'
                              ? 'text-slate-500'
                              : 'text-amber-400'
                        }
                      >
                        {item.status.toUpperCase()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.quantity} units</span>
                    </div>

                    <h2 className="text-base font-semibold text-slate-100 leading-snug">
                      {item.title}
                    </h2>

                    <p className="text-xs text-slate-400">
                      {item.condition} · {item.testingStatus} · {item.weightGrams}g/unit
                    </p>

                    <div className="flex items-center gap-1.5 text-xs text-slate-400">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                      <span className="truncate">{item.location}</span>
                    </div>

                    <div className="text-xs text-slate-300 flex items-center justify-between gap-2">
                      <span className="truncate flex items-center gap-1.5">
                        {item.sellerName}
                        {item.sellerVerified && (
                          <span className="inline-flex items-center gap-1 text-emerald-400 shrink-0">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        )}
                      </span>
                      {item.evidenceStatus === 'registered' && (
                        <span className="text-[11px] font-mono text-emerald-400 shrink-0">
                          SHA-256 Sealed
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-400">Seller Asking Price</p>
                      <p className="text-lg font-mono font-semibold text-slate-50 tabular-nums">
                        {formatInr(item.askingPrice)}
                      </p>
                      <p className="text-xs font-mono text-slate-400 tabular-nums">
                        Est. {formatInr(item.estimatedMin)}–{formatInr(item.estimatedMax)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onVerifyPcb(item.pcbId)}
                        title="Open Public QR Verification"
                        className="p-2 rounded-lg border border-slate-700 text-emerald-300 hover:bg-slate-800 transition-colors"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openListingModal(item)}
                        disabled={item.quantity < 1 || item.status === 'sold'}
                        className="px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        {item.quantity < 1 || item.status === 'sold' ? 'Sold Out' : 'Quote / Buy'}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Listing Detail & Quotation Modal */}
      {selectedListing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="listing-modal-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl max-w-4xl w-full overflow-hidden my-8">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div>
                <p className="text-xs font-mono text-amber-300">
                  {selectedListing.pcbId} · {selectedListing.sku} · {selectedListing.category}
                </p>
                <h2 id="listing-modal-title" className="text-lg font-semibold text-slate-50 mt-0.5">
                  {selectedListing.title}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedListing.pcbId;
                    setSelectedListing(null);
                    onVerifyPcb(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-800/70 text-emerald-300 text-xs font-medium hover:bg-emerald-950/40"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Verify QR
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedListing(null)}
                  aria-label="Close listing details"
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 max-h-[80vh] overflow-y-auto">
              {/* Left Info Column */}
              <div className="lg:col-span-7 space-y-5">
                {selectedGallery.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="aspect-[16/10] rounded-lg overflow-hidden border border-slate-800 bg-slate-900">
                      <img
                        src={selectedGallery[activePhotoIndex]?.url ?? selectedListing.imageUrl}
                        alt={selectedListing.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    {selectedGallery.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {selectedGallery.map((photo, idx) => (
                          <button
                            key={photo.url + idx}
                            type="button"
                            onClick={() => setActivePhotoIndex(idx)}
                            className={`w-16 h-12 rounded-md overflow-hidden border shrink-0 ${
                              idx === activePhotoIndex
                                ? 'border-amber-400'
                                : 'border-slate-800 opacity-70 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={photo.url}
                              alt={photo.label}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <p className="text-sm text-slate-300 leading-relaxed">
                  {selectedListing.description}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-y border-slate-800 py-4">
                  <div>
                    <p className="text-slate-400">Manufacturer</p>
                    <p className="text-slate-100 font-medium mt-0.5">
                      {selectedListing.manufacturer || 'OEM'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Model</p>
                    <p className="text-slate-100 font-mono mt-0.5">
                      {selectedListing.modelNumber || 'N/A'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Unit Weight</p>
                    <p className="text-slate-100 font-mono mt-0.5 tabular-nums">
                      {selectedListing.weightGrams} g
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Available Stock</p>
                    <p className="text-emerald-400 font-mono mt-0.5 tabular-nums">
                      {selectedListing.quantity} boards
                    </p>
                  </div>
                </div>

                {selectedListing.components.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Detected Component Breakdown
                    </h3>
                    <div className="border border-slate-800 rounded-lg divide-y divide-slate-800">
                      {selectedListing.components.map((c) => (
                        <div
                          key={c.code}
                          className="px-3.5 py-2.5 flex items-center justify-between text-xs gap-3"
                        >
                          <div>
                            <p className="text-slate-200 font-medium">{c.name}</p>
                            <p className="text-slate-400">{c.recoveryNotes}</p>
                          </div>
                          <div className="text-right font-mono shrink-0 tabular-nums">
                            <p className="text-slate-100">×{c.count}</p>
                            <p className="text-slate-400">Ref {formatInr(c.unitReferenceInr)}/ea</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Quotation Form */}
              <div className="lg:col-span-5 bg-[#090E1A] border border-slate-800 rounded-xl p-5 space-y-5 h-fit">
                <div className="space-y-2 pb-4 border-b border-slate-800">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-400">Seller Asking Price</span>
                    <span className="font-mono font-semibold text-slate-50 tabular-nums">
                      {formatInr(selectedListing.askingPrice)} / unit
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Estimated Valuation Range</span>
                    <span className="font-mono text-emerald-400 tabular-nums">
                      {formatInr(selectedListing.estimatedMin)}–{formatInr(selectedListing.estimatedMax)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Forensic Evidence</span>
                    <span
                      className={`font-mono ${
                        selectedListing.evidenceStatus === 'registered'
                          ? 'text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {selectedListing.evidenceStatus === 'registered'
                        ? 'SHA-256 Registered'
                        : 'Pending Evidence'}
                    </span>
                  </div>
                </div>

                {!currentUser ? (
                  <div className="space-y-3 py-3 text-center">
                    <p className="text-xs text-slate-300">
                      Sign in with a verified buyer account to submit a quotation or purchase request.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedListing(null);
                        onOpenAuth('signin');
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400"
                    >
                      <LogIn className="w-4 h-4" />
                      Sign In / Register to Request Quote
                    </button>
                  </div>
                ) : currentUser.uid === selectedListing.sellerId ? (
                  <p className="text-xs text-amber-300 bg-amber-950/30 border border-amber-900/50 rounded-lg p-3">
                    This is your own listing. Manage stock, pricing, QR codes, and incoming quotations in your Seller Portal.
                  </p>
                ) : (
                  <form onSubmit={handleSubmitQuote} className="space-y-4">
                    <div className="flex p-1 bg-[#0F172A] border border-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setRequestType('quotation')}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          requestType === 'quotation'
                            ? 'bg-slate-800 text-slate-50'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Bulk Quotation
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRequestType('purchase');
                          setOfferedPrice(String(selectedListing.askingPrice));
                        }}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          requestType === 'purchase'
                            ? 'bg-slate-800 text-slate-50'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Purchase Request
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="quote-qty" className="block text-xs text-slate-400 mb-1">
                          Quantity (max {selectedListing.quantity})
                        </label>
                        <input
                          id="quote-qty"
                          type="number"
                          min={1}
                          max={selectedListing.quantity}
                          value={requestedQty}
                          onChange={(e) => setRequestedQty(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#0F172A] border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-amber-500/70"
                        />
                      </div>
                      <div>
                        <label htmlFor="quote-price" className="block text-xs text-slate-400 mb-1">
                          Unit Offer (₹ INR)
                        </label>
                        <input
                          id="quote-price"
                          type="number"
                          min={1}
                          value={offeredPrice}
                          onChange={(e) => setOfferedPrice(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#0F172A] border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-amber-500/70"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="quote-msg" className="block text-xs text-slate-400 mb-1">
                        Pickup Logistics & Manifest Notes
                      </label>
                      <textarea
                        id="quote-msg"
                        rows={3}
                        value={quoteMessage}
                        onChange={(e) => setQuoteMessage(e.target.value)}
                        placeholder="Specify pickup date, GST billing, or CPCB Form-6 requirement..."
                        className="w-full px-3 py-2 rounded-lg bg-[#0F172A] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800">
                      <span className="text-slate-400">Estimated Total Lot Value</span>
                      <span className="font-mono font-semibold text-amber-400 tabular-nums">
                        {formatInr(
                          Math.max(0, Number(requestedQty || 0) * Number(offeredPrice || 0))
                        )}
                      </span>
                    </div>

                    {quoteError && (
                      <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                        {quoteError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submittingQuote}
                      className="w-full py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-50 transition-colors"
                    >
                      {submittingQuote
                        ? 'Persisting to Firestore...'
                        : requestType === 'purchase'
                          ? 'Submit Purchase Request'
                          : 'Send Bulk Quotation Request'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
