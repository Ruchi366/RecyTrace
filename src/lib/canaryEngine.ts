import type {
  AttributionCandidate,
  AttributionSignal,
  CanaryChannel,
  DatasetType,
  ProtectedExportRecord,
} from '../types/recytrace';

// --- Pure Deterministic SHA-256 (works identically in Node & Browser without async) ---
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function computeSha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

// --- Seeded PRNG (Mulberry32) ---
function hashSeedToUint32(seed: string): number {
  const hex = computeSha256Hex(seed).slice(0, 8);
  return parseInt(hex, 16) >>> 0;
}

function createRng(seed: string): () => number {
  let state = hashSeedToUint32(seed) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- RFC 4180 CSV Parser & Serializer ---
export function parseCsv(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        matrix.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        matrix.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  const nonEmpty = matrix.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };

  const headers = nonEmpty[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < nonEmpty.length; i++) {
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = nonEmpty[i][idx] ?? '';
    });
    rows.push(record);
  }
  return { headers, rows };
}

function escapeCsvCell(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeCsv(headers: string[], rows: Record<string, string>[]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(String(row[h] ?? ''))).join(','));
  }
  return lines.join('\n');
}

// --- Channel 1: Zero-Width Unicode Bitstream ---
const ZW_SENTINEL = '\u200B'; // Zero-Width Space
const ZW_ZERO = '\u200C'; // Zero-Width Non-Joiner
const ZW_ONE = '\u200D'; // Zero-Width Joiner

export function encodeZeroWidthToken(hexToken: string): string {
  // Take 6 hex chars = 24 bits (16.7 million unique export fingerprints)
  const cleanHex = hexToken.replace(/[^0-9a-fA-F]/g, '').slice(0, 6).padEnd(6, '0');
  const num = parseInt(cleanHex, 16);
  let bits = '';
  for (let i = 23; i >= 0; i--) {
    bits += (num >>> i) & 1 ? ZW_ONE : ZW_ZERO;
  }
  return `${ZW_SENTINEL}${bits}${ZW_SENTINEL}`;
}

export function extractZeroWidthTokens(text: string): string[] {
  const regex = /\u200B([\u200C\u200D]{24})\u200B/g;
  const found: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const bitStr = match[1];
    let val = 0;
    for (let i = 0; i < 24; i++) {
      val = (val << 1) | (bitStr[i] === ZW_ONE ? 1 : 0);
    }
    found.push(val.toString(16).padStart(6, '0').toUpperCase());
  }
  return found;
}

export function stripZeroWidthChars(text: string): string {
  return text.replace(/[\u200B\u200C\u200D]/g, '');
}

// --- Channel 2: Numeric Micro-Precision Fractional Signature ---
export function expectedNumericCents(canarySeed: string, rowKey: string): number {
  const h = hashSeedToUint32(`${canarySeed}::${stripZeroWidthChars(rowKey).trim()}`);
  return (h % 89) + 11; // deterministic .11 to .99
}

function getRowIdentityKey(row: Record<string, string>, headers: string[]): string {
  const keyCol =
    headers.find((h) => ['sku', 'record_id', 'transaction_id', 'supplier_code', 'id'].includes(h.toLowerCase())) ??
    headers[0];
  return stripZeroWidthChars(String(row[keyCol] ?? '')).trim();
}

function getPriceColumn(headers: string[]): string | null {
  return (
    headers.find((h) =>
      ['asking_price_inr', 'unit_price_inr', 'total_amount_inr', 'rate_inr', 'estimated_min_inr'].includes(
        h.toLowerCase()
      )
    ) ?? null
  );
}

function getTextWatermarkColumn(headers: string[]): string | null {
  return (
    headers.find((h) =>
      ['location', 'title', 'listing_title', 'organization', 'notes', 'category'].includes(h.toLowerCase())
    ) ?? headers[1] ?? headers[0] ?? null
  );
}

