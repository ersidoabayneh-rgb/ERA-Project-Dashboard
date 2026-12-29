import { Project, User as AppUser, ApprovalRequest, ContractorScoringWeights, ConsultantScoringWeights } from '../types';
import { db } from './firebase';
import { doc, setDoc, deleteDoc, getDocs, getDoc, collection, writeBatch, query, limit, where } from 'firebase/firestore';
import { defaultProjectTemplate, defaultZeroRowMetrics } from '../data/defaultProject';
import { safeDispatchCustomEvent, safeSetItem, reclaimFirestoreWebStorageKeys } from './storage';
import { syncProjectReportExclusionFlag } from './reportExclusionUtils';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  };
}

export interface SyncLogEntry {
  id: string;
  createdAt: string;
  recordType: 'project' | 'user' | 'approval' | 'config' | 'batch_sync';
  recordId?: string;
  status: 'synced' | 'validation_failed' | 'server_error' | 'offline_queued' | 'firestore_synced' | 'deleted';
  ipAddress?: string;
  errorMessage?: string;
  details?: string;
}

const SYNC_LOGS_STORAGE_KEY = 'era_sync_logs_v28';
const MAX_SYNC_LOGS = 50;
let syncLogsMemoryCache: SyncLogEntry[] | null = null;
let syncLogsFlushTimer: ReturnType<typeof setTimeout> | null = null;
let syncLogsEventTimer: ReturnType<typeof setTimeout> | null = null;

function ensureSyncLogsLoaded(): SyncLogEntry[] {
  if (syncLogsMemoryCache !== null) return syncLogsMemoryCache;
  try {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(SYNC_LOGS_STORAGE_KEY) : null;
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        syncLogsMemoryCache = parsed.slice(0, MAX_SYNC_LOGS);
        return syncLogsMemoryCache;
      }
    }
  } catch {}
  syncLogsMemoryCache = [];
  return syncLogsMemoryCache;
}

function scheduleSyncLogsFlush(): void {
  if (typeof window === 'undefined') return;
  if (!syncLogsFlushTimer) {
    syncLogsFlushTimer = setTimeout(() => {
      syncLogsFlushTimer = null;
      try {
        localStorage.setItem(SYNC_LOGS_STORAGE_KEY, JSON.stringify(ensureSyncLogsLoaded()));
      } catch {}
    }, 1500);
  }
  if (!syncLogsEventTimer) {
    syncLogsEventTimer = setTimeout(() => {
      syncLogsEventTimer = null;
      safeDispatchCustomEvent('sync_log_recorded');
    }, 600);
  }
}

/**
 * Appends a sync event to an in-memory ring buffer and flushes to localStorage on a debounce.
 */
export function recordSyncLog(entry: {
  recordType: SyncLogEntry['recordType'];
  recordId?: string;
  status: SyncLogEntry['status'];
  errorMessage?: string;
  details?: string;
  ipAddress?: string;
}): void {
  try {
    const newLog: SyncLogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      recordType: entry.recordType,
      recordId: entry.recordId,
      status: entry.status,
      ipAddress: entry.ipAddress || '127.0.0.1 (Local Client)',
      errorMessage: entry.errorMessage,
      details: entry.details,
    };

    const currentLogs = ensureSyncLogsLoaded();
    syncLogsMemoryCache = [newLog, ...currentLogs].slice(0, MAX_SYNC_LOGS);
    scheduleSyncLogsFlush();
  } catch {
    // Silently ignore storage failures
  }
}

/**
 * Returns locally stored sync event logs from the in-memory ring buffer.
 */
export function getLocalSyncLogs(): SyncLogEntry[] {
  return [...ensureSyncLogsLoaded()];
}

async function fastFetchJson<T = any>(url: string, options?: RequestInit, timeoutMs = 500): Promise<T | null> {
  if (typeof window === 'undefined') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal }).catch(() => null);
    clearTimeout(timer);
    if (res && res.ok && res.headers.get('content-type')?.includes('application/json')) {
      return await res.json().catch(() => null);
    }
  } catch {
    clearTimeout(timer);
  }
  return null;
}

/**
 * Fetches sync logs from local repository and attempts remote sync without noisy warnings.
 */
export async function safeFetchSyncLogs(): Promise<SyncLogEntry[]> {
  let logs = getLocalSyncLogs();
  try {
    const json = await fastFetchJson<any>('/api/sync-logs', undefined, 400);
    if (json && json.success && Array.isArray(json.logs)) {
      const map = new Map<string, SyncLogEntry>();
      logs.forEach(l => map.set(l.id, l));
      json.logs.forEach((l: SyncLogEntry) => map.set(l.id, l));
      logs = Array.from(map.values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, MAX_SYNC_LOGS);
      syncLogsMemoryCache = logs;
      scheduleSyncLogsFlush();
    }
  } catch {}

  return logs;
}

/**
 * Clears local sync logs.
 */
