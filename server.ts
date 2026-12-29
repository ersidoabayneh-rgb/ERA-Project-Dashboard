import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import http from 'http';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { createServer as createViteServer } from 'vite';
import { requireAuth, checkRole } from './src/middleware/auth.ts';
import { GoogleGenAI } from '@google/genai';

import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let configuredProjectId: string | undefined;
let configuredDbId: string | undefined;
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    if (cfg?.projectId && cfg.projectId !== 'remixed-project-id') {
      configuredProjectId = cfg.projectId;
    }
    if (cfg?.firestoreDatabaseId && cfg.firestoreDatabaseId !== '(default)' && cfg.firestoreDatabaseId !== 'remixed-firestore-database-id') {
      configuredDbId = cfg.firestoreDatabaseId;
    }
  }
} catch {}

const adminApp = getApps().length
  ? getApp()
  : initializeApp(configuredProjectId ? { projectId: configuredProjectId } : undefined);
const db = configuredDbId ? getFirestore(adminApp, configuredDbId) : getFirestore(adminApp);

const BACKUP_DIR = path.resolve(__dirname, '.data', 'progress_plan_backups');
const ATTACHMENTS_DIR = path.resolve(__dirname, '.data', 'attachments');
for (const dir of [BACKUP_DIR, ATTACHMENTS_DIR]) {
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (e) {}
  }
}
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // Strictly less than 10 MB

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const isProd = process.env.NODE_ENV === 'production';

// Middleware
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Lightweight in-memory per-IP sliding-window rate limiter (bounds memory via periodic sweep)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_SWEEP_INTERVAL = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (bucket.resetAt <= now) rateBuckets.delete(key);
  }
  if (rateBuckets.size > 50_000) {
    rateBuckets.clear();
  }
}, 60_000);
RATE_SWEEP_INTERVAL.unref?.();

function createRateLimiter(bucketPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: () => void) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
    const key = `${bucketPrefix}:${ip}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil((existing.resetAt - now) / 1000)));
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

// Short-lived TTL cache for read-heavy backup endpoints
const backupReadCache = new Map<string, { payload: string; expiresAt: number }>();
const BACKUP_CACHE_TTL_MS = 15_000;
const MAX_BACKUP_CACHE_ENTRIES = 500;

let activeWsConnections = 0;
const MAX_WS_CLIENTS = Math.max(1000, parseInt(process.env.MAX_WS_CLIENTS || '15000', 10) || 15000);

// Generic health check
app.get('/api/health', (_req: Request, res: Response) => {
  const mem = process.memoryUsage();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    status: 'healthy',
    application: 'ERA ERP Management System',
    websocket: true,
    connections: activeWsConnections,
    maxConnections: MAX_WS_CLIENTS,
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMB: Math.round(mem.rss / (1024 * 1024)),
    timestamp: new Date().toISOString()
  });
});

// Helper to get GoogleGenAI client
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

// Fallback dynamic contractual & engineering advisor for ERA projects
function generateDynamicAdvisory(prompt: string, projectContext?: any): string {
  const p = (prompt || '').toLowerCase();
  const projName = projectContext?.name || 'Ethiopian Trunk Road Infrastructure Project';
  const contractor = projectContext?.contractor || 'Assigned Prime Contractor';
  const consultant = projectContext?.consultant || 'Assigned Supervision Consultant';
  const physical = projectContext?.physicalProgress !== undefined ? `${projectContext.physicalProgress}%` : 'N/A';
  const planned = projectContext?.plannedProgress !== undefined ? `${projectContext.plannedProgress}%` : 'N/A';
  const slippage = projectContext?.slippage !== undefined ? `${projectContext.slippage}%` : '0%';
  const contractType = projectContext?.contractType || 'FIDIC Red Book (MDB Harmonized)';
  const roadLength = projectContext?.lengthKm ? `${projectContext.lengthKm} KM` : 'Trunk Segment';

  if (p.includes('eot') || p.includes('extension of time') || p.includes('clause 8.4') || p.includes('delay')) {
    return `### ⏱️ FIDIC Sub-Clause 8.4: Extension of Time (EOT) Evaluation Protocol
**Target Project:** ${projName}
**Contract Framework:** ${contractType}

---

#### 📋 Mandatory Criteria for Valid EOT Claims
1. **Sub-Clause 20.1 Strict Condition Precedent:**
   - Formal notice must have been served within **28 days** from the date the Contractor became aware (or should have become aware) of the delay event.
   - Failure to provide notice within 28 days extinguishes Employer liability under standard FIDIC precedent.
