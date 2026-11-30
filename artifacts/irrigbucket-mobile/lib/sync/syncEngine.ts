import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';

import {
  isTransientApiError,
  isServerWakingError,
} from '@workspace/api-client-react';
import { SyncEngine } from '@workspace/sync';
import type { FarmIdRemap, SyncReport, SyncStatus } from '@workspace/sync';

import { calculateTestResults } from '@/lib/calculations';
import type { SavedReport } from '@/context/WizardContext';

import { createSqliteAdapter } from './sqliteAdapter';
import type { SqliteAdapter } from './sqliteAdapter';
import { createTransport } from './transport';
import { DEVICE_SCOPE, farmDirectory, setFarmRemapHandler } from './farmDirectory';

const LEGACY_WIZARD_KEY = 'irrigbucket_wizard_state';
const MIGRATED_FLAG = 'irrigbucket_sqlite_migrated';

let engine: SyncEngine<SavedReport> | null = null;
let adapter: SqliteAdapter<SavedReport> | null = null;
let initPromise: Promise<void> | null = null;

let currentStatus: SyncStatus = { state: 'offline', pending: 0, lastError: null };
const statusListeners = new Set<(status: SyncStatus) => void>();
const reportsChangedListeners = new Set<() => void>();

/**
 * Whether an authenticated session is active. While false the engine is held
 * offline regardless of connectivity, so the outbox accumulates locally.
 */
let authed = false;
/** Latest known connectivity, so an auth change can re-derive the online state. */
let lastConnected = false;

/** Whether an authenticated session is currently active. */
export function isAuthed(): boolean {
  return authed;
}

function genId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Translate a domain {@link SavedReport} into the engine's {@link SyncReport}. */
function mapSavedToSync(saved: SavedReport): SyncReport<SavedReport> {
  const results = calculateTestResults(
    saved.volumes,
    saved.systemParams.diameter,
    saved.systemParams.targetDepth,
    saved.sections,
  );
  return {
    id: saved.id,
    clientUpdatedAt: saved.savedAt,
    deletedAt: null,
    irrigatorType: saved.irrigatorType ?? null,
    farmName: saved.operationData?.farmName ?? null,
    assessorName: saved.operationData?.assessorName ?? null,
    testDate: saved.testDate || null,
    duPercent: results ? (results.du * 100).toFixed(1) : null,
    duStatus: results ? results.duStatus : null,
    reportData: saved,
    userId: null,
    createdAt: null,
    updatedAt: null,
    syncedAt: null,
  };
}

/**
 * True while the server keeps answering "still starting up" (503 DB_NOT_READY)
 * and we are quietly retrying. Stamped onto every status fanned out so the UI
 * can show a friendly hint instead of a generic error; cleared once a pull or
 * push succeeds.
 */
let serverWaking = false;

function setServerWaking(waking: boolean): void {
  if (serverWaking === waking) return;
  serverWaking = waking;
  emit(currentStatus);
}

function emit(status: SyncStatus): void {
  // A clean status can come from an empty outbox or a connectivity change,
  // not a server round-trip. Only explicit successful operations clear the hint.
  currentStatus = { ...status, serverWaking };
  statusListeners.forEach((listener) => listener(currentStatus));
  // A status change frequently coincides with the local report set changing
  // (a push completed, a pull adopted rows); nudge subscribers to re-read.
  notifyReportsChanged();
}

function notifyReportsChanged(): void {
  reportsChangedListeners.forEach((listener) => listener());
}

/**
 * Subscribe to "the local report set may have changed" notifications (emitted
 * after syncs, pulls, and rekeys). Returns an unsubscribe function.
 */
export function subscribeReportsChanged(listener: () => void): () => void {
  reportsChangedListeners.add(listener);
  return () => {
    reportsChangedListeners.delete(listener);
  };
}

/** Push the derived online state (connectivity AND auth) into the engine. */
function applyOnline(): void {
  if (!engine) return;
  engine.setOnline(lastConnected && authed);
}

// A 503 from the server (e.g. DB_NOT_READY while its database is still waking
// up) is transient, so retry the pull with capped backoff instead of silently
// giving up until the next online edge.
const PULL_MAX_ATTEMPTS = 6;
const PULL_BASE_BACKOFF_MS = 2000;
const PULL_MAX_BACKOFF_MS = 30_000;

let pullInFlight = false;

