import 'dotenv/config';
import crypto from 'crypto';
import { v2 as cloudinary } from 'cloudinary';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { SUPPORTED_PCB_COMPONENTS, BOARD_CATEGORIES } from './src/lib/valuation.ts';
import {
  computeAuditEventHash,
  GENESIS_AUDIT_HASH,
} from './src/lib/auditChain.ts';
import {
  evaluateEvidenceHashComparison,
  FORENSIC_INTEGRITY_DISCLAIMER,
  isValidSha256Hex,
} from './src/lib/forensics.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Claudinary configuration for image uploads and hosting 
const CLOUDINARY_CONFIGURED = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET
);

if (CLOUDINARY_CONFIGURED) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

app.set('trust proxy', 1);
app.use(express.json({ limit: '18mb' }));



app.post('/api/storage/listing-image', requireFirebaseAuth, async (req: AuthedRequest, res) => {
  try {
    if (!CLOUDINARY_CONFIGURED) {
      res.status(503).json({ error: 'Cloudinary storage is not configured on the server.' });
      return;
    }

    const { imageBase64, mimeType, fileName } = req.body ?? {};

    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
      res.status(400).json({ error: 'Only JPG, PNG, and WebP images are supported.' });
      return;
    }

    if (typeof imageBase64 !== 'string' || !imageBase64) {
      res.status(400).json({ error: 'Image data is required.' });
      return;
    }

    const cleaned = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const buffer = Buffer.from(cleaned, 'base64');

    if (!buffer.length || buffer.length > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'Image must be between 1 byte and 8 MB.' });
      return;
    }

    const result = await cloudinary.uploader.upload(
      `data:${mimeType};base64,${cleaned}`,
      {
        folder: `recytrace/listings/${req.authUser.uid}`,
        resource_type: 'image',
        public_id: `${Date.now()}_${String(fileName || 'pcb_image').replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      }
    );

    res.json({
      secureUrl: result.secure_url,
      publicId: result.public_id,
    });
  } catch (error) {
    console.error('Cloudinary listing upload failed:', error);
    res.status(500).json({ error: 'Image upload failed. Please try again.' });
  }
});

app.post('/api/forensics/upload', requireFirebaseAuth, async (req: AuthedRequest, res) => {
  try {
    if (!CLOUDINARY_CONFIGURED) {
      res.status(503).json({ error: 'Cloudinary storage is not configured on the server.' });
      return;
    }

    const { fileBase64, mimeType, fileName, pcbId, evidenceId, sha256Hash } = req.body ?? {};

    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (
      typeof fileBase64 !== 'string' ||
      !fileBase64 ||
      typeof pcbId !== 'string' ||
      typeof evidenceId !== 'string' ||
      typeof sha256Hash !== 'string'
    ) {
      res.status(400).json({ error: 'Required forensic evidence fields are missing.' });
      return;
    }

    const cleaned = fileBase64.includes(',')
      ? fileBase64.split(',')[1]
      : fileBase64;

    const buffer = Buffer.from(cleaned, 'base64');

    if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
      res.status(413).json({ error: 'Evidence file must be between 1 byte and 10 MB.' });
      return;
    }

    const safeName = String(fileName || 'evidence').replace(/[^a-zA-Z0-9._-]/g, '_');

    const result = await cloudinary.uploader.upload(
      `data:${mimeType || 'application/octet-stream'};base64,${cleaned}`,
      {
        folder: `recytrace/forensics/${req.authUser.uid}`,
        resource_type: 'raw',
        type: 'authenticated',
        public_id: `${evidenceId}_${safeName}`,
        context: {
          pcbId,
          evidenceId,
          sha256Hash,
          uploaderUid: req.authUser.uid,
        },
      }
    );

    res.json({
      storagePath: result.public_id,
      resourceType: result.resource_type,
      bytes: result.bytes,
    });
  } catch (error) {
    console.error('Forensic evidence upload failed:', error);
    res.status(500).json({ error: 'Forensic evidence upload failed.' });
  }
});

app.post('/api/storage/delete-listing-image', requireFirebaseAuth, async (req: AuthedRequest, res) => {
  try {
    if (!CLOUDINARY_CONFIGURED) {
      res.status(503).json({ error: 'Cloudinary storage is not configured on the server.' });
      return;
    }

    const publicId = req.body?.publicId;

    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (
      typeof publicId !== 'string' ||
      !publicId.startsWith(`recytrace/listings/${req.authUser.uid}/`)
    ) {
      res.status(403).json({ error: 'Invalid image ownership.' });
      return;
    }

    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });

    if (result.result !== 'ok' && result.result !== 'not found') {
      res.status(500).json({ error: 'Cloudinary deletion failed.' });
      return;
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Cloudinary deletion failed:', error);
    res.status(500).json({ error: 'Could not delete image.' });
  }
});
app.post('/api/storage/delete-listing-image', requireFirebaseAuth, async (req: AuthedRequest, res) => {
  try {
    const publicId = req.body?.publicId;

    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (
      typeof publicId !== 'string' ||
      !publicId.startsWith(`recytrace/listings/${req.authUser.uid}/`)
    ) {
      res.status(403).json({ error: 'Invalid image ownership.' });
      return;
    }

    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });

    if (result.result !== 'ok' && result.result !== 'not found') {
      res.status(500).json({ error: 'Cloudinary deletion failed.' });
      return;
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Cloudinary deletion failed:', error);
    res.status(500).json({ error: 'Could not delete image.' });
  }
});


app.post('/api/forensics/upload', requireFirebaseAuth, async (req: AuthedRequest, res) => {
  try {
    const { fileBase64, mimeType, fileName, pcbId, evidenceId, sha256Hash } = req.body ?? {};

    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (
      typeof fileBase64 !== 'string' ||
      !fileBase64 ||
      typeof pcbId !== 'string' ||
      typeof evidenceId !== 'string' ||
      typeof sha256Hash !== 'string'
    ) {
      res.status(400).json({ error: 'Required forensic evidence fields are missing.' });
      return;
    }

    const cleaned = fileBase64.includes(',')
      ? fileBase64.split(',')[1]
      : fileBase64;

    const buffer = Buffer.from(cleaned, 'base64');

    if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
      res.status(413).json({ error: 'Evidence file must be between 1 byte and 10 MB.' });
      return;
    }

    const safeName = String(fileName || 'evidence')
      .replace(/[^a-zA-Z0-9._-]/g, '_');

    const result = await cloudinary.uploader.upload(
      `data:${mimeType || 'application/octet-stream'};base64,${cleaned}`,
      {
        folder: `recytrace/forensics/${req.authUser.uid}`,
        resource_type: 'raw',
        type: 'authenticated',
        public_id: `${evidenceId}_${safeName}`,
        context: {
          pcbId,
          evidenceId,
          sha256Hash,
          uploaderUid: req.authUser.uid,
        },
      }
    );

    res.json({
      storagePath: result.public_id,
      resourceType: result.resource_type,
      bytes: result.bytes,
    });
  } catch (error) {
    console.error('Forensic evidence upload failed:', error);
    res.status(500).json({ error: 'Forensic evidence upload failed.' });
  }
});

app.post('/api/storage/delete-listing-image', requireFirebaseAuth, async (req: AuthedRequest, res) => {
  try {
    const publicId = req.body?.publicId;

    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (
      typeof publicId !== 'string' ||
      !publicId.startsWith(`recytrace/listings/${req.authUser.uid}/`)
    ) {
      res.status(403).json({ error: 'Invalid image ownership.' });
      return;
    }

    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });

    if (result.result !== 'ok' && result.result !== 'not found') {
      res.status(500).json({ error: 'Cloudinary deletion failed.' });
      return;
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Cloudinary deletion failed:', error);
    res.status(500).json({ error: 'Could not delete image.' });
  }
});


app.post('/api/storage/delete-listing-image', requireFirebaseAuth, async (req: AuthedRequest, res) => {
  try {
    const publicId = req.body?.publicId;

    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (
      typeof publicId !== 'string' ||
      !publicId.startsWith(`recytrace/listings/${req.authUser.uid}/`)
    ) {
      res.status(403).json({ error: 'Invalid image ownership.' });
      return;
    }

    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });

    if (result.result !== 'ok' && result.result !== 'not found') {
      res.status(500).json({ error: 'Cloudinary deletion failed.' });
      return;
    }

    res.json({ success: true });

  } catch (error) {
    console.error('Cloudinary deletion failed:', error);
    res.status(500).json({ error: 'Could not delete image.' });
  }
});
    

// Load Firebase projectId from firebase-applet-config.json for JWT audience verification
let FIREBASE_PROJECT_ID = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    FIREBASE_PROJECT_ID = String(parsed.projectId || '');
  }
} catch {
  FIREBASE_PROJECT_ID = '';
}

const ATTESTATION_SECRET =
  process.env.FORENSIC_ATTESTATION_SECRET || crypto.randomBytes(32).toString('hex');

const BOOTSTRAPPED_ADMIN_EMAIL = 'kulkarnirutuja366@gmail.com';

// --- Firebase ID Token Verification (Public Google x509 Certs, Zero IAM Required) ---
interface DecodedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;




function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<DecodedFirebaseToken> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm or missing kid.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Firebase ID token has expired.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Token missing subject UID.');
  }
  if (FIREBASE_PROJECT_ID) {
    if (payload.aud !== FIREBASE_PROJECT_ID) {
      throw new Error('Token audience mismatch.');
    }
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
      throw new Error('Token issuer mismatch.');
    }
  }
  let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public signing certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Matching signing certificate not found.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = base64UrlDecode(sigB64);
  if (!verifier.verify(cert, signature)) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  return {
    uid: payload.sub,
    email: String(payload.email || ''),
    emailVerified: Boolean(payload.email_verified),
    name: String(payload.name || payload.email || 'Authenticated User'),
  };
}

interface AuthedRequest extends express.Request {
  authUser?: DecodedFirebaseToken;
}

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer ID token.' });
    return;
  }
  try {
    const token = authHeader.slice(7).trim();
    req.authUser = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Invalid or expired authentication token.',
    });
  }
}

function signAttestation(payload: string): string {
  return crypto.createHmac('sha256', ATTESTATION_SECRET).update(payload).digest('hex');
}

// Strict allowlist for built-in laboratory PCB specimens (prevents path traversal)
const LAB_SPECIMEN_FILES: Record<string, { file: string; mimeType: string }> = {
  server_board: {
    file: 'src/assets/images/pcb_server_board_1795614352406.jpg',
    mimeType: 'image/jpeg',
  },
  telecom_rf: {
    file: 'src/assets/images/pcb_telecom_rf_1795614355195.jpg',
    mimeType: 'image/jpeg',
  },
  gpu_logic: {
    file: 'src/assets/images/pcb_gpu_logic_1795614353944.jpg',
    mimeType: 'image/jpeg',
  },
  industrial_plc: {
    file: 'src/assets/images/pcb_industrial_plc_1795614355786.jpg',
    mimeType: 'image/jpeg',
  },
};

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// --- Real-Time SSE Event Hub ---
type SseClient = { id: number; res: express.Response };
const sseClients = new Set<SseClient>();
let nextClientId = 1;

function broadcastEvent(eventType: string, payload: Record<string, unknown>) {
  const data = JSON.stringify({
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  });
  for (const client of sseClients) {
    try {
      client.res.write(`event: recytrace\ndata: ${data}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const client: SseClient = { id: nextClientId++, res };
  sseClients.add(client);
  res.write(
    `event: recytrace\ndata: ${JSON.stringify({
      type: 'connected',
      timestamp: new Date().toISOString(),
    })}\n\n`
  );

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(client);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(client);
  });
});