export function clearSyncLogs(): void {
  try {
    syncLogsMemoryCache = [];
    if (syncLogsFlushTimer) {
      clearTimeout(syncLogsFlushTimer);
      syncLogsFlushTimer = null;
    }
    localStorage.removeItem(SYNC_LOGS_STORAGE_KEY);
    safeDispatchCustomEvent('sync_log_recorded');
  } catch {}
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: null,
      email: null,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let syncSuspendedState = false;
let quotaExhaustedState = false;

export function isSyncSuspended(): boolean {
  return syncSuspendedState || quotaExhaustedState;
}

export function isQuotaExhausted(): boolean {
  return quotaExhaustedState;
}

export async function reactivateSync(): Promise<void> {
  syncSuspendedState = false;
  quotaExhaustedState = false;
}

export function handleFsError(err: any): void {
  const msg = err?.message || String(err || '');
  if (
    msg.includes('QuotaExceededError') ||
    msg.includes('exceeded the quota') ||
    msg.includes('WebStorageSharedClientState') ||
    msg.includes('INTERNAL ASSERTION FAILED') ||
    msg.includes('Unexpected state') ||
    msg.includes('b815')
  ) {
    reclaimFirestoreWebStorageKeys();
    if (!quotaExhaustedState) {
      quotaExhaustedState = true;
      console.warn('[Firestore Notice]: Local browser cache quota reached; reclaimed stale cache and continuing in resilient mode.');
    }
    return;
  }
  if (
    msg.includes('resource-exhausted') ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('code=resource-exhausted') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('permission-denied') ||
    msg.includes('Cloud Firestore API has not been used') ||
    msg.includes('firestore.googleapis.com') ||
    msg.includes('7 PERMISSION_DENIED') ||
    msg.includes('unavailable') ||
    msg.includes('Could not reach Cloud Firestore') ||
    msg.includes('Backend didn\'t respond') ||
    msg.includes('client is offline') ||
    msg.includes('failed-precondition')
  ) {
    if (!syncSuspendedState) {
      syncSuspendedState = true;
    }
  }
}

export function normalizeProject(p: any): Project {
  if (!p) return p;
  const tmpl = defaultProjectTemplate();
  let linkedConsultantFirm = '';
  const scFirm = p.supervisionConsultant?.firmName?.trim();
  const cFirm = p.consultant?.trim();
  if (scFirm && cFirm && scFirm !== cFirm) {
    const modSection = (p.lastModifiedSection || '').toLowerCase();
    if (modSection.includes('project information') || modSection.includes('dossier') || modSection.includes('stakeholder')) {
      linkedConsultantFirm = cFirm;
    } else {
      linkedConsultantFirm = scFirm;
    }
  } else {
    linkedConsultantFirm = scFirm || cFirm || tmpl.supervisionConsultant?.firmName || tmpl.consultant || '';
  }
  const normRegions: string[] = Array.isArray(p.regionalStates)
    ? p.regionalStates
    : (Array.isArray(p.regionalState) ? p.regionalState : [p.regionalState || (p.id === 'proj_default' ? 'Sidama' : 'Sidama')]);
  const normRegionalStateLengths: Record<string, number> = {};
  if (normRegions.length >= 2 && p.regionalStateLengths && typeof p.regionalStateLengths === 'object' && !Array.isArray(p.regionalStateLengths)) {
    for (const reg of normRegions) {
      const rawVal = p.regionalStateLengths[reg];
      if (rawVal !== undefined && rawVal !== null && rawVal !== '') {
        const num = typeof rawVal === 'string' ? parseFloat(rawVal) : Number(rawVal);
        if (!Number.isNaN(num) && num >= 0) {
          normRegionalStateLengths[reg] = num;
        }
      }
    }
  }
  return syncProjectReportExclusionFlag({
    ...p,
    consultant: linkedConsultantFirm,
    origDays: typeof p.origDays === 'string' ? parseFloat(p.origDays) || 0 : (p.origDays || 0),
    eotDays: typeof p.eotDays === 'string' ? parseFloat(p.eotDays) || 0 : (p.eotDays || 0),
    variation: typeof p.variation === 'string' ? parseFloat(p.variation) || 0 : (p.variation || 0),
    origAmount: typeof p.origAmount === 'string' ? parseFloat(p.origAmount) || 0 : (p.origAmount || 0),
    lengthKm: typeof p.lengthKm === 'string' ? parseFloat(p.lengthKm) || 0 : (p.lengthKm || 0),
    provisionalSum: typeof p.provisionalSum === 'string' ? parseFloat(p.provisionalSum) || 0 : (p.provisionalSum || 0),
    physicalProgress: typeof p.physicalProgress === 'string' ? parseFloat(p.physicalProgress) || 0 : (p.physicalProgress || 0),
    regionalState: p.regionalState || p.regionalStates || (p.id === 'proj_default' ? 'Sidama' : tmpl.regionalState || 'Sidama'),
    regionalStates: normRegions,
    ...(Object.keys(normRegionalStateLengths).length > 0 ? { regionalStateLengths: normRegionalStateLengths } : { regionalStateLengths: {} }),
    rowMetrics: Array.isArray(p.rowMetrics) && p.rowMetrics.length > 0 
      ? p.rowMetrics 
      : (p.id === 'proj_default' ? tmpl.rowMetrics : defaultZeroRowMetrics()),
    quantities: Array.isArray(p.quantities) && p.quantities.length > 0 ? p.quantities : tmpl.quantities,
    series: Array.isArray(p.series) ? p.series : tmpl.series,
    monthly: Array.isArray(p.monthly) ? p.monthly : tmpl.monthly,
    progressPlanHistory: Array.isArray(p.progressPlanHistory) ? p.progressPlanHistory : (Array.isArray(tmpl.progressPlanHistory) ? tmpl.progressPlanHistory : []),
    payment: Array.isArray(p.payment) ? p.payment : tmpl.payment,
    bonds: Array.isArray(p.bonds) ? p.bonds : (p.id === 'proj_default' ? tmpl.bonds : []),
    ipcTracker: Array.isArray(p.ipcTracker) ? p.ipcTracker : tmpl.ipcTracker,
    workProgram: Array.isArray(p.workProgram) ? p.workProgram : tmpl.workProgram,
    history: Array.isArray(p.history) 
      ? p.history.map((h: any) => ({
          ...h,
          physicalProgress: typeof h.physicalProgress === 'string' ? parseFloat(h.physicalProgress) || 0 : (typeof h.physicalProgress === 'number' ? h.physicalProgress : 0)
        }))
      : tmpl.history,
    annual: Array.isArray(p.annual) ? p.annual : tmpl.annual,
    images: Array.isArray(p.images)
      ? p.images.filter((img: any) =>
          typeof img === 'string'
            ? img.trim().length > 0
            : Boolean(
                img &&
                  typeof img === 'object' &&
                  ((typeof img.url === 'string' && img.url.trim().length > 0) ||
                    (typeof img.dataUrl === 'string' && img.dataUrl.trim().length > 0))
              )
        )
      : tmpl.images,
    dlpDefects: Array.isArray(p.dlpDefects) ? p.dlpDefects : (Array.isArray(tmpl.dlpDefects) ? tmpl.dlpDefects : []),
    dailyActivities: Array.isArray(p.dailyActivities) ? p.dailyActivities : (p.id === 'proj_default' ? (tmpl.dailyActivities || []) : []),
    dailySiteLogs: p.dailySiteLogs && typeof p.dailySiteLogs === 'object' && !Array.isArray(p.dailySiteLogs) ? p.dailySiteLogs : {},
    supervisionConsultant: p.supervisionConsultant ? {
      ...tmpl.supervisionConsultant,
      ...p.supervisionConsultant,
      firmName: linkedConsultantFirm,
      personnel: Array.isArray(p.supervisionConsultant.personnel) ? p.supervisionConsultant.personnel : (tmpl.supervisionConsultant?.personnel || []),
      invoices: Array.isArray(p.supervisionConsultant.invoices) ? p.supervisionConsultant.invoices : (tmpl.supervisionConsultant?.invoices || [])
    } : (tmpl.supervisionConsultant ? {
      ...tmpl.supervisionConsultant,
      firmName: linkedConsultantFirm
    } : undefined)
  });
}

/**
 * Fetches all tombstoned / permanently deleted project IDs from Firestore and local cache.
 */
export async function safeFetchDeletedProjectIds(): Promise<string[]> {
  const localSet = new Set<string>();
  try {
    const delStr = localStorage.getItem('era_deleted_project_ids') || '[]';
    const parsed: string[] = JSON.parse(delStr);
    if (Array.isArray(parsed)) {
      parsed.forEach(id => { if (id && typeof id === 'string') localSet.add(id); });
    }
  } catch {}

  if (!isSyncSuspended()) {
    try {
      const querySnapshot = await getDocs(query(collection(db, 'deleted_projects'), limit(500))).catch((err) => {
        handleFsError(err);
        return null;
      });
      if (querySnapshot && !querySnapshot.empty) {
        querySnapshot.forEach(docSnap => {
          const data = docSnap.data();
          if (data && data.id) localSet.add(data.id);
          if (docSnap.id) localSet.add(docSnap.id);
        });
      }
    } catch (e) {
      handleFsError(e);
    }
  }

  const result = Array.from(localSet);
  try {
    localStorage.setItem('era_deleted_project_ids', JSON.stringify(result));
  } catch {}
  return result;
}

/**
 * Robust, self-healing project sync function that handles Firebase Cloud Firestore & REST Backend Sync.
 */
export async function safeSyncProject(proj: Project, isBackgroundQueueSync = false): Promise<void> {
  if (!proj || !proj.id) return;

  // Block sync if this project has been permanently deleted
  try {
    const deletedStr = localStorage.getItem('era_deleted_project_ids') || '[]';
    const deletedIds: string[] = JSON.parse(deletedStr);
    if (deletedIds.includes(proj.id)) {
      console.warn(`Sync blocked: Project "${proj.name || proj.id}" (ID: ${proj.id}) is permanently deleted.`);
      // Clean from offline queue if accidentally present
      const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
      const queue: Project[] = JSON.parse(queueStr);
      const filtered = queue.filter(p => p.id !== proj.id);
      safeSetItem('era_offline_sync_queue', JSON.stringify(filtered));
      return;
    }
  } catch {}

  if (!proj.lastModifiedAt) {
    proj.lastModifiedAt = new Date().toISOString();
  }

  // Emit event for Local Mutation Listener to pick up
  safeDispatchCustomEvent('local_project_mutated');

  const normalized = normalizeProject(proj);

  // Firestore Sync
  if (!isSyncSuspended()) {
    try {
      const cleanNormalized = JSON.parse(JSON.stringify(normalized));
      delete cleanNormalized.__mediaCompactedInIdb;
      delete cleanNormalized.__firestoreImagesTruncated;
      cleanNormalized.updatedAt = new Date().toISOString();

      // Guard against Firestore's 1 MiB (1,048,576 byte) per-document hard limit (single-pass byte sizing)
      const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
      const getByteSize = (obj: any) => {
        const raw = JSON.stringify(obj);
        return encoder ? encoder.encode(raw).length : raw.length * 2;
      };
      const FIRESTORE_SAFE_BYTES = 920_000;
      let currentBytes = getByteSize(cleanNormalized);
      if (currentBytes > FIRESTORE_SAFE_BYTES && Array.isArray(cleanNormalized.history) && cleanNormalized.history.length > 25) {
        cleanNormalized.history = cleanNormalized.history.slice(0, 25);
        currentBytes = getByteSize(cleanNormalized);
      }
      if (currentBytes > FIRESTORE_SAFE_BYTES && Array.isArray(cleanNormalized.images) && cleanNormalized.images.length > 0) {
        const keptImages: any[] = [];
        let baseWithoutImages = currentBytes;
        const originalImages = cleanNormalized.images;
        cleanNormalized.images = [];
        baseWithoutImages = getByteSize(cleanNormalized);
        let runningBytes = baseWithoutImages + 64; // Headroom for __firestoreImagesTruncated flag
        for (const img of originalImages) {
          const imgBytes = getByteSize(img) + 1;
          if (runningBytes + imgBytes > FIRESTORE_SAFE_BYTES) {
            cleanNormalized.__firestoreImagesTruncated = true;
            break;
          }
          keptImages.push(img);
          runningBytes += imgBytes;
        }
        cleanNormalized.images = keptImages;
        currentBytes = getByteSize(cleanNormalized);
      }
      if (currentBytes > FIRESTORE_SAFE_BYTES) {
        let trimmedAttachments = false;
        const stripAttachmentDataUrls = (items: any[]) =>
          items.map((item: any) =>
            item && Array.isArray(item.attachments)
              ? {
                  ...item,
                  attachments: item.attachments.map((att: any) => {
                    if (att?.dataUrl) {
                      trimmedAttachments = true;
                      return { ...att, dataUrl: '' };
                    }
                    return att;
                  }),
                }
              : item
          );
        if (Array.isArray(cleanNormalized.variationOrdersList)) {
          cleanNormalized.variationOrdersList = stripAttachmentDataUrls(cleanNormalized.variationOrdersList);
        }
        if (Array.isArray(cleanNormalized.contractClaimsList)) {
          cleanNormalized.contractClaimsList = stripAttachmentDataUrls(cleanNormalized.contractClaimsList);
        }
        if (trimmedAttachments) {
          cleanNormalized.__firestoreAttachmentsCompacted = true;
        }
      }

      await setDoc(doc(db, 'projects', normalized.id), cleanNormalized, { merge: true });
      recordSyncLog({
        recordType: 'project',
        recordId: normalized.id,
        status: 'firestore_synced',
        details: `Successfully synchronized "${normalized.name || normalized.id}" to Cloud Firestore`
      });
    } catch (fsErr) {
      handleFsError(fsErr);
      recordSyncLog({
        recordType: 'project',
        recordId: normalized.id,
        status: 'server_error',
        errorMessage: fsErr instanceof Error ? fsErr.message : String(fsErr)
      });
    }
  }

  // Relational Database Sync: optional Express REST API (/api/projects/sync)
  const sqlSyncPromise = (async () => {
    if (!proj.id || typeof proj.id !== 'string') {
      const msg = "Client Validation Failed: Project ID must be a non-empty string.";
      recordSyncLog({ recordType: 'project', recordId: proj.id || 'unknown', status: 'validation_failed', errorMessage: msg });
      throw new Error(msg);
    }
    if (!proj.name || typeof proj.name !== 'string' || proj.name.trim() === '') {
      const msg = "Client Validation Failed: Project Name is required.";
      recordSyncLog({ recordType: 'project', recordId: proj.id, status: 'validation_failed', errorMessage: msg });
      throw new Error(msg);
    }
    if (!proj.client || typeof proj.client !== 'string' || proj.client.trim() === '') {
      const msg = "Client Validation Failed: Client Name is required.";
      recordSyncLog({ recordType: 'project', recordId: proj.id, status: 'validation_failed', errorMessage: msg });
      throw new Error(msg);
    }

    try {
      const response = await fetch('/api/projects/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(proj)
      });

      if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
        const resJson = await response.json().catch(() => null);
        if (resJson && resJson.success) {
          // Clean from offline queue if present
          try {
            const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
            const queue: Project[] = JSON.parse(queueStr);
            const filtered = queue.filter(p => p.id !== proj.id);
            safeSetItem('era_offline_sync_queue', JSON.stringify(filtered));
          } catch {}
          console.log('Project successfully synchronized with backend REST API.');
          recordSyncLog({
            recordType: 'project',
            recordId: proj.id,
            status: 'synced',
            details: `Synchronized "${proj.name}" with backend database`
          });
        }
      }
    } catch (e) {
      // Optional REST backend offline or not deployed
    }
  })();

  try {
    await sqlSyncPromise;
  } catch (error: any) {
    try {
      const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
      const queue: Project[] = JSON.parse(queueStr);
      if (!queue.some(p => p.id === proj.id)) {
        queue.push(proj);
        safeSetItem('era_offline_sync_queue', JSON.stringify(queue));
        recordSyncLog({
          recordType: 'project',
          recordId: proj.id,
          status: 'offline_queued',
          details: `Queued project "${proj.name || proj.id}" for offline sync`
        });
      }
    } catch (e) {}
  }
}

