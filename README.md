# RecyTrace — PCB Recycling Marketplace, 3D Inspection & Digital Forensics Platform

RecyTrace is a full-stack React + TypeScript + Vite + Express + Firebase application for B2B printed circuit board (PCB) recycling, optical component valuation, interactive 3D inspection, cryptographic evidence verification, and canary-based CSV leak attribution.

## Core Capabilities

- **Live Firestore Marketplace (Zero Production Mock Data)**: Real seller listings, buyer watchlists, quotations, counteroffers, atomic stock-locked transactions (`runTransaction`), and account notifications.
- **Firebase Authentication & Role Authorization**: Google Sign-In, Email/Password registration & login, email verification gate, password reset, Buyer/Seller onboarding, isolated PII subcollections (`/users/{uid}/private/info`), and protected server-verified administrator provisioning.
- **Firebase Storage Media & Forensics Separation**: Multi-image seller PCB photo uploads (`listings/{sellerId}/{pcbId}/images/`) with validation, progress bars, and previews—strictly separated from immutable private forensic originals (`forensics/{uploaderId}/{pcbId}/`).
- **2D Optical PCB Analyzer & Valuation Engine**: Gemini Vision API component analysis (`ai.interactions.create`) paired with manual count correction and transparent INR valuation breakdowns.
- **Interactive 3D PCB Laboratory**: Procedural Three.js WebGL inspection workbench with orbit/zoom/pan, Front/Back/Reset camera views, exploded assembly slider, clickable component inspection, and floating labels.
- **PCB Digital Forensics & Public QR Verification**: Unique `PCB-YYYY-XXXXXX` IDs, downloadable QR codes, public verification route (`/?verify=PCB-...`) exposing only approved non-PII details, and server-attested SHA-256 integrity checks (`MATCH` / `MISMATCH` / `NOT_FOUND` / `ERROR`).
- **Canary Attribution Engine & Hash-Chained Audit Trail**: 4-channel steganographic CSV watermarking, tampered-leak investigation, and an append-only SHA-256 hash-chained audit ledger with live integrity verification.

## Local Development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env` and configure:
- `GEMINI_API_KEY`: Gemini API key for optical PCB inspection.
- `ADMIN_PROVISION_SECRET` *(optional)*: Secret token authorizing `/api/admin/authorize-bootstrap`.
- `FORENSIC_ATTESTATION_SECRET` *(optional)*: HMAC signing secret for forensic SHA-256 attestations.

## Firebase Console Configuration Required

1. **Email/Password Sign-In**: Google Sign-In is enabled automatically during Firebase provisioning. To activate Email/Password registration and login, enable **Email/Password** in **Firebase Console → Authentication → Sign-in method**.
2. **Firebase Storage Rules**: Deploy `storage.rules` to your Firebase Storage bucket via `firebase deploy --only storage` or paste `storage.rules` into **Firebase Console → Storage → Rules**.
3. **Firestore Security Rules**: Review and audit `firestore.rules` and `security_spec.md` before broad production rollout.

## Verification & Testing

```bash
npm test          # Run automated unit tests (forensics, audit chain, canary, valuation, marketplace rules)
npm run lint      # TypeScript type-checking
npm run build     # Production Vite bundle
npx eslint firestore.rules  # Static security rules validation
```
