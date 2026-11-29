import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { brandingContactLine, hasBranding, type ReportBranding } from '@workspace/sync';

import { useColors } from '@/hooks/useColors';

/** The consultant's logo, business name and contact line. */
export function BrandingHeader({ branding }: { branding: ReportBranding | null | undefined }) {
  const colors = useColors();
  if (!hasBranding(branding)) return null;
  const contact = brandingContactLine(branding);
  return (
    <View style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]} testID="report-branding">
      {branding.logo ? (
        <Image source={{ uri: branding.logo }} style={styles.logo} resizeMode="contain" accessibilityLabel="Business logo" />
      ) : null}
      <View style={styles.text}>
        {branding.businessName ? (
          <Text style={[styles.name, { color: colors.foreground }]}>{branding.businessName}</Text>
        ) : null}
        {contact ? (
          <Text style={[styles.contact, { color: colors.mutedForeground }]}>{contact}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  logo: { width: 72, height: 48 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 16, fontFamily: 'Outfit_700Bold', letterSpacing: -0.2 },
  contact: { fontSize: 12, fontFamily: 'Inter_400Regular' },
});