/**
 * Deletes a project from standalone Express backend and Firestore.
 * Universally tombstones the project so all connected users and devices remove it in real time.
 */
export async function safeDeleteProject(id: string, projectName?: string, deletedBy?: string): Promise<void> {
  if (!id) return;

  // 1. Store deleted ID locally so real-time listeners and sync daemons don't resurrect it
  try {
    const deletedStr = localStorage.getItem('era_deleted_project_ids') || '[]';
    const deletedIds: string[] = JSON.parse(deletedStr);
    if (!deletedIds.includes(id)) {
      deletedIds.push(id);
      safeSetItem('era_deleted_project_ids', JSON.stringify(deletedIds));
    }

    // Clean from offline sync queue
    const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
    const queue: Project[] = JSON.parse(queueStr);
    const filteredQueue = queue.filter(p => p.id !== id);
    safeSetItem('era_offline_sync_queue', JSON.stringify(filteredQueue));

    // Clean from local cached projects
    const projStr = localStorage.getItem('era_proj_v28');
    if (projStr) {
      const projs: Project[] = JSON.parse(projStr);
      if (Array.isArray(projs)) {
        const filteredProjs = projs.filter(p => p.id !== id);
        safeSetItem('era_proj_v28', JSON.stringify(filteredProjs));
      }
    }

    // Clear active selection if viewing this deleted project
    if (localStorage.getItem('era_current_project_id') === id) {
      localStorage.removeItem('era_current_project_id');
    }
  } catch (err) {
    console.warn('Failed to track deleted project ID locally:', err);
  }

  // 2. Broadcast multi-tab and local window events
  safeDispatchCustomEvent('local_project_mutated');
  safeDispatchCustomEvent('project_globally_deleted', { id, projectName });
  if (typeof window !== 'undefined') {
    try {
      if (typeof window.BroadcastChannel === 'function') {
        const bc = new BroadcastChannel('era_broadcast_channel');
        bc.postMessage({ type: 'PROJECT_DELETED', id, projectName, timestamp: Date.now() });
        bc.close();
      }
    } catch {}
  }

  recordSyncLog({
    recordType: 'project',
    recordId: id,
    status: 'deleted',
    details: `Permanently deleted project "${projectName || id}" from system`
  });

  const syncPromises: Promise<any>[] = [];

  // 3. Firestore Tombstone & Permanent Document Deletion
  if (!isSyncSuspended()) {
    // Record in deleted_projects tombstone collection for universal multi-user synchronization
    syncPromises.push(
      setDoc(doc(db, 'deleted_projects', id), {
        id,
        projectName: projectName || '',
        deletedAt: new Date().toISOString(),
        deletedBy: deletedBy || 'Administrator'
      }, { merge: true }).catch(err => {
        handleFsError(err);
      })
    );

    // Delete project document from projects collection
    syncPromises.push(
      deleteDoc(doc(db, 'projects', id)).catch(fsErr => {
        handleFsError(fsErr);
      })
    );

    // Clean up pending variance approval documents tied to this deleted project (filtered query)
    syncPromises.push(
      getDocs(query(collection(db, 'approvals'), where('projectId', '==', id), limit(200))).then(snap => {
        if (!snap.empty) {
          snap.forEach(docSnap => {
            deleteDoc(doc(db, 'approvals', docSnap.id)).catch(() => {});
          });
        }
      }).catch(() => {})
    );
  }

  // 4. Delete from relational REST API backend if active
  syncPromises.push(
    fetch(`/api/projects/${id}`, { method: 'DELETE' })
      .then(res => {
        if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
          console.log('Project deleted from backend DB:', id);
        }
      })
      .catch(() => {})
  );

  await Promise.allSettled(syncPromises);
}

