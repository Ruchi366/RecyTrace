import { computeSha256Hex } from './canaryEngine';
import type { AuditLogEntry } from '../types/recytrace';

export const GENESIS_AUDIT_HASH = 'GENESIS_RECYTRACE_AUDIT_CHAIN_V1';

export const AUDIT_CHAIN_EXPLANATION =
  'Tamper-evident SHA-256 hash-chained audit trail (sequential cryptographic digest linking; not a decentralized blockchain).';

export interface CanonicalAuditInput {
  id: string;
  sequence: number;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  metadata?: Record<string, string | number | boolean>;
  serverTimestamp: string;
  previousHash: string;
}

/**
 * Produces deterministic, sorted-key canonical JSON string for audit hash chaining.
 */
export function canonicalizeAuditPayload(input: CanonicalAuditInput): string {
  const sortedMeta: Record<string, string | number | boolean> = {};
  if (input.metadata) {
    for (const key of Object.keys(input.metadata).sort()) {
      const val = input.metadata[key];
      if (
        typeof val === 'string' ||
        typeof val === 'number' ||
        typeof val === 'boolean'
      ) {
        sortedMeta[key] = val;
      }
    }
  }

  return JSON.stringify({
    action: input.action,
    actorId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    id: input.id,
    metadata: sortedMeta,
    previousHash: input.previousHash,
    resourceId: input.resourceId,
    resourceType: input.resourceType,
    sequence: input.sequence,
    serverTimestamp: input.serverTimestamp,
    summary: input.summary,
  });
}

export function computeAuditEventHash(input: CanonicalAuditInput): string {
  return computeSha256Hex(canonicalizeAuditPayload(input));
}

export function buildChainedAuditEntry(
  input: Omit<CanonicalAuditInput, 'previousHash' | 'sequence'>,
  previousEntry: AuditLogEntry | null
): AuditLogEntry {
  const previousHash = previousEntry?.currentHash || GENESIS_AUDIT_HASH;
  const sequence =
    typeof previousEntry?.sequence === 'number' ? previousEntry.sequence + 1 : 1;

  const canonicalInput: CanonicalAuditInput = {
    ...input,
    sequence,
    previousHash,
  };

  const currentHash = computeAuditEventHash(canonicalInput);

  return {
    id: input.id,
    sequence,
    actorId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    summary: input.summary,
    metadata: input.metadata ?? {},
    previousHash,
    currentHash,
    serverTimestamp: input.serverTimestamp,
    createdAt: input.serverTimestamp,
  };
}

export interface AuditChainVerificationReport {
  valid: boolean;
  checkedCount: number;
  legacyUnchainedCount: number;
  headHash: string;
  brokenAtIndex: number | null;
  brokenEntryId: string | null;
  reason: string;
}

/**
 * Verifies the cryptographic hash chain of audit logs ordered chronologically (oldest -> newest).
 * Preserves backwards compatibility with pre-upgrade unchained legacy records while validating
 * every chained event's hash and predecessor pointer.
 */
export function verifyAuditChain(entries: AuditLogEntry[]): AuditChainVerificationReport {
  const chained = entries
    .filter((e) => typeof e.currentHash === 'string' && typeof e.previousHash === 'string')
    .sort((a, b) => {
      const seqDiff = (a.sequence ?? 0) - (b.sequence ?? 0);
      if (seqDiff !== 0) return seqDiff;
      return (a.serverTimestamp || a.createdAt).localeCompare(b.serverTimestamp || b.createdAt);
    });

  const legacyUnchainedCount = entries.length - chained.length;

  if (chained.length === 0) {
    return {
      valid: true,
      checkedCount: 0,
      legacyUnchainedCount,
      headHash: GENESIS_AUDIT_HASH,
      brokenAtIndex: null,
      brokenEntryId: null,
      reason:
        legacyUnchainedCount > 0
          ? `No hash-chained events recorded yet (${legacyUnchainedCount} legacy pre-upgrade entries present).`
          : 'Audit ledger is empty.',
    };
  }

  let expectedPrev = GENESIS_AUDIT_HASH;

  for (let i = 0; i < chained.length; i++) {
    const entry = chained[i];
    if (i === 0 && entry.previousHash !== GENESIS_AUDIT_HASH) {
      // Allow chains anchored on a prior persisted page if sequence > 1, otherwise flag broken genesis
      if ((entry.sequence ?? 1) === 1) {
        return {
          valid: false,
          checkedCount: i + 1,
          legacyUnchainedCount,
          headHash: entry.currentHash || '',
          brokenAtIndex: i,
          brokenEntryId: entry.id,
          reason: `Genesis entry "${entry.id}" has unexpected previousHash.`,
        };
      }
      expectedPrev = entry.previousHash!;
    } else if (i > 0 && entry.previousHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: i + 1,
        legacyUnchainedCount,
        headHash: chained[chained.length - 1].currentHash || '',
        brokenAtIndex: i,
        brokenEntryId: entry.id,
        reason: `Chain link broken at event "${entry.id}" (seq ${entry.sequence ?? i + 1}): previousHash does not match prior event's currentHash.`,
      };
    }

    const recomputed = computeAuditEventHash({
      id: entry.id,
      sequence: entry.sequence ?? i + 1,
      actorId: entry.actorId,
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      summary: entry.summary,
      metadata: entry.metadata ?? {},
      serverTimestamp: entry.serverTimestamp || entry.createdAt,
      previousHash: entry.previousHash!,
    });

    if (recomputed !== entry.currentHash) {
      return {
        valid: false,
        checkedCount: i + 1,
        legacyUnchainedCount,
        headHash: chained[chained.length - 1].currentHash || '',
        brokenAtIndex: i,
        brokenEntryId: entry.id,
        reason: `Tampering detected on event "${entry.id}" (seq ${entry.sequence ?? i + 1}): stored currentHash does not match recomputed canonical SHA-256 digest.`,
      };
    }

    expectedPrev = entry.currentHash!;
  }

  return {
    valid: true,
    checkedCount: chained.length,
    legacyUnchainedCount,
    headHash: chained[chained.length - 1].currentHash || GENESIS_AUDIT_HASH,
    brokenAtIndex: null,
    brokenEntryId: null,
    reason: `All ${chained.length} chained audit event(s) verified intact.`,
  };
}
