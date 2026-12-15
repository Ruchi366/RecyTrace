import type { PcbListing, Quotation, UserRole } from '../types/recytrace';

export interface StockTransitionResult {
  ok: boolean;
  error?: string;
  nextQuantity?: number;
  nextListingStatus?: PcbListing['status'];
  totalAmount?: number;
}

export function validateQuotationRequest(params: {
  listing: PcbListing;
  buyerId: string;
  requestedQuantity: number;
  offeredUnitPrice: number;
}): { ok: boolean; error?: string } {
  if (params.listing.sellerId === params.buyerId) {
    return { ok: false, error: 'You cannot submit a purchase or quotation request on your own listing.' };
  }
  if (params.listing.status !== 'available') {
    return { ok: false, error: `Listing is currently ${params.listing.status} and not open for requests.` };
  }
  if (!Number.isFinite(params.requestedQuantity) || params.requestedQuantity < 1) {
    return { ok: false, error: 'Requested quantity must be at least 1 unit.' };
  }
  if (params.requestedQuantity > params.listing.quantity) {
    return {
      ok: false,
      error: `Requested quantity (${params.requestedQuantity}) exceeds available stock (${params.listing.quantity}).`,
    };
  }
  if (!Number.isFinite(params.offeredUnitPrice) || params.offeredUnitPrice <= 0) {
    return { ok: false, error: 'Offered unit price must be greater than ₹0.' };
  }
  return { ok: true };
}

export function evaluateAtomicOrderSettlement(params: {
  listing: Pick<PcbListing, 'quantity' | 'status' | 'sellerId'>;
  quotation: Pick<Quotation, 'status' | 'requestedQuantity' | 'offeredUnitPrice' | 'buyerId' | 'sellerId'>;
  actorUid: string;
  actorRole: UserRole;
}): StockTransitionResult {
  const { listing, quotation, actorUid, actorRole } = params;

  const isAdmin = actorRole === 'platform_admin' || actorRole === 'security_admin';
  const isParticipant = actorUid === quotation.buyerId || actorUid === quotation.sellerId;
  if (!isParticipant && !isAdmin) {
    return { ok: false, error: 'Unauthorized: only the buyer, seller, or platform administrator can settle this order.' };
  }

  if (quotation.status === 'completed') {
    return { ok: false, error: 'Duplicate purchase blocked: this quotation is already completed.' };
  }
  if (quotation.status === 'declined') {
    return { ok: false, error: 'Declined quotations cannot be settled.' };
  }
  if (listing.status === 'sold' || listing.status === 'recycled' || listing.status === 'flagged') {
    return { ok: false, error: `Cannot settle order because listing status is "${listing.status}".` };
  }
  if (quotation.requestedQuantity > listing.quantity) {
    return {
      ok: false,
      error: `Insufficient stock: requested ${quotation.requestedQuantity}, only ${listing.quantity} remaining.`,
    };
  }

  const nextQuantity = Math.max(0, listing.quantity - quotation.requestedQuantity);
  const nextListingStatus: PcbListing['status'] = nextQuantity === 0 ? 'sold' : 'available';
  const totalAmount = Math.round(quotation.requestedQuantity * quotation.offeredUnitPrice);

  return {
    ok: true,
    nextQuantity,
    nextListingStatus,
    totalAmount,
  };
}

export function canAccessRolePortal(userRole: UserRole, targetPortal: UserRole): boolean {
  if (userRole === 'platform_admin') return true;
  if (userRole === 'security_admin') {
    return targetPortal === 'security_admin' || targetPortal === 'buyer' || targetPortal === 'seller';
  }
  return userRole === targetPortal;
}

export function canSelfAssignRole(requestedRole: UserRole): boolean {
  return requestedRole === 'buyer' || requestedRole === 'seller';
}
