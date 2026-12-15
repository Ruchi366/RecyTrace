import React from 'react';
import { Bell, Bookmark, CheckCircle2, QrCode, ShoppingBag } from 'lucide-react';
import { useRecyTrace } from '../../context/RecyTraceContext';
import { formatInr } from '../../lib/valuation';

export type BuyerTab = 'saved' | 'quotations' | 'orders' | 'notifications';

interface BuyerPortalViewProps {
  activeTab: BuyerTab;
  onTabChange: (tab: BuyerTab) => void;
  onBrowseMarketplace: () => void;
  onVerifyPcb: (pcbId: string) => void;
}

export function BuyerPortalView({
  activeTab,
  onTabChange,
  onBrowseMarketplace,
  onVerifyPcb,
}: BuyerPortalViewProps) {
  const {
    currentUser,
    listings,
    savedListingIds,
    quotations,
    transactions,
    notifications,
    toggleSaveListing,
    completeQuotationAsTransaction,
    markNotificationRead,
  } = useRecyTrace();

  if (!currentUser) {
    return (
      <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-10 text-center">
        <p className="text-sm text-slate-300">Please sign in to access your Buyer Portal.</p>
      </div>
    );
  }

  const savedLots = listings.filter((l) => savedListingIds.includes(l.id));
  const myQuotations = quotations.filter((q) => q.buyerId === currentUser.uid);
  const myOrders = transactions.filter((t) => t.buyerId === currentUser.uid);
  const unreadNotifications = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs text-emerald-400 font-medium">
            Buyer / Recycler Portal · {currentUser.organization}
          </p>
          <h1 className="text-2xl font-bold text-slate-50 mt-0.5">
            {activeTab === 'saved' && 'Saved PCB Lots & Watchlist'}
            {activeTab === 'quotations' && 'Quotations & Purchase Requests'}
            {activeTab === 'orders' && 'Purchase Order History'}
            {activeTab === 'notifications' && 'Account Notifications'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onBrowseMarketplace}
          className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors whitespace-nowrap"
        >
          Browse Marketplace
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg w-fit">
        {(
          [
            ['saved', `Saved Lots (${savedLots.length})`],
            ['quotations', `Quotations (${myQuotations.length})`],
            ['orders', `Order History (${myOrders.length})`],
            ['notifications', `Notifications (${unreadNotifications})`],
          ] as Array<[BuyerTab, string]>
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

      {activeTab === 'saved' && (
        <div className="space-y-4">
          {savedLots.length === 0 ? (
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-10 text-center space-y-3">
              <Bookmark className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm font-medium text-slate-200">No saved PCB listings yet</p>
              <p className="text-xs text-slate-400">
                Bookmark lots in the marketplace to compare asking prices, verify QR hashes, and request quotations.
              </p>
              <button
                type="button"
                onClick={onBrowseMarketplace}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700"
              >
                Explore Active Lots
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {savedLots.map((lot) => (
                <div
                  key={lot.id}
                  className="bg-[#0F172A] border border-slate-800 rounded-xl p-4 flex gap-4 items-center"
                >
                  <img
                    src={lot.imageUrl}
                    alt={lot.title}
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 rounded-lg object-cover border border-slate-800 shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-xs font-mono text-amber-300">
                      {lot.pcbId} · {lot.quantity} units
                    </p>
                    <p className="text-sm font-semibold text-slate-100 truncate">{lot.title}</p>
                    <p className="text-xs text-slate-400">
                      {lot.sellerName} · {lot.location}
                    </p>
                    <div className="pt-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                        {formatInr(lot.askingPrice)}/unit
                      </span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onVerifyPcb(lot.pcbId)}
                          className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:text-emerald-200"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={onBrowseMarketplace}
                          className="text-xs font-medium text-amber-400 hover:text-amber-300"
                        >
                          Request Quote
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleSaveListing(lot.id)}
                          className="text-xs text-slate-400 hover:text-rose-400"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'quotations' && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          {myQuotations.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-200">No quotation requests submitted</p>
              <p className="text-xs text-slate-400">
                Submit a quotation or purchase request from any active listing in the marketplace.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                    <th className="py-3 px-5 font-medium">Request</th>
                    <th className="py-3 px-3 font-medium">Listing & Seller</th>
                    <th className="py-3 px-3 font-medium text-right">Qty</th>
                    <th className="py-3 px-3 font-medium text-right">Unit Rate</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {myQuotations.map((q) => (
                    <tr key={q.id} className="hover:bg-slate-900/40">
                      <td className="py-3 px-5 font-mono text-xs text-slate-400">
                        {q.id}
                        <p className="text-[11px] capitalize text-slate-500">{q.requestType}</p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="text-slate-100 font-medium">{q.listingTitle}</p>
                        <p className="text-xs text-slate-400">{q.sellerName}</p>
                        {q.sellerResponse && (
                          <p className="text-xs text-amber-300 mt-1">Seller: {q.sellerResponse}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-300 tabular-nums">
                        {q.requestedQuantity}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-100 tabular-nums">
                        {formatInr(q.offeredUnitPrice)}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono">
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
                      </td>
                      <td className="py-3 px-5 text-right">
                        {(q.status === 'accepted' || q.status === 'countered') && (
                          <button
                            type="button"
                            onClick={() => void completeQuotationAsTransaction(q.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-500 whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {q.status === 'countered' ? 'Accept Counter & Buy' : 'Confirm Order'}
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

      {activeTab === 'orders' && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          {myOrders.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <ShoppingBag className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">No settled purchase orders yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                    <th className="py-3 px-5 font-medium">Order ID</th>
                    <th className="py-3 px-3 font-medium">PCB Lot</th>
                    <th className="py-3 px-3 font-medium">Seller</th>
                    <th className="py-3 px-3 font-medium text-right">Units</th>
                    <th className="py-3 px-3 font-medium text-right">Total Paid</th>
                    <th className="py-3 px-5 font-medium">Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {myOrders.map((t) => (
                    <tr key={t.id}>
                      <td className="py-3 px-5 font-mono text-xs text-slate-400">{t.id}</td>
                      <td className="py-3 px-3 text-slate-100">{t.listingTitle}</td>
                      <td className="py-3 px-3 text-xs text-slate-300">{t.sellerName}</td>
                      <td className="py-3 px-3 text-right font-mono text-slate-300 tabular-nums">
                        {t.quantity}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-emerald-400 tabular-nums">
                        {formatInr(t.totalAmount)}
                      </td>
                      <td className="py-3 px-5 text-xs font-mono text-emerald-300 capitalize">
                        {t.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'notifications' && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          {notifications.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">No notifications yet.</p>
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
    </div>
  );
}
