import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@workspace/api-client-react';

import { BrandingHeader } from '@/components/report/BrandingHeader';
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { useAuth } from '@/context/AuthContext';
import { useColors } from '@/hooks/useColors';
import {
  EMPTY_PROFILE,
  fetchBusinessProfile,
  pickLogo,
  saveBusinessProfile,
  useBusinessProfile,
  type BusinessProfile,
} from '@/lib/businessProfile';

type TextField = Exclude<keyof BusinessProfile, 'logo'>;

const FIELDS: { key: TextField; label: string; placeholder: string; keyboard?: 'email-address' | 'phone-pad' | 'url' | 'default'; hint?: string }[] = [
  { key: 'businessName', label: 'Business name', placeholder: 'e.g. AgWater Consulting' },
  { key: 'contactName', label: 'Your name', placeholder: 'e.g. Jo Bloggs', hint: 'Also prefills the assessor name on new tests.' },
  { key: 'phone', label: 'Phone', placeholder: '027 123 4567', keyboard: 'phone-pad' },
  { key: 'email', label: 'Email', placeholder: 'jo@example.co.nz', keyboard: 'email-address' },
  { key: 'website', label: 'Website', placeholder: 'www.example.co.nz', keyboard: 'url' },
];

export default function BusinessProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const cached = useBusinessProfile(signedIn);
  const [form, setForm] = useState<BusinessProfile>(cached ?? EMPTY_PROFILE);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const topPad = Platform.OS === 'web' ? 24 : insets.top;
  const bottomPad = Platform.OS === 'web' ? 24 : insets.bottom;

  useEffect(() => {
    if (cached) setForm(cached);
  }, [cached]);

  useEffect(() => {
    if (!signedIn) return;
    fetchBusinessProfile().then(setForm).catch(() => {});
  }, [signedIn]);

  const update = (key: TextField, value: string) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value || null }));
  };

  const onPick = async () => {
    setPicking(true);
    setError(null);
    try {
      const logo = await pickLogo();
      if (logo) {
        setSaved(false);
        setForm((f) => ({ ...f, logo }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't use that image.");
    } finally {
      setPicking(false);
    }
  };

  const onSave = async () => {
    setSaving(true);
    setError(null);
    try {
      setForm(await saveBusinessProfile(form));
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        setError((err.data as { error?: string } | null)?.error ?? "Couldn't save those details.");
      } else if (err instanceof ApiError && err.status === 401) {
        setError('Your session has expired. Sign in again to save.');
      } else {
        setError("Couldn't save right now. Check your connection and try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))}
          style={[styles.iconBtn, { backgroundColor: colors.muted }]}
          activeOpacity={0.7}
          testID="business-profile-back"
        >
          <Feather name="arrow-left" size={18} color={colors.foreground} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>Business profile</Text>
        <View style={styles.iconBtn} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.lead, { color: colors.mutedForeground }]}>
            These details appear at the top of every report you produce and on links you share with farmers.
          </Text>

          {status !== 'loading' && !signedIn && (
            <View style={[styles.notice, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.noticeTitle, { color: colors.foreground }]}>Sign in to save your branding</Text>
              <Text style={[styles.lead, { color: colors.mutedForeground }]}>
                Your business profile is stored on your account so it follows you across devices.
              </Text>
            </View>
          )}

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.label, { color: colors.foreground }]}>Logo</Text>
            <View style={styles.logoRow}>
              <View style={[styles.logoBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                {form.logo ? (
                  <Image source={{ uri: form.logo }} style={styles.logo} resizeMode="contain" />
                ) : (
                  <Feather name="image" size={22} color={colors.mutedForeground} />
                )}
              </View>
              <View style={styles.logoActions}>
                <AppButton
                  label={picking ? 'Opening…' : form.logo ? 'Change logo' : 'Choose logo'}
                  variant="outline"
                  size="sm"
                  onPress={() => void onPick()}
                  disabled={picking}
                  testID="pick-logo"
                />
                {form.logo ? (
                  <TouchableOpacity
                    onPress={() => { setSaved(false); setForm((f) => ({ ...f, logo: null })); }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.remove, { color: colors.mutedForeground }]}>Remove</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>

          {FIELDS.map((field) => (
            <FormField
              key={field.key}
              label={field.label}
              hint={field.hint}
              value={form[field.key] ?? ''}
              placeholder={field.placeholder}
              keyboardType={field.keyboard ?? 'default'}
              autoCapitalize={field.key === 'email' || field.key === 'website' ? 'none' : 'words'}
              onChangeText={(value) => update(field.key, value)}
              testID={`bp-${field.key}`}
            />
          ))}

          <View style={styles.preview}>
            <Text style={[styles.previewLabel, { color: colors.mutedForeground }]}>PREVIEW</Text>
            <BrandingHeader branding={form} />
            {!form.businessName && !form.logo && !form.contactName ? (
              <Text style={[styles.lead, { color: colors.mutedForeground }]}>Add a name or logo to see it here.</Text>
            ) : null}
          </View>

          {error ? <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text> : null}

          <AppButton
            label={saving ? 'Saving…' : saved ? 'Saved' : 'Save'}
            onPress={() => void onSave()}
            disabled={saving || !signedIn}
            loading={saving}
            testID="save-profile"
          />
          {saving ? <ActivityIndicator color={colors.primary} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontFamily: 'Outfit_700Bold', letterSpacing: -0.3 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 20, gap: 14 },
  lead: { fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 20 },
  notice: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 6 },
  noticeTitle: { fontSize: 16, fontFamily: 'Outfit_700Bold' },
  card: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 10 },
  label: { fontSize: 14, fontFamily: 'Inter_500Medium' },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  logoBox: {
    width: 140,
    height: 72,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logo: { width: 132, height: 64 },
  logoActions: { gap: 8, alignItems: 'flex-start' },
  remove: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  preview: { gap: 8 },
  previewLabel: { fontSize: 11, fontFamily: 'Inter_600SemiBold', letterSpacing: 0.6 },
  error: { fontSize: 13, fontFamily: 'Inter_500Medium' },
});
