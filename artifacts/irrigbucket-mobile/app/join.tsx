import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, claimFarm } from '@workspace/api-client-react';

import { AppButton } from '@/components/ui/AppButton';
import { useAuth } from '@/context/AuthContext';
import { useColors } from '@/hooks/useColors';
import { requestFarmSync, requestReportPull } from '@/lib/sync/syncEngine';

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.data as { error?: string; code?: string } | null;
    if (body?.code === 'CLAIM_NOT_SET_UP') return "Farm joining isn't switched on for this server yet.";
    if (body?.error) return body.error;
  }
  return 'Could not join that farm. Check the code and your connection.';
}

export default function JoinFarmScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { status, accountType } = useAuth();
  const [code, setCode] = useState(typeof params.code === 'string' ? params.code : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinedName, setJoinedName] = useState<string | null>(null);
  const topPad = Platform.OS === 'web' ? 24 : insets.top;

  async function submit() {
    if (status !== 'signedIn') {
      router.push('/account');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await claimFarm({ code });
      await requestFarmSync();
      void requestReportPull();
      setJoinedName(result.farm.name);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: topPad + 12 }]}>
      <View style={styles.header}>
        <AppButton label="Back" variant="ghost" size="sm" onPress={() => router.back()} />
      </View>
      <Text style={[styles.title, { color: colors.foreground }]}>Join a farm</Text>
      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        Enter the code from your consultant. You will see that farm and the reports they have shared with you.
      </Text>
      {joinedName ? (
        <>
          <Text style={[styles.joined, { color: colors.foreground }]}>You have joined {joinedName}.</Text>
          <AppButton label="Continue" onPress={() => router.replace('/')} />
        </>
      ) : (
        <>
          <TextInput
            value={code}
            onChangeText={(value) => setCode(value.toUpperCase())}
            autoCapitalize="characters"
            placeholder="ABCD-EFGH"
            placeholderTextColor={colors.mutedForeground}
            testID="claim-code-input"
            style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]}
          />
          {accountType === 'consultant' && (
            <Text style={[styles.hint, { color: colors.mutedForeground }]}>
              This account is a consultant. Switch it to Farmer on the Account screen, then enter the code.
            </Text>
          )}
          {error && <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>}
          <AppButton
            label={status === 'signedIn' ? 'Join farm' : 'Sign in to join'}
            loading={busy}
            disabled={code.trim().length < 8}
            onPress={() => void submit()}
            testID="claim-submit"
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, gap: 14 },
  header: { alignItems: 'flex-start' },
  title: { fontSize: 28, fontFamily: 'Outfit_700Bold' },
  hint: { fontSize: 15, lineHeight: 22, fontFamily: 'Inter_400Regular' },
  joined: { fontSize: 16, fontFamily: 'Inter_600SemiBold' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    textAlign: 'center',
    fontSize: 24,
    letterSpacing: 3,
    fontFamily: 'Outfit_700Bold',
  },
  error: { fontSize: 13, fontFamily: 'Inter_500Medium', textAlign: 'center' },
});
