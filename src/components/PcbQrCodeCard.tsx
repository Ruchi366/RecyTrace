import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, QrCode } from 'lucide-react';

interface PcbQrCodeCardProps {
  pcbId: string;
  title?: string;
  onOpenVerify?: (pcbId: string) => void;
  compact?: boolean;
}

export function PcbQrCodeCard({
  pcbId,
  title,
  onOpenVerify,
  compact = false,
}: PcbQrCodeCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?verify=${encodeURIComponent(pcbId)}`
      : `/?verify=${encodeURIComponent(pcbId)}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verifyUrl, {
      width: compact ? 140 : 200,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#f8fafc',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [verifyUrl, compact]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `RecyTrace_QR_${pcbId}.png`;
    link.click();
  };

  return (
    <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 flex flex-col sm:flex-row items-center gap-4">
      <div className="bg-slate-50 p-2 rounded-lg shrink-0">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`QR verification code for ${pcbId}`}
            className={compact ? 'w-24 h-24' : 'w-32 h-32'}
          />
        ) : (
          <div
            className={`${
              compact ? 'w-24 h-24' : 'w-32 h-32'
            } flex items-center justify-center text-slate-400`}
          >
            <QrCode className="w-8 h-8" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
        <div>
          <p className="text-[11px] font-medium text-slate-400">PCB Authentication QR Record</p>
          <p className="text-sm font-mono font-semibold text-amber-300 break-all">{pcbId}</p>
          {title && <p className="text-xs text-slate-300 truncate mt-0.5">{title}</p>}
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed">
          Scan to inspect approved board metadata, evidence hash registration status, and verification history without exposing seller PII or private evidence files.
        </p>

        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
          <button
            type="button"
            onClick={handleDownload}
            disabled={!qrDataUrl}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200 hover:bg-slate-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download QR
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Link Copied' : 'Copy Link'}
          </button>
          {onOpenVerify && (
            <button
              type="button"
              onClick={() => onOpenVerify(pcbId)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/50 text-xs text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Public Page
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
