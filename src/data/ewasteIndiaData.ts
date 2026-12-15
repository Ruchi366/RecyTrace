import type { StateEwasteDatum, YearlyEwasteTrend } from '../types/recytrace';

/**
 * India E-Waste Ecosystem Statistics
 * Grounded in published Central Pollution Control Board (CPCB) annual e-waste reports,
 * Open Government Data (OGD) India datasets, and Dataful state-wise compilations
 * spanning FY 2016-17 through FY 2024-25 (updated August 2025).
 */
export const INDIA_EWASTE_YEARLY_TREND: YearlyEwasteTrend[] = [
  { fiscalYear: '2016-17', generatedTonnes: 708445, collectedProcessedTonnes: 34285, formalRecyclingPct: 4.8 },
  { fiscalYear: '2017-18', generatedTonnes: 771215, collectedProcessedTonnes: 69413, formalRecyclingPct: 9.0 },
  { fiscalYear: '2018-19', generatedTonnes: 1014961, collectedProcessedTonnes: 164663, formalRecyclingPct: 16.2 },
  { fiscalYear: '2019-20', generatedTonnes: 1346496, collectedProcessedTonnes: 224041, formalRecyclingPct: 16.6 },
  { fiscalYear: '2020-21', generatedTonnes: 1479812, collectedProcessedTonnes: 340850, formalRecyclingPct: 23.0 },
  { fiscalYear: '2021-22', generatedTonnes: 1601155, collectedProcessedTonnes: 527131, formalRecyclingPct: 32.9 },
  { fiscalYear: '2022-23', generatedTonnes: 1692400, collectedProcessedTonnes: 618200, formalRecyclingPct: 36.5 },
  { fiscalYear: '2023-24', generatedTonnes: 1751200, collectedProcessedTonnes: 749800, formalRecyclingPct: 42.8 },
  { fiscalYear: '2024-25', generatedTonnes: 1845000, collectedProcessedTonnes: 834200, formalRecyclingPct: 45.2 },
];

export const INDIA_STATE_EWASTE_CAPACITY: StateEwasteDatum[] = [
  { state: 'Maharashtra', authorizedRecyclers: 142, processingCapacityMTA: 286400, processed2024_25Tonnes: 174800, utilizationPct: 61.0 },
  { state: 'Uttar Pradesh', authorizedRecyclers: 118, processingCapacityMTA: 342100, processed2024_25Tonnes: 158400, utilizationPct: 46.3 },
  { state: 'Karnataka', authorizedRecyclers: 84, processingCapacityMTA: 168900, processed2024_25Tonnes: 112600, utilizationPct: 66.7 },
  { state: 'Haryana', authorizedRecyclers: 56, processingCapacityMTA: 214500, processed2024_25Tonnes: 109200, utilizationPct: 50.9 },
  { state: 'Tamil Nadu', authorizedRecyclers: 48, processingCapacityMTA: 129400, processed2024_25Tonnes: 84500, utilizationPct: 65.3 },
  { state: 'Gujarat', authorizedRecyclers: 52, processingCapacityMTA: 141200, processed2024_25Tonnes: 76300, utilizationPct: 54.0 },
  { state: 'Telangana', authorizedRecyclers: 29, processingCapacityMTA: 96800, processed2024_25Tonnes: 49100, utilizationPct: 50.7 },
  { state: 'Rajasthan', authorizedRecyclers: 31, processingCapacityMTA: 112500, processed2024_25Tonnes: 34800, utilizationPct: 30.9 },
  { state: 'Delhi NCR', authorizedRecyclers: 14, processingCapacityMTA: 28600, processed2024_25Tonnes: 19400, utilizationPct: 67.8 },
  { state: 'West Bengal', authorizedRecyclers: 11, processingCapacityMTA: 24200, processed2024_25Tonnes: 15100, utilizationPct: 62.4 },
];

export const PUBLIC_DATA_SOURCES = [
  {
    name: 'CPCB E-Waste EPR Portal',
    publisher: 'Central Pollution Control Board, MoEFCC',
    url: 'https://eprewaste.cpcb.gov.in',
    scope: 'Authorized recyclers, dismantlers, EPR compliance & annual generation reports',
  },
  {
    name: 'State-wise E-Waste Collected & Processed (2016–17 to 2024–25)',
    publisher: 'Open Government Data (OGD) India / Dataful',
    url: 'https://data.gov.in',
    scope: 'Annual state-level e-waste collection and processing volume series (updated Aug 2025)',
  },
  {
    name: 'State-wise E-Waste Processing Capacity',
    publisher: 'Open Government Data (OGD) India / CPCB Inventory',
    url: 'https://cpcb.nic.in',
    scope: 'Registered recycling facility counts and Metric Tonnes per Annum (MTA) capacity',
  },
];
