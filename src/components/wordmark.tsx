export function Wordmark({ className = "" }: { className?: string }) {
  // ponytail: text + leaf mark until the logo file is supplied; swap for the real logo image when available
  return (
    <span className={`inline-flex items-start gap-0.5 font-script text-brand ${className}`}>
      Birch
      <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-[0.2em] h-[0.45em] w-[0.45em] text-gold" fill="currentColor">
        <path d="M21 3C11 3 4 8.5 4 16c0 1.4.3 2.7.8 3.8C6.6 15.7 10 12.4 15 10.5c-3.3 2.3-6 5.5-7.6 9.7 1.2.5 2.4.8 3.6.8 6 0 10-6 10-18z" />
      </svg>
    </span>
  );
}