app.post('/api/events/publish', requireFirebaseAuth, (req: AuthedRequest, res) => {
  const { type, summary, actorName, sourceClientId } = req.body ?? {};
  if (typeof type !== 'string' || type.length > 64) {
    res.status(400).json({ error: 'Invalid event type.' });
    return;
  }
  broadcastEvent(type, {
    summary: typeof summary === 'string' ? summary.slice(0, 240) : '',
    actorName:
      typeof actorName === 'string'
        ? actorName.slice(0, 100)
        : req.authUser?.name || 'RecyTrace User',
    sourceClientId: typeof sourceClientId === 'string' ? sourceClientId.slice(0, 64) : undefined,
  });
  res.json({ ok: true });
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'recytrace',
    firebaseProjectConfigured: Boolean(FIREBASE_PROJECT_ID),
    timestamp: new Date().toISOString(),
  });
});

// --- Phase 2: Protected Administrator Provisioning Verification ---
app.post('/api/admin/authorize-bootstrap', requireFirebaseAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (!user.emailVerified) {
    res.status(403).json({
      error: 'Email verification is required before administrator privileges can be authorized.',
    });
    return;
  }

  const providedSecret = typeof req.body?.provisionSecret === 'string' ? req.body.provisionSecret : '';
  const configuredSecret = process.env.ADMIN_PROVISION_SECRET || '';
  const isEmailBootstrap =
    user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  let secretMatches = false;
  if (configuredSecret.length >= 8 && providedSecret.length === configuredSecret.length) {
    secretMatches = crypto.timingSafeEqual(
      Buffer.from(providedSecret, 'utf8'),
      Buffer.from(configuredSecret, 'utf8')
    );
  }

  if (!secretMatches && !isEmailBootstrap) {
    res.status(403).json({
      error:
        'Unauthorized administrator provisioning request. Provide a valid server ADMIN_PROVISION_SECRET or sign in as an existing platform administrator.',
    });
    return;
  }

  const serverTimestamp = new Date().toISOString();
  const attestation = signAttestation(`admin-bootstrap:${user.uid}:${serverTimestamp}`);
  res.json({
    authorized: true,
    uid: user.uid,
    role: 'platform_admin',
    method: secretMatches ? 'provision_secret' : 'verified_owner_bootstrap',
    serverTimestamp,
    attestation,
  });
});

