import React, { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { ApiError, createFarmClaimCode, deleteFarmClaimCode } from '@workspace/api-client-react';

import { AppButton } from '@/components/ui/AppButton';
import { useColors } from '@/hooks/useColors';

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.data as { error?: string; code?: string } | null;
    if (body?.code === 'CLAIM_NOT_SET_UP') return "Farm joining isn't switched on for this server yet.";
    if (body?.error) return body.error;
  }
  return 'Could not create a join code. Check your connection.';
}

function grouped(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** The code a farmer enters to join this farm. */
export function FarmInvite({ farmId }: { farmId: string }) {
  const colors = useColors();
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(rotate = false) {
    setBusy(true);
    setError(null);
    try {
      const next = await createFarmClaimCode(farmId, rotate ? { rotate: true } : {});
      setCode(next.code);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load(false);
  }, [farmId]);

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]} testID="farm-invite">
      <Text style={[styles.title, { color: colors.foreground }]}>Invite the farmer</Text>
      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        They create a farmer account and enter this code. They see this farm and the reports you have shared. You keep the farm.
      </Text>
      {error && <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>}
      {code ? (
        <>
          <Text style={[styles.code, { color: colors.foreground }]} testID="claim-code">{grouped(code)}</Text>
          <View style={styles.row}>
            <AppButton
              label={copied ? 'Shared' : 'Share code'}
              variant="outline"
              size="sm"
              onPress={() => {
                void Share.share({ message: `Join my farm on IrrigBucket with code ${grouped(code)}` }).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                });
              }}
              style={{ flex: 1 }}
            />
            <AppButton label="New code" variant="ghost" size="sm" loading={busy} onPress={() => void load(true)} style={{ flex: 1 }} />
          </View>
          <AppButton
            label="Stop this code"
            variant="ghost"
            size="sm"
            onPress={() => {
              setBusy(true);
              void deleteFarmClaimCode(farmId)
                .then(() => setCode(null))
                .catch((err) => setError(messageFor(err)))
                .finally(() => setBusy(false));
            }}
          />
        </>
      ) : (
        <AppButton label="Create a join code" loading={busy} onPress={() => void load(false)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  title: { fontSize: 18, fontFamily: 'Outfit_700Bold' },
  hint: { fontSize: 14, lineHeight: 20, fontFamily: 'Inter_400Regular' },
  code: { fontSize: 32, letterSpacing: 4, fontFamily: 'Outfit_700Bold', textAlign: 'center' },
  row: { flexDirection: 'row', gap: 8 },
  error: { fontSize: 13, fontFamily: 'Inter_500Medium' },
});