// --- Channel 3: Synthetic Canary Decoy Rows ---
function buildDecoyRows(
  datasetType: DatasetType,
  headers: string[],
  canarySeed: string,
  ownerName: string
): { decoyRows: Record<string, string>[]; decoySkus: string[] } {
  const hashA = computeSha256Hex(`${canarySeed}:decoy:1`).slice(0, 6).toUpperCase();
  const hashB = computeSha256Hex(`${canarySeed}:decoy:2`).slice(0, 6).toUpperCase();
  const skuA = `RT-CNY-${hashA}`;
  const skuB = `RT-CNY-${hashB}`;

  const makeRow = (sku: string, idx: number): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const h of headers) {
      const low = h.toLowerCase();
      if (['sku', 'record_id', 'transaction_id', 'supplier_code', 'id'].includes(low)) {
        out[h] = sku;
      } else if (low.includes('title') || low.includes('name')) {
        out[h] =
          idx === 0
            ? 'Enterprise Backplane Carrier Rev-4B (Audit Lot)'
            : 'Telecom Optical Mux Control Board Rev-2A';
      } else if (low.includes('category')) {
        out[h] = idx === 0 ? 'Server / Enterprise Motherboard' : 'Telecom RF / Baseband Board';
      } else if (low.includes('condition')) {
        out[h] = idx === 0 ? 'Grade B - Minor Wear' : 'Grade A - Intact';
      } else if (low.includes('testing')) {
        out[h] = idx === 0 ? 'Untested' : 'Power-On Verified';
      } else if (low.includes('quantity') || low.includes('qty')) {
        out[h] = idx === 0 ? '14' : '9';
      } else if (low.includes('weight')) {
        out[h] = idx === 0 ? '640' : '415';
      } else if (low.includes('price') || low.includes('amount') || low.includes('value') || low.includes('rate')) {
        const base = idx === 0 ? 1180 : 1640;
        const cents = expectedNumericCents(canarySeed, sku);
        out[h] = `${base}.${String(cents).padStart(2, '0')}`;
      } else if (low.includes('location') || low.includes('city')) {
        out[h] = idx === 0 ? 'Pune MIDC, Maharashtra' : 'Peenya Industrial Area, Bengaluru';
      } else if (low.includes('status')) {
        out[h] = datasetType === 'transactions' ? 'settled' : 'available';
      } else if (low.includes('seller') || low.includes('owner') || low.includes('organization')) {
        out[h] = ownerName;
      } else if (low.includes('buyer')) {
        out[h] = idx === 0 ? 'Deccan Precious Recovery Pvt Ltd' : 'Kaveri Urban Mining LLP';
      } else {
        out[h] = `verified-${idx + 1}`;
      }
    }
    return out;
  };

  return {
    decoyRows: [makeRow(skuA, 0), makeRow(skuB, 1)],
    decoySkus: [skuA, skuB],
  };
}

export interface GenerateProtectedCsvParams {
  exportId: string;
  exportCode: string;
  ownerId: string;
  ownerName: string;
  recipientLabel: string;
  datasetType: DatasetType;
  datasetVersion: string;
  headers: string[];
  rows: Record<string, string>[];
  channels: CanaryChannel[];
  expiryDays?: number;
  createdAt?: string;
}

export interface GenerateProtectedCsvOutput {
  csvContent: string;
  record: ProtectedExportRecord;
}

/**
 * Generates a canary-protected CSV dataset with multi-channel fingerprint embedding
 * and produces the distribution ledger metadata record.
 */