// --- Phase 5: PCB Digital Forensics (Server-Controlled SHA-256 Hashing & Verification) ---
app.post('/api/forensics/hash', requireFirebaseAuth, (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before registering forensic evidence.' });
      return;
    }

    const { fileBase64, fileName, mimeType, pcbId } = req.body ?? {};
    if (typeof fileBase64 !== 'string' || fileBase64.length === 0) {
      res.status(400).json({ error: 'Missing fileBase64 payload.' });
      return;
    }
    if (typeof pcbId !== 'string' || pcbId.length < 4 || pcbId.length > 64) {
      res.status(400).json({ error: 'Valid PCB ID is required for evidence registration.' });
      return;
    }

    const cleaned = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
    const rawBuffer = Buffer.from(cleaned, 'base64');
    if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > 12 * 1024 * 1024) {
      res.status(413).json({ error: 'Evidence file must be between 1 byte and 12 MB.' });
      return;
    }

    const sha256Hash = crypto.createHash('sha256').update(rawBuffer).digest('hex');
    const serverTimestamp = new Date().toISOString();
    const attestationSignature = signAttestation(
      `evidence:${pcbId}:${user.uid}:${sha256Hash}:${rawBuffer.byteLength}:${serverTimestamp}`
    );

    res.json({
      pcbId,
      uploaderId: user.uid,
      fileName: String(fileName || 'evidence.bin').slice(0, 160),
      mimeType: String(mimeType || 'application/octet-stream').slice(0, 80),
      byteSize: rawBuffer.byteLength,
      sha256Hash,
      serverTimestamp,
      attestationSignature,
      disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Forensic SHA-256 computation failed.',
    });
  }
});

