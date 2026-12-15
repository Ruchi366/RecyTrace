import type {
  BoardCondition,
  PcbComponent,
  PcbListing,
  TestingStatus,
  ValuationBreakdown,
} from '../types/recytrace';

export interface SupportedComponentSpec {
  code: string;
  name: string;
  unitReferenceInr: number;
  recoveryNotes: string;
}

/**
 * Documented PCB component classes supported by RecyTrace's visual inspector
 * and reference valuation model. Benchmarks are illustrative INR secondary-market
 * and precious-metal recovery references (never guaranteed payout quotes).
 */
export const SUPPORTED_PCB_COMPONENTS: SupportedComponentSpec[] = [
  {
    code: 'FPGA_BGA',
    name: 'FPGA / Enterprise ASIC BGA',
    unitReferenceInr: 420,
    recoveryNotes: 'High-value reusable silicon or gold-wire-bond BGA recovery',
  },
  {
    code: 'CPU_SOCKET',
    name: 'Server CPU Socket / LGA Array',
    unitReferenceInr: 185,
    recoveryNotes: 'Dense gold-plated contact pins and palladium-alloy traces',
  },
  {
    code: 'GPU_DIE',
    name: 'Workstation GPU / Compute Silicon',
    unitReferenceInr: 540,
    recoveryNotes: 'Secondary resale demand if substrate intact; high BGA density',
  },
  {
    code: 'MEMORY_IC',
    name: 'DDR / GDDR Memory IC Package',
    unitReferenceInr: 65,
    recoveryNotes: 'Harvestable memory dies and fine-pitch BGA solder spheres',
  },
  {
    code: 'GOLD_FINGER',
    name: 'Gold-Plated Edge Connector / PCIe Bus',
    unitReferenceInr: 95,
    recoveryNotes: 'ENIG / hard-gold plated edge contacts with reliable Au yield',
  },
  {
    code: 'TANTALUM_MLCC',
    name: 'Tantalum & MLCC Capacitor Bank',
    unitReferenceInr: 45,
    recoveryNotes: 'Tantalum pentoxide and palladium-silver ceramic MLCC cluster',
  },
  {
    code: 'RF_SHIELD_SMA',
    name: 'RF Shield Can & Gold SMA Coaxial',
    unitReferenceInr: 110,
    recoveryNotes: 'Machined brass-gold RF connectors and telecom front-end blocks',
  },
  {
    code: 'MCU_QFP',
    name: 'Microcontroller / QFP Integrated Circuit',
    unitReferenceInr: 75,
    recoveryNotes: 'Reusable industrial MCU or fine-pitch leadframe gold recovery',
  },
  {
    code: 'POLYMER_CAP',
    name: 'Solid Polymer Capacitor Array',
    unitReferenceInr: 22,
    recoveryNotes: 'Reusable power-filtering passives on intact logic boards',
  },
  {
    code: 'VRM_INDUCTOR',
    name: 'VRM Power Stage & Copper Choke',
    unitReferenceInr: 38,
    recoveryNotes: 'High-purity copper windings and DrMOS power stages',
  },
  {
    code: 'RELAY_OPTO',
    name: 'Industrial Relay / Optocoupler Bank',
    unitReferenceInr: 55,
    recoveryNotes: 'Silver-alloy relay contacts and modular industrial isolation ICs',
  },
  {
    code: 'ML_FR4_CORE',
    name: 'Multi-Layer Copper FR4 Substrate',
    unitReferenceInr: 80,
    recoveryNotes: '6–12 layer inner copper planes; weight-dependent recovery floor',
  },
];

export const BOARD_CATEGORIES = [
  'Server / Enterprise Motherboard',
  'Telecom RF / Baseband Board',
  'Workstation GPU / Accelerator PCB',
  'Industrial PLC / Automation Controller',
  'Networking Switch / Router Mainboard',
  'Consumer Laptop / Desktop Mainboard',
  'Power Supply / Inverter Control Board',
] as const;

const CATEGORY_BASE_INR: Record<string, number> = {
  'Server / Enterprise Motherboard': 340,
  'Telecom RF / Baseband Board': 460,
  'Workstation GPU / Accelerator PCB': 390,
  'Industrial PLC / Automation Controller': 280,
  'Networking Switch / Router Mainboard': 310,
  'Consumer Laptop / Desktop Mainboard': 160,
  'Power Supply / Inverter Control Board': 110,
};

