import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeBox({ value, size = 180, label = 'QR Code WhatsApp Admin' }: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    if (!value) {
      setDataUrl('');
      return;
    }

    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div
      className="mx-auto bg-white p-3 rounded-2xl shadow-lg flex flex-col items-center justify-center"
      style={{ width: size }}
    >
      {failed ? (
        <div className="w-full aspect-square flex items-center justify-center text-xs text-slate-600 text-center px-2">
          QR tidak dapat dibuat
        </div>
      ) : dataUrl ? (
        <img
          src={dataUrl}
          alt={label}
          className="w-full aspect-square block rounded-md"
        />
      ) : (
        <div className="w-full aspect-square bg-slate-100 rounded-md animate-pulse" />
      )}
    </div>
  );
}
