import { useEffect, useState } from 'react';
import { getBusinessProfile, setBusinessProfile } from '@workspace/api-client-react';
import { EMPTY_BRANDING, type ReportBranding } from '@workspace/sync';
import { useAuth } from '@workspace/replit-auth-web';

/** A consultant's business details printed on their reports. */
export type BusinessProfile = ReportBranding;

export { EMPTY_BRANDING as EMPTY_PROFILE };

const STORAGE_KEY = 'irrigbucket-business-profile';
/** Matches the server's limit (lib/businessProfile.ts in the API). */
export const MAX_LOGO_CHARS = 200_000;

const listeners = new Set<(profile: BusinessProfile | null) => void>();

function broadcast(profile: BusinessProfile | null): void {
  for (const listener of listeners) listener(profile);
}

/** The last profile fetched for this browser, so reports brand offline too. */
export function readCachedProfile(): BusinessProfile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BusinessProfile>;
    return { ...EMPTY_BRANDING, ...parsed };
  } catch {
    return null;
  }
}

export function cacheProfile(profile: BusinessProfile | null): void {
  try {
    if (profile) localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage unavailable
  }
  broadcast(profile);
}

let inflight: Promise<BusinessProfile> | null = null;

export function fetchBusinessProfile(): Promise<BusinessProfile> {
  inflight ??= getBusinessProfile({ credentials: 'include' })
    .then((res) => {
      cacheProfile(res.profile);
      return res.profile;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function saveBusinessProfile(profile: BusinessProfile): Promise<BusinessProfile> {
  const res = await setBusinessProfile(profile, { credentials: 'include' });
  cacheProfile(res.profile);
  return res.profile;
}

/**
 * The signed-in user's business profile: served from cache immediately and
 * refreshed from the server when logged in. Null until anything is known.
 */
export function useBusinessProfile(): BusinessProfile | null {
  const { isAuthenticated } = useAuth();
  const [profile, setProfile] = useState<BusinessProfile | null>(() => readCachedProfile());

  useEffect(() => {
    listeners.add(setProfile);
    return () => {
      listeners.delete(setProfile);
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchBusinessProfile().catch(() => {
      // offline or signed out — keep whatever is cached
    });
  }, [isAuthenticated]);

  return profile;
}

const MAX_LOGO_WIDTH = 480;
const MAX_LOGO_HEIGHT = 200;

/**
 * Shrink a chosen image to a small inline data URL that fits the server's
 * limit. PNG keeps transparency; falls back to JPEG for photo-like logos.
 */
export async function resizeLogo(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/.test(file.type)) {
    throw new Error('Please choose an image file (PNG or JPEG).');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file couldn't be read as an image."));
      el.src = url;
    });
    const scale = Math.min(1, MAX_LOGO_WIDTH / img.naturalWidth, MAX_LOGO_HEIGHT / img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error("This browser can't resize images.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const png = canvas.toDataURL('image/png');
    if (png.length <= MAX_LOGO_CHARS) return png;
    for (const quality of [0.85, 0.7, 0.5]) {
      const jpeg = canvas.toDataURL('image/jpeg', quality);
      if (jpeg.length <= MAX_LOGO_CHARS) return jpeg;
    }
    throw new Error('That image is too detailed to shrink — try a simpler logo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