export function generateProtectedCsv(params: GenerateProtectedCsvParams): GenerateProtectedCsvOutput {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const expiryDays = params.expiryDays ?? 30;
  const expiryDate = new Date(
    new Date(createdAt).getTime() + expiryDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const canarySeed = computeSha256Hex(
    `${params.exportCode}:${params.ownerId}:${params.recipientLabel}:${params.datasetVersion}:${createdAt}`
  ).slice(0, 24);

  const fingerprintHex = canarySeed.slice(0, 6).toUpperCase();
  const fingerprintRef = `FP-${fingerprintHex}`;

  // Deep clone rows
  let workingRows = params.rows.map((r) => ({ ...r }));
  let decoySkus: string[] = [];

  // Channel 3: Synthetic Canary Decoy Rows
  if (params.channels.includes('synthetic_decoy') && params.headers.length > 0) {
    const decoys = buildDecoyRows(params.datasetType, params.headers, canarySeed, params.ownerName);
    decoySkus = decoys.decoySkus;
    workingRows = [...workingRows, ...decoys.decoyRows];
  }

  // Channel 4: Deterministic Row-Order Permutation
  if (params.channels.includes('row_order') && workingRows.length > 1) {
    const rng = createRng(`${canarySeed}:shuffle`);
    for (let i = workingRows.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = workingRows[i];
      workingRows[i] = workingRows[j];
      workingRows[j] = tmp;
    }
  }

  const priceCol = getPriceColumn(params.headers);
  const textCol = getTextWatermarkColumn(params.headers);
  const zwToken = encodeZeroWidthToken(fingerprintHex);

  // Apply Channel 1 (Zero-Width) & Channel 2 (Numeric Micro-Precision LSB)
  workingRows = workingRows.map((row) => {
    const nextRow = { ...row };
    const rowKey = getRowIdentityKey(nextRow, params.headers);

    if (params.channels.includes('numeric_lsb') && priceCol && nextRow[priceCol] !== undefined) {
      const parsed = parseFloat(String(nextRow[priceCol]).replace(/[^0-9.-]/g, ''));
      if (!Number.isNaN(parsed)) {
        const integerPart = Math.floor(parsed);
        const cents = expectedNumericCents(canarySeed, rowKey);
        nextRow[priceCol] = `${integerPart}.${String(cents).padStart(2, '0')}`;
      }
    }

    if (params.channels.includes('zero_width') && textCol && nextRow[textCol] !== undefined) {
      nextRow[textCol] = `${stripZeroWidthChars(String(nextRow[textCol]))}${zwToken}`;
    }

    return nextRow;
  });

  const rowOrderSignature = workingRows
    .map((r) => getRowIdentityKey(r, params.headers))
    .filter((k) => k.length > 0)
    .slice(0, 150);

  const csvContent = serializeCsv(params.headers, workingRows);
  const fileHash = computeSha256Hex(csvContent);

  const record: ProtectedExportRecord = {
    id: params.exportId,
    exportCode: params.exportCode,
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    recipientLabel: params.recipientLabel,
    datasetType: params.datasetType,
    datasetVersion: params.datasetVersion,
    rowCount: workingRows.length,
    fingerprintRef,
    canarySeed,
    channels: [...params.channels],
    decoySkus,
    rowOrderSignature,
    fileHash,
    status: 'protected',
    expiryDate,
    downloadCount: 1,
    sampleCsv: csvContent,
    createdAt,
    updatedAt: createdAt,
  };

  return { csvContent, record };
}

/**
 * Forensic Leak Investigation Engine:
 * Evaluates a suspected leaked CSV file (intact or modified/truncated/reordered)
 * against all recorded ProtectedExportRecord distributions and computes transparent
 * multi-channel evidence scores.
 */
export function investigateLeakedCsv(
  suspectedCsv: string,
  exportRecords: ProtectedExportRecord[]
): {
  uploadedFileHash: string;
  uploadedRowCount: number;
  extractedZeroWidthHexes: string[];
  candidates: AttributionCandidate[];
} {
  const uploadedFileHash = computeSha256Hex(suspectedCsv);
  const parsed = parseCsv(suspectedCsv);
  const uploadedRowCount = parsed.rows.length;
  const extractedZeroWidthHexes = extractZeroWidthTokens(suspectedCsv);

  const uploadedKeys = parsed.rows
    .map((r) => getRowIdentityKey(r, parsed.headers))
    .filter((k) => k.length > 0);
  const uploadedKeySet = new Set(uploadedKeys);
  const priceCol = getPriceColumn(parsed.headers);

  // Build adjacent pairs in suspected CSV for row-order correlation
  const uploadedPairs = new Set<string>();
  for (let i = 0; i < uploadedKeys.length - 1; i++) {
    uploadedPairs.add(`${uploadedKeys[i]}=>${uploadedKeys[i + 1]}`);
  }

  const candidates: AttributionCandidate[] = exportRecords.map((exp) => {
    const exactHashMatch = exp.fileHash === uploadedFileHash;
    const expectedHex = exp.fingerprintRef.replace(/^FP-/i, '').toUpperCase();

    // Signal 1: Zero-Width Fingerprint Bitstream (weight 0.38)
    const zwHits = extractedZeroWidthHexes.filter((h) => h === expectedHex).length;
    const zwScore =
      uploadedRowCount > 0 && zwHits > 0
        ? Math.min(1, 0.72 + (zwHits / Math.max(1, uploadedRowCount)) * 0.28)
        : 0;

    // Signal 2: Synthetic Canary Decoy Rows (weight 0.32)
    const matchedDecoys = exp.decoySkus.filter((sku) => uploadedKeySet.has(sku));
    const decoyScore =
      exp.decoySkus.length > 0 && matchedDecoys.length > 0
        ? matchedDecoys.length === exp.decoySkus.length
          ? 1
          : 0.78
        : 0;

    // Signal 3: Numeric Micro-Precision Fractional Signature (weight 0.20)
    let numericChecked = 0;
    let numericMatched = 0;
    if (priceCol) {
      for (const row of parsed.rows) {
        const key = getRowIdentityKey(row, parsed.headers);
        const rawVal = String(row[priceCol] ?? '').trim();
        const m = rawVal.match(/\.(\d{2})$/);
        if (key && m) {
          numericChecked++;
          const observedCents = parseInt(m[1], 10);
          if (observedCents === expectedNumericCents(exp.canarySeed, key)) {
            numericMatched++;
          }
        }
      }
    }
    // Require >= 2 matches or > 40% match rate (random false positive rate is ~1.1% per row)
    const numericRate = numericChecked > 0 ? numericMatched / numericChecked : 0;
    const numericScore =
      numericMatched >= 2 && numericRate >= 0.35
        ? Math.min(1, numericRate * 1.15)
        : numericMatched === 1 && numericChecked <= 2
          ? 0.45
          : 0;

    // Signal 4: Row-Order Permutation Concordance (weight 0.10)
    let orderTotalPairs = 0;
    let orderMatchedPairs = 0;
    const filteredExpSeq = exp.rowOrderSignature.filter((k) => uploadedKeySet.has(k));
    for (let i = 0; i < filteredExpSeq.length - 1; i++) {
      orderTotalPairs++;
      if (uploadedPairs.has(`${filteredExpSeq[i]}=>${filteredExpSeq[i + 1]}`)) {
        orderMatchedPairs++;
      }
    }
    const orderScore =
      orderTotalPairs >= 2
        ? Math.max(0, (orderMatchedPairs / orderTotalPairs - 0.15) / 0.85)
        : 0;

    const signals: AttributionSignal[] = [
      {
        channel: 'sha256_integrity',
        label: 'SHA-256 Exact File Integrity',
        weight: 0,
        score: exactHashMatch ? 1 : 0,
        contribution: exactHashMatch ? 1 : 0,
        evidenceDetail: exactHashMatch
          ? 'Exact byte-for-byte SHA-256 digest match (unmodified export copy).'
          : 'File digest differs — file was modified, subsetted, or re-encoded; relying on resilient canary channels.',
      },
      {
        channel: 'zero_width',
        label: 'Zero-Width Bitstream Watermark',
        weight: 0.38,
        score: Number(zwScore.toFixed(3)),
        contribution: Number((zwScore * 0.38).toFixed(3)),
        evidenceDetail:
          zwHits > 0
            ? `Recovered fingerprint ${exp.fingerprintRef} in ${zwHits}/${uploadedRowCount} rows.`
            : 'No matching invisible Unicode watermark tokens detected.',
      },
      {
        channel: 'synthetic_decoy',
        label: 'Synthetic Canary Decoy Rows',
        weight: 0.32,
        score: Number(decoyScore.toFixed(3)),
        contribution: Number((decoyScore * 0.32).toFixed(3)),
        evidenceDetail:
          matchedDecoys.length > 0
            ? `Matched ${matchedDecoys.length}/${exp.decoySkus.length} export-unique decoy SKUs (${matchedDecoys.join(', ')}).`
            : 'No synthetic canary decoy rows present in uploaded CSV.',
      },
      {
        channel: 'numeric_lsb',
        label: 'Numeric Precision Micro-Signature',
        weight: 0.2,
        score: Number(numericScore.toFixed(3)),
        contribution: Number((numericScore * 0.2).toFixed(3)),
        evidenceDetail:
          numericMatched > 0
            ? `${numericMatched}/${numericChecked} fractional decimals match export seed ${exp.canarySeed.slice(0, 8)}… (random expectation ~1.1%).`
            : 'Fractional numeric precision signature did not match.',
      },
      {
        channel: 'row_order',
        label: 'Row-Order Permutation Concordance',
        weight: 0.1,
        score: Number(orderScore.toFixed(3)),
        contribution: Number((orderScore * 0.1).toFixed(3)),
        evidenceDetail:
          orderTotalPairs >= 2
            ? `${orderMatchedPairs}/${orderTotalPairs} surviving adjacent row pairs preserve export permutation.`
            : 'Insufficient surviving rows to score permutation order.',
      },
    ];

    // Weighted combination; if exact SHA-256 matches, evidence score is 1.00.
    // Also boost when >= 2 independent resilient channels strongly corroborate (prevents penalizing a leaker who stripped only one channel!)
    const rawWeighted =
      zwScore * 0.38 + decoyScore * 0.32 + numericScore * 0.2 + orderScore * 0.1;

    const strongChannels = [zwScore, decoyScore, numericScore].filter((s) => s >= 0.7).length;
    let combinedScore = rawWeighted;
    if (exactHashMatch) {
      combinedScore = 1;
    } else if (strongChannels >= 2) {
      combinedScore = Math.min(0.96, rawWeighted + 0.18);
    } else if (decoyScore >= 0.78 || zwScore >= 0.75) {
      combinedScore = Math.min(0.89, Math.max(rawWeighted, 0.68 + rawWeighted * 0.2));
    } else if (numericScore >= 0.85 && numericMatched >= 3) {
      combinedScore = Math.min(0.84, Math.max(rawWeighted, 0.56 + rawWeighted * 0.25));
    }

    const evidenceScore = Number(Math.min(1, Math.max(0, combinedScore)).toFixed(2));
    const tamperingDetected = !exactHashMatch && evidenceScore >= 0.35;

    const activeSignals = signals
      .filter((s) => s.channel !== 'sha256_integrity' && s.score > 0)
      .map((s) => `${s.label}: ${Math.round(s.score * 100)}%`);

    const formulaSummary = exactHashMatch
      ? 'Exact SHA-256 match confirmed (1.00) alongside canary channel verification.'
      : activeSignals.length > 0
        ? `Weighted multi-channel canary attribution (${activeSignals.join(' + ')}) = ${evidenceScore.toFixed(2)}.`
        : 'No statistically significant canary signal matched this distribution record.';

    return {
      exportId: exp.id,
      exportCode: exp.exportCode,
      datasetType: exp.datasetType,
      ownerId: exp.ownerId,
      ownerName: exp.ownerName,
      recipientLabel: exp.recipientLabel,
      fingerprintRef: exp.fingerprintRef,
      evidenceScore,
      exactHashMatch,
      tamperingDetected,
      signals,
      formulaSummary,
    };
  });

  candidates.sort((a, b) => b.evidenceScore - a.evidenceScore);

  return {
    uploadedFileHash,
    uploadedRowCount,
    extractedZeroWidthHexes,
    candidates,
  };
}

/**
 * Utility for security teams to test canary resilience by simulating a real-world
 * modified leak (row deletion, reordering, text normalization / zero-width stripping).
 */
export function simulateTamperedLeakCsv(
  originalCsv: string,
  options: { dropFraction?: number; shuffle?: boolean; stripZeroWidth?: boolean; editFirstTitle?: boolean } = {}
): string {
  const parsed = parseCsv(originalCsv);
  if (parsed.headers.length === 0 || parsed.rows.length === 0) return originalCsv;

  let rows = parsed.rows.map((r) => ({ ...r }));

  if (options.stripZeroWidth) {
    rows = rows.map((r) => {
      const cleaned: Record<string, string> = {};
      for (const h of parsed.headers) {
        cleaned[h] = stripZeroWidthChars(String(r[h] ?? ''));
      }
      return cleaned;
    });
  }

  if (options.dropFraction && options.dropFraction > 0 && rows.length > 3) {
    const keepCount = Math.max(3, Math.ceil(rows.length * (1 - options.dropFraction)));
    // Keep rows deterministically from the end + middle so decoy & real rows mix realistically
    const step = rows.length / keepCount;
    const kept: Record<string, string>[] = [];
    for (let i = 0; i < keepCount; i++) {
      kept.push(rows[Math.min(rows.length - 1, Math.floor(i * step))]);
    }
    // Always preserve last row if it wasn't picked to mimic partial table copy
    if (!kept.includes(rows[rows.length - 1])) {
      kept[kept.length - 1] = rows[rows.length - 1];
    }
    rows = kept;
  }

  if (options.shuffle && rows.length > 1) {
    rows = [...rows].reverse();
  }

  if (options.editFirstTitle && rows.length > 0) {
    const titleCol = parsed.headers.find((h) => h.toLowerCase().includes('title')) ?? parsed.headers[1];
    if (titleCol) {
      rows[0][titleCol] = `${rows[0][titleCol]} (Resold Lot)`;
    }
  }

  return serializeCsv(parsed.headers, rows);
}
