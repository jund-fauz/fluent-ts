/** Logo sederhana: kotak biru dengan huruf F kuning (warna palet A). */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="12" fill="#3178C6" />
      <path d="M20 14h24v8H29v7h12v8H29v13h-9z" fill="#F7DF1E" />
    </svg>
  );
}
