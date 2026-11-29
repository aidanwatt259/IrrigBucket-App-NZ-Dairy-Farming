import { Feather } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity } from 'react-native';

import { useColors } from '@/hooks/useColors';
import {
  describeShareError,
  loadShare,
  sendShareLink,
  shareMessage,
  shareReport,
  stopSharing,
  type ShareLink,
} from '@/lib/reportShare';

interface ShareReportButtonProps {
  reportId: string;
  farmName?: string | null;
  businessName?: string | null;
  label?: string;
}

/** Create or re-send the public link for one saved report. */
export function ShareReportButton({
  reportId,
  farmName,
  businessName,
  label = 'Share with farmer',
}: ShareReportButtonProps) {
  const colors = useColors();
  const [share, setShare] = useState<ShareLink | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadShare(reportId)
      .then((s) => { if (!cancelled) setShare(s); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [reportId]);

  const fail = (err: unknown) => Alert.alert('Sharing', describeShareError(err));

  const createAndSend = async () => {
    setBusy(true);
    try {
      const next = share ?? (await shareReport(reportId));
      setShare(next);
      await sendShareLink(next, shareMessage(farmName, businessName));
    } catch (err) {
      if ((err as { message?: string })?.message !== 'User did not share') fail(err);
    } finally {
      setBusy(false);
    }
  };

  const manage = () => {
    Alert.alert('This report is shared', 'Anyone with the link can view it.', [
      { text: 'Send link…', onPress: () => void createAndSend() },
      {
        text: 'Stop sharing',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Stop sharing?', 'The link will stop working immediately.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Stop sharing',
              style: 'destructive',
              onPress: () => {
                setBusy(true);
                stopSharing(reportId)
                  .then(() => setShare(null))
                  .catch(fail)
                  .finally(() => setBusy(false));
              },
            },
          ]);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <TouchableOpacity
      onPress={() => (share ? manage() : void createAndSend())}
      disabled={busy}
      activeOpacity={0.8}
      testID="share-report"
      style={[styles.btn, { borderColor: colors.border, backgroundColor: colors.card, opacity: busy ? 0.6 : 1 }]}
    >
      {busy ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          <Feather name="share-2" size={16} color={colors.primary} />
          <Text style={[styles.label, { color: colors.foreground }]}>
            {share ? 'Shared · manage link' : label}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  label: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
});
