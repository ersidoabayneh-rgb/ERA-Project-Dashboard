import React, { useState } from 'react';
import { motion } from 'motion/react';
import { safeSetSmallItem } from '../lib/storage';
import { 
  Settings, 
  Sun, 
  Moon, 
  Sparkles, 
  RefreshCcw, 
  Key, 
  Lock, 
  Globe, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw,
  Sliders,
  Shield,
  Save,
  X,
  CheckCircle,
  AlertTriangle,
  Scale,
  Award,
  Plus,
  Trash2,
  Palette,
  FileText,
  Printer,
  ToggleLeft,
  ToggleRight,
  FileSpreadsheet,
  Building,
  Activity,
  PieChart,
  Calendar,
  CreditCard,
  MapPin,
  RotateCcw,
  Check,
  Table
} from 'lucide-react';
import { 
  User, 
  ContractorScoringWeights, 
  ConsultantScoringWeights, 
  DEFAULT_CONTRACTOR_SCORING_WEIGHTS, 
  DEFAULT_CONSULTANT_SCORING_WEIGHTS,
  CONTRACTOR_AUDIT_GROUP_META,
  CONSULTANT_AUDIT_GROUP_META,
  normalizeContractorScoringWeights,
  normalizeContractorGroup3SubWeights,
  normalizeConsultantScoringWeights,
  CustomScoringCriterion,
  PdfReportConfig,
  DEFAULT_PDF_REPORT_CONFIG,
  WorkflowAuditLogEntry,
  Project,
  ThemeSettings,
  DEFAULT_THEME_SETTINGS
} from '../types';
import { safeSyncScoringWeights } from '../lib/apiSync';
import DatabaseSavedPopupModal from './DatabaseSavedPopupModal';
import { SecurityAuditLogView } from './SecurityAuditLogView';

const CONTRACTOR_CRITERIA_META = CONTRACTOR_AUDIT_GROUP_META;
const CONSULTANT_CRITERIA_META = CONSULTANT_AUDIT_GROUP_META;

interface SettingsViewProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  vantaColor: string;
  vantaBgColor: string;
  vantaPoints: number;
  onUpdateVanta: (color: string, bg: string, points: number) => void;
  onResetVanta: () => void;
  customBgColor: string;
  customTxtColor: string;
  customWordColor: string;
  customTxtBgColor: string;
  customChartTooltipBgColor: string;
  onUpdateCustomColors: (bg: string, txt: string, word: string, txtBg: string, chartTooltipBg: string) => void;
  onResetCustomColors: () => void;
  currentUser?: User | null;
  onOpenThemeCustomizer?: () => void;
  contractorWeights?: ContractorScoringWeights;
  consultantWeights?: ConsultantScoringWeights;
  onUpdateScoringWeights?: (contractorWeights: ContractorScoringWeights, consultantWeights: ConsultantScoringWeights) => Promise<void> | void;
  allUsers?: User[];
  onApproveUser?: (username: string) => void;
  onRejectUser?: (username: string) => void;
  pdfReportConfig?: PdfReportConfig;
  onUpdatePdfReportConfig?: (config: PdfReportConfig) => void;
  auditLogs?: WorkflowAuditLogEntry[];
  projects?: Project[];
  currentProject?: Project | null;
  onClearAuditLogs?: () => void;
  themeSettings?: ThemeSettings;
  onUpdateThemeSettings?: (settings: ThemeSettings) => void;
  tcpiAlertThreshold?: number;
  onUpdateTcpiAlertThreshold?: (threshold: number) => void;
}

