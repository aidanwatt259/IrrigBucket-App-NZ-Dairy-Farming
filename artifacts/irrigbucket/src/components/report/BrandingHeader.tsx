import { brandingContactLine, hasBranding, type ReportBranding } from '@workspace/sync';

interface BrandingHeaderProps {
  branding: ReportBranding | null | undefined;
  className?: string;
}

/** The consultant's logo, business name and contact line at the top of a report. */
export function BrandingHeader({ branding, className = '' }: BrandingHeaderProps) {
  if (!hasBranding(branding)) return null;
  const contact = brandingContactLine(branding);
  return (
    <div className={`flex items-center gap-4 ${className}`} data-testid="report-branding">
      {branding.logo && (
        <img
          src={branding.logo}
          alt={branding.businessName ? `${branding.businessName} logo` : 'Business logo'}
          className="h-14 max-w-[180px] object-contain object-left"
        />
      )}
      <div className="min-w-0">
        {branding.businessName && (
          <p className="text-lg font-bold text-slate-900 leading-tight">{branding.businessName}</p>
        )}
        {contact && <p className="text-xs text-slate-500 mt-0.5 break-words">{contact}</p>}
      </div>
    </div>
  );
}