2. **Substantiated Contemporary Records (Sub-Clause 20.1):**
   - Daily site diaries, joint weather station logs (rainfall > 10-year return period), and dated photographic evidence certified by the Resident Engineer.
3. **Critical Path Impact Demonstration:**
   - Delay must directly impact the baseline CPM Critical Path. Non-critical path float consumption does not warrant an Extension of Time until total float is depleted to zero.

#### 🛠️ Recommended RE Determination Steps
- **Step 1:** Issue Engineer's Notice of Insufficient Particulars if contemporaneous records are incomplete.
- **Step 2:** Execute a Time-Impact Analysis (TIA) or Collapsed As-Built method using the approved project CPM baseline.
- **Step 3:** Render fair determination under Sub-Clause 3.5 within 42 days of detailed claim receipt.`;
  }

  if (p.includes('audit') || p.includes('health') || p.includes('assessment')) {
    return `### 🏛️ ERA Project Performance & Contract Health Audit
**Project:** ${projName} (${roadLength})
**Contract Framework:** ${contractType}
**Parties:** Employer (ERA) | Contractor (${contractor}) | Consultant (${consultant})

---

#### 📊 1. Progress Trajectory & Schedule Variance
- **Physical Progress Achieved:** **${physical}** vs. Planned: **${planned}**
- **Calculated Slippage:** **${slippage}**
${parseFloat(slippage) < -10 ? '⚠️ **Critical Alert:** Slippage exceeds negative 10% threshold triggering ERA Directive Clause 8.6 Revised Work Programme notice.' : '🟢 Progress is within manageable programmatic tolerances.'}

#### ⚖️ 2. FIDIC Contractual & Operational Chokepoints
1. **Clause 8.3 & 8.6 (Work Programme & Rate of Progress):**
   - The Contractor must immediately submit an updated Critical Path Method (CPM) recovery schedule illustrating revised mobilization of asphalt paving trains and earthwork fleets.
2. **Sub-Clause 14.3 & 14.6 (IPC Turnaround & Cash Flow):**
   - Streamline Resident Engineer interim certification within 28 days to prevent Contractor interest claims under Sub-Clause 14.8.
3. **Sub-Clause 2.1 (Right of Way & Site Possession):**
   - Ensure ERA Right-of-Way (ROW) task force expedites structural and crop compensation to maintain unhindered critical path work fronts.

#### 🎯 3. Actionable Directives for Resident Engineer (RE)
- **Immediate:** Convene a tripartite technical progress steering meeting with Directorate leadership.
- **7-Day Action:** Issue formal Engineer's Instruction on prioritized high-yield embankment and drainage structures.
- **14-Day Action:** Audit consultant submittal logs and enforce 14-day maximum RFI/drawing turnaround SLA.`;
  }

  if (p.includes('payment') || p.includes('ipc') || p.includes('escalation') || p.includes('clause 14')) {
    return `### 💰 Interim Payment Certificate (IPC) & Financial Advisory
**Project:** ${projName} | **Contractor:** ${contractor}

---

#### 📌 FIDIC Sub-Clause 14.3 & 14.6 Review Checklist
1. **Advance Payment Recovery (Sub-Clause 14.2):**
   - Verify amortization deductions commence once cumulative IPC value exceeds 10%–20% of the initial Contract Price, terminating upon total recovery prior to 80% completion.
2. **Retention Money Withholding (Sub-Clause 14.3 & 14.9):**
   - 5% retention per IPC up to maximum 5% of Contract Price. 50% release upon Taking-Over Certificate (Sub-Clause 10.1); remaining 50% upon Performance Certificate.
3. **Price Adjustment / Escalation Formula (Sub-Clause 13.8):**
   - Apply official Central Statistics Agency / National Bank indices for fuel, cement, bitumen, reinforcement steel, and labor.

