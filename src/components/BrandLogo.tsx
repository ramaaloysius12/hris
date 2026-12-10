"use client";

import { useState } from "react";
import Image from "next/image";
import { Building2 } from "lucide-react";

interface BrandLogoProps {
  companyName: string;
}

export function BrandLogo({ companyName }: BrandLogoProps) {
  const [error, setError] = useState(false);

  if (error) {
    return (
      <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
        <Building2 className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="flex h-11 w-20 shrink-0 items-center justify-center">
      <Image
        src="/img/logo.png"
        alt={`Logo ${companyName}`}
        width={1182}
        height={568}
        sizes="80px"
        onError={() => setError(true)}
        className="h-auto w-full object-contain"
      />
    </div>
  );
}
