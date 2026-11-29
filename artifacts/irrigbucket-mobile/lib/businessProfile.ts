import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { getBusinessProfile, setBusinessProfile } from '@workspace/api-client-react';
import { EMPTY_BRANDING, type ReportBranding } from '@workspace/sync';

export type BusinessProfile = ReportBranding;

export { EMPTY_BRANDING as EMPTY_PROFILE };

const STORAGE_KEY = 'irrigbucket_business_profile';
const MAX_LOGO_CHARS = 200_000;

const listeners = new Set<(profile: BusinessProfile | null) => void>();
let current: BusinessProfile | null = null;
let loaded: Promise<BusinessProfile | null> | null = null;

function broadcast(profile: BusinessProfile | null): void {
  current = profile;
  for (const listener of listeners) listener(profile);
}

export function getCachedProfile(): BusinessProfile | null {
  return current;
}

export function loadCachedProfile(): Promise<BusinessProfile | null> {
  loaded ??= AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<BusinessProfile>;
      broadcast({ ...EMPTY_BRANDING, ...parsed });
      return current;
    })
    .catch(() => null);
  return loaded;
}

async function persist(profile: BusinessProfile | null): Promise<void> {
  if (profile) await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  else await AsyncStorage.removeItem(STORAGE_KEY);
  broadcast(profile);
}

export function clearCachedProfile(): void {
  loaded = Promise.resolve(null);
  void persist(null);
}

let inflight: Promise<BusinessProfile> | null = null;

export function fetchBusinessProfile(): Promise<BusinessProfile> {
  inflight ??= getBusinessProfile()
    .then((res) => {
      void persist(res.profile);
      return res.profile;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function saveBusinessProfile(profile: BusinessProfile): Promise<BusinessProfile> {
  const res = await setBusinessProfile(profile);
  await persist(res.profile);
  return res.profile;
}

/** Cached immediately, refreshed from the server when the user is signed in. */
export function useBusinessProfile(signedIn: boolean): BusinessProfile | null {
  const [profile, setProfile] = useState<BusinessProfile | null>(current);

  useEffect(() => {
    listeners.add(setProfile);
    let cancelled = false;
    loadCachedProfile().then((p) => {
      if (!cancelled) setProfile(p);
    });
    return () => {
      cancelled = true;
      listeners.delete(setProfile);
    };
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    fetchBusinessProfile().catch(() => {});
  }, [signedIn]);

  return profile;
}

/** Pick a logo from the photo library and return a small data URL, or null if cancelled. */
export async function pickLogo(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Allow photo access to choose a logo.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.6,
    base64: true,
    exif: false,
  });
  if (result.canceled || !result.assets[0]?.base64) return null;
  const asset = result.assets[0];
  const mime =
    asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg';
  const data = `data:${mime};base64,${asset.base64}`;
  if (data.length > MAX_LOGO_CHARS) {
    throw new Error('That image is too large. Please choose a smaller logo (under 150 KB).');
  }
  return data;
}