#### ⚡ Risk Mitigation
- Ensure the Contractor's Advance Payment Guarantee and Performance Security remain valid and unexpired before certifying any interim disbursements.`;
  }

  if (p.includes('row') || p.includes('right of way') || p.includes('compensation') || p.includes('obstruction')) {
    return `### 🚧 Right-of-Way (ROW) Clearance & Site Handover Protocol
**Project:** ${projName} (${roadLength})

---

#### 📜 Contractual Standing (Sub-Clause 2.1 - Right of Access to the Site)
- The Employer is obligated to grant the Contractor right of access to and possession of the site within specified timing.
- Unresolved utility lines (EEU power poles, Ethio Telecom cables, municipal water lines) or unpaid property compensations that halt the critical path entitle the Contractor to EOT and reasonable Cost under Sub-Clause 2.1.

#### 🛡️ Recommended Mitigations
1. **Segmental Handover:** Execute sectional site handovers where alignment is cleared, issuing formal instructions to re-sequence earthworks.
2. **Joint ROW Taskforce:** Coordinate with regional Woreda administration, utility liaison officers, and ERA ROW Directorate to fast-track compensation verification.
3. **Mitigation of Losses:** Instruct the Contractor under Sub-Clause 8.4 to reallocate idle heavy plant (graders, excavators, dump trucks) to cleared sub-base and structural culvert segments.`;
  }

  if (p.includes('notice') || p.includes('letter') || p.includes('warning') || p.includes('clause 15')) {
    return `### ✉️ Formal Contractual Notice Template
**Reference:** Notice under Sub-Clause 8.6 / 15.1 of FIDIC Conditions of Contract
**Project:** ${projName}
**To:** The Contractor (${contractor})
**From:** The Resident Engineer (${consultant})

---

**SUBJECT: NOTICE TO CORRECT — RATE OF PROGRESS & PROGRAMME REVISION (SUB-CLAUSE 8.6)**

Dear Sir/Madam,

Reference is made to the approved Works Programme and the cumulative progress review conducted for the month ending recently. 

1. **Deficiency Observed:** The current physical progress of **${physical}** substantially lags behind the baseline scheduled target of **${planned}**, representing an unacceptable slippage of **${slippage}**.
2. **Contractual Directive:** Pursuant to **Sub-Clause 8.6 [Rate of Progress]**, you are hereby formally instructed to:
   - Within **14 days** of this notice, submit a revised CPM Work Programme showing the expedited methods, additional equipment, and increased manpower necessary to recover lost progress.
   - Deploy additional asphalt concrete paving trains and dedicated aggregate crushing plant without entitlement to additional cost.
3. **Failure to Comply:** Be advised that continued failure to adhere to the revised schedule may constitute a default under **Sub-Clause 15.1 [Notice to Correct]** and will trigger liquidated delay damages under **Sub-Clause 8.7**.

Yours faithfully,  
**Resident Engineer**  
For and on behalf of ${consultant}  
*Cc: Director General, Ethiopian Roads Administration (ERA)*`;
  }

  return `### 🛣️ ERA Senior Engineering & Contract Advisory
**Project:** ${projName} | **Contract Framework:** ${contractType}
**Query:** "${prompt.trim()}"

---

#### 📌 Contractual Perspective & FIDIC Provisions
1. **Contract Management Governance:**
   - Under ERA standard conditions (based on FIDIC Red/MDB Harmonized Edition), all formal communications, submittals, and notices must be in writing with contemporary logs maintained in the central ERP register.
2. **Quality Assurance & Specifications:**
   - Ensure all laboratory material testing (CBR values, Marshall stability, aggregate crushing value, bitumen penetration grade) strictly comply with the ERA Standard Technical Specifications (2013/2022).
3. **Submittal Turnaround SLAs:**
   - Supervision consultant must evaluate Requests for Inspection (RFIs), Method Statements, and Working Drawings within the contractual 14-calendar-day window to prevent delay claims.
4. **Dispute Avoidance:**
   - Utilize regular tripartite joint progress audits and early warning mechanisms (Clause 8.3) to resolve site impediments before escalating to Dispute Board (DAB) proceedings under Clause 20.

*Consult the Directorate Admin or Chief Engineer for project-specific variation approvals exceeding delegated financial limits.*`;
}