/**
 * Fetches all synchronized projects from standalone Express backend or Firestore.
 */
export async function safeFetchProjects(): Promise<Project[] | null> {
  // Always fetch latest deleted project IDs first to guarantee zero resurrection
  const deletedIds = await safeFetchDeletedProjectIds();
  const deletedSet = new Set(deletedIds);

  let fetched: Project[] | null = null;
  try {
    const json = await fastFetchJson<any>('/api/projects/sync', {
      headers: { 'Accept': 'application/json' }
    }, 400);
    if (json && json.success && Array.isArray(json.data) && json.data.length > 0) {
      console.log('Successfully fetched projects from backend REST API');
      fetched = json.data
        .filter((p: any) => p && p.id && !deletedSet.has(p.id))
        .map((p: any) => normalizeProject(p));
    }
  } catch (err: any) {
    // Optional backend REST disabled/not present
  }

  if (!isSyncSuspended()) {
    try {
      const querySnapshot = await getDocs(query(collection(db, 'projects'), limit(500))).catch((err) => {
        handleFsError(err);
        return null;
      });
      if (querySnapshot && !querySnapshot.empty) {
        const fsProjects: Project[] = [];
        querySnapshot.forEach(docSnap => {
          const data = docSnap.data() as Project;
          if (data && data.id && !deletedSet.has(data.id)) {
            fsProjects.push(normalizeProject(data));
          }
        });
        if (fsProjects.length > 0) {
          if (!fetched) {
            fetched = fsProjects;
          } else {
            // Merge Firestore projects into fetched projects
            const map = new Map<string, Project>();
            fetched.forEach(p => {
              if (!deletedSet.has(p.id)) map.set(p.id, p);
            });
            fsProjects.forEach(p => {
              if (deletedSet.has(p.id)) return;
              const existing = map.get(p.id);
              if (!existing) {
                map.set(p.id, p);
              } else {
                const existingTime = existing.lastModifiedAt ? new Date(existing.lastModifiedAt).getTime() : 0;
                const fsTime = p.lastModifiedAt ? new Date(p.lastModifiedAt).getTime() : 0;
                
                // Ensure no progressPlanHistory records are lost during project sync
                const existingHist = existing.progressPlanHistory || [];
                const fsHist = p.progressPlanHistory || [];
                let combinedHist = fsHist;
                if (existingHist.length > 0 && fsHist.length === 0) {
                  combinedHist = existingHist;
                } else if (existingHist.length > 0 && fsHist.length > 0) {
                  const hMap = new Map<string, any>();
                  existingHist.forEach(h => { if (h?.id) hMap.set(h.id, h); });
                  fsHist.forEach(h => { if (h?.id) hMap.set(h.id, h); });
                  combinedHist = Array.from(hMap.values());
                }

                if (fsTime >= existingTime) {
                  map.set(p.id, { ...existing, ...p, progressPlanHistory: combinedHist });
                } else {
                  map.set(p.id, { ...p, ...existing, progressPlanHistory: combinedHist });
                }
              }
            });
            fetched = Array.from(map.values()).filter(p => !deletedSet.has(p.id));
          }
        }
      }
    } catch (e) {
      handleFsError(e);
    }
  }

  return fetched ? fetched.filter(p => !deletedSet.has(p.id)) : null;
}

