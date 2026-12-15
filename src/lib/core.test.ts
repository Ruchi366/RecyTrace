import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePcbValuation, SUPPORTED_PCB_COMPONENTS } from './valuation';
import {
  computeSha256Hex,
  generateProtectedCsv,
  investigateLeakedCsv,
  parseCsv,
  serializeCsv,
  simulateTamperedLeakCsv,
} from './canaryEngine';
import type { PcbListing } from '../types/recytrace';

test('calculatePcbValuation produces transparent range with condition and testing adjustments', () => {
  const result = calculatePcbValuation({
    category: 'Server / Enterprise Motherboard',
    condition: 'Grade B - Minor Wear',
    testingStatus: 'Untested',
    quantity: 10,
    weightGrams: 850,
    components: [
      { ...SUPPORTED_PCB_COMPONENTS[0], count: 1, confidence: 0.92 },
      { ...SUPPORTED_PCB_COMPONENTS[1], count: 2, confidence: 0.89 },
    ],
  });

  assert.equal(result.componentReferenceTotal, 420 + 185 * 2);
  assert.ok(result.conditionAdjustment < 0, 'Grade B should apply a negative condition adjustment');
  assert.ok(result.testingAdjustment < 0, 'Untested status should discount valuation');
  assert.ok(result.estimatedMin < result.midpointEstimate);
  assert.ok(result.estimatedMax > result.midpointEstimate);
  assert.equal(result.totalLotMin, result.estimatedMin * 10);
  assert.equal(result.totalLotMax, result.estimatedMax * 10);
});

test('calculatePcbValuation incorporates comparable active marketplace listings when available', () => {
  const fakeComp: PcbListing = {
    id: 'lst-comp-1',
    pcbId: 'PCB-2026-COMP01',
    sku: 'RT-SRV-001',
    sellerId: 'u1',
    sellerName: 'Test Dealer',
    sellerVerified: true,
    title: 'Dual Socket Board',
    category: 'Server / Enterprise Motherboard',
    manufacturer: 'Supermicro',
    modelNumber: 'X11DPH',
    condition: 'Grade A - Intact',
    testingStatus: 'Tested Functional',
    quantity: 4,
    weightGrams: 900,
    referenceValue: 1200,
    estimatedMin: 1100,
    estimatedMax: 1500,
    askingPrice: 2400,
    location: 'Pune',
    description: 'Clean',
    imageUrl: '/src/assets/images/pcb_server_board_1795614352406.jpg',
    components: [],
    status: 'available',
    visibility: 'public',
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
  };

  const withoutComps = calculatePcbValuation({
    category: 'Server / Enterprise Motherboard',
    condition: 'Grade A - Intact',
    testingStatus: 'Tested Functional',
    quantity: 1,
    weightGrams: 700,
    components: [{ ...SUPPORTED_PCB_COMPONENTS[1], count: 2, confidence: 0.95 }],
    comparableListings: [],
  });

  const withComps = calculatePcbValuation({
    category: 'Server / Enterprise Motherboard',
    condition: 'Grade A - Intact',
    testingStatus: 'Tested Functional',
    quantity: 1,
    weightGrams: 700,
    components: [{ ...SUPPORTED_PCB_COMPONENTS[1], count: 2, confidence: 0.95 }],
    comparableListings: [fakeComp],
  });

  assert.equal(withComps.comparableMedianInr, 2400);
  assert.ok(withComps.midpointEstimate > withoutComps.midpointEstimate);
  assert.ok(withComps.uncertaintyPct < withoutComps.uncertaintyPct);
});

test('CSV parser and serializer round-trip quoted commas cleanly', () => {
  const headers = ['sku', 'title', 'location', 'asking_price_inr'];
  const rows = [
    { sku: 'RT-101', title: 'Server Board, Dual Xeon', location: 'Pune, MH', asking_price_inr: '1450' },
    { sku: 'RT-102', title: 'Telecom "RF" Unit', location: 'Chennai, TN', asking_price_inr: '1980' },
  ];
  const csv = serializeCsv(headers, rows);
  const parsed = parseCsv(csv);
  assert.deepEqual(parsed.headers, headers);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].title, 'Server Board, Dual Xeon');
  assert.equal(parsed.rows[1].title, 'Telecom "RF" Unit');
});

