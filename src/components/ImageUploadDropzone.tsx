import React, { useRef, useState } from 'react';
import { AlertCircle, ImagePlus, Loader2, Trash2, UploadCloud } from 'lucide-react';
import {
  deleteListingImageFromStorage,
  MAX_LISTING_IMAGES_COUNT,
  uploadListingPcbImage,
  validateListingImageFile,
} from '../lib/storage';
import type { ListingImage } from '../types/recytrace';

interface PendingUpload {
  tempId: string;
  fileName: string;
  previewUrl: string;
  progress: number;
}

interface ImageUploadDropzoneProps {
  sellerUid: string | null;
  pcbId: string;
  images: ListingImage[];
  onChange: (next: ListingImage[]) => void;
  onPrimaryFileSelected?: (file: File, previewDataUrl: string) => void;
}

export function ImageUploadDropzone({
  sellerUid,
  pcbId,
  images,
  onChange,
  onPrimaryFileSelected,
}: ImageUploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);

    if (!sellerUid) {
      setError('Sign in with a verified Seller account to upload PCB photographs to Firebase Storage.');
      return;
    }

    const availableSlots = MAX_LISTING_IMAGES_COUNT - images.length;
    if (availableSlots <= 0) {
      setError(`Maximum ${MAX_LISTING_IMAGES_COUNT} PCB images per listing.`);
      return;
    }

    const files = Array.from(fileList).slice(0, availableSlots);

    for (const file of files) {
      const validationError = validateListingImageFile(file);
      if (validationError) {
        setError(validationError);
        continue;
      }

      // If caller wants base64 preview for AI optical analysis (kept strictly in React memory, never saved to Firestore!)
      if (onPrimaryFileSelected && images.length === 0) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            onPrimaryFileSelected(file, reader.result);
          }
        };
        reader.readAsDataURL(file);
      }

      const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const previewUrl = URL.createObjectURL(file);
      setPending((prev) => [...prev, { tempId, fileName: file.name, previewUrl, progress: 0 }]);

      try {
        const uploaded = await uploadListingPcbImage({
          sellerUid,
          pcbId,
          file,
          onProgress: (pct) => {
            setPending((prev) =>
              prev.map((p) => (p.tempId === tempId ? { ...p, progress: pct } : p))
            );
          },
        });
        onChange([...images, uploaded]);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : `Failed to upload "${file.name}" to Firebase Storage.`
        );
      } finally {
        URL.revokeObjectURL(previewUrl);
        setPending((prev) => prev.filter((p) => p.tempId !== tempId));
      }
    }

    if (inputRef.current) inputRef.current.value = '';
  };

  const handleRemove = async (img: ListingImage) => {
    setError(null);
    try {
      if (img.publicId) {
          await deleteListingImageFromStorage(img.publicId);
}
    } catch {
      // If object was already deleted, still remove metadata reference
    }
    onChange(images.filter((item) => item.id !== img.id));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-200">
            PCB Photographs (Firebase Storage — Original Uploads)
          </p>
          <p className="text-[11px] text-slate-400">
            JPG, PNG, or WebP up to 8 MB each · Up to {MAX_LISTING_IMAGES_COUNT} photos · Stored in{' '}
            <code className="text-slate-300">listings/{sellerUid ? sellerUid.slice(0, 8) : 'uid'}/{pcbId}/images/</code>
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={images.length >= MAX_LISTING_IMAGES_COUNT}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          Upload Photos
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {images.length === 0 && pending.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-7 px-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 hover:border-amber-500/60 hover:bg-slate-900/60 transition-colors flex flex-col items-center justify-center gap-2 text-center"
        >
          <UploadCloud className="w-6 h-6 text-slate-400" />
          <span className="text-xs font-medium text-slate-200">
            Select real PCB photographs to upload to Firebase Storage
          </span>
          <span className="text-[11px] text-slate-500">
            Uploaded photos are never replaced with sample specimens or stored as Base64 in Firestore
          </span>
        </button>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {images.map((img, idx) => (
            <div
              key={img.id}
              className="relative rounded-lg overflow-hidden border border-slate-800 bg-slate-950 group"
            >
              <img
                src={img.downloadUrl}
                alt={`Uploaded PCB photo ${idx + 1}: ${img.fileName}`}
                referrerPolicy="no-referrer"
                className="w-full h-28 object-cover"
              />
              <div className="px-2 py-1.5 flex items-center justify-between gap-2 bg-slate-950/90 border-t border-slate-800">
                <span className="text-[11px] text-slate-300 truncate">{img.fileName}</span>
                <button
                  type="button"
                  onClick={() => void handleRemove(img)}
                  aria-label={`Remove uploaded image ${img.fileName}`}
                  className="text-slate-400 hover:text-rose-400 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}

          {pending.map((item) => (
            <div
              key={item.tempId}
              className="relative rounded-lg overflow-hidden border border-amber-700/60 bg-slate-950"
            >
              <img
                src={item.previewUrl}
                alt={`Uploading ${item.fileName}`}
                className="w-full h-28 object-cover opacity-50"
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/60 px-3">
                <Loader2 className="w-4 h-4 text-amber-400 animate-spin mb-1.5" />
                <span className="text-xs font-mono text-amber-200 tabular-nums">
                  {item.progress}%
                </span>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