export async function safeSaveSingleUser(user: AppUser): Promise<void> {
  if (!user || !user.username) return;
  if (!isSyncSuspended()) {
    try {
      const userDocRef = doc(db, 'users', user.username.toLowerCase());
      await setDoc(userDocRef, { ...user, updatedAt: new Date().toISOString() }, { merge: true }).catch(err => handleFsError(err));
      recordSyncLog({
        recordType: 'user',
        recordId: user.username,
        status: 'firestore_synced',
        details: `Synchronized user account "${user.username}"`
      });
    } catch (e) {
      handleFsError(e);
      recordSyncLog({
        recordType: 'user',
        recordId: user.username,
        status: 'server_error',
        errorMessage: e instanceof Error ? e.message : String(e)
      });
    }
  }
}

export async function safeDeleteUser(username: string): Promise<void> {
  if (!username) return;
  if (!isSyncSuspended()) {
    try {
      const userDocRef = doc(db, 'users', username.toLowerCase());
      await deleteDoc(userDocRef).catch(err => handleFsError(err));
      recordSyncLog({
        recordType: 'user',
        recordId: username,
        status: 'deleted',
        details: `Deleted user "${username}"`
      });
    } catch (e) {
      handleFsError(e);
    }
  }
}

/**
 * Fetches a single user account directly by username (1 Firestore read instead of scanning the whole collection).
 */
