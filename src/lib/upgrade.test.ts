import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBytesSha256Hex,
  evaluateEvidenceHashComparison,
  FORENSIC_INTEGRITY_DISCLAIMER,
  generateUniquePcbId,
  isValidPcbId,
} from './forensics';
import {
  buildChainedAuditEntry,
  GENESIS_AUDIT_HASH,
  verifyAuditChain,
} from './auditChain';
import {
  canAccessRolePortal,
  canSelfAssignRole,
  evaluateAtomicOrderSettlement,
  validateQuotationRequest,
} from './marketplaceRules';
import type { PcbListing } from '../types/recytrace';

test('generateUniquePcbId generates valid, distinct PCB-YYYY-XXXXXX identifiers', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const id = generateUniquePcbId(new Date('2026-11-15T00:00:00Z'));
    assert.ok(isValidPcbId(id), `Expected valid PCB ID, got ${id}`);
    assert.ok(id.startsWith('PCB-2026-'));
    seen.add(id);
  }
  assert.equal(seen.size, 40, 'Generated IDs should be collision-free across sample batch');
  assert.equal(isValidPcbId('INVALID-123'), false);
});

test('PCB digital forensics detects exact byte MATCH, 1-byte MISMATCH, NOT_FOUND, and ERROR', async () => {
  const originalBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 42, 99, 128]);
  const originalHash = await computeBytesSha256Hex(originalBytes);
  assert.equal(originalHash.length, 64);

  // Exact match
  const matchRes = evaluateEvidenceHashComparison({
    submittedHash: originalHash,
    registeredHash: originalHash,
  });
  assert.equal(matchRes.verdict, 'MATCH');
  assert.equal(matchRes.disclaimer, FORENSIC_INTEGRITY_DISCLAIMER);

  // Single byte alteration -> guaranteed MISMATCH
  const alteredBytes = new Uint8Array(originalBytes);
  alteredBytes[alteredBytes.length - 1] ^= 0x01;
  const alteredHash = await computeBytesSha256Hex(alteredBytes);
  assert.notEqual(alteredHash, originalHash);

  const mismatchRes = evaluateEvidenceHashComparison({
    submittedHash: alteredHash,
    registeredHash: originalHash,
  });
  assert.equal(mismatchRes.verdict, 'MISMATCH');

  // Missing registered hash -> NOT_FOUND
  const notFoundRes = evaluateEvidenceHashComparison({
    submittedHash: originalHash,
    registeredHash: null,
  });
  assert.equal(notFoundRes.verdict, 'NOT_FOUND');

  // Malformed submitted digest -> ERROR
  const errRes = evaluateEvidenceHashComparison({
    submittedHash: 'not-a-sha256-digest',
    registeredHash: originalHash,
  });
  assert.equal(errRes.verdict, 'ERROR');
});

test('Tamper-evident audit chain validates intact links and catches modified fields or broken links', () => {
  const e1 = buildChainedAuditEntry(
    {
      id: 'aud_1',
      actorId: 'u_seller_1',
      actorName: 'Aarav',
      actorRole: 'seller',
      action: 'LISTING_CREATED',
      resourceType: 'listing',
      resourceId: 'PCB-2026-ABCDEF',
      summary: 'Created listing PCB-2026-ABCDEF',
      metadata: { qty: 10 },
      serverTimestamp: '2026-12-01T10:00:00.000Z',
    },
    null
  );
  assert.equal(e1.previousHash, GENESIS_AUDIT_HASH);

  const e2 = buildChainedAuditEntry(
    {
      id: 'aud_2',
      actorId: 'u_seller_1',
      actorName: 'Aarav',
      actorRole: 'seller',
      action: 'FORENSIC_EVIDENCE_REGISTERED',
      resourceType: 'evidence',
      resourceId: 'PCB-2026-ABCDEF',
      summary: 'Registered original PCB photograph',
      metadata: { byteSize: 4096 },
      serverTimestamp: '2026-12-01T10:05:00.000Z',
    },
    e1
  );
  assert.equal(e2.previousHash, e1.currentHash);

  const e3 = buildChainedAuditEntry(
    {
      id: 'aud_3',
      actorId: 'u_buyer_1',
      actorName: 'Meera',
      actorRole: 'buyer',
      action: 'TRANSACTION_SETTLED',
      resourceType: 'transaction',
      resourceId: 'txn_99',
      summary: 'Settled 4 units',
      metadata: { totalAmount: 9800 },
      serverTimestamp: '2026-12-01T10:12:00.000Z',
    },
    e2
  );

  // Intact chain passes (even if passed out-of-order from Firestore descending query)
  const intact = verifyAuditChain([e3, e1, e2]);
  assert.equal(intact.valid, true);
  assert.equal(intact.checkedCount, 3);
  assert.equal(intact.headHash, e3.currentHash);

  // Tamper summary on middle record -> MUST fail verification
  const tamperedE2 = { ...e2, summary: 'Tampered summary text' };
  const tamperedReport = verifyAuditChain([e1, tamperedE2, e3]);
  assert.equal(tamperedReport.valid, false);
  assert.equal(tamperedReport.brokenEntryId, 'aud_2');

  // Break chain link pointer -> MUST fail verification
  const brokenLinkE3 = { ...e3, previousHash: '0'.repeat(64) };
  const brokenReport = verifyAuditChain([e1, e2, brokenLinkE3]);
  assert.equal(brokenReport.valid, false);
  assert.equal(brokenReport.brokenEntryId, 'aud_3');
});

