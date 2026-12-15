import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTaskSnapshot,
} from 'firebase/storage';
import { storage } from './firebase';
import type { ListingImage } from '../types/recytrace';

export const ALLOWED_LISTING_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_FORENSIC_EVIDENCE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export const MAX_LISTING_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_FORENSIC_FILE_BYTES = 12 * 1024 * 1024; // 12 MB
export const MAX_LISTING_IMAGES_COUNT = 6;

export function sanitizeStorageFileName(fileName: string): string {
  const trimmed = fileName.trim().slice(0, 120) || 'pcb_upload.jpg';
  return trimmed.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function validateListingImageFile(file: File): string | null {
  if (!ALLOWED_LISTING_IMAGE_TYPES.has(file.type)) {
    return `Unsupported file type "${file.type || 'unknown'}". Upload JPG, PNG, or WebP PCB photos.`;
  }
  if (file.size <= 0) {
    return 'Selected image file is empty.';
  }
  if (file.size > MAX_LISTING_IMAGE_BYTES) {
    return `Image "${file.name}" exceeds the 8 MB upload limit.`;
  }
  return null;
}

export function validateForensicEvidenceFile(file: File): string | null {
  if (!ALLOWED_FORENSIC_EVIDENCE_TYPES.has(file.type)) {
    return `Unsupported forensic evidence type "${file.type || 'unknown'}". Upload JPG, PNG, WebP, or PDF.`;
  }
  if (file.size <= 0) {
    return 'Selected evidence file is empty.';
  }
  if (file.size > MAX_FORENSIC_FILE_BYTES) {
    return `File "${file.name}" exceeds the 12 MB evidence upload limit.`;
  }
  return null;
}

export function uploadFileWithProgress(
  storagePath: string,
  file: File,
  customMetadata: Record<string, string>,
  onProgress?: (pct: number) => void
): Promise<{ storagePath: string; downloadUrl: string }> {
  return new Promise((resolve, reject) => {
    const fileRef = ref(storage, storagePath);
    const task = uploadBytesResumable(fileRef, file, {
      contentType: file.type || 'application/octet-stream',
      customMetadata,
    });

    task.on(
      'state_changed',
      (snapshot: UploadTaskSnapshot) => {
        if (snapshot.totalBytes > 0 && onProgress) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress(pct);
        }
      },
      (error) => {
        const code = (error as { code?: string }).code || '';
        if (code === 'storage/unauthorized') {
          reject(
            new Error(
              'Firebase Storage rejected the upload (unauthorized). Verify you are signed in with a verified email and that storage.rules are deployed.'
            )
          );
          return;
        }
        if (code === 'storage/bucket-not-found' || code === 'storage/unknown') {
          reject(
            new Error(
              'Firebase Storage bucket is unavailable. Ensure Firebase Storage is enabled in your Firebase Console.'
            )
          );
          return;
        }
        reject(error);
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          resolve({ storagePath, downloadUrl });
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

export async function uploadListingPcbImage(params: {
  sellerUid: string;
  pcbId: string;
  file: File;
  onProgress?: (pct: number) => void;
}): Promise<ListingImage> {
  const validationError = validateListingImageFile(params.file);
  if (validationError) throw new Error(validationError);

  const safeName = sanitizeStorageFileName(params.file.name);
  const imageId = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const storagePath = `listings/${params.sellerUid}/${params.pcbId}/images/${imageId}_${safeName}`;

  const { downloadUrl } = await uploadFileWithProgress(
    storagePath,
    params.file,
    {
      sellerUid: params.sellerUid,
      pcbId: params.pcbId,
      purpose: 'listing_preview',
    },
    params.onProgress
  );

  return {
    id: imageId,
    storagePath,
    downloadUrl,
    fileName: safeName,
    contentType: params.file.type,
    sizeBytes: params.file.size,
    uploadedAt: new Date().toISOString(),
  };
}

export async function uploadForensicEvidenceFile(params: {
  uploaderUid: string;
  pcbId: string;
  evidenceId: string;
  file: File;
  sha256Hash: string;
  onProgress?: (pct: number) => void;
}): Promise<{ storagePath: string }> {
  const validationError = validateForensicEvidenceFile(params.file);
  if (validationError) throw new Error(validationError);

  const safeName = sanitizeStorageFileName(params.file.name);
  const storagePath = `forensics/${params.uploaderUid}/${params.pcbId}/${params.evidenceId}_${safeName}`;

  // Store original unaltered bytes; do NOT expose public downloadUrl in public records
  await uploadFileWithProgress(
    storagePath,
    params.file,
    {
      uploaderUid: params.uploaderUid,
      pcbId: params.pcbId,
      evidenceId: params.evidenceId,
      sha256Hash: params.sha256Hash,
      purpose: 'forensic_original_evidence',
    },
    params.onProgress
  );

  return { storagePath };
}

export async function deleteListingImageFromStorage(storagePath: string): Promise<void> {
  if (!storagePath || !storagePath.startsWith('listings/')) return;
  const fileRef = ref(storage, storagePath);
  await deleteObject(fileRef);
}