export async function safeFetchUserByUsername(username: string): Promise<AppUser | null> {
  const key = (username || '').trim().toLowerCase();
  if (!key || isSyncSuspended()) return null;
  try {
    const snap = await getDoc(doc(db, 'users', key)).catch((err) => {
      handleFsError(err);
      return null;
    });
    if (snap && snap.exists()) {
      const data = snap.data() as AppUser;
      if (data && data.username) return data;
    }
  } catch (e) {
    handleFsError(e);
  }
  return null;
}

/**
 * Synchronizes users with Firestore in chunked writeBatches (max 400 per commit) and optional backend REST API.
 */
export async function safeSyncUsers(users: AppUser[]): Promise<void> {
  const validUsers = (users || []).filter(u => u && u.username);
  if (validUsers.length === 0) return;

  if (!isSyncSuspended()) {
    try {
      const nowIso = new Date().toISOString();
      const CHUNK_SIZE = 400;
      for (let i = 0; i < validUsers.length; i += CHUNK_SIZE) {
        if (isSyncSuspended()) break;
        const chunk = validUsers.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const u of chunk) {
          const userDocRef = doc(db, 'users', u.username.toLowerCase());
          batch.set(userDocRef, { ...u, updatedAt: nowIso }, { merge: true });
        }
        await batch.commit().catch(err => handleFsError(err));
      }
      if (!isSyncSuspended()) {
        recordSyncLog({
          recordType: 'user',
          recordId: `${validUsers.length} users`,
          status: 'firestore_synced',
          details: `Batch-synchronized ${validUsers.length} user accounts to Cloud Firestore`
        });
      }
    } catch (e) {
      handleFsError(e);
      recordSyncLog({
        recordType: 'user',
        recordId: `${validUsers.length} users`,
        status: 'server_error',
        errorMessage: e instanceof Error ? e.message : String(e)
      });
    }
  }

  try {
    fastFetchJson('/api/users/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(validUsers)
    }, 400).then(res => {
      if (res) {
        console.log('Users successfully synchronized with backend REST API');
        recordSyncLog({
          recordType: 'user',
          recordId: `${validUsers.length} users`,
          status: 'synced',
          details: `Synchronized ${validUsers.length} users with backend database`
        });
      }
    }).catch(() => {});
  } catch (err: any) {}
}

/**
 * Fetches synchronized users list (bounded) from backend REST API or Firestore fallback.
 */
