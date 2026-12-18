import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTaskSnapshot,
} from 'firebase/storage';
import { auth, storage } from './firebase';
import type { ListingImage } from '../types/recytrace';
import { getAuth } from 'firebase/auth';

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


async function uploadListingImageToCloudinary(
  file: File,
  pcbId: string,
  onProgress?: (pct: number) => void
): Promise<{ downloadUrl: string; publicId: string }> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error('Please sign in before uploading images.');
  }

  const idToken = await user.getIdToken();

  const imageBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;

      if (typeof result !== 'string') {
        reject(new Error('Could not read the selected image.'));
        return;
      }

      resolve(result);
    };

    reader.onerror = () => reject(new Error('Failed to read image.'));
    reader.readAsDataURL(file);
  });

  onProgress?.(20);

  const response = await fetch('/api/storage/listing-image', {
    
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      imageBase64,
      mimeType: file.type,
      fileName: file.name,
      pcbId,
    }),
  });

  const responseText = await response.text();

console.log('Forensic upload status:', response.status);
console.log('Forensic upload response:', responseText);

let data;

try {
  data = JSON.parse(responseText);
} catch {
  throw new Error(
    `Server returned invalid response (${response.status}): ${responseText || 'Empty response'}`
  );
}

  if (!response.ok) {
    throw new Error(data.error || 'Cloudinary upload failed.');
  }

  onProgress?.(100);

  return {
    downloadUrl: data.secureUrl,
    publicId: data.publicId,
  };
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

  const { downloadUrl, publicId } = await uploadListingImageToCloudinary(
  params.file,
  params.pcbId,
  params.onProgress
);

  return {
    id: imageId,
    storagePath: publicId,
    downloadUrl,
    publicId,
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

  const auth = getAuth();
  const user = auth.currentUser;

  if (!user || user.uid !== params.uploaderUid) {
    throw new Error('Authentication required for forensic evidence upload.');
  }

  params.onProgress?.(10);

  const fileBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;

      if (typeof result !== 'string') {
        reject(new Error('Could not read evidence file.'));
        return;
      }

      resolve(result.split(',')[1]);
    };

    reader.onerror = () => reject(new Error('Could not read evidence file.'));
    reader.readAsDataURL(params.file);
  });

  params.onProgress?.(40);

  const token = await user.getIdToken();

  const response = await fetch('/api/forensics/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      fileBase64,
      mimeType: params.file.type || 'application/octet-stream',
      fileName: params.file.name,
      pcbId: params.pcbId,
      evidenceId: params.evidenceId,
      sha256Hash: params.sha256Hash,
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Forensic evidence upload failed.');
  }

  if (!data.storagePath) {
    throw new Error('Cloudinary did not return an evidence storage path.');
  }

  params.onProgress?.(100);

  return { storagePath: data.storagePath };
}


export async function deleteListingImageFromStorage(publicId: string): Promise<void> {
  if (!publicId || !publicId.startsWith('recytrace/listings/')) return;

  const user = auth.currentUser;

  if (!user) {
    throw new Error('Please sign in before deleting images.');
  }

  const idToken = await user.getIdToken();

  const response = await fetch('/api/storage/delete-listing-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ publicId }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Image deletion failed.');
  }
}