/** Pull authoritative server state when both connected and authed. */
async function pullIfPossible(): Promise<void> {
  if (!engine || !authed || !lastConnected) return;
  if (pullInFlight) return;
  pullInFlight = true;
  try {
    for (let attempt = 1; attempt <= PULL_MAX_ATTEMPTS; attempt++) {
      // Re-check the gates before every attempt — auth or connectivity may
      // have changed while we were backing off.
      if (!engine || !authed || !lastConnected) return;
      try {
        await engine.reconcilePull();
        setServerWaking(false);
        notifyReportsChanged();
        return;
      } catch (err) {
        if (isServerWakingError(err)) {
          // The server said "still starting up" — surface a friendly hint
          // while we keep retrying in the background.
          setServerWaking(true);
        }
        const retryable =
          isTransientApiError(err) && attempt < PULL_MAX_ATTEMPTS;
        // Non-transient or exhausted: the next online edge retries.
        if (!retryable) return;
        const backoffMs = Math.min(
          PULL_BASE_BACKOFF_MS * 2 ** (attempt - 1),
          PULL_MAX_BACKOFF_MS,
        );
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  } finally {
    pullInFlight = false;
  }
}

/** React to a connectivity change, pulling on a fresh offline→online edge. */
function handleConnectivity(connected: boolean): void {
  const wasConnected = lastConnected;
  lastConnected = connected;
  applyOnline();
  if (connected && !wasConnected && authed) {
    void pullIfPossible();
    void requestFarmSync();
  }
}

// ---------------------------------------------------------------------------
// Farms & irrigators — synced alongside reports once signed in.
// ---------------------------------------------------------------------------

/** Push local farm/irrigator edits (and pull) when signed in and connected. */
export async function requestFarmSync(): Promise<void> {
  if (!engine || !adapter || !authed || !lastConnected) return;
  await farmDirectory.sync();
  // Backfill only after a pull, so farms the server already has are matched
  // by name rather than duplicated.
  if (farmDirectory.getSnapshot().pulledAt && !farmDirectory.getSnapshot().backfilled) {
    const reports = (await adapter.listReports())
      .map((r) => r.reportData)
      .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
    await farmDirectory.backfill(
      reports.map((r) => ({
        farmName: r.operationData?.farmName,
        irrigatorName: r.operationData?.irrigatorName,
        irrigatorType: r.irrigatorType,
        details: { ...r.systemParams },
      })),
    );
  }
}

/** Re-save local reports whose farm/irrigator was merged into a server record. */
setFarmRemapHandler(async (remap: FarmIdRemap) => {
  if (!engine || !adapter) return;
  for (const report of await adapter.listReports()) {
    const op = report.reportData.operationData ?? {};
    const farmId = op.farmId && remap.farms.get(op.farmId);
    const irrigatorId = op.irrigatorId && remap.irrigators.get(op.irrigatorId);
    if (!farmId && !irrigatorId) continue;
    await engine.enqueueUpsert({
      ...report,
      reportData: {
        ...report.reportData,
        operationData: {
          ...op,
          ...(farmId ? { farmId } : {}),
          ...(irrigatorId ? { irrigatorId } : {}),
        },
      },
      clientUpdatedAt: new Date().toISOString(),
    });
  }
  notifyReportsChanged();
});

/**
 * One-time migration of the legacy AsyncStorage JSON blob into the durable
 * store. Each saved report is enqueued as an upsert (it stays queued because
 * sync is gated off). The old blob is intentionally left in place as a backup;
 * a flag prevents re-running the migration.
 */
async function runMigration(): Promise<void> {
  if (!engine || !adapter) return;
  const done = await AsyncStorage.getItem(MIGRATED_FLAG);
  if (done === '1') return;

  const raw = await AsyncStorage.getItem(LEGACY_WIZARD_KEY);
  if (raw) {
    let reports: SavedReport[] = [];
    try {
      const parsed = JSON.parse(raw) as { savedReports?: SavedReport[] };
      reports = parsed.savedReports ?? [];
    } catch {
      // Corrupt legacy blob: nothing to import (it is kept as a backup anyway).
      reports = [];
    }
    for (const saved of reports) {
      if (!saved || !saved.id) continue;
      try {
        const existing = await adapter.getReport(saved.id);
        if (existing) continue;
        await engine.enqueueUpsert(mapSavedToSync(saved));
      } catch {
        // Skip a single failed/malformed report; import the remaining ones.
      }
    }
  }
  // Mark migrated only after a full pass completes; a throw before this point
  // (e.g. AsyncStorage failure) leaves the flag unset so it retries next launch.
  await AsyncStorage.setItem(MIGRATED_FLAG, '1');
}

/**
 * Initialize the local store, sync engine, and connectivity wiring exactly
 * once. Safe to call repeatedly (subsequent calls await the same promise).
 */
export function initSync(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      adapter = await createSqliteAdapter<SavedReport>();
      const transport = createTransport();
      engine = new SyncEngine<SavedReport>({
        storage: adapter,
        transport: {
          ...transport,
          async pushReport(report) {
            const result = await transport.pushReport(report);
            setServerWaking(false);
            return result;
          },
          async deleteReport(report) {
            const result = await transport.deleteReport(report);
            setServerWaking(false);
            return result;
          },
        },
        genId,
        onStatus: emit,
      });
      // The engine defaults to online; force it offline BEFORE migration so the
      // migration's enqueues never trigger a network drain in this anonymous
      // phase.
      engine.setOnline(false);

      await runMigration();
      await farmDirectory.open(DEVICE_SCOPE);

      // Connectivity is tracked always; it only drives draining once authed.
      NetInfo.addEventListener((state) => {
        handleConnectivity(state.isConnected ?? false);
      });
      const initial = await NetInfo.fetch();
      handleConnectivity(initial.isConnected ?? false);
    })();
  }
  return initPromise;
}

