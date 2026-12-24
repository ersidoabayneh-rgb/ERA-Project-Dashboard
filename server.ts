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
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Generic health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    application: 'ERA ERP Management System',
    websocket: true,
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

// POST /api/gemini - Secure server-side AI engineering assistant
app.post('/api/gemini', async (req: Request, res: Response) => {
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
app.post('/api/backup/progress-plan-history', async (req: Request, res: Response): Promise<void> => {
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
    // 1. Write to persistent filesystem storage (sanitize projectId against path traversal)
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
    fs.writeFileSync(filePath, JSON.stringify(backupPayload, null, 2), 'utf-8');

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

  // 1. Try local disk backup first
  const safeId = path.basename(rawProjectId).replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.resolve(BACKUP_DIR, `${safeId}.json`);
  if (filePath.startsWith(BACKUP_DIR + path.sep) && fs.existsSync(filePath)) {
    try {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      res.json({ success: true, source: 'disk', ...data });
      return;
    } catch (e) {}
  }

  // 2. Fallback to Firestore if enabled
  if (!firestoreAdminDisabled && safeId) {
    try {
      const docSnap = await db.collection('progress_plan_history_backups').doc(safeId).get();
      if (docSnap.exists) {
        res.json({ success: true, source: 'firestore', ...docSnap.data() });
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
  express.raw({ type: 'application/octet-stream', limit: '10mb' }),
  (req: Request, res: Response): void => {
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
      fs.writeFileSync(paths.binPath, body);
      fs.writeFileSync(
        paths.metaPath,
        JSON.stringify({ fileName, fileType, sizeBytes: body.length, uploadedAt: new Date().toISOString() }),
        'utf-8'
      );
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

app.get('/api/attachments/:attachmentId', (req: Request, res: Response): void => {
  const attachmentId = String(req.params.attachmentId || '');
  const paths = resolveAttachmentPaths(attachmentId);
  if (!paths || !fs.existsSync(paths.binPath)) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }

  let fileName = `${attachmentId}.bin`;
  let fileType = 'application/octet-stream';
  if (fs.existsSync(paths.metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(paths.metaPath, 'utf-8'));
      if (meta?.fileName) fileName = path.basename(String(meta.fileName)).replace(/[\r\n"\\]/g, '_');
      if (meta?.fileType) fileType = String(meta.fileType).split(';')[0].trim().toLowerCase();
    } catch {}
  }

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

app.delete('/api/attachments/:attachmentId', (req: Request, res: Response): void => {
  const attachmentId = String(req.params.attachmentId || '');
  const paths = resolveAttachmentPaths(attachmentId);
  if (!paths) {
    res.status(400).json({ error: 'Invalid attachment identifier.' });
    return;
  }
  try {
    if (fs.existsSync(paths.binPath)) fs.unlinkSync(paths.binPath);
    if (fs.existsSync(paths.metaPath)) fs.unlinkSync(paths.metaPath);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete attachment.' });
  }
});

async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const connectedClients = new Set<WebSocket>();
  const aliveMap = new WeakMap<WebSocket, boolean>();

  wss.on('error', () => {
    // Prevent unhandled WebSocketServer errors from crashing dev/prod server
  });

  const heartbeatInterval = setInterval(() => {
    for (const client of connectedClients) {
      if (aliveMap.get(client) === false) {
        connectedClients.delete(client);
        try { client.terminate(); } catch {}
        continue;
      }
      aliveMap.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        try { client.ping(); } catch {}
      }
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws: WebSocket) => {
    connectedClients.add(ws);
    aliveMap.set(ws, true);

    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });

    ws.on('message', (message: RawData) => {
      aliveMap.set(ws, true);
      try {
        const parsed = JSON.parse(message.toString());
        if (parsed?.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
          return;
        }
        for (const client of connectedClients) {
          if (client !== ws && client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(parsed));
          }
        }
      } catch {
        // Ignore malformed client frames gracefully
      }
    });

    ws.on('error', () => {
      connectedClients.delete(ws);
    });

    ws.on('close', () => {
      connectedClients.delete(ws);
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
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[ERA ERP] Server and WebSocket running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[ERA ERP] Failed to start server:', err);
  process.exit(1);
});