test('SHA-256 produces standard known digest for "abc"', () => {
  assert.equal(
    computeSha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

test('Canary engine attributes both unmodified and heavily tampered CSV leaks accurately', () => {
  const headers = ['sku', 'title', 'category', 'location', 'quantity', 'asking_price_inr', 'status'];
  const baseRows = [
    { sku: 'RT-SRV-101', title: 'Dell PowerEdge R740 Board', category: 'Server / Enterprise Motherboard', location: 'Pune, MH', quantity: '12', asking_price_inr: '1850', status: 'available' },
    { sku: 'RT-TEL-102', title: 'Nokia AirScale Baseband', category: 'Telecom RF / Baseband Board', location: 'Bengaluru, KA', quantity: '8', asking_price_inr: '2400', status: 'available' },
    { sku: 'RT-GPU-103', title: 'Quadro RTX Logic PCB', category: 'Workstation GPU / Accelerator PCB', location: 'Chennai, TN', quantity: '5', asking_price_inr: '2150', status: 'available' },
    { sku: 'RT-PLC-104', title: 'Siemens S7-1500 Controller', category: 'Industrial PLC / Automation Controller', location: 'Ahmedabad, GJ', quantity: '15', asking_price_inr: '1320', status: 'available' },
    { sku: 'RT-NET-105', title: 'Cisco Catalyst 9300 Board', category: 'Networking Switch / Router Mainboard', location: 'Gurugram, HR', quantity: '10', asking_price_inr: '1640', status: 'available' },
  ];

  const expA = generateProtectedCsv({
    exportId: 'exp_1001',
    exportCode: 'EXP-1001',
    ownerId: 'dealer_a',
    ownerName: 'Sahyadri E-Recovery',
    recipientLabel: 'Dealer A (Pune)',
    datasetType: 'inventory',
    datasetVersion: 'v2.4',
    headers,
    rows: baseRows,
    channels: ['zero_width', 'numeric_lsb', 'synthetic_decoy', 'row_order'],
    createdAt: '2026-11-20T10:00:00.000Z',
  });

  const expB = generateProtectedCsv({
    exportId: 'exp_1002',
    exportCode: 'EXP-1002',
    ownerId: 'dealer_b',
    ownerName: 'Kaveri Circuit Recycling',
    recipientLabel: 'Dealer B (Bengaluru)',
    datasetType: 'inventory',
    datasetVersion: 'v2.4',
    headers,
    rows: baseRows,
    channels: ['zero_width', 'numeric_lsb', 'synthetic_decoy', 'row_order'],
    createdAt: '2026-11-21T12:00:00.000Z',
  });

  // 1. Unmodified copy of EXP-1002
  const intactResult = investigateLeakedCsv(expB.csvContent, [expA.record, expB.record]);
  assert.equal(intactResult.candidates[0].exportCode, 'EXP-1002');
  assert.equal(intactResult.candidates[0].exactHashMatch, true);
  assert.equal(intactResult.candidates[0].evidenceScore, 1);

  // 2. Heavily tampered copy of EXP-1002 (drop 40% rows, reverse order, strip zero-width chars, edit title)
  const tamperedCsv = simulateTamperedLeakCsv(expB.csvContent, {
    dropFraction: 0.4,
    shuffle: true,
    stripZeroWidth: true,
    editFirstTitle: true,
  });

  const tamperedResult = investigateLeakedCsv(tamperedCsv, [expA.record, expB.record]);
  assert.equal(tamperedResult.candidates[0].exportCode, 'EXP-1002');
  assert.equal(tamperedResult.candidates[0].exactHashMatch, false);
  assert.equal(tamperedResult.candidates[0].tamperingDetected, true);
  assert.ok(
    tamperedResult.candidates[0].evidenceScore >= 0.7,
    `Expected resilient score >= 0.70, got ${tamperedResult.candidates[0].evidenceScore}`
  );
  assert.ok(
    tamperedResult.candidates[0].evidenceScore > tamperedResult.candidates[1].evidenceScore + 0.4,
    'Correct export must clearly separate from non-matching exports'
  );

  // 3. Unrelated clean CSV produces low/zero score
  const unrelatedCsv = serializeCsv(headers, [
    { sku: 'EXT-999', title: 'Unrelated Printer Board', category: 'Other', location: 'Jaipur', quantity: '2', asking_price_inr: '300', status: 'available' },
    { sku: 'EXT-998', title: 'Unrelated Router Board', category: 'Other', location: 'Surat', quantity: '3', asking_price_inr: '450', status: 'available' },
  ]);
  const cleanResult = investigateLeakedCsv(unrelatedCsv, [expA.record, expB.record]);
  assert.ok(cleanResult.candidates[0].evidenceScore < 0.15, 'Unrelated CSV must not trigger false match');

  // 4. Extreme tamper: strip zero-width, delete ALL decoy rows, and reverse remaining 3 real rows
  const parsedB = parseCsv(
    simulateTamperedLeakCsv(expB.csvContent, { stripZeroWidth: true, shuffle: true })
  );
  const nonDecoyRows = parsedB.rows.filter((r) => !expB.record.decoySkus.includes(r.sku)).slice(0, 3);
  const numericOnlyCsv = serializeCsv(parsedB.headers, nonDecoyRows);
  const numericOnlyRes = investigateLeakedCsv(numericOnlyCsv, [expA.record, expB.record]);
  assert.equal(numericOnlyRes.candidates[0].exportCode, 'EXP-1002');
  assert.ok(
    numericOnlyRes.candidates[0].evidenceScore >= 0.55,
    `Expected numeric-only surviving score >= 0.55, got ${numericOnlyRes.candidates[0].evidenceScore}`
  );
});
