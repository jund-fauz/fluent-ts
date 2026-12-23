import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

interface Props { command: string; label: string; copy: string; done: string }

/** Kotak perintah pemasangan dengan tombol salin. */
export default function CopyBox({ command, label, copy, done }: Props) {
  const [copied, setCopied] = useState(false);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Tanpa izin clipboard, pengguna masih bisa menyalin teksnya sendiri.
    }
  };
  return (
    <div className="mt-8 flex max-w-md items-center justify-between gap-3 border-2 border-white bg-secondary py-2 pr-2 pl-4 font-mono text-lg text-white">
      <code aria-label={label}><span aria-hidden="true" className="text-accent">$ </span>{command}</code>
      <button
        type="button"
        onClick={onCopy}
        className="inline-flex min-h-11 items-center gap-1.5 bg-accent px-3 font-sans text-base font-extrabold text-secondary hover:bg-white"
      >
        {copied ? <Check className="size-5" aria-hidden="true" /> : <Copy className="size-5" aria-hidden="true" />}
        <span role="status">{copied ? done : copy}</span>
      </button>
    </div>
  );
}