async function ensureReady(): Promise<void> {
  await initSync();
}

/**
 * Promote the engine to an authenticated, syncing state. Rekeys any anonymous
 * local reports to server-valid UUIDs FIRST (while still gated offline), then
 * applies connectivity to drain the outbox and pulls the account's
 * authoritative reports. Safe to call repeatedly.
 */
let accountUserId: string | null = null;
const ACCOUNT_USER_KEY = 'irrigbucket-sync-user-id';

export async function enableSync(userId?: string | null): Promise<void> {
  await ensureReady();
  if (userId) {
    accountUserId = userId;
    await AsyncStorage.setItem(ACCOUNT_USER_KEY, userId).catch(() => {});
  } else if (!accountUserId) {
    accountUserId = await AsyncStorage.getItem(ACCOUNT_USER_KEY).catch(() => null);
  }
  // Rekey FIRST, while still gated offline (authed=false), so a rekey failure
  // can't leave the engine half-enabled and draining non-UUID ids. Only flip
  // authed once anonymous ids are server-valid UUIDs.
  await adapter!.rekeyAnonymousIds(() => Crypto.randomUUID());
  authed = true;
  notifyReportsChanged();
  applyOnline();
  // Fire-and-forget: the pull now retries transient failures with backoff,
  // so awaiting it could block sign-in for the whole backoff window.
  void pullIfPossible();
  void requestFarmSync();
}

/**
 * Drop back to local-only: stop draining and pulling but KEEP all local data
 * and the outbox intact. Used on sign-out.
 */
export async function disableSync(): Promise<void> {
  await ensureReady();
  authed = false;
  accountUserId = null;
  await AsyncStorage.removeItem(ACCOUNT_USER_KEY).catch(() => {});
  applyOnline();
}

/**
 * Permanently wipe ALL local reports and the outbox. Used by account deletion
 * once the server has removed the account's data. Drops the engine offline
 * first so no drain races the wipe, then resets status to a clean baseline.
 */
export async function purgeAllLocalData(): Promise<void> {
  await ensureReady();
  authed = false;
  applyOnline();
  await adapter!.purgeAll();
  serverWaking = false;
  await farmDirectory.clear();
  emit({ state: 'offline', pending: 0, lastError: null });
}

/** Persist + enqueue a saved report through the engine. */
export async function saveReport(saved: SavedReport): Promise<void> {
  await ensureReady();
  await engine!.enqueueUpsert(mapSavedToSync(saved));

  // Remember the settings this irrigator was tested with, to prefill a re-test.
  const irrigatorId = saved.operationData?.irrigatorId;
  if (irrigatorId && farmDirectory.getIrrigator(irrigatorId)) {
    await farmDirectory.updateIrrigator(irrigatorId, { details: { ...saved.systemParams } });
    void requestFarmSync().catch(() => {});
  }
}

/** Tombstone + enqueue a delete (or purge if never synced) through the engine. */
export async function deleteReport(id: string): Promise<void> {
  await ensureReady();
  const existing = await adapter!.getReport(id);
  // A report shared by a consultant stays on their account.
  if (existing?.userId && accountUserId && existing.userId !== accountUserId) return;
  await engine!.enqueueDelete(id);
}

/** Pull reports, including ones a consultant shared after this account joined a farm. */
export function requestReportPull(): Promise<void> {
  return pullIfPossible().catch(() => {});
}

/** List the locally-stored reports, newest first, as domain SavedReports. */
export async function listSavedReports(): Promise<SavedReport[]> {
  await ensureReady();
  const reports = await adapter!.listReports();
  return reports
    .map((r) => r.reportData)
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0));
}

/** Subscribe to sync status changes; returns an unsubscribe function. */
export function subscribeStatus(listener: (status: SyncStatus) => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

/** The latest known sync status. */
export function getStatus(): SyncStatus {
  return currentStatus;
}
