import type { EvidenceVerificationVerdict } from '../types/recytrace';

export const FORENSIC_INTEGRITY_DISCLAIMER =
  'A matching SHA-256 hash proves byte-for-byte file integrity against the registered reference file. It does not independently prove physical PCB authenticity.';

export function generateUniquePcbId(date = new Date()): string {
  const year = date.getUTCFullYear();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = new Uint8Array(6);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `PCB-${year}-${suffix}`;
}

export function isValidPcbId(pcbId: string): boolean {
  return /^PCB-[0-9]{4}-[A-Z0-9]{6,12}$/.test(pcbId.trim());
}

/**
 * Computes SHA-256 hex digest from exact raw bytes using Web Crypto API
 * (works identically in modern browsers and Node 20+ runtimes).
 */
export async function computeBytesSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  const hashArray = new Uint8Array(hashBuffer);
  return Array.from(hashArray)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeFileSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  return computeBytesSha256Hex(new Uint8Array(buffer));
}

export function normalizeSha256Hex(hash: string): string {
  return hash.trim().toLowerCase();
}

export function isValidSha256Hex(hash: string): boolean {
  return /^[a-f0-9]{64}$/.test(normalizeSha256Hex(hash));
}

/**
 * Constant-time hex string comparison for SHA-256 verification.
 */
export function evaluateEvidenceHashComparison(params: {
  submittedHash: string;
  registeredHash: string | null | undefined;
}): {
  verdict: EvidenceVerificationVerdict;
  detail: string;
  disclaimer: string;
} {
  const submitted = normalizeSha256Hex(params.submittedHash || '');
  if (!isValidSha256Hex(submitted)) {
    return {
      verdict: 'ERROR',
      detail: 'Submitted file digest is missing or malformed (expected 64-character SHA-256 hex).',
      disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
    };
  }

  if (!params.registeredHash) {
    return {
      verdict: 'NOT_FOUND',
      detail: 'No registered forensic evidence hash exists for this PCB ID.',
      disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
    };
  }

  const registered = normalizeSha256Hex(params.registeredHash);
  if (!isValidSha256Hex(registered)) {
    return {
      verdict: 'ERROR',
      detail: 'Stored reference hash is malformed.',
      disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
    };
  }

  let diff = 0;
  for (let i = 0; i < 64; i++) {
    diff |= submitted.charCodeAt(i) ^ registered.charCodeAt(i);
  }

  if (diff === 0) {
    return {
      verdict: 'MATCH',
      detail: 'Exact byte-for-byte SHA-256 match against the registered forensic reference.',
      disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
    };
  }

  return {
    verdict: 'MISMATCH',
    detail:
      'SHA-256 digest does NOT match the registered reference. File bytes were altered, re-encoded, cropped, or come from a different file.',
    disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
  };
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
