import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  getAuthHeaders,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  generateProtectedCsv,
  investigateLeakedCsv,
  parseCsv,
} from '../lib/canaryEngine';
import { calculatePcbValuation, BOARD_CATEGORIES } from '../lib/valuation';
import {
  arrayBufferToBase64,
  computeFileSha256Hex,
  evaluateEvidenceHashComparison,
  FORENSIC_INTEGRITY_DISCLAIMER,
  generateUniquePcbId,
} from '../lib/forensics';
import {
  buildChainedAuditEntry,
  GENESIS_AUDIT_HASH,
} from '../lib/auditChain';
import {
  evaluateAtomicOrderSettlement,
  validateQuotationRequest,
} from '../lib/marketplaceRules';
import { uploadForensicEvidenceFile } from '../lib/storage';
import type {
  AuditLogEntry,
  BoardCondition,
  CanaryChannel,
  DatasetType,
  EvidenceVerificationRecord,
  EvidenceVerificationVerdict,
  InvestigationStatus,
  LeakInvestigation,
  ListingStatus,
  NotificationRecord,
  PcbEvidenceRecord,
  PcbListing,
  PlatformConfig,
  ProtectedExportRecord,
  PublicPcbVerificationRecord,
  Quotation,
  TestingStatus,
  TransactionRecord,
  UserProfile,
  UserRole,
} from '../types/recytrace';

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'warning';
  message: string;
}

export interface EvidenceVerifyResponse {
  pcbId: string;
  verdict: EvidenceVerificationVerdict;
  computedHash: string;
  registeredHash: string;
  detail: string;
  disclaimer: string;
  serverTimestamp: string;
  evidenceId?: string;
}

const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  id: 'default',
  defaultExpiryDays: 30,
  enabledChannels: ['zero_width', 'numeric_lsb', 'synthetic_decoy', 'row_order'],
  categories: [...BOARD_CATEGORIES],
  updatedBy: 'System Default',
  updatedAt: new Date().toISOString(),
};

interface RecyTraceContextValue {
  // Auth & Profile State
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  isLiveFirestore: boolean;
  currentUser: UserProfile | null;
  needsOnboarding: boolean;
  needsEmailVerification: boolean;
  isAdmin: boolean;
  isSecurityAdmin: boolean;
  // Auth Actions
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (input: {
    email: string;
    password: string;
    displayName: string;
    organization: string;
    role: 'buyer' | 'seller';
    city: string;
    state: string;
    phone?: string;
    gstNumber?: string;
  }) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerificationStatus: () => Promise<boolean>;
  completeOnboarding: (input: {
    displayName: string;
    organization: string;
    role: 'buyer' | 'seller';
    city: string;
    state: string;
    phone?: string;
    gstNumber?: string;
  }) => Promise<void>;
  bootstrapAdminRole: (provisionSecret?: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  // Live Firestore Collections (Zero Seed Data in Production)
  users: UserProfile[];
  listings: PcbListing[];
  savedListingIds: string[];
  quotations: Quotation[];
  transactions: TransactionRecord[];
  notifications: NotificationRecord[];
  evidenceRecords: PcbEvidenceRecord[];
  verificationRecords: EvidenceVerificationRecord[];
  protectedExports: ProtectedExportRecord[];
  investigations: LeakInvestigation[];
  auditLogs: AuditLogEntry[];
  platformConfig: PlatformConfig;
  // Live UI Notices
  notices: ToastNotice[];
  dismissNotice: (id: string) => void;
  pushNotice: (message: string, tone?: ToastNotice['tone']) => void;
  // Seller / Marketplace Actions
  createListing: (
    input: Omit<
      PcbListing,
      'id' | 'pcbId' | 'sku' | 'sellerId' | 'sellerName' | 'sellerVerified' | 'createdAt' | 'updatedAt'
    > & { pcbId?: string }
  ) => Promise<PcbListing>;
  updateListing: (id: string, patch: Partial<PcbListing>) => Promise<void>;
  deleteListing: (id: string) => Promise<void>;
  bulkImportListingsCsv: (csvText: string) => Promise<{ imported: number; skipped: number }>;
  // Buyer & Transaction Actions
  toggleSaveListing: (listingId: string) => Promise<void>;
  createQuotation: (input: {
    listingId: string;
    requestType: 'quotation' | 'purchase';
    requestedQuantity: number;
    offeredUnitPrice: number;
    message: string;
  }) => Promise<Quotation>;
  respondToQuotation: (
    quotationId: string,
    status: 'accepted' | 'countered' | 'declined',
    sellerResponse: string,
    counterPrice?: number
  ) => Promise<void>;
  completeQuotationAsTransaction: (quotationId: string) => Promise<TransactionRecord | null>;
  updateTransactionStatus: (
    transactionId: string,
    status: TransactionRecord['status']
  ) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  // PCB Digital Forensics & Public QR Verification
  registerPcbEvidence: (input: {
    pcbId: string;
    listingId: string;
    file: File;
    evidenceType: 'original_pcb_photo' | 'supporting_document';
    onProgress?: (pct: number) => void;
  }) => Promise<PcbEvidenceRecord>;
  verifyPcbEvidenceFile: (input: {
    pcbId: string;
    file: File;
  }) => Promise<EvidenceVerifyResponse>;
  lookupPublicPcbVerification: (pcbId: string) => Promise<PublicPcbVerificationRecord | null>;
  // Canary CSV Data Protection & Leakage Investigation
  createProtectedExport: (input: {
    datasetType: DatasetType;
    recipientLabel: string;
    channels: CanaryChannel[];
    expiryDays: number;
    statusFilter?: string;
  }) => Promise<{ record: ProtectedExportRecord; csvContent: string }>;
  updateExportStatus: (exportId: string, status: ProtectedExportRecord['status']) => Promise<void>;
  runLeakInvestigation: (input: {
    fileName: string;
    datasetLabel: string;
    csvContent: string;
    notes: string;
  }) => Promise<LeakInvestigation>;
  updateInvestigationStatus: (
    investigationId: string,
    status: InvestigationStatus,
    notes?: string
  ) => Promise<void>;
  // Platform Admin Actions
  verifyDealerAccount: (uid: string, verified: boolean) => Promise<void>;
  updateUserRole: (uid: string, role: UserRole) => Promise<void>;
  moderateListingStatus: (listingId: string, status: ListingStatus) => Promise<void>;
  updatePlatformConfig: (patch: Partial<PlatformConfig>) => Promise<void>;
}

const RecyTraceContext = createContext<RecyTraceContextValue | null>(null);

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const CLIENT_SESSION_ID = `cli_${Math.random().toString(36).slice(2, 10)}`;

async function publishRealtimeEvent(type: string, summary: string, actorName: string) {
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) return;
    await fetch('/api/events/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ type, summary, actorName, sourceClientId: CLIENT_SESSION_ID }),
    });
  } catch {
    // Non-blocking SSE broadcast
  }
}