test('Marketplace rules prevent self-purchase, overselling, duplicate orders, and role escalation', () => {
  const sampleListing: PcbListing = {
    id: 'lst_1',
    pcbId: 'PCB-2026-TEST01',
    sku: 'RT-SRV-9001',
    sellerId: 'seller_1',
    sellerName: 'Pune E-Waste Co',
    sellerVerified: true,
    title: 'Enterprise Server Mainboard',
    category: 'Server / Enterprise Motherboard',
    manufacturer: 'Supermicro',
    modelNumber: 'X11DPi-N',
    condition: 'Grade A - Intact',
    testingStatus: 'Power-On Verified',
    quantity: 5,
    weightGrams: 920,
    referenceValue: 1800,
    estimatedMin: 1650,
    estimatedMax: 2150,
    askingPrice: 2000,
    location: 'Pune, MH',
    description: 'Clean lot',
    imageUrl: 'https://firebasestorage.googleapis.com/example.jpg',
    components: [],
    status: 'available',
    visibility: 'public',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  // Self-purchase blocked
  assert.equal(
    validateQuotationRequest({
      listing: sampleListing,
      buyerId: 'seller_1',
      requestedQuantity: 2,
      offeredUnitPrice: 1950,
    }).ok,
    false
  );

  // Overselling blocked
  assert.equal(
    validateQuotationRequest({
      listing: sampleListing,
      buyerId: 'buyer_1',
      requestedQuantity: 6,
      offeredUnitPrice: 2000,
    }).ok,
    false
  );

  // Valid partial atomic order settlement
  const settled = evaluateAtomicOrderSettlement({
    listing: sampleListing,
    quotation: {
      status: 'accepted',
      requestedQuantity: 3,
      offeredUnitPrice: 1900,
      buyerId: 'buyer_1',
      sellerId: 'seller_1',
    },
    actorUid: 'buyer_1',
    actorRole: 'buyer',
  });
  assert.equal(settled.ok, true);
  assert.equal(settled.nextQuantity, 2);
  assert.equal(settled.nextListingStatus, 'available');
  assert.equal(settled.totalAmount, 5700);

  // Exact stock depletion marks listing 'sold'
  const depleted = evaluateAtomicOrderSettlement({
    listing: { ...sampleListing, quantity: 2 },
    quotation: {
      status: 'accepted',
      requestedQuantity: 2,
      offeredUnitPrice: 2000,
      buyerId: 'buyer_2',
      sellerId: 'seller_1',
    },
    actorUid: 'seller_1',
    actorRole: 'seller',
  });
  assert.equal(depleted.ok, true);
  assert.equal(depleted.nextQuantity, 0);
  assert.equal(depleted.nextListingStatus, 'sold');

  // Duplicate purchase blocked on completed quotation
  const duplicate = evaluateAtomicOrderSettlement({
    listing: sampleListing,
    quotation: {
      status: 'completed',
      requestedQuantity: 1,
      offeredUnitPrice: 2000,
      buyerId: 'buyer_1',
      sellerId: 'seller_1',
    },
    actorUid: 'buyer_1',
    actorRole: 'buyer',
  });
  assert.equal(duplicate.ok, false);

  // Unauthorized third party blocked
  const hijack = evaluateAtomicOrderSettlement({
    listing: sampleListing,
    quotation: {
      status: 'accepted',
      requestedQuantity: 1,
      offeredUnitPrice: 2000,
      buyerId: 'buyer_1',
      sellerId: 'seller_1',
    },
    actorUid: 'attacker_99',
    actorRole: 'buyer',
  });
  assert.equal(hijack.ok, false);

  // Role self-assignment & portal authorization
  assert.equal(canSelfAssignRole('buyer'), true);
  assert.equal(canSelfAssignRole('seller'), true);
  assert.equal(canSelfAssignRole('security_admin'), false);
  assert.equal(canSelfAssignRole('platform_admin'), false);
  assert.equal(canAccessRolePortal('buyer', 'platform_admin'), false);
  assert.equal(canAccessRolePortal('seller', 'security_admin'), false);
  assert.equal(canAccessRolePortal('platform_admin', 'security_admin'), true);
});