const CONDITION_MULTIPLIER: Record<BoardCondition, number> = {
  'Grade A - Intact': 1.0,
  'Grade B - Minor Wear': 0.84,
  'Grade C - Damaged / Salvage': 0.62,
  'Scrap / Recovery Only': 0.42,
};

const TESTING_MULTIPLIER: Record<TestingStatus, number> = {
  'Tested Functional': 1.18,
  'Power-On Verified': 1.05,
  Untested: 0.9,
  'Non-Functional': 0.72,
};

export interface ValuationInput {
  category: string;
  condition: BoardCondition;
  testingStatus: TestingStatus;
  quantity: number;
  weightGrams: number;
  components: PcbComponent[];
  comparableListings?: PcbListing[];
}

export function calculatePcbValuation(input: ValuationInput): ValuationBreakdown {
  const safeQty = Math.max(1, Math.round(input.quantity || 1));
  const safeWeight = Math.max(20, input.weightGrams || 250);

  const componentReferenceTotal = Math.round(
    input.components.reduce((sum, c) => {
      const count = Math.max(0, c.count);
      const unitVal = Math.max(0, c.unitReferenceInr);
      return sum + count * unitVal;
    }, 0)
  );

  const categoryBaseInr = CATEGORY_BASE_INR[input.category] ?? 180;
  // Add modest copper/substrate weight factor (₹0.18 per gram above 250g baseline)
  const weightBonus = Math.round(Math.max(0, safeWeight - 250) * 0.18);
  const referenceValue = Math.round(componentReferenceTotal + categoryBaseInr + weightBonus);

  const conditionFactor = CONDITION_MULTIPLIER[input.condition] ?? 0.75;
  const afterCondition = Math.round(referenceValue * conditionFactor);
  const conditionAdjustment = afterCondition - referenceValue;

  const testingFactor = TESTING_MULTIPLIER[input.testingStatus] ?? 0.9;
  const afterTesting = Math.round(afterCondition * testingFactor);
  const testingAdjustment = afterTesting - afterCondition;

  // Compute comparable marketplace listing median (if active listings in same category exist)
  const matchingComps = (input.comparableListings ?? []).filter(
    (l) =>
      l.category === input.category &&
      l.status !== 'flagged' &&
      l.askingPrice > 0
  );

  let comparableMedianInr: number | null = null;
  if (matchingComps.length > 0) {
    const sorted = [...matchingComps]
      .map((l) => l.askingPrice)
      .sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    comparableMedianInr =
      sorted.length % 2 === 1
        ? sorted[mid]
        : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }

  // Blend model estimate with comparable marketplace median (70% component model / 30% market comps)
  const midpointEstimate =
    comparableMedianInr !== null
      ? Math.round(afterTesting * 0.7 + comparableMedianInr * 0.3)
      : afterTesting;

  // Uncertainty band widens for untested/scrap boards or zero comparable listings
  let uncertaintyPct = 12;
  if (input.testingStatus === 'Untested') uncertaintyPct += 5;
  if (input.condition === 'Grade C - Damaged / Salvage') uncertaintyPct += 4;
  if (comparableMedianInr === null) uncertaintyPct += 4;

  const estimatedMin = Math.max(50, Math.round(midpointEstimate * (1 - uncertaintyPct / 100)));
  const estimatedMax = Math.max(
    estimatedMin + 25,
    Math.round(midpointEstimate * (1 + uncertaintyPct / 100))
  );

  const valuationSources: string[] = [
    `Component reference schedule (${input.components.length} classes)`,
    `Board category baseline (${input.category})`,
    `Condition (${input.condition}) & testing (${input.testingStatus}) adjustments`,
  ];
  if (comparableMedianInr !== null) {
    valuationSources.push(
      `${matchingComps.length} comparable active marketplace listing${matchingComps.length > 1 ? 's' : ''} (median ₹${comparableMedianInr.toLocaleString('en-IN')})`
    );
  } else {
    valuationSources.push('No comparable listings yet — wider uncertainty band applied');
  }

  return {
    componentReferenceTotal,
    categoryBaseInr,
    referenceValue,
    conditionAdjustment,
    testingAdjustment,
    comparableMedianInr,
    comparableCount: matchingComps.length,
    estimatedMin,
    estimatedMax,
    midpointEstimate,
    totalLotMin: estimatedMin * safeQty,
    totalLotMax: estimatedMax * safeQty,
    uncertaintyPct,
    valuationSources,
  };
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}