// POST /api/gemini - Secure server-side AI engineering assistant (rate-limited for high concurrency)
app.post('/api/gemini', createRateLimiter('gemini', 30, 60_000), async (req: Request, res: Response) => {
  try {
    const { prompt, systemInstruction, projectContext, history } = req.body;

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Valid prompt string is required' });
    }

    const ai = getGeminiClient();

    // If Gemini API is configured with key, call the model
    if (ai) {
      try {
        const sysInstruction = systemInstruction || 
          `You are an expert Chief Resident Engineer and Senior FIDIC Contract Claims Specialist for the Ethiopian Roads Administration (ERA).
You advise Directorate Admins, Resident Engineers, and CPM scheduling specialists on civil highway engineering, ERA Standard Technical Specifications, FIDIC Conditions of Contract (Conditions of Contract for Construction MDB Harmonized Edition / Red Book), BOQ variations, CPM float delays (Clause 8.4), payments (Clause 14), and dispute mitigation.
Always provide structured, clear, professional responses formatted with clean markdown, specific clause references, and practical action plans.`;

        let contents: any[] = [];

        // If conversation history is provided, incorporate recent context
        if (Array.isArray(history) && history.length > 0) {
          const recentHistory = history.slice(-6);
          for (const msg of recentHistory) {
            if (msg && (msg.role === 'user' || msg.role === 'assistant') && typeof msg.content === 'string') {
              contents.push({
                role: msg.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: msg.content.slice(0, 8000) }]
              });
            }
          }
        }

        // Add contextual data if available
        let contextPrefix = '';
        if (projectContext) {
          contextPrefix = `[Current ERA Project Live Context:
Name: ${projectContext.name || 'N/A'}
Contractor: ${projectContext.contractor || 'N/A'}
Consultant: ${projectContext.consultant || 'N/A'}
Contract Type: ${projectContext.contractType || 'FIDIC Red Book'}
Length: ${projectContext.lengthKm || 'N/A'} KM
Physical Progress: ${projectContext.physicalProgress !== undefined ? projectContext.physicalProgress : 'N/A'}%
Planned Progress: ${projectContext.plannedProgress !== undefined ? projectContext.plannedProgress : 'N/A'}%
Slippage: ${projectContext.slippage !== undefined ? projectContext.slippage : 'N/A'}%
Status: ${projectContext.status || 'Active'}
]\n\n`;
        }

        contents.push({
          role: 'user',
          parts: [{ text: `${contextPrefix}User Query: ${prompt.trim()}` }]
        });

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction: sysInstruction,
            temperature: 0.3
          }
        });

        const responseText = response.text || '';
        if (responseText) {
          return res.json({ text: responseText, source: 'gemini-4-hydrogen' });
        }
      } catch (geminiError: any) {
        console.warn('Gemini API call failed, falling back to dynamic advisory:', geminiError?.message || geminiError);
      }
    }

    // Dynamic, high-fidelity engineering fallback
    const dynamicResponse = generateDynamicAdvisory(prompt, projectContext);
    return res.json({ text: dynamicResponse, source: 'dynamic-era-advisory' });
  } catch (err: any) {
    console.error('Error in /api/gemini route:', err);
    return res.status(500).json({ 
      error: 'Failed to process AI chat request', 
      text: generateDynamicAdvisory(req.body?.prompt || '', req.body?.projectContext) 
    });
  }
});

let firestoreAdminDisabled = false;

// Automated Daily Backup API for project progressPlanHistory records (Persistent File & Cloud Storage)
app.post('/api/backup/progress-plan-history', createRateLimiter('backup_write', 20, 60_000), async (req: Request, res: Response): Promise<void> => {
  const { projectId, progressPlanHistory, timestamp, projectName } = req.body;
  if (!projectId || !Array.isArray(progressPlanHistory)) {
    res.status(400).json({ error: 'Invalid payload. projectId and progressPlanHistory array required.' });
    return;
  }
  
  const backupPayload = {
    projectId,
    projectName: projectName || projectId,
    progressPlanHistory,
    backedUpAt: timestamp || new Date().toISOString(),
    recordCount: progressPlanHistory.length
  };

  try {
    // 1. Write to persistent filesystem storage asynchronously (non-blocking under 10k+ concurrency)
    const rawId = typeof projectId === 'string' ? projectId.trim() : '';
    if (!/^[a-zA-Z0-9_.\-@]{1,128}$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid projectId.' });
      return;
    }
    const safeId = path.basename(rawId).replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = path.resolve(BACKUP_DIR, `${safeId}.json`);
    if (!filePath.startsWith(BACKUP_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid projectId.' });
      return;
    }
    const serializedBackup = JSON.stringify(backupPayload);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpPath, serializedBackup, 'utf-8');
    await fs.promises.rename(tmpPath, filePath);

    // Refresh TTL cache immediately
    if (backupReadCache.size >= MAX_BACKUP_CACHE_ENTRIES) {
      const oldestKey = backupReadCache.keys().next().value;
      if (oldestKey) backupReadCache.delete(oldestKey);
    }
    backupReadCache.set(safeId, {
      payload: JSON.stringify({ success: true, source: 'disk', ...backupPayload }),
      expiresAt: Date.now() + BACKUP_CACHE_TTL_MS
    });

    // 2. Also persist in Firestore database if available
    if (!firestoreAdminDisabled && safeId) {
      try {
        await db.collection('progress_plan_history_backups').doc(safeId).set(backupPayload, { merge: true });
      } catch (fsErr: any) {
        const msg = fsErr?.message || String(fsErr || '');
        if (msg.includes('PERMISSION_DENIED') || msg.includes('has not been used') || msg.includes('disabled')) {
          firestoreAdminDisabled = true;
          console.info('[ERA Backup] Cloud Firestore API is not enabled on this GCP project; utilizing persistent local disk storage.');
        } else {
          console.warn('[ERA Backup] Firestore history backup notice:', msg);
        }
      }
    }

    res.json({
      success: true,
      projectId,
      recordCount: progressPlanHistory.length,
      backedUpAt: backupPayload.backedUpAt,
      storage: firestoreAdminDisabled ? 'persistent_disk' : 'persistent_disk_and_firestore'
    });
  } catch (err: any) {
    console.error('[ERA Backup] Error saving progress plan history backup:', err);
    res.status(500).json({ error: 'Failed to persist progress plan history backup' });
  }
});