export default function SettingsView({
  darkMode,
  onToggleDarkMode,
  vantaColor,
  vantaBgColor,
  vantaPoints,
  onUpdateVanta,
  onResetVanta,
  customBgColor,
  customTxtColor,
  customWordColor,
  customTxtBgColor,
  customChartTooltipBgColor,
  onUpdateCustomColors,
  onResetCustomColors,
  currentUser,
  onOpenThemeCustomizer,
  contractorWeights = DEFAULT_CONTRACTOR_SCORING_WEIGHTS,
  consultantWeights = DEFAULT_CONSULTANT_SCORING_WEIGHTS,
  onUpdateScoringWeights,
  allUsers = [],
  onApproveUser,
  onRejectUser,
  pdfReportConfig: propsPdfConfig,
  onUpdatePdfReportConfig,
  auditLogs = [],
  projects = [],
  currentProject = null,
  onClearAuditLogs,
  themeSettings = DEFAULT_THEME_SETTINGS,
  onUpdateThemeSettings,
  tcpiAlertThreshold: propsTcpiAlertThreshold,
  onUpdateTcpiAlertThreshold
}: SettingsViewProps) {

  const isMasterAdmin = Boolean(
    currentUser?.role === 'master_admin' ||
    currentUser?.role === 'admin' ||
    currentUser?.username === 'proj_1781786415663' ||
    (currentUser?.username && currentUser.username.toLowerCase().includes('ersido'))
  );

  const [activeSettingsTab, setActiveSettingsTab] = useState<'security_audit' | 'scoring' | 'evm_thresholds' | 'pdf' | 'appearance' | 'users' | 'tables' | 'all'>('security_audit');
  const projectAuditCount = React.useMemo(() => {
    const validLogs = auditLogs.filter(
      l =>
        l &&
        l.id !== 'log_init_submitted_1' &&
        l.draftId !== 'draft_demo_submitted_1' &&
        l.draftId !== 'global_risk_weights' &&
        (!currentProject?.id || l.projectId === currentProject.id)
    );
    const loggedHistoryIds = new Set(validLogs.map(l => l.draftId).filter(Boolean));
    const extraHistory = (currentProject?.history || []).filter(h => h && h.id && !loggedHistoryIds.has(h.id)).length;
    return validLogs.length + extraHistory;
  }, [auditLogs, currentProject]);
  const [tcpiThresholdDraft, setTcpiThresholdDraft] = useState<number>(() => {
    if (typeof propsTcpiAlertThreshold === 'number' && !isNaN(propsTcpiAlertThreshold)) {
      return propsTcpiAlertThreshold;
    }
    try {
      const saved = localStorage.getItem('era_tcpi_alert_threshold');
      if (saved) {
        const n = Number(saved);
        if (!isNaN(n) && n > 0) return n;
      }
    } catch {}
    return 1.05;
  });

  const handleSaveTcpiThreshold = (nextVal: number) => {
    const clamped = Number(Math.min(3.0, Math.max(0.5, nextVal)).toFixed(2));
    setTcpiThresholdDraft(clamped);
    safeSetSmallItem('era_tcpi_alert_threshold', String(clamped));
    if (onUpdateTcpiAlertThreshold) {
      onUpdateTcpiAlertThreshold(clamped);
    }
    setSaveSuccessMessage(`TCPI Alert Threshold saved: rows exceeding ${clamped.toFixed(2)} will be highlighted in red on the EVM page.`);
    setTimeout(() => setSaveSuccessMessage(null), 3500);
  };
  const [activeModelTab, setActiveModelTab] = useState<'contractor' | 'consultant'>('contractor');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [tempContractorWeights, setTempContractorWeights] = useState<ContractorScoringWeights>(contractorWeights);
  const [tempConsultantWeights, setTempConsultantWeights] = useState<ConsultantScoringWeights>(consultantWeights);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [isDbSavedPopupOpen, setIsDbSavedPopupOpen] = useState(false);

  // PDF Report Configuration State
  const [pdfConfig, setPdfConfig] = useState<PdfReportConfig>(() => {
    if (propsPdfConfig) return propsPdfConfig;
    try {
      const saved = localStorage.getItem('era_pdf_report_config');
      if (saved) return { ...DEFAULT_PDF_REPORT_CONFIG, ...JSON.parse(saved) };
    } catch (e) {
      console.error('Failed to parse era_pdf_report_config', e);
    }
    return DEFAULT_PDF_REPORT_CONFIG;
  });

  const handleTogglePdfModule = (key: keyof PdfReportConfig) => {
    const updated = { ...pdfConfig, [key]: !pdfConfig[key] };
    setPdfConfig(updated);
    safeSetSmallItem('era_pdf_report_config', JSON.stringify(updated));
    if (onUpdatePdfReportConfig) {
      onUpdatePdfReportConfig(updated);
    }
    setSaveSuccessMessage(`PDF Report Module "${key}" ${updated[key] ? 'ENABLED' : 'DISABLED'}. Configuration saved.`);
    setTimeout(() => setSaveSuccessMessage(null), 3000);
  };

  const handleApplyPdfPreset = (preset: 'all' | 'summary' | 'financial' | 'physical' | 'reset') => {
    let updated: PdfReportConfig;
    if (preset === 'all' || preset === 'reset') {
      updated = { ...DEFAULT_PDF_REPORT_CONFIG };
    } else if (preset === 'summary') {
      updated = {
        includeMetadataProfile: true,
        includeEvmIndicators: true,
        includePrimaryGauges: true,
        includeSecondaryKpis: false,
        includeAnnualAccomplishment: false,
        includeIpcDisbursement: false,
        includeEngineeringQuantities: false,
        includeRowMetrics: false,
        includeSignOffBlock: true,
        includeHeaderBorders: true,
      };
    } else if (preset === 'financial') {
      updated = {
        includeMetadataProfile: true,
        includeEvmIndicators: true,
        includePrimaryGauges: false,
        includeSecondaryKpis: false,
        includeAnnualAccomplishment: false,
        includeIpcDisbursement: true,
        includeEngineeringQuantities: false,
        includeRowMetrics: false,
        includeSignOffBlock: true,
        includeHeaderBorders: true,
      };
    } else { // physical
      updated = {
        includeMetadataProfile: true,
        includeEvmIndicators: false,
        includePrimaryGauges: true,
        includeSecondaryKpis: false,
        includeAnnualAccomplishment: true,
        includeIpcDisbursement: false,
        includeEngineeringQuantities: true,
        includeRowMetrics: true,
        includeSignOffBlock: true,
        includeHeaderBorders: true,
      };
    }
    setPdfConfig(updated);
    safeSetSmallItem('era_pdf_report_config', JSON.stringify(updated));
    if (onUpdatePdfReportConfig) {
      onUpdatePdfReportConfig(updated);
    }
    setSaveSuccessMessage(`Applied PDF Report Preset: ${preset.toUpperCase()}`);
    setTimeout(() => setSaveSuccessMessage(null), 3500);
  };

  const handleOpenModal = () => {
    setTempContractorWeights(normalizeContractorScoringWeights(contractorWeights));
    setTempConsultantWeights(normalizeConsultantScoringWeights(consultantWeights));
    setIsModalOpen(true);
  };

  const handleSaveWeights = async () => {
    setIsSaving(true);
    try {
      const cleanedContractor = normalizeContractorScoringWeights(tempContractorWeights);
      const cleanedConsultant = normalizeConsultantScoringWeights(tempConsultantWeights);

      safeSetSmallItem('era_contractor_scoring_weights', JSON.stringify(cleanedContractor));
      safeSetSmallItem('era_consultant_scoring_weights', JSON.stringify(cleanedConsultant));

      await safeSyncScoringWeights(cleanedContractor, cleanedConsultant, currentUser?.username);

      if (onUpdateScoringWeights) {
        await onUpdateScoringWeights(cleanedContractor, cleanedConsultant);
      }

      setSaveSuccessMessage('Scoring model weightages successfully updated and saved to configuration database!');
      setIsDbSavedPopupOpen(true);
      setTimeout(() => setSaveSuccessMessage(null), 5000);
      setIsModalOpen(false);
    } catch (e) {
      console.error('Failed to save scoring weights', e);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      
      {/* Header Box */}
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 mb-1 flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-500" />
            ERP Dashboard Workspace Settings
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Personalize workspace parameters, configure scoring model weightages, and customize ambient visual densities.
          </p>
        </div>

        {isMasterAdmin && (
          <div className="shrink-0">
            <span className="px-3 py-1.5 text-2xs font-extrabold text-amber-900 dark:text-amber-200 bg-amber-500/20 border border-amber-500/30 rounded-xl flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Master Admin Authenticated</span>
            </span>
          </div>
        )}
      </div>

      {saveSuccessMessage && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-2xl text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 shadow-xs"
        >
          <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{saveSuccessMessage}</span>
        </motion.div>
      )}

      {/* Settings Navigation Sub-Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-700">
        <button
          type="button"
          onClick={() => setActiveSettingsTab('security_audit')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
            activeSettingsTab === 'security_audit'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700/80'
          }`}
        >
          <Shield className="w-4 h-4 text-amber-400" />
          <span>Security & Audit Log</span>
          {projectAuditCount > 0 && (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
              activeSettingsTab === 'security_audit' ? 'bg-blue-800 text-white' : 'bg-slate-150 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
            }`}>
              {projectAuditCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSettingsTab('scoring')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
            activeSettingsTab === 'scoring'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700/80'
          }`}
        >
          <Scale className="w-4 h-4 text-indigo-400" />
          <span>Scoring Model Weights</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSettingsTab('evm_thresholds')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
            activeSettingsTab === 'evm_thresholds'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700/80'
          }`}
        >
          <Activity className="w-4 h-4 text-rose-400" />
          <span>EVM &amp; TCPI Alerts</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSettingsTab('pdf')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
            activeSettingsTab === 'pdf'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700/80'
          }`}
        >
          <Printer className="w-4 h-4 text-emerald-400" />
          <span>PDF Report Config</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSettingsTab('appearance')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
            activeSettingsTab === 'appearance'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700/80'
          }`}
        >
          <Palette className="w-4 h-4 text-pink-400" />
          <span>Theme & Appearance</span>
        </button>

        {isMasterAdmin && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('users')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
              activeSettingsTab === 'users'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 ring-2 ring-blue-400/40'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700/80'
            }`}
          >
            <Shield className="w-4 h-4 text-amber-500" />
            <span>User Registrations</span>
            {allUsers.filter(u => u.isPendingApproval).length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-black bg-rose-500 text-white animate-pulse">
                {allUsers.filter(u => u.isPendingApproval).length}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveSettingsTab('tables')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
            activeSettingsTab === 'tables'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700/80'
          }`}
        >
          <Table className="w-4 h-4 text-emerald-400" />
          <span>Table Layout</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSettingsTab('all')}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ml-auto ${
            activeSettingsTab === 'all'
              ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900 shadow-sm'
              : 'bg-slate-100 dark:bg-slate-800/60 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700'
          }`}
        >
          <span>📑 View All</span>
        </button>
      </div>

      {/* DEDICATED SECURITY & AUDIT LOG PAGE */}
      {(activeSettingsTab === 'security_audit' || activeSettingsTab === 'all') && (
        <SecurityAuditLogView
          auditLogs={auditLogs}
          projects={projects}
          currentProject={currentProject}
          currentUser={currentUser}
          onClearLogs={onClearAuditLogs}
        />
      )}

      {/* MASTER ADMIN EXCLUSIVE: Contractor & Consultant Compliance & Grade Scoring Model Section */}
      {(activeSettingsTab === 'scoring' || activeSettingsTab === 'all') && (
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/70 p-6 rounded-2xl shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-700/60 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-amber-500/15 text-amber-600 dark:text-amber-400 rounded-xl border border-amber-500/30">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-zinc-100">
                  Project Contractor Compliance & Grade Scoring Model Configuration
                </h3>
                {isMasterAdmin ? (
                  <span className="text-[10px] font-black uppercase px-2.5 py-0.5 bg-amber-500 text-slate-950 rounded-md font-mono">
                    Master Admin Configurable
                  </span>
                ) : (
                  <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-md">
                    🔒 Master Admin Restricted
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Defines the Supervision Service Performance Evaluation scoring matrix applied across executive group reports and project audits. Saved to the configuration database.
              </p>
            </div>
          </div>

          {isMasterAdmin && (
            <button
              type="button"
              onClick={handleOpenModal}
              className="px-4 py-2 text-xs font-black text-slate-950 bg-amber-500 hover:bg-amber-400 active:scale-98 rounded-xl transition-all shadow-sm flex items-center gap-2 cursor-pointer shrink-0 self-start sm:self-center"
            >
              <Sliders className="w-4 h-4" />
              <span>⚙️ Edit Scoring Model Weights</span>
            </button>
          )}
        </div>

        {/* Display Current Project Contractor Compliance Dimensions */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-2xs uppercase tracking-wider text-slate-400 font-extrabold">
            <span>PROJECT CONTRACTOR COMPLIANCE DIMENSIONS</span>
            <span>CONFIGURED WEIGHTAGE (% OF 100)</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {CONTRACTOR_CRITERIA_META.map((item) => {
              const label = contractorWeights.labels?.[item.key] ?? item.defaultLabel;
              const desc = contractorWeights.descriptions?.[item.key] ?? item.defaultDesc;
              const weight = contractorWeights[item.key] ?? item.defaultWeight;
              const g3Sub = item.key === 'costTimeCompliance' ? normalizeContractorGroup3SubWeights(contractorWeights.group3SubWeights) : null;
              return (
                <div key={item.key} className="bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 p-3.5 rounded-xl space-y-1.5">
                  <span className="text-[10px] uppercase font-black text-slate-400 block">Evaluation Group {item.groupNumber}</span>
                  <span className="font-bold text-xs text-slate-800 dark:text-slate-100 block">{label}</span>
                  <p className="text-[10px] text-slate-500 leading-tight">{desc}</p>
                  {g3Sub && (
                    <p className="text-[9.5px] font-mono text-indigo-600 dark:text-indigo-400 pt-0.5">
                      Time {g3Sub.timeOverrun}% · Cost {g3Sub.costOverrun}% · Elapsed {g3Sub.elapsedTime}%
                    </p>
                  )}
                  <div className="pt-2 flex items-baseline justify-between border-t border-slate-200/60 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-500">Weightage</span>
                    <span className="font-mono text-base font-black text-indigo-600 dark:text-indigo-400">{weight}%</span>
                  </div>
                </div>
              );
            })}

            {(contractorWeights.customCriteria || []).map((c, i) => (
              <div key={c.id || i} className="bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 p-3.5 rounded-xl space-y-1.5">
                <span className="text-[10px] uppercase font-black text-indigo-500 block">Custom {i + 1}</span>
                <span className="font-bold text-xs text-slate-800 dark:text-slate-100 block truncate">{c.label}</span>
                <p className="text-[10px] text-slate-500 leading-tight">{c.description || 'Master Admin custom criteria'}</p>
                <div className="pt-2 flex items-baseline justify-between border-t border-indigo-200 dark:border-indigo-800">
                  <span className="text-xs font-semibold text-slate-500">Weightage</span>
                  <span className="font-mono text-base font-black text-indigo-600 dark:text-indigo-400">{c.weight}%</span>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-700/60 space-y-2.5">
            <div className="flex items-center justify-between text-2xs uppercase tracking-wider text-slate-400 font-extrabold">
              <span>SUPERVISION CONSULTANT COMPLIANCE DIMENSIONS</span>
              <span>CONFIGURED WEIGHTAGE (% OF 100)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(() => {
                const nc = normalizeConsultantScoringWeights(consultantWeights);
                return CONSULTANT_CRITERIA_META.map((item) => {
                  const label = nc.labels?.[item.key] ?? item.defaultLabel;
                  const desc = nc.descriptions?.[item.key] ?? item.defaultDesc;
                  const weight = nc[item.key] ?? item.defaultWeight;
                  return (
                    <div
                      key={item.key}
                      className={`border p-3.5 rounded-xl space-y-1.5 ${
                        item.highlight
                          ? 'bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800/60'
                          : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700/60'
                      }`}
                    >
                      <span className="font-bold text-xs text-slate-800 dark:text-slate-100 block">{label}</span>
                      <p className="text-[10px] text-slate-500 leading-tight">{desc}</p>
                      <div className="pt-2 flex items-baseline justify-between border-t border-slate-200/60 dark:border-slate-800">
                        <span className="text-xs font-semibold text-slate-500">Weightage</span>
                        <span className="font-mono text-base font-black text-indigo-600 dark:text-indigo-400">{weight}%</span>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      </div>
      )}

      {/* EVM & TCPI Custom Alert Threshold Configuration */}
      {(activeSettingsTab === 'evm_thresholds' || activeSettingsTab === 'all') && (
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/70 p-6 rounded-2xl shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-700/60 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-3 bg-rose-500/15 text-rose-600 dark:text-rose-400 rounded-xl border border-rose-500/30 shrink-0">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-slate-900 dark:text-zinc-100">
                EVM To-Complete Performance Index (TCPI) Alert Threshold
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                Define the custom TCPI alert ceiling for the EVM page. Rows in the EVM Metric Computations Table and EAC Scenarios Table whose calculated TCPI exceeds this value are highlighted in red and flagged on the TCPI trajectory chart.
              </p>
            </div>
          </div>

          <div className="text-right font-mono tabular-nums shrink-0">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">Active Alert Limit</div>
            <div className="text-2xl font-bold text-rose-600 dark:text-rose-400">
              &gt; {tcpiThresholdDraft.toFixed(2)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <label htmlFor="tcpi-alert-threshold-input" className="text-slate-700 dark:text-slate-200">
                Custom TCPI Alert Threshold
              </label>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Range: 0.50 &ndash; 2.50 (Baseline = 1.00)
              </span>
            </div>

            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0.8}
                max={2.0}
                step={0.01}
                value={Math.min(2.0, Math.max(0.8, tcpiThresholdDraft))}
                onChange={(e) => handleSaveTcpiThreshold(Number(e.target.value))}
                className="flex-1 accent-rose-600 cursor-pointer"
              />
              <input
                id="tcpi-alert-threshold-input"
                type="number"
                min={0.5}
                max={3.0}
                step={0.01}
                value={tcpiThresholdDraft}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!isNaN(val)) setTcpiThresholdDraft(val);
                }}
                onBlur={() => handleSaveTcpiThreshold(tcpiThresholdDraft)}
                className="w-24 px-3 py-1.5 text-right font-mono tabular-nums text-sm font-bold rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Presets:</span>
              {[
                { label: '1.00 (Strict Baseline)', val: 1.0 },
                { label: '1.05 (+5% Tolerance)', val: 1.05 },
                { label: '1.10 (+10% Warning)', val: 1.1 },
                { label: '1.15 (+15% Critical)', val: 1.15 },
                { label: '1.20 (+20% Severe)', val: 1.2 },
              ].map((p) => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => handleSaveTcpiThreshold(p.val)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    Math.abs(tcpiThresholdDraft - p.val) < 0.001
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 space-y-2.5 text-xs">
            <div className="font-bold text-slate-800 dark:text-slate-100">
              How This Threshold Applies on the EVM Page
            </div>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-300 list-disc pl-4">
              <li>
                <span className="font-semibold text-slate-800 dark:text-slate-100">TCPI Trajectory Chart:</span> Plots historical and current TCPI against the <span className="font-mono">1.00</span> project threshold and draws a red alert line at <span className="font-mono font-bold text-rose-600 dark:text-rose-400">{tcpiThresholdDraft.toFixed(2)}</span>.
              </li>
              <li>
                <span className="font-semibold text-slate-800 dark:text-slate-100">Red Row Highlighting:</span> Any TCPI row in the EVM Metric Computations Table or EAC Scenarios Table exceeding <span className="font-mono font-bold text-rose-600 dark:text-rose-400">{tcpiThresholdDraft.toFixed(2)}</span> turns red immediately.
              </li>
            </ul>
            <div className="pt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSaveTcpiThreshold(tcpiThresholdDraft)}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Threshold</span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveTcpiThreshold(1.05)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset (1.05)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Executive PDF Report Configuration & Module Selection Section */}
      {(activeSettingsTab === 'pdf' || activeSettingsTab === 'all') && (
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/70 p-6 rounded-2xl shadow-sm space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-700/60 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-3 bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-xl border border-blue-500/30 shrink-0">
              <Printer className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-base text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                  <span>Executive PDF Report Configuration & Module Selection</span>
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded border border-blue-200 dark:border-blue-800">
                    Print-Friendly Customizer
                  </span>
                </h3>
              </div>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <span className="text-[10px] font-extrabold uppercase text-slate-400 mr-1 block sm:inline">Presets:</span>
            <button
              type="button"
              onClick={() => handleApplyPdfPreset('all')}
              className="px-2.5 py-1 text-2xs font-extrabold bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900 text-blue-700 dark:text-blue-300 rounded-lg border border-blue-200 dark:border-blue-800 transition cursor-pointer"
            >
              🌟 All Modules
            </button>
            <button
              type="button"
              onClick={() => handleApplyPdfPreset('summary')}
              className="px-2.5 py-1 text-2xs font-extrabold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 rounded-lg border border-emerald-200 dark:border-emerald-800 transition cursor-pointer"
            >
              📊 Executive Summary
            </button>
            <button
              type="button"
              onClick={() => handleApplyPdfPreset('financial')}
              className="px-2.5 py-1 text-2xs font-extrabold bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/60 dark:hover:bg-purple-900 text-purple-700 dark:text-purple-300 rounded-lg border border-purple-200 dark:border-purple-800 transition cursor-pointer"
            >
              💳 Financial & IPCs
            </button>
            <button
              type="button"
              onClick={() => handleApplyPdfPreset('physical')}
              className="px-2.5 py-1 text-2xs font-extrabold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900 text-amber-700 dark:text-amber-300 rounded-lg border border-amber-200 dark:border-amber-800 transition cursor-pointer"
            >
              📏 Physical & ROW
            </button>
            <button
              type="button"
              onClick={() => handleApplyPdfPreset('reset')}
              className="px-2.5 py-1 text-2xs font-extrabold bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg transition cursor-pointer flex items-center gap-1"
              title="Reset all report modules to default enabled"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Modules Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[
            {
              key: 'includeMetadataProfile' as keyof PdfReportConfig,
              label: 'Project Metadata Profile',
              cat: 'Overview',
              desc: 'Consulting Engineer, Contractor, Original Cost Base, Approved Variations, and Contractual EOT & Claims.',
              Icon: Building
            },
            {
              key: 'includeEvmIndicators' as keyof PdfReportConfig,
              label: 'FIDIC Earned Value Indicators',
              cat: 'Overview',
              desc: 'Earned Value (EV), Planned Value (PV), Actual Certified Cost (AC), CPI, SPI, and Schedule Variance.',
              Icon: Activity
            },
            {
              key: 'includePrimaryGauges' as keyof PdfReportConfig,
              label: 'Primary Regulatory Progress Gauges',
              cat: 'Overview',
              desc: 'Project Physical Progress %, Time Elapsed Schedule %, and Progress-to-Elapsed Velocity Ratio %.',
              Icon: PieChart
            },
            {
              key: 'includeSecondaryKpis' as keyof PdfReportConfig,
              label: 'Administrative KPI Scorecard',
              cat: 'Overview',
              desc: 'Detailed KPI evaluation scores for G3 Cost Overrun through G12 Contract Compliance.',
              Icon: Award
            },
            {
              key: 'includeAnnualAccomplishment' as keyof PdfReportConfig,
              label: 'Annual Progress Accomplishment',
              cat: 'Physical & Technical',
              desc: 'Fiscal Year (EFY) Contractor Plan, ERA Adjusted Target Plan, Actual Accomplishment, and Ratio.',
              Icon: Calendar
            },
            {
              key: 'includeIpcDisbursement' as keyof PdfReportConfig,
              label: 'Certified IPCs & Price Escalation',
              cat: 'Financial',
              desc: 'Registered Interim Payment Certificates list, Disbursed Shares, and Matured Price Escalation Audit.',
              Icon: CreditCard
            },
            {
              key: 'includeEngineeringQuantities' as keyof PdfReportConfig,
              label: 'BOQ Quantities Compliance Table',
              cat: 'Physical & Technical',
              desc: 'Engineering bill-of-quantities by unit of measurement (Km, M3, etc.), scheduled plan vs executed volumes.',
              Icon: FileSpreadsheet
            },
            {
              key: 'includeRowMetrics' as keyof PdfReportConfig,
              label: 'Right-of-Way (ROW) & Utilities',
              cat: 'Physical & Technical',
              desc: 'Obstruction metrics table (Project length, Contractor request, PAP compensation, pole removal status).',
              Icon: MapPin
            },
            {
              key: 'includeSignOffBlock' as keyof PdfReportConfig,
              label: 'Official Dual Sign-off Block',
              cat: 'Governance',
              desc: 'Program Director Report Generator and CPM DDG Authentication Seal & approval signature lines.',
              Icon: CheckCircle2
            },
            {
              key: 'includeHeaderBorders' as keyof PdfReportConfig,
              label: 'Page Frame Borders & ERA Logos',
              cat: 'Governance',
              desc: 'Standardized outer page boundary border frame, official ERA emblem header logo, and Date Stamp badge.',
              Icon: Shield
            }
          ].map((mod) => {
            const isActive = Boolean(pdfConfig[mod.key]);
            const ModIcon = mod.Icon;
            return (
              <div
                key={mod.key}
                onClick={() => handleTogglePdfModule(mod.key)}
                className={`p-4 rounded-xl border transition-all cursor-pointer select-none space-y-2.5 flex flex-col justify-between ${
                  isActive
                    ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800/80 shadow-xs'
                    : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-70 hover:opacity-100'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                      mod.cat === 'Financial' ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300' :
                      mod.cat === 'Physical & Technical' ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300' :
                      mod.cat === 'Governance' ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300' :
                      'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                    }`}>
                      {mod.cat}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span className={`text-[10px] font-bold ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                        {isActive ? 'Included' : 'Excluded'}
                      </span>
                      {isActive ? (
                        <ToggleRight className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <ToggleLeft className="w-6 h-6 text-slate-400 dark:text-slate-600" />
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mt-2">
                    <ModIcon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                    <h4 className="font-extrabold text-xs text-slate-850 dark:text-zinc-100 line-clamp-1">
                      {mod.label}
                    </h4>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-1.5">
                    {mod.desc}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-[10px] font-mono">
                  <span className="text-slate-400">PDF Output State</span>
                  <span className={`font-bold flex items-center gap-1 ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {isActive ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                    <span>{isActive ? 'ACTIVE MODULE' : 'DISABLED'}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Summary Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/60 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-500 shrink-0" />
            <span className="font-bold text-slate-700 dark:text-slate-200">
              Active Configuration Summary:
            </span>
            <span className="font-mono font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
              {Object.values(pdfConfig).filter(Boolean).length} / 10 Modules Active
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Estimated Pagination:</span>
            <span className="font-mono font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
              {Object.values(pdfConfig).filter(Boolean).length <= 4 ? '~1 Page' : Object.values(pdfConfig).filter(Boolean).length <= 7 ? '~2 Pages' : '~3 Pages'}
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-bold ml-1">
              ✓ Saved to Storage
            </span>
          </div>
        </div>
      </div>
      )}

      {/* Direct Theme, Colors & Background Customizer launch banner */}
      {(activeSettingsTab === 'appearance' || activeSettingsTab === 'all') && (
      <>
      <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl text-slate-850 dark:text-zinc-100 shadow-sm border border-slate-200 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 bg-indigo-50 dark:bg-indigo-950/40 rounded-2xl flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 border border-indigo-200 dark:border-indigo-800/50">
            <Palette className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-black text-sm md:text-base text-slate-850 dark:text-zinc-100">
                Theme, Colors & Background Customizer
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/40">
                Interactive Modal
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
              Switch executive presets (Light Slate, Deep Dark, Midnight Blue, Cyber Blueprint, Sepia Warmth), select custom accent colors, infrastructure wallpapers, and fine-tune backdrop blur & opacity.
            </p>
          </div>
        </div>
        {onOpenThemeCustomizer && (
          <button
            onClick={onOpenThemeCustomizer}
            className="px-4 py-2.5 bg-white hover:bg-blue-50 text-indigo-700 font-extrabold text-xs rounded-xl transition shadow-md cursor-pointer shrink-0 flex items-center justify-center gap-2"
          >
            <Palette className="w-4 h-4 text-indigo-600" />
            Open Theme Customizer
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        
        {/* Style selection */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm space-y-4">
          <h3 className="font-bold text-xs uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Interface Theme mode
          </h3>

          <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-slate-100 dark:border-slate-750">
            <div className="space-y-0.5">
              <p className="font-bold text-xs text-slate-700 dark:text-slate-200">Dark / Light UI Toggle</p>
              <p className="text-2xs text-slate-400">Dim workspace elements for high-density reviewing.</p>
            </div>

            <button
              onClick={onToggleDarkMode}
              className="p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-200 transition"
              title="Toggle Dark Mode"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-500 animate-spin" /> : <Moon className="w-4 h-4 text-blue-600" />}
            </button>
          </div>
        </div>

        {/* Custom Color Overrides Palette */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm space-y-4">
          <h3 className="font-bold text-xs uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
            <Sparkles className="w-4 h-4 text-emerald-500" />
            Interactive Custom Palette
          </h3>

          <div className="space-y-3 text-xs text-slate-650 dark:text-slate-350">
            <div className="flex items-center justify-between">
              <span className="font-semibold">App Background Color:</span>
              <div className="flex items-center gap-2">
                <input 
                  type="color" 
                  value={customBgColor || (darkMode ? '#0f172a' : '#f8fafc')}
                  onChange={e => onUpdateCustomColors(e.target.value, customTxtColor, customWordColor, customTxtBgColor, customChartTooltipBgColor)}
                  className="w-8 h-6 rounded border-none cursor-pointer bg-transparent"
                  title="Choose dynamic application background color"
                />
                {(customBgColor) && (
                  <button
                    type="button"
                    onClick={() => onUpdateCustomColors('', customTxtColor, customWordColor, customTxtBgColor, customChartTooltipBgColor)}
                    className="text-[10px] text-red-500 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-semibold">Text Background Color:</span>
              <div className="flex items-center gap-2">
                <input 
                  type="color" 
                  value={customTxtBgColor || (darkMode ? '#1e293b' : '#ffffff')}
                  onChange={e => onUpdateCustomColors(customBgColor, customTxtColor, customWordColor, e.target.value, customChartTooltipBgColor)}
                  className="w-8 h-6 rounded border-none cursor-pointer bg-transparent"
                  title="Choose custom background color specifically for text inputs, tables, and card containers"
                />
                {(customTxtBgColor) && (
                  <button
                    type="button"
                    onClick={() => onUpdateCustomColors(customBgColor, customTxtColor, customWordColor, '', customChartTooltipBgColor)}
                    className="text-[10px] text-red-500 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-semibold">Body Text Color:</span>
              <div className="flex items-center gap-2">
                <input 
                  type="color" 
                  value={customTxtColor || (darkMode ? '#f1f5f9' : '#0f1721')}
                  onChange={e => onUpdateCustomColors(customBgColor, e.target.value, customWordColor, customTxtBgColor, customChartTooltipBgColor)}
                  className="w-8 h-6 rounded border-none cursor-pointer bg-transparent"
                  title="Choose custom body text color"
                />
                {(customTxtColor) && (
                  <button
                    type="button"
                    onClick={() => onUpdateCustomColors(customBgColor, '', customWordColor, customTxtBgColor, customChartTooltipBgColor)}
                    className="text-[10px] text-red-500 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-semibold">Text & Word Color Selection:</span>
              <div className="flex items-center gap-2">
                <input 
                  type="color" 
                  value={customWordColor || (darkMode ? '#3b82f6' : '#1e3a8a')}
                  onChange={e => onUpdateCustomColors(customBgColor, customTxtColor, e.target.value, customTxtBgColor, customChartTooltipBgColor)}
                  className="w-8 h-6 rounded border-none cursor-pointer bg-transparent"
                  title="Choose custom text & word highlights and headers color"
                />
                {(customWordColor) && (
                  <button
                    type="button"
                    onClick={() => onUpdateCustomColors(customBgColor, customTxtColor, '', customTxtBgColor, customChartTooltipBgColor)}
                    className="text-[10px] text-red-500 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-semibold">Chart Tooltip / Selection Label BG:</span>
              <div className="flex items-center gap-2">
                <input 
                  type="color" 
                  value={customChartTooltipBgColor || '#0f172a'}
                  onChange={e => onUpdateCustomColors(customBgColor, customTxtColor, customWordColor, customTxtBgColor, e.target.value)}
                  className="w-8 h-6 rounded border-none cursor-pointer bg-transparent"
                  title="Choose custom background color for chart tooltips"
                />
                {(customChartTooltipBgColor) && (
                  <button
                    type="button"
                    onClick={() => onUpdateCustomColors(customBgColor, customTxtColor, customWordColor, customTxtBgColor, '')}
                    className="text-[10px] text-red-500 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-750 pt-2 flex justify-end">
              <button
                type="button"
                onClick={onResetCustomColors}
                className="text-[10px] bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 px-2.5 py-1 rounded-lg font-bold transition cursor-pointer"
              >
                Reset Colors
              </button>
            </div>
          </div>
        </div>

        {/* Ambient Graphics Configs */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm space-y-4">
          <h3 className="font-bold text-xs uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
            <Sparkles className="w-4 h-4 text-yellow-500" />
            Ambient Workspace Graphics
          </h3>

          <div className="space-y-3.5 text-xs text-slate-650 dark:text-slate-350">
            <div className="flex items-center justify-between">
              <label htmlFor="color-node" className="font-semibold">Node Color Network:</label>
              <input 
                id="color-node"
                type="color" 
                value={vantaColor}
                onChange={e => onUpdateVanta(e.target.value, vantaBgColor, vantaPoints)}
                className="w-10 h-7 rounded border-none cursor-pointer bg-transparent"
              />
            </div>

            <div className="flex items-center justify-between">
              <label htmlFor="color-workspace" className="font-semibold">Workspace Background:</label>
              <input 
                id="color-workspace"
                type="color" 
                value={vantaBgColor}
                onChange={e => onUpdateVanta(vantaColor, e.target.value, vantaPoints)}
                className="w-10 h-7 rounded border-none cursor-pointer bg-transparent"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-semibold">
                <label htmlFor="range-density">Particle Network Density:</label>
                <span className="font-mono">{vantaPoints} pts</span>
              </div>
              <input 
                id="range-density"
                type="range" 
                min="5" 
                max="25" 
                value={vantaPoints}
                onChange={e => onUpdateVanta(vantaColor, vantaBgColor, parseInt(e.target.value, 10))}
                className="w-full accent-blue-600 cursor-pointer h-1 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none"
              />
            </div>

            <div className="border-t border-slate-100 dark:border-slate-750 pt-3 flex justify-end">
              <button
                onClick={onResetVanta}
                className="flex items-center gap-1 text-2xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 px-3 py-1.5 rounded-lg font-bold transition cursor-pointer"
              >
                <RefreshCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
            </div>
          </div>
        </div>

      </div>
      </>
      )}

      {/* USER SIGN-UP APPROVALS (MASTER ADMIN ONLY) */}
      {(activeSettingsTab === 'users' || activeSettingsTab === 'all') && isMasterAdmin && (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/70 p-6 rounded-2xl shadow-sm space-y-5">
           <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-700/60 pb-4">
              <Shield className="w-6 h-6 text-amber-500" />
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-zinc-100">
                  User Registration Requests & Authentication
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Approve or reject new user sign-up requests.</p>
              </div>
           </div>
           
           <div className="space-y-3">
             {allUsers.filter(u => u.isPendingApproval).length === 0 ? (
               <div className="text-center py-6 text-slate-500 text-xs font-medium border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                 No pending sign-up requests at this time.
               </div>
             ) : (
               allUsers.filter(u => u.isPendingApproval).map(user => (
                 <div key={user.username} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-750">
                   <div>
                     <div className="flex items-center gap-2 mb-1">
                       <span className="font-bold text-slate-800 dark:text-slate-200">{user.fullName || user.username}</span>
                       <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">@{user.username}</span>
                       <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 capitalize">{user.role.replace('_', ' ')}</span>
                     </div>
                     <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-3">
                       {user.email && <span>📧 {user.email}</span>}
                       {user.phone && <span>📞 {user.phone}</span>}
                       {user.assignedDirectorate && <span>🏢 {user.assignedDirectorate} Directorate</span>}
                     </div>
                   </div>
                   <div className="flex items-center gap-2 mt-3 sm:mt-0">
                     <button
                       onClick={() => onApproveUser?.(user.username)}
                       className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-colors shadow-sm cursor-pointer"
                     >
                       Approve Access
                     </button>
                     <button
                       onClick={() => onRejectUser?.(user.username)}
                       className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded-xl transition-colors cursor-pointer"
                     >
                       Reject
                     </button>
                   </div>
                 </div>
               ))
             )}
           </div>
        </div>
      )}

      {/* MASTER ADMIN MODAL: Edit Scoring Weights & Save to Configuration Database */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black tracking-tight">Master Admin: Scoring Model Weightages</h3>
                    <span className="text-[9px] font-black uppercase px-2 py-0.5 bg-amber-500 text-slate-950 rounded font-mono">
                      Database Sync
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Configure percentage weight distribution. Saved to Firestore database (`config/scoring_weights`).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6 text-slate-800 dark:text-zinc-100 text-xs">

              {/* Model Total Balance Validation Bar */}
              {(() => {
                const calcContractorSum = (w: ContractorScoringWeights) => {
                  const g1 = Number(w.scheduleProgress ?? 20);
                  const g2 = Number(w.evmPerformance ?? 15);
                  const g3 = Number(w.costTimeCompliance ?? 20);
                  const g4 = Number(w.resourceRisk ?? 15);
                  const g5 = Number(w.qaQc ?? 20);
                  const g6 = Number(w.kpisGovernance ?? 10);
                  const custom = (w.customCriteria || []).reduce((acc, c) => acc + (Number(c.weight) || 0), 0);
                  return g1 + g2 + g3 + g4 + g5 + g6 + custom;
                };

                const currentSum = calcContractorSum(tempContractorWeights);
                const isBalanced = currentSum === 100;

                const handleAutoBalance = () => {
                  const total = calcContractorSum(tempContractorWeights);
                  if (total <= 0) return;
                  const factor = 100 / total;
                  let scheduleProgress = Math.round((tempContractorWeights.scheduleProgress ?? 20) * factor);
                  const evmPerformance = Math.round((tempContractorWeights.evmPerformance ?? 15) * factor);
                  const costTimeCompliance = Math.round((tempContractorWeights.costTimeCompliance ?? 20) * factor);
                  const resourceRisk = Math.round((tempContractorWeights.resourceRisk ?? 15) * factor);
                  const qaQc = Math.round((tempContractorWeights.qaQc ?? 20) * factor);
                  const kpisGovernance = Math.round((tempContractorWeights.kpisGovernance ?? 10) * factor);

                  const customCriteria = (tempContractorWeights.customCriteria || []).map(c => ({
                    ...c,
                    weight: Math.round((c.weight || 0) * factor)
                  }));

                  const customSum = customCriteria.reduce((acc, c) => acc + c.weight, 0);
                  const newTotal = scheduleProgress + evmPerformance + costTimeCompliance + resourceRisk + qaQc + kpisGovernance + customSum;
                  const diff = 100 - newTotal;
                  if (diff !== 0) scheduleProgress = Math.max(0, scheduleProgress + diff);

                  const updated: ContractorScoringWeights = {
                    ...tempContractorWeights,
                    scheduleProgress,
                    evmPerformance,
                    costTimeCompliance,
                    resourceRisk,
                    qaQc,
                    kpisGovernance,
                    customCriteria
                  };
                  setTempContractorWeights(updated);
                };

                return (
                  <div className={`p-4 rounded-xl border transition-all ${
                    isBalanced
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800/60 text-rose-900 dark:text-rose-200'
                  }`}>
                    <div className="flex items-center justify-between font-extrabold text-xs mb-2">
                      <span className="flex items-center gap-1.5">
                        {isBalanced ? (
                          <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 animate-bounce" />
                        )}
                        <span>Total Contractor Model Weight Distribution Balance</span>
                      </span>
                      <div className="flex items-center gap-2">
                        {!isBalanced && (
                          <button
                            type="button"
                            onClick={handleAutoBalance}
                            className="px-2.5 py-1 text-[11px] font-black bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition shadow-2xs flex items-center gap-1 cursor-pointer"
                          >
                            <Sliders className="w-3 h-3" />
                            <span>⚡ Auto-Balance to 100%</span>
                          </button>
                        )}
                        <span className={`font-mono text-sm px-2.5 py-0.5 rounded-lg border font-black ${
                          isBalanced 
                            ? 'bg-emerald-500 text-white border-emerald-600' 
                            : 'bg-rose-600 text-white border-rose-700'
                        }`}>
                          {currentSum}% / 100%
                        </span>
                      </div>
                    </div>

                    <div className="w-full bg-slate-200 dark:bg-slate-700 h-2.5 rounded-full overflow-hidden my-2">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isBalanced ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.min(100, currentSum)}%` }}
                      />
                    </div>

                    <p className="text-[11px] font-medium leading-relaxed">
                      {isBalanced ? (
                        <span>✅ Perfect model balance. The weightages sum to 100%. Ready to save to configuration database.</span>
                      ) : (
                        <span>
                          ⚠️ Model weights sum to <strong>{currentSum}%</strong>. Total must equal exactly 100%.{' '}
                          {currentSum < 100 ? `Add ${100 - currentSum}% across dimensions.` : `Reduce ${currentSum - 100}% across dimensions.`}
                        </span>
                      )}
                    </p>
                  </div>
                );
              })()}

              {/* Editable Fields Grid */}
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h4 className="font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 text-xs">
                      PROJECT CONTRACTOR EVALUATION DIMENSIONS & CRITERIA
                    </h4>
                    <p className="text-[11px] text-slate-500">Edit dimension names, criteria guidelines, and configure baseline weightages (% of 100).</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const newCriterion: CustomScoringCriterion = {
                          id: 'crit_' + Date.now(),
                          label: 'Custom Evaluation Criterion ' + ((tempContractorWeights.customCriteria?.length || 0) + 1),
                          weight: 5,
                          description: 'Custom evaluation dimension defined by Master Admin'
                        };
                        setTempContractorWeights({
                          ...tempContractorWeights,
                          customCriteria: [...(tempContractorWeights.customCriteria || []), newCriterion]
                        });
                      }}
                      className="text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 px-2.5 py-1.5 border border-indigo-200 dark:border-indigo-800 rounded-lg flex items-center gap-1 font-extrabold text-xs cursor-pointer transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Add Custom Criteria</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempContractorWeights(DEFAULT_CONTRACTOR_SCORING_WEIGHTS)}
                      className="text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 font-bold text-xs cursor-pointer transition"
                    >
                      <RefreshCcw className="w-3.5 h-3.5" />
                      <span>Reset Defaults</span>
                    </button>
                  </div>
                </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {CONTRACTOR_CRITERIA_META.map((item) => {
                      const currentLabel = tempContractorWeights.labels?.[item.key] ?? item.defaultLabel;
                      const currentDesc = tempContractorWeights.descriptions?.[item.key] ?? item.defaultDesc;
                      const currentWeight = tempContractorWeights[item.key] ?? item.defaultWeight;

                      return (
                        <div key={item.key} className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5 shadow-2xs">
                          <div className="flex justify-between items-center gap-2">
                            <div className="flex-1">
                              <span className="text-[10px] uppercase font-black text-slate-400 block">Evaluation Group {item.groupNumber}</span>
                              <input
                                type="text"
                                value={currentLabel}
                                onChange={(e) => setTempContractorWeights({
                                  ...tempContractorWeights,
                                  labels: {
                                    ...(tempContractorWeights.labels || {}),
                                    [item.key]: e.target.value
                                  }
                                })}
                                className="font-bold text-slate-800 dark:text-slate-100 bg-transparent border-b border-dashed border-slate-300 dark:border-slate-600 hover:border-indigo-500 focus:border-indigo-500 outline-none w-full text-xs py-0.5"
                                title="Click to edit dimension title"
                                placeholder="Dimension Title"
                              />
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400 text-sm">{currentWeight}%</span>
                            </div>
                          </div>

                          <div>
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">Criteria & Description</label>
                            <input
                              type="text"
                              value={currentDesc}
                              onChange={(e) => setTempContractorWeights({
                                ...tempContractorWeights,
                                descriptions: {
                                  ...(tempContractorWeights.descriptions || {}),
                                  [item.key]: e.target.value
                                }
                              })}
                              className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 w-full outline-none focus:border-indigo-500"
                              placeholder="Description / notes..."
                            />
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <label className="text-2xs font-bold uppercase text-slate-400">Weightage (%):</label>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={currentWeight}
                              onChange={(e) => setTempContractorWeights({
                                ...tempContractorWeights,
                                [item.key]: Math.max(0, Math.min(100, parseInt(e.target.value) || 0))
                              })}
                              className="w-24 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2.5 py-1 font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500 text-xs text-right"
                            />
                          </div>
                        </div>
                      );
                    })}

                    {/* Custom Added Criteria */}
                    {(tempContractorWeights.customCriteria || []).map((criterion, idx) => (
                      <div key={criterion.id} className="bg-indigo-50/50 dark:bg-indigo-950/20 p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/60 space-y-2">
                        <div className="flex justify-between items-center gap-2">
                          <input
                            type="text"
                            value={criterion.label}
                            onChange={(e) => {
                              const updated = (tempContractorWeights.customCriteria || []).map(c => c.id === criterion.id ? { ...c, label: e.target.value } : c);
                              setTempContractorWeights({ ...tempContractorWeights, customCriteria: updated });
                            }}
                            className="font-bold text-xs text-slate-800 dark:text-slate-200 bg-transparent border-b border-indigo-300 dark:border-indigo-700 focus:outline-none w-full"
                          />
                          <div className="flex items-center gap-1">
                            <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400 text-xs">{criterion.weight}%</span>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = (tempContractorWeights.customCriteria || []).filter(c => c.id !== criterion.id);
                                setTempContractorWeights({ ...tempContractorWeights, customCriteria: updated });
                              }}
                              className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                              title="Delete custom criterion"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={criterion.weight}
                          onChange={(e) => {
                            const updated = (tempContractorWeights.customCriteria || []).map(c => c.id === criterion.id ? { ...c, weight: Math.max(0, Math.min(100, parseInt(e.target.value) || 0)) } : c);
                            setTempContractorWeights({ ...tempContractorWeights, customCriteria: updated });
                          }}
                          className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-1.5 font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

            {/* Modal Actions Footer */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setTempContractorWeights(DEFAULT_CONTRACTOR_SCORING_WEIGHTS)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-200/80 dark:bg-slate-700/80 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>

                {(() => {
                  const calcContractorSum = (w: ContractorScoringWeights) => {
                    const g1 = Number(w.scheduleProgress ?? 20);
                    const g2 = Number(w.evmPerformance ?? 15);
                    const g3 = Number(w.costTimeCompliance ?? 20);
                    const g4 = Number(w.resourceRisk ?? 15);
                    const g5 = Number(w.qaQc ?? 20);
                    const g6 = Number(w.kpisGovernance ?? 10);
                    const custom = (w.customCriteria || []).reduce((acc, c) => acc + (Number(c.weight) || 0), 0);
                    return g1 + g2 + g3 + g4 + g5 + g6 + custom;
                  };

                  const currentSum = calcContractorSum(tempContractorWeights);
                  const isValid = currentSum === 100;

                  return (
                    <button
                      type="button"
                      disabled={!isValid || isSaving}
                      onClick={handleSaveWeights}
                      className={`px-5 py-2 text-xs font-black rounded-xl transition flex items-center gap-2 cursor-pointer shadow-sm ${
                        isValid && !isSaving
                          ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 active:scale-98'
                          : 'bg-slate-300 dark:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-not-allowed opacity-60'
                      }`}
                    >
                      {isSaving ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Saving to Database...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4" />
                          <span>Save & Sync to Configuration Database</span>
                        </>
                      )}
                    </button>
                  );
                })()}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* ADMINISTRATOR CONFIGURATION: Table Column Layout Optimization */}
      {(activeSettingsTab === 'tables' || activeSettingsTab === 'all') && (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/70 p-6 rounded-3xl shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-700/60 pb-4">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Table className="w-5 h-5 text-emerald-500" />
                Table Column Width Optimization
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Define custom width percentages for primary project entity columns to handle varying text lengths and improve readability in PDF reports.
              </p>
            </div>
            {isMasterAdmin ? (
              <span className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded-xl text-[10px] font-black uppercase border border-emerald-200 dark:border-emerald-800 tracking-tighter">
                Admin Privileged Access
              </span>
            ) : (
              <span className="px-2.5 py-1 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 rounded-xl text-[10px] font-black uppercase border border-amber-200 dark:border-amber-800 tracking-tighter">
                Read-Only View
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Engineer Column Width */}
            <div className="space-y-4 p-4 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Consulting Engineer (.col-engineer)</label>
                <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">{themeSettings.colEngineerWidth || 32}%</span>
              </div>
              <input
                type="range"
                min="10"
                max="60"
                step="1"
                disabled={!isMasterAdmin}
                value={themeSettings.colEngineerWidth || 32}
                onChange={(e) => onUpdateThemeSettings?.({ ...themeSettings, colEngineerWidth: parseInt(e.target.value) })}
                className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-500"
              />
              <p className="text-[10px] text-slate-400 leading-tight">Controls width of Consultant/Engineer names in report tables.</p>
            </div>

            {/* Contractor Column Width */}
            <div className="space-y-4 p-4 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Contractor (.col-contractor)</label>
                <span className="font-mono font-black text-blue-600 dark:text-blue-400">{themeSettings.colContractorWidth || 32}%</span>
              </div>
              <input
                type="range"
                min="10"
                max="60"
                step="1"
                disabled={!isMasterAdmin}
                value={themeSettings.colContractorWidth || 32}
                onChange={(e) => onUpdateThemeSettings?.({ ...themeSettings, colContractorWidth: parseInt(e.target.value) })}
                className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
              />
              <p className="text-[10px] text-slate-400 leading-tight">Controls width of Contractor names and credentials.</p>
            </div>

            {/* Firm Column Width */}
            <div className="space-y-4 p-4 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Registered Firm (.col-firm)</label>
                <span className="font-mono font-black text-indigo-600 dark:text-indigo-400">{themeSettings.colFirmWidth || 32}%</span>
              </div>
              <input
                type="range"
                min="10"
                max="60"
                step="1"
                disabled={!isMasterAdmin}
                value={themeSettings.colFirmWidth || 32}
                onChange={(e) => onUpdateThemeSettings?.({ ...themeSettings, colFirmWidth: parseInt(e.target.value) })}
                className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
              />
              <p className="text-[10px] text-slate-400 leading-tight">Controls width of Firm names in Firms Management views.</p>
            </div>
          </div>

          <div className="bg-amber-50 dark:bg-amber-950/20 p-4 rounded-2xl border border-amber-200 dark:border-amber-900/40 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
            <div className="text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
              <span className="font-bold block mb-1">Interactive Layout Tuning:</span>
              These percentages directly override the standard 32% width defined in global CSS. Changes are applied instantly across all project views, financial ledgers, and PDF exports using the <code>.col-engineer</code>, <code>.col-contractor</code>, and <code>.col-firm</code> classes.
            </div>
          </div>
        </div>
      )}

      {/* Database Saved Pop-up Modal */}
      <DatabaseSavedPopupModal
        isOpen={isDbSavedPopupOpen}
        onClose={() => setIsDbSavedPopupOpen(false)}
        title="Saved on Configuration Database"
        message="Scoring model weightages and configuration parameters have been successfully saved on the database!"
      />

    </div>
  );
}

