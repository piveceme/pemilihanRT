import { useState } from 'react';
import { User } from 'lucide-react';

interface CandidateImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export function CandidateImage({ src, alt, className = '' }: CandidateImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EEF2EF] text-[#52605A] ${className}`}
        role="img"
        aria-label={alt}
      >
        <User className="w-10 h-10 stroke-[1.5] text-[#0F766E]/60 mb-1.5" />
        <span className="text-xs font-medium px-3 text-center line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
