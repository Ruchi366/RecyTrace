export type UserRole = 'seller' | 'buyer' | 'security_admin' | 'platform_admin';

export type BoardCondition =
  | 'Grade A - Intact'
  | 'Grade B - Minor Wear'
  | 'Grade C - Damaged / Salvage'
  | 'Scrap / Recovery Only';

export type TestingStatus =
  | 'Tested Functional'
  | 'Power-On Verified'
  | 'Untested'
  | 'Non-Functional';

export type ListingStatus =
  | 'available'
  | 'reserved'
  | 'sold'
  | 'recycled'
  | 'expired'
  | 'flagged';

export type DatasetType = 'inventory' | 'transactions' | 'suppliers';

export type CanaryChannel =
  | 'zero_width'
  | 'numeric_lsb'
  | 'synthetic_decoy'
  | 'row_order';

export type InvestigationStatus =
  | 'open'
  | 'under_investigation'
  | 'resolved'
  | 'dismissed';

export type EvidenceVerificationVerdict =
  | 'MATCH'
  | 'MISMATCH'
  | 'NOT_FOUND'
  | 'ERROR';

export interface UserProfile {
  uid: string;
  displayName: string;
  organization: string;
  role: UserRole;
  verifiedDealer: boolean;
  onboardingCompleted?: boolean;
  city: string;
  state: string;
  email?: string;
  phone?: string;
  gstNumber?: string;
  pickupAddress?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListingImage {
  id: string;
  storagePath: string;
  downloadUrl: string;
  publicId?: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface PcbComponent {
  code: string;
  name: string;
  count: number;
  confidence: number; // 0 to 1
  unitReferenceInr: number;
  recoveryNotes: string;
}

export interface ValuationBreakdown {
  componentReferenceTotal: number;
  categoryBaseInr: number;
  referenceValue: number;
  conditionAdjustment: number;
  testingAdjustment: number;
  comparableMedianInr: number | null;
  comparableCount: number;
  estimatedMin: number;
  estimatedMax: number;
  midpointEstimate: number;
  totalLotMin: number;
  totalLotMax: number;
  uncertaintyPct: number;
  valuationSources: string[];
}

export interface PcbListing {
  id: string;
  pcbId: string;
  sku: string;
  sellerId: string;
  sellerName: string;
  sellerVerified: boolean;
  title: string;
  category: string;
  manufacturer: string;
  modelNumber: string;
  condition: BoardCondition;
  testingStatus: TestingStatus;
  quantity: number;
  weightGrams: number;
  referenceValue: number;
  estimatedMin: number;
  estimatedMax: number;
  askingPrice: number;
  location: string;
  description: string;
  imageUrl: string;
  images?: ListingImage[];
  evidenceStatus?: 'registered' | 'unregistered';
  inspectionStatus?: 'ai_inspected' | 'manual_verified' | 'pending';
  components: PcbComponent[];
  status: ListingStatus;
  visibility: 'public' | 'private';
  createdAt: string;
  updatedAt: string;
}

export interface Quotation {
  id: string;
  listingId: string;
  listingTitle: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  requestType: 'quotation' | 'purchase';
  requestedQuantity: number;
  offeredUnitPrice: number;
  message: string;
  sellerResponse: string;
  status: 'pending' | 'accepted' | 'countered' | 'declined' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface TransactionRecord {
  id: string;
  quotationId: string;
  listingId: string;
  pcbId?: string;
  listingTitle: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  status: 'settled' | 'dispatched' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  title: string;
  message: string;
  category: 'quotation' | 'transaction' | 'forensics' | 'admin' | 'system';
  resourceId: string;
  read: boolean;
  createdAt: string;
}

export interface PcbEvidenceRecord {
  id: string;
  pcbId: string;
  listingId: string;
  uploaderId: string;
  uploaderName: string;
  evidenceType: 'original_pcb_photo' | 'supporting_document';
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256Hash: string;
  storagePath: string;
  attestationSignature: string;
  serverTimestamp: string;
  createdAt: string;
}

export interface EvidenceVerificationRecord {
  id: string;
  pcbId: string;
  evidenceId: string;
  verifierId: string;
  verifierName: string;
  submittedFileName: string;
  submittedHash: string;
  registeredHash: string;
  result: EvidenceVerificationVerdict;
  serverTimestamp: string;
  createdAt: string;
}

export interface PublicPcbVerificationRecord {
  pcbId: string;
  listingId: string;
  sku: string;
  title: string;
  category: string;
  manufacturer: string;
  modelNumber: string;
  condition: BoardCondition;
  testingStatus: TestingStatus;
  listingStatus: ListingStatus;
  evidenceStatus: 'registered' | 'unregistered';
  evidenceHashPrefix: string;
  evidenceCount: number;
  inspectionStatus: 'ai_inspected' | 'manual_verified' | 'pending';
  verificationCount: number;
  lastVerificationResult: EvidenceVerificationVerdict | 'NONE';
  lastVerifiedAt: string;
  updatedAt: string;
}

export interface ProtectedExportRecord {
  id: string;
  exportCode: string;
  ownerId: string;
  ownerName: string;
  recipientLabel: string;
  datasetType: DatasetType;
  datasetVersion: string;
  rowCount: number;
  fingerprintRef: string;
  canarySeed: string;
  channels: CanaryChannel[];
  decoySkus: string[];
  rowOrderSignature: string[];
  fileHash: string;
  status: 'protected' | 'expired' | 'flagged' | 'revoked';
  expiryDate: string;
  downloadCount: number;
  sampleCsv?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttributionSignal {
  channel: 'sha256_integrity' | CanaryChannel;
  label: string;
  weight: number;
  score: number; // 0 to 1
  contribution: number;
  evidenceDetail: string;
}

export interface AttributionCandidate {
  exportId: string;
  exportCode: string;
  datasetType: DatasetType;
  ownerId: string;
  ownerName: string;
  recipientLabel: string;
  fingerprintRef: string;
  evidenceScore: number; // 0 to 1
  exactHashMatch: boolean;
  tamperingDetected: boolean;
  signals: AttributionSignal[];
  formulaSummary: string;
}

export interface LeakInvestigation {
  id: string;
  caseCode: string;
  initiatorId: string;
  initiatorName: string;
  datasetLabel: string;
  uploadedFileName: string;
  uploadedFileHash: string;
  uploadedRowCount: number;
  matchedExportCode: string;
  matchedOwnerName: string;
  evidenceScore: number;
  exactHashMatch: boolean;
  tamperingDetected: boolean;
  signalSummary: string;
  candidates: AttributionCandidate[];
  status: InvestigationStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  sequence?: number;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  metadata?: Record<string, string | number | boolean>;
  previousHash?: string;
  currentHash?: string;
  serverTimestamp?: string;
  createdAt: string;
}

export interface PlatformConfig {
  id: string;
  defaultExpiryDays: number;
  enabledChannels: CanaryChannel[];
  categories: string[];
  updatedBy: string;
  updatedAt: string;
}

export interface PcbAnalysisResult {
  boardCategory: string;
  suggestedManufacturer: string;
  suggestedModel: string;
  assessedCondition: BoardCondition;
  estimatedWeightGrams: number;
  components: PcbComponent[];
  limitations: string[];
  inspectionSummary: string;
  modelSource: string;
}

export interface YearlyEwasteTrend {
  fiscalYear: string;
  generatedTonnes: number;
  collectedProcessedTonnes: number;
  formalRecyclingPct: number;
}

export interface StateEwasteDatum {
  state: string;
  authorizedRecyclers: number;
  processingCapacityMTA: number;
  processed2024_25Tonnes: number;
  utilizationPct: number;
}