app.post('/api/forensics/verify', (req, res) => {
  try {
    const { fileBase64, registeredHash, pcbId } = req.body ?? {};
    if (typeof fileBase64 !== 'string' || fileBase64.length === 0) {
      res.status(400).json({
        verdict: 'ERROR',
        error: 'Submit a file to verify its SHA-256 digest.',
        disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
      });
      return;
    }

    const cleaned = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
    const rawBuffer = Buffer.from(cleaned, 'base64');
    if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > 12 * 1024 * 1024) {
      res.status(413).json({
        verdict: 'ERROR',
        error: 'Verification file must be between 1 byte and 12 MB.',
        disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
      });
      return;
    }

    const computedHash = crypto.createHash('sha256').update(rawBuffer).digest('hex');
    const serverTimestamp = new Date().toISOString();

    if (!registeredHash) {
      res.json({
        pcbId: typeof pcbId === 'string' ? pcbId : '',
        verdict: 'NOT_FOUND',
        computedHash,
        registeredHash: '',
        byteSize: rawBuffer.byteLength,
        serverTimestamp,
        detail: 'No registered reference hash was found for this PCB ID.',
        disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
      });
      return;
    }

    if (typeof registeredHash !== 'string' || !isValidSha256Hex(registeredHash)) {
      res.status(400).json({
        pcbId: typeof pcbId === 'string' ? pcbId : '',
        verdict: 'ERROR',
        computedHash,
        registeredHash: '',
        serverTimestamp,
        detail: 'Registered reference hash is malformed.',
        disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
      });
      return;
    }

    const comparison = evaluateEvidenceHashComparison({
      submittedHash: computedHash,
      registeredHash,
    });

    res.json({
      pcbId: typeof pcbId === 'string' ? pcbId : '',
      verdict: comparison.verdict,
      computedHash,
      registeredHash: registeredHash.toLowerCase(),
      byteSize: rawBuffer.byteLength,
      serverTimestamp,
      detail: comparison.detail,
      disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
    });
  } catch (err) {
    res.status(500).json({
      verdict: 'ERROR',
      error: err instanceof Error ? err.message : 'Forensic verification failed unexpectedly.',
      disclaimer: FORENSIC_INTEGRITY_DISCLAIMER,
    });
  }
});