app.get('/api/backup/progress-plan-history/:projectId', async (req: Request, res: Response): Promise<void> => {
  const rawProjectId = String(req.params.projectId || '').trim();
  if (!/^[a-zA-Z0-9_.\-@]{1,128}$/.test(rawProjectId)) {
    res.status(400).json({ error: 'Invalid projectId.' });
    return;
  }

  const safeId = path.basename(rawProjectId).replace(/[^a-zA-Z0-9._-]/g, '_');

  // 0. Fast TTL cache hit (avoids disk/Firestore spikes when thousands view the same project)
  const cached = backupReadCache.get(safeId);
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'private, max-age=15');
    res.send(cached.payload);
    return;
  }

  // 1. Try local disk backup asynchronously
  const filePath = path.resolve(BACKUP_DIR, `${safeId}.json`);
  if (filePath.startsWith(BACKUP_DIR + path.sep)) {
    try {
      const raw = await fs.promises.readFile(filePath, 'utf-8');
      const data = JSON.parse(raw);
      const responseJson = JSON.stringify({ success: true, source: 'disk', ...data });
      if (backupReadCache.size >= MAX_BACKUP_CACHE_ENTRIES) {
        const oldestKey = backupReadCache.keys().next().value;
        if (oldestKey) backupReadCache.delete(oldestKey);
      }
      backupReadCache.set(safeId, { payload: responseJson, expiresAt: Date.now() + BACKUP_CACHE_TTL_MS });
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'private, max-age=15');
      res.send(responseJson);
      return;
    } catch {}
  }

  // 2. Fallback to Firestore if enabled
  if (!firestoreAdminDisabled && safeId) {
    try {
      const docSnap = await db.collection('progress_plan_history_backups').doc(safeId).get();
      if (docSnap.exists) {
        const responseJson = JSON.stringify({ success: true, source: 'firestore', ...docSnap.data() });
        if (backupReadCache.size >= MAX_BACKUP_CACHE_ENTRIES) {
          const oldestKey = backupReadCache.keys().next().value;
          if (oldestKey) backupReadCache.delete(oldestKey);
        }
        backupReadCache.set(safeId, { payload: responseJson, expiresAt: Date.now() + BACKUP_CACHE_TTL_MS });
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'private, max-age=15');
        res.send(responseJson);
        return;
      }
    } catch (e: any) {
      const msg = e?.message || String(e || '');
      if (msg.includes('PERMISSION_DENIED') || msg.includes('has not been used')) {
        firestoreAdminDisabled = true;
      }
    }
  }

  res.status(404).json({ error: 'No persistent backup found for project' });
});

const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_.\-@]{1,128}$/;