export function RecyTraceProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [ownProfile, setOwnProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [adminRoleDoc, setAdminRoleDoc] = useState<UserRole | null>(null);

  // Live Firestore collections ONLY — never seeded with mock production data
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [publicListings, setPublicListings] = useState<PcbListing[]>([]);
  const [sellerOwnListings, setSellerOwnListings] = useState<PcbListing[]>([]);
  const [savedListingIds, setSavedListingIds] = useState<string[]>([]);
  const [buyerQuotations, setBuyerQuotations] = useState<Quotation[]>([]);
  const [sellerQuotations, setSellerQuotations] = useState<Quotation[]>([]);
  const [adminQuotations, setAdminQuotations] = useState<Quotation[]>([]);
  const [buyerTransactions, setBuyerTransactions] = useState<TransactionRecord[]>([]);
  const [sellerTransactions, setSellerTransactions] = useState<TransactionRecord[]>([]);
  const [adminTransactions, setAdminTransactions] = useState<TransactionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [evidenceRecords, setEvidenceRecords] = useState<PcbEvidenceRecord[]>([]);
  const [verificationRecords, setVerificationRecords] = useState<EvidenceVerificationRecord[]>([]);
  const [protectedExports, setProtectedExports] = useState<ProtectedExportRecord[]>([]);
  const [investigations, setInvestigations] = useState<LeakInvestigation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [notices, setNotices] = useState<ToastNotice[]>([]);

  const auditLogsRef = useRef<AuditLogEntry[]>([]);
  auditLogsRef.current = auditLogs;

  const pushNotice = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = makeId('ntc');
    setNotices((prev) => [{ id, tone, message }, ...prev].slice(0, 3));
    window.setTimeout(() => {
      setNotices((prev) => prev.filter((n) => n.id !== id));
    }, 4500);
  }, []);

  const dismissNotice = useCallback((id: string) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const isLiveFirestore = Boolean(firebaseUser && firebaseUser.emailVerified);
  const needsEmailVerification = Boolean(firebaseUser && !firebaseUser.emailVerified);

  const isAdmin = useMemo(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return false;
    return (
      adminRoleDoc === 'platform_admin' ||
      ownProfile?.role === 'platform_admin'
    );
  }, [firebaseUser, adminRoleDoc, ownProfile?.role]);

  const isSecurityAdmin = useMemo(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return false;
    return (
      isAdmin ||
      adminRoleDoc === 'security_admin' ||
      ownProfile?.role === 'security_admin'
    );
  }, [firebaseUser, isAdmin, adminRoleDoc, ownProfile?.role]);

  const currentUser = useMemo<UserProfile | null>(() => {
    if (!firebaseUser) return null;
    if (ownProfile) {
      const effectiveRole: UserRole =
        adminRoleDoc === 'platform_admin'
          ? 'platform_admin'
          : adminRoleDoc === 'security_admin'
            ? 'security_admin'
            : ownProfile.role;
      return {
        ...ownProfile,
        role: effectiveRole,
        email: firebaseUser.email ?? ownProfile.email,
      };
    }
    return null;
  }, [firebaseUser, ownProfile, adminRoleDoc]);

  const needsOnboarding = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      profileLoaded &&
      (!ownProfile || !ownProfile.onboardingCompleted)
  );

  // Merge public listings with seller's own private listings (deduped by ID, zero seed data)
  const listings = useMemo<PcbListing[]>(() => {
    const map = new Map<string, PcbListing>();
    for (const l of publicListings) map.set(l.id, l);
    for (const l of sellerOwnListings) map.set(l.id, l);
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [publicListings, sellerOwnListings]);

  // Merge quotations (buyer + seller + admin, deduped)
  const quotations = useMemo<Quotation[]>(() => {
    const map = new Map<string, Quotation>();
    for (const q of adminQuotations) map.set(q.id, q);
    for (const q of buyerQuotations) map.set(q.id, q);
    for (const q of sellerQuotations) map.set(q.id, q);
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [adminQuotations, buyerQuotations, sellerQuotations]);

  // Merge transactions (buyer + seller + admin, deduped)
  const transactions = useMemo<TransactionRecord[]>(() => {
    const map = new Map<string, TransactionRecord>();
    for (const t of adminTransactions) map.set(t.id, t);
    for (const t of buyerTransactions) map.set(t.id, t);
    for (const t of sellerTransactions) map.set(t.id, t);
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [adminTransactions, buyerTransactions, sellerTransactions]);

  // --- Firebase Auth Listener ---
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setOwnProfile(null);
        setAdminRoleDoc(null);
        setProfileLoaded(true);
        setSellerOwnListings([]);
        setSavedListingIds([]);
        setBuyerQuotations([]);
        setSellerQuotations([]);
        setAdminQuotations([]);
        setBuyerTransactions([]);
        setSellerTransactions([]);
        setAdminTransactions([]);
        setNotifications([]);
        setEvidenceRecords([]);
        setVerificationRecords([]);
        setProtectedExports([]);
        setInvestigations([]);
        setAuditLogs([]);
        setUsers([]);
        return;
      }

      setProfileLoaded(false);
      try {
        // Check authoritative /admins/{uid} doc
        const adminSnap = await getDoc(doc(db, 'admins', user.uid));
        if (adminSnap.exists()) {
          const r = adminSnap.data().role as UserRole;
          setAdminRoleDoc(r === 'security_admin' ? 'security_admin' : 'platform_admin');
        } else {
          setAdminRoleDoc(null);
        }

        // Load user's profile
        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const d = userSnap.data();
          setOwnProfile({
            uid: user.uid,
            displayName: String(d.displayName || user.displayName || 'RecyTrace Member'),
            organization: String(d.organization || ''),
            role: (d.role as UserRole) || 'buyer',
            verifiedDealer: Boolean(d.verifiedDealer),
            onboardingCompleted: Boolean(d.onboardingCompleted),
            city: String(d.city || ''),
            state: String(d.state || ''),
            email: user.email ?? undefined,
            createdAt: tsToIso(d.createdAt),
            updatedAt: tsToIso(d.updatedAt),
          });
        } else {
          setOwnProfile(null);
        }

        // Persist private PII contact email record on verified sign-in
        if (user.emailVerified && user.email) {
          await setDoc(
            doc(db, 'users', user.uid, 'private', 'info'),
            {
              uid: user.uid,
              email: user.email,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      } catch (err) {
        console.warn('Profile sync notice:', err);
      } finally {
        setProfileLoaded(true);
      }
    });
    return () => unsub();
  }, []);

  // --- Public Marketplace Listings & Platform Config Listeners (Zero Seed Data) ---
  useEffect(() => {
    const q = query(
      collection(db, 'listings'),
      where('visibility', '==', 'public'),
      limit(100)
    );
    const unsubListings = onSnapshot(
      q,
      (snap) => {
        const liveDocs: PcbListing[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            ...(data as PcbListing),
            id: d.id,
            pcbId: String(data.pcbId || `PCB-LEGACY-${d.id.slice(-6).toUpperCase()}`),
            components: Array.isArray(data.components) ? data.components : [],
            images: Array.isArray(data.images) ? data.images : [],
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        setPublicListings(liveDocs);
      },
      (error) => {
        console.warn('Public listings listener error:', error.message);
      }
    );

    const unsubConfig = onSnapshot(
      doc(db, 'platformConfig', 'default'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setPlatformConfig({
            id: snap.id,
            defaultExpiryDays: Number(data.defaultExpiryDays || 30),
            enabledChannels: Array.isArray(data.enabledChannels)
              ? data.enabledChannels
              : DEFAULT_PLATFORM_CONFIG.enabledChannels,
            categories: Array.isArray(data.categories)
              ? data.categories
              : DEFAULT_PLATFORM_CONFIG.categories,
            updatedBy: String(data.updatedBy || 'Platform Admin'),
            updatedAt: tsToIso(data.updatedAt),
          });
        }
      },
      () => {
        // Use default config if doc does not exist yet
      }
    );

    return () => {
      unsubListings();
      unsubConfig();
    };
  }, []);

  // --- Authenticated Scoped Firestore Listeners ---
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsubs: Array<() => void> = [];

    // Own user profile live listener
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            setOwnProfile({
              uid,
              displayName: String(d.displayName || firebaseUser.displayName || 'RecyTrace Member'),
              organization: String(d.organization || ''),
              role: (d.role as UserRole) || 'buyer',
              verifiedDealer: Boolean(d.verifiedDealer),
              onboardingCompleted: Boolean(d.onboardingCompleted),
              city: String(d.city || ''),
              state: String(d.state || ''),
              email: firebaseUser.email ?? undefined,
              createdAt: tsToIso(d.createdAt),
              updatedAt: tsToIso(d.updatedAt),
            });
          }
        },
        (err) => {
          console.warn('Own profile listener:', err.message);
        }
      )
    );

    // Seller's own listings (includes private drafts)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'listings'), where('sellerId', '==', uid), limit(100)),
        (snap) => {
          setSellerOwnListings(
            snap.docs.map((d) => {
              const data = d.data();
              return {
                ...(data as PcbListing),
                id: d.id,
                pcbId: String(data.pcbId || `PCB-LEGACY-${d.id.slice(-6).toUpperCase()}`),
                components: Array.isArray(data.components) ? data.components : [],
                images: Array.isArray(data.images) ? data.images : [],
                createdAt: tsToIso(data.createdAt),
                updatedAt: tsToIso(data.updatedAt),
              };
            })
          );
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'listings');
        }
      )
    );

    // Saved listings
    unsubs.push(
      onSnapshot(
        query(collection(db, 'savedListings'), where('buyerId', '==', uid), limit(100)),
        (snap) => {
          setSavedListingIds(snap.docs.map((d) => String(d.data().listingId)));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'savedListings');
        }
      )
    );

    // Quotations (buyer side & seller side)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'quotations'), where('buyerId', '==', uid), limit(100)),
        (snap) => {
          setBuyerQuotations(
            snap.docs.map((d) => {
              const data = d.data();
              return {
                ...(data as Quotation),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
                updatedAt: tsToIso(data.updatedAt),
              };
            })
          );
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'quotations');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'quotations'), where('sellerId', '==', uid), limit(100)),
        (snap) => {
          setSellerQuotations(
            snap.docs.map((d) => {
              const data = d.data();
              return {
                ...(data as Quotation),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
                updatedAt: tsToIso(data.updatedAt),
              };
            })
          );
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'quotations');
        }
      )
    );

    // Transactions (buyer side & seller side)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), where('buyerId', '==', uid), limit(100)),
        (snap) => {
          setBuyerTransactions(
            snap.docs.map((d) => {
              const data = d.data();
              return {
                ...(data as TransactionRecord),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
                updatedAt: tsToIso(data.updatedAt),
              };
            })
          );
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'transactions');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), where('sellerId', '==', uid), limit(100)),
        (snap) => {
          setSellerTransactions(
            snap.docs.map((d) => {
              const data = d.data();
              return {
                ...(data as TransactionRecord),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
                updatedAt: tsToIso(data.updatedAt),
              };
            })
          );
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'transactions');
        }
      )
    );

    // Notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(50)),
        (snap) => {
          const rows: NotificationRecord[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                ...(data as NotificationRecord),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setNotifications(rows);
        },
        (err) => {
          console.warn('Notifications listener:', err.message);
        }
      )
    );

    // Evidence records (scoped to uploader unless security/platform admin)
    const evidenceQ = isSecurityAdmin
      ? query(collection(db, 'evidenceRecords'), limit(150))
      : query(collection(db, 'evidenceRecords'), where('uploaderId', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        evidenceQ,
        (snap) => {
          const rows: PcbEvidenceRecord[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                ...(data as PcbEvidenceRecord),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setEvidenceRecords(rows);
        },
        (err) => {
          console.warn('Evidence listener:', err.message);
        }
      )
    );

    // Verification records
    const verifyQ = isSecurityAdmin
      ? query(collection(db, 'verificationRecords'), limit(150))
      : query(collection(db, 'verificationRecords'), where('verifierId', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        verifyQ,
        (snap) => {
          const rows: EvidenceVerificationRecord[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                ...(data as EvidenceVerificationRecord),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setVerificationRecords(rows);
        },
        (err) => {
          console.warn('Verification records listener:', err.message);
        }
      )
    );

    // Protected CSV exports
    const expQ = isSecurityAdmin
      ? query(collection(db, 'protectedExports'), limit(150))
      : query(collection(db, 'protectedExports'), where('ownerId', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        expQ,
        (snap) => {
          const rows: ProtectedExportRecord[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                ...(data as ProtectedExportRecord),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
                updatedAt: tsToIso(data.updatedAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setProtectedExports(rows);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'protectedExports');
        }
      )
    );

    // Leak investigations
    const invQ = isSecurityAdmin
      ? query(collection(db, 'investigations'), limit(150))
      : query(collection(db, 'investigations'), where('initiatorId', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        invQ,
        (snap) => {
          const rows: LeakInvestigation[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                ...(data as LeakInvestigation),
                id: d.id,
                candidates: [],
                tamperingDetected: !data.exactHashMatch && Number(data.evidenceScore) >= 0.35,
                createdAt: tsToIso(data.createdAt),
                updatedAt: tsToIso(data.updatedAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setInvestigations(rows);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'investigations');
        }
      )
    );

    // Audit logs
    const auditQ = isSecurityAdmin
      ? query(collection(db, 'auditLogs'), limit(200))
      : query(collection(db, 'auditLogs'), where('actorId', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        auditQ,
        (snap) => {
          const rows: AuditLogEntry[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                ...(data as AuditLogEntry),
                id: d.id,
                createdAt: tsToIso(data.createdAt),
              };
            })
            .sort((a, b) => {
              const seqDiff = (b.sequence ?? 0) - (a.sequence ?? 0);
              if (seqDiff !== 0) return seqDiff;
              return b.createdAt.localeCompare(a.createdAt);
            });
          setAuditLogs(rows);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'auditLogs');
        }
      )
    );

    // Platform Admin & Security Admin global monitors
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(200)),
          (snap) => {
            setUsers(
              snap.docs.map((d) => {
                const data = d.data();
                return {
                  uid: d.id,
                  displayName: String(data.displayName || 'Member'),
                  organization: String(data.organization || ''),
                  role: (data.role as UserRole) || 'buyer',
                  verifiedDealer: Boolean(data.verifiedDealer),
                  onboardingCompleted: Boolean(data.onboardingCompleted),
                  city: String(data.city || ''),
                  state: String(data.state || ''),
                  createdAt: tsToIso(data.createdAt),
                  updatedAt: tsToIso(data.updatedAt),
                };
              })
            );
          },
          (err) => console.warn('Admin users listener:', err.message)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'quotations'), limit(200)),
          (snap) => {
            setAdminQuotations(
              snap.docs.map((d) => {
                const data = d.data();
                return {
                  ...(data as Quotation),
                  id: d.id,
                  createdAt: tsToIso(data.createdAt),
                  updatedAt: tsToIso(data.updatedAt),
                };
              })
            );
          },
          (err) => console.warn('Admin quotations listener:', err.message)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'transactions'), limit(200)),
          (snap) => {
            setAdminTransactions(
              snap.docs.map((d) => {
                const data = d.data();
                return {
                  ...(data as TransactionRecord),
                  id: d.id,
                  createdAt: tsToIso(data.createdAt),
                  updatedAt: tsToIso(data.updatedAt),
                };
              })
            );
          },
          (err) => console.warn('Admin transactions listener:', err.message)
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser, isAdmin, isSecurityAdmin]);

  // --- Real-Time SSE Subscription ---
  useEffect(() => {
    const source = new EventSource('/api/events');
    const handler = (event: MessageEvent) => {
      try {
        const msg = JSON.parse(event.data);
        if (
          msg.type &&
          msg.type !== 'connected' &&
          msg.payload?.summary &&
          msg.payload?.sourceClientId !== CLIENT_SESSION_ID
        ) {
          pushNotice(msg.payload.summary, msg.type.includes('alert') ? 'warning' : 'info');
        }
      } catch {
        // Ignore heartbeat
      }
    };
    source.addEventListener('recytrace', handler);
    return () => {
      source.removeEventListener('recytrace', handler);
      source.close();
    };
  }, [pushNotice]);

  // --- Helper: Write Notification ---
  const createNotification = useCallback(
    async (input: {
      recipientId: string;
      title: string;
      message: string;
      category: NotificationRecord['category'];
      resourceId: string;
    }) => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      const id = makeId('ntf');
      try {
        await setDoc(doc(db, 'notifications', id), {
          id,
          recipientId: input.recipientId,
          senderId: firebaseUser.uid,
          title: input.title.slice(0, 120),
          message: input.message.slice(0, 400),
          category: input.category,
          resourceId: input.resourceId.slice(0, 128),
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Notification write skipped:', err);
      }
    },
    [firebaseUser]
  );

  // --- Phase 6: Server-Sealed Hash-Chained Audit Log Writer ---
  const appendAuditLog = useCallback(
    async (
      action: string,
      resourceType: string,
      resourceId: string,
      summary: string,
      metadata: Record<string, string | number | boolean> = {}
    ) => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      const id = makeId('aud');
      const actorName = currentUser?.displayName || firebaseUser.displayName || 'Verified User';
      const actorRole = currentUser?.role || 'buyer';

      const latestChained = auditLogsRef.current.find(
        (e) => typeof e.currentHash === 'string' && e.currentHash.length === 64
      ) ?? null;
      const nextSequence = (latestChained?.sequence ?? 0) + 1;
      const previousHash = latestChained?.currentHash || GENESIS_AUDIT_HASH;

      let sealedEntry: AuditLogEntry;
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/audit/seal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            id,
            sequence: nextSequence,
            actorName,
            actorRole,
            action,
            resourceType,
            resourceId,
            summary: summary.slice(0, 400),
            metadata,
            previousHash,
          }),
        });
        if (!resp.ok) {
          throw new Error('Server audit sealing unavailable');
        }
        sealedEntry = (await resp.json()) as AuditLogEntry;
      } catch {
        // Fallback deterministic sealing if offline/transient network error
        sealedEntry = buildChainedAuditEntry(
          {
            id,
            actorId: firebaseUser.uid,
            actorName,
            actorRole,
            action,
            resourceType,
            resourceId,
            summary: summary.slice(0, 400),
            metadata,
            serverTimestamp: new Date().toISOString(),
          },
          latestChained
        );
      }

      try {
        await setDoc(doc(db, 'auditLogs', id), {
          id: sealedEntry.id,
          sequence: sealedEntry.sequence ?? nextSequence,
          actorId: firebaseUser.uid,
          actorName: sealedEntry.actorName,
          actorRole: sealedEntry.actorRole,
          action: sealedEntry.action,
          resourceType: sealedEntry.resourceType,
          resourceId: sealedEntry.resourceId,
          summary: sealedEntry.summary,
          metadata: sealedEntry.metadata ?? {},
          previousHash: sealedEntry.previousHash ?? previousHash,
          currentHash: sealedEntry.currentHash ?? '',
          serverTimestamp: sealedEntry.serverTimestamp ?? new Date().toISOString(),
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
      }
    },
    [firebaseUser, currentUser]
  );

  // --- Helper: Sync Public QR Verification Record (Zero PII, Zero Protected Evidence URLs) ---
  const syncPublicVerificationDoc = useCallback(
    async (listing: PcbListing, overrides?: Partial<PublicPcbVerificationRecord>) => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      const pubRef = doc(db, 'publicVerifications', listing.pcbId);
      const existingSnap = await getDoc(pubRef).catch(() => null);
      const prev = existingSnap?.exists() ? existingSnap.data() : null;

      await setDoc(pubRef, {
        pcbId: listing.pcbId,
        listingId: listing.id,
        sellerId: listing.sellerId,
        sku: listing.sku,
        title: listing.title.slice(0, 160),
        category: listing.category.slice(0, 80),
        manufacturer: listing.manufacturer.slice(0, 80),
        modelNumber: listing.modelNumber.slice(0, 80),
        condition: listing.condition,
        testingStatus: listing.testingStatus,
        listingStatus: overrides?.listingStatus ?? listing.status,
        evidenceStatus: overrides?.evidenceStatus ?? listing.evidenceStatus ?? prev?.evidenceStatus ?? 'unregistered',
        evidenceHashPrefix: overrides?.evidenceHashPrefix ?? prev?.evidenceHashPrefix ?? '',
        evidenceCount: overrides?.evidenceCount ?? prev?.evidenceCount ?? 0,
        inspectionStatus: overrides?.inspectionStatus ?? listing.inspectionStatus ?? prev?.inspectionStatus ?? 'manual_verified',
        verificationCount: overrides?.verificationCount ?? prev?.verificationCount ?? 0,
        lastVerificationResult: overrides?.lastVerificationResult ?? prev?.lastVerificationResult ?? 'NONE',
        lastVerifiedAt: overrides?.lastVerifiedAt ?? prev?.lastVerifiedAt ?? '',
        updatedAt: serverTimestamp(),
      });
    },
    [firebaseUser]
  );

  // --- Phase 2: Real Firebase Auth Operations ---
  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleProvider);
    pushNotice(`Signed in as ${result.user.displayName || result.user.email}.`, 'success');
  }, [pushNotice]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        pushNotice(
          'Signed in. Please verify your email address from your inbox to unlock Firestore write operations.',
          'warning'
        );
      } else {
        pushNotice(`Signed in as ${cred.user.displayName || cred.user.email}.`, 'success');
      }
    },
    [pushNotice]
  );

  const registerWithEmail: RecyTraceContextValue['registerWithEmail'] = useCallback(
    async (input) => {
      const cred = await createUserWithEmailAndPassword(
        auth,
        input.email.trim(),
        input.password
      );
      await updateProfile(cred.user, { displayName: input.displayName.trim() });
      await sendEmailVerification(cred.user);

      // Save initial profile locally in auth state; Firestore profile will finalize once verified
      // Also attempt immediate private profile storage if verification is skipped in test environments
      pushNotice(
        'Account created! Verification email sent — click the link in your inbox, then click "Check Verification Status".',
        'success'
      );

      // Persist pending onboarding draft in sessionStorage (non-secret profile form values) so user doesn't retype after verifying
      try {
        sessionStorage.setItem(
          `recytrace_onboarding_${cred.user.uid}`,
          JSON.stringify({
            displayName: input.displayName.trim(),
            organization: input.organization.trim(),
            role: input.role,
            city: input.city.trim(),
            state: input.state.trim(),
            phone: input.phone?.trim() || '',
            gstNumber: input.gstNumber?.trim() || '',
          })
        );
      } catch {
        // Ignore storage errors
      }
    },
    [pushNotice]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      await sendPasswordResetEmail(auth, email.trim());
      pushNotice(`Password reset email sent to ${email.trim()}.`, 'success');
    },
    [pushNotice]
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Not signed in.');
    await sendEmailVerification(auth.currentUser);
    pushNotice('Verification email resent. Check your inbox and spam folder.', 'success');
  }, [pushNotice]);

  const completeOnboarding: RecyTraceContextValue['completeOnboarding'] = useCallback(
    async (input) => {
      const user = auth.currentUser;
      if (!user || !user.emailVerified) {
        throw new Error('Please verify your email address before saving your account profile.');
      }

      const safeRole: UserRole = input.role === 'seller' ? 'seller' : 'buyer';
      const userRef = doc(db, 'users', user.uid);
      const existing = await getDoc(userRef);

      try {
        if (!existing.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            displayName: input.displayName.trim().slice(0, 100),
            organization: input.organization.trim().slice(0, 120),
            role: safeRole,
            verifiedDealer: false,
            onboardingCompleted: true,
            city: input.city.trim().slice(0, 80),
            state: input.state.trim().slice(0, 80),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(userRef, {
            displayName: input.displayName.trim().slice(0, 100),
            organization: input.organization.trim().slice(0, 120),
            city: input.city.trim().slice(0, 80),
            state: input.state.trim().slice(0, 80),
            onboardingCompleted: true,
            updatedAt: serverTimestamp(),
          });
        }

        // Save PII strictly in owner-isolated private subcollection
        await setDoc(
          doc(db, 'users', user.uid, 'private', 'info'),
          {
            uid: user.uid,
            email: user.email || '',
            phone: (input.phone || '').trim().slice(0, 32),
            gstNumber: (input.gstNumber || '').trim().slice(0, 32),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        await updateProfile(user, { displayName: input.displayName.trim() });
        try {
          sessionStorage.removeItem(`recytrace_onboarding_${user.uid}`);
        } catch {
          // Ignore
        }
        pushNotice(`Welcome to RecyTrace! ${safeRole === 'seller' ? 'Seller' : 'Buyer'} profile saved.`, 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    [pushNotice]
  );

  const refreshEmailVerificationStatus = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return false;
    await user.reload();
    const refreshed = auth.currentUser;
    if (refreshed?.emailVerified) {
      setFirebaseUser({ ...refreshed } as FirebaseUser);
      // Auto-complete onboarding if user registered with email/password and filled profile
      try {
        const raw = sessionStorage.getItem(`recytrace_onboarding_${refreshed.uid}`);
        if (raw) {
          const draft = JSON.parse(raw);
          await completeOnboarding(draft);
        }
      } catch {
        // User can finish onboarding in UI
      }
      pushNotice('Email verified! Live Firestore access is now active.', 'success');
      return true;
    }
    pushNotice('Email is still unverified. Click the verification link sent to your inbox.', 'warning');
    return false;
  }, [completeOnboarding, pushNotice]);

  const bootstrapAdminRole = useCallback(
    async (provisionSecret?: string) => {
      const user = auth.currentUser;
      if (!user || !user.emailVerified) {
        throw new Error('Sign in with a verified email before provisioning administrator access.');
      }
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/admin/authorize-bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ provisionSecret: provisionSecret || '' }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Administrator authorization rejected.');
      }

      // Write authoritative /admins/{uid} doc (validated by firestore.rules)
      try {
        await setDoc(doc(db, 'admins', user.uid), {
          uid: user.uid,
          role: 'platform_admin',
          email: user.email || '',
          provisionedBy: data.method || 'verified_owner_bootstrap',
          createdAt: serverTimestamp(),
        });

        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          await updateDoc(userRef, {
            role: 'platform_admin',
            verifiedDealer: true,
            onboardingCompleted: true,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(userRef, {
            uid: user.uid,
            displayName: (user.displayName || 'Platform Administrator').slice(0, 100),
            organization: 'RecyTrace Platform Governance',
            role: 'platform_admin',
            verifiedDealer: true,
            onboardingCompleted: true,
            city: 'Pune',
            state: 'Maharashtra',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        setAdminRoleDoc('platform_admin');
        await appendAuditLog(
          'ADMIN_PROVISIONED',
          'admin',
          user.uid,
          `Provisioned platform_admin registry entry via ${data.method}.`,
          { method: String(data.method || 'bootstrap') }
        );
        pushNotice('Platform Administrator access provisioned and verified in Firestore.', 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `admins/${user.uid}`);
      }
    },
    [appendAuditLog, pushNotice]
  );

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    pushNotice('Signed out cleanly.', 'info');
  }, [pushNotice]);

  // --- Phase 4: Seller / Marketplace CRUD (100% Firestore Persisted) ---
  const createListing: RecyTraceContextValue['createListing'] = useCallback(
    async (input) => {
      if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
        throw new Error('Sign in with a verified seller account to publish a PCB listing.');
      }
      if (currentUser.role !== 'seller' && !isAdmin) {
        throw new Error('Only registered Sellers or Platform Admins can publish PCB listings.');
      }

      const id = makeId('lst');
      const pcbId = input.pcbId || generateUniquePcbId();
      const skuPrefix = input.category.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'X');
      const sku = `RT-${skuPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;
      const nowIso = new Date().toISOString();

      const newListing: PcbListing = {
        ...input,
        id,
        pcbId,
        sku,
        sellerId: firebaseUser.uid,
        sellerName: currentUser.organization || currentUser.displayName,
        sellerVerified: currentUser.verifiedDealer,
        images: input.images ?? [],
        evidenceStatus: input.evidenceStatus ?? 'unregistered',
        inspectionStatus: input.inspectionStatus ?? 'manual_verified',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        await setDoc(doc(db, 'listings', id), {
          id: newListing.id,
          pcbId: newListing.pcbId,
          sku: newListing.sku,
          sellerId: firebaseUser.uid,
          sellerName: newListing.sellerName.slice(0, 120),
          sellerVerified: newListing.sellerVerified,
          title: newListing.title.slice(0, 160),
          category: newListing.category.slice(0, 80),
          manufacturer: newListing.manufacturer.slice(0, 80),
          modelNumber: newListing.modelNumber.slice(0, 80),
          condition: newListing.condition,
          testingStatus: newListing.testingStatus,
          quantity: newListing.quantity,
          weightGrams: newListing.weightGrams,
          referenceValue: newListing.referenceValue,
          estimatedMin: newListing.estimatedMin,
          estimatedMax: newListing.estimatedMax,
          askingPrice: newListing.askingPrice,
          location: newListing.location.slice(0, 120),
          description: newListing.description.slice(0, 1200),
          imageUrl: newListing.imageUrl.slice(0, 1200),
          images: (newListing.images || []).slice(0, 6),
          evidenceStatus: newListing.evidenceStatus,
          inspectionStatus: newListing.inspectionStatus,
          components: newListing.components.slice(0, 24),
          status: newListing.status,
          visibility: newListing.visibility,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await syncPublicVerificationDoc(newListing);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `listings/${id}`);
      }

      await appendAuditLog(
        'LISTING_CREATED',
        'listing',
        pcbId,
        `Published PCB listing "${newListing.title}" (${pcbId}, ${newListing.quantity} units @ ₹${newListing.askingPrice}).`,
        { listingId: id, pcbId, quantity: newListing.quantity }
      );
      void publishRealtimeEvent(
        'listing:created',
        `New listing ${pcbId}: ${newListing.title}`,
        currentUser.displayName
      );
      pushNotice(`Listing "${newListing.title}" published to Firestore (${pcbId}).`, 'success');
      return newListing;
    },
    [firebaseUser, currentUser, isAdmin, syncPublicVerificationDoc, appendAuditLog, pushNotice]
  );

  const updateListing = useCallback(
    async (id: string, patch: Partial<PcbListing>) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('Sign in with a verified account to update listings.');
      }
      const existing = listings.find((l) => l.id === id);
      const allowedPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      const editableKeys: Array<keyof PcbListing> = [
        'title',
        'condition',
        'testingStatus',
        'quantity',
        'askingPrice',
        'location',
        'description',
        'imageUrl',
        'images',
        'components',
        'status',
        'visibility',
        'evidenceStatus',
        'inspectionStatus',
      ];
      for (const k of editableKeys) {
        if (patch[k] !== undefined) {
          allowedPatch[k] = patch[k];
        }
      }

      try {
        await updateDoc(doc(db, 'listings', id), allowedPatch);
        if (existing) {
          await syncPublicVerificationDoc({ ...existing, ...patch });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `listings/${id}`);
      }

      await appendAuditLog(
        'LISTING_UPDATED',
        'listing',
        existing?.pcbId || id,
        `Updated listing "${existing?.title || id}".`
      );
      pushNotice('Inventory listing updated in Firestore.', 'success');
    },
    [firebaseUser, listings, syncPublicVerificationDoc, appendAuditLog, pushNotice]
  );

  const deleteListing = useCallback(
    async (id: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('Sign in with a verified account to delete listings.');
      }
      const target = listings.find((l) => l.id === id);
      try {
        await deleteDoc(doc(db, 'listings', id));
        if (target?.pcbId) {
          await syncPublicVerificationDoc(target, { listingStatus: 'expired' });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `listings/${id}`);
      }
      if (target) {
        await appendAuditLog(
          'LISTING_REMOVED',
          'listing',
          target.pcbId || target.sku,
          `Removed listing "${target.title}".`
        );
      }
      pushNotice('Listing deleted from Firestore.', 'info');
    },
    [firebaseUser, listings, syncPublicVerificationDoc, appendAuditLog, pushNotice]
  );

  const bulkImportListingsCsv = useCallback(
    async (csvText: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
        throw new Error('Sign in with a verified seller account to bulk import CSV rows.');
      }
      const parsed = parseCsv(csvText);
      let imported = 0;
      let skipped = 0;

      for (const row of parsed.rows.slice(0, 30)) {
        const title = (row.title || row.name || row.board_name || '').trim();
        if (title.length < 3) {
          skipped++;
          continue;
        }
        const category = (row.category || 'Server / Enterprise Motherboard').trim();
        const condition = (
          [
            'Grade A - Intact',
            'Grade B - Minor Wear',
            'Grade C - Damaged / Salvage',
            'Scrap / Recovery Only',
          ].includes(row.condition)
            ? row.condition
            : 'Grade B - Minor Wear'
        ) as BoardCondition;
        const testingStatus = (
          ['Tested Functional', 'Power-On Verified', 'Untested', 'Non-Functional'].includes(
            row.testing_status
          )
            ? row.testing_status
            : 'Untested'
        ) as TestingStatus;
        const quantity = Math.max(1, parseInt(row.quantity || '1', 10) || 1);
        const weightGrams = Math.max(50, parseInt(row.weight_grams || '500', 10) || 500);
        const askingPrice = Math.max(
          50,
          Math.round(parseFloat(row.asking_price_inr || row.price || '850') || 850)
        );
        const val = calculatePcbValuation({
          category,
          condition,
          testingStatus,
          quantity,
          weightGrams,
          components: [],
          comparableListings: listings,
        });

        await createListing({
          title: title.slice(0, 160),
          category,
          manufacturer: (row.manufacturer || 'OEM').slice(0, 80),
          modelNumber: (row.model_number || row.sku || 'CSV-LOT').slice(0, 80),
          condition,
          testingStatus,
          quantity,
          weightGrams,
          referenceValue: val.referenceValue,
          estimatedMin: val.estimatedMin,
          estimatedMax: val.estimatedMax,
          askingPrice,
          location: (
            row.location || `${currentUser.city || 'India'}, ${currentUser.state || 'IN'}`
          ).slice(0, 120),
          description: (
            row.description || 'Imported via seller bulk inventory CSV pipeline.'
          ).slice(0, 1200),
          imageUrl: '',
          images: [],
          evidenceStatus: 'unregistered',
          inspectionStatus: 'pending',
          components: [],
          status: (['available', 'reserved', 'sold', 'recycled'].includes(row.status)
            ? row.status
            : 'available') as ListingStatus,
          visibility: 'public',
        });
        imported++;
      }

      if (imported > 0) {
        pushNotice(`Persisted ${imported} PCB lots to Firestore (${skipped} skipped).`, 'success');
      } else {
        pushNotice('No valid PCB rows found in uploaded CSV. Check required "title" column.', 'warning');
      }
      return { imported, skipped };
    },
    [firebaseUser, currentUser, listings, createListing, pushNotice]
  );

  // --- Phase 4: Buyer Watchlist, Quotations & Atomic Transactions ---
  const toggleSaveListing = useCallback(
    async (listingId: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        pushNotice('Sign in with a verified account to save listings to your watchlist.', 'warning');
        return;
      }
      const savedId = `${firebaseUser.uid}_${listingId}`;
      const exists = savedListingIds.includes(listingId);
      try {
        if (exists) {
          await deleteDoc(doc(db, 'savedListings', savedId));
          pushNotice('Removed from saved listings.', 'info');
        } else {
          await setDoc(doc(db, 'savedListings', savedId), {
            id: savedId,
            buyerId: firebaseUser.uid,
            listingId,
            createdAt: serverTimestamp(),
          });
          pushNotice('Saved listing to Buyer Watchlist.', 'success');
        }
      } catch (error) {
        handleFirestoreError(
          error,
          exists ? OperationType.DELETE : OperationType.CREATE,
          `savedListings/${savedId}`
        );
      }
    },
    [firebaseUser, savedListingIds, pushNotice]
  );

  const createQuotation: RecyTraceContextValue['createQuotation'] = useCallback(
    async (input) => {
      if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
        throw new Error('Sign in with a verified account to submit purchase or quotation requests.');
      }
      const listing = listings.find((l) => l.id === input.listingId);
      if (!listing) throw new Error('Target listing not found in marketplace.');

      const validation = validateQuotationRequest({
        listing,
        buyerId: firebaseUser.uid,
        requestedQuantity: input.requestedQuantity,
        offeredUnitPrice: input.offeredUnitPrice,
      });
      if (!validation.ok) {
        throw new Error(validation.error);
      }

      const id = makeId('quo');
      const nowIso = new Date().toISOString();
      const q: Quotation = {
        id,
        listingId: listing.id,
        listingTitle: listing.title,
        buyerId: firebaseUser.uid,
        buyerName: currentUser.organization || currentUser.displayName,
        sellerId: listing.sellerId,
        sellerName: listing.sellerName,
        requestType: input.requestType,
        requestedQuantity: Math.max(1, Math.round(input.requestedQuantity)),
        offeredUnitPrice: Math.max(1, Math.round(input.offeredUnitPrice)),
        message: input.message.slice(0, 600),
        sellerResponse: '',
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        await setDoc(doc(db, 'quotations', id), {
          ...q,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `quotations/${id}`);
      }

      await createNotification({
        recipientId: listing.sellerId,
        title: input.requestType === 'purchase' ? 'New Purchase Request' : 'New Quotation Request',
        message: `${q.buyerName} requested ${q.requestedQuantity}x "${listing.title}" @ ₹${q.offeredUnitPrice}/unit.`,
        category: 'quotation',
        resourceId: id,
      });

      await appendAuditLog(
        input.requestType === 'purchase' ? 'PURCHASE_REQUEST_SUBMITTED' : 'QUOTATION_REQUESTED',
        'quotation',
        id,
        `Submitted ${input.requestType} for ${q.requestedQuantity}x "${listing.title}" @ ₹${q.offeredUnitPrice}.`,
        { listingId: listing.id, quantity: q.requestedQuantity, unitPrice: q.offeredUnitPrice }
      );
      void publishRealtimeEvent(
        'quotation:created',
        `New ${input.requestType} for ${listing.pcbId} (${q.requestedQuantity} units)`,
        currentUser.displayName
      );
      pushNotice(
        input.requestType === 'purchase'
          ? 'Purchase request persisted and sent to seller.'
          : 'Quotation request persisted and sent to seller.',
        'success'
      );
      return q;
    },
    [firebaseUser, currentUser, listings, createNotification, appendAuditLog, pushNotice]
  );

  const completeQuotationAsTransaction = useCallback(
    async (quotationId: string): Promise<TransactionRecord | null> => {
      if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
        throw new Error('Sign in with a verified account to settle orders.');
      }

      const txnId = makeId('txn');
      let settledRecord: TransactionRecord | null = null;
      let targetListingPcbId = '';
      let targetListingStatus: ListingStatus = 'available';

      try {
        await runTransaction(db, async (tx) => {
          const qRef = doc(db, 'quotations', quotationId);
          const qSnap = await tx.get(qRef);
          if (!qSnap.exists()) {
            throw new Error('Quotation record does not exist.');
          }
          const qData = qSnap.data() as Quotation;

          const lRef = doc(db, 'listings', qData.listingId);
          const lSnap = await tx.get(lRef);
          if (!lSnap.exists()) {
            throw new Error('Associated PCB listing no longer exists.');
          }
          const lData = lSnap.data() as PcbListing;

          const check = evaluateAtomicOrderSettlement({
            listing: {
              quantity: Number(lData.quantity),
              status: lData.status,
              sellerId: lData.sellerId,
            },
            quotation: {
              status: qData.status,
              requestedQuantity: Number(qData.requestedQuantity),
              offeredUnitPrice: Number(qData.offeredUnitPrice),
              buyerId: qData.buyerId,
              sellerId: qData.sellerId,
            },
            actorUid: firebaseUser.uid,
            actorRole: currentUser.role,
          });

          if (!check.ok) {
            throw new Error(check.error);
          }

          targetListingPcbId = lData.pcbId || '';
          targetListingStatus = check.nextListingStatus!;
          const nowIso = new Date().toISOString();

          // 1. Atomically decrement listing quantity & update status
          tx.update(lRef, {
            quantity: check.nextQuantity,
            status: check.nextListingStatus,
            updatedAt: serverTimestamp(),
          });

          // 2. Atomically lock quotation to 'completed' (prevents duplicate purchases)
          tx.update(qRef, {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });

          // 3. Create transaction record atomically
          const tRef = doc(db, 'transactions', txnId);
          tx.set(tRef, {
            id: txnId,
            quotationId,
            listingId: qData.listingId,
            pcbId: targetListingPcbId,
            listingTitle: qData.listingTitle,
            buyerId: qData.buyerId,
            buyerName: qData.buyerName,
            sellerId: qData.sellerId,
            sellerName: qData.sellerName,
            quantity: Number(qData.requestedQuantity),
            unitPrice: Number(qData.offeredUnitPrice),
            totalAmount: check.totalAmount!,
            status: 'settled',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          settledRecord = {
            id: txnId,
            quotationId,
            listingId: qData.listingId,
            pcbId: targetListingPcbId,
            listingTitle: qData.listingTitle,
            buyerId: qData.buyerId,
            buyerName: qData.buyerName,
            sellerId: qData.sellerId,
            sellerName: qData.sellerName,
            quantity: Number(qData.requestedQuantity),
            unitPrice: Number(qData.offeredUnitPrice),
            totalAmount: check.totalAmount!,
            status: 'settled',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Transaction settlement failed.';
        if (
          msg.includes('Insufficient stock') ||
          msg.includes('Duplicate purchase') ||
          msg.includes('Unauthorized')
        ) {
          pushNotice(msg, 'warning');
          throw error;
        }
        handleFirestoreError(error, OperationType.WRITE, `transactions/${txnId}`);
      }

      if (settledRecord) {
        const rec = settledRecord as TransactionRecord;
        // Sync public verification listing status if pcbId exists
        if (targetListingPcbId) {
          const listing = listings.find((l) => l.id === rec.listingId);
          if (listing) {
            await syncPublicVerificationDoc(listing, { listingStatus: targetListingStatus });
          }
        }

        // Notify both counterparties
        await Promise.all([
          createNotification({
            recipientId: rec.buyerId,
            title: 'Order Settled',
            message: `Transaction ${txnId} settled for ${rec.quantity}x "${rec.listingTitle}" (₹${rec.totalAmount.toLocaleString('en-IN')}).`,
            category: 'transaction',
            resourceId: txnId,
          }),
          createNotification({
            recipientId: rec.sellerId,
            title: 'Sale Recorded & Stock Updated',
            message: `Order ${txnId} completed with ${rec.buyerName} (${rec.quantity} units). Inventory stock decremented.`,
            category: 'transaction',
            resourceId: txnId,
          }),
        ]);

        await appendAuditLog(
          'TRANSACTION_SETTLED',
          'transaction',
          txnId,
          `Atomically settled ₹${rec.totalAmount.toLocaleString('en-IN')} (${rec.quantity} units) for "${rec.listingTitle}".`,
          { quotationId, listingId: rec.listingId, quantity: rec.quantity, totalAmount: rec.totalAmount }
        );
        void publishRealtimeEvent(
          'transaction:settled',
          `Transaction ${txnId} settled (${rec.quantity} units)`,
          currentUser.displayName
        );
        pushNotice(`Order settled atomically (${txnId}). Stock updated.`, 'success');
      }

      return settledRecord;
    },
    [
      firebaseUser,
      currentUser,
      listings,
      syncPublicVerificationDoc,
      createNotification,
      appendAuditLog,
      pushNotice,
    ]
  );

  const respondToQuotation = useCallback(
    async (
      quotationId: string,
      status: 'accepted' | 'countered' | 'declined',
      sellerResponse: string,
      counterPrice?: number
    ) => {
      if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
        throw new Error('Sign in with a verified account to respond to quotations.');
      }
      const q = quotations.find((item) => item.id === quotationId);
      if (!q) throw new Error('Quotation not found.');
      if (q.sellerId !== firebaseUser.uid && !isAdmin) {
        throw new Error('Only the listing seller can respond to this request.');
      }

      const nextPrice =
        status === 'countered' && counterPrice && counterPrice > 0
          ? Math.round(counterPrice)
          : q.offeredUnitPrice;

      try {
        await updateDoc(doc(db, 'quotations', quotationId), {
          status,
          sellerResponse: sellerResponse.slice(0, 600),
          offeredUnitPrice: nextPrice,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `quotations/${quotationId}`);
      }

      await createNotification({
        recipientId: q.buyerId,
        title: `Request ${status.charAt(0).toUpperCase() + status.slice(1)}`,
        message:
          status === 'countered'
            ? `${q.sellerName} sent a counteroffer of ₹${nextPrice}/unit for "${q.listingTitle}".`
            : `${q.sellerName} marked your request for "${q.listingTitle}" as ${status}.`,
        category: 'quotation',
        resourceId: quotationId,
      });

      await appendAuditLog(
        `QUOTATION_${status.toUpperCase()}`,
        'quotation',
        quotationId,
        `Seller marked request ${quotationId} as ${status}${status === 'countered' ? ` (₹${nextPrice}/unit)` : ''}.`,
        { status, offeredUnitPrice: nextPrice }
      );

      // If seller directly accepts a purchase request, settle atomically right away so stock updates and both dashboards show the transaction!
      if (status === 'accepted' && q.requestType === 'purchase') {
        await completeQuotationAsTransaction(quotationId);
      } else {
        pushNotice(`Request updated to ${status}.`, 'success');
      }
    },
    [
      firebaseUser,
      currentUser,
      quotations,
      isAdmin,
      createNotification,
      appendAuditLog,
      completeQuotationAsTransaction,
      pushNotice,
    ]
  );

  const updateTransactionStatus = useCallback(
    async (transactionId: string, status: TransactionRecord['status']) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('Sign in with a verified account to update transaction status.');
      }
      const target = transactions.find((t) => t.id === transactionId);
      try {
        await updateDoc(doc(db, 'transactions', transactionId), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `transactions/${transactionId}`);
      }

      if (target) {
        const recipient =
          target.sellerId === firebaseUser.uid ? target.buyerId : target.sellerId;
        await createNotification({
          recipientId: recipient,
          title: 'Shipment / Settlement Status Updated',
          message: `Transaction ${transactionId} ("${target.listingTitle}") is now marked "${status}".`,
          category: 'transaction',
          resourceId: transactionId,
        });
      }

      await appendAuditLog(
        'TRANSACTION_STATUS_UPDATED',
        'transaction',
        transactionId,
        `Updated transaction ${transactionId} status to ${status}.`,
        { status }
      );
      pushNotice(`Transaction ${transactionId} marked ${status}.`, 'success');
    },
    [firebaseUser, transactions, createNotification, appendAuditLog, pushNotice]
  );

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      try {
        await updateDoc(doc(db, 'notifications', notificationId), {
          read: true,
        });
      } catch (err) {
        console.warn('Mark notification read failed:', err);
      }
    },
    [firebaseUser]
  );

  // --- Phase 5: PCB Digital Forensics Evidence Registration & Verification ---
  const registerPcbEvidence: RecyTraceContextValue['registerPcbEvidence'] = useCallback(
    async ({ pcbId, listingId, file, evidenceType, onProgress }) => {
      if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
        throw new Error('Sign in with a verified account to register forensic PCB evidence.');
      }

      // 1. Read exact original unaltered bytes and obtain trusted server SHA-256 + timestamp + attestation
      const buffer = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      const headers = await getAuthHeaders();
      const hashResp = await fetch('/api/forensics/hash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          pcbId,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileBase64: base64,
        }),
      });
      const hashData = await hashResp.json();
      if (!hashResp.ok) {
        throw new Error(hashData.error || 'Server SHA-256 evidence hashing failed.');
      }

      const evidenceId = makeId('evd');

      // 2. Upload exact original bytes to private immutable forensics/ bucket in Firebase Storage
      let storagePath = `forensics/${firebaseUser.uid}/${pcbId}/${evidenceId}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const uploadRes = await uploadForensicEvidenceFile({
        uploaderUid: firebaseUser.uid,
        pcbId,
        evidenceId,
        file,
        sha256Hash: hashData.sha256Hash,
        onProgress,
      });
      storagePath = uploadRes.storagePath;

      const record: PcbEvidenceRecord = {
        id: evidenceId,
        pcbId,
        listingId,
        uploaderId: firebaseUser.uid,
        uploaderName: currentUser.organization || currentUser.displayName,
        evidenceType,
        fileName: hashData.fileName,
        mimeType: hashData.mimeType,
        byteSize: hashData.byteSize,
        sha256Hash: hashData.sha256Hash,
        storagePath,
        attestationSignature: hashData.attestationSignature,
        serverTimestamp: hashData.serverTimestamp,
        createdAt: hashData.serverTimestamp,
      };

      // 3. Persist immutable evidence record in Firestore (rules forbid update/delete)
      try {
        await setDoc(doc(db, 'evidenceRecords', evidenceId), {
          ...record,
          createdAt: serverTimestamp(),
        });

        // 4. Update listing & public verification record (only safe hash prefix publicly!)
        const targetListing = listings.find((l) => l.id === listingId || l.pcbId === pcbId);
        if (targetListing) {
          await updateDoc(doc(db, 'listings', targetListing.id), {
            evidenceStatus: 'registered',
            updatedAt: serverTimestamp(),
          });
          const existingCount = evidenceRecords.filter((e) => e.pcbId === pcbId).length + 1;
          await syncPublicVerificationDoc(targetListing, {
            evidenceStatus: 'registered',
            evidenceHashPrefix: record.sha256Hash.slice(0, 16),
            evidenceCount: existingCount,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `evidenceRecords/${evidenceId}`);
      }

      // 5. Append tamper-evident chained audit event
      await appendAuditLog(
        'FORENSIC_EVIDENCE_REGISTERED',
        'evidence',
        pcbId,
        `Registered original forensic file "${record.fileName}" (${record.byteSize} bytes, SHA-256 ${record.sha256Hash.slice(0, 16)}...) for ${pcbId}.`,
        {
          evidenceId,
          pcbId,
          sha256Prefix: record.sha256Hash.slice(0, 16),
          byteSize: record.byteSize,
        }
      );

      pushNotice(
        `Original evidence registered for ${pcbId} (SHA-256 ${record.sha256Hash.slice(0, 12)}...).`,
        'success'
      );
      return record;
    },
    [
      firebaseUser,
      currentUser,
      listings,
      evidenceRecords,
      syncPublicVerificationDoc,
      appendAuditLog,
      pushNotice,
    ]
  );

  const verifyPcbEvidenceFile: RecyTraceContextValue['verifyPcbEvidenceFile'] = useCallback(
    async ({ pcbId, file }) => {
      const normalizedPcbId = pcbId.trim().toUpperCase();
      const buffer = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);

      // Look up registered evidence record in Firestore for this PCB ID
      let registeredHash = '';
      let evidenceId = '';

      const localMatch = evidenceRecords.find((e) => e.pcbId.toUpperCase() === normalizedPcbId);
      if (localMatch) {
        registeredHash = localMatch.sha256Hash;
        evidenceId = localMatch.id;
      } else {
        try {
          const snap = await getDocs(
            query(collection(db, 'evidenceRecords'), where('pcbId', '==', normalizedPcbId), limit(5))
          );
          if (!snap.empty) {
            const first = snap.docs[0].data();
            registeredHash = String(first.sha256Hash || '');
            evidenceId = snap.docs[0].id;
          }
        } catch {
          // If unauthenticated or restricted, fall back to comparing locally computed hash
        }
      }

      // Call trusted server verification endpoint
      let verifyResp: EvidenceVerifyResponse;
      try {
        const resp = await fetch('/api/forensics/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pcbId: normalizedPcbId,
            fileBase64: base64,
            registeredHash: registeredHash || undefined,
          }),
        });
        const data = await resp.json();
        verifyResp = {
          pcbId: normalizedPcbId,
          verdict: (data.verdict as EvidenceVerificationVerdict) || 'ERROR',
          computedHash: String(data.computedHash || ''),
          registeredHash: String(data.registeredHash || registeredHash || ''),
          detail: String(data.detail || data.error || 'Verification completed.'),
          disclaimer: String(data.disclaimer || FORENSIC_INTEGRITY_DISCLAIMER),
          serverTimestamp: String(data.serverTimestamp || new Date().toISOString()),
          evidenceId: evidenceId || undefined,
        };
      } catch {
        const computedHash = await computeFileSha256Hex(file);
        const evalRes = evaluateEvidenceHashComparison({
          submittedHash: computedHash,
          registeredHash: registeredHash || null,
        });
        verifyResp = {
          pcbId: normalizedPcbId,
          verdict: evalRes.verdict,
          computedHash,
          registeredHash,
          detail: evalRes.detail,
          disclaimer: evalRes.disclaimer,
          serverTimestamp: new Date().toISOString(),
          evidenceId: evidenceId || undefined,
        };
      }

      // Persist verification record & audit event when authenticated with verified email
      if (firebaseUser && firebaseUser.emailVerified && currentUser) {
        const verId = makeId('ver');
        try {
          await setDoc(doc(db, 'verificationRecords', verId), {
            id: verId,
            pcbId: normalizedPcbId,
            evidenceId: evidenceId || 'none',
            verifierId: firebaseUser.uid,
            verifierName: currentUser.organization || currentUser.displayName,
            submittedFileName: file.name.slice(0, 160),
            submittedHash: verifyResp.computedHash,
            registeredHash: verifyResp.registeredHash,
            result: verifyResp.verdict,
            serverTimestamp: verifyResp.serverTimestamp,
            createdAt: serverTimestamp(),
          });

          // Update public verification summary counter if listing exists & caller owns or is admin
          const targetListing = listings.find((l) => l.pcbId.toUpperCase() === normalizedPcbId);
          if (targetListing && (targetListing.sellerId === firebaseUser.uid || isSecurityAdmin)) {
            const count =
              verificationRecords.filter((v) => v.pcbId.toUpperCase() === normalizedPcbId).length + 1;
            await syncPublicVerificationDoc(targetListing, {
              verificationCount: count,
              lastVerificationResult: verifyResp.verdict,
              lastVerifiedAt: verifyResp.serverTimestamp,
            });
          }
        } catch (err) {
          console.warn('Verification record persistence notice:', err);
        }

        await appendAuditLog(
          'FORENSIC_EVIDENCE_VERIFIED',
          'evidence',
          normalizedPcbId,
          `File "${file.name}" verified against ${normalizedPcbId}: ${verifyResp.verdict}.`,
          { verdict: verifyResp.verdict, pcbId: normalizedPcbId }
        );
      }

      pushNotice(
        `Evidence verification for ${normalizedPcbId}: ${verifyResp.verdict}.`,
        verifyResp.verdict === 'MATCH'
          ? 'success'
          : verifyResp.verdict === 'MISMATCH'
            ? 'warning'
            : 'info'
      );

      return verifyResp;
    },
    [
      evidenceRecords,
      firebaseUser,
      currentUser,
      listings,
      isSecurityAdmin,
      verificationRecords,
      syncPublicVerificationDoc,
      appendAuditLog,
      pushNotice,
    ]
  );

  const lookupPublicPcbVerification = useCallback(
    async (pcbId: string): Promise<PublicPcbVerificationRecord | null> => {
      const normalized = pcbId.trim().toUpperCase();
      if (!normalized) return null;
      try {
        const snap = await getDoc(doc(db, 'publicVerifications', normalized));
        if (!snap.exists()) return null;
        const d = snap.data();
        return {
          pcbId: String(d.pcbId || normalized),
          listingId: String(d.listingId || ''),
          sku: String(d.sku || ''),
          title: String(d.title || ''),
          category: String(d.category || ''),
          manufacturer: String(d.manufacturer || ''),
          modelNumber: String(d.modelNumber || ''),
          condition: (d.condition as BoardCondition) || 'Grade B - Minor Wear',
          testingStatus: (d.testingStatus as TestingStatus) || 'Untested',
          listingStatus: (d.listingStatus as ListingStatus) || 'available',
          evidenceStatus: d.evidenceStatus === 'registered' ? 'registered' : 'unregistered',
          evidenceHashPrefix: String(d.evidenceHashPrefix || ''),
          evidenceCount: Number(d.evidenceCount || 0),
          inspectionStatus:
            d.inspectionStatus === 'ai_inspected' || d.inspectionStatus === 'manual_verified'
              ? d.inspectionStatus
              : 'pending',
          verificationCount: Number(d.verificationCount || 0),
          lastVerificationResult:
            (d.lastVerificationResult as PublicPcbVerificationRecord['lastVerificationResult']) ||
            'NONE',
          lastVerifiedAt: String(d.lastVerifiedAt || ''),
          updatedAt: tsToIso(d.updatedAt),
        };
      } catch (err) {
        console.warn('Public verification lookup failed:', err);
        return null;
      }
    },
    []
  );

  // --- Canary Protected CSV Exports & Leak Investigations (Preserved & Fully Persisted) ---
  const createProtectedExport: RecyTraceContextValue['createProtectedExport'] = useCallback(
    async ({ datasetType, recipientLabel, channels, expiryDays, statusFilter }) => {
      if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
        throw new Error('Sign in with a verified account to generate canary-protected exports.');
      }

      const exportNum = 1001 + protectedExports.length;
      const exportCode = `EXP-${exportNum}`;
      const exportId = makeId('exp');

      let headers: string[] = [];
      let rows: Record<string, string>[] = [];

      if (datasetType === 'inventory') {
        headers = [
          'pcb_id',
          'sku',
          'title',
          'category',
          'condition',
          'testing_status',
          'quantity',
          'weight_grams',
          'asking_price_inr',
          'location',
          'status',
        ];
        const filtered =
          statusFilter && statusFilter !== 'all'
            ? listings.filter((l) => l.status === statusFilter)
            : listings;
        rows = filtered.map((l) => ({
          pcb_id: l.pcbId,
          sku: l.sku,
          title: l.title,
          category: l.category,
          condition: l.condition,
          testing_status: l.testingStatus,
          quantity: String(l.quantity),
          weight_grams: String(l.weightGrams),
          asking_price_inr: String(l.askingPrice),
          location: l.location,
          status: l.status,
        }));
      } else if (datasetType === 'transactions') {
        headers = [
          'transaction_id',
          'listing_title',
          'buyer',
          'seller',
          'quantity',
          'unit_price_inr',
          'total_amount_inr',
          'status',
        ];
        rows = transactions.map((t) => ({
          transaction_id: t.id,
          listing_title: t.listingTitle,
          buyer: t.buyerName,
          seller: t.sellerName,
          quantity: String(t.quantity),
          unit_price_inr: String(t.unitPrice),
          total_amount_inr: String(t.totalAmount),
          status: t.status,
        }));
      } else {
        headers = ['supplier_uid', 'organization', 'role', 'city', 'state', 'verified'];
        rows = users.map((u) => ({
          supplier_uid: u.uid,
          organization: u.organization,
          role: u.role,
          city: u.city,
          state: u.state,
          verified: u.verifiedDealer ? 'verified' : 'pending',
        }));
      }

      if (rows.length === 0) {
        throw new Error(
          `No live ${datasetType} records exist in Firestore yet. Add at least one record before exporting.`
        );
      }

      const { record, csvContent } = generateProtectedCsv({
        exportId,
        exportCode,
        ownerId: firebaseUser.uid,
        ownerName: currentUser.organization || currentUser.displayName,
        recipientLabel: recipientLabel.trim() || `${currentUser.displayName} Export`,
        datasetType,
        datasetVersion: `v${new Date().toISOString().slice(0, 10)}`,
        headers,
        rows,
        channels: channels.length > 0 ? channels : ['zero_width', 'numeric_lsb', 'synthetic_decoy', 'row_order'],
        expiryDays,
      });

      try {
        const { sampleCsv: _omitSample, ...fsPayload } = record;
        await setDoc(doc(db, 'protectedExports', exportId), {
          ...fsPayload,
          ownerId: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `protectedExports/${exportId}`);
      }

      await appendAuditLog(
        'PROTECTED_CSV_EXPORT',
        'export',
        exportCode,
        `Issued canary-protected ${datasetType} CSV (${record.fingerprintRef}, ${record.channels.length} channels) for ${record.recipientLabel}.`,
        { exportCode, datasetType, rowCount: record.rowCount }
      );
      pushNotice(
        `Protected CSV ${exportCode} generated and persisted (${record.fingerprintRef}).`,
        'success'
      );
      return { record, csvContent };
    },
    [
      firebaseUser,
      currentUser,
      protectedExports.length,
      listings,
      transactions,
      users,
      appendAuditLog,
      pushNotice,
    ]
  );

  const updateExportStatus = useCallback(
    async (exportId: string, status: ProtectedExportRecord['status']) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('Sign in with a verified Security/Platform Admin account.');
      }
      try {
        await updateDoc(doc(db, 'protectedExports', exportId), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `protectedExports/${exportId}`);
      }
      await appendAuditLog(
        'EXPORT_STATUS_UPDATED',
        'export',
        exportId,
        `Updated protected export ${exportId} status to ${status}.`,
        { status }
      );
      pushNotice(`Export status persisted as ${status}.`, 'info');
    },
    [firebaseUser, appendAuditLog, pushNotice]
  );

  const runLeakInvestigation: RecyTraceContextValue['runLeakInvestigation'] = useCallback(
    async ({ fileName, datasetLabel, csvContent, notes }) => {
      if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
        throw new Error('Sign in with a verified account to run leak investigations.');
      }

      const result = investigateLeakedCsv(csvContent, protectedExports);
      const top = result.candidates[0];
      const caseCode = `INV-${205 + investigations.length}`;
      const id = makeId('inv');
      const nowIso = new Date().toISOString();
      const hasCandidate = Boolean(top && top.evidenceScore >= 0.25);

      const inv: LeakInvestigation = {
        id,
        caseCode,
        initiatorId: firebaseUser.uid,
        initiatorName: currentUser.displayName,
        datasetLabel: datasetLabel.trim() || 'Suspected Commercial CSV Leak',
        uploadedFileName: fileName || 'suspected_leak.csv',
        uploadedFileHash: result.uploadedFileHash,
        uploadedRowCount: result.uploadedRowCount,
        matchedExportCode: hasCandidate ? top.exportCode : 'NO_SIGNIFICANT_MATCH',
        matchedOwnerName: hasCandidate ? top.ownerName : 'Unattributed External Source',
        evidenceScore: top ? top.evidenceScore : 0,
        exactHashMatch: top ? top.exactHashMatch : false,
        tamperingDetected: top ? top.tamperingDetected : false,
        signalSummary: top
          ? top.formulaSummary
          : 'No registered canary exports available to compare.',
        candidates: result.candidates,
        status: hasCandidate ? 'under_investigation' : 'open',
        notes: notes.trim() || 'Automated multi-channel canary attribution scan completed.',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        const { candidates: _omitCandidates, tamperingDetected: _omitTamper, ...fsPayload } = inv;
        await setDoc(doc(db, 'investigations', id), {
          ...fsPayload,
          initiatorId: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (hasCandidate && top.evidenceScore >= 0.6 && isSecurityAdmin) {
          await updateDoc(doc(db, 'protectedExports', top.exportId), {
            status: 'flagged',
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `investigations/${id}`);
      }

      await appendAuditLog(
        'INVESTIGATION_CREATED',
        'investigation',
        caseCode,
        `Analyzed ${inv.uploadedFileName}: candidate ${inv.matchedExportCode} (score ${inv.evidenceScore.toFixed(2)}).`,
        { caseCode, evidenceScore: Number(inv.evidenceScore.toFixed(2)) }
      );
      pushNotice(
        hasCandidate
          ? `${caseCode}: Candidate match ${inv.matchedExportCode} (score ${inv.evidenceScore.toFixed(2)}).`
          : `${caseCode}: No significant canary match found.`,
        hasCandidate ? 'warning' : 'info'
      );
      return inv;
    },
    [
      firebaseUser,
      currentUser,
      protectedExports,
      investigations.length,
      isSecurityAdmin,
      appendAuditLog,
      pushNotice,
    ]
  );

  const updateInvestigationStatus = useCallback(
    async (investigationId: string, status: InvestigationStatus, notes?: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('Sign in with a verified account to update investigations.');
      }
      const patch: Record<string, unknown> = { status, updatedAt: serverTimestamp() };
      if (typeof notes === 'string') patch.notes = notes.slice(0, 1000);
      try {
        await updateDoc(doc(db, 'investigations', investigationId), patch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `investigations/${investigationId}`);
      }
      await appendAuditLog(
        'INVESTIGATION_STATUS_CHANGED',
        'investigation',
        investigationId,
        `Updated investigation ${investigationId} status to ${status}.`,
        { status }
      );
      pushNotice(`Investigation status persisted as ${status.replace('_', ' ')}.`, 'success');
    },
    [firebaseUser, appendAuditLog, pushNotice]
  );

  // --- Phase 9: Database-Driven Platform Administration ---
  const verifyDealerAccount = useCallback(
    async (uid: string, verified: boolean) => {
      if (!isAdmin) {
        throw new Error('Only Platform Administrators can verify or revoke dealer accounts.');
      }
      try {
        await updateDoc(doc(db, 'users', uid), {
          verifiedDealer: verified,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
      const target = users.find((u) => u.uid === uid);
      await createNotification({
        recipientId: uid,
        title: verified ? 'Dealer Account Verified' : 'Dealer Verification Revoked',
        message: verified
          ? 'Your organization has been approved as a Verified Dealer on RecyTrace.'
          : 'Your verified dealer status was revoked by a Platform Administrator.',
        category: 'admin',
        resourceId: uid,
      });
      await appendAuditLog(
        verified ? 'DEALER_VERIFIED' : 'DEALER_VERIFICATION_REVOKED',
        'user',
        uid,
        `${verified ? 'Approved' : 'Revoked'} verified dealer status for ${target?.organization ?? uid}.`,
        { verified }
      );
      pushNotice(
        `${target?.organization ?? uid} ${verified ? 'verified' : 'unverified'} in Firestore.`,
        'success'
      );
    },
    [isAdmin, users, createNotification, appendAuditLog, pushNotice]
  );

  const updateUserRole = useCallback(
    async (uid: string, role: UserRole) => {
      if (!isAdmin) {
        throw new Error('Only Platform Administrators can update user roles.');
      }
      try {
        await updateDoc(doc(db, 'users', uid), {
          role,
          updatedAt: serverTimestamp(),
        });
        // Synchronize authoritative /admins/{uid} registry
        if (role === 'platform_admin' || role === 'security_admin') {
          await setDoc(doc(db, 'admins', uid), {
            uid,
            role,
            email: '',
            provisionedBy: firebaseUser?.uid || 'admin',
            createdAt: serverTimestamp(),
          });
        } else {
          await deleteDoc(doc(db, 'admins', uid)).catch(() => undefined);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
      await appendAuditLog(
        'USER_ROLE_UPDATED',
        'user',
        uid,
        `Updated account ${uid} role to ${role} (synced with /admins registry).`,
        { role }
      );
      pushNotice(`Account role persisted as ${role.replace('_', ' ')}.`, 'success');
    },
    [isAdmin, firebaseUser, appendAuditLog, pushNotice]
  );

  const moderateListingStatus = useCallback(
    async (listingId: string, status: ListingStatus) => {
      if (!isAdmin) {
        throw new Error('Only Platform Administrators can moderate marketplace listings.');
      }
      const target = listings.find((l) => l.id === listingId);
      try {
        await updateDoc(doc(db, 'listings', listingId), {
          status,
          updatedAt: serverTimestamp(),
        });
        if (target) {
          await syncPublicVerificationDoc(target, { listingStatus: status });
          await createNotification({
            recipientId: target.sellerId,
            title: 'Listing Moderation Update',
            message: `Listing "${target.title}" (${target.pcbId}) status updated to "${status}" by Platform Admin.`,
            category: 'admin',
            resourceId: listingId,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `listings/${listingId}`);
      }
      await appendAuditLog(
        'LISTING_MODERATED',
        'listing',
        target?.pcbId || listingId,
        `Admin changed listing "${target?.title || listingId}" status to ${status}.`,
        { status }
      );
      pushNotice(`Listing moderation status saved (${status}).`, 'success');
    },
    [isAdmin, listings, syncPublicVerificationDoc, createNotification, appendAuditLog, pushNotice]
  );

  const updatePlatformConfig = useCallback(
    async (patch: Partial<PlatformConfig>) => {
      if (!isAdmin || !currentUser) {
        throw new Error('Only Platform Administrators can modify platform configuration.');
      }
      const merged: PlatformConfig = {
        ...platformConfig,
        ...patch,
        id: 'default',
        updatedBy: currentUser.displayName,
        updatedAt: new Date().toISOString(),
      };
      try {
        await setDoc(doc(db, 'platformConfig', 'default'), {
          id: 'default',
          defaultExpiryDays: merged.defaultExpiryDays,
          enabledChannels: merged.enabledChannels,
          categories: merged.categories,
          updatedBy: merged.updatedBy.slice(0, 128),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'platformConfig/default');
      }
      await appendAuditLog(
        'PLATFORM_CONFIG_UPDATED',
        'config',
        'default',
        'Updated platform canary allocation policy or PCB category catalog.'
      );
      pushNotice('Platform configuration persisted to Firestore.', 'success');
    },
    [isAdmin, currentUser, platformConfig, appendAuditLog, pushNotice]
  );

  const value: RecyTraceContextValue = {
    firebaseUser,
    authReady,
    isLiveFirestore,
    currentUser,
    needsOnboarding,
    needsEmailVerification,
    isAdmin,
    isSecurityAdmin,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    completeOnboarding,
    bootstrapAdminRole,
    signOutUser,
    users,
    listings,
    savedListingIds,
    quotations,
    transactions,
    notifications,
    evidenceRecords,
    verificationRecords,
    protectedExports,
    investigations,
    auditLogs,
    platformConfig,
    notices,
    dismissNotice,
    pushNotice,
    createListing,
    updateListing,
    deleteListing,
    bulkImportListingsCsv,
    toggleSaveListing,
    createQuotation,
    respondToQuotation,
    completeQuotationAsTransaction,
    updateTransactionStatus,
    markNotificationRead,
    registerPcbEvidence,
    verifyPcbEvidenceFile,
    lookupPublicPcbVerification,
    createProtectedExport,
    updateExportStatus,
    runLeakInvestigation,
    updateInvestigationStatus,
    verifyDealerAccount,
    updateUserRole,
    moderateListingStatus,
    updatePlatformConfig,
  };

  return <RecyTraceContext.Provider value={value}>{children}</RecyTraceContext.Provider>;
}

export function useRecyTrace(): RecyTraceContextValue {
  const ctx = useContext(RecyTraceContext);
  if (!ctx) throw new Error('useRecyTrace must be used inside RecyTraceProvider');
  return ctx;
}