// --- Phase 6: Server-Controlled Tamper-Evident Audit Chain Sealing ---
app.post('/api/audit/seal', requireFirebaseAuth, (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const {
      id,
      sequence,
      actorName,
      actorRole,
      action,
      resourceType,
      resourceId,
      summary,
      metadata,
      previousHash,
    } = req.body ?? {};

    if (
      typeof id !== 'string' ||
      typeof action !== 'string' ||
      typeof resourceType !== 'string' ||
      typeof resourceId !== 'string' ||
      typeof summary !== 'string'
    ) {
      res.status(400).json({ error: 'Incomplete audit event payload.' });
      return;
    }

    const safeSeq =
      typeof sequence === 'number' && Number.isInteger(sequence) && sequence >= 1
        ? sequence
        : 1;
    const safePrevHash =
      typeof previousHash === 'string' && previousHash.length >= 6
        ? previousHash.slice(0, 128)
        : GENESIS_AUDIT_HASH;
    const serverTimestamp = new Date().toISOString();

    const safeMeta: Record<string, string | number | boolean> = {};
    if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
      for (const [k, v] of Object.entries(metadata).slice(0, 12)) {
        if (typeof v === 'string') safeMeta[k.slice(0, 40)] = v.slice(0, 160);
        else if (typeof v === 'number' && Number.isFinite(v)) safeMeta[k.slice(0, 40)] = v;
        else if (typeof v === 'boolean') safeMeta[k.slice(0, 40)] = v;
      }
    }

    const canonicalPayload = {
      id: id.slice(0, 128),
      sequence: safeSeq,
      actorId: user.uid,
      actorName: String(actorName || user.name || 'Authenticated User').slice(0, 120),
      actorRole: String(actorRole || 'buyer').slice(0, 40),
      action: action.slice(0, 80),
      resourceType: resourceType.slice(0, 60),
      resourceId: resourceId.slice(0, 128),
      summary: summary.slice(0, 400),
      metadata: safeMeta,
      serverTimestamp,
      previousHash: safePrevHash,
    };

    const currentHash = computeAuditEventHash(canonicalPayload);

    res.json({
      ...canonicalPayload,
      currentHash,
      createdAt: serverTimestamp,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to seal audit event.',
    });
  }
});