app.post('/api/projects/:projectId/contract-amount', requireAuth, checkRole(['director_general', 'master_admin', 'cpm_admin']), async (req: any, res: Response): Promise<void> => {
  const projectId = String(req.params.projectId || '').trim();
  const rawAmount = req.body?.contractAmountEtb;
  const contractAmountEtb = typeof rawAmount === 'number' ? rawAmount : Number(rawAmount);

  if (!SAFE_DOC_ID_RE.test(projectId)) {
    res.status(400).json({ error: 'Invalid projectId.' });
    return;
  }
  if (!Number.isFinite(contractAmountEtb) || contractAmountEtb < 0) {
    res.status(400).json({ error: 'contractAmountEtb must be a finite non-negative number.' });
    return;
  }

  try {
    const projDoc = await db.collection('projects').doc(projectId).get();
    if (projDoc.exists && projDoc.data()?.contractAmountStatus === 'Validated') {
      res.status(403).json({ error: 'Contract amount is validated and locked against modifications.' });
      return;
    }
    await db.collection('projects').doc(projectId).update({
      contractAmountEtb,
      lastModifiedAt: new Date().toISOString(),
      lastModifiedBy: req.user?.uid
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update contract amount' });
  }
});

app.post('/api/projects/:projectId/contract-amount/submit', requireAuth, async (req: any, res: Response) => {
  const projectId = String(req.params.projectId || '').trim();
  if (!SAFE_DOC_ID_RE.test(projectId)) {
    res.status(400).json({ error: 'Invalid projectId.' });
    return;
  }
  try {
    await db.collection('projects').doc(projectId).update({
      contractAmountStatus: 'Submitted',
      lastModifiedAt: new Date().toISOString(),
      lastModifiedBy: req.user?.uid
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to submit contract amount' });
  }
});

app.post('/api/projects/:projectId/contract-amount/validate', requireAuth, checkRole(['director_general', 'master_admin', 'cpm_admin']), async (req: any, res: Response) => {
  const projectId = String(req.params.projectId || '').trim();
  if (!SAFE_DOC_ID_RE.test(projectId)) {
    res.status(400).json({ error: 'Invalid projectId.' });
    return;
  }
  try {
    await db.collection('projects').doc(projectId).update({
      contractAmountStatus: 'Validated',
      lastModifiedAt: new Date().toISOString(),
      lastModifiedBy: req.user?.uid
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to validate contract amount' });
  }
});

app.post('/api/projects/:projectId/supervision-consultant-contracts', requireAuth, async (req: any, res: Response) => {
  const projectId = String(req.params.projectId || '').trim();
  if (!SAFE_DOC_ID_RE.test(projectId)) {
    res.status(400).json({ error: 'Invalid projectId.' });
    return;
  }
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const position = typeof body.position === 'string' ? body.position.trim().slice(0, 255) : '';
  const unit = typeof body.unit === 'string' ? body.unit.trim().slice(0, 50) : '';
  const rate = Number(body.rate);
  const total = Number(body.total);
  if (!position || !unit || !Number.isFinite(rate) || rate < 0 || !Number.isFinite(total) || total < 0) {
    res.status(400).json({ error: 'Valid position, unit, rate, and total are required.' });
    return;
  }
  try {
    const docRef = db.collection('projects').doc(projectId).collection('supervision_consultant_contracts').doc();
    await docRef.set({
      id: docRef.id,
      position,
      unit,
      rate,
      total,
      ...(typeof body.quantity === 'number' && Number.isFinite(body.quantity) ? { quantity: body.quantity } : {}),
      ...(typeof body.notes === 'string' ? { notes: body.notes.slice(0, 1000) } : {}),
      createdAt: new Date().toISOString(),
      createdBy: req.user?.uid || null,
      status: 'Draft'
    });
    res.json({ success: true, id: docRef.id });
  } catch {
    res.status(500).json({ error: 'Failed to add contract' });
  }
});

app.post('/api/projects/:projectId/supervision-consultant-contracts/:contractId/approve', requireAuth, checkRole(['directorate_admin']), async (req: any, res: Response) => {
  const projectId = String(req.params.projectId || '').trim();
  const contractId = String(req.params.contractId || '').trim();
  if (!SAFE_DOC_ID_RE.test(projectId) || !SAFE_DOC_ID_RE.test(contractId)) {
    res.status(400).json({ error: 'Invalid projectId or contractId.' });
    return;
  }
  try {
    await db.collection('projects').doc(projectId).collection('supervision_consultant_contracts').doc(contractId).update({
      status: 'Approved',
      approvedAt: new Date().toISOString(),
      approvedBy: req.user?.uid
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to approve contract' });
  }
});
// Variation & Claim Binary Attachment Endpoints (< 10 MB per file)
function resolveAttachmentPaths(rawId: string): { binPath: string; metaPath: string } | null {
  const safeId = path.basename(String(rawId || ''));
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(safeId)) return null;
  const binPath = path.resolve(ATTACHMENTS_DIR, `${safeId}.bin`);
  const metaPath = path.resolve(ATTACHMENTS_DIR, `${safeId}.meta.json`);
  if (!binPath.startsWith(ATTACHMENTS_DIR + path.sep) || !metaPath.startsWith(ATTACHMENTS_DIR + path.sep)) {
    return null;
  }
  return { binPath, metaPath };
}

app.post(
  '/api/attachments/:attachmentId',
  createRateLimiter('attachment_upload', 30, 60_000),
  express.raw({ type: 'application/octet-stream', limit: '10mb' }),
  async (req: Request, res: Response): Promise<void> => {
    const attachmentId = String(req.params.attachmentId || '');
    const paths = resolveAttachmentPaths(attachmentId);
    if (!paths) {
      res.status(400).json({ error: 'Invalid attachment identifier.' });
      return;
    }

    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: 'Empty or invalid attachment binary payload.' });
      return;
    }
    if (body.length >= MAX_ATTACHMENT_BYTES) {
      res.status(413).json({ error: 'Attachment size must be less than 10 MB.' });
      return;
    }

    const rawName = String(req.headers['x-attachment-name'] || attachmentId);
    let fileName = rawName;
    try {
      fileName = decodeURIComponent(rawName);
    } catch {}
    fileName = path.basename(fileName).replace(/[\r\n"]/g, '_').slice(0, 200) || 'attachment';
    const fileType = String(req.headers['x-attachment-type'] || 'application/octet-stream').slice(0, 120);

    try {
      await Promise.all([
        fs.promises.writeFile(paths.binPath, body),
        fs.promises.writeFile(
          paths.metaPath,
          JSON.stringify({ fileName, fileType, sizeBytes: body.length, uploadedAt: new Date().toISOString() }),
          'utf-8'
        )
      ]);
      res.json({
        success: true,
        id: attachmentId,
        storageUrl: `/api/attachments/${encodeURIComponent(attachmentId)}`,
        sizeBytes: body.length
      });
    } catch (err: any) {
      console.error('[ERA Attachments] Failed to save attachment:', err);
      res.status(500).json({ error: 'Failed to store attachment on server.' });
    }
  }
);

const SAFE_INLINE_ATTACHMENT_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
]);

app.get('/api/attachments/:attachmentId', async (req: Request, res: Response): Promise<void> => {
  const attachmentId = String(req.params.attachmentId || '');
  const paths = resolveAttachmentPaths(attachmentId);
  if (!paths) {
    res.status(400).json({ error: 'Invalid attachment identifier.' });
    return;
  }
  try {
    await fs.promises.access(paths.binPath, fs.constants.R_OK);
  } catch {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }

  let fileName = `${attachmentId}.bin`;
  let fileType = 'application/octet-stream';
  try {
    const metaRaw = await fs.promises.readFile(paths.metaPath, 'utf-8');
    const meta = JSON.parse(metaRaw);
    if (meta?.fileName) fileName = path.basename(String(meta.fileName)).replace(/[\r\n"\\]/g, '_');
    if (meta?.fileType) fileType = String(meta.fileType).split(';')[0].trim().toLowerCase();
  } catch {}

  const isSafeInline = SAFE_INLINE_ATTACHMENT_TYPES.has(fileType);
  const servedType = isSafeInline ? fileType : 'application/octet-stream';
  const disposition = isSafeInline ? 'inline' : 'attachment';

  res.setHeader('Content-Type', servedType);
  res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.sendFile(paths.binPath);
});

app.delete('/api/attachments/:attachmentId', async (req: Request, res: Response): Promise<void> => {
  const attachmentId = String(req.params.attachmentId || '');
  const paths = resolveAttachmentPaths(attachmentId);
  if (!paths) {
    res.status(400).json({ error: 'Invalid attachment identifier.' });
    return;
  }
  try {
    await Promise.allSettled([
      fs.promises.unlink(paths.binPath),
      fs.promises.unlink(paths.metaPath)
    ]);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete attachment.' });
  }
});

async function startServer() {
  const server = http.createServer(app);
  // Tune HTTP server timeouts for high concurrency & reverse proxy keep-alive
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure limit per socket
  const HEARTBEAT_CHUNK_SIZE = 500;
  const RATE_WINDOW_MS = 5000;
  const MAX_MSGS_PER_WINDOW = 25;

  const connectedClients = new Set<WebSocket>();
  const projectRooms = new Map<string, Set<WebSocket>>();
  const socketProjectMap = new WeakMap<WebSocket, string>();
  const aliveMap = new WeakMap<WebSocket, boolean>();
  const socketRateMap = new WeakMap<WebSocket, { count: number; resetAt: number }>();

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 256 * 1024, // 256 KB max frame prevents memory amplification
    perMessageDeflate: false, // Disable zlib compression to drastically cut CPU/RAM at 10k+ sockets
    clientTracking: false,
    verifyClient: (_info, done) => {
      if (connectedClients.size >= MAX_WS_CLIENTS) {
        done(false, 503, 'Server at capacity');
        return;
      }
      done(true);
    }
  });

  const detachFromRoom = (ws: WebSocket) => {
    const prevRoom = socketProjectMap.get(ws);
    if (prevRoom) {
      const room = projectRooms.get(prevRoom);
      if (room) {
        room.delete(ws);
        if (room.size === 0) projectRooms.delete(prevRoom);
      }
      socketProjectMap.delete(ws);
    }
  };

  const cleanupClient = (ws: WebSocket) => {
    detachFromRoom(ws);
    if (connectedClients.delete(ws)) {
      activeWsConnections = connectedClients.size;
    }
  };

  const safeSendSerialized = (client: WebSocket, serialized: string) => {
    if (client.readyState !== WebSocket.OPEN) return;
    if (client.bufferedAmount > MAX_BUFFERED_BYTES) {
      // Shed stalled/slow consumer to protect memory for the other 10k+ clients
      cleanupClient(client);
      try { client.terminate(); } catch {}
      return;
    }
    try {
      client.send(serialized);
    } catch {
      cleanupClient(client);
    }
  };

  wss.on('error', () => {
    // Prevent unhandled WebSocketServer errors from crashing dev/prod server
  });

  // Chunked heartbeat sweep: never blocks event loop sweeping 10k+ sockets in one tick
  let heartbeatCursor = 0;
  const heartbeatInterval = setInterval(() => {
    const snapshot = Array.from(connectedClients);
    if (snapshot.length === 0) {
      heartbeatCursor = 0;
      return;
    }
    const start = heartbeatCursor >= snapshot.length ? 0 : heartbeatCursor;
    const end = Math.min(snapshot.length, start + HEARTBEAT_CHUNK_SIZE);
    for (let i = start; i < end; i++) {
      const client = snapshot[i];
      if (!connectedClients.has(client)) continue;
      if (aliveMap.get(client) === false) {
        cleanupClient(client);
        try { client.terminate(); } catch {}
        continue;
      }
      aliveMap.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        try { client.ping(); } catch {}
      }
    }
    heartbeatCursor = end >= snapshot.length ? 0 : end;
  }, 1500);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws: WebSocket) => {
    connectedClients.add(ws);
    activeWsConnections = connectedClients.size;
    aliveMap.set(ws, true);

    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });

    ws.on('message', (message: RawData) => {
      aliveMap.set(ws, true);

      // Per-socket rate limit
      const now = Date.now();
      const rate = socketRateMap.get(ws);
      if (!rate || rate.resetAt <= now) {
        socketRateMap.set(ws, { count: 1, resetAt: now + RATE_WINDOW_MS });
      } else {
        if (rate.count >= MAX_MSGS_PER_WINDOW) return;
        rate.count += 1;
      }

      try {
        const rawText = message.toString();
        const parsed = JSON.parse(rawText);
        if (!parsed || typeof parsed !== 'object') return;

        if (parsed.type === 'ping') {
          safeSendSerialized(ws, JSON.stringify({ type: 'pong', ts: now }));
          return;
        }

        // Optional project-room scoping to cut fan-out by 95%+
        if (parsed.type === 'subscribe_project' && typeof parsed.projectId === 'string' && SAFE_DOC_ID_RE.test(parsed.projectId)) {
          detachFromRoom(ws);
          let room = projectRooms.get(parsed.projectId);
          if (!room) {
            room = new Set();
            projectRooms.set(parsed.projectId, room);
          }
          room.add(ws);
          socketProjectMap.set(ws, parsed.projectId);
          return;
        }

        if (parsed.type === 'unsubscribe_project') {
          detachFromRoom(ws);
          return;
        }

        // Block accidental oversized full-table broadcasts from amplifying across 10k+ sockets
        if (parsed.type === 'users_update' && Buffer.byteLength(rawText, 'utf8') > 65_536) {
          return;
        }

        // Serialize ONCE outside the fan-out loop
        const serialized = JSON.stringify(parsed);

        // Deliver project-scoped updates only to clients subscribed to that project (if any room exists)
        if (parsed.type === 'project_update' && typeof parsed.data?.id === 'string') {
          const room = projectRooms.get(parsed.data.id);
          if (room && room.size > 0) {
            for (const client of room) {
              if (client !== ws) safeSendSerialized(client, serialized);
            }
            return;
          }
        }

        for (const client of connectedClients) {
          if (client !== ws) safeSendSerialized(client, serialized);
        }
      } catch {
        // Ignore malformed client frames gracefully
      }
    });

    ws.on('error', () => {
      cleanupClient(ws);
    });

    ws.on('close', () => {
      cleanupClient(ws);
    });
  });

  // Ensure unmatched /api/* routes return JSON instead of falling through to SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { maxAge: '1h', etag: true }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[ERA ERP] Server and WebSocket running on http://0.0.0.0:${PORT} (max WS clients: ${MAX_WS_CLIENTS})`);
  });

  const gracefulShutdown = () => {
    clearInterval(heartbeatInterval);
    for (const client of connectedClients) {
      try { client.close(1001, 'Server restarting'); } catch {}
    }
    connectedClients.clear();
    projectRooms.clear();
    activeWsConnections = 0;
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref?.();
  };
  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('[ERA ERP] Failed to start server:', err);
  process.exit(1);
});
