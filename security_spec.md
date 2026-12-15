# RecyTrace Security Specification (Firestore + Storage + Forensics)

## Data Invariants
1. **Zero Mock Data & PII Isolation**: User PII (`email`, `phone`, `gstNumber`, `pickupAddress`) is strictly isolated in `/users/{userId}/private/{docId}` and readable/writable only by the owner or verified platform admin.
2. **No Frontend Role Escalation**: Users can self-register only as `'buyer'` or `'seller'` with `verifiedDealer: false`. Creating or updating `/admins/{uid}` requires either an existing verified `platform_admin` or the verified bootstrap owner.
3. **Listings & Firebase Storage Separation**: Public listing photos reside under Firebase Storage `listings/{sellerId}/{pcbId}/images/{fileName}` (owner write, public read, 8MB max, image MIME only). Original forensic evidence resides under `forensics/{uploaderId}/{pcbId}/{fileName}` (owner/admin private read only, **immutable — updates and deletes denied**).
4. **Atomic Transactions & Stock Integrity**: Quotations require an existing parent listing (`exists(...)` on create) and are readable only by participating buyer, seller, or admin. Atomic order settlement decrements listing stock strictly downward (`incoming().quantity < existing().quantity`) while locking the quotation to `'completed'` to prevent overselling and duplicate purchases.
5. **Immutable Digital Forensics**: `/evidenceRecords/{id}` and `/verificationRecords/{id}` are strictly append-only (`allow update, delete: if false`). Evidence hashes prove file integrity relative to registered bytes—not physical PCB authenticity.
6. **Public QR Verification Safety**: `/publicVerifications/{pcbId}` exposes ONLY non-PII listing summary, inspection/evidence status, and a truncated 16-char hash prefix—never private seller emails, phone numbers, GST numbers, or protected forensic Storage URLs.
7. **Tamper-Evident Hash-Chained Audit Trail**: `/auditLogs/{id}` is strictly append-only (`allow update, delete: if false`) with sequential SHA-256 `previousHash` -> `currentHash` links verifiable via `verifyAuditChain()`. This provides tamper-evident logging, not a decentralized blockchain.
8. **Canary Export Confidentiality**: `/protectedExports/{id}` and `/investigations/{id}` remain restricted to owning dealer (exports) or verified Security/Platform Admins so decoy SKUs and canary seeds cannot be scraped.
9. **Trusted Timestamps**: Every Firestore `createdAt` / `updatedAt` timestamp is validated against `request.time`.

## The Dirty Dozen Adversarial Payloads
1. **Role Escalation Create**: User creates `/users/u1` with `{ role: 'platform_admin', verifiedDealer: true }` -> **DENY**.
2. **Admin Registry Self-Grant**: Non-admin user writes `/admins/{uid}` -> **DENY**.
3. **Shadow Field Injection**: Seller creates listing with extra field `isFeatured: true` -> **DENY** (`hasOnly`).
4. **Unverified Admin Spoof**: Token has admin email but `email_verified: false` -> **DENY**.
5. **PII Cross-Read**: Authenticated user B reads `/users/userA/private/info` -> **DENY**.
6. **Forensic Evidence Overwrite/Delete**: Uploader tries to update or delete `/evidenceRecords/{id}` or Storage `forensics/{uid}/...` -> **DENY** (immutable).
7. **Verification Log Tampering**: User tries to alter a `MISMATCH` verdict in `/verificationRecords/{id}` -> **DENY**.
8. **Public QR Spoofing**: User B overwrites `/publicVerifications/{pcbId}` belonging to Seller A -> **DENY**.
9. **Buyer Stock Inflation**: Buyer tries to increase `listings/{id}.quantity` instead of decrementing during settlement -> **DENY**.
10. **Canary Seed Scraping**: Competitor dealer B reads dealer A's `/protectedExports` doc -> **DENY**.
11. **Audit Log Deletion/Mutation**: Any user or admin tries to modify or delete `/auditLogs/{id}` -> **DENY**.
12. **Client Timestamp Forgery**: User creates any record with forged `createdAt` not equal to `request.time` -> **DENY**.