// --- Server-Side Gemini Vision PCB Component Identification (Interactions API) ---
app.post('/api/pcb/analyze', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets or enter PCB components manually below.',
      });
      return;
    }

    const { imageBase64, mimeType, specimenKey } = req.body ?? {};
    let resolvedBase64 = '';
    let resolvedMime = 'image/jpeg';

    if (typeof specimenKey === 'string' && LAB_SPECIMEN_FILES[specimenKey]) {
      const spec = LAB_SPECIMEN_FILES[specimenKey];
      const fullPath = path.resolve(__dirname, spec.file);
      const baseDir = path.resolve(__dirname, 'src/assets/images');
      if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Requested specimen asset not found.' });
        return;
      }
      resolvedBase64 = fs.readFileSync(fullPath).toString('base64');
      resolvedMime = spec.mimeType;
    } else if (typeof imageBase64 === 'string' && imageBase64.length > 0) {
      if (typeof mimeType !== 'string' || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported image format. Please upload JPG, PNG, or WebP.' });
        return;
      }
      const cleaned = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      if (cleaned.length > 11_000_000) {
        res.status(413).json({ error: 'Uploaded image exceeds 8 MB limit.' });
        return;
      }
      resolvedBase64 = cleaned;
      resolvedMime = mimeType;
    } else {
      res.status(400).json({ error: 'Provide either a PCB image upload or a lab specimen key.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const taxonomyText = SUPPORTED_PCB_COMPONENTS.map(
      (c) => `- ${c.code}: ${c.name} (${c.recoveryNotes})`
    ).join('\n');

    const promptText = `Inspect this Printed Circuit Board (PCB) photograph for e-waste second-hand reuse and material recovery assessment.
Identify ONLY visibly observable components from the supported taxonomy below. Do NOT hallucinate hidden or unreadable components. If an area is obscured, blurry, or lacks silkscreen readability, list that in limitations.

Supported Component Codes:
${taxonomyText}

Allowed Board Categories:
${BOARD_CATEGORIES.join(', ')}

Allowed Condition Grades:
Grade A - Intact, Grade B - Minor Wear, Grade C - Damaged / Salvage, Scrap / Recovery Only

Return strict JSON matching the schema. Be realistic about counts and confidence (0.4 to 0.98).`;

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'You are a careful electronics hardware disassembly and PCB inspection engineer. Never guarantee resale prices; only report visible components, physical condition observations, and honest inspection limitations.',
      input: [
        {
          type: 'image',
          mime_type: resolvedMime,
          data: resolvedBase64,
        },
        {
          type: 'text',
          text: promptText,
        },
      ],
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            boardCategory: { type: 'string' },
            suggestedManufacturer: { type: 'string' },
            suggestedModel: { type: 'string' },
            assessedCondition: { type: 'string' },
            estimatedWeightGrams: { type: 'number' },
            inspectionSummary: { type: 'string' },
            limitations: {
              type: 'array',
              items: { type: 'string' },
            },
            components: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  count: { type: 'integer' },
                  confidence: { type: 'number' },
                },
                required: ['code', 'count', 'confidence'],
              },
            },
          },
          required: [
            'boardCategory',
            'suggestedManufacturer',
            'suggestedModel',
            'assessedCondition',
            'estimatedWeightGrams',
            'inspectionSummary',
            'limitations',
            'components',
          ],
        },
      },
    });

    const rawText = (interaction.output_text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Vision model returned an empty inspection response.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    const specMap = new Map(SUPPORTED_PCB_COMPONENTS.map((c) => [c.code, c]));
    const validCategory = (BOARD_CATEGORIES as readonly string[]).includes(parsed.boardCategory)
      ? parsed.boardCategory
      : 'Server / Enterprise Motherboard';
    const allowedConditions = [
      'Grade A - Intact',
      'Grade B - Minor Wear',
      'Grade C - Damaged / Salvage',
      'Scrap / Recovery Only',
    ];
    const validCondition = allowedConditions.includes(parsed.assessedCondition)
      ? parsed.assessedCondition
      : 'Grade B - Minor Wear';

    const normalizedComponents = Array.isArray(parsed.components)
      ? parsed.components
          .filter(
            (item: { code?: string; count?: number }) =>
              item?.code && specMap.has(item.code) && Number(item.count) > 0
          )
          .map((item: { code: string; count: number; confidence?: number }) => {
            const spec = specMap.get(item.code)!;
            return {
              code: spec.code,
              name: spec.name,
              count: Math.min(200, Math.max(1, Math.round(Number(item.count)))),
              confidence: Math.min(0.99, Math.max(0.35, Number(item.confidence ?? 0.78))),
              unitReferenceInr: spec.unitReferenceInr,
              recoveryNotes: spec.recoveryNotes,
            };
          })
      : [];

    res.json({
      boardCategory: validCategory,
      suggestedManufacturer: String(parsed.suggestedManufacturer || 'Unmarked / OEM').slice(0, 80),
      suggestedModel: String(parsed.suggestedModel || 'Visual Inspection Lot').slice(0, 80),
      assessedCondition: validCondition,
      estimatedWeightGrams: Math.min(
        10000,
        Math.max(40, Math.round(Number(parsed.estimatedWeightGrams) || 450))
      ),
      components: normalizedComponents,
      limitations: Array.isArray(parsed.limitations)
        ? parsed.limitations.map((x: unknown) => String(x)).slice(0, 6)
        : ['Visual-only inspection cannot verify electrical functionality or hidden underside damage.'],
      inspectionSummary: String(
        parsed.inspectionSummary ||
          'Optical component inspection completed. Review counts and physical condition before publishing.'
      ).slice(0, 500),
      modelSource: 'gemini-4-hydrogen',
    });
  } catch (err: unknown) {
    console.error('PCB analyze error:', err);
    const message =
      err instanceof Error ? err.message : 'PCB image analysis failed unexpectedly.';
    res.status(502).json({
      error: `Vision analysis failed: ${message}. You can manually select or adjust components below.`,
    });
  }
});

// --- Frontend Serving (Vite Dev Middleware or Static Dist) ---
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RecyTrace server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