export async function safeFetchUsers(): Promise<AppUser[] | null> {
  let fetched: AppUser[] | null = null;
  try {
    const json = await fastFetchJson<any>('/api/users/sync', {
      headers: { 'Accept': 'application/json' }
    }, 400);
    if (json && json.success && Array.isArray(json.data) && json.data.length > 0) {
      console.log('Successfully fetched users from backend REST API');
      fetched = json.data;
    }
  } catch (err: any) {}

  if (!isSyncSuspended()) {
    try {
      const querySnapshot = await getDocs(query(collection(db, 'users'), limit(1000))).catch((err) => {
        handleFsError(err);
        return null;
      });
      if (querySnapshot && !querySnapshot.empty) {
        const fsUsers: AppUser[] = [];
        querySnapshot.forEach(docSnap => {
          const data = docSnap.data() as AppUser;
          if (data && data.username) fsUsers.push(data);
        });
        if (fsUsers.length > 0) {
          if (!fetched) {
            fetched = fsUsers;
          } else {
            // Merge Firestore users into fetched users
            const map = new Map<string, AppUser>();
            fetched.forEach(u => map.set(u.username.toLowerCase(), u));
            fsUsers.forEach(u => {
              const existing = map.get(u.username.toLowerCase());
              map.set(u.username.toLowerCase(), existing ? { ...existing, ...u } : u);
            });
            fetched = Array.from(map.values());
          }
        }
      }
    } catch (e) {
      handleFsError(e);
    }
  }

  return fetched;
}

/**
 * Synchronizes variance approvals with Firestore in chunked writeBatches (max 400 per commit) and optional backend REST API.
 */
export async function safeSyncApprovals(approvals: ApprovalRequest[]): Promise<void> {
  const validApprovals = (approvals || []).filter(a => a && a.id);
  if (validApprovals.length === 0) return;

  if (!isSyncSuspended()) {
    try {
      const nowIso = new Date().toISOString();
      const CHUNK_SIZE = 400;
      for (let i = 0; i < validApprovals.length; i += CHUNK_SIZE) {
        if (isSyncSuspended()) break;
        const chunk = validApprovals.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const a of chunk) {
          batch.set(doc(db, 'approvals', a.id), { ...a, updatedAt: nowIso }, { merge: true });
        }
        await batch.commit().catch(err => handleFsError(err));
      }
      if (!isSyncSuspended()) {
        recordSyncLog({
          recordType: 'approval',
          recordId: `${validApprovals.length} requests`,
          status: 'firestore_synced',
          details: `Batch-synchronized ${validApprovals.length} approval records to Cloud Firestore`
        });
      }
    } catch (e) {
      handleFsError(e);
      recordSyncLog({
        recordType: 'approval',
        status: 'server_error',
        errorMessage: e instanceof Error ? e.message : String(e)
      });
    }
  }

  try {
    fastFetchJson('/api/approvals/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(validApprovals)
    }, 400).then(res => {
      if (res) {
        console.log('Approvals successfully synchronized with backend REST API');
        recordSyncLog({
          recordType: 'approval',
          recordId: `${validApprovals.length} requests`,
          status: 'synced',
          details: `Synchronized ${validApprovals.length} approvals with backend database`
        });
      }
    }).catch(() => {});
  } catch (err: any) {}
}

/**
 * Fetches synchronized approvals list (bounded) from backend REST API or Firestore.
 */
export async function safeFetchApprovals(): Promise<ApprovalRequest[] | null> {
  let fetched: ApprovalRequest[] | null = null;
  try {
    const json = await fastFetchJson<any>('/api/approvals/sync', {
      headers: { 'Accept': 'application/json' }
    }, 400);
    if (json && json.success && Array.isArray(json.data) && json.data.length > 0) {
      console.log('Successfully fetched approvals from backend REST API');
      fetched = json.data;
    }
  } catch (err: any) {}

  if (!isSyncSuspended()) {
    try {
      const querySnapshot = await getDocs(query(collection(db, 'approvals'), limit(500))).catch((err) => {
        handleFsError(err);
        return null;
      });
      if (querySnapshot && !querySnapshot.empty) {
        const fsApprovals: ApprovalRequest[] = [];
        querySnapshot.forEach(docSnap => {
          const data = docSnap.data() as ApprovalRequest;
          if (data && data.id) fsApprovals.push(data);
        });
        if (fsApprovals.length > 0) {
          if (!fetched) {
            fetched = fsApprovals;
          } else {
            const map = new Map<string, ApprovalRequest>();
            fetched.forEach(a => map.set(a.id, a));
            fsApprovals.forEach(a => map.set(a.id, a));
            fetched = Array.from(map.values());
          }
        }
      }
    } catch (e) {
      handleFsError(e);
    }
  }

  return fetched;
}

/**
 * Synchronizes PMO and Directorate taxonomy with backend REST API and Firestore.
 */
export async function safeSyncConfig(pmos: string[], directorates: string[]): Promise<void> {
  if (!isSyncSuspended()) {
    try {
      await setDoc(doc(db, 'config', 'taxonomy'), { pmos, directorates, updatedAt: new Date().toISOString() }, { merge: true }).catch(err => handleFsError(err));
      if (!isSyncSuspended()) {
        recordSyncLog({
          recordType: 'config',
          status: 'firestore_synced',
          details: `Updated PMO taxonomy (${pmos.length}) & Directorate taxonomy (${directorates.length})`
        });
      }
    } catch (e) {
      handleFsError(e);
      recordSyncLog({
        recordType: 'config',
        status: 'server_error',
        errorMessage: e instanceof Error ? e.message : String(e)
      });
    }
  }

  try {
    fastFetchJson('/api/config/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ pmos, directorates })
    }, 400).then(res => {
      if (res) {
        console.log('Config successfully synchronized with backend REST API');
        recordSyncLog({
          recordType: 'config',
          status: 'synced',
          details: `Config taxonomy synchronized with backend database`
        });
      }
    }).catch(() => {});
  } catch (err: any) {}
}

