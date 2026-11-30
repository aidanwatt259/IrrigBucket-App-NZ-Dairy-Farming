import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Linking, StyleSheet, Text, TouchableOpacity } from "react-native";
import { getBillingStatus, type BillingStatus } from "@workspace/api-client-react";

import { useColors } from "@/hooks/useColors";

/**
 * Shown only once the paywall is switched on and this report is still locked.
 * Checkout happens on the website. During the beta this renders nothing.
 */
export function ReportUnlockNote({ reportId }: { reportId: string }) {
  const colors = useColors();
  const [status, setStatus] = useState<BillingStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    getBillingStatus({ reportId })
      .then((next) => { if (!cancelled) setStatus(next); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [reportId]);

  if (!status?.paywallEnforced || status.hasAccess) return null;
  const domain = process.env.EXPO_PUBLIC_DOMAIN;
  if (!domain) return null;
  const url = `https://${domain}/subscribe?reportId=${encodeURIComponent(reportId)}&returnTo=${encodeURIComponent("/")}`;

  return (
    <TouchableOpacity
      onPress={() => void Linking.openURL(url)}
      activeOpacity={0.8}
      testID="unlock-report"
      style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <Feather name="lock" size={16} color={colors.primary} />
      <Text style={[styles.text, { color: colors.foreground }]}>Unlock the full report on the web</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  text: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