/**
 * Fetches synchronized PMO and Directorate configuration from backend REST API or Firestore.
 */
export async function safeFetchConfig(): Promise<{ pmos: string[], directorates: string[] } | null> {
  let fetched: { pmos: string[], directorates: string[] } | null = null;
  try {
    const json = await fastFetchJson<any>('/api/config/sync', {
      headers: { 'Accept': 'application/json' }
    }, 400);
    if (json && json.success && json.data) {
      console.log('Successfully fetched config from backend REST API');
      fetched = json.data;
    }
  } catch (err: any) {}

  if (!isSyncSuspended()) {
    try {
      const querySnapshot = await getDocs(collection(db, 'config')).catch((err) => {
        handleFsError(err);
        return null;
      });
      if (querySnapshot && !querySnapshot.empty) {
        querySnapshot.forEach(docSnap => {
          if (docSnap.id === 'taxonomy') {
            const data = docSnap.data();
            if (data && (Array.isArray(data.pmos) || Array.isArray(data.directorates))) {
              fetched = {
                pmos: data.pmos || fetched?.pmos || [],
                directorates: data.directorates || fetched?.directorates || []
              };
            }
          }
        });
      }
    } catch (e) {
      handleFsError(e);
    }
  }

  return fetched;
}

/**
 * Synchronizes Contractor and Consultant scoring weights with Firestore configuration database.
 */
export async function safeSyncScoringWeights(
  contractorWeights: ContractorScoringWeights,
  consultantWeights: ConsultantScoringWeights,
  updatedBy?: string
): Promise<void> {
  if (!isSyncSuspended()) {
    try {
      await setDoc(doc(db, 'config', 'scoring_weights'), {
        contractorWeights,
        consultantWeights,
        updatedAt: new Date().toISOString(),
        updatedBy: updatedBy || 'master_admin'
      }, { merge: true }).catch(err => handleFsError(err));

      if (!isSyncSuspended()) {
        recordSyncLog({
          recordType: 'config',
          status: 'firestore_synced',
          details: `Updated Contractor & Consultant Scoring Weights in configuration database`
        });
      }
    } catch (e) {
      handleFsError(e);
      recordSyncLog({
        recordType: 'config',
        status: 'server_error',
        errorMessage: e instanceof Error ? e.message : String(e)
      });
    }
  }

  try {
    const response = await fetch('/api/config/scoring-weights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ contractorWeights, consultantWeights })
    });
    if (response.ok) {
      console.log('Scoring weights successfully synchronized with backend API');
    }
  } catch (err: any) {}
}

/**
 * Fetches synchronized scoring weights from Firestore configuration database.
 */
export async function safeFetchScoringWeights(): Promise<{
  contractorWeights: ContractorScoringWeights;
  consultantWeights: ConsultantScoringWeights;
} | null> {
  if (!isSyncSuspended()) {
    try {
      const docSnap = await getDoc(doc(db, 'config', 'scoring_weights')).catch((err) => {
        handleFsError(err);
        return null;
      });
      if (docSnap && docSnap.exists()) {
        const data = docSnap.data();
        if (data && data.contractorWeights && data.consultantWeights) {
          return {
            contractorWeights: data.contractorWeights,
            consultantWeights: data.consultantWeights
          };
        }
      }
    } catch (e) {
      handleFsError(e);
    }
  }
  return null;
}

/**
 * Synchronizes global standard risk evaluation weights (G8) across all projects with Firestore config database.
 */
export async function safeSyncRiskEvaluationWeights(
  riskEvaluationWeights: Record<string, number>,
  updatedBy?: string
): Promise<void> {
  if (!isSyncSuspended()) {
    try {
      await setDoc(doc(db, 'config', 'risk_evaluation_weights'), {
        riskEvaluationWeights,
        updatedAt: new Date().toISOString(),
        updatedBy: updatedBy || 'master_admin'
      }, { merge: true }).catch(err => handleFsError(err));

      if (!isSyncSuspended()) {
        recordSyncLog({
          recordType: 'config',
          recordId: 'risk_evaluation_weights',
          status: 'firestore_synced',
          details: `Updated global standard Risk Evaluation Parameter Weightages across all projects`
        });
      }
    } catch (e) {
      handleFsError(e);
      recordSyncLog({
        recordType: 'config',
        recordId: 'risk_evaluation_weights',
        status: 'server_error',
        errorMessage: e instanceof Error ? e.message : String(e)
      });
    }
  }
}

/**
 * Fetches global standard risk evaluation weights (G8) from Firestore config database.
 */
export async function safeFetchRiskEvaluationWeights(): Promise<Record<string, number> | null> {
  if (!isSyncSuspended()) {
    try {
      const docSnap = await getDoc(doc(db, 'config', 'risk_evaluation_weights')).catch((err) => {
        handleFsError(err);
        return null;
      });
      if (docSnap && docSnap.exists()) {
        const data = docSnap.data();
        if (data && data.riskEvaluationWeights && typeof data.riskEvaluationWeights === 'object') {
          return data.riskEvaluationWeights as Record<string, number>;
        }
      }
    } catch (e) {
      handleFsError(e);
    }
  }
  return null;
}

